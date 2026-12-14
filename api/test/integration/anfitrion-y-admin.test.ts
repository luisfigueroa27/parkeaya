import { describe, expect, it } from 'vitest';
import { call, DEMO, login, PNG } from './helpers';

describe('flujo completo de una reserva en la cochera (RF-055, RF-066, RF-069)', () => {
  it('reserva que empieza ahora → entrada → ampliación pagada → salida', async () => {
    const driver = await login(...DEMO.conductor);
    const op = await login(...DEMO.operador);
    const r = await call('POST', '/reservations', { token: driver.accessToken, json: { sedeId: 'sede_plaza', vehicleId: 'veh_demo_auto', mode: 'hora', start: Date.now(), hours: 2 } });
    expect(r.status).toBe(201);
    const pay = (url: string) => call('POST', '/payments/demo', { json: { t: new URL(url).searchParams.get('t'), tokenId: 'demo', email: 'conductor@demo.parkeaya.pe' } });
    expect((await pay(r.data.payUrl)).status).toBe(200);
    const id = r.data.reservation.id;

    const found = await call('GET', '/ops/sede_plaza/search?q=ABC123', { token: op.accessToken });
    expect(found.data.reservations.some((x: { reservationId: string }) => x.reservationId === id)).toBe(true);
    expect((await call('POST', '/ops/sede_plaza/entries', { token: op.accessToken, json: { reservationId: id, observedPlate: 'ZZZ-999' } })).status).toBe(409);
    const entry = await call('POST', '/ops/sede_plaza/entries', { token: op.accessToken, json: { reservationId: id } });
    expect(entry.status).toBe(201);
    expect(entry.data.ticket.html).toContain('ENTRADA');
    expect((await call('POST', '/ops/sede_plaza/entries', { token: op.accessToken, json: { reservationId: id } })).status).toBe(409);

    const ext = await call('POST', `/reservations/${id}/extend`, { token: driver.accessToken, json: { hours: 1 } });
    expect(ext.status).toBe(201);
    expect((await pay(ext.data.payUrl)).status).toBe(200);
    const after = await call('GET', `/reservations/${id}`, { token: driver.accessToken });
    expect(after.data.reservation.endAt).toBe(r.data.reservation.endAt + 3_600_000);
    expect(after.data.reservation.status).toBe('en_curso');

    const quote = await call('GET', `/ops/entries/${entry.data.entry.id}/exit-quote`, { token: op.accessToken });
    expect(quote.data.amountCents).toBe(0);
    expect((await call('POST', `/ops/entries/${entry.data.entry.id}/exit`, { token: op.accessToken, json: {} })).status).toBe(200);
    expect((await call('GET', `/reservations/${id}`, { token: driver.accessToken })).data.reservation.status).toBe('finalizada');

    const notes = await call('GET', '/me/notifications', { token: (await login(...DEMO.anfitrion)).accessToken });
    const kinds = new Set(notes.data.notifications.map((n: { kind: string }) => n.kind));
    for (const k of ['nueva_reserva', 'entrada', 'salida']) expect(kinds.has(k)).toBe(true);
  });

  it('la cotización calcula 10 % y respeta los 7 días de anticipación', async () => {
    const driver = await login(...DEMO.conductor);
    const start = Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 3 * 3_600_000;
    const q = await call('POST', '/reservations/quote', { token: driver.accessToken, json: { sedeId: 'sede_plaza', vehicleId: 'veh_demo_auto', mode: 'hora', start, hours: 3 } });
    expect(q.status).toBe(200);
    expect(q.data.commissionCents).toBe(Math.round(q.data.amountCents * 0.1));
    const far = await call('POST', '/reservations/quote', { token: driver.accessToken, json: { sedeId: 'sede_plaza', vehicleId: 'veh_demo_auto', mode: 'hora', start: start + 8 * 86_400_000, hours: 1 } });
    expect(far.status).toBe(400);
  });
});

describe('anfitrión: finanzas, retiros y reportes (RF-083 a RF-098)', () => {
  it('retiro mínimo de S/ 100 y sin superar el saldo', async () => {
    const host = await login(...DEMO.anfitrion);
    expect((await call('POST', '/host/withdrawals', { token: host.accessToken, json: { amountCents: 5000 } })).status).toBe(400);
    expect((await call('POST', '/host/withdrawals', { token: host.accessToken, json: { amountCents: 10_000_000 } })).status).toBe(400);
    const f = await call('GET', '/host/finance', { token: host.accessToken });
    expect(f.status).toBe(200);
    expect(f.data.availableCents).toBeGreaterThanOrEqual(0);
  });

  it('reportes del día y exportación CSV', async () => {
    const host = await login(...DEMO.anfitrion);
    const op = await login(...DEMO.operador);
    await call('POST', '/ops/sede_plaza/walkins', { token: op.accessToken, json: { plate: 'CSV-001', vehicleTypeId: 'vt_auto' } });
    const today = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
    const r = await call('GET', `/host/reports?from=${today}&to=${today}`, { token: host.accessToken });
    expect(r.status).toBe(200);
    expect(r.data.report.flow.entradas).toBeGreaterThanOrEqual(1);
    const csv = await call('GET', `/host/reports/export?kind=entradas&from=${today}&to=${today}`, { token: host.accessToken });
    expect(csv.status).toBe(200);
    expect(String(csv.data)).toContain('CSV-001');
  });
});

