# Despliegue de ParkeaYa en Cloudflare

Guía paso a paso para publicar el backend (Worker), la base de datos, los archivos, el asistente de IA y la página de presentación, y para generar y publicar el APK. Todos los comandos se ejecutan desde la carpeta indicada.

> Antes de empezar: crea una cuenta gratuita en Cloudflare, una cuenta de prueba en Culqi (CulqiPanel) y una cuenta en APIs Perú. Ten Node 20 o superior.

## 0. Resumen de lo que vas a crear

| Recurso | Nombre | Comando o lugar |
|---|---|---|
| Base de datos D1 | `parkeaya-db` | `wrangler d1 create` |
| Espacio KV | `CACHE` | `wrangler kv namespace create` |
| Bucket R2 | `parkeaya-files` | `wrangler r2 bucket create` |
| Cola | `parkeaya-emails` | `wrangler queues create` |
| Índice Vectorize | `parkeaya-faq` | `wrangler vectorize create` |
| AI Gateway | `parkeaya-gateway` | Panel: AI › AI Gateway |
| Widget Turnstile | ParkeaYa | Panel: Turnstile |
| Worker del API | `parkeaya-api` en `api.parkeaya.online` | `wrangler deploy` en `api/` |
| Worker de la página | `parkeaya-web` en `parkeaya.online` | `wrangler deploy` en `web/` |

Durable Objects, Queues, Cron Triggers, Rate Limiting y Analytics Engine funcionan en el plan gratuito de Workers. El envío de correos con Email Service necesita el plan Workers Paid (es opcional: sin él los correos quedan en los logs).

## 1. Iniciar sesión con Wrangler

```bash
cd api
npm install
npx wrangler login
```

## 2. Crear los recursos

```bash
npx wrangler d1 create parkeaya-db
npx wrangler kv namespace create CACHE
npx wrangler r2 bucket create parkeaya-files
npx wrangler queues create parkeaya-emails
npx wrangler vectorize create parkeaya-faq --dimensions=1024 --metric=cosine
```

Copia en `api/wrangler.jsonc`:

- el `database_id` que devuelve el primer comando en `REEMPLAZAR_D1_ID`;
- el `id` del KV en `REEMPLAZAR_KV_ID`.

El índice usa 1024 dimensiones porque el modelo de embeddings `@cf/baai/bge-m3` produce vectores de ese tamaño.

## 3. AI Gateway (registro y límites del chat)

1. En el panel de Cloudflare entra a **AI › AI Gateway › Create Gateway**.
2. Nómbralo `parkeaya-gateway` (si eliges otro nombre, cámbialo en `AI_GATEWAY_ID`).
3. Activa el registro de solicitudes (*logs*) y, si quieres, un límite de solicitudes.

Si dejas `AI_GATEWAY_ID` vacío, el Worker llama a Workers AI directamente.

## 4. Turnstile (anti-bots)

1. Panel: **Turnstile › Add widget**. Modo: *Managed*.
2. En **Hostnames** agrega `api.parkeaya.online` (y, si quieres probar con la URL de respaldo, `parkeaya-api.TU-SUBDOMINIO.workers.dev`). La app carga el widget desde la página `/turnstile` del propio Worker, por eso basta el dominio del API.
3. Copia la **Site Key** en `TURNSTILE_SITE_KEY` de `wrangler.jsonc`.
4. Guarda la **Secret Key** como secreto (paso 6).

## 5. Culqi y APIs Perú

**Culqi** (empieza en modo de pruebas):

1. CulqiPanel › **Desarrollo › API Keys**: copia la llave pública `pk_test_…` en `CULQI_PUBLIC_KEY` y guarda la secreta `sk_test_…` como secreto.
2. CulqiPanel › **Desarrollo › Webhooks**: registra `https://api.parkeaya.online/webhooks/culqi` para los eventos de cargos. Si el panel permite usuario y contraseña para el webhook, usa los mismos valores en `CULQI_WEBHOOK_USER` y `CULQI_WEBHOOK_PASSWORD`.
3. Usa las tarjetas de prueba que publica Culqi en su documentación.

**APIs Perú**: regístrate en apisperu.com, copia tu token y guárdalo como `DNI_API_TOKEN`. Deja `DNI_PROVIDER` en `apisperu`. Si usas Decolecta, cambia a `decolecta`.

