import { expect, test } from '@playwright/test';
import { fakeTurnstile } from './turnstile';

test.beforeEach(async ({ context }) => {
  await fakeTurnstile(context);
});

test('el inicio muestra las cocheras en lista y en mapa (HU-1)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('¿Dónde parqueas hoy?')).toBeVisible();
  const card = page.getByRole('button', { name: /Cochera Plaza Mayor, desde 2.5 soles la hora/ });
  await expect(card).toBeVisible();
  await expect(page.getByText('35 libres').first()).toBeVisible();
  await page.getByText('Mapa', { exact: true }).click();
  await expect(page.locator('iframe').first()).toBeVisible();
  await page.getByText('Lista', { exact: true }).click();
  await expect(card).toBeVisible();
});

test('una contraseña incorrecta muestra un mensaje claro', async ({ page }) => {
  await page.goto('/login');
  await page.getByPlaceholder('12345678 o tu@correo.com').fill('conductor@demo.parkeaya.pe');
  await page.getByPlaceholder('Tu contraseña').fill('Equivocada1');
  await expect(page.getByText('Verificación completada.')).toBeVisible();
  await page.getByText('Ingresar', { exact: true }).last().click();
  await expect(page.getByText('DNI/correo o contraseña incorrectos.')).toBeVisible();
});

test('el conductor busca, inicia sesión, reserva, paga y recibe su código (HU-2)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Cochera Plaza Mayor/ }).click();
  await expect(page).toHaveURL(/\/cochera\/sede_plaza/);
  await expect(page.getByText('Tarifas y espacios')).toBeVisible();

  await page.getByText('Reservar', { exact: true }).last().click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByPlaceholder('12345678 o tu@correo.com').fill('conductor@demo.parkeaya.pe');
  await page.getByPlaceholder('Tu contraseña').fill('Conductor2026');
  await expect(page.getByText('Verificación completada.')).toBeVisible();
  await page.getByText('Ingresar', { exact: true }).last().click();

  await expect(page).toHaveURL(/\/reservar\/sede_plaza/);
  await expect(page.getByText('Resumen')).toBeVisible();
  await page.getByText(/^Reservar y pagar S\/ /).click();

  // Checkout alojado en el Worker (modo demostración, sin cobro real)
  const checkout = page.frameLocator('iframe[src*="/pay/checkout"]');
  await expect(checkout.getByText('Simular pago aprobado')).toBeVisible();
  await checkout.getByText('Simular pago aprobado').click();

  await expect(page).toHaveURL(/\/reserva\/res_/);
  await expect(page.getByText('¡Reserva confirmada!')).toBeVisible();
  await expect(page.getByText(/^PY-[A-Z0-9]{6}$/)).toBeVisible();
  await expect(page.getByText('Total pagado')).toBeVisible();
});
