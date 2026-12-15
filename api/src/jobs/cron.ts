import type { Env } from '../env';
import { all, now, run } from '../lib/db';
import { formatSoles } from '../lib/money';
import { formatHour, formatLima, MINUTE } from '../lib/time';
import { emailUser, notifyUser } from '../domain/notify';
import { PROCESSING_TIMEOUT_MS } from '../domain/payments';
import { coordinator } from '../durable/SedeCoordinator';
import { FAQ_VERSION, reindexFaq } from '../domain/assistant';
import { checkPushReceipts } from '../domain/push';

/** Tarea programada (cada minuto): respaldo de expiración y recordatorios (RF-049, RF-077 a RF-079). */
export async function runScheduled(env: Env) {
  const t = now();

  // 0) Indexa las políticas en Vectorize la primera vez (o cuando cambie su versión)
  if (env.VECTORIZE && (await env.CACHE.get('faq_index_version')) !== FAQ_VERSION) {
    try {
      await reindexFaq(env);
      await env.CACHE.put('faq_index_version', FAQ_VERSION);
    } catch (err) {
      console.error('No se pudo indexar la FAQ en Vectorize', err);
    }
  }

  // 0.1) Cada 15 minutos: recibos de Expo para dejar de avisar a celulares que desinstalaron la app
  if (new Date(t).getUTCMinutes() % 15 === 0) {
    try {
      await checkPushReceipts(env);
    } catch (err) {
      console.error('No se pudieron revisar los recibos de Expo', err);
    }
  }

  // 1) Pagos que quedaron "procesando" por un corte: vuelven a pendiente (o expiran)
  await run(
    env.DB,
    "UPDATE reservations SET status = CASE WHEN hold_expires_at > ? THEN 'pendiente_pago' ELSE 'expirada' END, processing_at = NULL WHERE status = 'procesando_pago' AND processing_at < ?",
    t,
    t - PROCESSING_TIMEOUT_MS,
  );

  // 2) Retenciones vencidas (las alarmas del Durable Object lo hacen al segundo; esto es respaldo)
  const expired = await all<{ sede_id: string }>(
    env.DB,
    "SELECT DISTINCT sede_id FROM reservations WHERE status = 'pendiente_pago' AND hold_expires_at <= ?",
    t,
  );
  await run(env.DB, "UPDATE reservations SET status = 'expirada', updated_at = ? WHERE status = 'pendiente_pago' AND hold_expires_at <= ?", t, t);
  await run(env.DB, "UPDATE reservation_extensions SET status = 'expirada' WHERE status = 'pendiente_pago' AND hold_expires_at <= ?", t);
  for (const e of expired) await coordinator(env, e.sede_id).notifyChange(e.sede_id);

  // 3) RF-077: a la hora de inicio, si el vehículo aún no ingresó
  const noShow = await all<{ id: string; driver_id: string; code: string; name: string; start_at: number; end_at: number }>(
    env.DB,
    `SELECT r.id, r.driver_id, r.code, s.name, r.start_at, r.end_at FROM reservations r JOIN sedes s ON s.id = r.sede_id
     WHERE r.status = 'confirmada' AND r.notified_start = 0 AND r.start_at <= ? AND r.end_at > ?`,
    t,
    t,
  );
  for (const r of noShow) {
    await run(env.DB, 'UPDATE reservations SET notified_start = 1 WHERE id = ?', r.id);
    await notifyUser(env, r.driver_id, 'entrada_pendiente', 'Tu reserva ya empezó', `${r.name} te espera hasta las ${formatHour(r.end_at)}.`, { reservationId: r.id });
    await emailUser(env, r.driver_id, 'Tu reserva ya empezó', 'Aún no registramos el ingreso de tu vehículo. Tu espacio sigue reservado hasta la hora de fin.', [
      ['Código', r.code],
      ['Cochera', r.name],
      ['Válida hasta', formatLima(r.end_at)],
    ]);
  }

  // 4) RF-079: aviso a 20 minutos del fin con opción de ampliar
  const extend = await all<{ id: string; driver_id: string; code: string; name: string; end_at: number; mode: string }>(
    env.DB,
    `SELECT r.id, r.driver_id, r.code, s.name, r.end_at, r.mode FROM reservations r JOIN sedes s ON s.id = r.sede_id
     WHERE r.status IN ('confirmada','en_curso') AND r.notified_extend = 0 AND r.end_at - ? <= ? AND r.end_at > ?`,
    t,
    21 * MINUTE,
    t,
  );
  for (const r of extend) {
    await run(env.DB, 'UPDATE reservations SET notified_extend = 1 WHERE id = ?', r.id);
    await notifyUser(
      env,
      r.driver_id,
      'ampliar',
      'Tu reserva termina en 20 minutos',
      r.mode === 'hora' ? 'Si necesitas más tiempo, amplíala ahora desde la app (sujeto a disponibilidad).' : 'Recuerda retirar tu vehículo a tiempo.',
      { reservationId: r.id },
    );
  }

  // 5) RF-078: recordatorio 10 minutos antes del final
  const ending = await all<{ id: string; driver_id: string; code: string; name: string; end_at: number; late: number }>(
    env.DB,
    `SELECT r.id, r.driver_id, r.code, s.name, r.end_at, st.late_fee_hour_cents AS late FROM reservations r
     JOIN sedes s ON s.id = r.sede_id JOIN sede_tipos st ON st.sede_id = r.sede_id AND st.vehicle_type_id = r.vehicle_type_id
     WHERE r.status = 'en_curso' AND r.notified_end = 0 AND r.end_at - ? <= ? AND r.end_at > ?`,
    t,
    11 * MINUTE,
    t,
  );
  for (const r of ending) {
    await run(env.DB, 'UPDATE reservations SET notified_end = 1 WHERE id = ?', r.id);
    await notifyUser(env, r.driver_id, 'retiro', 'Retira tu vehículo', `Tu reserva en ${r.name} termina a las ${formatHour(r.end_at)}.`, { reservationId: r.id });
    await emailUser(env, r.driver_id, 'Tu reserva termina en 10 minutos', 'Recuerda retirar tu vehículo a tiempo para evitar el cobro por retraso.', [
      ['Código', r.code],
      ['Cochera', r.name],
      ['Fin', formatLima(r.end_at)],
      ['Tarifa por retraso', `${formatSoles(r.late)} por hora iniciada`],
    ]);
  }
}