## 6. Secretos

```bash
# Cadena larga y aleatoria para firmar los tokens (por ejemplo: openssl rand -base64 48)
npx wrangler secret put JWT_SECRET
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put CULQI_SECRET_KEY
npx wrangler secret put DNI_API_TOKEN
# Mapa: llave gratuita de CARTO Basemaps (carto.com/basemaps/apikey, llega a tu correo)
npx wrangler secret put CARTO_API_KEY
# Opcionales
npx wrangler secret put CULQI_WEBHOOK_USER
npx wrangler secret put CULQI_WEBHOOK_PASSWORD
```

Nunca escribas estos valores en `wrangler.jsonc` ni los subas a GitHub.

## 7. Base de datos y primer despliegue

```bash
npx wrangler d1 migrations apply parkeaya-db --remote
npx wrangler deploy
```

`wrangler.jsonc` ya conecta el API a `api.parkeaya.online` (bloque `routes` con `custom_domain`), con `PUBLIC_API_URL` apuntando a ese dominio. Cloudflare crea el registro DNS y el certificado en el primer despliegue; la URL `*.workers.dev` sigue activa como respaldo. Si tu dominio es otro, cambia ambos valores antes de desplegar.

**Datos de demostración (opcional, solo para la sustentación):** `npm run db:seed:remote` carga las cocheras de ejemplo y las cuatro cuentas demo. Si los cargas, cambia las contraseñas o desactiva esas cuentas antes de abrir la app al público.

**Tu propio súper administrador:** regístrate desde la app y luego:

```bash
npx wrangler d1 execute parkeaya-db --remote --command "UPDATE users SET role = 'admin' WHERE email = 'tu@correo.com'"
```

## 8. Políticas del asistente en Vectorize

No necesitas hacer nada: en el primer minuto después del despliegue, la tarea programada (Cron) genera los embeddings de las políticas con Workers AI y los guarda en Vectorize. Si editas el texto de `FAQ` en `api/src/domain/assistant.ts`, sube `FAQ_VERSION` para que se vuelvan a indexar. Un súper administrador también puede forzarlo con `POST /admin/assistant/reindex`.

## 9. Página de presentación en parkeaya.online

La carpeta `web/` es la página que invita a descargar la app. Son archivos estáticos servidos con **Workers Static Assets**, sin código de servidor, en el dominio propio `parkeaya.online` (y `www.parkeaya.online`).

```bash
cd web
npm install
npm run dev        # vista previa en http://localhost:8788
npx wrangler deploy
```

- Si otro Worker ya usa `parkeaya.online`, quítale ese dominio primero en **Workers & Pages › (ese Worker) › Settings › Domains & Routes**. El otro Worker sigue funcionando en su URL `*.workers.dev`.
- Si ya existe un registro DNS para `www`, bórralo en **DNS › Records** o quita la línea de `www` en `web/wrangler.jsonc`.
- Las URLs del API y del APK están en `web/public/config.js`.
- La versión web de la app (Expo) ya no se publica: el acceso para conductores y anfitriones es solo por la app.

## 10. App Android (APK) con EAS y descarga desde R2

```bash
cd app
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```

El perfil `preview` de `app/eas.json` genera un APK instalable que ya apunta a `https://api.parkeaya.online`. Cuando EAS termine, descarga el APK y súbelo a R2 para que la página lo ofrezca:

```bash
cd ../api
npx wrangler r2 object put parkeaya-files/public/app/parkeaya.apk --file "RUTA/AL/ARCHIVO.apk" --content-type application/vnd.android.package-archive --content-disposition "attachment; filename=ParkeaYa.apk" --remote
```

El API lo sirve en `https://api.parkeaya.online/files/public/app/parkeaya.apk`, que es el enlace de los botones de descarga y del código QR. Para publicar una versión nueva, compila otra vez y repite el `r2 object put` con la misma ruta.

## 10b. Mapa: teselas con caché

El mapa de la app pide sus teselas a `https://api.parkeaya.online/tiles/...`. El Worker agrega la llave de CARTO y guarda cada tesela 7 días en la caché de Cloudflare (ver `docs/adr/ADR-008`).

