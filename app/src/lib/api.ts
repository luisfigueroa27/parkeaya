import { useAuth } from './auth';
import { releasePushToken } from './pushToken';
import type { Session } from './types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  /** Devuelve el texto en vez de JSON (CSV) */
  text?: boolean;
}

let refreshing: Promise<boolean> | null = null;

/** Renueva el token de acceso una sola vez aunque varias pantallas lo pidan a la vez. */
async function refreshSession(): Promise<boolean> {
  const s = useAuth.getState().session;
  if (!s) return false;
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const r = await fetch(`${API_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken: s.refreshToken }),
        });
        if (!r.ok) {
          // La sesión venció: este celular deja de recibir los avisos de la cuenta
          await releasePushToken(API_URL, s.refreshToken);
          await useAuth.getState().setSession(null);
          return false;
        }
        await useAuth.getState().setSession((await r.json()) as Session);
        return true;
      } catch {
        return false;
      } finally {
        setTimeout(() => (refreshing = null), 0);
      }
    })();
  }
  return refreshing;
}

export async function api<T = unknown>(path: string, opts: Options = {}, retried = false): Promise<T> {
  const session = useAuth.getState().session;
  const headers: Record<string, string> = {};
  if (session) headers.authorization = `Bearer ${session.accessToken}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let r: Response;
  try {
    r = await fetch(`${API_URL}${path}`, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body });
  } catch {
    throw new ApiError(0, 'sin_conexion', 'No hay conexión con ParkeaYa. Revisa tu internet.');
  }
  if (r.status === 401 && session && !retried && !path.startsWith('/auth/')) {
    if (await refreshSession()) return api<T>(path, opts, true);
  }
  if (opts.text && r.ok) return (await r.text()) as T;
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(r.status, err?.code ?? 'error', err?.message ?? `Error ${r.status}`);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
