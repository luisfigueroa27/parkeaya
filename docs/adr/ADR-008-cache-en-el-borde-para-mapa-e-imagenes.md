# ADR-008: Teselas del mapa e imágenes con caché en el borde de Cloudflare

**Estado:** aceptada · **Fecha:** 2026-12-08

## Contexto

En diciembre de 2026 las teselas raster de CARTO empezaron a exigir una llave (sin ella llegan con la marca de agua "API KEY REQUIRED"). Poner la llave dentro de la app la expone a cualquiera que abra el APK. Además, cada vista del mapa pide entre 20 y 40 teselas y cada foto de cochera leía R2 en cada solicitud.

## Decisión

1. **Proxy de teselas en el Worker** (`GET /tiles/{z}/{x}/{y}.png`, `api/src/routes/tiles.ts`). El Worker agrega la llave secreta `CARTO_API_KEY`, guarda cada tesela 7 días en la **Cache API** de Cloudflare y responde con `Cache-Control` de 7 días, así el WebView también la guarda en el teléfono. Solo atiende la región de Ayacucho desde el zoom 9 para que nadie use nuestra cuota en otras ciudades. El proveedor se cambia con la variable `TILE_UPSTREAM`.
2. **Fotos públicas inmutables.** Como cada foto se guarda en R2 con un nombre único (UUID), `/files/public/...` responde con `max-age=31536000, immutable` y se sirve desde la Cache API sin leer R2. El APK (`public/app/`) usa caché de 5 minutos porque conserva su nombre al actualizarse.
3. **Caché en la app con expo-image.** Fotos públicas en memoria y disco; comprobantes privados solo en memoria. La clave de caché ignora la firma de la URL, que cambia cada 10 minutos.

## Consecuencias

El mapa carga desde el centro de datos de Cloudflare más cercano y CARTO recibe solo la primera solicitud de cada tesela por semana, muy por debajo del millón de solicitudes gratis al mes. La llave nunca sale del servidor. La Cache API solo funciona en el dominio propio (`api.parkeaya.online`); en `*.workers.dev` el mapa funciona, pero sin caché del lado del servidor. Las teselas servidas desde la caché no se registran en Analytics Engine para no gastar la cuota de métricas.
