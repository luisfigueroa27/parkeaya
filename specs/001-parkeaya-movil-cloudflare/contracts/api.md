# Contrato del API (resumen)

Base: `PUBLIC_API_URL`. Todas las respuestas son JSON salvo las páginas HTML (`/turnstile`, `/pay/checkout`, `/legal/*`) y la exportación CSV. Los errores tienen la forma `{ "error": { "code", "message" } }`. Autenticación: `Authorization: Bearer <accessToken>`.

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/config` | Público |
| GET | `/vehicle-types` | Público |
| GET | `/sedes` | Público |
| GET | `/sedes/:id` | Público |
| GET | `/sedes/:id/availability` | Público |
| GET | `/sedes/:id/live` | Público |
| GET | `/files/*` | Público |
| GET | `/turnstile` | Público |
| GET | `/legal/:doc` | Público |
| GET | `/pay/checkout` | Ticket de pago / Culqi |
| POST | `/payments/charge` | Ticket de pago / Culqi |
| POST | `/payments/demo` | Ticket de pago / Culqi |
| POST | `/webhooks/culqi` | Ticket de pago / Culqi |
| POST | `/auth/dni` | Público + Turnstile |
| POST | `/auth/register` | Público + Turnstile |
| POST | `/auth/login` | Público + Turnstile |
| POST | `/auth/refresh` | Público + Turnstile |
| POST | `/auth/logout` | Público + Turnstile |
| POST | `/auth/password/forgot` | Público + Turnstile |
| POST | `/auth/password/reset` | Público + Turnstile |
| GET | `/me` | Sesión |
| PATCH | `/me` | Sesión |
| POST | `/me/password` | Sesión |
| DELETE | `/me` | Sesión |
| GET | `/me/vehicles` | Sesión |
| POST | `/me/vehicles` | Sesión |
| PATCH | `/me/vehicles/:id` | Sesión |
| GET | `/me/notifications` | Sesión |
| POST | `/me/notifications/read` | Sesión |
| POST | `/reservations/quote` | Conductor |
| POST | `/reservations` | Conductor |
| GET | `/reservations` | Conductor |
| GET | `/reservations/:id` | Conductor |
| POST | `/reservations/:id/pay` | Conductor |
| POST | `/reservations/:id/cancel` | Conductor |
| GET | `/reservations/:id/extend/quote` | Conductor |
| POST | `/reservations/:id/extend` | Conductor |
| GET | `/host/sedes` | Anfitrión |
| GET | `/host/sedes/:id` | Anfitrión |
| POST | `/host/sedes` | Anfitrión |
| PUT | `/host/sedes/:id` | Anfitrión |
| POST | `/host/sedes/:id/submit` | Anfitrión |
| PATCH | `/host/sedes/:id/published` | Anfitrión |
| POST | `/host/sedes/:id/files` | Anfitrión |
| DELETE | `/host/sedes/:id/files/:fileId` | Anfitrión |
| GET | `/host/sedes/:id/spaces` | Anfitrión |
| POST | `/host/sedes/:id/spaces` | Anfitrión |
| PATCH | `/host/spaces/:spaceId` | Anfitrión |
| GET | `/host/vehicle-types` | Anfitrión |
| POST | `/host/vehicle-types` | Anfitrión |
| PATCH | `/host/vehicle-types/:id` | Anfitrión |
| DELETE | `/host/vehicle-types/:id` | Anfitrión |
| GET | `/host/operators` | Anfitrión |
| POST | `/host/operators` | Anfitrión |
| PATCH | `/host/operators/:id` | Anfitrión |
| GET | `/host/reservations` | Anfitrión |
| GET | `/host/finance` | Anfitrión |
| PUT | `/host/payout-method` | Anfitrión |
| GET | `/host/withdrawals` | Anfitrión |
| POST | `/host/withdrawals` | Anfitrión |
| GET | `/host/reports` | Anfitrión |
| GET | `/host/reports/export` | Anfitrión |
| GET | `/ops/sedes` | Anfitrión u operador |
| GET | `/ops/:sedeId/summary` | Anfitrión u operador |
| GET | `/ops/:sedeId/search` | Anfitrión u operador |
| POST | `/ops/:sedeId/entries` | Anfitrión u operador |
| POST | `/ops/:sedeId/walkins` | Anfitrión u operador |
| GET | `/ops/entries/:id/exit-quote` | Anfitrión u operador |
| POST | `/ops/entries/:id/exit` | Anfitrión u operador |
| GET | `/ops/entries/:id/ticket` | Anfitrión u operador |
| GET | `/admin/summary` | Súper admin |
| GET | `/admin/sedes` | Súper admin |
| GET | `/admin/sedes/:id` | Súper admin |
| POST | `/admin/sedes/:id/approve` | Súper admin |
| POST | `/admin/sedes/:id/reject` | Súper admin |
| GET | `/admin/withdrawals` | Súper admin |
| POST | `/admin/withdrawals/:id/approve` | Súper admin |
| POST | `/admin/withdrawals/:id/reject` | Súper admin |
| POST | `/admin/withdrawals/:id/pay` | Súper admin |
| GET | `/admin/users` | Súper admin |
| PATCH | `/admin/users/:id` | Súper admin |
| GET | `/admin/audit` | Súper admin |
| POST | `/admin/assistant/reindex` | Súper admin |
| POST | `/chat` | Público (sesión opcional) |

Total: 84 rutas. Detalle de entradas y salidas: ver los esquemas Zod en `api/src/routes/`.
