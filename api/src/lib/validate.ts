import type { Context } from 'hono';
import { z } from 'zod';
import { badRequest } from './http';

/** Lee y valida el cuerpo JSON. Devuelve mensajes en español para la app. */
export async function body<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest('El cuerpo de la solicitud debe ser JSON.');
  }
  return check(schema, raw);
}

export function query<T extends z.ZodType>(c: Context, schema: T): z.infer<T> {
  return check(schema, c.req.query());
}

export function check<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    const field = issue?.path.join('.') || 'dato';
    throw badRequest(issue?.message ? `${field}: ${issue.message}` : 'Datos inválidos.', 'validacion', r.error.issues);
  }
  return r.data;
}

export const zDni = z.string().regex(/^\d{8}$/, 'debe tener 8 dígitos');
export const zPhone = z.string().regex(/^9\d{8}$/, 'celular peruano de 9 dígitos que empiece con 9');
export const zEmail = z.string().trim().toLowerCase().email('correo inválido');
export const zPassword = z
  .string()
  .min(8, 'mínimo 8 caracteres')
  .max(72)
  .regex(/[A-Za-z]/, 'debe incluir letras')
  .regex(/\d/, 'debe incluir números');
export const zPlate = z
  .string()
  .trim()
  .toUpperCase()
  .transform((s) => s.replace(/\s+/g, ''))
  .pipe(z.string().regex(/^[A-Z0-9-]{5,8}$/, 'placa inválida (ej. ABC-123)'));
export const zHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, 'formato HH:MM');
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'formato AAAA-MM-DD');
export const zCents = z.number().int().min(0).max(10_000_000);
