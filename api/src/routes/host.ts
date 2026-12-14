import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Env } from '../env';
import { requireAuth } from '../lib/auth';
import { hashPassword } from '../lib/crypto';
import { all, audit, first, now, parseJson, placeholders, run, stmt, uid } from '../lib/db';
import { publicFileUrl, signedFileUrl, storeImage } from '../lib/files';
import { badRequest, conflict, forbidden, notFound, tooMany } from '../lib/http';
import { MIN_WITHDRAWAL_CENTS } from '../lib/money';
import { limaDateToUtc, DAY, formatLima } from '../lib/time';
import { body, query, zCents, zDate, zDni, zEmail, zHHMM, zPassword, zPhone } from '../lib/validate';
import { lookupDni } from '../integrations/dni';
import { notifyUser } from '../domain/notify';
import { hhmmToMinutes } from '../lib/time';
import { scheduleSummary, type SedeRow } from '../domain/sedes';
import { parseSchedule } from '../domain/schedule';
import { reservationView, type ReservationRow } from '../domain/reservations';
import { coordinator } from '../durable/SedeCoordinator';

export const host = new Hono<AppEnv>();
host.use('*', requireAuth('anfitrion'));

const ONSITE = ['efectivo', 'yape', 'plin', 'transferencia', 'tarjeta'] as const;

const tipoSchema = z.object({
  vehicleTypeId: z.string(),
  accepted: z.boolean(),
  capacityGeneral: z.number().int().min(0).max(1000),
  priceHourCents: zCents,
  priceDayCents: zCents,
  lateFeeHourCents: zCents,
});

const sedeSchema = z
  .object({
    name: z.string().trim().min(3).max(80),
    description: z.string().trim().max(600).default(''),
    address: z.string().trim().min(5).max(160),
    district: z.string().trim().max(60).default(''),
    lat: z.number().min(-18.5).max(0.1),
    lng: z.number().min(-81.5).max(-68.5),
    schedule: z.object({
      is24h: z.boolean(),
      days: z.array(z.object({ open: zHHMM, close: zHHMM, closed: z.boolean() })).length(7),
    }),
    allowsOvernight: z.boolean().default(false),
    modes: z.enum(['hora', 'dia', 'ambas']).default('ambas'),
    onsiteMethods: z.array(z.enum(ONSITE)).min(1).default(['efectivo', 'yape']),
    features: z.array(z.string().max(30)).max(10).default([]),
    tipos: z.array(tipoSchema).min(1),
  })
  .superRefine((s, ctx) => {
    if (!s.schedule.is24h) {
      s.schedule.days.forEach((d, i) => {
        if (!d.closed && hhmmToMinutes(d.open) >= hhmmToMinutes(d.close)) {
          ctx.addIssue({ code: 'custom', path: ['schedule', 'days', i], message: 'la apertura debe ser antes del cierre' });
        }
      });
      if (s.schedule.days.every((d) => d.closed)) ctx.addIssue({ code: 'custom', path: ['schedule'], message: 'la sede debe abrir al menos un día' });
    }
    const accepted = s.tipos.filter((t) => t.accepted);
    if (!accepted.length) ctx.addIssue({ code: 'custom', path: ['tipos'], message: 'acepta al menos un tipo de vehículo' });
    for (const t of accepted) {
      if (t.priceHourCents <= 0) ctx.addIssue({ code: 'custom', path: ['tipos'], message: 'la tarifa por hora debe ser mayor a 0' });
      if (s.modes !== 'hora' && t.priceDayCents <= 0) ctx.addIssue({ code: 'custom', path: ['tipos'], message: 'la tarifa por día debe ser mayor a 0' });
    }
  });

async function ownSede(env: Env, hostId: string, sedeId: string) {
  const s = await first<SedeRow>(env.DB, 'SELECT * FROM sedes WHERE id = ?', sedeId);
  if (!s) throw notFound('Sede no encontrada.');
  if (s.host_id !== hostId) throw forbidden('Esta sede no te pertenece.');
  return s;
}

async function assertUsableTypes(env: Env, hostId: string, ids: string[]) {
  if (!ids.length) return;
  const rows = await all<{ id: string }>(
    env.DB,
    `SELECT id FROM vehicle_types WHERE id IN (${placeholders(ids.length)}) AND active = 1 AND (host_id IS NULL OR host_id = ?)`,
    ...ids,
    hostId,
  );
  if (rows.length !== new Set(ids).size) throw badRequest('Hay tipos de vehículo no válidos.');
}

function tipoStatements(env: Env, sedeId: string, tipos: z.infer<typeof tipoSchema>[]) {
  return [
    stmt(env.DB, 'DELETE FROM sede_tipos WHERE sede_id = ?', sedeId),
    ...tipos.map((t) =>
      stmt(
        env.DB,
        'INSERT INTO sede_tipos (sede_id, vehicle_type_id, accepted, capacity_general, price_hour_cents, price_day_cents, late_fee_hour_cents) VALUES (?,?,?,?,?,?,?)',
        sedeId,
        t.vehicleTypeId,
        t.accepted ? 1 : 0,
        t.capacityGeneral,
        t.priceHourCents,
        t.priceDayCents,
        t.lateFeeHourCents,
      ),
    ),
  ];
}

async function notifyAdmins(env: Env, title: string, text: string, data: Record<string, unknown>) {
  const admins = await all<{ id: string }>(env.DB, "SELECT id FROM users WHERE role = 'admin' AND active = 1");
  for (const a of admins) await notifyUser(env, a.id, 'sede_pendiente', title, text, data);
}

