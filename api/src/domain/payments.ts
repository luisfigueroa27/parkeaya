import type { Env } from '../env';
import { first, now, run, stmt, uid } from '../lib/db';
import { HttpError } from '../lib/http';
import { formatSoles } from '../lib/money';
import { formatLima, MINUTE } from '../lib/time';
import { coordinator } from '../durable/SedeCoordinator';
import { checkCapacityAlert, emailUser, notifySedeStaff, notifyUser } from './notify';
import type { ReservationRow } from './reservations';

export interface PayTarget {
  reservation: ReservationRow;
  extension: { id: string; amount_cents: number; commission_cents: number; new_end_at: number; hours: number; status: string; hold_expires_at: number } | null;
  amountCents: number;
}

export async function loadTarget(env: Env, reservationId: string, extensionId?: string | null): Promise<PayTarget> {
  const reservation = await first<ReservationRow>(env.DB, 'SELECT * FROM reservations WHERE id = ?', reservationId);
  if (!reservation) throw new HttpError(404, 'no_encontrado', 'Reserva no encontrada.');
  if (!extensionId) return { reservation, extension: null, amountCents: reservation.amount_cents };
  const extension = await first<PayTarget['extension'] & {}>(
    env.DB,
    'SELECT id, amount_cents, commission_cents, new_end_at, hours, status, hold_expires_at FROM reservation_extensions WHERE id = ? AND reservation_id = ?',
    extensionId,
    reservationId,
  );
  if (!extension) throw new HttpError(404, 'no_encontrado', 'Ampliación no encontrada.');
  return { reservation, extension, amountCents: extension.amount_cents };
}

/**
 * Bloqueo optimista antes de cobrar: pasa de "pendiente_pago" a "procesando_pago" en una sola
 * sentencia. Si dos toques llegan a la vez, solo uno obtiene el bloqueo y se cobra una vez.
 */
export async function lockForPayment(env: Env, target: PayTarget): Promise<void> {
  const t = now();
  if (target.extension) {
    const n = await run(
      env.DB,
      "UPDATE reservation_extensions SET status = 'procesando_pago' WHERE id = ? AND status = 'pendiente_pago' AND hold_expires_at > ?",
      target.extension.id,
      t,
    );
    if (n) return;
    const cur = await first<{ status: string }>(env.DB, 'SELECT status FROM reservation_extensions WHERE id = ?', target.extension.id);
    if (cur?.status === 'pagada') throw new HttpError(409, 'ya_pagado', 'Esta ampliación ya está pagada.');
    if (cur?.status === 'procesando_pago') throw new HttpError(409, 'pago_en_proceso', 'Tu pago se está procesando.');
    throw new HttpError(410, 'retencion_vencida', 'Pasaron los 10 minutos de retención. Vuelve a solicitar la ampliación.');
  }
  const n = await run(
    env.DB,
    "UPDATE reservations SET status = 'procesando_pago', processing_at = ?, updated_at = ? WHERE id = ? AND status = 'pendiente_pago' AND hold_expires_at > ?",
    t,
    t,
    target.reservation.id,
    t,
  );
  if (n) return;
  const cur = await first<{ status: string }>(env.DB, 'SELECT status FROM reservations WHERE id = ?', target.reservation.id);
  if (cur?.status === 'confirmada' || cur?.status === 'en_curso') throw new HttpError(409, 'ya_pagado', 'Esta reserva ya está pagada.');
  if (cur?.status === 'procesando_pago') throw new HttpError(409, 'pago_en_proceso', 'Tu pago se está procesando.');
  throw new HttpError(410, 'retencion_vencida', 'Pasaron los 10 minutos de retención y liberamos el espacio. Vuelve a reservar.');
}

export async function releaseLock(env: Env, target: PayTarget) {
  if (target.extension) {
    await run(env.DB, "UPDATE reservation_extensions SET status = 'pendiente_pago' WHERE id = ? AND status = 'procesando_pago'", target.extension.id);
  } else {
    await run(env.DB, "UPDATE reservations SET status = 'pendiente_pago', processing_at = NULL WHERE id = ? AND status = 'procesando_pago'", target.reservation.id);
  }
}

export async function recordFailedPayment(env: Env, target: PayTarget, provider: 'culqi' | 'demo', message: string, email: string) {
  await run(
    env.DB,
    'INSERT INTO payments (id, reservation_id, extension_id, provider, amount_cents, status, email, error_message, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uid('pay'),
    target.reservation.id,
    target.extension?.id ?? null,
    provider,
    target.amountCents,
    'fallido',
    email,
    message.slice(0, 300),
    now(),
  );
  // RF-061/RF-082: aviso en la app (sin correo) por pago fallido
  await notifyUser(env, target.reservation.driver_id, 'pago_fallido', 'Pago no aprobado', message, { reservationId: target.reservation.id });
}

