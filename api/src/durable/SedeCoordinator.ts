import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { computeAvailability } from '../domain/availability';
import { first, now, run, uid } from '../lib/db';
import { fail, type Result } from '../lib/http';
import { randomCode } from '../lib/crypto';
import { MINUTE } from '../lib/time';

/** RF-049: retención máxima mientras se paga. La app y la página de pago la leen de /config (holdMinutes). */
export const HOLD_MINUTES = 5;
export const HOLD_MS = HOLD_MINUTES * MINUTE;

export interface HoldInput {
  sedeId: string;
  driverId: string;
  vehicleId: string;
  vehicleTypeId: string;
  plate: string;
  mode: 'hora' | 'dia';
  startAt: number;
  endAt: number;
  amountCents: number;
  commissionCents: number;
  hostAmountCents: number;
  spaceId?: string | null;
}

export interface ExtensionInput {
  sedeId: string;
  reservationId: string;
  hours: number;
  amountCents: number;
  commissionCents: number;
}

export interface WalkInInput {
  sedeId: string;
  plate: string;
  vehicleTypeId: string;
  spaceId?: string | null;
  phone?: string | null;
  operatorId: string;
  rateHourCents: number;
}

/**
 * Un Durable Object por sede. Es el límite de concurrencia del sistema:
 * todas las operaciones que consumen capacidad (retenciones, ampliaciones y
 * entradas sin reserva) pasan por aquí y se ejecutan una detrás de otra, así dos
 * conductores nunca obtienen el mismo espacio (RF-048). Además:
 *  - libera las retenciones vencidas con una alarma exacta (RF-049);
 *  - difunde cambios de disponibilidad por WebSocket a la app.
 */
export class SedeCoordinator extends DurableObject<Env> {
  private chain: Promise<unknown> = Promise.resolve();

