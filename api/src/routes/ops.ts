import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, AuthUser, Env } from '../env';
import { assertSedeOperator, requireAuth } from '../lib/auth';
import { all, audit, first, now, parseJson, run } from '../lib/db';
import { badRequest, conflict, HttpError, notFound, unwrap } from '../lib/http';
import { formatSoles } from '../lib/money';
import { DAY, HOUR, MINUTE, formatHour, formatLima, limaDateString, limaDateToUtc } from '../lib/time';
import { body, query, zDni, zPhone, zPlate } from '../lib/validate';
import { computeAvailability } from '../domain/availability';
import { lateFee, walkInCharge } from '../domain/pricing';
import { checkCapacityAlert, notifySedeStaff, notifyUser } from '../domain/notify';
import { coordinator } from '../durable/SedeCoordinator';

// Operación en sede: entradas, salidas y tickets (RF-066 a RF-074). Sin códigos QR (RF-073).
export const ops = new Hono<AppEnv>();
ops.use('*', requireAuth('anfitrion', 'operador'));

const EARLY_ENTRY_MS = 15 * MINUTE;

interface EntryRow {
  id: string;
  ticket_code: string;
  sede_id: string;
  reservation_id: string | null;
  plate: string;
  vehicle_type_id: string;
  space_id: string | null;
  phone: string | null;
  entered_at: number;
  exited_at: number | null;
  status: 'abierta' | 'cerrada';
  rate_hour_cents: number;
  amount_cents: number;
  payment_method: string | null;
}

ops.get('/sedes', async (c) => {
  const u = c.var.user;
  const rows =
    u.role === 'operador'
      ? await all<{ id: string; name: string; address: string }>(c.env.DB, "SELECT id, name, address FROM sedes WHERE id = ? AND status = 'aprobada'", u.sedeId)
      : await all<{ id: string; name: string; address: string }>(c.env.DB, "SELECT id, name, address FROM sedes WHERE host_id = ? AND status = 'aprobada' ORDER BY created_at", u.id);
  return c.json({ sedes: rows });
});

async function entryView(env: Env, e: EntryRow) {
  const vt = await first<{ name: string }>(env.DB, 'SELECT name FROM vehicle_types WHERE id = ?', e.vehicle_type_id);
  const space = e.space_id ? await first<{ label: string }>(env.DB, 'SELECT label FROM spaces WHERE id = ?', e.space_id) : null;
  const res = e.reservation_id
    ? await first<{ code: string; end_at: number; start_at: number }>(env.DB, 'SELECT code, start_at, end_at FROM reservations WHERE id = ?', e.reservation_id)
    : null;
  return {
    id: e.id,
    ticketCode: e.ticket_code,
    plate: e.plate,
    vehicleType: vt?.name ?? '',
    vehicleTypeId: e.vehicle_type_id,
    spaceLabel: space?.label ?? null,
    enteredAt: e.entered_at,
    exitedAt: e.exited_at,
    status: e.status,
    rateHourCents: e.rate_hour_cents,
    amountCents: e.amount_cents,
    paymentMethod: e.payment_method,
    reservation: res ? { code: res.code, startAt: res.start_at, endAt: res.end_at } : null,
  };
}

