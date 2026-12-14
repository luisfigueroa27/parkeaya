# ADR-009: Caché de búsquedas en el borde y réplicas de lectura de D1

**Estado:** aceptada · **Fecha:** 2026-12-13 · **Especificación:** 002 (HU-13)

## Contexto

La búsqueda de cocheras (`GET /sedes`) es la ruta más usada: la llama el inicio de la app al abrirse, al cambiar de filtro y cada minuto. Cada llamada hace cinco consultas a D1 (sedes, tarifas, capacidad, reservas y entradas). Con muchos conductores a la vez, todas esas lecturas llegarían a la región primaria de D1.

## Decisión

1. **Caché en el borde con vigencia corta** (`api/src/lib/cache.ts`, `edgeCached`). La respuesta se guarda en la Cache API del centro de datos de Cloudflare: 15 s para búsquedas y 30 s para el detalle de una cochera. La clave se normaliza (coordenadas redondeadas a 3 decimales, unos 110 m, y parámetros ordenados) para que búsquedas vecinas compartan entrada. Anfitriones, operadores y administradores omiten la caché del detalle para ver sus cambios al instante.
2. **Réplicas de lectura de D1** (`readReplica`). Las rutas de solo lectura abren una sesión con `withSession('first-unconstrained')`; la respuesta devuelve `x-d1-bookmark` para que el cliente pueda pedir una lectura al menos tan reciente. Las escrituras y todo lo que consume capacidad sigue yendo por el Durable Object a la primaria.

## Alternativas descartadas

- **KV como caché de búsquedas:** consistencia eventual de hasta 60 s y costo por escritura; la Cache API es gratuita y local al centro de datos.
- **Caché más larga:** la lista mostraría espacios libres desactualizados por minutos.

## Consecuencias

- La lista puede mostrar la disponibilidad con hasta 15 s de atraso. El detalle se corrige en vivo por WebSocket y la reserva siempre se valida en el Durable Object, así que nunca se vende un espacio ocupado.
- Menos filas leídas en D1 (cuota diaria del plan gratuito) y menor latencia.
- La Cache API solo funciona en el dominio propio (`api.parkeaya.online`), no en `*.workers.dev`.
- La copia del borde lleva `public, max-age=15` (o 30), pero al cliente se le responde `no-store` y la vigencia se informa en `x-cache-ttl`. La verificación del dominio mostró que el ajuste **Browser Cache TTL** de la zona (4 h por defecto) convertía `max-age=15` en `max-age=14400`, y un navegador habría mostrado la misma lista durante horas. Las respuestas sin cabecera propia (perfil, reservas, pagos) salen con `private, no-store`.
- La replicación de lectura está en beta y se activa en el panel de D1 (**Settings › Enable Read Replication**); sin activarla, las sesiones funcionan igual contra la primaria.
- Verificado por pruebas de integración (`test/integration/busqueda-y-cache.test.ts`) y por k6 (métrica `cache_hit_busqueda`).