  /** Cola en memoria: los awaits a D1 no bloquean la entrada del DO, por eso serializamos explícitamente. */
  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.chain.then(fn, fn);
    this.chain = p.catch(() => undefined);
    return p;
  }

  async createHold(input: HoldInput): Promise<Result<{ reservationId: string; code: string; holdExpiresAt: number; spaceId: string | null }>> {
    await this.rememberSede(input.sedeId);
    return this.serialize(async () => {
      const t = now();
      // Un mismo vehículo no puede tener dos reservas que se crucen
      const clash = await first<{ id: string }>(
        this.env.DB,
        `SELECT id FROM reservations WHERE vehicle_id = ? AND start_at < ? AND end_at > ?
           AND (status IN ('confirmada','en_curso','procesando_pago') OR (status = 'pendiente_pago' AND hold_expires_at > ?))`,
        input.vehicleId,
        input.endAt,
        input.startAt,
        t,
      );
      if (clash) return fail(409, 'vehiculo_ocupado', 'Este vehículo ya tiene una reserva en ese horario.');

      const av = await computeAvailability(this.env, input.sedeId, input.vehicleTypeId, input.startAt, input.endAt, t);
      let spaceId: string | null = null;
      if (input.spaceId) {
        if (!av.freeSpaces.some((s) => s.id === input.spaceId)) {
          return fail(409, 'espacio_no_disponible', 'El espacio elegido ya no está libre en ese horario.');
        }
        spaceId = input.spaceId;
      } else if (av.pooledFree > 0) {
        spaceId = null;
      } else if (av.freeSpaces.length > 0) {
        spaceId = av.freeSpaces[0]!.id;
      } else {
        return fail(409, 'sin_disponibilidad', 'No quedan espacios para tu vehículo en ese horario.');
      }

      const id = uid('res');
      const code = `PY-${randomCode(6)}`;
      const holdExpiresAt = t + HOLD_MS;
      await run(
        this.env.DB,
        `INSERT INTO reservations (id, code, driver_id, sede_id, vehicle_id, vehicle_type_id, plate, space_id, mode, start_at, end_at,
           status, hold_expires_at, amount_cents, commission_cents, host_amount_cents, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,'pendiente_pago',?,?,?,?,?,?)`,
        id,
        code,
        input.driverId,
        input.sedeId,
        input.vehicleId,
        input.vehicleTypeId,
        input.plate,
        spaceId,
        input.mode,
        input.startAt,
        input.endAt,
        holdExpiresAt,
        input.amountCents,
        input.commissionCents,
        input.hostAmountCents,
        t,
        t,
      );
      await this.scheduleAlarm(holdExpiresAt);
      this.broadcast({ type: 'availability', sedeId: input.sedeId });
      return { ok: true as const, value: { reservationId: id, code, holdExpiresAt, spaceId } };
    });
  }

  async createExtensionHold(input: ExtensionInput): Promise<Result<{ extensionId: string; newEndAt: number; holdExpiresAt: number }>> {
    await this.rememberSede(input.sedeId);
    return this.serialize(async () => {
      const t = now();
      const r = await first<{ id: string; vehicle_type_id: string; space_id: string | null; end_at: number; status: string }>(
        this.env.DB,
        'SELECT id, vehicle_type_id, space_id, end_at, status FROM reservations WHERE id = ?',
        input.reservationId,
      );
      if (!r) return fail(404, 'no_encontrado', 'Reserva no encontrada.');
      const pending = await first<{ id: string }>(
        this.env.DB,
        `SELECT id FROM reservation_extensions WHERE reservation_id = ?
           AND (status = 'procesando_pago' OR (status = 'pendiente_pago' AND hold_expires_at > ?))`,
        r.id,
        t,
      );
      if (pending) return fail(409, 'ampliacion_pendiente', 'Ya tienes una ampliación pendiente de pago.');

      const newEnd = r.end_at + input.hours * 60 * MINUTE;
      const av = await computeAvailability(this.env, input.sedeId, r.vehicle_type_id, r.end_at, newEnd, t, {
        excludeReservationId: r.id,
      });
      const ok = r.space_id ? av.freeSpaces.some((s) => s.id === r.space_id) : av.pooledFree > 0;
      if (!ok) return fail(409, 'sin_disponibilidad', 'No hay disponibilidad para ampliar tu reserva en ese horario.');

      const id = uid('ext');
      const holdExpiresAt = t + HOLD_MS;
      await run(
        this.env.DB,
        `INSERT INTO reservation_extensions (id, reservation_id, hours, old_end_at, new_end_at, amount_cents, commission_cents, status, hold_expires_at, created_at)
         VALUES (?,?,?,?,?,?,?,'pendiente_pago',?,?)`,
        id,
        r.id,
        input.hours,
        r.end_at,
        newEnd,
        input.amountCents,
        input.commissionCents,
        holdExpiresAt,
        t,
      );
      await this.scheduleAlarm(holdExpiresAt);
      return { ok: true as const, value: { extensionId: id, newEndAt: newEnd, holdExpiresAt } };
    });
  }

  async registerWalkIn(input: WalkInInput): Promise<Result<{ entryId: string; ticketCode: string; spaceId: string | null }>> {
    await this.rememberSede(input.sedeId);
    return this.serialize(async () => {
      const t = now();
      const inside = await first<{ id: string }>(
        this.env.DB,
        "SELECT id FROM entries WHERE sede_id = ? AND plate = ? AND status = 'abierta'",
        input.sedeId,
        input.plate,
      );
      if (inside) return fail(409, 'ya_ingreso', 'Este vehículo ya tiene una entrada abierta en la sede.');
      const av = await computeAvailability(this.env, input.sedeId, input.vehicleTypeId, t, t + 2 * 60 * MINUTE, t);
      let spaceId: string | null = null;
      if (input.spaceId) {
        if (!av.freeSpaces.some((s) => s.id === input.spaceId)) return fail(409, 'espacio_no_disponible', 'Ese espacio está ocupado.');
        spaceId = input.spaceId;
      } else if (av.pooledFree <= 0) {
        if (!av.freeSpaces.length) return fail(409, 'sin_disponibilidad', 'No hay espacios libres para este tipo de vehículo.');
        spaceId = av.freeSpaces[0]!.id;
      }
      const id = uid('ent');
      const ticketCode = `T-${randomCode(6)}`;
      await run(
        this.env.DB,
        `INSERT INTO entries (id, ticket_code, sede_id, reservation_id, plate, vehicle_type_id, space_id, phone, entered_at, status, rate_hour_cents, operator_in_id)
         VALUES (?,?,?,NULL,?,?,?,?,?,'abierta',?,?)`,
        id,
        ticketCode,
        input.sedeId,
        input.plate,
        input.vehicleTypeId,
        spaceId,
        input.phone ?? null,
        t,
        input.rateHourCents,
        input.operatorId,
      );
      this.broadcast({ type: 'availability', sedeId: input.sedeId });
      return { ok: true as const, value: { entryId: id, ticketCode, spaceId } };
    });
  }

  /** Avisar a los clientes conectados que cambió la disponibilidad. */
  async notifyChange(sedeId: string): Promise<void> {
    this.broadcast({ type: 'availability', sedeId });
  }

  /** Libera retenciones vencidas de esta sede (también lo hace el cron como respaldo). */
  async expireHolds(): Promise<number> {
    const sedeId = await this.ctx.storage.get<string>('sedeId');
    if (!sedeId) return 0;
    const t = now();
    const n = await run(
      this.env.DB,
      "UPDATE reservations SET status = 'expirada', updated_at = ? WHERE sede_id = ? AND status = 'pendiente_pago' AND hold_expires_at <= ?",
      t,
      sedeId,
      t,
    );
    const m = await run(
      this.env.DB,
      `UPDATE reservation_extensions SET status = 'expirada'
       WHERE status = 'pendiente_pago' AND hold_expires_at <= ? AND reservation_id IN (SELECT id FROM reservations WHERE sede_id = ?)`,
      t,
      sedeId,
    );
    if (n + m > 0) this.broadcast({ type: 'availability', sedeId });
    return n + m;
  }

  async alarm(): Promise<void> {
    await this.expireHolds();
    const sedeId = await this.ctx.storage.get<string>('sedeId');
    if (!sedeId) return;
    const next = await first<{ t: number | null }>(
      this.env.DB,
      `SELECT MIN(t) AS t FROM (
         SELECT hold_expires_at AS t FROM reservations WHERE sede_id = ? AND status = 'pendiente_pago'
         UNION ALL
         SELECT x.hold_expires_at FROM reservation_extensions x JOIN reservations r ON r.id = x.reservation_id
           WHERE r.sede_id = ? AND x.status = 'pendiente_pago')`,
      sedeId,
      sedeId,
    );
    if (next?.t) await this.ctx.storage.setAlarm(Math.max(next.t, Date.now() + 1000));
  }

  /** WebSocket de disponibilidad en vivo (API de hibernación: no cobra mientras espera). */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Se esperaba WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: 'hello' }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === 'ping') ws.send('pong');
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code, 'cerrado');
    } catch {
      /* ya cerrado */
    }
  }

  private broadcast(msg: unknown) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(data);
      } catch {
        /* cliente desconectado */
      }
    }
  }

  private async rememberSede(sedeId: string) {
    const cur = await this.ctx.storage.get<string>('sedeId');
    if (cur !== sedeId) await this.ctx.storage.put('sedeId', sedeId);
  }

  private async scheduleAlarm(at: number) {
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || at < cur) await this.ctx.storage.setAlarm(at);
  }
}

export function coordinator(env: Env, sedeId: string) {
  return env.SEDE_COORDINATOR.get(env.SEDE_COORDINATOR.idFromName(sedeId));
}
