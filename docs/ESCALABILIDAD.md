# Escalabilidad del frontend, el backend y la base de datos (criterios 8 y 9)

## Backend (Cloudflare Workers)

| Técnica | Cómo escala |
|---|---|
| Worker sin estado | Cada solicitud corre en un *isolate* del centro de datos más cercano; Cloudflare crea los que hagan falta. No hay servidores que dimensionar. |
| Un Durable Object por sede | Las operaciones que consumen capacidad se serializan **por sede**, no globalmente: 100 sedes son 100 coordinadores independientes. |
| Caché en el borde | Búsquedas (15 s), detalle (30 s), teselas (7 días) y fotos (1 año) se responden sin tocar D1 ni R2 (ADR-008, ADR-009). |
| Un viaje a D1 por petición | Búsqueda, ficha, disponibilidad y cálculo de cupos al reservar agrupan sus lecturas en un solo `db.batch()`: antes eran 5 a 9 viajes seguidos de ≈ 180 ms desde Lima (ADR-011). |
| Trabajo en segundo plano | Correos por **Queues** y expiraciones por **Cron** y alarmas: no alargan las respuestas. |
| Protección | **Rate Limiting** en autenticación, DNI y chat; **Turnstile** contra bots. |
| Observabilidad | Latencia y errores por ruta en **Analytics Engine** y Workers Logs. |

## Frontend

| Parte | Cómo escala |
|---|---|
| Página parkeaya.online | Archivos estáticos en la red de Cloudflare con caché larga; no ejecuta código del servidor. |
| App móvil | Cada teléfono ejecuta su copia. La carga hacia el API se controla con TanStack Query (datos frescos 15 s, alineados con la caché del API; refresco de la lista cada 60 s), listas virtualizadas (`FlatList`) y caché de imágenes en disco (`expo-image`). |
| Distribución | El APK se descarga desde R2 y los cambios llegan por EAS Update, sin pasar por el API. |

## Base de datos (D1)

Ver [`api/database/README.md`](../api/database/README.md): índices medidos con 300 000 reservas, réplicas de lectura con la API de sesiones, caché delante de D1 y partición futura por ciudad. Evidencia: [`evidencias/benchmark-indices.txt`](evidencias/benchmark-indices.txt).

## Evidencia de carga (k6)

| Escenario | Dónde | Resultado |
|---|---|---|
| 60 reservas simultáneas para 10 espacios | Local | 10 aceptadas, 50 rechazadas, 0 errores ([k6-local.md](evidencias/k6-local.md)) |
| Humo (2 usuarios, 30 s) | Local | p95 28 ms, 0 % errores |
| Humo, antes de ADR-011 | Producción | p95 1,63 s, 0 % errores: **no cumplía** el umbral de 800 ms |
| Humo, después de ADR-011 | Producción | p95 306 ms, 0 % errores ([k6-humo.md](evidencias/k6-humo.md)) |
| Carga (50 usuarios, 4 min) | Producción | 11 218 solicitudes, 33,8/s, p95 251 ms, máximo 530 ms, 0 % errores, 63,9 % de búsquedas desde la caché ([k6-carga.md](evidencias/k6-carga.md), [reporte HTML](evidencias/k6-carga.html)) |
| Estrés (hasta 150 usuarios) | Producción | Ver `evidencias/k6-estres.md` tras ejecutarlo |
| Pico (200 usuarios en 10 s) | Producción | Ver `evidencias/k6-pico.md` tras ejecutarlo |

## Límites del plan gratuito y cómo crecer

El plan gratuito de Workers admite 100 000 solicitudes al día y D1 admite bases de hasta 500 MB. Para crecer: plan de pago de Workers (sin límite diario), activar la replicación de lectura de D1, y una base D1 por ciudad si una sola base se acerca a su tamaño máximo. El código no cambia para ninguno de los tres pasos, salvo el enrutamiento por ciudad.
