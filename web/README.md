# Página de presentación de ParkeaYa

Sitio estático en `parkeaya.online` que presenta la app e invita a descargar el APK para Android. Se publica con **Workers Static Assets** (sin código de servidor).

```bash
npm install
npm run dev          # http://localhost:8788
npx wrangler deploy  # publica en parkeaya.online y www.parkeaya.online
```

| Archivo | Para qué |
|---|---|
| `public/index.html` | Página principal |
| `public/descargar/index.html` | Página de descarga (en Android baja el APK sola) |
| `public/config.js` | URL del API y del APK |
| `public/main.js` | Año del pie y contador en vivo de cocheras (se oculta si el API no responde) |
| `public/_headers` | Cabeceras de seguridad (CSP) y caché |
| `public/assets/` | Capturas reales de la app, QR e imagen para redes |

El APK se guarda en R2 (`parkeaya-files/public/app/parkeaya.apk`) y lo sirve el API. Los pasos están en `docs/DESPLIEGUE_CLOUDFLARE.md`, sección 9 y 10.
