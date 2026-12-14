import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv, EmailJob, Env } from './env';
import { HttpError } from './lib/http';
import { auth } from './routes/auth';
import { me } from './routes/me';
import { pub } from './routes/public';
import { reservations } from './routes/reservations';
import { payments } from './routes/payments';
import { host } from './routes/host';
import { ops } from './routes/ops';
import { admin } from './routes/admin';
import { chat } from './routes/chat';
import { tiles } from './routes/tiles';
import { runScheduled } from './jobs/cron';
import { consumeEmails } from './jobs/queue';

export { SedeCoordinator } from './durable/SedeCoordinator';

const app = new Hono<AppEnv>();

// CORS solo para la web (parkeaya.online, Pages) y desarrollo local; la app nativa no lo necesita
app.use('*', async (c, next) => {
  const allowed = (origin: string) =>
    origin === c.env.APP_WEB_URL || origin.endsWith('.parkeaya.pages.dev') || /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$/.test(origin);
  return cors({ origin: (o) => (o && allowed(o) ? o : null), allowHeaders: ['authorization', 'content-type'], maxAge: 600 })(c, next);
});

// Cabeceras de seguridad y métricas por ruta (Workers Analytics Engine)
app.use('*', async (c, next) => {
  const started = Date.now();
  await next();
  if (c.res.status !== 101) {
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'strict-origin-when-cross-origin');
    // Sin cabecera propia, la respuesta es dinámica o personal (perfil, reservas, pagos): nadie la guarda.
    // Sin esto, el ajuste "Browser Cache TTL" de Cloudflare podría añadir max-age=14400.
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'private, no-store');
  }
  const route = c.req.routePath || c.req.path;
  // Las teselas servidas desde la caché no se registran: son muchas y no aportan a las métricas
  if (c.res.headers.get('x-tile-cache') === 'HIT') return;
  c.env.METRICS?.writeDataPoint({ blobs: [c.req.method, route, String(c.res.status)], doubles: [Date.now() - started], indexes: [route.slice(0, 90)] });
});

app.get('/', (c) => c.json({ name: 'ParkeaYa API', status: 'ok', docs: '/config' }));
app.get('/health', async (c) => {
  const db = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  return c.json({ ok: db?.ok === 1, time: Date.now() });
});

app.route('/', tiles);
app.route('/', pub);
app.route('/', payments);
app.route('/auth', auth);
app.route('/me', me);
app.route('/reservations', reservations);
app.route('/host', host);
app.route('/ops', ops);
app.route('/admin', admin);
app.route('/chat', chat);

app.notFound((c) => c.json({ error: { code: 'no_encontrado', message: 'Ruta no encontrada.' } }, 404));

app.onError((err, c) => {
  if (err instanceof HttpError) {
    return c.json({ error: { code: err.code, message: err.message, details: err.details } }, err.status);
  }
  // Los errores lanzados dentro del Durable Object llegan como Error genérico
  console.error('Error no controlado', err);
  return c.json({ error: { code: 'error_interno', message: 'Ocurrió un error inesperado. Inténtalo de nuevo.' } }, 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_ctrl: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(env));
  },
  async queue(batch: MessageBatch<EmailJob>, env: Env) {
    await consumeEmails(batch, env);
  },
} satisfies ExportedHandler<Env, EmailJob>;
