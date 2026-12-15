import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Env, Role } from '../env';
import { REFRESH_TTL_MS, signAccess, signToken, verifyToken } from '../lib/auth';
import { hashPassword, randomDigits, randomToken, sha256, verifyPassword } from '../lib/crypto';
import { audit, first, now, run, uid } from '../lib/db';
import { HttpError, badRequest, clientIp, conflict, tooMany, unauthorized } from '../lib/http';
import { body, zDate, zDni, zEmail, zPassword, zPhone } from '../lib/validate';
import { lookupDni } from '../integrations/dni';
import { verifyTurnstile } from '../integrations/turnstile';
import { emailUser } from '../domain/notify';
import { disablePushToken } from '../domain/push';

export const auth = new Hono<AppEnv>();

export interface UserRow {
  id: string;
  role: Role;
  dni: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  birthdate: string | null;
  email: string;
  phone: string | null;
  password_hash: string;
  host_id: string | null;
  sede_id: string | null;
  active: number;
  deleted_at: number | null;
  created_at: number;
}

export function userDto(u: UserRow) {
  return {
    id: u.id,
    role: u.role,
    dni: u.dni,
    nombres: u.nombres,
    apellidoPaterno: u.apellido_paterno,
    apellidoMaterno: u.apellido_materno,
    nombreCompleto: `${u.nombres} ${u.apellido_paterno} ${u.apellido_materno}`.trim(),
    birthdate: u.birthdate,
    email: u.email,
    phone: u.phone,
    hostId: u.host_id,
    sedeId: u.sede_id,
    createdAt: u.created_at,
  };
}

async function limit(rl: RateLimit | undefined, key: string) {
  if (!rl) return;
  const { success } = await rl.limit({ key });
  if (!success) throw tooMany();
}

export async function issueSession(env: Env, u: UserRow, userAgent?: string) {
  const refreshToken = randomToken(32);
  const t = now();
  await run(
    env.DB,
    'INSERT INTO sessions (id, user_id, refresh_hash, expires_at, created_at, user_agent) VALUES (?,?,?,?,?,?)',
    uid('ses'),
    u.id,
    await sha256(refreshToken),
    t + REFRESH_TTL_MS,
    t,
    userAgent?.slice(0, 200) ?? null,
  );
  const accessToken = await signAccess(env, { id: u.id, role: u.role, sedeId: u.sede_id, hostId: u.host_id });
  return { accessToken, refreshToken, user: userDto(u) };
}

function ageFrom(birthdate: string): number {
  const [y, m, d] = birthdate.split('-').map(Number);
  const today = new Date();
  let age = today.getUTCFullYear() - y!;
  if (today.getUTCMonth() + 1 < m! || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d!)) age--;
  return age;
}

// Paso 1 del registro: valida el DNI con RENIEC (APIs Perú) protegido por Turnstile.
auth.post('/dni', async (c) => {
  const b = await body(c, z.object({ dni: zDni, turnstileToken: z.string().optional() }));
  const ip = clientIp(c);
  await limit(c.env.RL_DNI, `dni:${ip}`);
  await verifyTurnstile(c.env, b.turnstileToken, ip);
  const exists = await first(c.env.DB, 'SELECT id FROM users WHERE dni = ? AND deleted_at IS NULL', b.dni);
  if (exists) throw conflict('Este DNI ya tiene una cuenta. Inicia sesión.', 'dni_registrado');
  const data = await lookupDni(c.env, b.dni);
  // Ticket firmado: el registro confía en estos nombres y el cliente no puede alterarlos
  const ticket = await signToken(c.env, 'dni', { dni: data.dni, n: data.nombres, ap: data.apellidoPaterno, am: data.apellidoMaterno, src: data.source }, 15 * 60);
  return c.json({ ...data, demo: data.source === 'demo', ticket });
});

const registerSchema = z.object({
  ticket: z.string().min(10),
  email: zEmail,
  phone: zPhone,
  password: zPassword,
  birthdate: zDate.optional(),
  role: z.enum(['conductor', 'anfitrion']),
  acceptTerms: z.literal(true, { message: 'debes aceptar los términos y la política de privacidad' }),
});

auth.post('/register', async (c) => {
  const b = await body(c, registerSchema);
  await limit(c.env.RL_AUTH, `reg:${clientIp(c)}`);
  const t = await verifyToken<{ dni: string; n: string; ap: string; am: string; src: string }>(c.env, b.ticket, 'dni');
  if (!t) throw badRequest('La validación del DNI expiró. Vuelve a ingresarlo.', 'ticket_dni');
  if (b.role === 'anfitrion' && !b.birthdate) throw badRequest('birthdate: requerido para anfitriones');
  if (b.birthdate && ageFrom(b.birthdate) < 18) throw badRequest('Debes ser mayor de edad para registrarte.', 'menor_edad');
  if (await first(c.env.DB, 'SELECT id FROM users WHERE dni = ? AND deleted_at IS NULL', t.dni)) {
    throw conflict('Este DNI ya tiene una cuenta.', 'dni_registrado');
  }
  if (await first(c.env.DB, 'SELECT id FROM users WHERE email = ?', b.email)) {
    throw conflict('Este correo ya está registrado.', 'email_registrado');
  }
  const id = uid('usr');
  await run(
    c.env.DB,
    `INSERT INTO users (id, role, dni, nombres, apellido_paterno, apellido_materno, birthdate, email, phone, password_hash, dni_verified, active, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?)`,
    id,
    b.role,
    t.dni,
    t.n,
    t.ap,
    t.am,
    b.birthdate ?? null,
    b.email,
    b.phone,
    await hashPassword(b.password),
    t.src === 'demo' ? 0 : 1,
    now(),
  );
  const u = (await first<UserRow>(c.env.DB, 'SELECT * FROM users WHERE id = ?', id))!;
  await audit(c.env, id, 'registro', 'user', id, { role: b.role });
  return c.json(await issueSession(c.env, u, c.req.header('user-agent')), 201);
});