// Panel de operación: ocupación por tipo, vehículos dentro y llegadas de hoy
ops.get('/:sedeId/summary', async (c) => {
  const sedeId = c.req.param('sedeId');
  await assertSedeOperator(c.env, c.var.user, sedeId);
  const sede = await first<{ name: string; onsite_methods: string }>(c.env.DB, 'SELECT name, onsite_methods FROM sedes WHERE id = ?', sedeId);
  if (!sede) throw notFound();
  const t = now();
  const tipos = await all<{ vehicle_type_id: string; name: string; price_hour_cents: number }>(
    c.env.DB,
    'SELECT st.vehicle_type_id, vt.name, st.price_hour_cents FROM sede_tipos st JOIN vehicle_types vt ON vt.id = st.vehicle_type_id WHERE st.sede_id = ? AND st.accepted = 1',
    sedeId,
  );
  const occupancy = await Promise.all(
    tipos.map(async (x) => {
      const a = await computeAvailability(c.env, sedeId, x.vehicle_type_id, t, t + MINUTE, t);
      const capacity = a.capacityGeneral + a.totalSpaces;
      return { vehicleTypeId: x.vehicle_type_id, name: x.name, capacity, available: a.available, occupied: capacity - a.available, priceHourCents: x.price_hour_cents, freeSpaces: a.freeSpaces };
    }),
  );
  const inside = await all<EntryRow>(c.env.DB, "SELECT * FROM entries WHERE sede_id = ? AND status = 'abierta' ORDER BY entered_at DESC", sedeId);
  const d0 = limaDateToUtc(limaDateString(t));
  const arrivals = await all<{ id: string; code: string; plate: string; start_at: number; end_at: number; vehicle_type_id: string; nombres: string; apellido_paterno: string }>(
    c.env.DB,
    `SELECT r.id, r.code, r.plate, r.start_at, r.end_at, r.vehicle_type_id, u.nombres, u.apellido_paterno
     FROM reservations r JOIN users u ON u.id = r.driver_id
     WHERE r.sede_id = ? AND r.status = 'confirmada' AND r.start_at < ? AND r.end_at > ? ORDER BY r.start_at`,
    sedeId,
    d0 + DAY,
    t,
  );
  return c.json({
    sede: { id: sedeId, name: sede.name, onsiteMethods: parseJson<string[]>(sede.onsite_methods, []) },
    occupancy,
    inside: await Promise.all(inside.map((e) => entryView(c.env, e))),
    arrivals: arrivals.map((a) => ({
      reservationId: a.id,
      code: a.code,
      plate: a.plate,
      startAt: a.start_at,
      endAt: a.end_at,
      driver: `${a.nombres.split(' ')[0]} ${a.apellido_paterno}`,
      window: `${formatHour(a.start_at)} – ${formatHour(a.end_at)}`,
    })),
  });
});

// RF-066 y RF-070: buscar por placa o código de reserva
ops.get('/:sedeId/search', async (c) => {
  const sedeId = c.req.param('sedeId');
  await assertSedeOperator(c.env, c.var.user, sedeId);
  const p = query(c, z.object({ q: z.string().trim().min(2).max(12) }));
  const q = p.q.toUpperCase().replace(/\s+/g, '');
  const t = now();
  const res = await all<{ id: string; code: string; plate: string; status: string; start_at: number; end_at: number; nombres: string; apellido_paterno: string }>(
    c.env.DB,
    `SELECT r.id, r.code, r.plate, r.status, r.start_at, r.end_at, u.nombres, u.apellido_paterno
     FROM reservations r JOIN users u ON u.id = r.driver_id
     WHERE r.sede_id = ? AND (r.code = ? OR r.code = ? OR REPLACE(r.plate,'-','') = REPLACE(?,'-',''))
       AND r.status IN ('confirmada','en_curso') AND r.end_at > ? - 43200000 AND r.start_at < ? + 86400000
     ORDER BY r.start_at LIMIT 10`,
    sedeId,
    q,
    `PY-${q}`,
    q,
    t,
    t,
  );
  const inside = await all<EntryRow>(
    c.env.DB,
    "SELECT * FROM entries WHERE sede_id = ? AND status = 'abierta' AND (REPLACE(plate,'-','') = REPLACE(?,'-','') OR ticket_code = ?) LIMIT 5",
    sedeId,
    q,
    q,
  );
  return c.json({
    reservations: res.map((r) => ({
      reservationId: r.id,
      code: r.code,
      plate: r.plate,
      status: r.status,
      startAt: r.start_at,
      endAt: r.end_at,
      window: `${formatLima(r.start_at)} – ${formatHour(r.end_at)}`,
      driver: `${r.nombres.split(' ')[0]} ${r.apellido_paterno}`,
    })),
    inside: await Promise.all(inside.map((e) => entryView(c.env, e))),
  });
});

