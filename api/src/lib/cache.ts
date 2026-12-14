import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';

/**
 * Caché en el borde para respuestas públicas de solo lectura (ADR-009).
 *
 * Guarda la respuesta en la Cache API del centro de datos de Cloudflare que atendió la solicitud,
 * con una vigencia corta. Las siguientes solicitudes iguales se responden sin tocar D1.
 * La clave es una URL interna normalizada, nunca la URL del cliente, para que parámetros
 * irrelevantes (orden, mayúsculas, decimales de más) no fragmenten la caché.
 * Solo funciona en el dominio propio; en *.workers.dev la Cache API no guarda nada.
 *
 * La copia guardada en el borde lleva `public, max-age=<ttl>`; al cliente se le envía `no-store`.
 * Así la vigencia la controla solo el borde: el ajuste "Browser Cache TTL" de la zona (4 h por
 * defecto) reemplaza los max-age menores que él, y la app o el navegador guardarían la lista horas.
 */
/** Lo que recibe el cliente: siempre pide datos nuevos; la caché vive en el borde de Cloudflare. */
export const CLIENT_CACHE_CONTROL = 'no-store';

export async function edgeCached(c: Context<AppEnv>, key: string, ttlSeconds: number, produce: () => Promise<Response>): Promise<Response> {
  const cacheKey = new Request(`https://cache.parkeaya.internal/${key}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) {
    const res = new Response(hit.body, hit);
    res.headers.set('cache-control', CLIENT_CACHE_CONTROL);
    res.headers.set('x-cache', 'HIT');
    return res;
  }
  const fresh = await produce();
  if (fresh.status !== 200) return fresh;
  const stored = new Response(fresh.body, fresh);
  stored.headers.set('cache-control', `public, max-age=${ttlSeconds}`);
  const res = stored.clone();
  c.executionCtx.waitUntil(cache.put(cacheKey, stored));
  res.headers.set('cache-control', CLIENT_CACHE_CONTROL);
  res.headers.set('x-cache', 'MISS');
  res.headers.set('x-cache-ttl', String(ttlSeconds));
  return res;
}

/** Construye una clave de caché estable a partir de pares ordenados (sin valores vacíos). */
export function cacheKey(path: string, params: Record<string, string | number | undefined | null>): string {
  const q = Object.keys(params)
    .sort()
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${k}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
  return q ? `${path}?${q}` : path;
}

type SessionCapable = D1Database & { withSession?: (constraint?: string) => D1DatabaseSession };

/**
 * Réplicas de lectura de D1 (API de sesiones). Solo para rutas que no escriben.
 * La primera consulta puede ir a cualquier réplica ("first-unconstrained"); si la app envía el
 * marcador `x-d1-bookmark` de una respuesta anterior, D1 garantiza datos al menos tan recientes.
 * Si la réplica no está activada en la base, todas las consultas van a la primaria sin cambios.
 */
export const readReplica = createMiddleware<AppEnv>(async (c, next) => {
  const db = c.env.DB as SessionCapable;
  if (typeof db.withSession !== 'function') return next();
  const session = db.withSession(c.req.header('x-d1-bookmark') || 'first-unconstrained');
  c.env = { ...c.env, DB: session as unknown as D1Database };
  await next();
  const bookmark = session.getBookmark();
  if (bookmark) {
    try {
      c.res.headers.set('x-d1-bookmark', bookmark);
    } catch {
      // Respuestas con cabeceras inmutables (WebSocket): se omite el marcador
    }
  }
});
