# Cumplimiento de los criterios de evaluación

| N.° | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Identificación del problema y requerimientos | Informe | Informe final, capítulos 1 y 2; `specs/001-…/spec.md` |
| 2 | Análisis y diseño del sistema | Informe | Informe final (casos de uso, modelo de dominio, secuencias); `docs/ARQUITECTURA.md` |
| 3 | Arquitectura de bajo y alto nivel | Hecho | Informe, capítulos 4 y 5; `docs/ARQUITECTURA.md`; ADR-001 a ADR-012 |
| 4 | Desarrollo basado en SDD | Hecho | `.specify/memory/constitution.md` (v1.2), `specs/001-…`, `specs/002-calidad-y-escalabilidad`, `specs/003-ajustes-operacion-y-pagos` y `specs/004-notificaciones-push` (spec → plan → tareas) |
| 5 | Pruebas unitarias e integración | Hecho | API: 93 pruebas Vitest en `workerd`, 71 % de líneas ([evidencia](evidencias/pruebas-unitarias-integracion-api.txt)); app: 21 pruebas Jest ([evidencia](evidencias/pruebas-app-jest.txt)) |
| 6 | Pruebas End to End | Hecho | 28 E2E del API ([evidencia](evidencias/pruebas-e2e.txt)) y 8 E2E con Playwright, incluido el flujo de reserva y pago en la app ([evidencia](evidencias/pruebas-e2e-playwright.txt)) |
| 7 | Interfaz y experiencia de usuario | Hecho | Prototipos en el informe; identidad propia; prueba de accesibilidad de la tarjeta de cochera |
| 8 | Escalabilidad del frontend y backend | Hecho | [`ESCALABILIDAD.md`](ESCALABILIDAD.md); ADR-011 (de 1,63 s a 251 ms de p95); k6 |
| 9 | Escalabilidad de base de datos | Hecho | [`api/database/README.md`](../api/database/README.md); [benchmark de índices](evidencias/benchmark-indices.txt); réplicas de lectura |
| 10 | Dominio, subdominio, DNS y CDN | Hecho, falta activar HSTS | [`DOMINIO_DNS_CDN.md`](DOMINIO_DNS_CDN.md); [verificación: 22 de 23](evidencias/verificacion-dominio.md) |
| 11 | Implementación de caché | Hecho | ADR-008 y ADR-009; pruebas de integración de caché; 63,9 % de búsquedas servidas desde la caché en la prueba de carga |
| 12 | CI/CD | Hecho, faltan secretos | [`CI_CD.md`](CI_CD.md); `.github/workflows/ci-cd.yml` |
| 13 | Pruebas de carga k6 | Carga en producción hecha; faltan estrés y pico | [`loadtest/`](../loadtest/README.md); [humo](evidencias/k6-humo.md), [carga](evidencias/k6-carga.md) y [local](evidencias/k6-local.md) |
| 14 | Código fuente y base de datos en GitHub | Hecho | github.com/luisfigueroa27/parkeaya; `api/migrations`, `api/database/` |
| 15 | Informe final | Pendiente de actualizar | `docs/entregables/` |
| 16 | Presentación y dominio del tema | Pendiente de actualizar | `docs/entregables/` |
