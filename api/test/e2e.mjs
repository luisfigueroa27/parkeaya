// Pruebas de extremo a extremo del API de ParkeaYa contra un Worker en ejecución.
// Uso: npm run dev:offline (en otra terminal) y luego  API_URL=http://localhost:8787 npm run test:e2e
// Requiere la base local con seed (npm run db:migrate:local && npm run db:seed:local),
// PAYMENTS_MODE=demo y DNI_PROVIDER=demo en .dev.vars.
// Los límites de solicitudes (Rate Limiting) siguen activos: espera 1 minuto entre ejecuciones.

const API = process.env.API_URL ?? 'http://localhost:8787';
const TS = 'XXXX.DUMMY.TOKEN.XXXX'; // token aceptado por la clave secreta de prueba de Turnstile
const results = [];
let failed = 0;

async function call(method, path, { token, json, form, raw } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  let bodyInit;
  if (json !== undefined) {
    headers['content-type'] = 'application/json';
    bodyInit = JSON.stringify(json);
  } else if (form) bodyInit = form;
  const r = await fetch(API + path, { method, headers, body: bodyInit });
  const text = await r.text();
  let data = text;
  if (!raw) {
    try {
      data = JSON.parse(text);
    } catch {
      /* html o csv */
    }
  }
  return { status: r.status, data, headers: r.headers };
}

async function test(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(['OK ', name, Date.now() - t]);
  } catch (e) {
    failed++;
    results.push(['FAIL', `${name} → ${e.message}`, Date.now() - t]);
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}
function expectStatus(r, status, label = '') {
  if (r.status !== status) throw new Error(`${label} esperado ${status}, obtuvo ${r.status}: ${JSON.stringify(r.data).slice(0, 240)}`);
}

const login = async (identifier, password) => {
  const r = await call('POST', '/auth/login', { json: { identifier, password, turnstileToken: TS } });
  expectStatus(r, 200, `login ${identifier}`);
  return r.data;
};

const HOUR = 3600_000;
const nextHour = (h) => Math.ceil(Date.now() / HOUR) * HOUR + h * HOUR;
// PNG válido de 1×1
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201e5270ade0000000049454e44ae426082', 'hex');

const S = {};

await test('Salud del Worker y D1', async () => {
  const r = await call('GET', '/health');
  expectStatus(r, 200);
  expect(r.data.ok === true, 'D1 no respondió');
});

await test('Configuración pública', async () => {
  const r = await call('GET', '/config');
  expectStatus(r, 200);
  expect(r.data.rules.holdMinutes === 5, 'regla de retención: 5 minutos (especificación 003)');
});

await test('Búsqueda por cercanía ordena por distancia (RF-037)', async () => {
  const r = await call('GET', '/sedes?lat=-13.1631&lng=-74.2236&radius=6');
  expectStatus(r, 200);
  expect(r.data.count >= 7, `pocas sedes: ${r.data.count}`);
  const d = r.data.sedes.map((s) => s.distanceKm);
  expect(d.every((x, i) => i === 0 || d[i - 1] <= x), 'no está ordenado por distancia');
  // RF-034: una sede pendiente no aparece ni se puede abrir públicamente
  const pend = await call('GET', '/sedes/sede_pendiente');
  if (pend.status === 404) expect(!r.data.sedes.some((s) => s.id === 'sede_pendiente'), 'muestra una sede pendiente (RF-034)');
});

await test('Filtros por tipo y precio (RF-038)', async () => {
  const r = await call('GET', '/sedes?type=vt_camioneta&maxPrice=5.5&sort=precio');
  expectStatus(r, 200);
  expect(r.data.sedes.every((s) => s.priceFromCents <= 550), 'precio fuera de filtro');
  const p = r.data.sedes.map((s) => s.priceFromCents);
  expect(p.every((x, i) => i === 0 || p[i - 1] <= x), 'no ordena por precio');
});

