import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { optionalAuth } from '../lib/auth';
import { all, first, now, parseJson } from '../lib/db';
import { isPublicKey, publicFileUrl, verifyFileSignature } from '../lib/files';
import { boundingBox, haversineKm, HUAMANGA } from '../lib/geo';
import { badRequest, forbidden, notFound } from '../lib/http';
import { HOUR } from '../lib/time';
import { check, query } from '../lib/validate';
import { availabilityNow, computeAvailability } from '../domain/availability';
import { parseSchedule } from '../domain/schedule';
import { scheduleSummary, sedeCard, tiposOf, type SedeRow } from '../domain/sedes';
import { turnstilePage } from '../integrations/turnstile';
import { coordinator } from '../durable/SedeCoordinator';
import { legalPage } from './legal';
import { cacheKey, edgeCached, readReplica } from '../lib/cache';

export const pub = new Hono<AppEnv>();

pub.get('/config', (c) =>
  c.json({
    appName: c.env.APP_NAME,
    apiUrl: c.env.PUBLIC_API_URL,
    turnstileSiteKey: c.env.TURNSTILE_SITE_KEY,
    culqiPublicKey: c.env.CULQI_PUBLIC_KEY,
    paymentsMode: c.env.PAYMENTS_MODE,
    dniProvider: c.env.DNI_PROVIDER,
    supportWhatsapp: c.env.SUPPORT_WHATSAPP,
    defaultCenter: HUAMANGA,
    legal: { terminos: `${c.env.PUBLIC_API_URL}/legal/terminos`, privacidad: `${c.env.PUBLIC_API_URL}/legal/privacidad` },
    rules: { holdMinutes: 10, maxAdvanceDays: 7, cancelRefundPercent: 80, cancelMinHours: 1, extendBeforeMinutes: 20, minWithdrawalCents: 10000 },
  }),
);

pub.get('/vehicle-types', readReplica, async (c) => {
  const rows = await all(c.env.DB, 'SELECT id, code, name, icon FROM vehicle_types WHERE host_id IS NULL AND active = 1 ORDER BY created_at, name');
  return c.json({ vehicleTypes: rows });
});

const searchSchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radius: z.coerce.number().min(0.2).max(30).default(6),
  q: z.string().trim().max(60).optional(),
  type: z.string().optional(),
  maxPrice: z.coerce.number().min(0).optional(), // soles por hora
  sort: z.enum(['distancia', 'precio']).default('distancia'),
  available: z.enum(['1', '0']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** Vigencia de la caché de búsquedas: la lista puede mostrar espacios libres con hasta 15 s de atraso. */
export const SEARCH_CACHE_TTL_S = 15;
/** Vigencia de la caché del detalle; la disponibilidad del detalle se corrige en vivo por WebSocket. */
export const DETAIL_CACHE_TTL_S = 30;
/** Coordenadas redondeadas a 3 decimales (≈ 110 m) para que búsquedas vecinas compartan caché. */
const round3 = (x: number) => Math.round(x * 1000) / 1000;

// Búsqueda de cocheras para la lista y el mapa del inicio (RF-035, RF-037, RF-038, RF-039)
pub.get('/sedes', readReplica, async (c) => {
  const p = query(c, searchSchema);
  const lat = round3(p.lat ?? HUAMANGA.lat);
  const lng = round3(p.lng ?? HUAMANGA.lng);
  const key = cacheKey('sedes', { lat, lng, radius: p.radius, q: p.q?.toLowerCase(), type: p.type, maxPrice: p.maxPrice, sort: p.sort, available: p.available, limit: p.limit });
  return edgeCached(c, key, SEARCH_CACHE_TTL_S, () => searchSedes(c, p, lat, lng));
});

async function searchSedes(c: Context<AppEnv>, p: z.infer<typeof searchSchema>, lat: number, lng: number) {
  const box = boundingBox(lat, lng, p.radius);
  const args: unknown[] = [box.minLat, box.maxLat, box.minLng, box.maxLng];
  let sql = `SELECT * FROM sedes WHERE status = 'aprobada' AND published = 1 AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?`;
  if (p.q) {
    sql += ' AND (name LIKE ? OR address LIKE ? OR district LIKE ?)';
    const like = `%${p.q.replace(/[%_]/g, '')}%`;
    args.push(like, like, like);
  }
  const rows = await all<SedeRow>(c.env.DB, sql + ' LIMIT 300', ...args);
  const t = now();
  const tipos = await tiposOf(c.env, rows.map((r) => r.id));
  const avail = await availabilityNow(c.env, rows.map((r) => r.id), p.type ?? null, t);

  let items = rows
    .map((s) => {
      const ts = (tipos.get(s.id) ?? []).filter((x) => x.accepted);
      const forType = p.type ? ts.find((x) => x.vehicle_type_id === p.type) : null;
      if (p.type && !forType) return null;
      const a = avail.get(s.id) ?? { capacity: 0, occupied: 0, free: 0 };
      const distanceKm = haversineKm(lat, lng, s.lat, s.lng);
      if (distanceKm > p.radius) return null;
      const price = forType ? forType.price_hour_cents : ts.length ? Math.min(...ts.map((x) => x.price_hour_cents)) : Infinity;
      if (p.maxPrice !== undefined && price > p.maxPrice * 100) return null;
      if (p.available === '1' && a.free <= 0) return null;
      return {
        ...sedeCard(c.env, s, ts, t),
        distanceKm: Math.round(distanceKm * 100) / 100,
        availableNow: a.free,
        capacity: a.capacity,
        priceFromCents: Number.isFinite(price) ? price : null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  items.sort((a, b) =>
    p.sort === 'precio' ? (a.priceFromCents ?? 1e9) - (b.priceFromCents ?? 1e9) || a.distanceKm - b.distanceKm : a.distanceKm - b.distanceKm,
  );
  items = items.slice(0, p.limit);
  return c.json({ center: { lat, lng }, radiusKm: p.radius, count: items.length, sedes: items });
}

export async function loadSedeDetail(c: { env: AppEnv['Bindings'] }, s: SedeRow) {
  const t = now();
  const tipos = (await tiposOf(c.env, [s.id])).get(s.id) ?? [];
  const photos = await all<{ id: string; r2_key: string }>(
    c.env.DB,
    "SELECT id, r2_key FROM sede_files WHERE sede_id = ? AND kind = 'foto' ORDER BY position, created_at",
    s.id,
  );
  const accepted = tipos.filter((x) => x.accepted);
  const perType = await Promise.all(
    accepted.map(async (x) => {
      const a = await computeAvailability(c.env, s.id, x.vehicle_type_id, t, t + HOUR, t);
      return {
        vehicleTypeId: x.vehicle_type_id,
        name: x.name,
        icon: x.icon,
        priceHourCents: x.price_hour_cents,
        priceDayCents: x.price_day_cents,
        lateFeeHourCents: x.late_fee_hour_cents,
        capacity: a.capacityGeneral + a.totalSpaces,
        availableNow: a.available,
        hasSpaces: a.totalSpaces > 0,
      };
    }),
  );
  const sched = parseSchedule(s.schedule_json);
  const host = await first<{ nombres: string }>(c.env.DB, 'SELECT nombres FROM users WHERE id = ?', s.host_id);
  return {
    ...sedeCard(c.env, s, tipos, t, {
      availableNow: perType.reduce((acc, x) => acc + x.availableNow, 0),
      capacity: perType.reduce((acc, x) => acc + x.capacity, 0),
    }),
    description: s.description,
    status: s.status,
    photos: photos.map((p) => ({ id: p.id, url: publicFileUrl(c.env, p.r2_key) })),
    tipos: perType,
    schedule: sched,
    scheduleSummary: scheduleSummary(sched),
    allowsOvernight: Boolean(s.allows_overnight),
    onsiteMethods: parseJson<string[]>(s.onsite_methods, []),
    hostFirstName: host?.nombres.split(' ')[0] ?? null,
  };
}

pub.get('/sedes/:id', readReplica, optionalAuth, async (c) => {
  const id = c.req.param('id');
  const u = c.get('user');
  const load = async () => {
    const s = await first<SedeRow>(c.env.DB, 'SELECT * FROM sedes WHERE id = ?', id);
    if (!s) throw notFound('Cochera no encontrada.');
    const visible = s.status === 'aprobada' && s.published === 1;
    if (!visible && !(u && (u.role === 'admin' || u.id === s.host_id))) throw notFound('Cochera no encontrada.');
    const res = c.json({ sede: await loadSedeDetail(c, s) });
    // Solo se guarda en caché lo que cualquier persona puede ver
    if (!visible) res.headers.set('cache-control', 'private, no-store');
    return res;
  };
  // Anfitriones, operadores y administradores ven siempre la versión al instante (por ejemplo, tras editar tarifas)
  if (u && u.role !== 'conductor') return load();
  // Para el público y los conductores, load() solo devuelve sedes visibles (las demás dan 404)
  return edgeCached(c, cacheKey(`sedes/${encodeURIComponent(id)}`, {}), DETAIL_CACHE_TTL_S, load);
});

// Disponibilidad exacta para un intervalo (usada por la pantalla de reserva)
pub.get('/sedes/:id/availability', readReplica, async (c) => {
  const p = query(
    c,
    z.object({ type: z.string(), start: z.coerce.number().int(), end: z.coerce.number().int() }),
  );
  if (p.end <= p.start) throw badRequest('El fin debe ser posterior al inicio.');
  const a = await computeAvailability(c.env, c.req.param('id'), p.type, p.start, p.end, now());
  return c.json({ available: a.available, freeSpaces: a.freeSpaces, pooledFree: a.pooledFree });
});

// Disponibilidad en vivo: WebSocket atendido por el Durable Object de la sede
pub.get('/sedes/:id/live', async (c) => {
  if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') throw badRequest('Usa WebSocket para esta ruta.');
  return coordinator(c.env, c.req.param('id')).fetch(c.req.raw);
});

// Archivos en R2: fotos públicas o archivos privados con URL firmada
pub.get('/files/*', async (c) => {
  const key = decodeURIComponent(c.req.path.replace(/^\/files\//, ''));
  if (!key || key.includes('..')) throw notFound();
  if (!isPublicKey(key)) {
    const ok = await verifyFileSignature(c.env, key, c.req.query('exp'), c.req.query('sig'));
    if (!ok) throw forbidden('Enlace vencido o inválido.');
  }
  const isPub = isPublicKey(key);
  // Las fotos públicas se guardan con un nombre único (UUID), así que nunca cambian:
  // se sirven desde la caché de Cloudflare sin leer R2 cada vez.
  const cacheable = isPub && !key.startsWith('public/app/');
  const cacheKey = new Request(new URL(`/files/${key}`, c.req.url).toString());
  if (cacheable) {
    const hit = await caches.default.match(cacheKey);
    if (hit) return hit;
  }
  const obj = await c.env.FILES.get(key);
  if (!obj) throw notFound('Archivo no encontrado.');
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  if (!isPub) headers.set('cache-control', 'private, no-store');
  else if (cacheable) headers.set('cache-control', 'public, max-age=31536000, immutable');
  // El APK conserva su nombre al publicar una versión nueva: caché corta
  else headers.set('cache-control', 'public, max-age=300');
  const res = new Response(obj.body, { headers });
  if (cacheable) c.executionCtx.waitUntil(caches.default.put(cacheKey, res.clone()));
  return res;
});

pub.get('/turnstile', (c) => c.html(turnstilePage(c.env, c.req.query('theme') ?? 'light')));

pub.get('/legal/:doc', (c) => {
  const doc = check(z.enum(['terminos', 'privacidad']), c.req.param('doc'));
  return c.html(legalPage(c.env, doc));
});
