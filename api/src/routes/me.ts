import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { requireAuth } from '../lib/auth';
import { hashPassword, verifyPassword } from '../lib/crypto';
import { all, audit, first, now, run, uid } from '../lib/db';
import { badRequest, conflict, notFound } from '../lib/http';
import { body, zEmail, zPassword, zPhone, zPlate } from '../lib/validate';
import { userDto, type UserRow } from './auth';
import { disableUserPushTokens, savePushToken } from '../domain/push';
import { isExpoPushToken } from '../integrations/expo-push';

export const me = new Hono<AppEnv>();
me.use('*', requireAuth());

me.get('/', async (c) => {
  const u = await first<UserRow>(c.env.DB, 'SELECT * FROM users WHERE id = ?', c.var.user.id);
  if (!u) throw notFound();
  const unread = await first<{ n: number }>(c.env.DB, 'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', u.id);
  return c.json({ user: userDto(u), unreadNotifications: unread?.n ?? 0 });
});

me.patch('/', async (c) => {
  const b = await body(c, z.object({ phone: zPhone.optional(), email: zEmail.optional() }));
  if (b.email) {
    const taken = await first(c.env.DB, 'SELECT id FROM users WHERE email = ? AND id <> ?', b.email, c.var.user.id);
    if (taken) throw conflict('Ese correo ya está en uso.', 'email_registrado');
  }
  await run(
    c.env.DB,
    'UPDATE users SET phone = COALESCE(?, phone), email = COALESCE(?, email) WHERE id = ?',
    b.phone ?? null,
    b.email ?? null,
    c.var.user.id,
  );
  const u = (await first<UserRow>(c.env.DB, 'SELECT * FROM users WHERE id = ?', c.var.user.id))!;
  return c.json({ user: userDto(u) });
});

me.post('/password', async (c) => {
  const b = await body(c, z.object({ current: z.string().min(1), next: zPassword }));
  const u = (await first<UserRow>(c.env.DB, 'SELECT * FROM users WHERE id = ?', c.var.user.id))!;
  if (!(await verifyPassword(b.current, u.password_hash))) throw badRequest('La contraseña actual no es correcta.', 'password_actual');
  await run(c.env.DB, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(b.next), u.id);
  await audit(c.env, u.id, 'cambiar_password', 'user', u.id);
  return c.json({ ok: true });
});