await test('Detalle de cochera con tarifas por tipo (RF-036)', async () => {
  const r = await call('GET', '/sedes/sede_plaza');
  expectStatus(r, 200);
  expect(r.data.sede.tipos.length === 3, 'tipos');
  expect(r.data.sede.tipos.find((t) => t.vehicleTypeId === 'vt_auto').capacity === 21, 'capacidad 18 general + 3 espacios');
});

await test('Rutas protegidas exigen sesión', async () => {
  expectStatus(await call('GET', '/me'), 401);
  expectStatus(await call('GET', '/reservations'), 401);
});

await test('Registro con DNI validado (RF-001)', async () => {
  const dni = String(70000000 + Math.floor(Math.random() * 999999)).padStart(8, '0');
  const d = await call('POST', '/auth/dni', { json: { dni, turnstileToken: TS } });
  expectStatus(d, 200, 'dni');
  expect(d.data.nombres && d.data.ticket, 'sin nombres/ticket');
  const bad = await call('POST', '/auth/register', { json: { ticket: d.data.ticket, email: `t${dni}@test.pe`, phone: '987654321', password: 'corta', role: 'conductor', acceptTerms: true } });
  expectStatus(bad, 400, 'contraseña débil');
  const r = await call('POST', '/auth/register', { json: { ticket: d.data.ticket, email: `t${dni}@test.pe`, phone: '987654321', password: 'Clave2026', role: 'conductor', acceptTerms: true } });
  expectStatus(r, 201, 'registro');
  expect(r.data.user.nombres === d.data.nombres, 'los nombres deben venir de RENIEC');
  S.other = r.data;
  const again = await call('POST', '/auth/dni', { json: { dni, turnstileToken: TS } });
  expectStatus(again, 409, 'DNI duplicado');
});

await test('Login, refresh con rotación y logout', async () => {
  const s = await login('conductor@demo.parkeaya.pe', 'Conductor2026');
  S.driver = s;
  const bad = await call('POST', '/auth/login', { json: { identifier: '10000004', password: 'mala', turnstileToken: TS } });
  expectStatus(bad, 401, 'clave incorrecta');
  const r = await call('POST', '/auth/refresh', { json: { refreshToken: s.refreshToken } });
  expectStatus(r, 200, 'refresh');
  const reuse = await call('POST', '/auth/refresh', { json: { refreshToken: s.refreshToken } });
  expectStatus(reuse, 401, 'refresh reutilizado');
  S.driver = r.data;
});

await test('Vehículos del conductor (RF-012 a RF-014)', async () => {
  const r = await call('GET', '/me/vehicles', { token: S.driver.accessToken });
  expectStatus(r, 200);
  expect(r.data.vehicles.length >= 2, 'vehículos demo');
  const dup = await call('POST', '/me/vehicles', { token: S.driver.accessToken, json: { plate: 'abc-123', vehicleTypeId: 'vt_auto' } });
  expectStatus(dup, 409, 'placa duplicada');
  // Ocho autos para la prueba de concurrencia
  S.cars = [];
  for (let i = 0; i < 8; i++) {
    const plate = `C${String(Date.now()).slice(-4)}${i}`.slice(0, 6);
    const v = await call('POST', '/me/vehicles', { token: S.driver.accessToken, json: { plate: `${plate.slice(0, 3)}-${plate.slice(3)}`, vehicleTypeId: 'vt_auto' } });
    expectStatus(v, 201, 'crear vehículo');
    S.cars.push(v.data.id);
  }
});

