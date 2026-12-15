import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOrder } from '../../src/integrations/culqi';
import type { Env } from '../../src/env';

// Orden de Culqi que habilita Yape en el Checkout (especificación 003, HU-22)
const env = { CULQI_SECRET_KEY: 'sk_test_clave_de_prueba' } as unknown as Env;
const input = {
  amountCents: 300,
  description: 'Reserva PY-ABC123',
  orderNumber: 'PY-ABC123-x1',
  expiresAtMs: Date.UTC(2026, 11, 15, 12),
  client: { first_name: 'LUIS MIGUEL', last_name: 'FIGUEROA', email: 'conductor@demo.parkeaya.pe', phone_number: '900000004' },
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

describe('orden de Culqi para mostrar Yape', () => {
  it('crea la orden con el monto, sin confirmar y con vencimiento en segundos', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(201, { id: 'ord_test_1' }));
    expect(await createOrder(env, input)).toEqual({ id: 'ord_test_1' });
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toBe('https://api.culqi.com/v2/orders');
    const sent = JSON.parse(String((init as RequestInit).body));
    expect(sent).toMatchObject({ amount: 300, currency_code: 'PEN', confirm: false, expiration_date: input.expiresAtMs / 1000 });
    expect(sent.client_details.phone_number).toBe('900000004');
    expect((init as RequestInit).headers).toMatchObject({ authorization: 'Bearer sk_test_clave_de_prueba' });
  });

  it('reintenta una vez si Culqi falla (5xx) y usa otro número de orden', async () => {
    const f = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(async () => json(503, { merchant_message: 'Servicio no disponible' }))
      .mockImplementationOnce(async () => json(201, { id: 'ord_test_2' }));
    expect((await createOrder(env, input)).id).toBe('ord_test_2');
    const numbers = f.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)).order_number);
    expect(numbers).toEqual(['PY-ABC123-x1-1', 'PY-ABC123-x1-2']);
  });

  it('no reintenta un rechazo (4xx) y devuelve el motivo para el registro', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(400, { merchant_message: 'El campo phone_number es inválido' }));
    const r = await createOrder(env, input);
    expect(r.id).toBeNull();
    expect(r.reason).toContain('phone_number');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('sin respuesta de Culqi devuelve null: el pago sigue con tarjeta', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'));
    expect((await createOrder(env, input)).id).toBeNull();
  });
});