async function hostSedeView(env: Env, s: SedeRow) {
  const files = await all<{ id: string; kind: string; r2_key: string }>(env.DB, 'SELECT id, kind, r2_key FROM sede_files WHERE sede_id = ? ORDER BY position, created_at', s.id);
  const tipos = await all<{ vehicle_type_id: string; name: string; accepted: number; capacity_general: number; price_hour_cents: number; price_day_cents: number; late_fee_hour_cents: number }>(
    env.DB,
    'SELECT st.*, vt.name FROM sede_tipos st JOIN vehicle_types vt ON vt.id = st.vehicle_type_id WHERE st.sede_id = ?',
    s.id,
  );
  const spaces = await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM spaces WHERE sede_id = ? AND active = 1', s.id);
  const sched = parseSchedule(s.schedule_json);
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    address: s.address,
    district: s.district,
    lat: s.lat,
    lng: s.lng,
    status: s.status,
    rejectionReason: s.rejection_reason,
    published: Boolean(s.published),
    schedule: sched,
    scheduleSummary: scheduleSummary(sched),
    allowsOvernight: Boolean(s.allows_overnight),
    modes: s.modes,
    onsiteMethods: parseJson<string[]>(s.onsite_methods, []),
    features: parseJson<string[]>(s.features, []),
    coverUrl: publicFileUrl(env, s.cover_key),
    photos: files.filter((f) => f.kind === 'foto').map((f) => ({ id: f.id, url: publicFileUrl(env, f.r2_key) })),
    receipts: await Promise.all(files.filter((f) => f.kind === 'recibo').map(async (f) => ({ id: f.id, url: await signedFileUrl(env, f.r2_key) }))),
    tipos: tipos.map((t) => ({
      vehicleTypeId: t.vehicle_type_id,
      name: t.name,
      accepted: Boolean(t.accepted),
      capacityGeneral: t.capacity_general,
      priceHourCents: t.price_hour_cents,
      priceDayCents: t.price_day_cents,
      lateFeeHourCents: t.late_fee_hour_cents,
    })),
    spacesCount: spaces?.n ?? 0,
    createdAt: s.created_at,
  };
}

// ───────────── Sedes ─────────────

host.get('/sedes', async (c) => {
  const rows = await all<SedeRow>(c.env.DB, 'SELECT * FROM sedes WHERE host_id = ? ORDER BY created_at', c.var.user.id);
  return c.json({ sedes: await Promise.all(rows.map((s) => hostSedeView(c.env, s))) });
});

host.get('/sedes/:id', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  return c.json({ sede: await hostSedeView(c.env, s) });
});

// RF-016, RF-017, RF-028 y RF-033: la primera sede queda pendiente; las siguientes se aprueban solas
host.post('/sedes', async (c) => {
  const b = await body(c, sedeSchema);
  await assertUsableTypes(c.env, c.var.user.id, b.tipos.map((t) => t.vehicleTypeId));
  const approved = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM sedes WHERE host_id = ? AND status = 'aprobada'", c.var.user.id);
  const autoApprove = (approved?.n ?? 0) > 0;
  const id = uid('sede');
  const t = now();
  await c.env.DB.batch([
    stmt(
      c.env.DB,
      `INSERT INTO sedes (id, host_id, name, description, address, district, lat, lng, status, published, schedule_json, allows_overnight, modes, onsite_methods, features, created_at, updated_at, approved_at)
       VALUES (?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?)`,
      id,
      c.var.user.id,
      b.name,
      b.description,
      b.address,
      b.district,
      b.lat,
      b.lng,
      autoApprove ? 'aprobada' : 'pendiente',
      JSON.stringify(b.schedule),
      b.allowsOvernight ? 1 : 0,
      b.modes,
      JSON.stringify(b.onsiteMethods),
      JSON.stringify(b.features),
      t,
      t,
      autoApprove ? t : null,
    ),
    ...tipoStatements(c.env, id, b.tipos),
  ]);
  await audit(c.env, c.var.user.id, autoApprove ? 'sede_creada_aprobada' : 'sede_creada_pendiente', 'sede', id);
  if (!autoApprove) await notifyAdmins(c.env, 'Sede pendiente de aprobación', b.name, { sedeId: id }); // RF-030
  const s = (await first<SedeRow>(c.env.DB, 'SELECT * FROM sedes WHERE id = ?', id))!;
  return c.json({ sede: await hostSedeView(c.env, s), autoApproved: autoApprove }, 201);
});

host.put('/sedes/:id', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  const b = await body(c, sedeSchema);
  await assertUsableTypes(c.env, c.var.user.id, b.tipos.map((t) => t.vehicleTypeId));
  await c.env.DB.batch([
    stmt(
      c.env.DB,
      `UPDATE sedes SET name = ?, description = ?, address = ?, district = ?, lat = ?, lng = ?, schedule_json = ?, allows_overnight = ?,
         modes = ?, onsite_methods = ?, features = ?, updated_at = ? WHERE id = ?`,
      b.name,
      b.description,
      b.address,
      b.district,
      b.lat,
      b.lng,
      JSON.stringify(b.schedule),
      b.allowsOvernight ? 1 : 0,
      b.modes,
      JSON.stringify(b.onsiteMethods),
      JSON.stringify(b.features),
      now(),
      s.id,
    ),
    ...tipoStatements(c.env, s.id, b.tipos),
  ]);
  await coordinator(c.env, s.id).notifyChange(s.id);
  const fresh = (await first<SedeRow>(c.env.DB, 'SELECT * FROM sedes WHERE id = ?', s.id))!;
  return c.json({ sede: await hostSedeView(c.env, fresh) });
});

