import type { SedeCoordinator } from './durable/SedeCoordinator';

export type Role = 'conductor' | 'anfitrion' | 'operador' | 'admin';

export interface EmailJob {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Binding del Email Service de Cloudflare (beta, plan Workers Paid). */
export interface EmailSender {
  send(msg: { to: string; from: string; subject: string; html?: string; text?: string }): Promise<unknown>;
}

export interface Env {
  // Bindings de Cloudflare
  DB: D1Database;
  FILES: R2Bucket;
  CACHE: KVNamespace;
  SEDE_COORDINATOR: DurableObjectNamespace<SedeCoordinator>;
  EMAIL_QUEUE: Queue<EmailJob>;
  AI: Ai;
  VECTORIZE?: VectorizeIndex;
  RL_AUTH?: RateLimit;
  RL_DNI?: RateLimit;
  RL_CHAT?: RateLimit;
  METRICS?: AnalyticsEngineDataset;
  EMAIL?: EmailSender;

  // Variables
  ENVIRONMENT: string;
  APP_NAME: string;
  PUBLIC_API_URL: string;
  APP_WEB_URL: string;
  TURNSTILE_SITE_KEY: string;
  CULQI_PUBLIC_KEY: string;
  PAYMENTS_MODE: 'culqi' | 'demo';
  DNI_PROVIDER: 'apisperu' | 'decolecta' | 'demo';
  AI_MODEL: string;
  AI_FALLBACK_MODEL: string;
  AI_EMBEDDING_MODEL: string;
  AI_GATEWAY_ID: string;
  EMAIL_FROM: string;
  SUPPORT_WHATSAPP: string;
  TURNSTILE_BYPASS: string;
  /** Plantilla del proveedor de teselas: {z} {x} {y} {r} (@2x) y {key}. Opcional. */
  TILE_UPSTREAM?: string;

  // Secretos (wrangler secret put / .dev.vars)
  JWT_SECRET: string;
  TURNSTILE_SECRET_KEY?: string;
  CULQI_SECRET_KEY?: string;
  CULQI_WEBHOOK_USER?: string;
  CULQI_WEBHOOK_PASSWORD?: string;
  DNI_API_TOKEN?: string;
  /** Llave gratuita de CARTO Basemaps (carto.com/basemaps/apikey) para las teselas del mapa. */
  CARTO_API_KEY?: string;
}

export interface AuthUser {
  id: string;
  role: Role;
  sedeId: string | null;
  hostId: string | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { user: AuthUser; requestStart: number };
};
