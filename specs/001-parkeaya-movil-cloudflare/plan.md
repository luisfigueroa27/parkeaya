# Plan técnico: ParkeaYa móvil sobre Cloudflare

## Contexto técnico

| Aspecto | Elección |
|---|---|
| Lenguaje | TypeScript (API y app) |
| App | Expo SDK 58, React Native 0.88, Expo Router, TanStack Query, Zustand |
| API | Cloudflare Workers, Hono 4, Zod 4 |
| Datos | D1, KV, R2, Durable Objects (SQLite) |
| IA | Workers AI, AI Gateway, Vectorize |
| Pruebas | `api/test/e2e.mjs` (28 casos), `tsc --noEmit` en ambos proyectos, capturas con Playwright sobre el build web |
| Plataformas | Android, iOS, web (Pages) |
| Rendimiento objetivo | p95 < 300 ms en búsquedas y reservas en la red de Cloudflare (por medir en producción) |

## Verificación contra la constitución

| Principio | Cumplimiento |
|---|---|
| I. Todo en Cloudflare | Sí; Culqi y APIs Perú justificados |
| II. Separación | Reglas en `api/src/domain` |
| III. Seguridad | Roles por ruta, Turnstile, rate limiting, secretos, URL firmadas |
| IV. Integridad | Durable Object por sede, bloqueos optimistas, índices únicos, webhooks idempotentes |
| V. Verificable | 28 pruebas E2E |
| VI. IA acotada | Herramientas validadas; sin acciones de reserva o pago |

## Estructura

```
api/
  migrations/0001_init.sql     esquema D1
  scripts/gen-seed.mjs         datos de demostración
  src/
    index.ts                   app Hono + scheduled + queue
    env.ts                     bindings y tipos
    lib/                       auth, crypto, db, files, geo, http, money, time, validate
    domain/                    availability, schedule, pricing, reservations, payments, notify, sedes, assistant
    durable/SedeCoordinator.ts concurrencia, alarmas y WebSocket
    integrations/              culqi, dni, turnstile
    routes/                    auth, me, public, reservations, payments, host, ops, admin, chat, legal
    jobs/                      cron, queue
  test/e2e.mjs
app/
  src/app/                     pantallas (Expo Router)
  src/components/              ui, brand, ParkingCard, map/LeafletMap, WebPanel, Turnstile, Dialog
  src/lib/                     api, auth, hooks, format, types, upload, exporter
  src/theme/                   colores y tipografía
```

## Decisiones
Ver `docs/adr/ADR-001` a `ADR-007`.

## Riesgos y mitigación

| Riesgo | Mitigación |
|---|---|
| Doble reserva bajo carga | Durable Object por sede; prueba E2E de concurrencia |
| Pago cobrado pero reserva expirada | Bloqueo `procesando_pago`; si no se confirma, devolución automática; conciliación por webhook |
| Webhook duplicado | `INSERT OR IGNORE` por id de evento; si Culqi no responde, se borra para reintento |
| Alucinación del asistente | Datos solo del backend, temperatura 0.3, respaldo sin IA |
| Abuso de consulta de DNI | Turnstile + 5 consultas/min por IP + caché KV de 30 días |
| Turnstile en WebView | Página servida por el Worker con su dominio en la lista del widget |
| Límite de PBKDF2 en Workers | 100 000 iteraciones (máximo permitido) |
