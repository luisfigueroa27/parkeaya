# ADR-002: D1 en lugar de Neon PostgreSQL con PostGIS

**Estado:** aceptada · **Fecha:** 2026-12-07

## Contexto

Neon y PostGIS no forman parte de Cloudflare. La búsqueda de cocheras requiere proximidad geográfica.

## Decisión

Usar D1 (SQLite). La proximidad se resuelve con un prefiltro por caja (índice sobre estado, lat y lng) y la distancia exacta con haversine en el Worker.

## Consecuencias

Para el volumen de una ciudad como Huamanga (decenas o cientos de sedes) la consulta es de milisegundos. Si el volumen creciera a miles de sedes, se puede agregar geohash o Hyperdrive con PostGIS sin cambiar la app. D1 no tiene transacciones interactivas, lo que motiva el ADR 003.