// RF-032: reenviar a revisión tras un rechazo
host.post('/sedes/:id/submit', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  if (s.status !== 'rechazada') throw badRequest('Solo puedes reenviar una sede rechazada.');
  await run(c.env.DB, "UPDATE sedes SET status = 'pendiente', rejection_reason = NULL, updated_at = ? WHERE id = ?", now(), s.id);
  await notifyAdmins(c.env, 'Sede reenviada a revisión', s.name, { sedeId: s.id });
  await audit(c.env, c.var.user.id, 'sede_reenviada', 'sede', s.id);
  return c.json({ ok: true });
});

host.patch('/sedes/:id/published', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  const b = await body(c, z.object({ published: z.boolean() }));
  await run(c.env.DB, 'UPDATE sedes SET published = ?, updated_at = ? WHERE id = ?', b.published ? 1 : 0, now(), s.id);
  return c.json({ ok: true });
});

// RF-029: fotografías (públicas) y recibo de luz o agua (privado), solo imágenes
host.post('/sedes/:id/files', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  const kind = c.req.query('kind') === 'recibo' ? 'recibo' : 'foto';
  const count = await first<{ n: number }>(c.env.DB, 'SELECT COUNT(*) AS n FROM sede_files WHERE sede_id = ? AND kind = ?', s.id, kind);
  if (kind === 'foto' && (count?.n ?? 0) >= 8) throw badRequest('Máximo 8 fotos por sede.');
  if (kind === 'recibo' && (count?.n ?? 0) >= 2) throw badRequest('Máximo 2 imágenes de recibo.');
  const form = await c.req.formData();
  const stored = await storeImage(c.env, form, kind === 'foto' ? `public/sedes/${s.id}` : `private/sedes/${s.id}`);
  const id = uid('file');
  await run(
    c.env.DB,
    'INSERT INTO sede_files (id, sede_id, kind, r2_key, position, created_at) VALUES (?,?,?,?,?,?)',
    id,
    s.id,
    kind,
    stored.key,
    count?.n ?? 0,
    now(),
  );
  if (kind === 'foto' && !s.cover_key) await run(c.env.DB, 'UPDATE sedes SET cover_key = ? WHERE id = ?', stored.key, s.id);
  return c.json({ id, kind, url: kind === 'foto' ? publicFileUrl(c.env, stored.key) : await signedFileUrl(c.env, stored.key) }, 201);
});

host.delete('/sedes/:id/files/:fileId', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  const f = await first<{ id: string; r2_key: string; kind: string }>(c.env.DB, 'SELECT id, r2_key, kind FROM sede_files WHERE id = ? AND sede_id = ?', c.req.param('fileId'), s.id);
  if (!f) throw notFound('Archivo no encontrado.');
  if (f.kind === 'foto') {
    const photos = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM sede_files WHERE sede_id = ? AND kind = 'foto'", s.id);
    if ((photos?.n ?? 0) <= 1 && s.status !== 'aprobada') throw badRequest('La sede necesita al menos una foto para su revisión.');
  }
  await c.env.FILES.delete(f.r2_key);
  await run(c.env.DB, 'DELETE FROM sede_files WHERE id = ?', f.id);
  if (s.cover_key === f.r2_key) {
    const next = await first<{ r2_key: string }>(c.env.DB, "SELECT r2_key FROM sede_files WHERE sede_id = ? AND kind = 'foto' ORDER BY position LIMIT 1", s.id);
    await run(c.env.DB, 'UPDATE sedes SET cover_key = ? WHERE id = ?', next?.r2_key ?? null, s.id);
  }
  return c.json({ ok: true });
});

// ───────────── Espacios individuales (RF-021, RF-023) ─────────────

host.get('/sedes/:id/spaces', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  const rows = await all<{ id: string; label: string; active: number; types: string | null }>(
    c.env.DB,
    `SELECT sp.id, sp.label, sp.active, GROUP_CONCAT(st.vehicle_type_id) AS types
     FROM spaces sp LEFT JOIN space_types st ON st.space_id = sp.id WHERE sp.sede_id = ? GROUP BY sp.id ORDER BY sp.label`,
    s.id,
  );
  return c.json({ spaces: rows.map((r) => ({ id: r.id, label: r.label, active: Boolean(r.active), vehicleTypeIds: r.types ? r.types.split(',') : [] })) });
});

const spaceSchema = z.object({ label: z.string().trim().min(1).max(20), vehicleTypeIds: z.array(z.string()).min(1) });

host.post('/sedes/:id/spaces', async (c) => {
  const s = await ownSede(c.env, c.var.user.id, c.req.param('id'));
  const b = await body(c, spaceSchema);
  await assertUsableTypes(c.env, c.var.user.id, b.vehicleTypeIds);
  if (await first(c.env.DB, 'SELECT id FROM spaces WHERE sede_id = ? AND label = ?', s.id, b.label)) throw conflict('Ya existe un espacio con ese nombre.');
  const id = uid('spc');
  await c.env.DB.batch([
    stmt(c.env.DB, 'INSERT INTO spaces (id, sede_id, label, active, created_at) VALUES (?,?,?,1,?)', id, s.id, b.label, now()),
    ...b.vehicleTypeIds.map((t) => stmt(c.env.DB, 'INSERT INTO space_types (space_id, vehicle_type_id) VALUES (?,?)', id, t)),
  ]);
  await coordinator(c.env, s.id).notifyChange(s.id);
  return c.json({ id }, 201);
});

