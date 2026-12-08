// Huamanga usa la hora de Perú (UTC−5, sin horario de verano).
// Todas las fechas se guardan en milisegundos UTC y se convierten aquí.

export const LIMA_OFFSET_MS = -5 * 60 * 60 * 1000;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface LimaParts {
  y: number;
  m: number; // 1-12
  d: number;
  hh: number;
  mm: number;
  dow: number; // 0 = domingo
}

export function limaParts(ms: number): LimaParts {
  const t = new Date(ms + LIMA_OFFSET_MS);
  return {
    y: t.getUTCFullYear(),
    m: t.getUTCMonth() + 1,
    d: t.getUTCDate(),
    hh: t.getUTCHours(),
    mm: t.getUTCMinutes(),
    dow: t.getUTCDay(),
  };
}

/** Convierte una fecha/hora local de Lima a ms UTC. */
export function limaToUtc(y: number, m: number, d: number, hh = 0, mm = 0): number {
  return Date.UTC(y, m - 1, d, hh, mm) - LIMA_OFFSET_MS;
}

/** "2026-12-08" → ms UTC de las 00:00 en Lima. */
export function limaDateToUtc(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) throw new Error('Fecha inválida');
  return limaToUtc(y, m, d);
}

export function limaDateString(ms: number): string {
  const p = limaParts(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

export function formatLima(ms: number, withDay = true): string {
  const p = limaParts(ms);
  const date = `${withDay ? DIAS[p.dow] + ' ' : ''}${p.d} ${MESES[p.m - 1]}`;
  return `${date}, ${pad(p.hh)}:${pad(p.mm)}`;
}

export function formatHour(ms: number): string {
  const p = limaParts(ms);
  return `${pad(p.hh)}:${pad(p.mm)}`;
}
