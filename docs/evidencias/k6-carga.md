### Resultado k6: carga

Fecha de ejecución: 14 de diciembre de 2026.

| Métrica | Valor |
|---|---|
| Solicitudes | 11218 (33.8/s) |
| Usuarios virtuales máx. | 55 |
| Duración promedio | 138 ms |
| Mediana | 112 ms |
| p90 | 242 ms |
| p95 | 251 ms |
| Máximo | 530 ms |
| Errores HTTP | 0.00 % |
| Checks aprobados | 100.00 % |
| Búsquedas servidas desde caché | 63.89 % |
| p95 búsqueda / detalle / disponibilidad | 255 ms / 150 ms / 247 ms |

| Umbral | Resultado |
|---|---|
| checks: rate>0.99 | cumple |
| http_req_duration: p(95)<800 | cumple |
| t_detalle: p(95)<800 | cumple |
| http_req_failed: rate<0.01 | cumple |
| t_busqueda: p(95)<800 | cumple |
