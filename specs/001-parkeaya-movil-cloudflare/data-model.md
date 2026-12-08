# Modelo de datos (D1)

Fuente de verdad: `api/migrations/0001_init.sql`. Diagrama entidad-relación en `docs/ARQUITECTURA.md`.

| Tabla | Propósito | Reglas clave |
|---|---|---|
| `users` | Conductores, anfitriones, operadores y administradores | DNI y correo únicos; operador ligado a un anfitrión y a una sede |
| `sessions` | Refresh tokens (solo hash) | Rotación: cada uso revoca el anterior |
| `vehicle_types` | Tipos predefinidos y personalizados por anfitrión | Se desactivan si tienen historial (RF-025) |
| `vehicles` | Vehículos del conductor | Placa única por conductor; desactivables (RF-014) |
| `sedes` | Cocheras | Estados `pendiente`, `aprobada`, `rechazada`; horario en JSON |
| `sede_files` | Fotos (públicas) y recibos (privados) en R2 | Solo imágenes, máx. 5 MB |
| `sede_tipos` | Tipos aceptados: capacidad general y tarifas | Céntimos enteros |
| `spaces`, `space_types` | Espacios numerados y tipos que admiten | No se suman a la capacidad general (RF-023) |
| `reservations` | Reservas | `pendiente_pago → procesando_pago → confirmada → en_curso → finalizada`; `cancelada`, `expirada` |
| `reservation_extensions` | Ampliaciones con pago | Retención de 10 min |
| `payments`, `refunds` | Cargos y devoluciones de Culqi | Un pago válido por reserva o ampliación (índice único) |
| `webhook_events` | Eventos de Culqi | Id del evento como clave: idempotencia |
| `entries` | Entradas y salidas | Una entrada por reserva; cobros presenciales y medio de pago |
| `ledger_entries` | Movimientos: 90 % anfitrión, 10 % comisión, devoluciones, retiros | `available_at` define el saldo disponible |
| `payout_methods`, `withdrawals` | Método de cobro y liquidaciones | Retiro condicionado al saldo disponible |
| `notifications` | Avisos en la app | |
| `capacity_alerts` | Estado del aviso del 80 % | Histéresis (RF-081) |
| `audit_log` | Acciones sensibles | RF-100 |
