import type { Env } from '../env';
import { batchAll, placeholders, type Query } from '../lib/db';
import { HOUR, MINUTE } from '../lib/time';

/** Estancia que se asume para vehículos sin reserva que siguen dentro (RF-046). */
export const WALKIN_EXPECTED_MS = 2 * HOUR;
/** Margen para reservas en curso que ya pasaron su hora de fin (vehículo aún dentro). */
const LATE_MARGIN_MS = 15 * MINUTE;

export interface Occupation {
  ref: string;
  vehicle_type_id: string;
  space_id: string | null;
  s: number;
  e: number;
}

export interface Availability {
  capacityGeneral: number;
  pooledFree: number;
  freeSpaces: { id: string; label: string }[];
  totalSpaces: number;
  available: number;
}

/** Máximo de intervalos simultáneos dentro de [s, e) (barrido de eventos). */
export function maxOverlap(intervals: { s: number; e: number }[], s: number, e: number): number {
  const events: [number, number][] = [];
  for (const iv of intervals) {
    const a = Math.max(iv.s, s);
    const b = Math.min(iv.e, e);
    if (a < b) {
      events.push([a, 1], [b, -1]);
    }
  }
  // En el mismo instante primero salen y luego entran
  events.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0;
  let max = 0;
  for (const [, d] of events) {
    cur += d;
    if (cur > max) max = cur;
  }
  return max;
}

/**
 * Conjunto de sedes para un filtro `sede_id IN (...)`: una lista de ids o una subconsulta.
 * Con una subconsulta, la búsqueda resuelve sedes, tarifas y disponibilidad en un solo viaje a D1.
 */
export interface SedeSet {
  sql: string;
  args: unknown[];
}
export const sedeSetOf = (ids: string[]): SedeSet => ({ sql: placeholders(ids.length), args: ids });

type ReservationRow = { id: string; vehicle_type_id: string; space_id: string | null; start_at: number; end_at: number; status: string };
type ExtensionRow = { reservation_id: string; vehicle_type_id: string; space_id: string | null; old_end_at: number; new_end_at: number };
type WalkinRow = { id: string; vehicle_type_id: string; space_id: string | null; entered_at: number };
export type SpaceRow = { id: string; label: string; vehicle_type_id: string };

/** Consultas de las ocupaciones que se cruzan con [s, e): reservas vivas, retenciones, ampliaciones pendientes y entradas sin reserva. */
export function occupationQueries(sedeId: string, s: number, e: number, nowMs: number): Query[] {
  return [
    [
      `SELECT id, vehicle_type_id, space_id, start_at, end_at, status FROM reservations
       WHERE sede_id = ? AND start_at < ?
         AND (end_at > ? OR status = 'en_curso')
         AND (status IN ('confirmada','en_curso','procesando_pago') OR (status = 'pendiente_pago' AND hold_expires_at > ?))`,
      sedeId,
      e,
      s,
      nowMs,
    ],
    [
      `SELECT x.reservation_id, r.vehicle_type_id, r.space_id, x.old_end_at, x.new_end_at
       FROM reservation_extensions x JOIN reservations r ON r.id = x.reservation_id
       WHERE r.sede_id = ? AND x.old_end_at < ? AND x.new_end_at > ?
         AND (x.status = 'procesando_pago' OR (x.status = 'pendiente_pago' AND x.hold_expires_at > ?))`,
      sedeId,
      e,
      s,
      nowMs,
    ],
    [
      `SELECT id, vehicle_type_id, space_id, entered_at FROM entries
       WHERE sede_id = ? AND status = 'abierta' AND reservation_id IS NULL`,
      sedeId,
    ],
  ];
}

