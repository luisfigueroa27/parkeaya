# Evidencias de verificación

Ejecutadas el 2026-12-07 en un entorno local (`wrangler dev` con `wrangler.offline.jsonc`, D1/R2/KV/Durable Objects/Queues locales de Miniflare), con `PAYMENTS_MODE=demo`, `DNI_PROVIDER=demo` y la verificación de Turnstile omitida (`TURNSTILE_BYPASS=true`) porque el entorno no tenía salida a internet.

## Qué se verificó

| Evidencia | Resultado |
|---|---|
| `pruebas-e2e.txt` | 28 de 28 pruebas del API aprobadas, incluida la de concurrencia (8 reservas simultáneas para 3 espacios: 3 aceptadas, 5 rechazadas) |
| Tipos | `tsc --noEmit` sin errores en `api/` y `app/` |
| Cron y cola | Tarea programada ejecutada con `/__scheduled`; la cola procesó los correos (registrados en el log) |
| `capturas/` | Build web de la app (`expo export --platform web`) recorrido con Playwright a 390 × 844 px |

## Qué NO se verificó todavía (requiere credenciales o dispositivo)

- Cobro real con llaves de prueba de Culqi y recepción del webhook desde CulqiPanel.
- Consulta real a APIs Perú con token.
- Widget real de Turnstile (en las capturas el recuadro aparece vacío porque el entorno bloqueaba challenges.cloudflare.com).
- Workers AI, AI Gateway y Vectorize (el asistente de las capturas usa su respuesta de respaldo sin IA).
- Envío de correos con Email Service.
- Teselas del mapa (el entorno bloqueaba el servidor de teselas; en un celular se ven las calles).
- Ejecución en un celular Android o iOS con Expo Go o APK.

Regístralas en el informe solo después de ejecutarlas con tus credenciales (capítulo VIII).