await test('Anfitrión crea sede con capacidad 3 (aprobación automática, RF-033)', async () => {
  S.host = await login('anfitrion@demo.parkeaya.pe', 'Anfitrion2026');
  const r = await call('POST', '/host/sedes', {
    token: S.host.accessToken,
    json: {
      name: `Sede prueba ${Date.now() % 10000}`,
      address: 'Jr. Prueba 123, Huamanga',
      district: 'Ayacucho',
      lat: -13.1635,
      lng: -74.224,
      schedule: { is24h: true, days: Array.from({ length: 7 }, () => ({ open: '00:00', close: '24:00', closed: false })) },
      allowsOvernight: true,
      modes: 'ambas',
      onsiteMethods: ['efectivo', 'yape'],
      features: ['techado'],
      tipos: [
        { vehicleTypeId: 'vt_auto', accepted: true, capacityGeneral: 3, priceHourCents: 400, priceDayCents: 3000, lateFeeHourCents: 500 },
        { vehicleTypeId: 'vt_moto', accepted: false, capacityGeneral: 0, priceHourCents: 0, priceDayCents: 0, lateFeeHourCents: 0 },
      ],
    },
  });
  expectStatus(r, 201, 'crear sede');
  expect(r.data.autoApproved === true, 'debió aprobarse sola');
  S.sede = r.data.sede.id;
});

await test('Subida de foto a R2 (solo imágenes, RF-029)', async () => {
  const fake = new FormData();
  fake.append('file', new Blob(['no soy imagen'], { type: 'image/png' }), 'x.png');
  expectStatus(await call('POST', `/host/sedes/${S.sede}/files?kind=foto`, { token: S.host.accessToken, form: fake }), 400, 'archivo falso');
  const f = new FormData();
  f.append('file', new Blob([PNG], { type: 'image/png' }), 'foto.png');
  const r = await call('POST', `/host/sedes/${S.sede}/files?kind=foto`, { token: S.host.accessToken, form: f });
  expectStatus(r, 201, 'subir foto');
  const img = await fetch(r.data.url);
  expect(img.status === 200 && img.headers.get('content-type') === 'image/png', 'no se sirve la foto');
  const rec = new FormData();
  rec.append('file', new Blob([PNG], { type: 'image/png' }), 'recibo.png');
  const pr = await call('POST', `/host/sedes/${S.sede}/files?kind=recibo`, { token: S.host.accessToken, form: rec });
  expectStatus(pr, 201, 'subir recibo');
  const unsigned = await fetch(pr.data.url.split('?')[0]);
  expect(unsigned.status === 403, 'el recibo privado no debe verse sin firma');
  expect((await fetch(pr.data.url)).status === 200, 'URL firmada válida');
});

await test('Concurrencia: 8 reservas simultáneas para 3 espacios → exactamente 3 (RF-048)', async () => {
  const start = nextHour(2);
  const reqs = S.cars.map((vehicleId) =>
    call('POST', '/reservations', { token: S.driver.accessToken, json: { sedeId: S.sede, vehicleId, mode: 'hora', start, hours: 2 } }),
  );
  const res = await Promise.all(reqs);
  const ok = res.filter((r) => r.status === 201);
  const full = res.filter((r) => r.status === 409);
  expect(ok.length === 3, `se crearon ${ok.length} retenciones`);
  expect(full.length === 5, `rechazadas ${full.length}`);
  expect(full.every((r) => r.data.error.code === 'sin_disponibilidad'), 'código de error');
  S.holds = ok.map((r) => r.data);
});

await test('Cotización respeta horario y anticipación (RF-041, RF-042)', async () => {
  const far = await call('POST', '/reservations/quote', { token: S.driver.accessToken, json: { sedeId: 'sede_plaza', vehicleId: 'veh_demo_auto', mode: 'hora', start: nextHour(24 * 8), hours: 1 } });
  expectStatus(far, 400, 'más de 7 días');
  const q = await call('POST', '/reservations/quote', { token: S.driver.accessToken, json: { sedeId: 'sede_plaza', vehicleId: 'veh_demo_auto', mode: 'hora', start: nextHour(3), hours: 3 } });
  expectStatus(q, 200, 'cotizar');
  expect(q.data.amountCents === 1500 && q.data.commissionCents === 150 && q.data.hostAmountCents === 1350, 'importe/comisión 10 %');
  const moto = await call('POST', '/reservations/quote', { token: S.driver.accessToken, json: { sedeId: 'sede_arco', vehicleId: 'veh_demo_moto', mode: 'hora', start: nextHour(3), hours: 1 } });
  expectStatus(moto, 400, 'tipo no aceptado');
});

