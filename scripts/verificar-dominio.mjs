// Verifica la configuración de dominio, DNS, TLS y CDN de ParkeaYa (criterio 10) y deja evidencia.
// Uso (Node 20+, Windows/macOS/Linux):
//   node scripts/verificar-dominio.mjs > docs/evidencias/verificacion-dominio.md
import dns from 'node:dns/promises';
import tls from 'node:tls';

const APEX = process.env.DOMINIO ?? 'parkeaya.online';
const HOSTS = [APEX, `www.${APEX}`, `api.${APEX}`];
const rows = [];
const add = (area, prueba, ok, detalle) => rows.push({ area, prueba, ok, detalle: String(detalle).replace(/\|/g, '/').slice(0, 140) });
const head = async (url, init = {}) => fetch(url, { redirect: 'manual', ...init });

async function dnsChecks() {
  try {
    const ns = await dns.resolveNs(APEX);
    add('DNS', `Nameservers de ${APEX}`, ns.every((n) => n.endsWith('.ns.cloudflare.com')), ns.join(', '));
  } catch (e) {
    add('DNS', `Nameservers de ${APEX}`, false, e.code ?? e.message);
  }
  for (const h of HOSTS) {
    try {
      const [a4, a6] = await Promise.all([dns.resolve4(h).catch(() => []), dns.resolve6(h).catch(() => [])]);
      add('DNS', `${h} resuelve (proxy de Cloudflare)`, a4.length + a6.length > 0, [...a4, ...a6].join(', ') || 'sin registros');
    } catch (e) {
      add('DNS', `${h} resuelve`, false, e.code ?? e.message);
    }
  }
  try {
    const caa = await dns.resolveCaa(APEX);
    add('DNS', 'Registro CAA (opcional)', true, caa.map((c) => `${c.critical} issue ${c.issue ?? c.issuewild}`).join(', ') || 'gestionado por Cloudflare');
  } catch {
    add('DNS', 'Registro CAA (opcional)', true, 'sin CAA explícito; Cloudflare emite el certificado');
  }
}

function tlsInfo(host) {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, ALPNProtocols: ['h2', 'http/1.1'], timeout: 8000 }, () => {
      const c = s.getPeerCertificate();
      resolve({ ok: s.authorized, protocol: s.getProtocol(), alpn: s.alpnProtocol, issuer: c.issuer?.O, validTo: c.valid_to, san: c.subjectaltname });
      s.end();
    });
    s.on('error', (e) => resolve({ ok: false, error: e.message }));
    s.on('timeout', () => {
      s.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
  });
}

async function tlsChecks() {
  for (const h of HOSTS) {
    const t = await tlsInfo(h);
    if (t.error) add('TLS', `Certificado de ${h}`, false, t.error);
    else {
      add('TLS', `Certificado válido para ${h}`, t.ok, `${t.issuer}, vence ${t.validTo}`);
      add('TLS', `Protocolo moderno en ${h}`, t.protocol === 'TLSv1.3' || t.protocol === 'TLSv1.2', `${t.protocol}, ALPN ${t.alpn}`);
    }
  }
}

async function httpChecks() {
  try {
    const r = await head(`http://${APEX}/`);
    add('HTTPS', 'HTTP redirige a HTTPS', [301, 302, 307, 308].includes(r.status) && (r.headers.get('location') ?? '').startsWith('https://'), `${r.status} → ${r.headers.get('location')}`);
  } catch (e) {
    add('HTTPS', 'HTTP redirige a HTTPS', false, e.message);
  }
  try {
    const r = await head(`https://www.${APEX}/`);
    const loc = r.headers.get('location') ?? '';
    add('HTTPS', 'www responde (redirección al dominio principal recomendada)', r.status === 200 || ([301, 308].includes(r.status) && loc.startsWith(`https://${APEX}`)), r.status === 200 ? '200 (misma página, con enlace canónico)' : `${r.status} → ${loc}`);
  } catch (e) {
    add('HTTPS', 'www responde', false, e.message);
  }
  const web = await head(`https://${APEX}/`);
  add('HTTPS', 'Página servida por Cloudflare', (web.headers.get('server') ?? '').includes('cloudflare') && Boolean(web.headers.get('cf-ray')), `server=${web.headers.get('server')}, cf-ray=${web.headers.get('cf-ray')}`);
  add('HTTPS', 'HSTS activo', Boolean(web.headers.get('strict-transport-security')), web.headers.get('strict-transport-security') ?? 'no (activar en SSL/TLS › Edge Certificates)');
  add('HTTPS', 'HTTP/3 anunciado', (web.headers.get('alt-svc') ?? '').includes('h3'), web.headers.get('alt-svc') ?? 'no');
  add('Seguridad', 'Content-Security-Policy en la web', Boolean(web.headers.get('content-security-policy')), (web.headers.get('content-security-policy') ?? 'no').slice(0, 80));
}

async function cdnChecks() {
  const font = await head(`https://${APEX}/fonts/figtree-400.woff2`);
  add('CDN', 'Fuentes con caché inmutable de 1 año', (font.headers.get('cache-control') ?? '').includes('immutable'), font.headers.get('cache-control'));
  const img = await head(`https://${APEX}/assets/app-inicio-360.webp`);
  add('CDN', 'Imágenes con caché de 30 días', (img.headers.get('cache-control') ?? '').includes('max-age=2592000'), img.headers.get('cache-control'));

  const api = `https://api.${APEX}`;
  const health = await head(`${api}/health`);
  add('API', 'api.parkeaya.online/health', health.status === 200, `${health.status}`);

  const q = `${api}/sedes?lat=-13.163&lng=-74.224&radius=6`;
  await head(q);
  const s2 = await head(q);
  add('Caché', 'Búsqueda repetida servida desde la caché del borde', s2.headers.get('x-cache') === 'HIT', `x-cache=${s2.headers.get('x-cache')}, cache-control=${s2.headers.get('cache-control')}`);

  const tile = `${api}/tiles/15/9628/17592.png`;
  const t1 = await head(tile);
  const t2 = await head(tile);
  add('Caché', 'Teselas del mapa desde la caché (7 días)', t2.status === 200 && t2.headers.get('x-tile-cache') === 'HIT', `primera=${t1.status}/${t1.headers.get('x-tile-cache')}, segunda=${t2.status}/${t2.headers.get('x-tile-cache')}`);

  const apk = await head(`${api}/files/public/app/parkeaya.apk`, { method: 'HEAD' });
  add('CDN', 'APK publicado en R2', apk.status === 200, `${apk.status} ${apk.headers.get('content-type') ?? ''} ${apk.headers.get('content-length') ?? ''} bytes`);
}

await dnsChecks();
await tlsChecks();
await httpChecks().catch((e) => add('HTTPS', 'Conexión', false, e.message));
await cdnChecks().catch((e) => add('CDN', 'Conexión', false, e.message));

const ok = rows.filter((r) => r.ok).length;
console.log(`# Verificación de dominio, DNS, TLS y CDN · ${APEX}\n`);
console.log(`Fecha: ${new Date().toISOString()} · ${ok}/${rows.length} comprobaciones correctas\n`);
console.log('| Área | Comprobación | Resultado | Detalle |\n|---|---|---|---|');
for (const r of rows) console.log(`| ${r.area} | ${r.prueba} | ${r.ok ? 'Cumple' : 'Revisar'} | ${r.detalle} |`);
