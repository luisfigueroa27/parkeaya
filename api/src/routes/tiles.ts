import { Hono } from 'hono';
import type { AppEnv } from '../env';

/**
 * Teselas del mapa servidas por el propio Worker.
 *
 * La app pide /tiles/{z}/{x}/{y}.png (o {y}@2x.png en pantallas de alta densidad) a nuestro API.
 * El Worker busca primero en la caché de Cloudflare (Cache API) y solo si no está la pide al
 * proveedor (CARTO por defecto) con la llave secreta CARTO_API_KEY, que nunca llega al celular.
 * Así el mapa carga desde el centro de datos más cercano y el proveedor recibe pocas solicitudes.
 */
export const tiles = new Hono<AppEnv>();

// Región de Ayacucho con margen. Con zoom alto solo servimos teselas dentro de este recuadro.
const BBOX = { west: -75.6, south: -14.6, east: -72.8, north: -12.0 };
const MIN_Z = 3;
const MAX_Z = 19;
const BBOX_FROM_Z = 9;
const TTL = 60 * 60 * 24 * 7; // 7 días
const DEFAULT_UPSTREAM = 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key={key}';

const lngToX = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
const latToY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/** true si la tesela es válida y está dentro del área que atendemos. */
export function tileAllowed(z: number, x: number, y: number) {
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (z < MIN_Z || z > MAX_Z) return false;
  const n = 2 ** z;
  if (x < 0 || y < 0 || x >= n || y >= n) return false;
  if (z < BBOX_FROM_Z) return true;
  return x >= lngToX(BBOX.west, z) && x <= lngToX(BBOX.east, z) && y >= latToY(BBOX.north, z) && y <= latToY(BBOX.south, z);
}

const empty = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

tiles.get('/tiles/:z/:x/:file', async (c) => {
  const m = /^(\d+)(@2x)?\.png$/.exec(c.req.param('file'));
  const z = Number(c.req.param('z'));
  const x = Number(c.req.param('x'));
  const y = m ? Number(m[1]) : NaN;
  const retina = m?.[2] === '@2x';
  if (!m || !tileAllowed(z, x, y)) return empty(404);

  const apiKey = c.env.CARTO_API_KEY;
  if (!apiKey) {
    console.warn('tiles: falta el secreto CARTO_API_KEY');
    return empty(503);
  }

  const upstream = c.env.TILE_UPSTREAM || DEFAULT_UPSTREAM;
  // La clave de caché no incluye la llave del proveedor; sí el proveedor, para no mezclar estilos.
  const cacheKey = new Request(`https://tiles.cache/${encodeURIComponent(upstream.replace(/\?.*$/, ''))}/${z}/${x}/${y}${retina ? '@2x' : ''}.png`);
  const cache = caches.default;

  const hit = await cache.match(cacheKey);
  if (hit) {
    const res = new Response(hit.body, hit);
    res.headers.set('x-tile-cache', 'HIT');
    return res;
  }

  const build = (r: boolean) =>
    upstream.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)).replace('{r}', r ? '@2x' : '').replace('{key}', encodeURIComponent(apiKey));
  const get = (url: string) =>
    fetch(url, { headers: { 'user-agent': 'ParkeaYa/1.0 (+https://parkeaya.online)' }, cf: { cacheTtl: TTL, cacheEverything: true } });

  let up = await get(build(retina));
  // Si el proveedor no tiene versión @2x, usamos la normal
  if (!up.ok && retina) up = await get(build(false));
  if (!up.ok || !(up.headers.get('content-type') ?? '').startsWith('image/')) {
    console.warn('tiles: el proveedor respondió', up.status);
    return empty(up.status === 404 ? 404 : 502);
  }

  const res = new Response(up.body, {
    headers: {
      'content-type': up.headers.get('content-type') ?? 'image/png',
      'cache-control': `public, max-age=${TTL}, stale-while-revalidate=86400`,
      'access-control-allow-origin': '*',
      'x-tile-cache': 'MISS',
    },
  });
  c.executionCtx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
});
