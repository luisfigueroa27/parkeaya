// Formatos para Perú (hora de Lima, UTC−5 fijo).

const LIMA = -5 * 3600_000;
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

export const pad = (n: number) => String(n).padStart(2, '0');

export function lima(ms: number) {
  const d = new Date(ms + LIMA);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), dow: d.getUTCDay() };
}

export function limaToMs(y: number, m: number, d: number, hh = 0, mm = 0) {
  return Date.UTC(y, m - 1, d, hh, mm) - LIMA;
}

export function dateKey(ms: number) {
  const p = lima(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function fromDateKey(key: string, hh = 0, mm = 0) {
  const [y, m, d] = key.split('-').map(Number);
  return limaToMs(y!, m!, d!, hh, mm);
}

export const hour = (ms: number) => {
  const p = lima(ms);
  return `${pad(p.hh)}:${pad(p.mm)}`;
};

export function dayLabel(ms: number, now = Date.now()) {
  const k = dateKey(ms);
  if (k === dateKey(now)) return 'Hoy';
  if (k === dateKey(now + 86_400_000)) return 'Mañana';
  const p = lima(ms);
  return `${DIAS[p.dow]} ${p.d}`;
}

export function dateTime(ms: number) {
  return `${dayLabel(ms)} ${hour(ms)}`;
}

export function longDate(ms: number) {
  const p = lima(ms);
  return `${DIAS_LARGOS[p.dow]} ${p.d} de ${MESES[p.m - 1]}`;
}

export function soles(cents: number | null | undefined, compact = false) {
  if (cents === null || cents === undefined) return '—';
  const v = cents / 100;
  if (compact && Number.isInteger(v)) return `S/ ${v}`;
  return `S/ ${v.toFixed(2)}`;
}

/** Precio para la loseta: "5" o "2.50" */
export function priceNumber(cents: number | null | undefined) {
  if (cents === null || cents === undefined) return '—';
  const v = cents / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

export function distance(km: number) {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  return `${km.toFixed(1)} km`;
}

export function duration(ms: number) {
  const min = Math.round(ms / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function timeAgo(ms: number) {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'ahora';
  if (diff < 3600_000) return `hace ${Math.floor(diff / 60_000)} min`;
  if (diff < 86_400_000) return `hace ${Math.floor(diff / 3600_000)} h`;
  return dayLabel(ms);
}

export const FEATURE_LABELS: Record<string, string> = {
  techado: 'Techado',
  vigilancia_24h: 'Vigilancia 24 h',
  vigilancia: 'Vigilancia',
  camaras: 'Cámaras',
  iluminado: 'Iluminado',
  amplio: 'Espacios amplios',
  lavado: 'Lavado de autos',
  economico: 'Precio económico',
  cerca_mercado: 'Cerca al mercado',
};

export const METHOD_LABELS: Record<string, string> = {
  efectivo: 'Efectivo',
  yape: 'Yape',
  plin: 'Plin',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
};

export const STATUS_LABELS: Record<string, string> = {
  pendiente_pago: 'Pago pendiente',
  procesando_pago: 'Procesando pago',
  confirmada: 'Confirmada',
  en_curso: 'En curso',
  finalizada: 'Finalizada',
  cancelada: 'Cancelada',
  expirada: 'Expirada',
};

export const ROLE_LABELS: Record<string, string> = {
  conductor: 'Conductor',
  anfitrion: 'Anfitrión',
  operador: 'Operador',
  admin: 'Súper administrador',
};

export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

export const titleCase = (s: string) => s.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());

export function statusTone(s: string): 'ok' | 'dark' | 'warn' | 'bad' | 'neutral' {
  if (s === 'confirmada') return 'ok';
  if (s === 'en_curso') return 'dark';
  if (s === 'pendiente_pago' || s === 'procesando_pago') return 'warn';
  if (s === 'cancelada' || s === 'expirada') return 'bad';
  return 'neutral';
}
