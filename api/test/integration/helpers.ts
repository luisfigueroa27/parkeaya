import { exports } from 'cloudflare:workers';

export const BASE = 'http://api.test';
export const HOUR = 3_600_000;
export const nextHour = (h: number) => Math.ceil(Date.now() / HOUR) * HOUR + h * HOUR;
export const TS = 'XXXX.DUMMY.TOKEN.XXXX';
export const PNG = Uint8Array.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201e5270ade0000000049454e44ae426082'
    .match(/../g)!
    .map((h) => parseInt(h, 16)),
);

let ipSeq = 1;
type Opts = { token?: string; json?: unknown; form?: FormData; headers?: Record<string, string> };

/** Llama al Worker dentro del mismo runtime (sin red). Cada llamada usa una IP distinta para no chocar con el Rate Limiting. */
export async function call(method: string, path: string, { token, json, form, headers = {} }: Opts = {}) {
  const h: Record<string, string> = { 'cf-connecting-ip': `10.0.0.${ipSeq++ % 250}`, ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (json !== undefined) {
    h['content-type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) body = form;
  const url = path.startsWith('http') ? path : BASE + path;
  const res = await (exports as unknown as { default: Fetcher }).default.fetch(new Request(url, { method, headers: h, body }));
  const type = res.headers.get('content-type') ?? '';
  let data: any;
  if (type.startsWith('image/')) data = new Uint8Array(await res.arrayBuffer());
  else {
    const text = await res.text();
    try {
      data = JSON.parse(text);
    } catch {
      data = text; // HTML o CSV
    }
  }
  return { status: res.status, data, headers: res.headers };
}

export async function login(identifier: string, password: string) {
  const r = await call('POST', '/auth/login', { json: { identifier, password, turnstileToken: TS } });
  if (r.status !== 200) throw new Error(`login ${identifier}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data as { accessToken: string; refreshToken: string; user: { id: string; role: string } };
}

export const DEMO = {
  conductor: ['conductor@demo.parkeaya.pe', 'Conductor2026'],
  anfitrion: ['anfitrion@demo.parkeaya.pe', 'Anfitrion2026'],
  operador: ['10000003', 'Operador2026'],
  admin: ['admin@demo.parkeaya.pe', 'Admin2026'],
} as const;
