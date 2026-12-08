import type { Env } from '../env';
import { all, first, now, parseJson, stmt, uid } from '../lib/db';
import { HttpError, badRequest } from '../lib/http';
import { CANCEL_REFUND_RATE, formatSoles, splitCommission } from '../lib/money';
import { DAY, HOUR, MINUTE, formatLima, limaDateString, limaDateToUtc } from '../lib/time';
import { publicFileUrl } from '../lib/files';
import { dayWindow, parseSchedule, validateHourWindow } from './schedule';
import { quoteDays, quoteHours, type Rate } from './pricing';
import type { SedeRow } from './sedes';
import { emailUser, notifySedeStaff, notifyUser } from './notify';
import { createRefund } from '../integrations/culqi';
import { coordinator } from '../durable/SedeCoordinator';

export const MAX_ADVANCE_MS = 7 * DAY; // RF-041
export const CANCEL_LIMIT_MS = HOUR; // RF-052
export const EXTEND_LIMIT_MS = 20 * MINUTE; // RF-055

export type TimingInput =
  | { mode: 'hora'; start: number; hours: number }
  | { mode: 'dia'; startDate: string; endDate: string };

export interface Window {
  startAt: number;
  endAt: number;
  units: number; // horas o días
}

/** Calcula y valida el intervalo de una reserva según la modalidad y el horario de la sede. */
export function resolveWindow(sede: SedeRow, input: TimingInput, nowMs: number): Window {
  const sched = parseSchedule(sede.schedule_json);
  const allowsOvernight = Boolean(sede.allows_overnight);
  if (sede.modes !== 'ambas' && sede.modes !== input.mode) {
    throw badRequest(sede.modes === 'hora' ? 'Esta cochera solo acepta reservas por horas.' : 'Esta cochera solo acepta reservas por días.', 'modalidad');
  }
  if (input.mode === 'hora') {
    const startAt = Math.max(input.start, nowMs);
    if (input.start < nowMs - 5 * MINUTE) throw badRequest('La hora de inicio ya pasó.', 'inicio_pasado');
    if (startAt - nowMs > MAX_ADVANCE_MS) throw badRequest('Solo puedes reservar con hasta 7 días de anticipación.', 'anticipacion');
    if (!Number.isInteger(input.hours) || input.hours < 1 || input.hours > 72) throw badRequest('La duración mínima es de 1 hora.', 'duracion');
    const endAt = startAt + input.hours * HOUR;
    const err = validateHourWindow(sched, startAt, endAt, allowsOvernight);
    if (err) throw badRequest(err, 'horario');
    return { startAt, endAt, units: input.hours };
  }
  const d0 = limaDateToUtc(input.startDate);
  const d1 = limaDateToUtc(input.endDate);
  if (d1 < d0) throw badRequest('La fecha de salida debe ser igual o posterior a la de ingreso.', 'fechas');
  const days = Math.round((d1 - d0) / DAY) + 1;
  if (days > 7) throw badRequest('Puedes reservar hasta 7 días seguidos.', 'duracion');
  if (days > 1 && !allowsOvernight) throw badRequest('Esta cochera no permite dejar el vehículo de noche; reserva un solo día.', 'nocturno');
  if (d0 < limaDateToUtc(limaDateString(nowMs))) throw badRequest('La fecha de ingreso ya pasó.', 'inicio_pasado');
  if (d0 - nowMs > MAX_ADVANCE_MS) throw badRequest('Solo puedes reservar con hasta 7 días de anticipación.', 'anticipacion');
  const w0 = dayWindow(sched, input.startDate);
  const w1 = dayWindow(sched, input.endDate);
  if (!w0 || !w1) throw badRequest('La cochera está cerrada en alguna de las fechas elegidas.', 'horario');
  const startAt = Math.max(w0.start, nowMs);
  if (startAt >= w1.end) throw badRequest('La cochera ya cerró por hoy. Elige otra fecha.', 'horario');
  return { startAt, endAt: w1.end, units: days };
}

export function priceFor(rate: Rate, mode: 'hora' | 'dia', units: number) {
  const amount = mode === 'hora' ? quoteHours(rate, units) : quoteDays(rate, units);
  const { commission, host } = splitCommission(amount);
  return { amountCents: amount, commissionCents: commission, hostAmountCents: host };
}

export interface ReservationRow {
  id: string;
  code: string;
  driver_id: string;
  sede_id: string;
  vehicle_id: string;
  vehicle_type_id: string;
  plate: string;
  space_id: string | null;
  mode: 'hora' | 'dia';
  start_at: number;
  end_at: number;
  status: 'pendiente_pago' | 'procesando_pago' | 'confirmada' | 'en_curso' | 'finalizada' | 'cancelada' | 'expirada';
  hold_expires_at: number | null;
  processing_at: number | null;
  amount_cents: number;
  commission_cents: number;
  host_amount_cents: number;
  refund_cents: number;
  cancelled_at: number | null;
  cancel_policy: string | null;
  created_at: number;
}

