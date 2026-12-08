import type { Env } from '../env';
import { HttpError } from '../lib/http';

export interface DniData {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  source: 'apisperu' | 'decolecta' | 'demo';
}

const CACHE_TTL = 60 * 60 * 24 * 30; // 30 días: evita gastar consultas del plan

/**
 * Consulta el DNI en RENIEC a través de APIs Perú (apisperu.com) o Decolecta (ex apis.net.pe).
 * El resultado se guarda en KV para no repetir la consulta.
 */
export async function lookupDni(env: Env, dni: string): Promise<DniData> {
  if (!/^\d{8}$/.test(dni)) throw new HttpError(400, 'dni_invalido', 'El DNI debe tener 8 dígitos.');
  const cacheKey = `dni:${dni}`;
  const cached = await env.CACHE.get<DniData>(cacheKey, 'json');
  if (cached) return cached;

  let data: DniData;
  if (env.DNI_PROVIDER === 'demo') {
    data = demoDni(dni);
  } else {
    if (!env.DNI_API_TOKEN) throw new HttpError(500, 'dni_no_configurado', 'Falta configurar DNI_API_TOKEN en el servidor.');
    data = env.DNI_PROVIDER === 'decolecta' ? await decolecta(env, dni) : await apisPeru(env, dni);
  }
  await env.CACHE.put(cacheKey, JSON.stringify(data), { expirationTtl: CACHE_TTL });
  return data;
}

async function apisPeru(env: Env, dni: string): Promise<DniData> {
  const url = `https://dniruc.apisperu.com/api/v1/dni/${dni}?token=${encodeURIComponent(env.DNI_API_TOKEN!)}`;
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (r.status === 401 || r.status === 403) throw new HttpError(502, 'dni_token', 'El token de APIs Perú no es válido o se agotó.');
  const j = (await r.json().catch(() => null)) as {
    success?: boolean;
    dni?: string;
    nombres?: string;
    apellidoPaterno?: string;
    apellidoMaterno?: string;
    message?: string;
  } | null;
  if (!r.ok || !j || j.success === false || !j.nombres) {
    throw new HttpError(404, 'dni_no_encontrado', 'No encontramos ese DNI en RENIEC. Revisa el número.');
  }
  return {
    dni,
    nombres: j.nombres.trim(),
    apellidoPaterno: (j.apellidoPaterno ?? '').trim(),
    apellidoMaterno: (j.apellidoMaterno ?? '').trim(),
    source: 'apisperu',
  };
}

async function decolecta(env: Env, dni: string): Promise<DniData> {
  const r = await fetch(`https://api.decolecta.com/v1/reniec/dni?numero=${dni}`, {
    headers: { accept: 'application/json', authorization: `Bearer ${env.DNI_API_TOKEN}` },
  });
  if (r.status === 401) throw new HttpError(502, 'dni_token', 'El token de Decolecta no es válido o se agotó.');
  const j = (await r.json().catch(() => null)) as {
    first_name?: string;
    first_last_name?: string;
    second_last_name?: string;
  } | null;
  if (!r.ok || !j?.first_name) throw new HttpError(404, 'dni_no_encontrado', 'No encontramos ese DNI en RENIEC. Revisa el número.');
  return {
    dni,
    nombres: j.first_name.trim(),
    apellidoPaterno: (j.first_last_name ?? '').trim(),
    apellidoMaterno: (j.second_last_name ?? '').trim(),
    source: 'decolecta',
  };
}

/** Datos ficticios para desarrollo sin token (DNI_PROVIDER = "demo"). Nunca usar en producción. */
function demoDni(dni: string): DniData {
  const nombres = ['ANA LUCÍA', 'JOSÉ MANUEL', 'ROSA ELENA', 'CARLOS ALBERTO', 'MARÍA FERNANDA', 'LUIS MIGUEL'];
  const apellidos = ['QUISPE', 'HUAMÁN', 'MENDOZA', 'GARCÍA', 'ROJAS', 'PALOMINO', 'CÁRDENAS', 'VARGAS'];
  const n = Number(dni);
  return {
    dni,
    nombres: nombres[n % nombres.length]!,
    apellidoPaterno: apellidos[n % apellidos.length]!,
    apellidoMaterno: apellidos[Math.floor(n / 7) % apellidos.length]!,
    source: 'demo',
  };
}
