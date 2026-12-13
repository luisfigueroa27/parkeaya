import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { b64url, fromB64url, hashPassword, hmac, randomCode, safeEqual, verifyPassword } from '../../src/lib/crypto';
import { signToken, verifyToken } from '../../src/lib/auth';
import { isPublicKey, signedFileUrl, verifyFileSignature } from '../../src/lib/files';
import type { Env } from '../../src/env';

const E = env as unknown as Env;

describe('contraseñas con PBKDF2 (RNF-01)', () => {
  it('verifica la contraseña correcta y rechaza otra', async () => {
    const stored = await hashPassword('Clave2026', 1000);
    expect(stored.startsWith('pbkdf2$1000$')).toBe(true);
    expect(await verifyPassword('Clave2026', stored)).toBe(true);
    expect(await verifyPassword('clave2026', stored)).toBe(false);
  });
  it('usa sal aleatoria', async () => {
    expect(await hashPassword('Igual123', 1000)).not.toBe(await hashPassword('Igual123', 1000));
  });
});

describe('utilidades criptográficas', () => {
  it('base64url ida y vuelta', () => {
    const bytes = new Uint8Array([0, 255, 128, 7]);
    expect(Array.from(fromB64url(b64url(bytes)))).toEqual([0, 255, 128, 7]);
  });
  it('HMAC determinista y comparación en tiempo constante', async () => {
    const a = await hmac('secreto', 'dato');
    expect(a).toBe(await hmac('secreto', 'dato'));
    expect(safeEqual(a, a)).toBe(true);
    expect(safeEqual(a, await hmac('otro', 'dato'))).toBe(false);
    expect(randomCode(6)).toHaveLength(6);
  });
});

describe('tokens JWT por tipo', () => {
  it('acepta su tipo y rechaza otro tipo o un token alterado', async () => {
    const t = await signToken(E, 'access', { sub: 'usr_1', role: 'conductor' }, 60);
    expect((await verifyToken<{ sub: string }>(E, t, 'access'))?.sub).toBe('usr_1');
    expect(await verifyToken(E, t, 'pay')).toBeNull();
    expect(await verifyToken(E, t.slice(0, -2) + 'xx', 'access')).toBeNull();
  });
  it('rechaza tokens vencidos', async () => {
    const t = await signToken(E, 'access', { sub: 'usr_1' }, -1);
    expect(await verifyToken(E, t, 'access')).toBeNull();
  });
});

describe('archivos privados con URL firmada (RF-026)', () => {
  it('solo las fotos públicas son públicas', () => {
    expect(isPublicKey('public/sedes/a.jpg')).toBe(true);
    expect(isPublicKey('private/recibos/a.jpg')).toBe(false);
  });
  it('la firma vale para su archivo y vence', async () => {
    const url = new URL(await signedFileUrl(E, 'private/x.png', 600));
    const exp = url.searchParams.get('exp') ?? undefined;
    const sig = url.searchParams.get('sig') ?? undefined;
    expect(await verifyFileSignature(E, 'private/x.png', exp, sig)).toBe(true);
    expect(await verifyFileSignature(E, 'private/otro.png', exp, sig)).toBe(false);
    expect(await verifyFileSignature(E, 'private/x.png', '1', sig)).toBe(false);
  });
});
