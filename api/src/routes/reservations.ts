import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Env } from '../env';
import { requireAuth, signToken } from '../lib/auth';
import { all, first, now } from '../lib/db';
import { badRequest, forbidden, HttpError, notFound, unwrap } from '../lib/http';
import { splitCommission } from '../lib/money';
import { HOUR } from '../lib/time';
import { body, query, zDate } from '../lib/validate';
import { computeAvailability } from '../domain/availability';
import { quoteHours } from '../domain/pricing';
import { cancelReservation, EXTEND_LIMIT_MS, priceFor, reservationView, resolveWindow, type ReservationRow, type TimingInput } from '../domain/reservations';
import type { SedeRow } from '../domain/sedes';
import { coordinator } from '../durable/SedeCoordinator';

export const reservations = new Hono<AppEnv>();
reservations.use('*', requireAuth('conductor'));

const timingSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('hora'), start: z.number().int(), hours: z.number().int().min(1).max(72) }),
  z.object({ mode: z.literal('dia'), startDate: zDate, endDate: zDate }),
]);

const requestSchema = z.intersection(
  z.object({ sedeId: z.string(), vehicleId: z.string(), spaceId: z.string().optional() }),
  timingSchema,
);

async function prepare(env: Env, userId: string, b: z.infer<typeof requestSchema>) {
  const sede = await first<SedeRow>(env.DB, "SELECT * FROM sedes WHERE id = ? AND status = 'aprobada' AND published = 1", b.sedeId);
  if (!sede) throw notFound('Esta cochera no está disponible para reservas.');
  // RF-015: la reserva debe usar un vehículo registrado y activo del conductor
  const v = await first<{ id: string; plate: string; vehicle_type_id: string }>(
    env.DB,
    'SELECT id, plate, vehicle_type_id FROM vehicles WHERE id = ? AND user_id = ? AND active = 1',
    b.vehicleId,
    userId,
  );
  if (!v) throw badRequest('Elige uno de tus vehículos activos.', 'vehiculo');
  const rate = await first<{ price_hour_cents: number; price_day_cents: number; late_fee_hour_cents: number; accepted: number }>(
    env.DB,
    'SELECT price_hour_cents, price_day_cents, late_fee_hour_cents, accepted FROM sede_tipos WHERE sede_id = ? AND vehicle_type_id = ?',
    sede.id,
    v.vehicle_type_id,
  );
  if (!rate?.accepted) throw badRequest('Esta cochera no acepta tu tipo de vehículo.', 'tipo_no_aceptado');
  const t = now();
  const timing: TimingInput = b.mode === 'hora' ? { mode: 'hora', start: b.start, hours: b.hours } : { mode: 'dia', startDate: b.startDate, endDate: b.endDate };
  const w = resolveWindow(sede, timing, t);
  const price = priceFor(rate, b.mode, w.units);
  return { sede, vehicle: v, rate, window: w, price, t };
}

reservations.post('/quote', async (c) => {
  const b = await body(c, requestSchema);
  const p = await prepare(c.env, c.var.user.id, b);
  const a = await computeAvailability(c.env, p.sede.id, p.vehicle.vehicle_type_id, p.window.startAt, p.window.endAt, p.t);
  return c.json({
    startAt: p.window.startAt,
    endAt: p.window.endAt,
    units: p.window.units,
    mode: b.mode,
    ...p.price,
    available: a.available,
    freeSpaces: a.freeSpaces,
    pooledFree: a.pooledFree,
  });
});

async function payUrl(env: Env, userId: string, reservationId: string, holdExpiresAt: number, extensionId?: string) {
  const ttl = Math.max(60, Math.ceil((holdExpiresAt - now()) / 1000) + 60);
  const ticket = await signToken(env, 'pay', { sub: userId, rid: reservationId, eid: extensionId ?? null }, ttl);
  return `${env.PUBLIC_API_URL}/pay/checkout?t=${encodeURIComponent(ticket)}`;
}

// Crea la reserva con retención de 10 minutos mientras se paga (RF-040, RF-049)
reservations.post('/', async (c) => {
  const b = await body(c, requestSchema);
  const p = await prepare(c.env, c.var.user.id, b);
  const result = unwrap(
    await coordinator(c.env, p.sede.id).createHold({
      sedeId: p.sede.id,
      driverId: c.var.user.id,
      vehicleId: p.vehicle.id,
      vehicleTypeId: p.vehicle.vehicle_type_id,
      plate: p.vehicle.plate,
      mode: b.mode,
      startAt: p.window.startAt,
      endAt: p.window.endAt,
      ...p.price,
      spaceId: b.spaceId ?? null,
    }),
  );
  const r = (await first<ReservationRow>(c.env.DB, 'SELECT * FROM reservations WHERE id = ?', result.reservationId))!;
  return c.json(
    { reservation: await reservationView(c.env, r), payUrl: await payUrl(c.env, c.var.user.id, r.id, result.holdExpiresAt) },
    201,
  );
});