// Entrada con reserva (RF-066); si la placa no coincide se contrasta con el DNI del titular (RF-070)
ops.post('/:sedeId/entries', async (c) => {
  const sedeId = c.req.param('sedeId');
  const user = c.var.user;
  await assertSedeOperator(c.env, user, sedeId);
  const b = await body(c, z.object({ reservationId: z.string(), observedPlate: zPlate.optional(), driverDni: zDni.optional() }));
  const r = await first<{ id: string; code: string; sede_id: string; driver_id: string; plate: string; status: string; start_at: number; end_at: number; vehicle_type_id: string; space_id: string | null }>(
    c.env.DB,
    'SELECT id, code, sede_id, driver_id, plate, status, start_at, end_at, vehicle_type_id, space_id FROM reservations WHERE id = ?',
    b.reservationId,
  );
  if (!r || r.sede_id !== sedeId) throw notFound('Reserva no encontrada en esta sede.');
  if (r.status !== 'confirmada') throw conflict(r.status === 'en_curso' ? 'Esta reserva ya registró su entrada.' : 'La reserva no está confirmada.');
  const t = now();
  if (t < r.start_at - EARLY_ENTRY_MS) throw conflict(`La reserva empieza ${formatLima(r.start_at)}. Puede ingresar desde 15 minutos antes.`, 'muy_temprano');
  if (t >= r.end_at) throw conflict('La reserva ya terminó.', 'reserva_vencida');
  if (b.observedPlate && b.observedPlate.replace(/-/g, '') !== r.plate.replace(/-/g, '')) {
    if (!b.driverDni) throw new HttpError(409, 'placa_distinta', 'La placa no coincide. Pide el DNI del titular de la reserva.');
    const d = await first<{ dni: string }>(c.env.DB, 'SELECT dni FROM users WHERE id = ?', r.driver_id);
    if (d?.dni !== b.driverDni) throw new HttpError(403, 'dni_no_coincide', 'El DNI no corresponde al titular de la reserva.');
  }
  const rate = await first<{ price_hour_cents: number }>(c.env.DB, 'SELECT price_hour_cents FROM sede_tipos WHERE sede_id = ? AND vehicle_type_id = ?', sedeId, r.vehicle_type_id);
  const id = `ent_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const ticket = `T-${r.code.replace('PY-', '')}`;
  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO entries (id, ticket_code, sede_id, reservation_id, plate, vehicle_type_id, space_id, entered_at, status, rate_hour_cents, operator_in_id)
         VALUES (?,?,?,?,?,?,?,?,'abierta',?,?)`,
      ).bind(id, ticket, sedeId, r.id, b.observedPlate ?? r.plate, r.vehicle_type_id, r.space_id, t, rate?.price_hour_cents ?? 0, user.id),
      c.env.DB.prepare("UPDATE reservations SET status = 'en_curso', updated_at = ? WHERE id = ? AND status = 'confirmada'").bind(t, r.id),
    ]);
  } catch {
    throw conflict('Esta reserva ya registró su entrada.');
  }
  await coordinator(c.env, sedeId).notifyChange(sedeId);
  await notifySedeStaff(c.env, sedeId, 'entrada', 'Entrada registrada', `${r.plate} · reserva ${r.code}`, { entryId: id });
  await notifyUser(c.env, r.driver_id, 'entrada', 'Ingreso registrado', `Tu vehículo ${r.plate} ingresó a la cochera.`, { reservationId: r.id });
  await audit(c.env, user.id, 'entrada_reserva', 'entry', id, { reservationId: r.id });
  const e = (await first<EntryRow>(c.env.DB, 'SELECT * FROM entries WHERE id = ?', id))!;
  return c.json({ entry: await entryView(c.env, e), ticket: await ticketData(c.env, e, 'entrada') }, 201);
});

