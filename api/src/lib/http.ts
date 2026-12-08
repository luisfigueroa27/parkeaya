import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export class HttpError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = 'solicitud_invalida', details?: unknown) =>
  new HttpError(400, code, message, details);
export const unauthorized = (message = 'Inicia sesión para continuar.') => new HttpError(401, 'no_autenticado', message);
export const forbidden = (message = 'No tienes permiso para realizar esta acción.') => new HttpError(403, 'sin_permiso', message);
export const notFound = (message = 'No encontrado.') => new HttpError(404, 'no_encontrado', message);
export const conflict = (message: string, code = 'conflicto') => new HttpError(409, code, message);
export const tooMany = (message = 'Demasiadas solicitudes. Intenta en un minuto.') =>
  new HttpError(429, 'demasiadas_solicitudes', message);

export function clientIp(c: Context): string {
  return c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
}

/** Resultado de operaciones que cruzan el límite RPC del Durable Object. */
export type Result<T> = { ok: true; value: T } | { ok: false; status: ContentfulStatusCode; code: string; message: string };

export function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new HttpError(r.status, r.code, r.message);
  return r.value;
}

export function fail(status: ContentfulStatusCode, code: string, message: string): { ok: false; status: ContentfulStatusCode; code: string; message: string } {
  return { ok: false, status, code, message };
}
