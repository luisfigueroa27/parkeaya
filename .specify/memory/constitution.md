# Constitución de ParkeaYa

Versión 1.2.0 · Enmendada 2026-12-13 · Agrega el principio VIII (calidad verificable y entrega continua)

## Principios

### I. Todo en Cloudflare
El backend, la base de datos, los archivos, la IA, la seguridad anti-bots y las tareas en segundo plano usan servicios de Cloudflare (Workers, D1, R2, KV, Durable Objects, Queues, Workers AI, AI Gateway, Vectorize, Turnstile, Pages). Solo Culqi (pagos) y APIs Perú (RENIEC) son externos porque no tienen equivalente.

### II. Separación de responsabilidades
La app solo presenta datos y captura intenciones. Las reglas de negocio (precios, comisión del 10 %, disponibilidad, cancelaciones, liquidaciones) viven en el Worker. Las rutas no contienen SQL repetido: la lógica de dominio está en `api/src/domain`.

### III. Seguridad por diseño (NO NEGOCIABLE)
- Toda operación sensible se autoriza en el backend por rol y por recurso.
- Secretos solo con `wrangler secret`; nunca en el repositorio ni en la app.
- Los datos de tarjeta solo los ve Culqi.
- Turnstile y rate limiting en registro, login, recuperación, DNI y chat.
- Archivos privados en R2 solo con URL firmada de corta duración.

### IV. Integridad de reservas y pagos (NO NEGOCIABLE)
- Ninguna sede vende más espacios de los que tiene: toda operación que consume capacidad pasa por el Durable Object de la sede.
- Estados explícitos y transiciones con `UPDATE … WHERE status = …`.
- Un cobro por reserva o ampliación (índice único) y webhooks idempotentes.
- El importe siempre lo calcula el backend.

### V. Especificaciones verificables
Cada requisito tiene criterio de aceptación y, cuando es lógica de negocio, una prueba automática: unitaria (`api/test/unit`), de integración (`api/test/integration`) o E2E (`api/test/e2e.mjs`, `e2e/`).

### VI. IA acotada
El asistente solo recomienda y responde; no reserva ni cobra. Los datos que menciona salen del backend. El modelo nunca recibe SQL ni credenciales.

### VII. Revisión humana
El código generado con Claude Code se revisa y se prueba antes de integrarse. No se declara terminada una integración que no se probó con credenciales reales.

### VIII. Calidad verificable y entrega continua
Ningún cambio llega a producción sin pasar la verificación de tipos y las pruebas en GitHub Actions. El despliegue a Cloudflare y la actualización OTA de la app son automáticos desde `main`. El rendimiento se mide con k6 antes de cada entrega.

## Restricciones técnicas
- TypeScript estricto en API y app.
- Horas en UTC (ms) en la base; la presentación usa la hora de Lima (UTC−5).
- Importes en céntimos enteros.
- Interfaz en español peruano, accesible y usable con una mano.

## Gobernanza
Los cambios a esta constitución se registran con su versión y motivo. Los ADR en `docs/adr/` documentan cada decisión que se aparta del informe.