await test('Página de pago alojada en el Worker', async () => {
  const r = await call('GET', new URL(S.holds[0].payUrl).pathname + new URL(S.holds[0].payUrl).search, { raw: true });
  expectStatus(r, 200);
  expect(String(r.data).includes('Simular pago aprobado'), 'no muestra el modo demo');
});

await test('Pago confirma la reserva y registra 10 % de comisión (RF-050, RF-062)', async () => {
  const h = S.holds[0];
  const t = new URL(h.payUrl).searchParams.get('t');
  const p = await call('POST', '/payments/demo', { json: { t, tokenId: 'demo', email: 'conductor@demo.parkeaya.pe' } });
  expectStatus(p, 200, 'pagar');
  const again = await call('POST', '/payments/demo', { json: { t, tokenId: 'demo', email: 'conductor@demo.parkeaya.pe' } });
  expectStatus(again, 409, 'pago doble');
  const r = await call('GET', `/reservations/${h.reservation.id}`, { token: S.driver.accessToken });
  expect(r.data.reservation.status === 'confirmada', 'no quedó confirmada');
  S.confirmed = r.data.reservation;
});

await test('Otro conductor no puede ver la reserva ajena', async () => {
  expectStatus(await call('GET', `/reservations/${S.confirmed.id}`, { token: S.other.accessToken }), 403);
});

await test('Cancelar con ≥ 1 h devuelve 80 % (RF-052, RF-054)', async () => {
  const r = await call('POST', `/reservations/${S.confirmed.id}/cancel`, { token: S.driver.accessToken });
  expectStatus(r, 200, 'cancelar');
  expect(r.data.refundCents === Math.round(S.confirmed.amountCents * 0.8), `devolución ${r.data.refundCents}`);
  expect(r.data.reservation.status === 'cancelada', 'estado');
});

await test('Retención pendiente se puede cancelar y libera capacidad', async () => {
  const r = await call('POST', `/reservations/${S.holds[1].reservation.id}/cancel`, { token: S.driver.accessToken });
  expectStatus(r, 200);
  const a = await call('GET', `/sedes/${S.sede}/availability?type=vt_auto&start=${S.holds[1].reservation.startAt}&end=${S.holds[1].reservation.endAt}`);
  expect(a.data.available === 2, `disponibles ${a.data.available}`);
});

await test('Reserva que empieza ahora + entrada por operador + ampliación (RF-055, RF-066)', async () => {
  const r = await call('POST', '/reservations', { token: S.driver.accessToken, json: { sedeId: 'sede_plaza', vehicleId: 'veh_demo_auto', mode: 'hora', start: Date.now(), hours: 2 } });
  expectStatus(r, 201, 'reservar ahora');
  const t = new URL(r.data.payUrl).searchParams.get('t');
  expectStatus(await call('POST', '/payments/demo', { json: { t, tokenId: 'demo', email: 'conductor@demo.parkeaya.pe' } }), 200, 'pagar');
  S.now = r.data.reservation;
  S.op = await login('10000003', 'Operador2026');
  const sr = await call('GET', `/ops/sede_plaza/search?q=ABC123`, { token: S.op.accessToken });
  expect(sr.data.reservations.some((x) => x.reservationId === S.now.id), 'búsqueda por placa');
  const wrong = await call('POST', '/ops/sede_plaza/entries', { token: S.op.accessToken, json: { reservationId: S.now.id, observedPlate: 'ZZZ-999' } });
  expectStatus(wrong, 409, 'placa distinta sin DNI');
  const e = await call('POST', '/ops/sede_plaza/entries', { token: S.op.accessToken, json: { reservationId: S.now.id } });
  expectStatus(e, 201, 'registrar entrada');
  expect(e.data.ticket.html.includes('ENTRADA'), 'ticket');
  S.entry = e.data.entry;
  const dupe = await call('POST', '/ops/sede_plaza/entries', { token: S.op.accessToken, json: { reservationId: S.now.id } });
  expectStatus(dupe, 409, 'doble entrada');
  const x = await call('POST', `/reservations/${S.now.id}/extend`, { token: S.driver.accessToken, json: { hours: 1 } });
  expectStatus(x, 201, 'ampliar');
  const xt = new URL(x.data.payUrl).searchParams.get('t');
  expectStatus(await call('POST', '/payments/demo', { json: { t: xt, tokenId: 'demo', email: 'conductor@demo.parkeaya.pe' } }), 200, 'pagar ampliación');
  const d = await call('GET', `/reservations/${S.now.id}`, { token: S.driver.accessToken });
  expect(d.data.reservation.endAt === S.now.endAt + HOUR, 'no se amplió el fin');
  expect(d.data.reservation.status === 'en_curso', 'estado en curso');
});