/** Convierte las filas de `occupationQueries` en intervalos ocupados. */
export function toOccupations(rows: unknown[][], nowMs: number, excludeReservationId?: string): Occupation[] {
  const [res, ext, walkins] = rows as [ReservationRow[], ExtensionRow[], WalkinRow[]];
  const out: Occupation[] = [];
  for (const r of res) {
    if (r.id === excludeReservationId) continue;
    const end = r.status === 'en_curso' && r.end_at < nowMs + LATE_MARGIN_MS ? nowMs + LATE_MARGIN_MS : r.end_at;
    out.push({ ref: r.id, vehicle_type_id: r.vehicle_type_id, space_id: r.space_id, s: r.start_at, e: end });
  }
  for (const x of ext) {
    if (x.reservation_id === excludeReservationId) continue;
    out.push({ ref: x.reservation_id, vehicle_type_id: x.vehicle_type_id, space_id: x.space_id, s: x.old_end_at, e: x.new_end_at });
  }
  for (const w of walkins) {
    out.push({ ref: w.id, vehicle_type_id: w.vehicle_type_id, space_id: w.space_id, s: w.entered_at, e: Math.max(nowMs, w.entered_at) + WALKIN_EXPECTED_MS });
  }
  return out;
}

/** Ocupaciones que se cruzan con [s, e) en una sede (tres lecturas en un solo viaje a D1). */
export async function occupations(env: Env, sedeId: string, s: number, e: number, nowMs: number, excludeReservationId?: string) {
  return toOccupations(await batchAll(env.DB, occupationQueries(sedeId, s, e, nowMs)), nowMs, excludeReservationId);
}

/** Espacios numerados activos de una sede, con el tipo de vehículo que admite cada uno. */
export function spacesQuery(sedeId: string, typeId?: string): Query {
  return typeId
    ? [
        `SELECT sp.id, sp.label, st.vehicle_type_id FROM spaces sp JOIN space_types st ON st.space_id = sp.id
         WHERE sp.sede_id = ? AND sp.active = 1 AND st.vehicle_type_id = ? ORDER BY sp.label`,
        sedeId,
        typeId,
      ]
    : [
        `SELECT sp.id, sp.label, st.vehicle_type_id FROM spaces sp JOIN space_types st ON st.space_id = sp.id
         WHERE sp.sede_id = ? AND sp.active = 1 ORDER BY sp.label`,
        sedeId,
      ];
}

/** Cálculo puro de la disponibilidad de un tipo en [s, e) a partir de los datos ya leídos. */
export function summarizeAvailability(
  cfg: { capacity_general: number; accepted: number } | null | undefined,
  spaces: SpaceRow[],
  occ: Occupation[],
  typeId: string,
  s: number,
  e: number,
): Availability {
  if (!cfg || !cfg.accepted) return { capacityGeneral: 0, pooledFree: 0, freeSpaces: [], totalSpaces: 0, available: 0 };
  const own = spaces.filter((sp) => sp.vehicle_type_id === typeId);
  const pooled = occ.filter((o) => o.space_id === null && o.vehicle_type_id === typeId);
  const pooledFree = Math.max(0, cfg.capacity_general - maxOverlap(pooled, s, e));
  const busySpaces = new Set(occ.filter((o) => o.space_id && o.s < e && o.e > s).map((o) => o.space_id));
  const freeSpaces = own.filter((sp) => !busySpaces.has(sp.id)).map((sp) => ({ id: sp.id, label: sp.label }));
  return {
    capacityGeneral: cfg.capacity_general,
    pooledFree,
    freeSpaces,
    totalSpaces: own.length,
    available: pooledFree + freeSpaces.length,
  };
}

/** Disponibilidad exacta de un tipo de vehículo en una sede para [s, e) (RF-045, RF-046, RF-047). Un solo viaje a D1. */
export async function computeAvailability(
  env: Env,
  sedeId: string,
  typeId: string,
  s: number,
  e: number,
  nowMs: number,
  opts: { excludeReservationId?: string } = {},
): Promise<Availability> {
  const [cfgRows, spaces, ...occRows] = await batchAll(env.DB, [
    ['SELECT capacity_general, accepted FROM sede_tipos WHERE sede_id = ? AND vehicle_type_id = ?', sedeId, typeId],
    spacesQuery(sedeId, typeId),
    ...occupationQueries(sedeId, s, e, nowMs),
  ]);
  const cfg = (cfgRows as { capacity_general: number; accepted: number }[] | undefined)?.[0];
  return summarizeAvailability(cfg, (spaces ?? []) as SpaceRow[], toOccupations(occRows, nowMs, opts.excludeReservationId), typeId, s, e);
}