describe('operadores del anfitrión (RF-007)', () => {
  it('muestra el nombre de RENIEC antes de crear la cuenta y rechaza DNI ya registrados', async () => {
    const host = await login(...DEMO.anfitrion);
    const r = await call('POST', '/host/operators/dni', { token: host.accessToken, json: { dni: '45678912' } });
    expect(r.status).toBe(200);
    expect(r.data.nombres.length).toBeGreaterThan(0);
    expect(r.data.apellidoPaterno.length).toBeGreaterThan(0);
    expect((await call('POST', '/host/operators/dni', { token: host.accessToken, json: { dni: '10000003' } })).status).toBe(409);
    // Un conductor no puede consultar DNI de terceros
    const driver = await login(...DEMO.conductor);
    expect((await call('POST', '/host/operators/dni', { token: driver.accessToken, json: { dni: '45678912' } })).status).toBe(403);
  });

  it('cambia a un operador de cochera y cierra sus sesiones', async () => {
    const host = await login(...DEMO.anfitrion);
    const created = await call('POST', '/host/operators', {
      token: host.accessToken,
      json: { dni: '45678913', email: 'operador.cambio@test.pe', password: 'Operador2026', sedeId: 'sede_plaza' },
    });
    expect(created.status).toBe(201);
    const op = await login('45678913', 'Operador2026');
    expect((await call('GET', '/me', { token: op.accessToken })).status).toBe(200);

    const moved = await call('PATCH', `/host/operators/${created.data.id}`, { token: host.accessToken, json: { sedeId: 'sede_arco' } });
    expect(moved.status).toBe(200);
    expect(moved.data.sessionsClosed).toBe(true);
    const list = await call('GET', '/host/operators', { token: host.accessToken });
    const row = list.data.operators.find((o: { id: string }) => o.id === created.data.id);
    expect(row.sedeId).toBe('sede_arco');
    // Deja de operar la sede anterior al instante, aunque su token siga vigente
    expect((await call('POST', '/ops/sede_plaza/walkins', { token: op.accessToken, json: { plate: 'MOV-001', vehicleTypeId: 'vt_auto' } })).status).toBe(403);
    const sedes = await call('GET', '/ops/sedes', { token: op.accessToken });
    expect(sedes.data.sedes.map((s: { id: string }) => s.id)).toEqual(['sede_arco']);
    // Y no puede renovar la sesión: debe volver a entrar
    expect((await call('POST', '/auth/refresh', { json: { refreshToken: op.refreshToken } })).status).toBe(401);
    // No se puede asignar una sede que no es del anfitrión
    expect((await call('PATCH', `/host/operators/${created.data.id}`, { token: host.accessToken, json: { sedeId: 'sede_inexistente' } })).status).toBeGreaterThanOrEqual(403);
    // Desactivado, pierde el acceso en la siguiente solicitud
    const again = await login('45678913', 'Operador2026');
    await call('PATCH', `/host/operators/${created.data.id}`, { token: host.accessToken, json: { active: false } });
    expect((await call('GET', '/ops/sede_arco/summary', { token: again.accessToken })).status).toBe(401);
  });
});

describe('súper administrador (RF-028 a RF-034)', () => {
  it('no aprueba una sede sin fotos; la aprueba después de subirlas', async () => {
    const admin = await login(...DEMO.admin);
    const host = await login(...DEMO.anfitrion);
    expect((await call('POST', '/admin/sedes/sede_pendiente/approve', { token: admin.accessToken })).status).toBe(400);
    const f = new FormData();
    f.append('file', new Blob([PNG], { type: 'image/png' }), 'foto.png');
    expect((await call('POST', '/host/sedes/sede_pendiente/files?kind=foto', { token: host.accessToken, form: f })).status).toBe(201);
    expect((await call('POST', '/admin/sedes/sede_pendiente/approve', { token: admin.accessToken })).status).toBe(200);
    expect((await call('GET', '/sedes/sede_pendiente')).status).toBe(200);
    const audit = await call('GET', '/admin/audit', { token: admin.accessToken });
    expect(audit.status).toBe(200);
  });
});

describe('cuenta y vehículos del conductor (RF-007, RF-012 a RF-015)', () => {
  it('lista vehículos, evita placas duplicadas y edita el perfil', async () => {
    const driver = await login(...DEMO.conductor);
    const v = await call('GET', '/me/vehicles', { token: driver.accessToken });
    expect(v.data.vehicles.length).toBeGreaterThanOrEqual(2);
    expect((await call('POST', '/me/vehicles', { token: driver.accessToken, json: { plate: 'abc-123', vehicleTypeId: 'vt_auto' } })).status).toBe(409);
    const p = await call('PATCH', '/me', { token: driver.accessToken, json: { phone: '912345678' } });
    expect(p.status).toBe(200);
    expect((await call('GET', '/me', { token: driver.accessToken })).data.user.phone).toBe('912345678');
  });
});

describe('asistente sin Workers AI (modo de respaldo)', () => {
  it('responde con cocheras reales aunque el modelo no esté disponible', async () => {
    const r = await call('POST', '/chat', { json: { messages: [{ role: 'user', content: '¿Qué cochera barata hay cerca de la plaza?' }], location: { lat: -13.1631, lng: -74.2236 } } });
    expect(r.status).toBe(200);
    expect(typeof r.data.reply).toBe('string');
    expect(r.data.reply.length).toBeGreaterThan(20);
  });
});
