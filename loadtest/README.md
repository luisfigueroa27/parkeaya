# Pruebas de carga con k6

| Escenario | Usuarios | Duración | Solicitudes aprox. | Dónde |
|---|---|---|---|---|
| `humo` | 2 + 1 web | 30 s | 60 | Producción |
| `carga` | 0 → 50 → 0 + 5 web | 5 min 30 s | 15 000 | Producción |
| `estres` | 50 → 100 → 150 | 4 min 15 s | 17 000 | Producción |
| `pico` | 0 → 200 en 10 s | 50 s | 9 000 | Producción |
| `reservas-concurrentes` | 60 a la vez | segundos | 120 | **Solo local** |

Los escenarios de producción solo leen (búsqueda, detalle, disponibilidad y la página web); no crean reservas ni cobros. El plan gratuito de Workers permite 100 000 solicitudes al día (el contador se reinicia a las 19:00 de Lima, 00:00 UTC). Los tres escenarios juntos suman unas 41 000: se pueden correr el mismo día, pero una sola vez cada uno.

## Ejecutar

```bash
# Windows: winget install k6   ·   macOS: brew install k6
cd loadtest
k6 run escenarios/humo.js
K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=resultados/carga.html k6 run --summary-export=resultados/carga.json escenarios/carga.js
node resumen.mjs resultados/carga.json ../docs/evidencias/k6-carga.md
```

En PowerShell las variables se escriben así: `$env:K6_WEB_DASHBOARD="true"; $env:K6_WEB_DASHBOARD_EXPORT="resultados/carga.html"; k6 run --summary-export=resultados/carga.json escenarios/carga.js`

Pasa la ruta del `.md` como segundo argumento en lugar de usar `| Out-File`: PowerShell vuelve a codificar la salida y las tildes se ven como `M├®trica`.

También se pueden lanzar desde GitHub: **Actions › Pruebas de carga (k6) › Run workflow**. El reporte HTML queda como artefacto.

Concurrencia de escritura (local): en `api/` ejecuta `npm run e2e:reset` y `npm run e2e:api`; luego `k6 run escenarios/reservas-concurrentes.js`. Debe aceptar exactamente 10 de 60 reservas.

Umbrales (especificación 002, CA-13.4): p95 < 800 ms, errores < 1 %, checks > 99 %.
