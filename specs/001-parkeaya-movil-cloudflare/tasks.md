# Tareas: ParkeaYa móvil sobre Cloudflare

Leyenda: `[X]` hecha y verificada localmente · `[ ]` pendiente · `[P]` paralelizable

## Fase 1 · Base
- [X] T001 Crear proyecto Worker (Hono, Zod, Wrangler) y `wrangler.jsonc` con todos los bindings
- [X] T002 Esquema D1 `0001_init.sql` (17 tablas, índices únicos de idempotencia)
- [X] T003 [P] Librerías: errores HTTP, JWT, PBKDF2, hora de Lima, dinero, geo, validación
- [X] T004 [P] Proyecto Expo SDK 58 con Expo Router, fuentes e íconos de marca
- [X] T005 [P] Sistema de diseño (añil, carmín, retama, piedra; Bricolage Grotesque y Figtree)

## Fase 2 · Identidad (HU-4)
- [X] T010 `/auth/dni` con APIs Perú, caché KV, Turnstile y rate limiting
- [X] T011 Registro con ticket de DNI firmado, login, refresh rotativo, logout
- [X] T012 Recuperación de contraseña con código por correo
- [X] T013 Perfil, cambio de contraseña y eliminación de cuenta con reglas RF-009
- [X] T014 Pantallas de login, registro y recuperación con Turnstile en WebView
- [ ] T015 Probar con token real de APIs Perú y claves reales de Turnstile

## Fase 3 · Búsqueda (HU-1)
- [X] T020 `/sedes` con caja geográfica, haversine, filtros y disponibilidad agregada
- [X] T021 `/sedes/:id` y `/sedes/:id/availability` con barrido de intervalos
- [X] T022 Inicio con Lista / Mapa, filtros y "Buscar en esta zona"
- [X] T023 Mapa Leaflet en WebView/iframe con pines de precio
- [X] T024 Detalle con tarifas, horario, características y disponibilidad en vivo (WebSocket)

## Fase 4 · Reservas y pagos (HU-2, HU-3)
- [X] T030 `SedeCoordinator`: retención serializada, alarma de 10 min, WebSocket
- [X] T031 Cotización y creación de reservas por horas y por días
- [X] T032 Página de checkout de Culqi en el Worker y ticket de pago firmado
- [X] T033 Cargo, bloqueo `procesando_pago`, confirmación, ledger 10 % / 90 %
- [X] T034 Webhook idempotente con verificación contra la API de Culqi
- [X] T035 Cancelación con devolución del 80 % y retención del 20 %
- [X] T036 Ampliación con pago
- [X] T037 Pantallas de reserva, pago, detalle (ticket) y mis reservas
- [X] T038 Prueba E2E de concurrencia (8 solicitudes, 3 espacios)
- [ ] T039 Pago real con llaves de prueba de Culqi y webhook registrado en CulqiPanel
- [ ] T040 Autenticación 3DS (fuera de alcance)

## Fase 5 · Anfitrión y operación (HU-6, HU-7)
- [X] T050 CRUD de sedes con aprobación automática desde la segunda
- [X] T051 Subida de fotos y recibos a R2 con validación de tipo y firma
- [X] T052 Espacios numerados, tipos personalizados y operadores
- [X] T053 Operación: búsqueda, entradas, sin reserva, salidas y tickets
- [X] T054 Pantallas de sedes, formulario con mapa, operación y ticket imprimible

## Fase 6 · Finanzas, reportes y administración (HU-8, HU-9)
- [X] T060 Saldo, movimientos, método de cobro y liquidaciones con inserción condicional
- [X] T061 Reportes y exportación CSV; PDF con expo-print
- [X] T062 Panel de administración: sedes, liquidaciones, usuarios y auditoría

## Fase 7 · Asistente de IA (HU-5)
- [X] T070 Orquestación con tool calling y respaldo sin IA
- [X] T071 RAG de políticas con Vectorize (indexado automático por cron)
- [X] T072 Pantalla del asistente con tarjetas de cocheras
- [ ] T073 Probar con Workers AI real y medir latencia en AI Gateway

## Fase 8 · Notificaciones y tareas
- [X] T080 Cron: expiración de respaldo, avisos RF-077 a RF-079, FAQ
- [X] T081 Cola de correos con Email Service o logs
- [X] T082 Avisos en la app para anfitrión, operador y administrador

## Fase 9 · Despliegue
- [ ] T090 Crear recursos y desplegar el Worker (ver `docs/DESPLIEGUE_CLOUDFLARE.md`)
- [ ] T091 Publicar la web en Pages
- [ ] T092 Generar APK con EAS y probar en un celular Android
- [ ] T093 Prueba de carga (k6) contra el Worker desplegado
