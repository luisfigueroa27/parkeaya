import { expect, test } from '@playwright/test';

// La página consulta el API de producción para el contador; en las pruebas se responde con datos fijos
test.beforeEach(async ({ context }) => {
  await context.route('https://api.parkeaya.online/sedes**', (route) =>
    route.fulfill({ json: { sedes: [{ availableNow: 3 }, { availableNow: 2 }] } }),
  );
  await context.route('https://api.parkeaya.online/files/**', (route) => route.fulfill({ status: 200, contentType: 'application/vnd.android.package-archive', body: 'apk' }));
});

test('la portada presenta la app e invita a descargarla', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/ParkeaYa/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu cochera en Huamanga, reservada antes de llegar.');
  await expect(page.getByRole('link', { name: 'Descargar para Android' }).first()).toHaveAttribute('href', '/descargar/');
  await expect(page.getByAltText('Código QR para descargar ParkeaYa')).toBeVisible();
  await expect(page.locator('#live')).toHaveText('2 cocheras en Huamanga, 5 espacios libres ahora.');
});

test('las preguntas frecuentes se abren y cierran', async ({ page }) => {
  await page.goto('/#preguntas');
  const item = page.locator('details', { hasText: '¿Puedo cancelar?' });
  const answer = item.locator('p');
  await expect(answer).toBeHidden();
  await item.locator('summary').click();
  await expect(answer).toBeVisible();
  await expect(answer).toContainText('80 %');
  await item.locator('summary').click();
  await expect(answer).toBeHidden();
});

test('la página de descarga ofrece el APK', async ({ page }) => {
  await page.goto('/descargar/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Descarga ParkeaYa para Android');
  await expect(page.locator('#apk')).toHaveAttribute('href', 'https://api.parkeaya.online/files/public/app/parkeaya.apk');
});

test('una ruta inexistente muestra la página 404', async ({ page }) => {
  const res = await page.goto('/no-existe');
  expect(res?.status()).toBe(404);
  await expect(page.getByText('Esta calle no tiene salida')).toBeVisible();
});

test('cabeceras de seguridad y caché', async ({ request }) => {
  const res = await request.get('/');
  expect(res.headers()['content-security-policy']).toContain("default-src 'self'");
  const font = await request.get('/fonts/figtree-400.woff2');
  expect(font.headers()['cache-control']).toContain('immutable');
});
