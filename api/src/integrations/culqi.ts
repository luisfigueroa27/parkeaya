import type { Env } from '../env';
import { HttpError } from '../lib/http';

const API = 'https://api.culqi.com/v2';

export interface CulqiCharge {
  object: 'charge';
  id: string;
  amount: number;
  currency_code: string;
  email: string;
  outcome?: { type?: string; code?: string; user_message?: string; merchant_message?: string };
  metadata?: Record<string, string>;
  action_code?: string;
}

export interface ChargeResult {
  ok: boolean;
  chargeId?: string;
  requires3ds?: boolean;
  userMessage?: string;
  raw?: unknown;
}

function secret(env: Env) {
  if (!env.CULQI_SECRET_KEY) throw new HttpError(500, 'culqi_no_configurado', 'Falta CULQI_SECRET_KEY en el servidor.');
  return env.CULQI_SECRET_KEY;
}

/**
 * Crea un cargo con el token generado por Culqi Checkout en el dispositivo.
 * El importe siempre lo calcula el backend, nunca el cliente.
 */
export async function createCharge(
  env: Env,
  p: {
    amountCents: number;
    email: string;
    tokenId: string;
    description: string;
    metadata: Record<string, string>;
    antifraud: { first_name: string; last_name: string; phone_number?: string };
  },
): Promise<ChargeResult> {
  const r = await fetch(`${API}/charges`, {
    method: 'POST',
    headers: { authorization: `Bearer ${secret(env)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      amount: p.amountCents,
      currency_code: 'PEN',
      email: p.email,
      source_id: p.tokenId,
      capture: true,
      description: p.description.slice(0, 80),
      metadata: p.metadata,
      antifraud_details: {
        first_name: p.antifraud.first_name.slice(0, 50),
        last_name: p.antifraud.last_name.slice(0, 50),
        country_code: 'PE',
        address_city: 'Ayacucho',
        ...(p.antifraud.phone_number ? { phone_number: p.antifraud.phone_number } : {}),
      },
    }),
  });
  const j = (await r.json().catch(() => ({}))) as CulqiCharge & { object?: string; user_message?: string; merchant_message?: string };
  if (r.ok && j.object === 'charge' && j.id) {
    return { ok: true, chargeId: j.id, raw: j };
  }
  // Culqi responde con action_code = "REVIEW" cuando el banco exige autenticación 3DS
  if (j.action_code === 'REVIEW') {
    return { ok: false, requires3ds: true, userMessage: 'Tu banco pide autenticación adicional (3DS). Usa otra tarjeta o Yape.', raw: j };
  }
  return {
    ok: false,
    userMessage: j.user_message || j.outcome?.user_message || 'El pago fue rechazado. Revisa los datos o usa otro medio.',
    raw: j,
  };
}

/**
 * Orden de Culqi para el Checkout multipago (v4). Sin una orden, el Checkout solo muestra tarjetas;
 * con ella aparece también Yape. Yape y tarjeta terminan igual: Culqi entrega un token y el backend
 * crea el cargo con `createCharge`, así que la orden no mueve dinero por sí sola.
 *
 * Una orden se usa para UNA apertura del Checkout: si se reutiliza después de abrirlo, Culqi puede
 * mostrar solo tarjetas. Por eso la página pide una orden nueva cada vez que se toca "Pagar".
 * Si Culqi no responde o falla (5xx), se reintenta una vez.
 */
export interface OrderInput {
  amountCents: number;
  description: string;
  orderNumber: string;
  expiresAtMs: number;
  client: { first_name: string; last_name: string; email: string; phone_number: string };
}

export async function createOrder(env: Env, p: OrderInput): Promise<{ id: string | null; reason?: string }> {
  let last = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(`${API}/orders`, {
        method: 'POST',
        headers: { authorization: `Bearer ${secret(env)}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          amount: p.amountCents,
          currency_code: 'PEN',
          description: p.description.slice(0, 80),
          // Número distinto en cada intento: Culqi no acepta dos órdenes con el mismo número
          order_number: `${p.orderNumber}-${attempt}`.slice(0, 40),
          expiration_date: Math.floor(p.expiresAtMs / 1000),
          confirm: false,
          client_details: {
            first_name: p.client.first_name.slice(0, 50),
            last_name: p.client.last_name.slice(0, 50),
            email: p.client.email,
            phone_number: p.client.phone_number,
          },
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { id?: string; merchant_message?: string; user_message?: string };
      if (r.ok && j.id) return { id: j.id };
      last = `HTTP ${r.status}: ${j.merchant_message ?? j.user_message ?? 'sin detalle'}`;
      if (r.status < 500) break; // un 4xx no mejora al repetir
    } catch (err) {
      last = `sin respuesta: ${(err as Error).message}`;
    }
  }
  console.warn('Culqi no creó la orden; el Checkout mostrará solo tarjeta.', last);
  return { id: null, reason: last };
}

export async function getCharge(env: Env, chargeId: string): Promise<CulqiCharge | null> {
  const r = await fetch(`${API}/charges/${encodeURIComponent(chargeId)}`, {
    headers: { authorization: `Bearer ${secret(env)}` },
  });
  if (!r.ok) return null;
  return (await r.json()) as CulqiCharge;
}

/** Devolución total o parcial de un cargo (cancelaciones con 80 %, RF-052). */
export async function createRefund(env: Env, chargeId: string, amountCents: number): Promise<{ ok: boolean; refundId?: string; message?: string }> {
  const r = await fetch(`${API}/refunds`, {
    method: 'POST',
    headers: { authorization: `Bearer ${secret(env)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ amount: amountCents, charge_id: chargeId, reason: 'solicitud_comprador' }),
  });
  const j = (await r.json().catch(() => ({}))) as { id?: string; object?: string; merchant_message?: string; user_message?: string };
  if (r.ok && j.id) return { ok: true, refundId: j.id };
  return { ok: false, message: j.merchant_message || j.user_message || `Culqi respondió ${r.status}` };
}
