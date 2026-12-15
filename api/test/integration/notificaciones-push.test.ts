import { createExecutionContext, createMessageBatch, getQueueResult } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import worker from '../../src/index';
import type { Env, PushJob } from '../../src/env';
import { checkPushReceipts } from '../../src/domain/push';
import { notifyUser } from '../../src/domain/notify';
import { call, DEMO, login } from './helpers';

// Notificaciones push con Expo (especificación 004). Expo se simula: no sale ninguna solicitud real.
const E = env as unknown as Env;
const TOKEN = 'ExponentPushToken[celular-de-prueba-0001]';
const GONE = 'ExponentPushToken[celular-desinstalado-02]';
const S: Record<string, any> = {};

const json = (status: number, b: unknown) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const tokenRow = (t: string) => E.DB.prepare('SELECT user_id, disabled_at FROM push_tokens WHERE token = ?').bind(t).first<{ user_id: string; disabled_at: number | null }>();

/** Simula Expo: responde a /send con un ticket por mensaje y guarda lo que se envió. */
function mockExpo(handler: (messages: any[]) => Response) {
  const sent: any[] = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://exp.host/')) return real(input as RequestInfo, init);
    const payload = JSON.parse(String(init?.body ?? '[]'));
    if (url.endsWith('/send')) sent.push(...payload);
    return handler(payload);
  });
  return sent;
}

async function runPushJob(job: PushJob) {
  const batch = createMessageBatch('parkeaya-emails', [{ id: 'p1', timestamp: new Date(), attempts: 1, body: job }]);
  const ctx = createExecutionContext();
  await worker.queue(batch as never, E);
  return getQueueResult(batch, ctx);
}

beforeAll(async () => {
  S.admin = await login(...DEMO.admin);
  S.host = await login(...DEMO.anfitrion);
});
afterEach(() => vi.restoreAllMocks());
// Ningún token de prueba queda activo para las demás pruebas
afterAll(async () => {
  await E.DB.prepare('UPDATE push_tokens SET disabled_at = ? WHERE token IN (?, ?)').bind(Date.now(), TOKEN, GONE).run();
});

describe('registro del celular (especificación 004)', () => {
  it('rechaza tokens que no son de Expo', async () => {
    const r = await call('POST', '/me/push-token', { token: S.admin.accessToken, json: { token: 'abc', platform: 'android' } });
    expect(r.status).toBe(400);
  });

  it('si otra persona inicia sesión en el mismo celular, los avisos pasan a su cuenta', async () => {
    expect((await call('POST', '/me/push-token', { token: S.host.accessToken, json: { token: TOKEN, platform: 'android', deviceName: 'Galaxy A54' } })).status).toBe(200);
    expect((await tokenRow(TOKEN))?.user_id).toBe(S.host.user.id);
    expect((await call('POST', '/me/push-token', { token: S.admin.accessToken, json: { token: TOKEN, platform: 'android' } })).status).toBe(200);
    const row = await tokenRow(TOKEN);
    expect(row?.user_id).toBe(S.admin.user.id);
    expect(row?.disabled_at).toBeNull();
  });
});

