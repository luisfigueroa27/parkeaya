import { createMiddleware } from 'hono/factory';
import { sign, verify } from 'hono/jwt';
import type { AppEnv, AuthUser, Env, Role } from '../env';
import { forbidden, unauthorized } from './http';
import { first } from './db';

export const ACCESS_TTL_S = 60 * 60; // 1 h
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

type TokenType = 'access' | 'dni' | 'pay' | 'reset';

export async function signToken(env: Env, typ: TokenType, payload: Record<string, unknown>, ttlSeconds: number) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return sign({ ...payload, typ, exp }, env.JWT_SECRET, 'HS256');
}

export async function verifyToken<T extends Record<string, unknown>>(env: Env, token: string, typ: TokenType): Promise<T | null> {
  try {
    const p = (await verify(token, env.JWT_SECRET, 'HS256')) as Record<string, unknown>;
    if (p.typ !== typ) return null;
    return p as T;
  } catch {
    return null;
  }
}

export async function signAccess(env: Env, u: AuthUser) {
  return signToken(env, 'access', { sub: u.id, role: u.role, sedeId: u.sedeId, hostId: u.hostId }, ACCESS_TTL_S);
}

async function readUser(c: { env: Env; req: { header(n: string): string | undefined } }): Promise<AuthUser | null> {
  const h = c.req.header('authorization');
  if (!h?.startsWith('Bearer ')) return null;
  const p = await verifyToken<{ sub: string; role: Role; sedeId: string | null; hostId: string | null }>(c.env, h.slice(7), 'access');
  if (!p) return null;
  return { id: p.sub, role: p.role, sedeId: p.sedeId ?? null, hostId: p.hostId ?? null };
}

/** Exige sesión. Si se indican roles, el usuario debe tener uno de ellos. */
export const requireAuth = (...roles: Role[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = await readUser(c);
    if (!user) throw unauthorized();
    // Comprobación en BD: cuentas desactivadas o eliminadas pierden acceso de inmediato
    const row = await first<{ active: number; deleted_at: number | null; sede_id: string | null }>(
      c.env.DB,
      'SELECT active, deleted_at, sede_id FROM users WHERE id = ?',
      user.id,
    );
    if (!row || !row.active || row.deleted_at) throw unauthorized('Tu cuenta no está activa.');
    if (roles.length && !roles.includes(user.role)) throw forbidden();
    // La sede del operador se toma de la BD y no del token (que dura hasta 1 h): si el anfitrión
    // lo cambia de cochera, deja de operar la anterior en la siguiente solicitud.
    c.set('user', user.role === 'operador' ? { ...user, sedeId: row.sede_id } : user);
    await next();
  });

/** Sesión opcional: rellena c.var.user si hay token válido. */
export const optionalAuth = createMiddleware<AppEnv>(async (c, next) => {
  const user = await readUser(c);
  if (user) c.set('user', user);
  await next();
});

/** El anfitrión dueño de la sede o un operador asignado a ella. */
export async function assertSedeOperator(env: Env, user: AuthUser, sedeId: string) {
  if (user.role === 'admin') return;
  if (user.role === 'operador') {
    // user.sedeId viene de la BD (requireAuth), no del token
    if (user.sedeId !== sedeId) throw forbidden('No estás asignado a esta sede.');
    return;
  }
  if (user.role === 'anfitrion') {
    const s = await first<{ host_id: string }>(env.DB, 'SELECT host_id FROM sedes WHERE id = ?', sedeId);
    if (!s || s.host_id !== user.id) throw forbidden('Esta sede no te pertenece.');
    return;
  }
  throw forbidden();
}

/** Id del anfitrión a quien pertenecen los recursos del usuario (anfitrión u operador). */
export function hostIdOf(user: AuthUser): string {
  if (user.role === 'anfitrion') return user.id;
  if (user.role === 'operador' && user.hostId) return user.hostId;
  throw forbidden();
}
