# ADR-010: Estrategia de pruebas y entrega continua

**Estado:** aceptada · **Fecha:** 2026-12-13 · **Especificación:** 002 (HU-10, HU-11, HU-12)

## Contexto

Hasta la versión 1.0 las 28 pruebas E2E del API se ejecutaban a mano y los despliegues se hacían desde la computadora del desarrollador. Un error en una regla de negocio (por ejemplo, la comisión o la sobreventa) podía llegar a producción sin que nadie lo notara.

## Decisión

Pirámide de pruebas automatizadas, ejecutada en GitHub Actions en cada push:

| Nivel | Herramienta | Qué prueba | Cantidad |
|---|---|---|---|
| Unitarias del API | Vitest + `@cloudflare/vitest-plugin` (dentro de `workerd`) | Tarifas, comisión, horarios, disponibilidad, validaciones, criptografía, teselas | 40 |
| Integración del API | Vitest con D1, R2, KV, Durable Objects, Cron, Queues y Cache API simulados por Miniflare | Flujos completos por HTTP contra el Worker real, sin red | 30 |
| Unitarias de la app | Jest + `jest-expo` + Testing Library | Formatos, caché de imágenes, componentes y accesibilidad | 12 |
| E2E del API | Script propio contra `wrangler dev` | 28 escenarios de negocio | 28 |
| E2E con navegador | Playwright | La app exportada para web (buscar, entrar, reservar, pagar) y parkeaya.online | 8 |
| Carga | k6 (manual) | Rendimiento y sobreventa bajo concurrencia | 5 escenarios |

Despliegue continuo: un push a `main` con todo en verde aplica las migraciones de D1, despliega el API y la web con `cloudflare/wrangler-action` y publica una actualización OTA con EAS Update si cambió la app.

## Alternativas descartadas

- **Detox o Maestro en emulador:** exigen un emulador Android en CI y tardan mucho; la exportación web de Expo comparte el mismo código de pantallas.
- **Mocks manuales de D1:** no prueban el runtime real ni las restricciones de D1.

## Consecuencias

- Las pruebas corren sin internet ni llaves reales (pagos y DNI en modo demo, Turnstile simulado).
- El despliegue requiere los secretos `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y `EXPO_TOKEN` en GitHub.
- Los cambios nativos (permisos, librerías nativas) siguen necesitando un APK nuevo con EAS Build.