describe('envío por la cola', () => {
  it('cada aviso de la bandeja también se encola como push, con datos para abrir la pantalla correcta', async () => {
    const send = vi.fn(async () => undefined);
    await notifyUser({ ...E, EMAIL_QUEUE: { send } as never }, S.admin.user.id, 'sede_pendiente', 'Nueva sede por revisar', 'Cochera de prueba', { sedeId: 'sede_x' });
    expect(send).toHaveBeenCalledTimes(1);
    const job = (send.mock.calls[0] as unknown[])[0] as PushJob;
    expect(job).toMatchObject({ type: 'push', userId: S.admin.user.id, title: 'Nueva sede por revisar', body: 'Cochera de prueba' });
    expect(job.data).toMatchObject({ sedeId: 'sede_x', kind: 'sede_pendiente' });
    expect(String(job.data.notificationId)).toMatch(/^ntf_/);
  });

  it('el consumidor envía a Expo con canal "avisos", prioridad alta y sonido, y guarda el ticket', async () => {
    const sent = mockExpo((msgs) => json(200, { data: msgs.map((_, i) => ({ status: 'ok', id: `tkt_ok_${i}` })) }));
    const res = await runPushJob({ type: 'push', userId: S.admin.user.id, title: 'Reserva confirmada', body: 'Cochera Plaza Mayor', data: { kind: 'reserva_confirmada' } });
    expect(res.explicitAcks).toEqual(['p1']);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: TOKEN, title: 'Reserva confirmada', channelId: 'avisos', priority: 'high', sound: 'default' });
    const ticket = await E.DB.prepare('SELECT token FROM push_tickets WHERE id = ?').bind('tkt_ok_0').first<{ token: string }>();
    expect(ticket?.token).toBe(TOKEN);
  });

  it('si Expo responde que la app fue desinstalada, ese celular deja de recibir avisos', async () => {
    await call('POST', '/me/push-token', { token: S.admin.accessToken, json: { token: GONE, platform: 'android' } });
    mockExpo((msgs) =>
      json(200, { data: msgs.map((m) => (m.to === GONE ? { status: 'error', message: 'no registrado', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: `tkt_${Math.random()}` })) }),
    );
    await runPushJob({ type: 'push', userId: S.admin.user.id, title: 'Prueba', body: 'Prueba', data: {} });
    expect((await tokenRow(GONE))?.disabled_at).not.toBeNull();
    expect((await tokenRow(TOKEN))?.disabled_at).toBeNull();
  });

  it('si Expo no responde, el mensaje se reintenta más tarde', async () => {
    mockExpo(() => json(503, { errors: [{ message: 'Servicio no disponible' }] }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await runPushJob({ type: 'push', userId: S.admin.user.id, title: 'Prueba', body: 'Prueba', data: {} });
    expect(res.retryMessages.map((m) => m.msgId)).toEqual(['p1']);
  });

  it('un usuario sin celulares registrados no genera solicitudes a Expo', async () => {
    const sent = mockExpo(() => json(200, { data: [] }));
    const res = await runPushJob({ type: 'push', userId: S.host.user.id, title: 'Prueba', body: 'Prueba', data: {} });
    expect(res.explicitAcks).toEqual(['p1']);
    expect(sent).toHaveLength(0);
  });
});

describe('recibos y cierre de sesión', () => {
  it('los recibos de Expo con DeviceNotRegistered desactivan el token y se borran', async () => {
    await call('POST', '/me/push-token', { token: S.admin.accessToken, json: { token: GONE, platform: 'android' } });
    await E.DB.prepare('INSERT INTO push_tickets (id, token, created_at) VALUES (?,?,?)').bind('tkt_viejo', GONE, Date.now() - 20 * 60_000).run();
    mockExpo(() => json(200, { data: { tkt_viejo: { status: 'error', message: 'no registrado', details: { error: 'DeviceNotRegistered' } } } }));
    const r = await checkPushReceipts(E);
    expect(r.disabled).toBeGreaterThanOrEqual(1);
    expect((await tokenRow(GONE))?.disabled_at).not.toBeNull();
    expect(await E.DB.prepare('SELECT id FROM push_tickets WHERE id = ?').bind('tkt_viejo').first()).toBeNull();
  });

  it('al cerrar sesión, el celular deja de recibir los avisos de esa cuenta', async () => {
    const s = await login(...DEMO.admin);
    await call('POST', '/me/push-token', { token: s.accessToken, json: { token: TOKEN, platform: 'android' } });
    expect((await call('POST', '/auth/logout', { json: { refreshToken: s.refreshToken, pushToken: TOKEN } })).status).toBe(200);
    expect((await tokenRow(TOKEN))?.disabled_at).not.toBeNull();
  });
});