await test('Operador de otra sede no puede operar aquí', async () => {
  expectStatus(await call('GET', `/ops/sede_cusco/summary`, { token: S.op.accessToken }), 403);
});

await test('Salida con reserva finaliza sin cobro extra (RF-069)', async () => {
  const q = await call('GET', `/ops/entries/${S.entry.id}/exit-quote`, { token: S.op.accessToken });
  expect(q.data.amountCents === 0, 'no debería cobrar retraso');
  const r = await call('POST', `/ops/entries/${S.entry.id}/exit`, { token: S.op.accessToken, json: {} });
  expectStatus(r, 200, 'salida');
  const d = await call('GET', `/reservations/${S.now.id}`, { token: S.driver.accessToken });
  expect(d.data.reservation.status === 'finalizada', 'estado finalizada');
});

await test('Entrada sin reserva y cobro por bloques de 30 min (RF-067, RF-071)', async () => {
  const w = await call('POST', '/ops/sede_plaza/walkins', { token: S.op.accessToken, json: { plate: 'XYZ-789', vehicleTypeId: 'vt_auto', phone: '987654321' } });
  expectStatus(w, 201, 'walk-in');
  expect(w.data.ticket.whatsappUrl.startsWith('https://wa.me/51987654321'), 'enlace de WhatsApp');
  const dup = await call('POST', '/ops/sede_plaza/walkins', { token: S.op.accessToken, json: { plate: 'XYZ-789', vehicleTypeId: 'vt_auto' } });
  expectStatus(dup, 409, 'placa ya dentro');
  const q = await call('GET', `/ops/entries/${w.data.entry.id}/exit-quote`, { token: S.op.accessToken });
  expect(q.data.amountCents === 250, `1 bloque = media tarifa (obtuvo ${q.data.amountCents})`);
  expectStatus(await call('POST', `/ops/entries/${w.data.entry.id}/exit`, { token: S.op.accessToken, json: {} }), 400, 'falta medio de pago');
  const r = await call('POST', `/ops/entries/${w.data.entry.id}/exit`, { token: S.op.accessToken, json: { paymentMethod: 'yape' } });
  expectStatus(r, 200, 'salida walk-in');
  expect(r.data.ticket.html.includes('SALIDA'), 'ticket de salida');
});

