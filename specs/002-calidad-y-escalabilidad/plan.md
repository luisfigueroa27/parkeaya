# Plan técnico 002: Calidad, rendimiento y entrega continua

## Decisiones

| Necesidad | Decisión | Alternativa descartada |
|---|---|---|
| Pruebas del Worker | Vitest + `@cloudflare/vitest-plugin`: las pruebas corren dentro de `workerd` con D1, KV, R2, Durable Objects y Cache API simulados por archivo de prueba | Mockear bindings a mano (no prueba el runtime real) |
| Pruebas de la app | Jest con el preset `jest-expo` y Testing Library | Detox (requiere emulador en CI) |
| E2E de la app | Playwright sobre la exportación web de Expo contra el Worker local con pagos de prueba | Maestro en dispositivo (no corre en CI gratuito) |
| CI/CD | GitHub Actions con `cloudflare/wrangler-action` y `expo/expo-github-action` | Despliegue manual |
| Carga | k6 con escenarios smoke, carga, estrés y pico; reporte HTML con el panel web de k6 | JMeter |
| Caché de búsquedas | Cache API en el Worker, clave normalizada (coordenadas redondeadas a ~110 m), 15 s para búsquedas y 30 s para el detalle | KV (consistencia eventual de hasta 60 s y costo por escritura) |
| Réplicas de lectura | API de sesiones de D1 (`withSession`) en rutas públicas de solo lectura; marcador `x-d1-bookmark` | Sin réplicas (todas las lecturas a la región primaria) |

## Estructura

```
api/test/unit/            pruebas unitarias (Vitest en workerd)
api/test/integration/     pruebas de integración (exports.default.fetch + bindings)
api/test/e2e.mjs          28 pruebas E2E existentes
app/__tests__/            pruebas unitarias de la app (jest-expo)
e2e/                      Playwright: app web y página parkeaya.online
loadtest/                 scripts k6 y reportes
.github/workflows/        ci.yml, deploy.yml, carga.yml
api/database/             esquema exportado, ER y documentación de la BD
scripts/verificar-dominio.sh  evidencia de DNS, TLS y CDN
```

## Riesgos

- Plan gratuito de Workers: 100 000 solicitudes diarias. Las pruebas de carga se dimensionan para quedar muy por debajo (≈ 25 000 solicitudes por corrida completa).
- La caché de búsquedas puede mostrar una disponibilidad de hasta 15 s de antigüedad en la lista; el detalle sigue en vivo por WebSocket y la reserva siempre valida en el Durable Object.