/** Confirma la reserva o ampliación tras un cobro exitoso y registra comisión e importes (RF-050, RF-062, RF-063). */
export async function confirmPayment(env: Env, target: PayTarget, provider: 'culqi' | 'demo', chargeId: string | null, email: string) {
  const t = now();
  const r = target.reservation;
  const sede = await first<{ host_id: string; name: string; address: string }>(env.DB, 'SELECT host_id, name, address FROM sedes WHERE id = ?', r.sede_id);
  const hostId = sede?.host_id ?? null;
  const ledger = (beneficiary: string, kind: string, amount: number, availableAt: number) =>
    stmt(
      env.DB,
      'INSERT INTO ledger_entries (id, beneficiary, host_id, sede_id, reservation_id, kind, amount_cents, available_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      uid('led'),
      beneficiary,
      beneficiary === 'anfitrion' ? hostId : null,
      r.sede_id,
      r.id,
      kind,
      amount,
      availableAt,
      t,
    );

  if (target.extension) {
    const x = target.extension;
    const n = await run(env.DB, "UPDATE reservation_extensions SET status = 'pagada' WHERE id = ? AND status = 'procesando_pago'", x.id);
    if (!n) return false;
    const host = x.amount_cents - x.commission_cents;
    await env.DB.batch([
      stmt(
        env.DB,
        `UPDATE reservations SET end_at = ?, amount_cents = amount_cents + ?, commission_cents = commission_cents + ?, host_amount_cents = host_amount_cents + ?,
           notified_extend = 0, notified_end = 0, updated_at = ? WHERE id = ?`,
        x.new_end_at,
        x.amount_cents,
        x.commission_cents,
        host,
        t,
        r.id,
      ),
      stmt(env.DB, 'INSERT INTO payments (id, reservation_id, extension_id, provider, provider_charge_id, amount_cents, status, email, created_at) VALUES (?,?,?,?,?,?,?,?,?)', uid('pay'), r.id, x.id, provider, chargeId, x.amount_cents, 'exitoso', email, t),
      ledger('anfitrion', 'ampliacion', host, x.new_end_at),
      ledger('plataforma', 'comision_ampliacion', x.commission_cents, t),
    ]);
    await notifySedeStaff(env, r.sede_id, 'reserva_ampliada', 'Reserva ampliada', `${r.code} · ${r.plate} hasta ${formatLima(x.new_end_at)}`, { reservationId: r.id });
    await notifyUser(env, r.driver_id, 'reserva_ampliada', 'Ampliación confirmada', `Tu reserva ahora termina ${formatLima(x.new_end_at)}.`, { reservationId: r.id });
    await coordinator(env, r.sede_id).notifyChange(r.sede_id);
    return true;
  }

  const n = await run(
    env.DB,
    "UPDATE reservations SET status = 'confirmada', processing_at = NULL, hold_expires_at = NULL, updated_at = ? WHERE id = ? AND status = 'procesando_pago'",
    t,
    r.id,
  );
  if (!n) return false;
  await env.DB.batch([
    stmt(env.DB, 'INSERT INTO payments (id, reservation_id, extension_id, provider, provider_charge_id, amount_cents, status, email, created_at) VALUES (?,?,NULL,?,?,?,?,?,?)', uid('pay'), r.id, provider, chargeId, r.amount_cents, 'exitoso', email, t),
    // El importe del anfitrión queda disponible al terminar el servicio
    ledger('anfitrion', 'reserva', r.host_amount_cents, r.end_at),
    ledger('plataforma', 'comision', r.commission_cents, t),
  ]);

  await coordinator(env, r.sede_id).notifyChange(r.sede_id);
  await notifySedeStaff(env, r.sede_id, 'nueva_reserva', 'Nueva reserva', `${r.code} · ${r.plate} · ${formatLima(r.start_at)}`, { reservationId: r.id });
  await notifyUser(env, r.driver_id, 'reserva_confirmada', '¡Reserva confirmada!', `${sede?.name ?? 'Tu cochera'} · ${formatLima(r.start_at)}`, { reservationId: r.id });
  const vt = await first<{ name: string }>(env.DB, 'SELECT name FROM vehicle_types WHERE id = ?', r.vehicle_type_id);
  // RF-075: correo de confirmación
  await emailUser(env, r.driver_id, 'Reserva confirmada', 'Tu espacio está reservado. Muestra el código o tu placa al llegar.', [
    ['Código', r.code],
    ['Cochera', sede?.name ?? ''],
    ['Dirección', sede?.address ?? ''],
    ['Vehículo', `${vt?.name ?? ''} · ${r.plate}`],
    ['Ingreso', formatLima(r.start_at)],
    ['Salida', formatLima(r.end_at)],
    ['Importe pagado', formatSoles(r.amount_cents)],
  ], 'Puedes cancelar hasta 1 hora antes del inicio y recibir el 80 % de devolución.');
  await checkCapacityAlert(env, r.sede_id);
  return true;
}

/** Reintento seguro: pagos que quedaron "procesando" por un corte se liberan a los 3 minutos. */
export const PROCESSING_TIMEOUT_MS = 3 * MINUTE;
