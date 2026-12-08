import { hhmmToMinutes, limaDateToUtc, limaParts, MINUTE } from '../lib/time';

export interface DaySchedule {
  open: string; // "07:00"
  close: string; // "22:00" o "24:00"
  closed: boolean;
}

export interface Schedule {
  is24h: boolean;
  days: DaySchedule[]; // 7 elementos, índice 0 = domingo
}

export const DEFAULT_SCHEDULE: Schedule = {
  is24h: false,
  days: Array.from({ length: 7 }, () => ({ open: '07:00', close: '22:00', closed: false })),
};

export function parseSchedule(json: string | null | undefined): Schedule {
  try {
    const s = JSON.parse(json ?? '') as Schedule;
    if (s && Array.isArray(s.days) && s.days.length === 7) return s;
  } catch {
    /* usa el horario por defecto */
  }
  return DEFAULT_SCHEDULE;
}

/** ¿La sede atiende en ese instante? `asExit` acepta salir justo a la hora de cierre. */
export function isOpenAt(s: Schedule, ms: number, asExit = false): boolean {
  if (s.is24h) return true;
  const p = limaParts(ms);
  const min = p.hh * 60 + p.mm;
  const day = s.days[p.dow]!;
  if (!day.closed) {
    const open = hhmmToMinutes(day.open);
    const close = hhmmToMinutes(day.close);
    if (asExit ? min > open && min <= close : min >= open && min < close) return true;
  }
  // Salida a las 00:00 de un día cuyo anterior cierra a las 24:00
  if (asExit && min === 0) {
    const prev = s.days[(p.dow + 6) % 7]!;
    if (!prev.closed && hhmmToMinutes(prev.close) === 1440) return true;
  }
  return false;
}

/** Todo el intervalo [start, end) cae dentro del horario de atención. */
export function intervalWithinOpen(s: Schedule, start: number, end: number): boolean {
  if (s.is24h) return true;
  for (let t = start; t < end; t += 15 * MINUTE) if (!isOpenAt(s, t)) return false;
  return isOpenAt(s, end, true);
}

/** Valida una reserva por horas (RF-042, RF-043). */
export function validateHourWindow(s: Schedule, start: number, end: number, allowsOvernight: boolean): string | null {
  if (!isOpenAt(s, start)) return 'La sede no atiende a la hora de inicio elegida.';
  if (!isOpenAt(s, end, true)) return 'La sede no atiende a la hora de salida elegida.';
  if (!allowsOvernight && !intervalWithinOpen(s, start, end)) {
    return 'Esta sede no permite dejar el vehículo durante el horario de cierre.';
  }
  return null;
}

/** Ventana de atención de un día (para reservas por días calendario, RF-044). */
export function dayWindow(s: Schedule, date: string): { start: number; end: number } | null {
  const base = limaDateToUtc(date);
  if (s.is24h) return { start: base, end: base + 1440 * MINUTE };
  const day = s.days[limaParts(base).dow]!;
  if (day.closed) return null;
  return { start: base + hhmmToMinutes(day.open) * MINUTE, end: base + hhmmToMinutes(day.close) * MINUTE };
}
