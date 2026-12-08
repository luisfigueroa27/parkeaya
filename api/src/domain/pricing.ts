import { HOUR, MINUTE } from '../lib/time';

export interface Rate {
  price_hour_cents: number;
  price_day_cents: number;
  late_fee_hour_cents: number;
}

export const LATE_TOLERANCE_MS = 10 * MINUTE;

export function quoteHours(rate: Rate, hours: number): number {
  return rate.price_hour_cents * hours;
}

export function quoteDays(rate: Rate, days: number): number {
  return rate.price_day_cents * days;
}

/**
 * Cobro sin reserva (RF-071): bloques iniciados de 30 minutos.
 * Hasta 30 min se cobra media tarifa por hora; cada bloque iniciado adicional suma otra media tarifa.
 */
export function walkInCharge(rateHourCents: number, enteredAt: number, exitAt: number): { blocks: number; amount: number } {
  const minutes = Math.max(0, (exitAt - enteredAt) / MINUTE);
  const blocks = Math.max(1, Math.ceil(minutes / 30));
  return { blocks, amount: blocks * Math.round(rateHourCents / 2) };
}

/** Retraso en la salida (RF-057): horas iniciadas después de una tolerancia de 10 minutos. */
export function lateFee(lateFeeHourCents: number, endAt: number, exitAt: number): { hours: number; amount: number } {
  if (exitAt <= endAt + LATE_TOLERANCE_MS) return { hours: 0, amount: 0 };
  const hours = Math.ceil((exitAt - endAt) / HOUR);
  return { hours, amount: hours * lateFeeHourCents };
}