/** Vista de una reserva para la app del conductor. */
export async function reservationView(env: Env, r: ReservationRow) {
  const sede = await first<SedeRow>(env.DB, 'SELECT * FROM sedes WHERE id = ?', r.sede_id);
  const vt = await first<{ name: string; icon: string }>(env.DB, 'SELECT name, icon FROM vehicle_types WHERE id = ?', r.vehicle_type_id);
  const space = r.space_id ? await first<{ label: string }>(env.DB, 'SELECT label FROM spaces WHERE id = ?', r.space_id) : null;
  const entry = await first<{ entered_at: number; exited_at: number | null; amount_cents: number }>(
    env.DB,
    'SELECT entered_at, exited_at, amount_cents FROM entries WHERE reservation_id = ?',
    r.id,
  );
  const ext = await all<{ id: string; hours: number; status: string; amount_cents: number; new_end_at: number; hold_expires_at: number }>(
    env.DB,
    "SELECT id, hours, status, amount_cents, new_end_at, hold_expires_at FROM reservation_extensions WHERE reservation_id = ? AND status <> 'expirada' ORDER BY created_at",
    r.id,
  );
  const t = now();
  const canCancel = (r.status === 'confirmada' && t < r.start_at) || r.status === 'pendiente_pago';
  const refundIfCancel = r.status === 'confirmada' && r.start_at - t >= CANCEL_LIMIT_MS ? Math.round(r.amount_cents * CANCEL_REFUND_RATE) : 0;
  const canExtend = (r.status === 'confirmada' || r.status === 'en_curso') && r.end_at - t > EXTEND_LIMIT_MS && r.mode === 'hora';
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    mode: r.mode,
    startAt: r.start_at,
    endAt: r.end_at,
    startLabel: formatLima(r.start_at),
    endLabel: formatLima(r.end_at),
    holdExpiresAt: r.status === 'pendiente_pago' ? r.hold_expires_at : null,
    amountCents: r.amount_cents,
    refundCents: r.refund_cents,
    plate: r.plate,
    vehicleType: vt,
    spaceLabel: space?.label ?? null,
    cancelPolicy: r.cancel_policy,
    entry: entry ? { enteredAt: entry.entered_at, exitedAt: entry.exited_at, extraChargeCents: entry.amount_cents } : null,
    extensions: ext.map((x) => ({ id: x.id, hours: x.hours, status: x.status, amountCents: x.amount_cents, newEndAt: x.new_end_at })),
    sede: sede
      ? {
          id: sede.id,
          name: sede.name,
          address: sede.address,
          lat: sede.lat,
          lng: sede.lng,
          coverUrl: publicFileUrl(env, sede.cover_key),
          onsiteMethods: parseJson<string[]>(sede.onsite_methods, []),
        }
      : null,
    actions: { canCancel, refundIfCancelCents: refundIfCancel, canExtend, canPay: r.status === 'pendiente_pago' && (r.hold_expires_at ?? 0) > t },
    createdAt: r.created_at,
  };
}

/**
 * Cancelación por el conductor (RF-052, RF-053, RF-054).
 *  - Pendiente de pago: se libera la retención.
 *  - Confirmada con ≥ 1 h de anticipación: devolución del 80 % por Culqi; el 20 % queda para ParkeaYa.
 *  - Confirmada con < 1 h: se cancela sin devolución.
 */
