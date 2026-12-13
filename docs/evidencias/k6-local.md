# k6 en local (Worker con D1 local, 2026-12-13)

Ejecución de validación de los scripts antes de correrlos contra producción.

### Resultado k6: reservas-local

| Métrica | Valor |
|---|---|
| Solicitudes | 123 (103.0/s) |
| Usuarios virtuales máx. | 60 |
| Duración promedio | 272 ms |
| Mediana | 26 ms |
| p90 | 559 ms |
| p95 | 559 ms |
| Máximo | 560 ms |
| Errores HTTP | 0.00 % |
| Checks aprobados | 100.00 % |
| Reservas aceptadas / sin espacio | 10 / 50 |

| Umbral | Resultado |
|---|---|
| reservas_sin_espacio: count==50 | cumple |
| reservas_aceptadas: count==10 | cumple |
| http_req_failed: rate==0 | cumple |
| checks: rate==1 | cumple |

### Resultado k6: humo-local

| Métrica | Valor |
|---|---|
| Solicitudes | 75 (2.2/s) |
| Usuarios virtuales máx. | 3 |
| Duración promedio | 11 ms |
| Mediana | 7 ms |
| p90 | 23 ms |
| p95 | 28 ms |
| Máximo | 45 ms |
| Errores HTTP | 0.00 % |
| Checks aprobados | 100.00 % |
| Búsquedas servidas desde caché | 13.33 % |
| p95 búsqueda / detalle / disponibilidad | 45 ms / 31 ms / 14 ms |

| Umbral | Resultado |
|---|---|
| http_req_failed: rate<0.01 | cumple |
| t_busqueda: p(95)<800 | cumple |
| t_detalle: p(95)<800 | cumple |
| checks: rate>0.99 | cumple |
| http_req_duration: p(95)<800 | cumple |
