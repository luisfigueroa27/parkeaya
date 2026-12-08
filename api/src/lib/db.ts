import type { Env } from '../env';

export const now = () => Date.now();
export const uid = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

export async function first<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T | null> {
  return (await db.prepare(sql).bind(...params).first<T>()) ?? null;
}

export async function all<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T[]> {
  const r = await db.prepare(sql).bind(...params).all<T>();
  return r.results ?? [];
}

export async function run(db: D1Database, sql: string, ...params: unknown[]): Promise<number> {
  const r = await db.prepare(sql).bind(...params).run();
  return r.meta.changes ?? 0;
}

export function stmt(db: D1Database, sql: string, ...params: unknown[]): D1PreparedStatement {
  return db.prepare(sql).bind(...params);
}

export async function audit(env: Env, actorId: string | null, action: string, entity: string, entityId: string | null, data?: unknown) {
  await run(
    env.DB,
    'INSERT INTO audit_log (id, actor_id, action, entity, entity_id, data_json, created_at) VALUES (?,?,?,?,?,?,?)',
    uid('aud'),
    actorId,
    action,
    entity,
    entityId,
    data === undefined ? null : JSON.stringify(data),
    now(),
  );
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(',');
}

export function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}