type Agg = { sede_id: string; [k: string]: unknown };
export type NowSummary = Map<string, { capacity: number; occupied: number; free: number }>;

/** Consultas del resumen "disponible ahora": capacidad, espacios, reservas y entradas agrupadas por sede. */
export function availabilityNowQueries(set: SedeSet, typeId: string | null, nowMs: number): Query[] {
  const typeFilter = typeId ? ' AND vehicle_type_id = ?' : '';
  const typeArgs = typeId ? [typeId] : [];
  const horizon = nowMs + HOUR;
  return [
    [`SELECT sede_id, SUM(capacity_general) AS cap FROM sede_tipos WHERE accepted = 1 AND sede_id IN (${set.sql})${typeFilter} GROUP BY sede_id`, ...set.args, ...typeArgs],
    [
      typeId
        ? `SELECT sp.sede_id, COUNT(DISTINCT sp.id) AS n FROM spaces sp JOIN space_types st ON st.space_id = sp.id
           WHERE sp.active = 1 AND sp.sede_id IN (${set.sql}) AND st.vehicle_type_id = ? GROUP BY sp.sede_id`
        : `SELECT sede_id, COUNT(*) AS n FROM spaces WHERE active = 1 AND sede_id IN (${set.sql}) GROUP BY sede_id`,
      ...set.args,
      ...typeArgs,
    ],
    [
      `SELECT sede_id, COUNT(*) AS n FROM reservations
       WHERE sede_id IN (${set.sql})${typeFilter} AND start_at < ? AND (end_at > ? OR status = 'en_curso')
         AND (status IN ('confirmada','en_curso','procesando_pago') OR (status = 'pendiente_pago' AND hold_expires_at > ?))
       GROUP BY sede_id`,
      ...set.args,
      ...typeArgs,
      horizon,
      nowMs,
      nowMs,
    ],
    [`SELECT sede_id, COUNT(*) AS n FROM entries WHERE status = 'abierta' AND reservation_id IS NULL AND sede_id IN (${set.sql})${typeFilter} GROUP BY sede_id`, ...set.args, ...typeArgs],
  ];
}

/** Arma el resumen por sede a partir de las filas de `availabilityNowQueries`. */
export function toNowSummary(sedeIds: string[], rows: unknown[][]): NowSummary {
  const [cap, spaces, res, walk] = rows as [Agg[], Agg[], Agg[], Agg[]];
  const get = (list: Agg[], key: string) => new Map(list.map((r) => [r.sede_id, Number(r[key] ?? 0)]));
  const capM = get(cap, 'cap');
  const spM = get(spaces, 'n');
  const resM = get(res, 'n');
  const walkM = get(walk, 'n');
  const result: NowSummary = new Map();
  for (const id of sedeIds) {
    const capacity = (capM.get(id) ?? 0) + (spM.get(id) ?? 0);
    const occupied = (resM.get(id) ?? 0) + (walkM.get(id) ?? 0);
    result.set(id, { capacity, occupied, free: Math.max(0, capacity - occupied) });
  }
  return result;
}

/**
 * Resumen rápido "disponible ahora" para listados: cuenta ocupaciones activas en [ahora, ahora + 1 h)
 * sobre la capacidad total de cada sede. Cuatro consultas agrupadas, un solo viaje a D1.
 */
export async function availabilityNow(env: Env, sedeIds: string[], typeId: string | null, nowMs: number): Promise<NowSummary> {
  if (!sedeIds.length) return new Map();
  return toNowSummary(sedeIds, await batchAll(env.DB, availabilityNowQueries(sedeSetOf(sedeIds), typeId, nowMs)));
}