reservations.get('/', async (c) => {
  const p = query(c, z.object({ scope: z.enum(['proximas', 'historial']).default('proximas') }));
  const rows =
    p.scope === 'proximas'
      ? await all<ReservationRow>(
          c.env.DB,
          `SELECT * FROM reservations WHERE driver_id = ? AND (status IN ('confirmada','en_curso','procesando_pago') OR (status = 'pendiente_pago' AND hold_expires_at > ?))
           ORDER BY start_at LIMIT 50`,
          c.var.user.id,
          now(),
        )
      : await all<ReservationRow>(
          c.env.DB,
          `SELECT * FROM reservations WHERE driver_id = ? AND status IN ('finalizada','cancelada','expirada') ORDER BY start_at DESC LIMIT 50`,
          c.var.user.id,
        );
  return c.json({ reservations: await Promise.all(rows.map((r) => reservationView(c.env, r))) });
});

async function own(env: Env, userId: string, id: string) {
  const r = await first<ReservationRow>(env.DB, 'SELECT * FROM reservations WHERE id = ?', id);
  if (!r) throw notFound('Reserva no encontrada.');
  if (r.driver_id !== userId) throw forbidden();
  return r;
}

reservations.get('/:id', async (c) => {
  const r = await own(c.env, c.var.user.id, c.req.param('id'));
  return c.json({ reservation: await reservationView(c.env, r) });
});

// Nuevo enlace de pago mientras la retención siga vigente
reservations.post('/:id/pay', async (c) => {
  const r = await own(c.env, c.var.user.id, c.req.param('id'));
  if (r.status !== 'pendiente_pago' || (r.hold_expires_at ?? 0) <= now()) {
    throw new HttpError(410, 'retencion_vencida', 'La retención venció. Vuelve a reservar.');
  }
  return c.json({ payUrl: await payUrl(c.env, c.var.user.id, r.id, r.hold_expires_at!) });
});

reservations.post('/:id/cancel', async (c) => {
  const r = await own(c.env, c.var.user.id, c.req.param('id'));
  const result = await cancelReservation(c.env, r, c.var.user.id);
  const fresh = (await first<ReservationRow>(c.env.DB, 'SELECT * FROM reservations WHERE id = ?', r.id))!;
  return c.json({ ...result, reservation: await reservationView(c.env, fresh) });
});

async function extensionQuote(env: Env, r: ReservationRow, hours: number) {
  if (r.mode !== 'hora') throw badRequest('Solo las reservas por horas se pueden ampliar.');
  if (!['confirmada', 'en_curso'].includes(r.status)) throw badRequest('Esta reserva no se puede ampliar.');
  if (r.end_at - now() <= EXTEND_LIMIT_MS) {
    throw new HttpError(409, 'fuera_de_plazo', 'Solo puedes ampliar hasta 20 minutos antes de que termine tu reserva.');
  }
  const rate = await first<{ price_hour_cents: number; price_day_cents: number; late_fee_hour_cents: number }>(
    env.DB,
    'SELECT price_hour_cents, price_day_cents, late_fee_hour_cents FROM sede_tipos WHERE sede_id = ? AND vehicle_type_id = ?',
    r.sede_id,
    r.vehicle_type_id,
  );
  if (!rate) throw badRequest('La cochera ya no tiene tarifa para tu vehículo.');
  const amount = quoteHours(rate, hours);
  const { commission } = splitCommission(amount);
  return { amountCents: amount, commissionCents: commission, newEndAt: r.end_at + hours * HOUR };
}

reservations.get('/:id/extend/quote', async (c) => {
  const r = await own(c.env, c.var.user.id, c.req.param('id'));
  const p = query(c, z.object({ hours: z.coerce.number().int().min(1).max(12) }));
  const q = await extensionQuote(c.env, r, p.hours);
  const a = await computeAvailability(c.env, r.sede_id, r.vehicle_type_id, r.end_at, q.newEndAt, now(), { excludeReservationId: r.id });
  const available = r.space_id ? a.freeSpaces.some((s) => s.id === r.space_id) : a.pooledFree > 0;
  return c.json({ ...q, hours: p.hours, available });
});

// Ampliación por horas completas con pago (RF-055, RF-056)
reservations.post('/:id/extend', async (c) => {
  const r = await own(c.env, c.var.user.id, c.req.param('id'));
  const b = await body(c, z.object({ hours: z.number().int().min(1).max(12) }));
  const q = await extensionQuote(c.env, r, b.hours);
  const x = unwrap(
    await coordinator(c.env, r.sede_id).createExtensionHold({
      sedeId: r.sede_id,
      reservationId: r.id,
      hours: b.hours,
      amountCents: q.amountCents,
      commissionCents: q.commissionCents,
    }),
  );
  return c.json({ extensionId: x.extensionId, newEndAt: x.newEndAt, amountCents: q.amountCents, payUrl: await payUrl(c.env, c.var.user.id, r.id, x.holdExpiresAt, x.extensionId) }, 201);
});
