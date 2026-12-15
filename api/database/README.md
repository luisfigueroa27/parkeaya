# Base de datos de ParkeaYa (Cloudflare D1)

La base `parkeaya-db` es una base **D1** (SQLite gestionado por Cloudflare). Todo lo necesario para reconstruirla está en este repositorio:

| Archivo | Contenido |
|---|---|
| [`../migrations/0001_init.sql`](../migrations/0001_init.sql) | Migración inicial: la fuente de verdad del esquema |
| [`esquema.sql`](esquema.sql) | Esquema completo exportado (23 tablas, 24 índices) |
| [`datos-demo.sql`](datos-demo.sql) | Datos de demostración: 4 cuentas, 8 cocheras de Huamanga, tarifas y vehículos |
| [`benchmark_indices.py`](benchmark_indices.py) | Mide las consultas frecuentes con y sin índices sobre 300 000 reservas |
| [`exportar_esquema.py`](exportar_esquema.py) | Regenera `esquema.sql` a partir de las migraciones |

Las contraseñas de las cuentas demo son `Admin2026`, `Anfitrion2026`, `Operador2026` y `Conductor2026` (guardadas con PBKDF2). No se sube ningún dato real de usuarios.

## Recrear la base

```bash
cd api
npx wrangler d1 create parkeaya-db                       # una sola vez
npx wrangler d1 migrations apply parkeaya-db --remote    # esquema
npx wrangler d1 execute parkeaya-db --remote --file=database/datos-demo.sql   # opcional: datos demo
```

En local: `npm run e2e:reset` crea una base nueva con esquema y datos demo.

## Respaldos

- **Time Travel** de D1 guarda el historial de los últimos 7 días en el plan gratuito (30 en el de pago): `npx wrangler d1 time-travel restore parkeaya-db --timestamp=2026-12-13T12:00:00Z`.
- **Exportación completa**: `npm run db:backup:remote` (queda en `database/respaldo-produccion.sql`, que no se sube a GitHub porque contiene datos personales).

## Modelo entidad-relación

```mermaid
erDiagram
  users ||--o{ vehicles : tiene
  users ||--o{ sessions : abre
  users ||--o{ sedes : publica
  users ||--o| payout_methods : cobra_en
  sedes ||--o{ sede_tipos : tarifas
  vehicle_types ||--o{ sede_tipos : tipo
  sedes ||--o{ spaces : numera
  spaces ||--o{ space_types : admite
  sedes ||--o{ sede_files : fotos
  users ||--o{ reservations : reserva
  sedes ||--o{ reservations : recibe
  vehicles ||--o{ reservations : usa
  reservations ||--o{ reservation_extensions : amplia
  reservations ||--o{ payments : paga
  payments ||--o{ refunds : devuelve
  reservations ||--o| entries : ingresa
  sedes ||--o{ entries : registra
  users ||--o{ ledger_entries : saldo
  users ||--o{ withdrawals : retira
  users ||--o{ notifications : recibe
  users ||--o{ push_tokens : celulares
  push_tokens ||--o{ push_tickets : envios
  sedes ||--o{ capacity_alerts : alerta
  users ||--o{ audit_log : actua

  users { text id PK  text role  text dni UK  text email UK  text password_hash  text host_id FK  text sede_id FK }
  sedes { text id PK  text host_id FK  real lat  real lng  text status  int published  text modes  text schedule_json }
  reservations { text id PK  text code UK  text sede_id FK  text driver_id FK  text status  int start_at  int end_at  int amount_cents  int commission_cents  int hold_expires_at }
  payments { text id PK  text reservation_id FK  text provider  text provider_charge_id UK  int amount_cents  text status }
  ledger_entries { text id PK  text host_id FK  text reservation_id FK  text beneficiary  int amount_cents  int available_at }
  entries { text id PK  text sede_id FK  text reservation_id FK  text plate  text status  int entered_at }
```

## Decisiones de diseño

- **Dinero en céntimos enteros** y comisión calculada en el servidor (10 % plataforma, 90 % anfitrión) en `ledger_entries`.
- **Fechas en milisegundos UTC**; la app convierte a la hora de Lima.
- **Idempotencia con índices únicos**: un pago exitoso por reserva (`ux_payments_ok`), un cargo de Culqi una sola vez (`ux_payments_charge`), un evento de webhook una sola vez (`webhook_events.id`), una entrada por reserva (`ux_entries_reservation`).
- **Estados explícitos** con `CHECK` y transiciones `UPDATE … WHERE status = …`.

## Escalabilidad (criterio 9)

| Técnica | Dónde | Efecto |
|---|---|---|
| Índices compuestos para las consultas calientes | `ix_res_sede_time`, `ix_sedes_geo`, `ix_res_driver`, `ix_res_hold` | Con 300 000 reservas la disponibilidad de una sede baja de ~219 ms a ~0,01 ms ([evidencia](../../docs/evidencias/benchmark-indices.txt)) |
| Réplicas de lectura (API de sesiones de D1) | `readReplica` en `/sedes`, `/sedes/:id`, `/sedes/:id/availability`, `/vehicle-types` | Las lecturas se atienden en la réplica más cercana; el marcador `x-d1-bookmark` garantiza leer lo propio |
| Caché en el borde delante de D1 | `edgeCached` (15 s búsquedas, 30 s detalle) | Las búsquedas repetidas no tocan la base |
| Escrituras que consumen capacidad serializadas por sede | Durable Object `SedeCoordinator` | Sin bloqueos globales: cada sede escala por separado |
| Partición futura | Una base D1 por ciudad, enrutada por el Worker | D1 admite 10 bases por cuenta en el plan gratuito (500 MB cada una) y hasta 1 000 000 en el de pago (10 GB cada una) |