host.patch('/spaces/:spaceId', async (c) => {
  const sp = await first<{ id: string; sede_id: string }>(c.env.DB, 'SELECT id, sede_id FROM spaces WHERE id = ?', c.req.param('spaceId'));
  if (!sp) throw notFound('Espacio no encontrado.');
  await ownSede(c.env, c.var.user.id, sp.sede_id);
  const b = await body(c, spaceSchema.partial().extend({ active: z.boolean().optional() }));
  const ops: D1PreparedStatement[] = [];
  if (b.label) ops.push(stmt(c.env.DB, 'UPDATE spaces SET label = ? WHERE id = ?', b.label, sp.id));
  if (b.active !== undefined) ops.push(stmt(c.env.DB, 'UPDATE spaces SET active = ? WHERE id = ?', b.active ? 1 : 0, sp.id));
  if (b.vehicleTypeIds) {
    await assertUsableTypes(c.env, c.var.user.id, b.vehicleTypeIds);
    ops.push(stmt(c.env.DB, 'DELETE FROM space_types WHERE space_id = ?', sp.id));
    for (const t of b.vehicleTypeIds) ops.push(stmt(c.env.DB, 'INSERT INTO space_types (space_id, vehicle_type_id) VALUES (?,?)', sp.id, t));
  }
  if (ops.length) await c.env.DB.batch(ops);
  await coordinator(c.env, sp.sede_id).notifyChange(sp.sede_id);
  return c.json({ ok: true });
});

// ───────────── Tipos de vehículo personalizados (RF-024, RF-025) ─────────────

host.get('/vehicle-types', async (c) => {
  const rows = await all<{ id: string; code: string; name: string; icon: string; host_id: string | null; active: number }>(
    c.env.DB,
    'SELECT id, code, name, icon, host_id, active FROM vehicle_types WHERE host_id IS NULL OR host_id = ? ORDER BY host_id IS NOT NULL, created_at',
    c.var.user.id,
  );
  return c.json({ vehicleTypes: rows.map((r) => ({ id: r.id, code: r.code, name: r.name, icon: r.icon, custom: r.host_id !== null, active: Boolean(r.active) })) });
});

host.post('/vehicle-types', async (c) => {
  const b = await body(c, z.object({ name: z.string().trim().min(2).max(30) }));
  const code = b.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_');
  if (await first(c.env.DB, 'SELECT id FROM vehicle_types WHERE (host_id IS NULL OR host_id = ?) AND code = ?', c.var.user.id, code)) {
    throw conflict('Ya existe un tipo con ese nombre.');
  }
  const id = uid('vt');
  await run(c.env.DB, 'INSERT INTO vehicle_types (id, code, name, icon, host_id, active, created_at) VALUES (?,?,?,?,?,1,?)', id, code, b.name, 'car', c.var.user.id, now());
  return c.json({ id }, 201);
});

host.patch('/vehicle-types/:id', async (c) => {
  const vt = await first<{ id: string; host_id: string | null }>(c.env.DB, 'SELECT id, host_id FROM vehicle_types WHERE id = ?', c.req.param('id'));
  if (!vt || vt.host_id !== c.var.user.id) throw notFound('Tipo no encontrado.');
  const b = await body(c, z.object({ name: z.string().trim().min(2).max(30).optional(), active: z.boolean().optional() }));
  await run(
    c.env.DB,
    'UPDATE vehicle_types SET name = COALESCE(?, name), active = COALESCE(?, active) WHERE id = ?',
    b.name ?? null,
    b.active === undefined ? null : b.active ? 1 : 0,
    vt.id,
  );
  return c.json({ ok: true });
});

// Se elimina solo si no tiene historial; si lo tiene, se desactiva (RF-025)
host.delete('/vehicle-types/:id', async (c) => {
  const vt = await first<{ id: string; host_id: string | null }>(c.env.DB, 'SELECT id, host_id FROM vehicle_types WHERE id = ?', c.req.param('id'));
  if (!vt || vt.host_id !== c.var.user.id) throw notFound('Tipo no encontrado.');
  const used = await first<{ n: number }>(
    c.env.DB,
    'SELECT (SELECT COUNT(*) FROM entries WHERE vehicle_type_id = ?) + (SELECT COUNT(*) FROM reservations WHERE vehicle_type_id = ?) AS n',
    vt.id,
    vt.id,
  );
  if (used?.n) {
    await run(c.env.DB, 'UPDATE vehicle_types SET active = 0 WHERE id = ?', vt.id);
    return c.json({ ok: true, deactivated: true });
  }
  await c.env.DB.batch([
    stmt(c.env.DB, 'DELETE FROM sede_tipos WHERE vehicle_type_id = ?', vt.id),
    stmt(c.env.DB, 'DELETE FROM space_types WHERE vehicle_type_id = ?', vt.id),
    stmt(c.env.DB, 'DELETE FROM vehicle_types WHERE id = ?', vt.id),
  ]);
  return c.json({ ok: true, deleted: true });
});

// ───────────── Operadores (RF-007) ─────────────