auth.post('/login', async (c) => {
  const b = await body(c, z.object({ identifier: z.string().trim().min(3), password: z.string().min(1), turnstileToken: z.string().optional() }));
  const ip = clientIp(c);
  await limit(c.env.RL_AUTH, `login:${ip}`);
  await verifyTurnstile(c.env, b.turnstileToken, ip);
  const ident = b.identifier.toLowerCase();
  const u = await first<UserRow>(
    c.env.DB,
    'SELECT * FROM users WHERE (email = ? OR dni = ?) AND deleted_at IS NULL',
    ident,
    ident,
  );
  // Mismo mensaje para usuario inexistente o contraseña incorrecta
  if (!u || !(await verifyPassword(b.password, u.password_hash))) throw unauthorized('DNI/correo o contraseña incorrectos.');
  if (!u.active) throw unauthorized('Tu cuenta está desactivada. Escríbenos por WhatsApp.');
  return c.json(await issueSession(c.env, u, c.req.header('user-agent')));
});

auth.post('/refresh', async (c) => {
  const b = await body(c, z.object({ refreshToken: z.string().min(10) }));
  const hash = await sha256(b.refreshToken);
  const s = await first<{ id: string; user_id: string; expires_at: number; revoked_at: number | null }>(
    c.env.DB,
    'SELECT id, user_id, expires_at, revoked_at FROM sessions WHERE refresh_hash = ?',
    hash,
  );
  if (!s || s.revoked_at || s.expires_at < now()) throw unauthorized('Tu sesión expiró. Vuelve a iniciar sesión.');
  // Rotación: el refresh token usado queda revocado
  const changed = await run(c.env.DB, 'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now(), s.id);
  if (!changed) throw unauthorized('Tu sesión expiró. Vuelve a iniciar sesión.');
  const u = await first<UserRow>(c.env.DB, 'SELECT * FROM users WHERE id = ? AND active = 1 AND deleted_at IS NULL', s.user_id);
  if (!u) throw unauthorized();
  return c.json(await issueSession(c.env, u, c.req.header('user-agent')));
});

auth.post('/logout', async (c) => {
  const b = await body(c, z.object({ refreshToken: z.string().min(10), pushToken: z.string().max(200).optional() }));
  await run(c.env.DB, 'UPDATE sessions SET revoked_at = ? WHERE refresh_hash = ? AND revoked_at IS NULL', now(), await sha256(b.refreshToken));
  // El celular deja de recibir los avisos de esta cuenta. Funciona aunque la sesión ya haya vencido:
  // conocer el token solo permite apagar los avisos de ese celular.
  if (b.pushToken) await disablePushToken(c.env, b.pushToken);
  return c.json({ ok: true });
});

// Recuperación de contraseña con código de 6 dígitos por correo (RF-004)
auth.post('/password/forgot', async (c) => {
  const b = await body(c, z.object({ email: zEmail, turnstileToken: z.string().optional() }));
  const ip = clientIp(c);
  await limit(c.env.RL_AUTH, `forgot:${ip}`);
  await verifyTurnstile(c.env, b.turnstileToken, ip);
  const u = await first<{ id: string }>(c.env.DB, 'SELECT id FROM users WHERE email = ? AND active = 1 AND deleted_at IS NULL', b.email);
  if (u) {
    const code = randomDigits(6);
    await c.env.CACHE.put(`reset:${b.email}`, JSON.stringify({ h: await sha256(code), tries: 0 }), { expirationTtl: 15 * 60 });
    await emailUser(c.env, u.id, 'Código para recuperar tu contraseña', 'Usa este código en la app. Vence en 15 minutos.', [['Código', code]], 'Si no lo pediste, ignora este correo.');
    if (c.env.ENVIRONMENT !== 'production') console.log(`[dev] código de recuperación para ${b.email}: ${code}`);
  }
  return c.json({ ok: true, message: 'Si el correo está registrado, te enviamos un código.' });
});

auth.post('/password/reset', async (c) => {
  const b = await body(c, z.object({ email: zEmail, code: z.string().regex(/^\d{6}$/), password: zPassword }));
  await limit(c.env.RL_AUTH, `reset:${clientIp(c)}`);
  const key = `reset:${b.email}`;
  const st = await c.env.CACHE.get<{ h: string; tries: number }>(key, 'json');
  if (!st) throw badRequest('El código expiró. Solicita uno nuevo.', 'codigo_expirado');
  if (st.tries >= 5) {
    await c.env.CACHE.delete(key);
    throw badRequest('Demasiados intentos. Solicita un código nuevo.', 'codigo_bloqueado');
  }
  if (st.h !== (await sha256(b.code))) {
    await c.env.CACHE.put(key, JSON.stringify({ ...st, tries: st.tries + 1 }), { expirationTtl: 15 * 60 });
    throw badRequest('Código incorrecto.', 'codigo_incorrecto');
  }
  await c.env.CACHE.delete(key);
  const u = await first<{ id: string }>(c.env.DB, 'SELECT id FROM users WHERE email = ?', b.email);
  if (!u) throw new HttpError(404, 'no_encontrado', 'Usuario no encontrado.');
  await run(c.env.DB, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(b.password), u.id);
  await run(c.env.DB, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', now(), u.id);
  await audit(c.env, u.id, 'restablecer_password', 'user', u.id);
  return c.json({ ok: true });
});
