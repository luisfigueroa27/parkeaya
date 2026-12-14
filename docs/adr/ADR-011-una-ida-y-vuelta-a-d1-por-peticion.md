# ADR-011: Una sola ida y vuelta a D1 por petición de lectura

**Estado:** aceptada · **Fecha:** 2026-12-14 · **Especificación:** 002 (HU-13)

## Contexto

La primera prueba de humo con k6 contra producción (desde Ayacucho) dio p95 de 1,63 s, por encima del umbral de 800 ms, con 0 % de errores. Las respuestas servidas desde la caché tardaban unos 75 ms, así que el tiempo no se iba en el Worker ni en la red hasta Cloudflare, sino en la base de datos.

El Worker corre en el centro de datos de Lima y la base D1 está en otra región. Cada consulta hecha con `await` es un viaje de ida y vuelta de unos 180 ms, y el código las hacía una detrás de otra:

| Ruta | Viajes seguidos antes | Tiempo medido antes |
|---|---|---|
| `GET /sedes` (búsqueda) | 6 (sedes → tarifas → 4 conteos de disponibilidad) | ≈ 1,17 s de media |
| `GET /sedes/:id` (ficha) | 9 (sede → tarifas → fotos → configuración → espacios → 3 de ocupaciones → anfitrión) | ≈ 1,59 s de mediana |
| `GET /sedes/:id/availability` | 5 | ≈ 0,95 s de media |

## Decisión

Agrupar todas las lecturas de una petición en **un solo `db.batch()`**, que D1 ejecuta en un único viaje (`api/src/lib/db.ts`, `batchAll`).

1. Las consultas se construyen como datos (`occupationQueries`, `spacesQuery`, `availabilityNowQueries`, `tiposQuery`) y el cálculo de la disponibilidad es una función pura (`summarizeAvailability`, `toOccupations`, `toNowSummary`) que trabaja sobre las filas ya leídas.
2. **Búsqueda:** tarifas y disponibilidad no esperan la lista de ids; filtran con la misma subconsulta de la búsqueda (`sede_id IN (SELECT id FROM sedes WHERE … ORDER BY id LIMIT 300)`). Sedes, tarifas y los 4 conteos salen en un solo viaje.
3. **Ficha de la cochera:** sede, tarifas, fotos, anfitrión, espacios y ocupaciones de la próxima hora en un solo viaje (`fetchSedeBundle`); la disponibilidad por tipo se calcula en memoria.
4. **Disponibilidad exacta y reservas:** `computeAvailability`, que también usa el Durable Object al reservar o ampliar, hace sus 5 lecturas en un solo viaje.

| Ruta | Viajes ahora |
|---|---|
| `GET /sedes` | 1 |
| `GET /sedes/:id` | 1 |
| `GET /sedes/:id/availability` | 1 |
| Reserva y ampliación (cálculo de cupos en el Durable Object) | 1 |

## Alternativas descartadas

- **Smart Placement** (ejecutar el Worker junto a la base): solo compara centros de datos donde el Worker ya recibió tráfico de varias regiones; con usuarios solo en Perú no tiene con qué decidir. Además, con un solo viaje por petición ya no hay viajes que ahorrar.
- **Desnormalizar la disponibilidad en una tabla o en KV:** añade escrituras extra en cada reserva y riesgo de inconsistencia; la caché de 15–30 s ya cubre las lecturas repetidas.
- **`Promise.all` de consultas sueltas:** reduce la espera, pero cada consulta sigue siendo una petición aparte a D1; `batch` usa una sola.

## Consecuencias

- La latencia sin caché pasa a ser aproximadamente un viaje a D1 más el trabajo del Worker. Medido con k6 contra producción:

  | Prueba | p95 antes | p95 después |
  |---|---|---|
  | Humo (todas las solicitudes) | 1 630 ms | 306 ms |
  | Carga, 50 usuarios: búsqueda | 1 280 ms (humo) | 255 ms |
  | Carga, 50 usuarios: ficha de la cochera | 1 810 ms (humo) | 150 ms |
  | Carga, 50 usuarios: todas las solicitudes | no cumplía | 251 ms, 0 % errores |

  Evidencia: `docs/evidencias/k6-humo.md`, `docs/evidencias/k6-carga.md` y `docs/evidencias/k6-carga.html`.
- `batch` corre las sentencias en una transacción implícita: las lecturas de una petición ven un estado coherente de la base.
- Las pruebas unitarias cubren el cálculo puro (`test/unit/disponibilidad.test.ts`) y las de integración comprueban que búsqueda, ficha y reservas devuelven lo mismo que antes.
