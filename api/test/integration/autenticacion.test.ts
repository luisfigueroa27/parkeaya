import { describe, expect, it } from 'vitest';
import { call, DEMO, login, TS } from './helpers';

describe('identidad y acceso (RF-001 a RF-006)', () => {
  it('registro con DNI: nombres de RENIEC, contraseña fuerte y DNI único', async () => {
    const dni = '71234567';
    const d = await call('POST', '/auth/dni', { json: { dni, turnstileToken: TS } });
    expect(d.status).toBe(200);
    expect(d.data.ticket).toBeTruthy();
    const base = { ticket: d.data.ticket, email: 'nuevo@test.pe', phone: '987654321', role: 'conductor', acceptTerms: true };
    expect((await call('POST', '/auth/register', { json: { ...base, password: 'corta' } })).status).toBe(400);
    const r = await call('POST', '/auth/register', { json: { ...base, password: 'Clave2026' } });
    expect(r.status).toBe(201);
    expect(r.data.user.nombres).toBe(d.data.nombres);
    expect((await call('POST', '/auth/dni', { json: { dni, turnstileToken: TS } })).status).toBe(409);
  });

  it('login correcto, contraseña incorrecta y refresh con rotación', async () => {
    const s = await login(...DEMO.conductor);
    const bad = await call('POST', '/auth/login', { json: { identifier: '10000004', password: 'mala', turnstileToken: TS } });
    expect(bad.status).toBe(401);
    const r = await call('POST', '/auth/refresh', { json: { refreshToken: s.refreshToken } });
    expect(r.status).toBe(200);
    // Un refresh ya usado no vuelve a servir
    expect((await call('POST', '/auth/refresh', { json: { refreshToken: s.refreshToken } })).status).toBe(401);
  });

  it('rutas protegidas exigen sesión y rol', async () => {
    expect((await call('GET', '/me')).status).toBe(401);
    const driver = await login(...DEMO.conductor);
    expect((await call('GET', '/me', { token: driver.accessToken })).status).toBe(200);
    expect((await call('GET', '/admin/summary', { token: driver.accessToken })).status).toBe(403);
    expect((await call('GET', '/host/sedes', { token: driver.accessToken })).status).toBe(403);
    const admin = await login(...DEMO.admin);
    expect((await call('GET', '/admin/summary', { token: admin.accessToken })).status).toBe(200);
  });
});