await test('Admin: no aprueba sede sin fotos; aprueba tras subirlas (RF-031)', async () => {
  S.admin = await login('admin@demo.parkeaya.pe', 'Admin2026');
  const list = await call('GET', '/admin/sedes?status=pendiente', { token: S.admin.accessToken });
  const stillPending = list.data.sedes.some((s) => s.id === 'sede_pendiente');
  const noPhotos = await call('POST', '/admin/sedes/sede_pendiente/approve', { token: S.admin.accessToken });
  if (stillPending) {
    expectStatus(noPhotos, 400, 'aprobar sin fotos');
    const f = new FormData();
    f.append('file', new Blob([PNG], { type: 'image/png' }), 'foto.png');
    expectStatus(await call('POST', '/host/sedes/sede_pendiente/files?kind=foto', { token: S.host.accessToken, form: f }), 201, 'foto');
    expectStatus(await call('POST', '/admin/sedes/sede_pendiente/approve', { token: S.admin.accessToken }), 200, 'aprobar');
  } else {
    expectStatus(noPhotos, 409, 'ya aprobada en una ejecución previa');
  }
  expectStatus(await call('GET', '/admin/summary', { token: S.conductor?.accessToken ?? S.driver.accessToken }), 403, 'conductor en admin');
});

await test('Liquidación: mínimo S/ 100 y saldo disponible (RF-085)', async () => {
  expectStatus(await call('POST', '/host/withdrawals', { token: S.host.accessToken, json: { amountCents: 5000 } }), 400, 'mínimo');
  const r = await call('POST', '/host/withdrawals', { token: S.host.accessToken, json: { amountCents: 10000000 } });
  expectStatus(r, 400, 'saldo insuficiente');
  const f = await call('GET', '/host/finance', { token: S.host.accessToken });
  expectStatus(f, 200);
  expect(f.data.pendingCents > 0, 'debería haber saldo pendiente de reservas confirmadas');
  expect(f.data.availableCents >= 0, `el saldo disponible no puede ser negativo (${f.data.availableCents})`);
});

await test('Reportes y exportación CSV (RF-095, RF-098)', async () => {
  const today = new Date(Date.now() - 5 * HOUR).toISOString().slice(0, 10);
  const r = await call('GET', `/host/reports?from=${today}&to=${today}`, { token: S.host.accessToken });
  expectStatus(r, 200);
  expect(r.data.report.flow.entradas >= 2, 'entradas del día');
  const csv = await call('GET', `/host/reports/export?kind=entradas&from=${today}&to=${today}`, { token: S.host.accessToken, raw: true });
  expectStatus(csv, 200);
  expect(String(csv.data).includes('XYZ-789'), 'CSV sin la entrada sin reserva');
});

await test('Webhook de Culqi idempotente', async () => {
  const evt = { id: `evt_test_${Date.now()}`, type: 'charge.creation.succeeded', data: JSON.stringify({ object: 'charge', id: 'chr_test_x' }) };
  expectStatus(await call('POST', '/webhooks/culqi', { json: evt }), 200);
  const dup = await call('POST', '/webhooks/culqi', { json: evt });
  expect(dup.data.duplicate === true, 'el duplicado debe ignorarse');
});

await test('Asistente responde con datos reales (modo respaldo sin Workers AI)', async () => {
  const r = await call('POST', '/chat', { json: { messages: [{ role: 'user', content: '¿Qué cochera barata hay cerca de la plaza?' }], location: { lat: -13.1631, lng: -74.2236 } } });
  expectStatus(r, 200);
  expect(typeof r.data.reply === 'string' && r.data.reply.length > 20, 'respuesta vacía');
});

await test('Notificaciones al anfitrión (RF-080)', async () => {
  const r = await call('GET', '/me/notifications', { token: S.host.accessToken });
  const kinds = new Set(r.data.notifications.map((n) => n.kind));
  for (const k of ['nueva_reserva', 'reserva_cancelada', 'entrada', 'salida']) expect(kinds.has(k), `falta ${k}`);
});

const pad = (s, n) => String(s).padEnd(n);
console.log('\nResultados de pruebas E2E · ParkeaYa API');
console.log('─'.repeat(96));
for (const [st, name, ms] of results) console.log(`${pad(st, 5)} ${pad(name, 80)} ${String(ms).padStart(5)} ms`);
console.log('─'.repeat(96));
console.log(`${results.length - failed}/${results.length} pruebas aprobadas`);
process.exit(failed ? 1 : 0);
