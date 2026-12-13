import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Las pruebas corren dentro de workerd (el runtime real de Cloudflare Workers) con D1, KV, R2,
// Durable Objects, Queues y Cache API simulados por Miniflare. Cada archivo de prueba recibe una
// base de datos propia con las migraciones y los datos de demostración.
export default defineConfig(async () => {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const migrations = await readD1Migrations(`${root}migrations`);
  execFileSync(process.execPath, [`${root}scripts/gen-seed.mjs`], { stdio: 'ignore' });
  const seed = readFileSync(`${root}seed/demo.sql`, 'utf8');

  return {
    plugins: [
      cloudflareTest({
        // Configuración sin bindings remotos (sin Workers AI ni Vectorize): corre sin internet y en CI
        wrangler: { configPath: './wrangler.offline.jsonc' },
        remoteBindings: false,
        miniflare: {
          bindings: {
            ENVIRONMENT: 'test',
            PUBLIC_API_URL: 'http://api.test',
            APP_WEB_URL: 'http://web.test',
            JWT_SECRET: 'clave-de-pruebas-con-mas-de-32-caracteres-123456',
            PAYMENTS_MODE: 'demo',
            DNI_PROVIDER: 'demo',
            TURNSTILE_BYPASS: 'true',
            TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
            CULQI_SECRET_KEY: 'sk_test_pruebas',
            CARTO_API_KEY: 'llave-de-pruebas',
            TEST_MIGRATIONS: migrations,
            TEST_SEED: seed,
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/setup.ts'],
      include: ['test/unit/**/*.test.ts', 'test/integration/**/*.test.ts'],
      testTimeout: 30_000,
      coverage: {
        provider: 'istanbul',
        include: ['src/**/*.ts'],
        exclude: ['src/env.ts'],
        reporter: ['text-summary', 'html', 'json-summary'],
        reportsDirectory: './coverage',
      },
    },
  };
});
