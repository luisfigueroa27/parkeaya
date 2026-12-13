import { defineConfig, devices } from '@playwright/test';

// Por defecto levanta todo en local: API (Worker con D1 de prueba y pagos simulados), la app
// exportada para web y la página parkeaya.online. Con APP_URL/WEB_URL se prueba otro entorno.
const local = !process.env.APP_URL && !process.env.WEB_URL;
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'es-PE', timezoneId: 'America/Lima' },
  projects: [
    { name: 'app', testMatch: /app\.spec\.ts/, use: { ...devices['Pixel 7'], baseURL: process.env.APP_URL ?? 'http://localhost:8081' } },
    { name: 'web', testMatch: /web\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: process.env.WEB_URL ?? 'http://localhost:8788' } },
  ],
  webServer: local
    ? [
        {
          // Base D1 nueva con migraciones y datos de demostración en cada corrida
          command: 'npm run e2e:reset && npm run e2e:api',
          cwd: '../api',
          url: 'http://localhost:8787/health',
          timeout: 240_000,
          reuseExistingServer: !CI,
        },
        {
          command: 'npx expo export -p web --output-dir dist-e2e && node ../e2e/serve-spa.mjs dist-e2e 8081',
          cwd: '../app',
          env: { EXPO_PUBLIC_API_URL: 'http://localhost:8787', EXPO_NO_TELEMETRY: '1' },
          url: 'http://localhost:8081',
          timeout: 300_000,
          reuseExistingServer: !CI,
        },
        {
          command: 'npx wrangler dev --port 8788',
          cwd: '../web',
          url: 'http://localhost:8788',
          timeout: 120_000,
          reuseExistingServer: !CI,
        },
      ]
    : undefined,
});
