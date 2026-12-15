# Arquitectura de ParkeaYa sobre Cloudflare

Este documento reemplaza el capítulo V (5.1, 5.2 y 5.3) del informe para la versión móvil construida íntegramente con el stack de Cloudflare.

## 5.1 Stack tecnológico final

| Capa | Tecnología | Responsabilidad |
|---|---|---|
| App móvil | React Native, Expo SDK 58, Expo Router | Interfaz para conductor, anfitrión, operador y súper administrador |
| Frontend web | Build web de Expo en **Cloudflare Pages** | Misma app publicada en el navegador |
| Mapa | Leaflet en WebView/iframe + teselas OpenStreetMap (CARTO) | Lista y mapa del inicio, selección de ubicación de sedes |
| Backend | **Cloudflare Workers** + Hono (TypeScript) | API REST, reglas de negocio y autorización |
| Concurrencia | **Durable Objects** (uno por sede) | Serializa retenciones, ampliaciones y entradas; alarmas; WebSocket en vivo |
| Base de datos | **Cloudflare D1** (SQLite) | Persistencia transaccional |
| Búsqueda geográfica | Prefiltro por caja en D1 + distancia haversine | Cocheras cercanas |
| Archivos | **Cloudflare R2** | Fotos públicas; recibos y comprobantes con URL firmada |
| Autenticación | JWT HS256 + refresh token rotativo (Web Crypto, PBKDF2) | Sesiones y roles |
| Anti-bots | **Turnstile** + **Rate Limiting** | Registro, login, consulta de DNI y chat |
| Identidad | APIs Perú (RENIEC) con caché en **KV** | Validación de DNI |
| Pagos | **Culqi** Checkout Custom + API de cargos y devoluciones | Cobro en línea y webhooks |
| IA | **Workers AI** + **AI Gateway** + **Vectorize** | Asistente con herramientas y RAG de políticas |
| Tareas | **Cron Triggers** + **Queues** + **Email Service** | Recordatorios, expiraciones y correos |
| Observabilidad | Workers Logs + **Analytics Engine** | Latencia y errores por ruta |

## 5.2 Diagrama de arquitectura

```mermaid
flowchart LR
  subgraph Clientes
    A[App Android / iOS<br/>Expo]:::c
    W[App web<br/>Cloudflare Pages]:::c
  end
  subgraph Cloudflare
    API[Worker parkeaya-api<br/>Hono]:::cf
    DO[(Durable Object<br/>SedeCoordinator x sede)]:::cf
    D1[(D1<br/>parkeaya-db)]:::cf
    R2[(R2<br/>parkeaya-files)]:::cf
    KV[(KV<br/>CACHE)]:::cf
    Q[[Queue<br/>parkeaya-emails]]:::cf
    CRON((Cron<br/>cada minuto)):::cf
    AIG[AI Gateway]:::cf
    AI[Workers AI<br/>GLM-4.7 Flash / Llama 3.3<br/>bge-m3]:::cf
    V[(Vectorize<br/>parkeaya-faq)]:::cf
    TS[Turnstile]:::cf
    EM[Email Service]:::cf
    AE[(Analytics Engine)]:::cf
  end
  subgraph Externos
    CQ[Culqi]:::x
    AP[APIs Perú / RENIEC]:::x
    OSM[Teselas OSM / CARTO]:::x
  end
  A & W -->|HTTPS JSON| API
  A & W -->|WebSocket disponibilidad| DO
  A & W -->|WebView: /turnstile, /pay/checkout| API
  A & W --> OSM
  API --> D1
  API -->|RPC reservar| DO
  DO --> D1
  API --> R2
  API --> KV
  API --> Q --> EM
  CRON --> API
  API --> AIG --> AI
  API --> V
  API -->|siteverify| TS
  API -->|cargos, devoluciones| CQ
  CQ -->|webhook| API
  API --> AP
  API --> AE
  classDef cf fill:#1C2470,color:#fff,stroke:#1C2470
  classDef c fill:#C8235F,color:#fff,stroke:#C8235F
  classDef x fill:#F4B400,color:#161A33,stroke:#F4B400
```