// Entrada sin reserva (RF-067); se serializa en el Durable Object para respetar la capacidad
ops.post('/:sedeId/walkins', async (c) => {
  const sedeId = c.req.param('sedeId');
  const user = c.var.user;
  await assertSedeOperator(c.env, user, sedeId);
  const b = await body(c, z.object({ plate: zPlate, vehicleTypeId: z.string(), phone: zPhone.optional(), spaceId: z.string().optional() }));
  const rate = await first<{ price_hour_cents: number; accepted: number }>(
    c.env.DB,
    'SELECT price_hour_cents, accepted FROM sede_tipos WHERE sede_id = ? AND vehicle_type_id = ?',
    sedeId,
    b.vehicleTypeId,
  );
  if (!rate?.accepted) throw badRequest('La sede no acepta ese tipo de vehículo.');
  const r = unwrap(
    await coordinator(c.env, sedeId).registerWalkIn({
      sedeId,
      plate: b.plate,
      vehicleTypeId: b.vehicleTypeId,
      spaceId: b.spaceId ?? null,
      phone: b.phone ?? null,
      operatorId: user.id,
      rateHourCents: rate.price_hour_cents,
    }),
  );
  await notifySedeStaff(c.env, sedeId, 'entrada', 'Entrada sin reserva', b.plate, { entryId: r.entryId });
  await checkCapacityAlert(c.env, sedeId);
  await audit(c.env, user.id, 'entrada_sin_reserva', 'entry', r.entryId);
  const e = (await first<EntryRow>(c.env.DB, 'SELECT * FROM entries WHERE id = ?', r.entryId))!;
  return c.json({ entry: await entryView(c.env, e), ticket: await ticketData(c.env, e, 'entrada') }, 201);
});

async function exitQuote(env: Env, e: EntryRow, at: number) {
  if (!e.reservation_id) {
    const w = walkInCharge(e.rate_hour_cents, e.entered_at, at);
    return { amountCents: w.amount, detail: `${w.blocks} bloque(s) de 30 min × ${formatSoles(Math.round(e.rate_hour_cents / 2))}`, kind: 'sin_reserva' as const };
  }
  const r = await first<{ end_at: number; vehicle_type_id: string; sede_id: string }>(env.DB, 'SELECT end_at, vehicle_type_id, sede_id FROM reservations WHERE id = ?', e.reservation_id);
  const fee = await first<{ late_fee_hour_cents: number }>(env.DB, 'SELECT late_fee_hour_cents FROM sede_tipos WHERE sede_id = ? AND vehicle_type_id = ?', r!.sede_id, r!.vehicle_type_id);
  const l = lateFee(fee?.late_fee_hour_cents ?? 0, r!.end_at, at);
  return {
    amountCents: l.amount,
    detail: l.hours ? `Retraso de ${l.hours} h × ${formatSoles(fee?.late_fee_hour_cents ?? 0)}` : 'Salida dentro del horario reservado',
    kind: 'reserva' as const,
  };
}

async function loadEntry(env: Env, user: AuthUser, id: string) {
  const e = await first<EntryRow>(env.DB, 'SELECT * FROM entries WHERE id = ?', id);
  if (!e) throw notFound('Entrada no encontrada.');
  await assertSedeOperator(env, user, e.sede_id);
  return e;
}

ops.get('/entries/:id/exit-quote', async (c) => {
  const e = await loadEntry(c.env, c.var.user, c.req.param('id'));
  if (e.status !== 'abierta') throw conflict('Esta salida ya fue registrada.');
  const t = now();
  return c.json({ ...(await exitQuote(c.env, e, t)), at: t, minutes: Math.round((t - e.entered_at) / MINUTE) });
});

// RF-069, RF-071, RF-057: registrar salida y cobro presencial
ops.post('/entries/:id/exit', async (c) => {
  const user = c.var.user;
  const e = await loadEntry(c.env, user, c.req.param('id'));
  const b = await body(c, z.object({ paymentMethod: z.enum(['efectivo', 'yape', 'plin', 'transferencia', 'tarjeta']).optional() }));
  if (e.status !== 'abierta') throw conflict('Esta salida ya fue registrada.');
  const t = now();
  const q = await exitQuote(c.env, e, t);
  if (q.amountCents > 0 && !b.paymentMethod) throw badRequest('Indica el medio de pago del cobro presencial.', 'medio_pago');
  const ops: D1PreparedStatement[] = [
    c.env.DB.prepare(
      "UPDATE entries SET status = 'cerrada', exited_at = ?, amount_cents = ?, payment_method = ?, operator_out_id = ? WHERE id = ? AND status = 'abierta'",
    ).bind(t, q.amountCents, q.amountCents > 0 ? b.paymentMethod : null, user.id, e.id),
  ];
  if (e.reservation_id) {
    ops.push(c.env.DB.prepare("UPDATE reservations SET status = 'finalizada', updated_at = ? WHERE id = ? AND status = 'en_curso'").bind(t, e.reservation_id));
  }
  const res = await c.env.DB.batch(ops);
  if (!res[0]?.meta.changes) throw conflict('Esta salida ya fue registrada.');
  await coordinator(c.env, e.sede_id).notifyChange(e.sede_id);
  await checkCapacityAlert(c.env, e.sede_id);
  await notifySedeStaff(c.env, e.sede_id, 'salida', 'Salida registrada', `${e.plate}${q.amountCents ? ' · ' + formatSoles(q.amountCents) : ''}`, { entryId: e.id });
  await audit(c.env, user.id, 'salida', 'entry', e.id, { amountCents: q.amountCents, method: b.paymentMethod });
  const fresh = (await first<EntryRow>(c.env.DB, 'SELECT * FROM entries WHERE id = ?', e.id))!;
  return c.json({ entry: await entryView(c.env, fresh), charge: q, ticket: await ticketData(c.env, fresh, 'salida') });
});

