// Reglas económicas de ParkeaYa (Capítulo I, 1.5 del informe).

export const COMMISSION_RATE = 0.1; // 10 % sobre el importe base
export const CANCEL_REFUND_RATE = 0.8; // devolución del 80 % si se cancela con ≥ 1 h
export const MIN_WITHDRAWAL_CENTS = 10_000; // S/ 100

export function splitCommission(amountCents: number) {
  const commission = Math.round(amountCents * COMMISSION_RATE);
  return { commission, host: amountCents - commission };
}

export function formatSoles(cents: number): string {
  return `S/ ${(cents / 100).toFixed(2)}`;
}