## 5.3 Módulos del backend

| Módulo | Archivo | Requisitos |
|---|---|---|
| Identidad | `routes/auth.ts`, `routes/me.ts`, `lib/auth.ts` | RF-001 a RF-011 |
| Vehículos | `routes/me.ts` | RF-012 a RF-015 |
| Sedes y configuración | `routes/host.ts` | RF-016 a RF-027 |
| Aprobación | `routes/admin.ts`, `routes/host.ts` | RF-028 a RF-034 |
| Búsqueda | `routes/public.ts`, `domain/availability.ts`, `lib/geo.ts` | RF-035 a RF-039 |
| Reservas | `routes/reservations.ts`, `domain/reservations.ts`, `durable/SedeCoordinator.ts` | RF-040 a RF-058 |
| Pagos y comisiones | `routes/payments.ts`, `domain/payments.ts`, `integrations/culqi.ts` | RF-059 a RF-065 |
| Entradas y salidas | `routes/ops.ts`, `domain/pricing.ts` | RF-066 a RF-074 |
| Notificaciones (bandeja, correo y push) | `domain/notify.ts`, `domain/push.ts`, `integrations/expo-push.ts`, `jobs/cron.ts`, `jobs/queue.ts` | RF-075 a RF-082; especificación 004 |
| Finanzas | `routes/host.ts`, `routes/admin.ts` | RF-083 a RF-090 |
| Asistente de IA | `routes/chat.ts`, `domain/assistant.ts` | RF-091 a RF-094 |
| Reportes y administración | `routes/host.ts`, `routes/admin.ts` | RF-095 a RF-100 |

## Cambios respecto al informe (versión 0.2)

| Informe | Versión móvil en Cloudflare | Motivo |
|---|---|---|
| React + Vite (web) | React Native con Expo (Android, iOS y web) | Pedido del docente: app móvil; la misma base se publica en Pages |
| React-Leaflet | Leaflet incrustado en WebView/iframe | Funciona en Expo Go sin llaves de Google Maps |
| FastAPI + SQLModel | Workers + Hono | FastAPI necesita runtime Python/ASGI; el requisito es todo Cloudflare (ver 5.4 del informe) |
| Neon PostgreSQL + PostGIS | D1 + búsqueda por caja y haversine | D1 es la base nativa de Workers; el volumen de Huamanga no exige índices GiST |
| Better Auth | JWT + refresh rotativo con Web Crypto | Sin dependencias externas; roles verificados en cada ruta |
| OpenAI API | Workers AI + AI Gateway + Vectorize | Todo el chat queda en Cloudflare |
| Transacciones PostgreSQL | Durable Object por sede + UPDATE condicionales en D1 | D1 no ofrece transacciones interactivas entre awaits |
| Cola/caché "evolutivas" | Queues, KV y Cron ya integrados | Servicios gestionados sin costo inicial |

## Flujos principales

### Reserva concurrente (RF-048, RF-049)

```mermaid
sequenceDiagram
  participant C1 as Conductor 1
  participant C2 as Conductor 2
  participant W as Worker
  participant DO as SedeCoordinator (sede X)
  participant D1
  C1->>W: POST /reservations
  C2->>W: POST /reservations
  W->>DO: createHold(...)
  W->>DO: createHold(...)
  Note over DO: Cola en memoria: se atiende uno a la vez
  DO->>D1: disponibilidad (barrido de intervalos)
  DO->>D1: INSERT reserva pendiente_pago (retención 5 min)
  DO-->>W: ok (C1)
  DO->>D1: disponibilidad (ya cuenta la de C1)
  DO-->>W: 409 sin_disponibilidad (C2)
  DO->>DO: alarma a los 5 min: expira si no pagó
  DO-->>C1: WebSocket: cambió la disponibilidad
```

