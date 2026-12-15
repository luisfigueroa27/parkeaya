import type { Env } from '../env';
import { all, first, now, run, uid } from '../lib/db';
import { computeAvailability } from './availability';
import { HOUR } from '../lib/time';

/**
 * Guarda el aviso en la bandeja de la app y lo encola como notificación push, para que llegue al
 * panel de notificaciones del celular aunque la app esté cerrada (especificación 004).
 */
export async function notifyUser(env: Env, userId: string, kind: string, title: string, body: string, data?: Record<string, unknown>) {
  const id = uid('ntf');
  await run(
    env.DB,
    'INSERT INTO notifications (id, user_id, kind, title, body, data_json, created_at) VALUES (?,?,?,?,?,?,?)',
    id,
    userId,
    kind,
    title,
    body,
    data ? JSON.stringify(data) : null,
    now(),
  );
  try {
    await env.EMAIL_QUEUE.send({ type: 'push', userId, title, body, data: { ...data, kind, notificationId: id } });
  } catch (err) {
    console.error('No se pudo encolar el aviso push', err);
  }
}

/** Notifica al anfitrión dueño de la sede y a los operadores asignados. */
export async function notifySedeStaff(env: Env, sedeId: string, kind: string, title: string, body: string, data?: Record<string, unknown>) {
  const s = await first<{ host_id: string }>(env.DB, 'SELECT host_id FROM sedes WHERE id = ?', sedeId);
  if (!s) return;
  const ops = await all<{ id: string }>(env.DB, "SELECT id FROM users WHERE role = 'operador' AND sede_id = ? AND active = 1", sedeId);
  for (const id of [s.host_id, ...ops.map((o) => o.id)]) await notifyUser(env, id, kind, title, body, { sedeId, ...data });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

export function emailLayout(title: string, rows: [string, string][], intro: string, footer = '') {
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 0;color:#5E6378;font-size:14px">${escapeHtml(k)}</td><td style="padding:8px 0;text-align:right;font-weight:600;font-size:14px;color:#161A33">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#F1F2F6;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:520px;margin:0 auto;padding:24px">
    <div style="background:#1C2470;border-radius:20px 20px 0 0;padding:20px 24px;color:#fff;font-size:20px;font-weight:700"><span style="display:inline-block;background:#fff;color:#1C2470;border-radius:8px;padding:0 7px;margin-right:8px">P<span style="color:#F4B400">.</span></span>ParkeaYa</div>
    <div style="background:#fff;border-radius:0 0 20px 20px;padding:24px">
      <h1 style="margin:0 0 8px;font-size:20px;color:#161A33">${escapeHtml(title)}</h1>
      <p style="margin:0 0 16px;color:#3B3F58;font-size:15px;line-height:1.5">${escapeHtml(intro)}</p>
      <table style="width:100%;border-collapse:collapse;border-top:1px solid #EEE">${table}</table>
      ${footer ? `<p style="margin:16px 0 0;color:#5E6378;font-size:13px;line-height:1.5">${escapeHtml(footer)}</p>` : ''}
    </div>
  </div></body></html>`;
}

export async function emailUser(env: Env, userId: string, subject: string, intro: string, rows: [string, string][], footer = '') {
  const u = await first<{ email: string }>(env.DB, 'SELECT email FROM users WHERE id = ?', userId);
  if (!u) return;
  const text = [intro, ...rows.map(([k, v]) => `${k}: ${v}`), footer].filter(Boolean).join('\n');
  try {
    await env.EMAIL_QUEUE.send({ to: u.email, subject: `${env.APP_NAME} · ${subject}`, html: emailLayout(subject, rows, intro, footer), text });
  } catch (err) {
    console.error('No se pudo encolar el correo', err);
  }
}

/** Aviso al llegar al 80 % de ocupación (RF-081), con histéresis para no repetirlo. */
export async function checkCapacityAlert(env: Env, sedeId: string) {
  const types = await all<{ vehicle_type_id: string; name: string }>(
    env.DB,
    `SELECT st.vehicle_type_id, vt.name FROM sede_tipos st JOIN vehicle_types vt ON vt.id = st.vehicle_type_id
     WHERE st.sede_id = ? AND st.accepted = 1`,
    sedeId,
  );
  const t = now();
  for (const ty of types) {
    const a = await computeAvailability(env, sedeId, ty.vehicle_type_id, t, t + HOUR, t);
    const total = a.capacityGeneral + a.totalSpaces;
    if (!total) continue;
    const ratio = (total - a.available) / total;
    const st = await first<{ above: number }>(
      env.DB,
      'SELECT above FROM capacity_alerts WHERE sede_id = ? AND vehicle_type_id = ?',
      sedeId,
      ty.vehicle_type_id,
    );
    const above = ratio >= 0.8;
    if (above && !st?.above) {
      await notifySedeStaff(env, sedeId, 'capacidad', 'Capacidad al 80 %', `${ty.name}: quedan ${a.available} de ${total} espacios.`, {
        vehicleTypeId: ty.vehicle_type_id,
      });
    }
    if (!st || Boolean(st.above) !== above) {
      await run(
        env.DB,
        `INSERT INTO capacity_alerts (sede_id, vehicle_type_id, above, updated_at) VALUES (?,?,?,?)
         ON CONFLICT(sede_id, vehicle_type_id) DO UPDATE SET above = excluded.above, updated_at = excluded.updated_at`,
        sedeId,
        ty.vehicle_type_id,
        above ? 1 : 0,
        t,
      );
    }
  }
}