// Consulta previa del DNI: el anfitrión ve el nombre de RENIEC mientras llena el formulario.
// El resultado queda en la caché de DNI (KV), así que crear la cuenta después no repite la consulta.
host.post('/operators/dni', async (c) => {
  const b = await body(c, z.object({ dni: zDni }));
  if (c.env.RL_DNI) {
    const { success } = await c.env.RL_DNI.limit({ key: `opdni:${c.var.user.id}` });
    if (!success) throw tooMany('Hiciste muchas consultas de DNI. Espera un minuto.');
  }
  if (await first(c.env.DB, 'SELECT id FROM users WHERE dni = ? AND deleted_at IS NULL', b.dni)) throw conflict('Ese DNI ya tiene una cuenta en ParkeaYa.');
  const d = await lookupDni(c.env, b.dni);
  return c.json({ dni: d.dni, nombres: d.nombres, apellidoPaterno: d.apellidoPaterno, apellidoMaterno: d.apellidoMaterno, demo: d.source === 'demo' });
});

host.get('/operators', async (c) => {
  const rows = await all(
    c.env.DB,
    `SELECT u.id, u.dni, u.nombres, u.apellido_paterno AS apellidoPaterno, u.email, u.phone, u.active, u.sede_id AS sedeId, s.name AS sedeName
     FROM users u LEFT JOIN sedes s ON s.id = u.sede_id WHERE u.role = 'operador' AND u.host_id = ? AND u.deleted_at IS NULL ORDER BY u.created_at`,
    c.var.user.id,
  );
  return c.json({ operators: rows.map((r: any) => ({ ...r, active: Boolean(r.active) })) });
});

host.post('/operators', async (c) => {
  const b = await body(c, z.object({ dni: zDni, email: zEmail, phone: zPhone.optional(), password: zPassword, sedeId: z.string() }));
  await ownSede(c.env, c.var.user.id, b.sedeId);
  if (c.env.RL_DNI) {
    const { success } = await c.env.RL_DNI.limit({ key: `op:${c.var.user.id}` });
    if (!success) throw badRequest('Espera un minuto antes de registrar otro operador.');
  }
  if (await first(c.env.DB, 'SELECT id FROM users WHERE dni = ? AND deleted_at IS NULL', b.dni)) throw conflict('Ese DNI ya tiene una cuenta en ParkeaYa.');
  if (await first(c.env.DB, 'SELECT id FROM users WHERE email = ?', b.email)) throw conflict('Ese correo ya está registrado.');
  const d = await lookupDni(c.env, b.dni);
  const id = uid('usr');
  await run(
    c.env.DB,
    `INSERT INTO users (id, role, dni, nombres, apellido_paterno, apellido_materno, email, phone, password_hash, dni_verified, host_id, sede_id, active, created_at)
     VALUES (?,'operador',?,?,?,?,?,?,?,?,?,?,1,?)`,
    id,
    d.dni,
    d.nombres,
    d.apellidoPaterno,
    d.apellidoMaterno,
    b.email,
    b.phone ?? null,
    await hashPassword(b.password),
    d.source === 'demo' ? 0 : 1,
    c.var.user.id,
    b.sedeId,
    now(),
  );
  await audit(c.env, c.var.user.id, 'operador_creado', 'user', id, { sedeId: b.sedeId });
  return c.json({ id, nombres: d.nombres, apellidoPaterno: d.apellidoPaterno }, 201);
});

