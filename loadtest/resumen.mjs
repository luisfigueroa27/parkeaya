// Convierte el resumen JSON de k6 (--summary-export) en una tabla Markdown para el informe.
// Uso: node resumen.mjs resultados/carga.json ../docs/evidencias/k6-carga.md
// Con un segundo argumento escribe el archivo en UTF-8 (en PowerShell, `| Out-File` estropea las tildes).
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const [file, out] = process.argv.slice(2);
if (!file) {
  console.error('Uso: node resumen.mjs resultados/<escenario>.json [salida.md]');
  process.exit(1);
}
const s = JSON.parse(readFileSync(file, 'utf8'));
const escenario = basename(file.replace(/\\/g, '/'), '.json');
const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' }).format(statSync(file).mtime);
const m = s.metrics;
const ms = (x) => (x === undefined ? '—' : `${Number(x).toFixed(0)} ms`);
const pct = (x) => (x === undefined ? '—' : `${(x * 100).toFixed(2)} %`);
const d = m.http_req_duration ?? {};
const lines = [
  `### Resultado k6: ${escenario}`,
  '',
  `Fecha de ejecución: ${fecha}.`,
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
const md = lines.join('\n') + '\n';
if (out) {
  writeFileSync(out, md, 'utf8');
  console.log(`Guardado en ${out}`);
} else {
  process.stdout.write(md);
}
