# Verificación de dominio, DNS, TLS y CDN · parkeaya.online

Fecha: 2026-12-13T22:47:41.952Z · 22/23 comprobaciones correctas

| Área | Comprobación | Resultado | Detalle |
|---|---|---|---|
| DNS | Nameservers de parkeaya.online | Cumple | zainab.ns.cloudflare.com, cosmin.ns.cloudflare.com |
| DNS | parkeaya.online resuelve (proxy de Cloudflare) | Cumple | 172.67.206.90, 104.21.15.169, 2606:4700:3035::6815:fa9, 2606:4700:3035::ac43:ce5a |
| DNS | www.parkeaya.online resuelve (proxy de Cloudflare) | Cumple | 104.21.15.169, 172.67.206.90, 2606:4700:3035::ac43:ce5a, 2606:4700:3035::6815:fa9 |
| DNS | api.parkeaya.online resuelve (proxy de Cloudflare) | Cumple | 172.67.206.90, 104.21.15.169, 2606:4700:3035::6815:fa9, 2606:4700:3035::ac43:ce5a |
| DNS | Registro CAA (opcional) | Cumple | sin CAA explícito; Cloudflare emite el certificado |
| TLS | Certificado válido para parkeaya.online | Cumple | Google Trust Services, vence Mar  8 05:16:37 2027 GMT |
| TLS | Protocolo moderno en parkeaya.online | Cumple | TLSv1.3, ALPN h2 |
| TLS | Certificado válido para www.parkeaya.online | Cumple | Google Trust Services, vence Mar  8 05:16:37 2027 GMT |
| TLS | Protocolo moderno en www.parkeaya.online | Cumple | TLSv1.3, ALPN h2 |
| TLS | Certificado válido para api.parkeaya.online | Cumple | Google Trust Services, vence Mar  8 05:12:06 2027 GMT |
| TLS | Protocolo moderno en api.parkeaya.online | Cumple | TLSv1.3, ALPN h2 |
| HTTPS | HTTP redirige a HTTPS | Cumple | 301 → https://parkeaya.online/ |
| HTTPS | www responde (redirección al dominio principal recomendada) | Cumple | 200 (misma página, con enlace canónico) |
| HTTPS | Página servida por Cloudflare | Cumple | server=cloudflare, cf-ray=a698830119198bbf-EZE |
| HTTPS | HSTS activo | Revisar | no (activar en SSL/TLS › Edge Certificates) |
| HTTPS | HTTP/3 anunciado | Cumple | h3=":443"; ma=86400 |
| Seguridad | Content-Security-Policy en la web | Cumple | default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; f |
| CDN | Fuentes con caché inmutable de 1 año | Cumple | public, max-age=31536000, immutable |
| CDN | Imágenes con caché de 30 días | Cumple | public, max-age=2592000, stale-while-revalidate=604800 |
| API | api.parkeaya.online/health | Cumple | 200 |
| Caché | Búsqueda repetida servida desde la caché del borde | Cumple | x-cache=HIT, cache-control=public, max-age=14400 |
| Caché | Teselas del mapa desde la caché (7 días) | Cumple | primera=200/MISS, segunda=200/HIT |
| CDN | APK publicado en R2 | Cumple | 200 application/vnd.android.package-archive  bytes |
