import { createExecutionContext, createScheduledController, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import worker from '../../src/index';
import type { Env } from '../../src/env';
import { call, DEMO, login, nextHour } from './helpers';

const E = env as unknown as Env;
const S: Record<string, any> = {};
const pay = async (payUrl: string) => {
  const t = new URL(payUrl).searchParams.get('t');
  return call('POST', '/payments/demo', { json: { t, tokenId: 'demo', email: 'conductor@demo.parkeaya.pe' } });
};

beforeAll(async () => {
  S.driver = await login(...DEMO.conductor);
  S.host = await login(...DEMO.anfitrion);
  // Sede de prueba con 3 espacios para autos, abierta 24 h
  const r = await call('POST', '/host/sedes', {
    token: S.host.accessToken,
    json: {
      name: 'Sede de integración',
      address: 'Jr. Prueba 123, Huamanga',
      district: 'Ayacucho',
      lat: -13.1635,
      lng: -74.224,
      schedule: { is24h: true, days: Array.from({ length: 7 }, () => ({ open: '00:00', close: '24:00', closed: false })) },
      allowsOvernight: true,
      modes: 'ambas',
      onsiteMethods: ['efectivo'],
      features: [],
      tipos: [{ vehicleTypeId: 'vt_auto', accepted: true, capacityGeneral: 3, priceHourCents: 400, priceDayCents: 3000, lateFeeHourCents: 500 }],
    },
  });
  expect(r.status).toBe(201);
  S.sede = r.data.sede.id;
  S.cars = [];
  for (let i = 0; i < 8; i++) {
    const v = await call('POST', '/me/vehicles', { token: S.driver.accessToken, json: { plate: `INT-${100 + i}`, vehicleTypeId: 'vt_auto' } });
    expect(v.status).toBe(201);
    S.cars.push(v.data.id);
  }
});

describe('Durable Object por sede: sin sobreventa (RF-048, ADR-003)', () => {
  it('8 reservas simultáneas para 3 espacios → exactamente 3 aceptadas', async () => {
    const start = nextHour(2);
    const res = await Promise.all(
      S.cars.map((vehicleId: string) => call('POST', '/reservations', { token: S.driver.accessToken, json: { sedeId: S.sede, vehicleId, mode: 'hora', start, hours: 2 } })),
    );
    const ok = res.filter((r) => r.status === 201);
    const full = res.filter((r) => r.status === 409);
    expect(ok).toHaveLength(3);
    expect(full).toHaveLength(5);
    expect(full.every((r) => r.data.error.code === 'sin_disponibilidad')).toBe(true);
    S.holds = ok.map((r) => r.data);
  });
});

describe('orden de Culqi por cada apertura del pago (especificación 003)', () => {
  it('la página pide una orden nueva al tocar Pagar y no reutiliza una guardada', async () => {
    const h = S.holds[1];
    const page = await call('GET', new URL(h.payUrl).pathname + new URL(h.payUrl).search);
    expect(page.status).toBe(200);
    expect(page.data).not.toContain('"order"');
    const t = new URL(h.payUrl).searchParams.get('t');
    // En modo demo no hay Culqi: responde sin orden y la página abre solo tarjeta
    const r = await call('POST', '/pay/order', { json: { t } });
    expect(r.status).toBe(200);
    expect(r.data).toEqual({ order: null });
  });

  it('rechaza pedir una orden con un enlace inválido', async () => {
    expect((await call('POST', '/pay/order', { json: { t: 'no-es-un-ticket' } })).status).toBe(410);
  });
});

describe('pago, comisión y ledger (RF-050, RF-059, RF-062)', () => {
  it('el pago confirma la reserva y separa 10 % para la plataforma', async () => {
    const h = S.holds[0];
    expect((await pay(h.payUrl)).status).toBe(200);
    expect((await pay(h.payUrl)).status).toBe(409); // un solo cobro por reserva
    const r = await call('GET', `/reservations/${h.reservation.id}`, { token: S.driver.accessToken });
    expect(r.data.reservation.status).toBe('confirmada');
    const amount = r.data.reservation.amountCents;
    const ledger = await E.DB.prepare('SELECT beneficiary, amount_cents FROM ledger_entries WHERE reservation_id = ?').bind(h.reservation.id).all<{ beneficiary: string; amount_cents: number }>();
    const byKind = Object.fromEntries(ledger.results.map((l) => [l.beneficiary, l.amount_cents]));
    expect(byKind.plataforma).toBe(Math.round(amount * 0.1));
    expect(byKind.anfitrion).toBe(amount - Math.round(amount * 0.1));
    S.confirmed = r.data.reservation;
  });

  it('otro conductor no puede ver la reserva', async () => {
    const d = await call('POST', '/auth/dni', { json: { dni: '72345678', turnstileToken: 'x' } });
    const other = await call('POST', '/auth/register', { json: { ticket: d.data.ticket, email: 'otro@test.pe', phone: '987654322', password: 'Clave2026', role: 'conductor', acceptTerms: true } });
    expect((await call('GET', `/reservations/${S.confirmed.id}`, { token: other.data.accessToken })).status).toBe(403);
  });

  it('cancelar con 1 h o más devuelve el 80 % y libera el espacio', async () => {
    const r = await call('POST', `/reservations/${S.confirmed.id}/cancel`, { token: S.driver.accessToken });
    expect(r.status).toBe(200);
    expect(r.data.refundCents).toBe(Math.round(S.confirmed.amountCents * 0.8));
    const { startAt, endAt } = S.confirmed;
    const a = await call('GET', `/sedes/${S.sede}/availability?type=vt_auto&start=${startAt}&end=${endAt}`);
    expect(a.data.available).toBe(1); // 3 espacios − 2 retenciones vivas
  });
});

describe('tareas programadas (Cron, RF-049)', () => {
  it('una retención vencida pasa a expirada y libera capacidad', async () => {
    const hold = S.holds[1].reservation;
    await E.DB.prepare('UPDATE reservations SET hold_expires_at = ? WHERE id = ?').bind(Date.now() - 1000, hold.id).run();
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ scheduledTime: Date.now(), cron: '* * * * *' }), E, ctx);
    await waitOnExecutionContext(ctx);
    const row = await E.DB.prepare('SELECT status FROM reservations WHERE id = ?').bind(hold.id).first<{ status: string }>();
    expect(row?.status).toBe('expirada');
  });
});

describe('webhook de Culqi idempotente (RF-060)', () => {
  it('el mismo evento se procesa una sola vez', async () => {
    const evt = { id: 'evt_test_1', type: 'charge.creation.succeeded', data: JSON.stringify({ object: 'charge', id: 'chr_x' }) };
    expect((await call('POST', '/webhooks/culqi', { json: evt })).data.duplicate).toBeUndefined();
    expect((await call('POST', '/webhooks/culqi', { json: evt })).data.duplicate).toBe(true);
    const n = await E.DB.prepare("SELECT COUNT(*) AS n FROM webhook_events WHERE id = 'evt_test_1'").first<{ n: number }>();
    expect(n?.n).toBe(1);
  });
});