ops.get('/entries/:id/ticket', async (c) => {
  const e = await loadEntry(c.env, c.var.user, c.req.param('id'));
  return c.json({ ticket: await ticketData(c.env, e, e.status === 'cerrada' ? 'salida' : 'entrada') });
});

/** Ticket imprimible (HTML para expo-print) y texto para compartir por WhatsApp (RF-068, RF-072). */
async function ticketData(env: Env, e: EntryRow, kind: 'entrada' | 'salida') {
  const sede = await first<{ name: string; address: string }>(env.DB, 'SELECT name, address FROM sedes WHERE id = ?', e.sede_id);
  const vt = await first<{ name: string }>(env.DB, 'SELECT name FROM vehicle_types WHERE id = ?', e.vehicle_type_id);
  const res = e.reservation_id ? await first<{ code: string }>(env.DB, 'SELECT code FROM reservations WHERE id = ?', e.reservation_id) : null;
  const minutes = e.exited_at ? Math.round((e.exited_at - e.entered_at) / MINUTE) : null;
  const elapsed = minutes === null ? '' : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  const lines: [string, string][] = [
    ['Ticket', e.ticket_code],
    ['Placa', e.plate],
    ['Vehículo', vt?.name ?? ''],
    ...(res ? ([['Reserva', res.code]] as [string, string][]) : ([['Tarifa', `${formatSoles(e.rate_hour_cents)}/h (bloques de 30 min)`]] as [string, string][])),
    ['Entrada', formatLima(e.entered_at)],
    ...(kind === 'salida' && e.exited_at
      ? ([
          ['Salida', formatLima(e.exited_at)],
          ['Tiempo', elapsed],
          ['Importe', formatSoles(e.amount_cents)],
          ['Medio de pago', e.payment_method ?? '—'],
        ] as [string, string][])
      : []),
  ];
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:Helvetica,Arial,sans-serif;margin:0;padding:16px;color:#161A33}
.t{width:280px;margin:0 auto;border:1px dashed #999;border-radius:12px;padding:14px}
h1{font-size:18px;margin:0}h2{font-size:13px;margin:4px 0 10px;color:#555;font-weight:normal}
.k{display:flex;justify-content:space-between;font-size:13px;padding:5px 0;border-bottom:1px dotted #ddd}.k b{text-align:right}
.big{font-size:22px;font-weight:bold;text-align:center;letter-spacing:2px;margin:10px 0}.f{font-size:11px;color:#777;text-align:center;margin-top:10px}
</style></head><body><div class="t"><h1>ParkeaYa</h1><h2>${sede?.name ?? ''}<br>${sede?.address ?? ''}</h2>
<div class="big">${kind === 'entrada' ? 'ENTRADA' : 'SALIDA'} · ${e.plate}</div>
${lines.map(([k, v]) => `<div class="k"><span>${k}</span><b>${v}</b></div>`).join('')}
<div class="f">Conserve este ticket. Gracias por su visita.</div></div></body></html>`;
  const text = [`*ParkeaYa · ${sede?.name ?? ''}*`, `Ticket de ${kind}`, ...lines.map(([k, v]) => `${k}: ${v}`)].join('\n');
  const phone = e.phone ? `51${e.phone}` : null;
  return { kind, html, shareText: text, whatsappUrl: `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}` };
}

void HOUR;
