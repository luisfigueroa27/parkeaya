import { createMessageBatch, createExecutionContext, getQueueResult } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import worker from '../../src/index';
import type { EmailJob, Env } from '../../src/env';
import { call, DEMO, login, PNG } from './helpers';

const E = env as unknown as Env;

describe('operación de la sede (RF-066 a RF-071)', () => {
  it('entrada sin reserva cobra un bloque de 30 min y exige medio de pago', async () => {
    const op = await login(...DEMO.operador);
    const w = await call('POST', '/ops/sede_plaza/walkins', { token: op.accessToken, json: { plate: 'XYZ-789', vehicleTypeId: 'vt_auto', phone: '987654321' } });
    expect(w.status).toBe(201);
    expect(w.data.ticket.whatsappUrl.startsWith('https://wa.me/51987654321')).toBe(true);
    expect((await call('POST', '/ops/sede_plaza/walkins', { token: op.accessToken, json: { plate: 'XYZ-789', vehicleTypeId: 'vt_auto' } })).status).toBe(409);
    const q = await call('GET', `/ops/entries/${w.data.entry.id}/exit-quote`, { token: op.accessToken });
    expect(q.data.amountCents).toBe(250);
    expect((await call('POST', `/ops/entries/${w.data.entry.id}/exit`, { token: op.accessToken, json: {} })).status).toBe(400);
    expect((await call('POST', `/ops/entries/${w.data.entry.id}/exit`, { token: op.accessToken, json: { paymentMethod: 'yape' } })).status).toBe(200);
  });

  it('un operador no puede operar otra sede (autorización por recurso)', async () => {
    const op = await login(...DEMO.operador);
    expect((await call('GET', '/ops/sede_cusco/summary', { token: op.accessToken })).status).toBe(403);
  });
});

describe('archivos en R2 (RF-026, RF-029)', () => {
  it('rechaza archivos que no son imágenes', async () => {
    const host = await login(...DEMO.anfitrion);
    const fake = new FormData();
    fake.append('file', new Blob(['no soy imagen'], { type: 'image/png' }), 'x.png');
    expect((await call('POST', '/host/sedes/sede_plaza/files?kind=foto', { token: host.accessToken, form: fake })).status).toBe(400);
  });

  it('foto pública con caché inmutable; recibo privado solo con firma', async () => {
    const host = await login(...DEMO.anfitrion);
    const f = new FormData();
    f.append('file', new Blob([PNG], { type: 'image/png' }), 'foto.png');
    const foto = await call('POST', '/host/sedes/sede_plaza/files?kind=foto', { token: host.accessToken, form: f });
    expect(foto.status).toBe(201);
    const img = await call('GET', foto.data.url);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(img.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');

    const rec = new FormData();
    rec.append('file', new Blob([PNG], { type: 'image/png' }), 'recibo.png');
    const recibo = await call('POST', '/host/sedes/sede_plaza/files?kind=recibo', { token: host.accessToken, form: rec });
    expect(recibo.status).toBe(201);
    expect((await call('GET', recibo.data.url.split('?')[0])).status).toBe(403);
    const signed = await call('GET', recibo.data.url);
    expect(signed.status).toBe(200);
    expect(signed.headers.get('cache-control')).toBe('private, no-store');
  });
});

describe('cola de correos (Queues)', () => {
  it('el consumidor confirma los mensajes procesados', async () => {
    const batch = createMessageBatch<EmailJob>('parkeaya-emails', [
      { id: 'm1', timestamp: new Date(), attempts: 1, body: { to: 'a@test.pe', subject: 'Prueba', html: '<p>Hola</p>', text: 'Hola' } },
    ]);
    const ctx = createExecutionContext();
    await worker.queue(batch, E);
    const result = await getQueueResult(batch, ctx);
    expect(result.explicitAcks).toEqual(['m1']);
    expect(result.retryMessages).toEqual([]);
  });
});
