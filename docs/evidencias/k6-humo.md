### Resultado k6: humo

Fecha de ejecución: 14 de diciembre de 2026.

| Métrica | Valor |
|---|---|
| Solicitudes | 67 (2.1/s) |
| Usuarios virtuales máx. | 3 |
| Duración promedio | 167 ms |
| Mediana | 161 ms |
| p90 | 262 ms |
| p95 | 306 ms |
| Máximo | 509 ms |
| Errores HTTP | 0.00 % |
| Checks aprobados | 100.00 % |
| Búsquedas servidas desde caché | 23.08 % |
| p95 búsqueda / detalle / disponibilidad | 232 ms / 267 ms / 394 ms |

| Umbral | Resultado |
|---|---|
| checks: rate>0.99 | cumple |
| http_req_duration: p(95)<800 | cumple |
| t_busqueda: p(95)<800 | cumple |
| http_req_failed: rate<0.01 | cumple |
| t_detalle: p(95)<800 | cumple |
