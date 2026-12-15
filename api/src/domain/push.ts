import type { Env, PushJob } from '../env';
import { all, now, run } from '../lib/db';
import { MINUTE } from '../lib/time';
import { getExpoReceipts, sendExpoPush } from '../integrations/expo-push';

/** Canal de Android con importancia alta: la notificación aparece arriba de la pantalla, como en WhatsApp. */
export const ANDROID_CHANNEL = 'avisos';
const MAX_DEVICES_PER_USER = 5;

/** Registra (o reasigna) el celular de un usuario. */
export async function savePushToken(env: Env, userId: string, token: string, platform: 'android' | 'ios', deviceName?: string) {
  const t = now();
  await run(
    env.DB,
    `INSERT INTO push_tokens (token, user_id, platform, device_name, created_at, last_seen_at, disabled_at)
     VALUES (?,?,?,?,?,?,NULL)
     ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform,
       device_name = excluded.device_name, last_seen_at = excluded.last_seen_at, disabled_at = NULL`,
    token,
    userId,
    platform,
    deviceName ?? null,
    t,
    t,
  );
  // Solo los últimos celulares usados reciben avisos
  await run(
    env.DB,
    `UPDATE push_tokens SET disabled_at = ? WHERE user_id = ? AND disabled_at IS NULL AND token NOT IN (
       SELECT token FROM push_tokens WHERE user_id = ? AND disabled_at IS NULL ORDER BY last_seen_at DESC LIMIT ?)`,
    t,
    userId,
    userId,
    MAX_DEVICES_PER_USER,
  );
}

export async function disablePushToken(env: Env, token: string) {
  await run(env.DB, 'UPDATE push_tokens SET disabled_at = ? WHERE token = ? AND disabled_at IS NULL', now(), token);
}

export async function disableUserPushTokens(env: Env, userId: string) {
  await run(env.DB, 'UPDATE push_tokens SET disabled_at = ? WHERE user_id = ? AND disabled_at IS NULL', now(), userId);
}

/** Consumidor de la cola: envía el aviso a todos los celulares activos del usuario. */
export async function deliverPush(env: Env, job: PushJob) {
  const tokens = await all<{ token: string }>(
    env.DB,
    `SELECT p.token FROM push_tokens p JOIN users u ON u.id = p.user_id
     WHERE p.user_id = ? AND p.disabled_at IS NULL AND u.active = 1 AND u.deleted_at IS NULL`,
    job.userId,
  );
  if (!tokens.length) return { sent: 0 };
  const tickets = await sendExpoPush(
    env,
    tokens.map((t) => ({
      to: t.token,
      title: job.title,
      body: job.body,
      data: job.data,
      sound: 'default',
      channelId: ANDROID_CHANNEL,
      priority: 'high',
      ttl: 6 * 60 * 60,
    })),
  );
  const t = now();
  const writes: D1PreparedStatement[] = [];
  tickets.forEach((ticket, i) => {
    const token = tokens[i]!.token;
    if (ticket.status === 'ok') writes.push(env.DB.prepare('INSERT OR IGNORE INTO push_tickets (id, token, created_at) VALUES (?,?,?)').bind(ticket.id, token, t));
    else if (ticket.details?.error === 'DeviceNotRegistered') writes.push(env.DB.prepare('UPDATE push_tokens SET disabled_at = ? WHERE token = ?').bind(t, token));
    else console.warn('Expo rechazó un aviso', ticket.message, ticket.details?.error ?? '');
  });
  if (writes.length) await env.DB.batch(writes);
  return { sent: tickets.filter((x) => x.status === 'ok').length };
}

/**
 * Revisa los recibos de los envíos de hace más de 15 minutos: si el celular desinstaló la app,
 * se desactiva su token. Los tickets de más de 24 h se descartan (Expo ya no guarda su recibo).
 */
export async function checkPushReceipts(env: Env) {
  const t = now();
  await run(env.DB, 'DELETE FROM push_tickets WHERE created_at < ?', t - 24 * 60 * MINUTE);
  const pending = await all<{ id: string; token: string }>(env.DB, 'SELECT id, token FROM push_tickets WHERE created_at < ? ORDER BY created_at LIMIT 1000', t - 15 * MINUTE);
  if (!pending.length) return { checked: 0, disabled: 0 };
  const receipts = await getExpoReceipts(env, pending.map((p) => p.id));
  const writes: D1PreparedStatement[] = [];
  let disabled = 0;
  for (const p of pending) {
    const r = receipts[p.id];
    if (!r) continue; // aún no está listo: se revisa en la próxima pasada
    if (r.status === 'error') {
      if (r.details?.error === 'DeviceNotRegistered') {
        writes.push(env.DB.prepare('UPDATE push_tokens SET disabled_at = ? WHERE token = ? AND disabled_at IS NULL').bind(t, p.token));
        disabled++;
      } else console.warn('Recibo de Expo con error', r.message, r.details?.error ?? '');
    }
    writes.push(env.DB.prepare('DELETE FROM push_tickets WHERE id = ?').bind(p.id));
  }
  if (writes.length) await env.DB.batch(writes);
  return { checked: pending.length, disabled };
}
