// Convierte el resumen JSON de k6 (--summary-export) en una tabla Markdown para el informe.
// Uso: node resumen.mjs resultados/carga.json
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const s = JSON.parse(readFileSync(file, 'utf8'));
const m = s.metrics;
const ms = (x) => (x === undefined ? '—' : `${Number(x).toFixed(0)} ms`);
const pct = (x) => (x === undefined ? '—' : `${(x * 100).toFixed(2)} %`);
const d = m.http_req_duration ?? {};
const lines = [
  `### Resultado k6: ${file.split('/').pop().replace('.json', '')}`,
  '',
  '| Métrica | Valor |',
  '|---|---|',
  `| Solicitudes | ${m.http_reqs?.count ?? '—'} (${(m.http_reqs?.rate ?? 0).toFixed(1)}/s) |`,
  `| Usuarios virtuales máx. | ${m.vus_max?.max ?? m.vus_max?.value ?? '—'} |`,
  `| Duración promedio | ${ms(d.avg)} |`,
  `| Mediana | ${ms(d.med)} |`,
  `| p90 | ${ms(d['p(90)'])} |`,
  `| p95 | ${ms(d['p(95)'])} |`,
  `| Máximo | ${ms(d.max)} |`,
  `| Errores HTTP | ${pct(m.http_req_failed?.value)} |`,
  `| Checks aprobados | ${pct(m.checks?.value)} |`,
  m.cache_hit_busqueda ? `| Búsquedas servidas desde caché | ${pct(m.cache_hit_busqueda.value)} |` : null,
  m.t_busqueda ? `| p95 búsqueda / detalle / disponibilidad | ${ms(m.t_busqueda['p(95)'])} / ${ms(m.t_detalle?.['p(95)'])} / ${ms(m.t_disponibilidad?.['p(95)'])} |` : null,
  m.reservas_aceptadas ? `| Reservas aceptadas / sin espacio | ${m.reservas_aceptadas.count} / ${m.reservas_sin_espacio?.count ?? 0} |` : null,
  '',
  '| Umbral | Resultado |',
  '|---|---|',
  ...Object.entries(m).flatMap(([name, v]) =>
    Object.entries(v.thresholds ?? {}).map(([t, failed]) => `| ${name}: ${t} | ${failed ? 'NO CUMPLE' : 'cumple'} |`),
  ),
].filter((x) => x !== null);
console.log(lines.join('\n'));
