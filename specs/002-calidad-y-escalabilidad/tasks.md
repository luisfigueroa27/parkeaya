# Tareas 002: Calidad, rendimiento y entrega continua

Leyenda: `[X]` hecha y verificada · `[ ]` pendiente · `[P]` paralelizable

## Fase 1 · Pruebas automáticas (HU-10)
- [X] T100 Configurar Vitest con `@cloudflare/vitest-plugin` y migraciones de D1 en las pruebas
- [X] T101 [P] Pruebas unitarias: tarifas, comisión, horarios, disponibilidad, tiempo, geo, validaciones, criptografía, teselas
- [X] T102 Pruebas de integración: registro, login, búsqueda, reserva, concurrencia en el Durable Object, pago, cancelación, autorización, webhook, archivos, caché
- [X] T103 Reporte de cobertura (istanbul)
- [X] T104 [P] Jest + jest-expo en la app con pruebas de utilidades y componentes

## Fase 2 · E2E (HU-11)
- [X] T110 Mantener las 28 pruebas E2E del API
- [X] T111 Playwright: flujo completo del conductor en la app (exportación web)
- [X] T112 Playwright: página parkeaya.online

## Fase 3 · Rendimiento (HU-13)
- [X] T120 Caché en el borde para `/sedes` y `/sedes/:id`
- [X] T121 API de sesiones de D1 en rutas de solo lectura
- [X] T122 Revisión de índices con `EXPLAIN QUERY PLAN`
- [X] T123 Scripts k6 (humo, carga, estrés, pico, reservas concurrentes) y reporte; validados en local
- [X] T125 Reducir la latencia de lectura a un solo viaje a D1 por petición (ADR-011): p95 de 1,63 s a 251 ms
- [ ] T124 Ejecutar carga, estrés y pico contra producción y guardar los reportes (carga hecha)
- [ ] T133 Configurar los secretos de GitHub y verificar el primer despliegue automático
- [ ] T143 Ejecutar `scripts/verificar-dominio.mjs` y aplicar los ajustes del panel (verificado 22/23; falta HSTS)

## Fase 4 · Entrega continua (HU-12)
- [X] T130 Workflow `ci.yml`
- [X] T131 Workflow `deploy.yml`
- [X] T132 Workflow `carga.yml` (manual)

## Fase 5 · Dominio y repositorio (HU-14, HU-15)
- [X] T140 Script de verificación de dominio, TLS y CDN
- [X] T141 Esquema exportado, semilla y ER en `api/database/`
- [X] T142 README con insignias de CI y guía de pruebas
