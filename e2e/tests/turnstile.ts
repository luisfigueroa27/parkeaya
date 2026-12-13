import type { BrowserContext } from '@playwright/test';

/**
 * Doble de prueba de Cloudflare Turnstile: reemplaza el script del widget por uno que entrega un
 * token de prueba. El Worker local corre con TURNSTILE_BYPASS=true, así que no lo verifica en línea.
 */
export async function fakeTurnstile(context: BrowserContext) {
  await context.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.turnstile={render:function(el,o){setTimeout(function(){o.callback('XXXX.DUMMY.TOKEN.XXXX')},150)}};if(window.onTsLoad)setTimeout(onTsLoad,0);",
    }),
  );
}
