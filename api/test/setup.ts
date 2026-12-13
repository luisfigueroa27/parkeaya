import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// Se ejecuta antes de cada archivo de prueba: esquema + datos de demostración en una D1 aislada
const e = env as unknown as { DB: D1Database; TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1]; TEST_SEED: string };
await applyD1Migrations(e.DB, e.TEST_MIGRATIONS);
const inserts = e.TEST_SEED.split('\n').filter((line) => line.startsWith('INSERT'));
await e.DB.batch(inserts.map((sql) => e.DB.prepare(sql)));
