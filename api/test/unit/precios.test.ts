import { describe, expect, it } from 'vitest';
import { lateFee, LATE_TOLERANCE_MS, quoteDays, quoteHours, walkInCharge } from '../../src/domain/pricing';
import { CANCEL_REFUND_RATE, COMMISSION_RATE, formatSoles, MIN_WITHDRAWAL_CENTS, splitCommission } from '../../src/lib/money';
import { priceFor } from '../../src/domain/reservations';
import { HOUR, MINUTE } from '../../src/lib/time';

const rate = { price_hour_cents: 250, price_day_cents: 1500, late_fee_hour_cents: 300 };

describe('tarifas (RF-019, RF-045)', () => {
  it('cobra por horas y por días', () => {
    expect(quoteHours(rate, 2)).toBe(500);
    expect(quoteDays(rate, 3)).toBe(4500);
  });

  it('priceFor separa comisión y monto del anfitrión', () => {
    expect(priceFor(rate, 'hora', 2)).toEqual({ amountCents: 500, commissionCents: 50, hostAmountCents: 450 });
    expect(priceFor(rate, 'dia', 1)).toEqual({ amountCents: 1500, commissionCents: 150, hostAmountCents: 1350 });
  });
});

describe('comisión y reglas económicas (RF-062)', () => {
  it('aplica 10 % y el resto es del anfitrión', () => {
    expect(COMMISSION_RATE).toBe(0.1);
    expect(splitCommission(2000)).toEqual({ commission: 200, host: 1800 });
  });

  it('redondea al céntimo y nunca pierde dinero', () => {
    for (const amount of [1, 5, 99, 333, 12345]) {
      const { commission, host } = splitCommission(amount);
      expect(commission + host).toBe(amount);
      expect(Number.isInteger(commission)).toBe(true);
    }
  });

  it('constantes de devolución y retiro', () => {
    expect(CANCEL_REFUND_RATE).toBe(0.8);
    expect(MIN_WITHDRAWAL_CENTS).toBe(10_000);
    expect(formatSoles(250)).toBe('S/ 2.50');
  });
});

describe('cobro sin reserva por bloques de 30 min (RF-071)', () => {
  const t0 = Date.UTC(2026, 11, 8, 15, 0);
  it('cobra un bloque mínimo', () => {
    expect(walkInCharge(400, t0, t0 + 5 * MINUTE)).toEqual({ blocks: 1, amount: 200 });
  });
  it('suma bloques iniciados', () => {
    expect(walkInCharge(400, t0, t0 + 31 * MINUTE)).toEqual({ blocks: 2, amount: 400 });
    expect(walkInCharge(400, t0, t0 + 2 * HOUR)).toEqual({ blocks: 4, amount: 800 });
  });
});

describe('cobro por retraso con 10 min de tolerancia (RF-057)', () => {
  const end = Date.UTC(2026, 11, 8, 20, 0);
  it('no cobra dentro de la tolerancia', () => {
    expect(lateFee(300, end, end + LATE_TOLERANCE_MS)).toEqual({ hours: 0, amount: 0 });
  });
  it('cobra cada hora iniciada después de la tolerancia', () => {
    expect(lateFee(300, end, end + 11 * MINUTE)).toEqual({ hours: 1, amount: 300 });
    expect(lateFee(300, end, end + 61 * MINUTE)).toEqual({ hours: 2, amount: 600 });
  });
});