La prueba E2E envía 8 reservas simultáneas a una sede con 3 espacios: se aceptan exactamente 3.

### Pago con Culqi y webhook (RF-059 a RF-063)

```mermaid
sequenceDiagram
  participant App
  participant W as Worker
  participant Cq as Culqi
  participant D1
  App->>W: WebView /pay/checkout?t=ticket
  W-->>App: Página con Culqi Checkout Custom
  App->>Cq: Datos de tarjeta / Yape (en el formulario de Culqi)
  Cq-->>App: token
  App->>W: POST /payments/charge {ticket, token}
  W->>D1: UPDATE pendiente_pago → procesando_pago (bloqueo)
  W->>Cq: POST /v2/charges (importe calculado por el backend)
  Cq-->>W: cargo exitoso
  W->>D1: confirmada + pago + comisión 10 % + 90 % anfitrión (ledger)
  W-->>App: postMessage paid
  Cq->>W: webhook (evento)
  W->>D1: INSERT OR IGNORE webhook_events (idempotente)
  W->>Cq: GET /v2/charges/:id (verificación)
```

### Chat del asistente (RF-091 a RF-094)

```mermaid
sequenceDiagram
  participant App
  participant W as Worker
  participant V as Vectorize
  participant AI as Workers AI (vía AI Gateway)
  participant D1
  App->>W: POST /chat {mensajes, ubicación}
  W->>D1: cocheras cercanas (contexto)
  W->>V: políticas relevantes (embeddings bge-m3)
  W->>AI: mensajes + contexto + herramientas
  AI-->>W: tool_call buscar_cocheras(precio_max_hora=3)
  W->>D1: consulta validada (sin SQL del modelo)
  W->>AI: resultados reales
  AI-->>W: respuesta
  W-->>App: respuesta + tarjetas de cocheras mencionadas
```

El modelo nunca recibe credenciales ni ejecuta SQL; no puede reservar ni pagar.

### Carga segura a R2 (RF-029)

1. La app envía la imagen como `multipart/form-data` al Worker con el token del anfitrión.
2. El Worker verifica que la sede le pertenece, el tipo (JPG, PNG, WEBP), el tamaño (≤ 5 MB) y la firma de bytes del archivo.
3. Las fotos se guardan bajo `public/` y se sirven con caché. Los recibos y comprobantes van bajo `private/` y solo se abren con una URL firmada (HMAC) que vence en 10 minutos.

## Modelo de datos

```mermaid
erDiagram
  users ||--o{ vehicles : tiene
  users ||--o{ sedes : publica
  users ||--o{ sessions : abre
  sedes ||--o{ sede_tipos : configura
  sedes ||--o{ spaces : numera
  spaces ||--o{ space_types : admite
  sedes ||--o{ sede_files : fotos
  users ||--o{ reservations : reserva
  sedes ||--o{ reservations : recibe
  reservations ||--o{ reservation_extensions : amplia
  reservations ||--o{ payments : paga
  payments ||--o{ refunds : devuelve
  reservations ||--o| entries : ingresa
  sedes ||--o{ entries : registra
  users ||--o{ ledger_entries : saldo
  users ||--o{ withdrawals : liquida
  users ||--o{ notifications : recibe
```

## Atributos de calidad

| Atributo | Decisión |
|---|---|
| Escalabilidad | Workers escala por solicitud en la red de Cloudflare; cada sede tiene su propio Durable Object, así las reservas de sedes distintas no compiten entre sí |
| Consistencia | Bloqueos optimistas con `UPDATE … WHERE status = …`, índices únicos para pagos e idempotencia de webhooks |
| Seguridad | Autorización por rol y por recurso en cada ruta, Turnstile, rate limiting, secretos con `wrangler secret`, archivos privados firmados |
| Disponibilidad | Servicios gestionados; las retenciones se liberan por alarma y por cron (doble mecanismo) |
| Mantenibilidad | Módulos por dominio, tipos estrictos en TypeScript en API y app, pruebas E2E reproducibles |
