import type { Env } from '../env';
import { hmac, safeEqual } from './crypto';
import { badRequest } from './http';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Las fotos de sedes son públicas; recibos y comprobantes son privados (URL firmada). */
export function isPublicKey(key: string) {
  return key.startsWith('public/');
}

export function publicFileUrl(env: Env, key: string | null | undefined): string | null {
  if (!key) return null;
  return `${env.PUBLIC_API_URL}/files/${key}`;
}

/** URL firmada de duración limitada para archivos privados en R2 (capítulo 6.6 del informe). */
export async function signedFileUrl(env: Env, key: string, ttlSeconds = 600): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = await hmac(env.JWT_SECRET, `${key}:${exp}`);
  return `${env.PUBLIC_API_URL}/files/${key}?exp=${exp}&sig=${sig}`;
}

export async function verifyFileSignature(env: Env, key: string, exp: string | undefined, sig: string | undefined) {
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(await hmac(env.JWT_SECRET, `${key}:${exp}`), sig);
}

/** Valida y guarda una imagen subida como multipart/form-data (campo "file"). */
export async function storeImage(env: Env, form: FormData, prefix: string): Promise<{ key: string; size: number; type: string }> {
  const file = form.get('file');
  if (!file || typeof file === 'string') throw badRequest('Adjunta una imagen en el campo "file".');
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw badRequest('Solo se admiten imágenes JPG, PNG o WEBP.', 'tipo_archivo');
  if (file.size > MAX_IMAGE_BYTES) throw badRequest('La imagen supera los 5 MB.', 'archivo_grande');
  const buf = await file.arrayBuffer();
  if (!looksLikeImage(new Uint8Array(buf.slice(0, 12)), ext)) throw badRequest('El archivo no es una imagen válida.', 'tipo_archivo');
  const key = `${prefix}/${crypto.randomUUID()}.${ext}`;
  await env.FILES.put(key, buf, { httpMetadata: { contentType: file.type, cacheControl: isPublicKey(key) ? 'public, max-age=31536000, immutable' : 'private, no-store' } });
  return { key, size: file.size, type: file.type };
}

/** Comprueba la "firma mágica" del archivo para no confiar solo en el Content-Type. */
function looksLikeImage(b: Uint8Array, ext: string): boolean {
  if (ext === 'jpg') return b[0] === 0xff && b[1] === 0xd8;
  if (ext === 'png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (ext === 'webp') return b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45;
  return false;
}
