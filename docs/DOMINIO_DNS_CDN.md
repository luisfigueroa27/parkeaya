# Dominio, DNS y CDN (criterio 10)

## Configuración actual

| Nombre | Qué sirve | Cómo se creó |
|---|---|---|
| `parkeaya.online` | Página de presentación (Worker `parkeaya-web`, Workers Static Assets) | Dominio propio de `web/wrangler.jsonc` |
| `www.parkeaya.online` | La misma página | Dominio propio de `web/wrangler.jsonc` |
| `api.parkeaya.online` | API (Worker `parkeaya-api`) | Dominio propio de `api/wrangler.jsonc` |

Los nameservers del dominio son de Cloudflare, así que Cloudflare es a la vez DNS, proxy, certificado TLS y CDN. Los dominios propios de Workers crean solos el registro DNS (con proxy) y el certificado.

## Qué hace la CDN

| Contenido | Caché | Dónde se define |
|---|---|---|
| Página, capturas y QR | 30 días en navegador, servidos desde la red de Cloudflare | `web/public/_headers` |
| Fuentes | 1 año, inmutable | `web/public/_headers` |
| Fotos de cocheras (R2) | 1 año, inmutable, en la Cache API | `api/src/routes/public.ts` |
| Teselas del mapa | 7 días en la Cache API y en el teléfono | `api/src/routes/tiles.ts` |
| Búsquedas y detalle | 15 s y 30 s en la Cache API | `api/src/lib/cache.ts` (ADR-009) |
| APK | 5 minutos (conserva su nombre al actualizarse) | `api/src/routes/public.ts` |

## Ajustes del panel de Cloudflare (hazlos una vez)

En **dash.cloudflare.com › parkeaya.online**:

1. **SSL/TLS › Overview**: modo **Full (strict)**.
2. **SSL/TLS › Edge Certificates**: activa **Always Use HTTPS**, **Automatic HTTPS Rewrites**, **TLS 1.3** y **Minimum TLS Version = 1.2**. Activa **HSTS** con *Max Age* de 6 meses e *Include subdomains* (no marques *Preload* hasta estar seguro).
3. **DNS › Settings**: **Enable DNSSEC**. Si compraste el dominio en Cloudflare se activa solo; si fue en otro registrador, copia el registro DS que te muestra Cloudflare en ese registrador.
4. **Speed › Optimization**: activa **HTTP/3 (with QUIC)** y **0-RTT** si aparece.
5. **Caching › Tiered Cache**: activa **Smart Tiered Caching** (gratis): los centros de datos piden a uno superior antes de ir al origen.
6. **Rules › Redirect Rules › Create rule** (redirección de `www`):
   - *If*: **Hostname equals** `www.parkeaya.online`
   - *Then*: **Dynamic**, expresión `concat("https://parkeaya.online", http.request.uri.path)`, código **301**, marcar *Preserve query string*.
7. Opcional: **Email › Email Routing** para recibir correos en `soporte@parkeaya.online` y reenviarlos a tu Gmail.

## Verificación

```bash
node scripts/verificar-dominio.mjs > docs/evidencias/verificacion-dominio.md
```

El script revisa nameservers, que cada nombre resuelva, certificados TLS, protocolo, redirección HTTP→HTTPS y de `www`, HSTS, HTTP/3, cabeceras de caché, aciertos de caché en búsquedas y teselas, y que el APK esté publicado. Deja una tabla con *Cumple* o *Revisar* lista para el informe.