host.patch('/operators/:id', async (c) => {
  const op = await first<{ id: string; host_id: string }>(c.env.DB, "SELECT id, host_id FROM users WHERE id = ? AND role = 'operador'", c.req.param('id'));
  if (!op || op.host_id !== c.var.user.id) throw notFound('Operador no encontrado.');
  const b = await body(c, z.object({ active: z.boolean().optional(), sedeId: z.string().optional() }));
  if (b.sedeId) await ownSede(c.env, c.var.user.id, b.sedeId);
  await run(
    c.env.DB,
    'UPDATE users SET active = COALESCE(?, active), sede_id = COALESCE(?, sede_id) WHERE id = ?',
    b.active === undefined ? null : b.active ? 1 : 0,
    b.sedeId ?? null,
    op.id,
  );
  if (b.active === false || b.sedeId) await run(c.env.DB, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', now(), op.id);
  await audit(c.env, c.var.user.id, 'operador_actualizado', 'user', op.id, b);
  // Al cambiar de sede o desactivarlo, se cierran sus sesiones: vuelve a entrar ya con la sede nueva
  return c.json({ ok: true, sessionsClosed: b.active === false || Boolean(b.sedeId) });
});

// ───────────── Reservas de mis sedes ─────────────

host.get('/reservations', async (c) => {
  const p = query(c, z.object({ sedeId: z.string().optional(), status: z.string().optional(), date: zDate.optional() }));
  const args: unknown[] = [c.var.user.id];
  let sql = `SELECT r.* FROM reservations r JOIN sedes s ON s.id = r.sede_id WHERE s.host_id = ? AND r.status NOT IN ('expirada')`;
  if (p.sedeId) {
    sql += ' AND r.sede_id = ?';
    args.push(p.sedeId);
  }
  if (p.status) {
    sql += ' AND r.status = ?';
    args.push(p.status);
  }
  if (p.date) {
    const d0 = limaDateToUtc(p.date);
    sql += ' AND r.start_at < ? AND r.end_at > ?';
    args.push(d0 + DAY, d0);
  }
  const rows = await all<ReservationRow>(c.env.DB, sql + ' ORDER BY r.start_at DESC LIMIT 100', ...args);
  return c.json({ reservations: await Promise.all(rows.map((r) => reservationView(c.env, r))) });
});

// ───────────── Finanzas y liquidaciones (RF-083 a RF-090) ─────────────

host.get('/finance', async (c) => {
  const hostId = c.var.user.id;
  const t = now();
  const bal = await first<{ available: number; pending: number }>(
    c.env.DB,
    `SELECT COALESCE(SUM(CASE WHEN available_at <= ? THEN amount_cents END),0) AS available,
            COALESCE(SUM(CASE WHEN available_at > ? THEN amount_cents END),0) AS pending
     FROM ledger_entries WHERE host_id = ? AND beneficiary = 'anfitrion'`,
    t,
    t,
    hostId,
  );
  const totals = await first<{ earned: number; commissions: number; refunds: number }>(
    c.env.DB,
    `SELECT
       COALESCE((SELECT SUM(amount_cents) FROM ledger_entries WHERE host_id = ? AND kind IN ('reserva','ampliacion','reverso_reserva')),0) AS earned,
       COALESCE((SELECT SUM(l.amount_cents) FROM ledger_entries l JOIN sedes s ON s.id = l.sede_id WHERE s.host_id = ? AND l.kind IN ('comision','comision_ampliacion','reverso_comision')),0) AS commissions,
       COALESCE((SELECT SUM(l.amount_cents) FROM ledger_entries l JOIN sedes s ON s.id = l.sede_id WHERE s.host_id = ? AND l.kind = 'devolucion'),0) AS refunds`,
    hostId,
    hostId,
    hostId,
  );
  const moves = await all<{ id: string; kind: string; amount_cents: number; available_at: number; created_at: number; code: string | null; sede: string | null }>(
    c.env.DB,
    `SELECT l.id, l.kind, l.amount_cents, l.available_at, l.created_at, r.code, s.name AS sede
     FROM ledger_entries l LEFT JOIN reservations r ON r.id = l.reservation_id LEFT JOIN sedes s ON s.id = l.sede_id
     WHERE l.host_id = ? AND l.beneficiary = 'anfitrion' ORDER BY l.created_at DESC LIMIT 60`,
    hostId,
  );
  const payout = await first(c.env.DB, 'SELECT kind, bank, account_number AS accountNumber, cci, wallet_phone AS walletPhone, holder FROM payout_methods WHERE host_id = ?', hostId);
  return c.json({
    availableCents: bal?.available ?? 0,
    pendingCents: bal?.pending ?? 0,
    earnedCents: totals?.earned ?? 0,
    commissionsCents: totals?.commissions ?? 0,
    refundsCents: totals?.refunds ?? 0,
    minWithdrawalCents: MIN_WITHDRAWAL_CENTS,
    payoutMethod: payout,
    movements: moves.map((m) => ({
      id: m.id,
      kind: m.kind,
      amountCents: m.amount_cents,
      availableAt: m.available_at,
      createdAt: m.created_at,
      reservationCode: m.code,
      sedeName: m.sede,
    })),
  });
});

host.put('/payout-method', async (c) => {
  const b = await body(
    c,
    z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('banco'),
        bank: z.string().trim().min(2).max(40),
        accountNumber: z.string().regex(/^\d{10,20}$/, 'solo dígitos'),
        cci: z.string().regex(/^\d{20}$/, 'el CCI tiene 20 dígitos'),
        holder: z.string().trim().min(3).max(80),
      }),
      z.object({ kind: z.literal('billetera'), walletPhone: zPhone, holder: z.string().trim().min(3).max(80) }),
    ]),
  );
  await run(
    c.env.DB,
    `INSERT INTO payout_methods (host_id, kind, bank, account_number, cci, wallet_phone, holder, updated_at) VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(host_id) DO UPDATE SET kind = excluded.kind, bank = excluded.bank, account_number = excluded.account_number, cci = excluded.cci,
       wallet_phone = excluded.wallet_phone, holder = excluded.holder, updated_at = excluded.updated_at`,
    c.var.user.id,
    b.kind,
    b.kind === 'banco' ? b.bank : null,
    b.kind === 'banco' ? b.accountNumber : null,
    b.kind === 'banco' ? b.cci : null,
    b.kind === 'billetera' ? b.walletPhone : null,
    b.holder,
    now(),
  );
  await audit(c.env, c.var.user.id, 'metodo_cobro_actualizado', 'payout_method', c.var.user.id);
  return c.json({ ok: true });
});

host.get('/withdrawals', async (c) => {
  const rows = await all<{ id: string; amount_cents: number; status: string; reason: string | null; receipt_key: string | null; requested_at: number; decided_at: number | null; paid_at: number | null }>(
    c.env.DB,
    'SELECT * FROM withdrawals WHERE host_id = ? ORDER BY requested_at DESC LIMIT 50',
    c.var.user.id,
  );
  return c.json({
    withdrawals: await Promise.all(
      rows.map(async (w) => ({
        id: w.id,
        amountCents: w.amount_cents,
        status: w.status,
        reason: w.reason,
        requestedAt: w.requested_at,
        decidedAt: w.decided_at,
        paidAt: w.paid_at,
        receiptUrl: w.receipt_key ? await signedFileUrl(c.env, w.receipt_key) : null,
      })),
    ),
  });
});