1. Pide una llave gratuita en carto.com/basemaps/apikey (no necesita cuenta; llega a tu correo).
2. `npx wrangler secret put CARTO_API_KEY` dentro de `api/` y `npx wrangler deploy`.
3. Prueba: abre `https://api.parkeaya.online/tiles/15/9628/17592.png`. La primera vez la cabecera `x-tile-cache` dice `MISS`; al recargar, `HIT`.

Si prefieres otro proveedor, define la variable `TILE_UPSTREAM` con su plantilla, por ejemplo `https://proveedor/{z}/{x}/{y}{r}.png?key={key}`.

## 10c. Actualizar la app sin reinstalar (EAS Update)

Una sola vez, dentro de `app/`:

```bash
npx expo install expo-updates
npx eas-cli@latest update:configure
npx eas-cli@latest build -p android --profile preview
```

Sube ese APK a R2 (paso 10) e instálalo en tu celular. Desde entonces, cada cambio de pantallas, textos, estilos o lógica se publica con:

```bash
npx eas-cli@latest update --channel preview --environment preview --message "Describe el cambio"
```

La app busca actualizaciones al abrirse y al volver a primer plano, las descarga en segundo plano y ofrece reiniciar. Antes de publicar, revisa que `app/.env` tenga `EXPO_PUBLIC_API_URL=https://api.parkeaya.online`, porque `eas update` arma el código en tu computadora.

| Qué cambiaste | Qué haces |
|---|---|
| Pantallas, estilos, textos, lógica de la app | `eas update` (llega solo a los celulares) |
| API, base de datos, asistente | `npx wrangler deploy` en `api/` (la app lo usa al instante) |
| Página web | `npx wrangler deploy` en `web/` |
| Permisos, ícono, nombre, nuevas librerías nativas o versión de Expo | Sube `version` en `app.json`, compila otro APK y súbelo a R2 |

## 11. Correos con Email Service (opcional, plan Paid)

1. Panel: **Email Service**, agrega y verifica tu dominio.
2. En `wrangler.jsonc` descomenta `"send_email": [{ "name": "EMAIL" }]` y pon tu remitente en `EMAIL_FROM`.
3. `npx wrangler deploy`.

Sin este paso, la cola procesa los correos igual y los deja en los logs (`npx wrangler tail`).

## 12. Verificación después de desplegar

| Prueba | Cómo | Resultado esperado |
|---|---|---|
| Salud | `curl https://api.parkeaya.online/health` | `{"ok":true}` |
| Página | Abrir `https://parkeaya.online` y `https://parkeaya.online/descargar/` | Presentación y descarga del APK |
| Búsqueda | Abrir la app: inicio en lista y mapa | Cocheras con precio y espacios |
| Turnstile | Registro con un DNI real | Widget visible y nombres de RENIEC |
| Reserva y pago | Reservar y pagar con tarjeta de prueba de Culqi | Reserva confirmada y cargo en CulqiPanel |
| Concurrencia | `API_URL=https://TU-WORKER-DE-PRUEBAS npm run test:e2e` contra un Worker de pruebas en modo demo | 8 solicitudes, 3 aceptadas |
| Webhook | Reenviar un evento desde CulqiPanel | Respuesta 200 y fila en `webhook_events` |
| Asistente | Preguntar por la cochera más barata | Respuesta con cocheras reales |
| Correos | `npx wrangler tail` mientras reservas | Mensaje de la cola procesado |
| Métricas | Panel: Workers › parkeaya-api › Observability | Latencias y errores por ruta |

## Problemas frecuentes

- **El widget de Turnstile no aparece en la app**: revisa que el hostname del Worker esté en la lista del widget.
- **"Falta CULQI_SECRET_KEY"**: el secreto no se cargó o `PAYMENTS_MODE` está en `culqi` sin llaves.
- **El asistente siempre responde "No pude conectarme"**: revisa que el binding `AI` exista y que el modelo de `AI_MODEL` esté disponible en tu cuenta. Puedes cambiarlo a `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.
- **Expo Go no conecta con el API local**: usa la IP de tu PC (no `localhost`) en `EXPO_PUBLIC_API_URL` y ejecuta `npm run dev` (escucha en `0.0.0.0`).
- **Culqi responde que el banco pide 3DS**: esta versión no implementa la autenticación 3DS; usa otra tarjeta de prueba o Yape.