export async function cancelReservation(env: Env, r: ReservationRow, actorId: string) {
  const t = now();
  if (r.status === 'pendiente_pago') {
    const n = (await env.DB.prepare("UPDATE reservations SET status = 'cancelada', cancelled_at = ?, cancel_policy = 'sin_pago', updated_at = ? WHERE id = ? AND status = 'pendiente_pago'").bind(t, t, r.id).run()).meta.changes;
    if (!n) throw new HttpError(409, 'estado', 'La reserva cambió de estado. Actualiza la pantalla.');
    await coordinator(env, r.sede_id).notifyChange(r.sede_id);
    return { refundCents: 0, policy: 'sin_pago' };
  }
  if (r.status !== 'confirmada') throw new HttpError(409, 'no_cancelable', 'Esta reserva ya no se puede cancelar.');
  if (t >= r.start_at) throw new HttpError(409, 'no_cancelable', 'La reserva ya empezó; no se puede cancelar.');

  const withRefund = r.start_at - t >= CANCEL_LIMIT_MS;
  const policy = withRefund ? 'devolucion_80' : 'sin_devolucion';
  // Bloqueo atómico: solo una cancelación gana
  const locked = (await env.DB.prepare("UPDATE reservations SET status = 'cancelada', cancelled_at = ?, cancel_policy = ?, updated_at = ? WHERE id = ? AND status = 'confirmada'").bind(t, policy, t, r.id).run()).meta.changes;
  if (!locked) throw new HttpError(409, 'estado', 'La reserva cambió de estado. Actualiza la pantalla.');

  let refundCents = 0;
  if (withRefund) {
    refundCents = Math.round(r.amount_cents * CANCEL_REFUND_RATE);
    const pay = await first<{ id: string; provider: string; provider_charge_id: string | null }>(
      env.DB,
      "SELECT id, provider, provider_charge_id FROM payments WHERE reservation_id = ? AND extension_id IS NULL AND status = 'exitoso'",
      r.id,
    );
    let refundId: string | null = null;
    if (pay?.provider === 'culqi' && pay.provider_charge_id) {
      const rf = await createRefund(env, pay.provider_charge_id, refundCents);
      if (!rf.ok) {
        // Se revierte la cancelación para que el conductor pueda reintentar
        await env.DB.prepare("UPDATE reservations SET status = 'confirmada', cancelled_at = NULL, cancel_policy = NULL WHERE id = ?").bind(r.id).run();
        throw new HttpError(502, 'devolucion_fallida', `No pudimos procesar la devolución con Culqi (${rf.message}). Inténtalo nuevamente.`);
      }
      refundId = rf.refundId ?? null;
    }
    const host = await first<{ host_id: string }>(env.DB, 'SELECT host_id FROM sedes WHERE id = ?', r.sede_id);
    const retained = r.amount_cents - refundCents;
    await env.DB.batch([
      stmt(env.DB, 'UPDATE reservations SET refund_cents = ? WHERE id = ?', refundCents, r.id),
      ...(pay
        ? [
            stmt(env.DB, "UPDATE payments SET status = 'reembolso_parcial', refunded_cents = ? WHERE id = ?", refundCents, pay.id),
            stmt(env.DB, 'INSERT INTO refunds (id, payment_id, provider_refund_id, amount_cents, status, created_at) VALUES (?,?,?,?,?,?)', uid('rfd'), pay.id, refundId, refundCents, 'procesada', t),
          ]
        : []),
      // Reverso de lo atribuido al anfitrión y de la comisión; el 20 % retenido es ingreso de ParkeaYa (sin segunda comisión)
      // El reverso usa la misma fecha de disponibilidad que el abono original para que se anulen entre sí
      stmt(env.DB, 'INSERT INTO ledger_entries (id, beneficiary, host_id, sede_id, reservation_id, kind, amount_cents, available_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)', uid('led'), 'anfitrion', host?.host_id ?? null, r.sede_id, r.id, 'reverso_reserva', -r.host_amount_cents, r.end_at, t),
      stmt(env.DB, 'INSERT INTO ledger_entries (id, beneficiary, host_id, sede_id, reservation_id, kind, amount_cents, available_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)', uid('led'), 'plataforma', null, r.sede_id, r.id, 'reverso_comision', -r.commission_cents, t, t),
      stmt(env.DB, 'INSERT INTO ledger_entries (id, beneficiary, host_id, sede_id, reservation_id, kind, amount_cents, available_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)', uid('led'), 'plataforma', null, r.sede_id, r.id, 'retencion_cancelacion', retained, t, t),
      stmt(env.DB, 'INSERT INTO ledger_entries (id, beneficiary, host_id, sede_id, reservation_id, kind, amount_cents, available_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)', uid('led'), 'conductor', null, r.sede_id, r.id, 'devolucion', refundCents, t, t),
    ]);
  }

  await coordinator(env, r.sede_id).notifyChange(r.sede_id);
  const sede = await first<{ name: string }>(env.DB, 'SELECT name FROM sedes WHERE id = ?', r.sede_id);
  await notifySedeStaff(env, r.sede_id, 'reserva_cancelada', 'Reserva cancelada', `${r.code} · ${r.plate} · ${formatLima(r.start_at)}`, { reservationId: r.id });
  await notifyUser(env, r.driver_id, 'reserva_cancelada', 'Reserva cancelada', withRefund ? `Te devolveremos ${formatSoles(refundCents)}.` : 'Cancelaste con menos de 1 hora: no aplica devolución.', { reservationId: r.id });
  await emailUser(
    env,
    r.driver_id,
    'Reserva cancelada',
    withRefund
      ? 'Cancelaste con al menos una hora de anticipación. Te devolveremos el 80 % del importe.'
      : 'Cancelaste con menos de una hora de anticipación, por lo que no corresponde devolución.',
    [
      ['Código', r.code],
      ['Cochera', sede?.name ?? ''],
      ['Inicio', formatLima(r.start_at)],
      ['Importe pagado', formatSoles(r.amount_cents)],
      ['Devolución', formatSoles(refundCents)],
      ...(withRefund ? ([['Plazo estimado', '2 a 3 días hábiles']] as [string, string][]) : []),
    ],
  );
  void actorId;
  return { refundCents, policy };
}
