// Concurrencia de escritura SOLO EN LOCAL (npm run e2e:api en la carpeta api):
// 60 conductores intentan reservar el mismo horario en una sede con 10 espacios.
// El Durable Object de la sede debe aceptar exactamente 10 (sin sobreventa) bajo carga.
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const API = (__ENV.API_URL || 'http://localhost:8787').replace(/\/$/, '');
if (/parkeaya\.online/.test(API)) throw new Error('Este escenario crea datos: ejecútalo solo contra el Worker local.');

const N = 60;
const CAPACIDAD = 10;
// Un 409 "sin disponibilidad" es la respuesta correcta para quien llegó tarde, no un error
http.setResponseCallback(http.expectedStatuses(200, 201, 409));
const aceptadas = new Counter('reservas_aceptadas');
const rechazadas = new Counter('reservas_sin_espacio');

export const options = {
  scenarios: { rafaga: { executor: 'per-vu-iterations', vus: N, iterations: 1, maxDuration: '1m' } },
  thresholds: {
    reservas_aceptadas: [`count==${CAPACIDAD}`],
    reservas_sin_espacio: [`count==${N - CAPACIDAD}`],
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
  },
};

const headers = (token) => ({ headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
const post = (path, body, token) => http.post(`${API}${path}`, JSON.stringify(body), headers(token));
const login = (identifier, password) => post('/auth/login', { identifier, password, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' }).json('accessToken');

export function setup() {
  const host = login('anfitrion@demo.parkeaya.pe', 'Anfitrion2026');
  const driver = login('conductor@demo.parkeaya.pe', 'Conductor2026');
  const sede = post(
    '/host/sedes',
    {
      name: `Sede k6 ${Date.now() % 100000}`,
      address: 'Jr. Carga 1, Huamanga',
      district: 'Ayacucho',
      lat: -13.164,
      lng: -74.225,
      schedule: { is24h: true, days: Array.from({ length: 7 }, () => ({ open: '00:00', close: '24:00', closed: false })) },
      allowsOvernight: true,
      modes: 'ambas',
      onsiteMethods: ['efectivo'],
      features: [],
      tipos: [{ vehicleTypeId: 'vt_auto', accepted: true, capacityGeneral: CAPACIDAD, priceHourCents: 300, priceDayCents: 2000, lateFeeHourCents: 400 }],
    },
    host,
  );
  if (sede.status !== 201) throw new Error(`No se pudo crear la sede: ${sede.status} ${sede.body}`);
  const vehicles = [];
  const tag = String(Date.now()).slice(-2);
  for (let i = 0; i < N; i++) {
    const v = post('/me/vehicles', { plate: `K${tag}-${100 + i}`, vehicleTypeId: 'vt_auto' }, driver);
    if (v.status !== 201) throw new Error(`No se pudo crear el vehículo ${i}: ${v.status} ${v.body}`);
    vehicles.push(v.json('id'));
  }
  const start = Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 2 * 3_600_000;
  return { token: driver, sedeId: sede.json('sede.id'), vehicles, start };
}

export default function (data) {
  const r = post('/reservations', { sedeId: data.sedeId, vehicleId: data.vehicles[__VU - 1], mode: 'hora', start: data.start, hours: 2 }, data.token);
  if (r.status === 201) aceptadas.add(1);
  else if (r.status === 409) rechazadas.add(1);
  check(r, { 'respuesta 201 (reservó) o 409 (sin espacio)': (x) => x.status === 201 || x.status === 409 });
}