// RF-009: no se elimina la cuenta si hay reservas u obligaciones pendientes
me.delete('/', async (c) => {
  const user = c.var.user;
  const activeRes = await first<{ n: number }>(
    c.env.DB,
    `SELECT COUNT(*) AS n FROM reservations r
     WHERE (r.driver_id = ? OR r.sede_id IN (SELECT id FROM sedes WHERE host_id = ?))
       AND r.status IN ('pendiente_pago','procesando_pago','confirmada','en_curso')`,
    user.id,
    user.id,
  );
  if (activeRes?.n) throw conflict('Tienes reservas activas. Podrás eliminar tu cuenta cuando terminen.', 'reservas_activas');
  if (user.role === 'anfitrion') {
    const pendingW = await first<{ n: number }>(
      c.env.DB,
      "SELECT COUNT(*) AS n FROM withdrawals WHERE host_id = ? AND status IN ('solicitada','aprobada')",
      user.id,
    );
    const bal = await first<{ s: number }>(c.env.DB, "SELECT COALESCE(SUM(amount_cents),0) AS s FROM ledger_entries WHERE host_id = ? AND beneficiary = 'anfitrion'", user.id);
    if (pendingW?.n || (bal?.s ?? 0) > 0) {
      throw conflict('Tienes saldo o liquidaciones pendientes. Retíralos antes de eliminar la cuenta.', 'saldo_pendiente');
    }
  }
  const t = now();
  // Se conservan los registros históricos; se liberan DNI y correo para un posible nuevo registro
  await run(
    c.env.DB,
    "UPDATE users SET active = 0, deleted_at = ?, email = 'eliminado+' || id || '@parkeaya.invalid', dni = 'DEL-' || id, phone = NULL WHERE id = ?",
    t,
    user.id,
  );
  await run(c.env.DB, "UPDATE sedes SET published = 0 WHERE host_id = ?", user.id);
  await run(c.env.DB, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', t, user.id);
  await disableUserPushTokens(c.env, user.id);
  await audit(c.env, user.id, 'eliminar_cuenta', 'user', user.id);
  return c.json({ ok: true });
});

// ───────────── Vehículos del conductor (RF-012 a RF-015) ─────────────

me.get('/vehicles', async (c) => {
  const rows = await all(
    c.env.DB,
    `SELECT v.id, v.plate, v.alias, v.active, v.vehicle_type_id AS vehicleTypeId, vt.name AS vehicleTypeName, vt.icon
     FROM vehicles v JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
     WHERE v.user_id = ? ORDER BY v.active DESC, v.created_at`,
    c.var.user.id,
  );
  return c.json({ vehicles: rows.map((r: any) => ({ ...r, active: Boolean(r.active) })) });
});

const vehicleSchema = z.object({ plate: zPlate, vehicleTypeId: z.string(), alias: z.string().trim().max(40).optional() });

async function assertGlobalType(db: D1Database, typeId: string) {
  const t = await first(db, 'SELECT id FROM vehicle_types WHERE id = ? AND host_id IS NULL AND active = 1', typeId);
  if (!t) throw badRequest('Tipo de vehículo no válido.');
}

me.post('/vehicles', async (c) => {
  const b = await body(c, vehicleSchema);
  await assertGlobalType(c.env.DB, b.vehicleTypeId);
  if (await first(c.env.DB, 'SELECT id FROM vehicles WHERE user_id = ? AND plate = ?', c.var.user.id, b.plate)) {
    throw conflict('Ya registraste esa placa.', 'placa_registrada');
  }
  const id = uid('veh');
  await run(
    c.env.DB,
    'INSERT INTO vehicles (id, user_id, plate, vehicle_type_id, alias, active, created_at) VALUES (?,?,?,?,?,1,?)',
    id,
    c.var.user.id,
    b.plate,
    b.vehicleTypeId,
    b.alias ?? null,
    now(),
  );
  return c.json({ id }, 201);
});

me.patch('/vehicles/:id', async (c) => {
  const b = await body(c, vehicleSchema.partial().extend({ active: z.boolean().optional() }));
  const v = await first<{ id: string }>(c.env.DB, 'SELECT id FROM vehicles WHERE id = ? AND user_id = ?', c.req.param('id'), c.var.user.id);
  if (!v) throw notFound('Vehículo no encontrado.');
  if (b.vehicleTypeId) await assertGlobalType(c.env.DB, b.vehicleTypeId);
  if (b.plate) {
    const dup = await first(c.env.DB, 'SELECT id FROM vehicles WHERE user_id = ? AND plate = ? AND id <> ?', c.var.user.id, b.plate, v.id);
    if (dup) throw conflict('Ya registraste esa placa.', 'placa_registrada');
  }
  await run(
    c.env.DB,
    `UPDATE vehicles SET plate = COALESCE(?, plate), vehicle_type_id = COALESCE(?, vehicle_type_id),
       alias = COALESCE(?, alias), active = COALESCE(?, active) WHERE id = ?`,
    b.plate ?? null,
    b.vehicleTypeId ?? null,
    b.alias ?? null,
    b.active === undefined ? null : b.active ? 1 : 0,
    v.id,
  );
  return c.json({ ok: true });
});

// ───────────── Notificaciones ─────────────

// ───────────── Notificaciones push (especificación 004) ─────────────

// La app registra el token de Expo de este celular al iniciar sesión y en cada apertura
me.post('/push-token', async (c) => {
  const b = await body(
    c,
    z.object({
      token: z.string().refine(isExpoPushToken, 'Token de notificaciones inválido.'),
      platform: z.enum(['android', 'ios']),
      deviceName: z.string().trim().max(80).optional(),
    }),
  );
  await savePushToken(c.env, c.var.user.id, b.token, b.platform, b.deviceName);
  return c.json({ ok: true });
});

me.get('/notifications', async (c) => {
  const rows = await all<{ id: string; kind: string; title: string; body: string; data_json: string | null; read_at: number | null; created_at: number }>(
    c.env.DB,
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60',
    c.var.user.id,
  );
  return c.json({
    notifications: rows.map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      data: n.data_json ? JSON.parse(n.data_json) : null,
      read: Boolean(n.read_at),
      createdAt: n.created_at,
    })),
  });
});

me.post('/notifications/read', async (c) => {
  const b = await body(c, z.object({ ids: z.array(z.string()).optional() }));
  if (b.ids?.length) {
    for (const id of b.ids) await run(c.env.DB, 'UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', now(), id, c.var.user.id);
  } else {
    await run(c.env.DB, 'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), c.var.user.id);
  }
  return c.json({ ok: true });
});