host.post('/withdrawals', async (c) => {
  const b = await body(c, z.object({ amountCents: z.number().int().min(MIN_WITHDRAWAL_CENTS, 'el retiro mínimo es S/ 100') }));
  const hostId = c.var.user.id;
  const payout = await first<Record<string, unknown>>(c.env.DB, 'SELECT * FROM payout_methods WHERE host_id = ?', hostId);
  if (!payout) throw badRequest('Registra primero tu método de cobro.', 'sin_metodo_cobro');
  const t = now();
  const id = uid('wd');
  // Inserción condicional: solo si el saldo disponible alcanza (evita retiros dobles simultáneos)
  const res = await c.env.DB.batch([
    stmt(
      c.env.DB,
      `INSERT INTO withdrawals (id, host_id, amount_cents, status, payout_snapshot, requested_at)
       SELECT ?, ?, ?, 'solicitada', ?, ?
       WHERE (SELECT COALESCE(SUM(amount_cents),0) FROM ledger_entries WHERE host_id = ? AND beneficiary = 'anfitrion' AND available_at <= ?) >= ?`,
      id,
      hostId,
      b.amountCents,
      JSON.stringify(payout),
      t,
      hostId,
      t,
      b.amountCents,
    ),
    stmt(
      c.env.DB,
      `INSERT INTO ledger_entries (id, beneficiary, host_id, withdrawal_id, kind, amount_cents, available_at, created_at)
       SELECT ?, 'anfitrion', ?, ?, 'retiro', ?, ?, ? WHERE EXISTS (SELECT 1 FROM withdrawals WHERE id = ?)`,
      uid('led'),
      hostId,
      id,
      -b.amountCents,
      t,
      t,
      id,
    ),
  ]);
  if (!res[0]?.meta.changes) throw badRequest('Tu saldo disponible no alcanza para ese retiro.', 'saldo_insuficiente');
  const admins = await all<{ id: string }>(c.env.DB, "SELECT id FROM users WHERE role = 'admin' AND active = 1");
  for (const a of admins) await notifyUser(c.env, a.id, 'liquidacion_solicitada', 'Nueva solicitud de liquidación', `S/ ${(b.amountCents / 100).toFixed(2)}`, { withdrawalId: id });
  await audit(c.env, hostId, 'retiro_solicitado', 'withdrawal', id, { amountCents: b.amountCents });
  return c.json({ id }, 201);
});

// ───────────── Reportes (RF-095, RF-097, RF-098) ─────────────

const reportSchema = z.object({ sedeId: z.string().optional(), from: zDate, to: zDate });

async function reportData(env: Env, hostId: string, p: z.infer<typeof reportSchema>) {
  const from = limaDateToUtc(p.from);
  const to = limaDateToUtc(p.to) + DAY;
  const sedeFilter = p.sedeId ? ' AND s.id = ?' : '';
  const sedeArgs = p.sedeId ? [p.sedeId] : [];
  const res = await first<{ total: number; confirmadas: number; canceladas: number; finalizadas: number; en_curso: number; gross: number; commission: number; host_net: number; refunds: number }>(
    env.DB,
    `SELECT COUNT(*) AS total,
       SUM(r.status = 'confirmada') AS confirmadas, SUM(r.status = 'cancelada') AS canceladas,
       SUM(r.status = 'finalizada') AS finalizadas, SUM(r.status = 'en_curso') AS en_curso,
       COALESCE(SUM(CASE WHEN r.status IN ('confirmada','en_curso','finalizada') OR (r.status = 'cancelada' AND r.cancel_policy = 'sin_devolucion') THEN r.amount_cents END),0) AS gross,
       COALESCE(SUM(CASE WHEN r.status IN ('confirmada','en_curso','finalizada') OR (r.status = 'cancelada' AND r.cancel_policy = 'sin_devolucion') THEN r.commission_cents END),0) AS commission,
       COALESCE(SUM(CASE WHEN r.status IN ('confirmada','en_curso','finalizada') OR (r.status = 'cancelada' AND r.cancel_policy = 'sin_devolucion') THEN r.host_amount_cents END),0) AS host_net,
       COALESCE(SUM(r.refund_cents),0) AS refunds
     FROM reservations r JOIN sedes s ON s.id = r.sede_id
     WHERE s.host_id = ? AND r.start_at >= ? AND r.start_at < ? AND r.status NOT IN ('pendiente_pago','procesando_pago','expirada')${sedeFilter}`,
    hostId,
    from,
    to,
    ...sedeArgs,
  );
  const onsite = await all<{ method: string | null; n: number; total: number }>(
    env.DB,
    `SELECT e.payment_method AS method, COUNT(*) AS n, COALESCE(SUM(e.amount_cents),0) AS total
     FROM entries e JOIN sedes s ON s.id = e.sede_id
     WHERE s.host_id = ? AND e.status = 'cerrada' AND e.exited_at >= ? AND e.exited_at < ? AND e.amount_cents > 0${sedeFilter}
     GROUP BY e.payment_method`,
    hostId,
    from,
    to,
    ...sedeArgs,
  );
  const flow = await first<{ entradas: number; salidas: number; sin_reserva: number }>(
    env.DB,
    `SELECT SUM(e.entered_at >= ? AND e.entered_at < ?) AS entradas, SUM(e.exited_at >= ? AND e.exited_at < ?) AS salidas,
       SUM(e.reservation_id IS NULL AND e.entered_at >= ? AND e.entered_at < ?) AS sin_reserva
     FROM entries e JOIN sedes s ON s.id = e.sede_id WHERE s.host_id = ?${sedeFilter}`,
    from,
    to,
    from,
    to,
    from,
    to,
    hostId,
    ...sedeArgs,
  );
  const lateFees = await first<{ total: number }>(
    env.DB,
    `SELECT COALESCE(SUM(e.amount_cents),0) AS total FROM entries e JOIN sedes s ON s.id = e.sede_id
     WHERE s.host_id = ? AND e.reservation_id IS NOT NULL AND e.exited_at >= ? AND e.exited_at < ?${sedeFilter}`,
    hostId,
    from,
    to,
    ...sedeArgs,
  );
  return {
    period: { from: p.from, to: p.to },
    reservations: {
      total: res?.total ?? 0,
      confirmadas: res?.confirmadas ?? 0,
      enCurso: res?.en_curso ?? 0,
      finalizadas: res?.finalizadas ?? 0,
      canceladas: res?.canceladas ?? 0,
    },
    online: {
      grossCents: res?.gross ?? 0,
      commissionCents: res?.commission ?? 0,
      hostNetCents: res?.host_net ?? 0,
      refundsCents: res?.refunds ?? 0,
    },
    onsite: onsite.map((o) => ({ method: o.method ?? 'sin_metodo', count: o.n, totalCents: o.total })),
    lateFeesCents: lateFees?.total ?? 0,
    flow: { entradas: flow?.entradas ?? 0, salidas: flow?.salidas ?? 0, sinReserva: flow?.sin_reserva ?? 0 },
  };
}

