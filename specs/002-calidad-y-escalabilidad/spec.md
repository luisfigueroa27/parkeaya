# Especificación 002: Calidad, rendimiento y entrega continua

Rama: `002-calidad-y-escalabilidad` · Fecha: 2026-12-13 · Estado: implementada (pendientes T124, T133, T143)
Origen: criterios de evaluación del proyecto final (Arquitectura de Software, IS-488).

## Contexto

La versión 1.0 (especificación 001) cubre los 100 requisitos funcionales y se verificó con 28 pruebas de extremo a extremo ejecutadas a mano. Para operar en producción y sustentar la arquitectura hacen falta pruebas automáticas en cada cambio, despliegue automático, evidencia de rendimiento bajo carga y una configuración de dominio, CDN y caché documentada.

## Historias de usuario

### HU-10 · Cambios sin romper lo que funciona (P1, equipo)
Como desarrollador quiero que cada cambio ejecute pruebas automáticas para detectar errores antes de publicarlos.

- **CA-10.1** Las reglas de negocio puras (tarifas, comisión, disponibilidad, horarios, validaciones, criptografía, teselas) tienen pruebas unitarias.
- **CA-10.2** Los flujos del API se prueban integrados con D1, KV, R2 y el Durable Object reales del runtime de Workers (Miniflare), sin servicios externos.
- **CA-10.3** La app tiene pruebas unitarias de sus utilidades y componentes.
- **CA-10.4** Se genera un reporte de cobertura del API.

### HU-11 · El flujo completo funciona de punta a punta (P1)
- **CA-11.1** Las 28 pruebas E2E del API siguen pasando.
- **CA-11.2** Una prueba E2E con navegador recorre la app: inicio con cocheras, detalle, inicio de sesión, reserva, pago de prueba y código de reserva.
- **CA-11.3** Una prueba E2E verifica la página parkeaya.online: portada, botón de descarga y página 404.

### HU-12 · Entrega continua (P1, equipo)
- **CA-12.1** Cada push y pull request ejecuta en GitHub Actions: verificación de tipos, pruebas unitarias, de integración y E2E.
- **CA-12.2** Un push a `main` con las pruebas en verde aplica las migraciones de D1, despliega el API y la web, y publica una actualización OTA de la app.
- **CA-12.3** Ningún secreto se guarda en el repositorio; los despliegues usan secretos de GitHub.

### HU-13 · Respuesta rápida con muchos usuarios (P1)
- **CA-13.1** Las búsquedas públicas y el detalle de cocheras se sirven desde la caché del borde con vigencia corta, sin perder la disponibilidad en vivo del detalle (WebSocket).
- **CA-13.2** Las lecturas de D1 pueden atenderse desde réplicas de lectura (API de sesiones) sin romper la consistencia de las escrituras.
- **CA-13.3** Las consultas frecuentes usan índices (verificado con `EXPLAIN QUERY PLAN`).
- **CA-13.4** Con 50 usuarios virtuales concurrentes durante 4 minutos, el p95 de las rutas públicas es menor a 800 ms y la tasa de error menor a 1 % (k6).

### HU-14 · Dominio, DNS y CDN configurados (P2)
- **CA-14.1** `parkeaya.online`, `www.parkeaya.online` y `api.parkeaya.online` responden por HTTPS con certificado válido.
- **CA-14.2** Los archivos estáticos y las teselas muestran aciertos de caché (`cf-cache-status` o `x-tile-cache: HIT`).
- **CA-14.3** Un script verifica DNS, TLS, redirecciones y cabeceras de caché y deja evidencia.

### HU-15 · Código y base de datos versionados (P2)
- **CA-15.1** El repositorio contiene migraciones, esquema completo exportado, datos de demostración y el diagrama entidad-relación.

## Fuera de alcance
- Pruebas de carga sobre rutas que escriben en producción (reservas y pagos); se prueban en local.
- Pruebas E2E en un dispositivo Android físico dentro de CI.

## Requisitos no funcionales relacionados
RNF-02 Rendimiento · RNF-03 Disponibilidad · RNF-04 Integridad · RNF-07 Mantenibilidad.
