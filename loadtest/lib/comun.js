// Recorrido de un conductor que abre la app: lista de cocheras, detalle, disponibilidad y tipos.
// Solo lectura: se puede ejecutar contra producción sin crear datos.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

export const API = (__ENV.API_URL || 'https://api.parkeaya.online').replace(/\/$/, '');
export const WEB = (__ENV.WEB_URL || 'https://parkeaya.online').replace(/\/$/, '');
const CON_TESELAS = __ENV.TESELAS === '1';

export const cacheHit = new Rate('cache_hit_busqueda');
export const tBusqueda = new Trend('t_busqueda', true);
export const tDetalle = new Trend('t_detalle', true);
export const tDisponibilidad = new Trend('t_disponibilidad', true);

/** Umbrales de aceptación (CA-13.4 de la especificación 002). */
export const UMBRALES = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: ['p(95)<800'],
  't_busqueda': ['p(95)<800'],
  't_detalle': ['p(95)<800'],
  checks: ['rate>0.99'],
};

// Puntos donde la gente busca en Huamanga (centro, mercado, universidad, terminal)
const PUNTOS = [
  [-13.1631, -74.2236],
  [-13.1597, -74.2229],
  [-13.1517, -74.2155],
  [-13.1695, -74.2201],
];
const TIPOS = ['', 'vt_auto', 'vt_moto', 'vt_camioneta'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const HOUR = 3_600_000;

export function recorridoConductor() {
  let sedes = [];
  group('inicio: lista de cocheras', () => {
    const [lat, lng] = pick(PUNTOS);
    const tipo = pick(TIPOS);
    // Pequeña variación (±50 m) como la de un GPS real
    const jitter = () => (Math.random() - 0.5) * 0.0009;
    const r = http.get(`${API}/sedes?lat=${(lat + jitter()).toFixed(5)}&lng=${(lng + jitter()).toFixed(5)}&radius=6${tipo ? `&type=${tipo}` : ''}`, {
      tags: { name: 'GET /sedes' },
    });
    tBusqueda.add(r.timings.duration);
    cacheHit.add(r.headers['X-Cache'] === 'HIT');
    check(r, { 'búsqueda 200': (x) => x.status === 200, 'trae cocheras': (x) => (x.json('count') ?? 0) > 0 });
    sedes = r.status === 200 ? r.json('sedes') : [];
  });
  sleep(1 + Math.random() * 2);

  if (!sedes.length) return;
  const sede = pick(sedes);
  group('detalle de la cochera', () => {
    const r = http.get(`${API}/sedes/${sede.id}`, { tags: { name: 'GET /sedes/:id' } });
    tDetalle.add(r.timings.duration);
    check(r, { 'detalle 200': (x) => x.status === 200 });
    const start = Math.ceil(Date.now() / HOUR) * HOUR + HOUR;
    const a = http.get(`${API}/sedes/${sede.id}/availability?type=vt_auto&start=${start}&end=${start + 2 * HOUR}`, {
      tags: { name: 'GET /sedes/:id/availability' },
    });
    tDisponibilidad.add(a.timings.duration);
    check(a, { 'disponibilidad 200 o 404': (x) => x.status === 200 || x.status === 404 });
  });

  if (CON_TESELAS) {
    const r = http.get(`${API}/tiles/15/9628/17592.png`, { tags: { name: 'GET /tiles' } });
    check(r, { 'tesela 200': (x) => x.status === 200 });
  }
  sleep(1 + Math.random() * 2);
}

export function visitaWeb() {
  const r = http.get(`${WEB}/`, { tags: { name: 'GET web /' } });
  check(r, { 'web 200': (x) => x.status === 200 });
  http.get(`${WEB}/styles.css`, { tags: { name: 'GET web /styles.css' } });
  sleep(2);
}