host.get('/reports', async (c) => {
  const p = query(c, reportSchema);
  if (p.sedeId) await ownSede(c.env, c.var.user.id, p.sedeId);
  return c.json({ report: await reportData(c.env, c.var.user.id, p) });
});

function csv(rows: (string | number | null)[][]) {
  return '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
}

// Exportación para Excel (CSV con BOM y separador ";", como lo abre Excel en español)
host.get('/reports/export', async (c) => {
  const p = query(c, reportSchema.extend({ kind: z.enum(['reservas', 'movimientos', 'entradas']) }));
  if (p.sedeId) await ownSede(c.env, c.var.user.id, p.sedeId);
  const from = limaDateToUtc(p.from);
  const to = limaDateToUtc(p.to) + DAY;
  const sedeFilter = p.sedeId ? ' AND s.id = ?' : '';
  const args = [c.var.user.id, from, to, ...(p.sedeId ? [p.sedeId] : [])];
  let rows: (string | number | null)[][] = [];
  if (p.kind === 'reservas') {
    const data = await all<{ code: string; sede: string; plate: string; status: string; mode: string; start_at: number; end_at: number; amount_cents: number; commission_cents: number; host_amount_cents: number; refund_cents: number }>(
      c.env.DB,
      `SELECT r.code, s.name AS sede, r.plate, r.status, r.mode, r.start_at, r.end_at, r.amount_cents, r.commission_cents, r.host_amount_cents, r.refund_cents
       FROM reservations r JOIN sedes s ON s.id = r.sede_id WHERE s.host_id = ? AND r.start_at >= ? AND r.start_at < ? AND r.status <> 'expirada'${sedeFilter} ORDER BY r.start_at`,
      ...args,
    );
    rows = [['Código', 'Sede', 'Placa', 'Estado', 'Modalidad', 'Inicio', 'Fin', 'Importe (S/)', 'Comisión (S/)', 'Anfitrión (S/)', 'Devolución (S/)']];
    for (const r of data) rows.push([r.code, r.sede, r.plate, r.status, r.mode, formatLima(r.start_at), formatLima(r.end_at), r.amount_cents / 100, r.commission_cents / 100, r.host_amount_cents / 100, r.refund_cents / 100]);
  } else if (p.kind === 'entradas') {
    const data = await all<{ ticket_code: string; sede: string; plate: string; entered_at: number; exited_at: number | null; amount_cents: number; payment_method: string | null; code: string | null }>(
      c.env.DB,
      `SELECT e.ticket_code, s.name AS sede, e.plate, e.entered_at, e.exited_at, e.amount_cents, e.payment_method, r.code
       FROM entries e JOIN sedes s ON s.id = e.sede_id LEFT JOIN reservations r ON r.id = e.reservation_id
       WHERE s.host_id = ? AND e.entered_at >= ? AND e.entered_at < ?${sedeFilter} ORDER BY e.entered_at`,
      ...args,
    );
    rows = [['Ticket', 'Sede', 'Placa', 'Reserva', 'Entrada', 'Salida', 'Cobro presencial (S/)', 'Medio de pago']];
    for (const e of data) rows.push([e.ticket_code, e.sede, e.plate, e.code ?? 'Sin reserva', formatLima(e.entered_at), e.exited_at ? formatLima(e.exited_at) : '', e.amount_cents / 100, e.payment_method ?? '']);
  } else {
    const data = await all<{ kind: string; amount_cents: number; created_at: number; available_at: number; code: string | null; sede: string | null }>(
      c.env.DB,
      `SELECT l.kind, l.amount_cents, l.created_at, l.available_at, r.code, s.name AS sede
       FROM ledger_entries l LEFT JOIN reservations r ON r.id = l.reservation_id LEFT JOIN sedes s ON s.id = l.sede_id
       WHERE l.host_id = ? AND l.beneficiary = 'anfitrion' AND l.created_at >= ? AND l.created_at < ? ORDER BY l.created_at`,
      c.var.user.id,
      from,
      to,
    );
    rows = [['Fecha', 'Concepto', 'Reserva', 'Sede', 'Importe (S/)', 'Disponible desde']];
    for (const m of data) rows.push([formatLima(m.created_at), m.kind, m.code ?? '', m.sede ?? '', m.amount_cents / 100, formatLima(m.available_at)]);
  }
  return new Response(csv(rows), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="parkeaya-${p.kind}-${p.from}-a-${p.to}.csv"`,
    },
  });
});
