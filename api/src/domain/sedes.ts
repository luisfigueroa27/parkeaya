import type { Env } from '../env';
import { all, parseJson, type Query } from '../lib/db';
import { sedeSetOf, type SedeSet } from './availability';
import { publicFileUrl } from '../lib/files';
import { hhmmToMinutes, limaParts } from '../lib/time';
import { isOpenAt, parseSchedule, type Schedule } from './schedule';

export interface SedeRow {
  id: string;
  host_id: string;
  name: string;
  description: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  rejection_reason: string | null;
  published: number;
  schedule_json: string;
  allows_overnight: number;
  modes: 'hora' | 'dia' | 'ambas';
  onsite_methods: string;
  features: string;
  cover_key: string | null;
  created_at: number;
  updated_at: number;
  approved_at: number | null;
}

export interface TipoRow {
  sede_id: string;
  vehicle_type_id: string;
  name: string;
  icon: string;
  accepted: number;
  capacity_general: number;
  price_hour_cents: number;
  price_day_cents: number;
  late_fee_hour_cents: number;
}

/** Tarifas y capacidad por tipo de vehículo de un conjunto de sedes. */
export function tiposQuery(set: SedeSet): Query {
  return [
    `SELECT st.*, vt.name, vt.icon FROM sede_tipos st JOIN vehicle_types vt ON vt.id = st.vehicle_type_id
     WHERE st.sede_id IN (${set.sql}) ORDER BY vt.created_at, vt.name`,
    ...set.args,
  ];
}

export function groupTipos(rows: TipoRow[]): Map<string, TipoRow[]> {
  const map = new Map<string, TipoRow[]>();
  for (const r of rows) {
    const list = map.get(r.sede_id) ?? [];
    list.push(r);
    map.set(r.sede_id, list);
  }
  return map;
}

export async function tiposOf(env: Env, sedeIds: string[]): Promise<Map<string, TipoRow[]>> {
  if (!sedeIds.length) return new Map();
  const [sql, ...args] = tiposQuery(sedeSetOf(sedeIds));
  return groupTipos(await all<TipoRow>(env.DB, sql, ...args));
}

const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function todayHours(s: Schedule, nowMs: number): string {
  if (s.is24h) return 'Abierto 24 horas';
  const d = s.days[limaParts(nowMs).dow]!;
  if (d.closed) return 'Hoy cerrado';
  return `Hoy ${d.open} – ${d.close}`;
}

export function scheduleSummary(s: Schedule): { day: string; hours: string }[] {
  if (s.is24h) return [{ day: 'Todos los días', hours: '24 horas' }];
  // Agrupa días consecutivos con el mismo horario (lunes primero)
  const order = [1, 2, 3, 4, 5, 6, 0];
  const out: { day: string; hours: string }[] = [];
  let i = 0;
  while (i < order.length) {
    const d = s.days[order[i]!]!;
    const label = d.closed ? 'Cerrado' : `${d.open} – ${d.close}`;
    let j = i;
    while (j + 1 < order.length) {
      const n = s.days[order[j + 1]!]!;
      const nl = n.closed ? 'Cerrado' : `${n.open} – ${n.close}`;
      if (nl !== label) break;
      j++;
    }
    out.push({ day: i === j ? DIAS_CORTOS[order[i]!]! : `${DIAS_CORTOS[order[i]!]} a ${DIAS_CORTOS[order[j]!]}`, hours: label });
    i = j + 1;
  }
  return out;
}

export function sedeCard(env: Env, s: SedeRow, tipos: TipoRow[], nowMs: number, extra: Record<string, unknown> = {}) {
  const sched = parseSchedule(s.schedule_json);
  const accepted = tipos.filter((t) => t.accepted);
  const priceFrom = accepted.length ? Math.min(...accepted.map((t) => t.price_hour_cents)) : null;
  const dayFrom = accepted.length ? Math.min(...accepted.map((t) => t.price_day_cents)) : null;
  return {
    id: s.id,
    name: s.name,
    address: s.address,
    district: s.district,
    lat: s.lat,
    lng: s.lng,
    coverUrl: publicFileUrl(env, s.cover_key),
    priceFromCents: priceFrom,
    priceDayFromCents: dayFrom,
    modes: s.modes,
    features: parseJson<string[]>(s.features, []),
    isOpenNow: isOpenAt(sched, nowMs),
    todayHours: todayHours(sched, nowMs),
    vehicleTypes: accepted.map((t) => ({ id: t.vehicle_type_id, name: t.name, icon: t.icon, priceHourCents: t.price_hour_cents })),
    ...extra,
  };
}

export function closesInMinutes(s: Schedule, nowMs: number): number | null {
  if (s.is24h) return null;
  const p = limaParts(nowMs);
  const d = s.days[p.dow]!;
  if (d.closed) return null;
  return hhmmToMinutes(d.close) - (p.hh * 60 + p.mm);
}
