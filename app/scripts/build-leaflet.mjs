// Incrusta Leaflet (JS y CSS) como texto para el mapa del WebView/iframe:
// así el mapa no depende de un CDN externo. Se ejecuta en "postinstall".
import { readFileSync, writeFileSync } from 'node:fs';
const js = readFileSync(new URL('../node_modules/leaflet/dist/leaflet.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../node_modules/leaflet/dist/leaflet.css', import.meta.url), 'utf8');
writeFileSync(
  new URL('../src/components/map/leafletAssets.ts', import.meta.url),
  `// Generado por scripts/build-leaflet.mjs (Leaflet 1.9.4, licencia BSD-2). No editar.\nexport const LEAFLET_JS = ${JSON.stringify(js)};\nexport const LEAFLET_CSS = ${JSON.stringify(css)};\n`,
);
console.log('leafletAssets.ts generado');
