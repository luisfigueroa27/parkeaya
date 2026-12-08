import type { Env } from '../env';
import { HttpError } from '../lib/http';

// Clave secreta de prueba de Cloudflare: aprueba cualquier token. Solo para desarrollo.
const TEST_SECRET = '1x0000000000000000000000000000000AA';

/** Verifica el token de Turnstile en el servidor (Siteverify). */
export async function verifyTurnstile(env: Env, token: string | undefined, ip: string): Promise<void> {
  if (env.TURNSTILE_BYPASS === 'true' && env.ENVIRONMENT !== 'production') return;
  if (!token) throw new HttpError(400, 'turnstile_requerido', 'Completa la verificación de seguridad.');
  const secret = env.TURNSTILE_SECRET_KEY || (env.ENVIRONMENT !== 'production' ? TEST_SECRET : '');
  if (!secret) throw new HttpError(500, 'turnstile_no_configurado', 'Turnstile no está configurado en el servidor.');
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip && ip !== 'local') form.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const data = (await r.json()) as { success: boolean; 'error-codes'?: string[] };
  if (!data.success) {
    throw new HttpError(403, 'turnstile_invalido', 'No pudimos verificar que eres una persona. Inténtalo de nuevo.', data['error-codes']);
  }
}

/** Página mínima con el widget, pensada para cargarse en un WebView o iframe de la app. */
export function turnstilePage(env: Env, theme: string) {
  const site = env.TURNSTILE_SITE_KEY;
  const t = theme === 'dark' ? 'dark' : 'light';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>Verificación</title>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTsLoad&render=explicit" async defer></script>
<style>html,body{margin:0;background:transparent;display:flex;justify-content:center;align-items:center;min-height:70px;font-family:system-ui}</style>
</head><body><div id="ts"></div>
<script>
function send(msg){var s=JSON.stringify(msg);
  if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s)}
  else if(window.parent!==window){window.parent.postMessage(s,'*')}}
function onTsLoad(){turnstile.render('#ts',{sitekey:${JSON.stringify(site)},theme:${JSON.stringify(t)},language:'es',
  callback:function(token){send({type:'turnstile',token:token})},
  'expired-callback':function(){send({type:'turnstile-expired'})},
  'error-callback':function(){send({type:'turnstile-error'})}})}
</script></body></html>`;
}
