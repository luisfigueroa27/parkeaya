# ParkeaYa · app móvil + stack de Cloudflare

App para buscar, reservar y pagar cocheras en Huamanga (Ayacucho). Este repositorio tiene tres partes:

| Carpeta | Qué es | Tecnología |
|---|---|---|
| `app/` | App móvil (Android, iOS) y versión web | React Native con Expo SDK 58 y Expo Router |
| `api/` | Backend en `api.parkeaya.online` | Cloudflare Workers con Hono y TypeScript |
| `web/` | Página de presentación en `parkeaya.online` que invita a descargar la app | HTML y CSS estáticos en Workers Static Assets |
| `docs/` | Arquitectura, guía de despliegue, ADR y evidencias | Markdown |
| `specs/`, `.specify/` | Especificaciones SDD (GitHub Spec Kit) | Markdown |

El inicio de la app muestra solo las cocheras, en **lista** o en **mapa**.

## Servicios de Cloudflare que usa

| Necesidad | Servicio | Dónde está en el código |
|---|---|---|
| Backend (API) | **Workers** + Hono | `api/src/index.ts`, `api/src/routes/` |
| Página web | **Workers Static Assets** + dominio propio | `web/` → `npx wrangler deploy` |
| Descarga del APK | **R2** servido por el API | `public/app/parkeaya.apk` en `parkeaya-files` |
| Base de datos | **D1** (SQLite) | `api/migrations/0001_init.sql` |
| Imágenes y documentos | **R2** (URL firmadas para privados) | `api/src/lib/files.ts` |
| Chat de IA | **Workers AI** (GLM-4.7 Flash con tool calling, respaldo Llama 3.3) + **AI Gateway** | `api/src/domain/assistant.ts` |
| RAG de políticas | **Vectorize** + embeddings `bge-m3` | `api/src/domain/assistant.ts` |
| Anti-bots | **Turnstile** (registro, login, recuperación) | `api/src/integrations/turnstile.ts`, `app/src/components/Turnstile.tsx` |
| Reservas sin sobreventa | **Durable Objects** (uno por sede) | `api/src/durable/SedeCoordinator.ts` |
| Disponibilidad en vivo | **WebSockets** en el Durable Object (hibernación) | `useLiveAvailability` en `app/src/lib/hooks.ts` |
| Liberar retenciones de 10 min | **Alarmas** del Durable Object + **Cron Triggers** | `api/src/jobs/cron.ts` |
| Correos | **Queues** + **Email Service** | `api/src/jobs/queue.ts` |
| Caché de DNI y códigos | **KV** | `api/src/integrations/dni.ts` |
| Límites anti abuso | **Rate Limiting** binding | `wrangler.jsonc` → `ratelimits` |
| Métricas | **Workers Analytics Engine** | middleware en `api/src/index.ts` |

Integraciones externas: **Culqi** (Checkout Custom + API de cargos, devoluciones y webhooks) y **APIs Perú** para validar el DNI con RENIEC (también admite Decolecta).

## Probar en tu computadora (sin cuenta de Cloudflare)

Requisitos: Node 20 o superior y la app **Expo Go** en tu celular.

```bash
# 1) API
cd api
npm install
cp .dev.vars.example .dev.vars        # modo demo: pagos y DNI simulados
npm run db:migrate:local
npm run db:seed:local                 # cocheras y cuentas de demostración
npm run dev:offline                   # http://localhost:8787

# 2) App (otra terminal)
cd app
npm install
cp .env.example .env                  # pon la IP de tu PC: EXPO_PUBLIC_API_URL=http://192.168.x.x:8787
npx expo start                        # escanea el QR con Expo Go
```

`dev:offline` levanta el Worker sin Workers AI ni Vectorize (el asistente responde con su modo de respaldo). Con `npx wrangler login` y `npm run dev` se usan los servicios reales.

### Cuentas de demostración

| Rol | Correo | Contraseña |
|---|---|---|
| Conductor | conductor@demo.parkeaya.pe | Conductor2026 |
| Anfitrión | anfitrion@demo.parkeaya.pe | Anfitrion2026 |
| Operador | operador@demo.parkeaya.pe | Operador2026 |
| Súper admin | admin@demo.parkeaya.pe | Admin2026 |

Son solo para desarrollo: no cargues `seed/demo.sql` en producción.

## Pruebas

```bash
cd api && npm run test:e2e      # con el Worker corriendo (espera 1 min entre ejecuciones por el rate limit)
cd app && npx tsc --noEmit
```

Los resultados y capturas están en `docs/evidencias/`.

## Desplegar en Cloudflare

Sigue `docs/DESPLIEGUE_CLOUDFLARE.md`, paso a paso.

## Qué cambió respecto al informe

El informe planteaba FastAPI, Neon/PostGIS, Better Auth y OpenAI. Para cumplir el requisito de usar todo el stack de Cloudflare se reemplazaron por Workers, D1, autenticación propia con JWT y Workers AI. La tabla completa y la justificación están en `docs/ARQUITECTURA.md` y en los ADR de `docs/adr/`.
