import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Env } from '../env';
import { verifyToken } from '../lib/auth';
import { safeEqual } from '../lib/crypto';
import { first, now, run } from '../lib/db';
import { HttpError, badRequest, unauthorized } from '../lib/http';
import { formatSoles } from '../lib/money';
import { formatLima } from '../lib/time';
import { body, zEmail } from '../lib/validate';
import { createCharge, createOrder, createRefund, getCharge } from '../integrations/culqi';
import { confirmPayment, loadTarget, lockForPayment, recordFailedPayment, releaseLock } from '../domain/payments';

export const payments = new Hono<AppEnv>();

interface PayTicket {
  sub: string;
  rid: string;
  eid: string | null;
}

async function readTicket(env: Env, t: string | undefined) {
  if (!t) throw unauthorized('Falta el enlace de pago.');
  const p = await verifyToken<PayTicket & Record<string, unknown>>(env, t, 'pay');
  if (!p) throw new HttpError(410, 'enlace_vencido', 'El enlace de pago venció. Vuelve a la app.');
  return p;
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

// Página de pago alojada en el Worker. La app la abre en un WebView; los datos de la
// tarjeta se ingresan en el formulario de Culqi y nunca pasan por ParkeaYa.
payments.get('/pay/checkout', async (c) => {
  const ticket = c.req.query('t');
  let p: PayTicket;
  try {
    p = await readTicket(c.env, ticket);
  } catch (e) {
    return c.html(simplePage('Enlace vencido', (e as Error).message), 410);
  }
  const target = await loadTarget(c.env, p.rid, p.eid);
  const r = target.reservation;
  if (r.driver_id !== p.sub) return c.html(simplePage('Enlace inválido', 'Este pago no corresponde a tu cuenta.'), 403);
  const sede = await first<{ name: string; address: string }>(c.env.DB, 'SELECT name, address FROM sedes WHERE id = ?', r.sede_id);
  const user = await first<{ email: string; nombres: string; apellido_paterno: string; phone: string | null }>(
    c.env.DB,
    'SELECT email, nombres, apellido_paterno, phone FROM users WHERE id = ?',
    p.sub,
  );
  const holdExpiresAt = target.extension ? target.extension.hold_expires_at : r.hold_expires_at ?? 0;
  const pending = target.extension ? target.extension.status === 'pendiente_pago' : r.status === 'pendiente_pago';
  if (!pending || holdExpiresAt <= now()) {
    const paid = target.extension ? target.extension.status === 'pagada' : ['confirmada', 'en_curso'].includes(r.status);
    return c.html(simplePage(paid ? 'Pago registrado' : 'Retención vencida', paid ? 'Este pago ya fue confirmado.' : 'Pasaron los 5 minutos de retención. Vuelve a la app para reservar otra vez.', paid ? { type: 'paid', reservationId: r.id } : { type: 'expired' }));
  }
  const title = target.extension ? `Ampliación de ${target.extension.hours} h` : `Reserva ${r.code}`;
  const when = target.extension ? `Hasta ${formatLima(target.extension.new_end_at)}` : `${formatLima(r.start_at)} → ${formatLima(r.end_at, false)}`;
  const demo = c.env.PAYMENTS_MODE === 'demo';
  const cfg = {
    ticket,
    amount: target.amountCents,
    email: user?.email ?? '',
    firstName: user?.nombres ?? '',
    lastName: user?.apellido_paterno ?? '',
    publicKey: c.env.CULQI_PUBLIC_KEY,
    title: `ParkeaYa · ${title}`,
    holdExpiresAt,
    reservationId: r.id,
    demo,
  };
  return c.html(`<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>Pago · ParkeaYa</title>
${demo ? '' : '<script src="https://js.culqi.com/checkout-js"></script>'}
<style>
*{box-sizing:border-box}body{margin:0;background:#F1F2F6;color:#161A33;font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:460px;margin:0 auto;padding:18px 16px 32px}
.brand{font-weight:800;font-size:18px;letter-spacing:-.3px;color:#1C2470;display:flex;align-items:center;gap:8px}.brand i{display:inline-flex;width:26px;height:26px;border-radius:8px;background:#1C2470;color:#fff;font-style:normal;align-items:center;justify-content:center;font-size:16px}.brand i b{color:#F4B400}
.card{background:#fff;border-radius:22px;padding:18px;margin-top:14px;box-shadow:0 1px 0 rgba(18,20,23,.06)}
.ticket{background:#1C2470;color:#fff;border-radius:22px;padding:18px;margin-top:14px;position:relative;overflow:hidden}
.ticket:after{content:"";position:absolute;right:-20px;top:-20px;width:110px;height:110px;border-radius:50%;background:#F4B400;opacity:.16}
.muted{color:#5E6378;font-size:13px}.ticket .muted{color:#C9CCE6}
.amount{font-size:34px;font-weight:800;letter-spacing:-1px;margin:6px 0 2px}
.row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px dashed #E2E4EC}.row:first-child{border-top:0}
.btn{display:block;width:100%;border:0;border-radius:16px;padding:16px;font-size:16px;font-weight:700;background:#C8235F;color:#fff;margin-top:16px;cursor:pointer}
.btn:disabled{opacity:.55}.btn.ghost{background:transparent;color:#161A33;border:1.5px solid #E2E4EC}
.timer{display:inline-flex;align-items:center;gap:6px;background:#FBE8EF;color:#C8235F;border-radius:999px;padding:6px 10px;font-weight:700;font-size:13px}
.msg{display:none;margin-top:14px;padding:12px 14px;border-radius:14px;font-size:14px}.msg.err{display:block;background:#FDECEC;color:#B42318}.msg.ok{display:block;background:#E8F7EE;color:#067647}.msg.info{display:block;background:#E9EBF7;color:#1C2470}
.lock{display:flex;gap:8px;align-items:center;justify-content:center;margin-top:14px;color:#5E6378;font-size:12px}
.badge{display:inline-block;background:#FFE8A3;color:#7A4D00;border-radius:8px;padding:3px 8px;font-size:12px;font-weight:700}
</style></head><body><div class="wrap">
<div class="brand"><i>P<b>.</b></i>ParkeaYa</div>
<div class="ticket"><div class="muted">${esc(title)}</div><div class="amount">${formatSoles(target.amountCents)}</div>
<div class="muted">${esc(sede?.name ?? '')}</div></div>
<div class="card">
<div class="row"><span class="muted">Horario</span><b>${esc(when)}</b></div>
<div class="row"><span class="muted">Placa</span><b>${esc(r.plate)}</b></div>
<div class="row"><span class="muted">Retención</span><span class="timer" id="timer">05:00</span></div>
${demo ? '<div class="row"><span class="muted">Modo</span><span class="badge">DEMO · sin cobro real</span></div>' : ''}
</div>
<button class="btn" id="pay">${demo ? 'Simular pago aprobado' : 'Pagar ' + formatSoles(target.amountCents)}</button>
<button class="btn ghost" id="cancel">Volver a la app</button>
<div class="msg" id="msg"></div>
<div class="lock">🔒 ${demo ? 'Modo demostración: no se realiza ningún cargo.' : 'Pago procesado por Culqi. ParkeaYa no ve ni guarda los datos de tu tarjeta.'}</div>
</div>
<script>
var CFG=${JSON.stringify(cfg).replace(/</g, '\\u003c')};
function send(m){var s=JSON.stringify(m);if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s)}else if(window.parent!==window){window.parent.postMessage(s,'*')}else if(window.opener){window.opener.postMessage(s,'*')}}
var msg=document.getElementById('msg'),btn=document.getElementById('pay');
function show(t,ok){msg.className='msg '+(ok===true?'ok':ok==='info'?'info':'err');msg.textContent=t}
function tick(){var s=Math.max(0,Math.floor((CFG.holdExpiresAt-Date.now())/1000));document.getElementById('timer').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');if(s<=0){btn.disabled=true;show('La retención venció. Vuelve a la app para reservar otra vez.');send({type:'expired'});clearInterval(iv)}}
var iv=setInterval(tick,1000);tick();
document.getElementById('cancel').onclick=function(){send({type:'closed'})};
async function charge(tokenId){btn.disabled=true;show('Procesando pago…',true);
  try{var r=await fetch(CFG.demo?'/payments/demo':'/payments/charge',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({t:CFG.ticket,tokenId:tokenId,email:CFG.email})});
  var j=await r.json();if(r.ok){show('¡Pago aprobado! Volviendo a la app…',true);clearInterval(iv);send({type:'paid',reservationId:CFG.reservationId})}
  else{btn.disabled=false;show((j.error&&j.error.message)||'No se pudo completar el pago.');send({type:'error',message:(j.error&&j.error.message)||''})}}
  catch(e){btn.disabled=false;show('Sin conexión. Inténtalo otra vez.')}}
if(CFG.demo){btn.onclick=function(){charge('demo')}}
else{
  // Cada vez que se toca "Pagar" se pide una orden nueva y se arma un Checkout nuevo: una orden
  // reutilizada puede hacer que Culqi muestre solo tarjetas.
  var culqi=null,opening=false;
  function onCulqi(){
    if(culqi.token){var id=culqi.token.id;culqi.close();charge(id)}
    else if(culqi.order){culqi.close();show('Medio de pago no habilitado para esta reserva.')}
    else{show((culqi.error&&(culqi.error.user_message||culqi.error.merchant_message))||'No se pudo procesar el medio de pago.')}
  }
  async function openCheckout(){
    if(opening)return;opening=true;btn.disabled=true;show('Preparando el pago…','info');
    var order=null;
    try{var r=await fetch('/pay/order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({t:CFG.ticket})});
      var j=await r.json().catch(function(){return {}});
      if(r.ok){order=j.order||null}
      else if(r.status===410){show((j.error&&j.error.message)||'La retención venció.');send({type:'expired'});opening=false;return}
    }catch(e){}
    if(culqi){try{culqi.close()}catch(e){}}
    culqi=new CulqiCheckout(CFG.publicKey,{
      settings:Object.assign({title:CFG.title,currency:'PEN',amount:CFG.amount},order?{order:order}:{}),
      client:{email:CFG.email,firstName:CFG.firstName,lastName:CFG.lastName},
      options:{lang:'auto',installments:false,modal:true,paymentMethods:{tarjeta:true,yape:true,billetera:false,bancaMovil:false,agente:false,cuotealo:false},paymentMethodsSort:['tarjeta','yape']},
      appearance:{theme:'default',menuType:'sidebar',buttonCardPayText:'Pagar',logo:null,defaultStyle:{bannerColor:'#161A33',buttonBackground:'#C8235F',menuColor:'#C8235F',linksColor:'#C8235F',buttonTextColor:'#FFFFFF',priceColor:'#161A33'}}
    });
    culqi.culqi=onCulqi;
    if(order){msg.className='msg'}else{show('Yape no está disponible en este momento. Puedes pagar con tarjeta o tocar Pagar otra vez para reintentar.','info')}
    btn.disabled=false;opening=false;
    culqi.open();
  }
  btn.onclick=openCheckout;
}
</script></body></html>`);
});

function simplePage(title: string, text: string, message?: Record<string, unknown>) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#F1F2F6;font:16px/1.5 system-ui,sans-serif;color:#161A33;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center}h1{font-size:22px}</style>
</head><body><div><h1>${esc(title)}</h1><p>${esc(text)}</p></div>
${message ? `<script>var s=${JSON.stringify(JSON.stringify(message))};if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s)}else if(window.parent!==window){window.parent.postMessage(s,'*')}</script>` : ''}
</body></html>`;
}

const chargeSchema = z.object({ t: z.string(), tokenId: z.string().min(3).max(100), email: zEmail });

// Orden de Culqi para UNA apertura del Checkout: habilita Yape junto a la tarjeta (especificación 003).
// Se crea una nueva cada vez que el conductor toca "Pagar"; si Culqi falla, se responde order: null
// y la página abre el Checkout solo con tarjeta.
payments.post('/pay/order', async (c) => {
  const b = await body(c, z.object({ t: z.string() }));
  const p = await readTicket(c.env, b.t);
  const target = await loadTarget(c.env, p.rid, p.eid);
  const r = target.reservation;
  if (r.driver_id !== p.sub) throw unauthorized();
  const holdExpiresAt = target.extension ? target.extension.hold_expires_at : r.hold_expires_at ?? 0;
  const pending = target.extension ? target.extension.status === 'pendiente_pago' : r.status === 'pendiente_pago';
  if (!pending || holdExpiresAt <= now()) throw new HttpError(410, 'retencion_vencida', 'Pasaron los 5 minutos de retención. Vuelve a la app para reservar otra vez.');
  if (c.env.PAYMENTS_MODE !== 'culqi' || !c.env.CULQI_SECRET_KEY) return c.json({ order: null });
  if (c.env.RL_AUTH) {
    const { success } = await c.env.RL_AUTH.limit({ key: `payorder:${r.id}` });
    if (!success) return c.json({ order: null });
  }
  const user = await first<{ email: string; nombres: string; apellido_paterno: string; phone: string | null }>(
    c.env.DB,
    'SELECT email, nombres, apellido_paterno, phone FROM users WHERE id = ?',
    p.sub,
  );
  // Culqi exige un celular en la orden; sin él, el pago sigue con tarjeta
  if (!user?.phone) return c.json({ order: null });
  const res = await createOrder(c.env, {
    amountCents: target.amountCents,
    description: target.extension ? `Ampliación ${r.code}` : `Reserva ${r.code}`,
    orderNumber: `${r.code}-${Date.now().toString(36)}`,
    expiresAtMs: now() + 60 * 60_000,
    client: { first_name: user.nombres, last_name: user.apellido_paterno, email: user.email, phone_number: user.phone },
  });
  return c.json({ order: res.id });
});

// Cobro con el token de Culqi (RF-059, RF-060, RF-061)
payments.post('/payments/charge', async (c) => {
  if (c.env.PAYMENTS_MODE !== 'culqi') throw badRequest('Los pagos reales están desactivados (PAYMENTS_MODE = demo).');
  const b = await body(c, chargeSchema);
  const p = await readTicket(c.env, b.t);
  const target = await loadTarget(c.env, p.rid, p.eid);
  if (target.reservation.driver_id !== p.sub) throw unauthorized();
  await lockForPayment(c.env, target);
  const user = await first<{ nombres: string; apellido_paterno: string; phone: string | null }>(
    c.env.DB,
    'SELECT nombres, apellido_paterno, phone FROM users WHERE id = ?',
    p.sub,
  );
  let res;
  try {
    res = await createCharge(c.env, {
      amountCents: target.amountCents,
      email: b.email,
      tokenId: b.tokenId,
      description: target.extension ? `Ampliación ${target.reservation.code}` : `Reserva ${target.reservation.code}`,
      metadata: { reservation_id: target.reservation.id, extension_id: target.extension?.id ?? '', code: target.reservation.code },
      antifraud: { first_name: user?.nombres ?? '', last_name: user?.apellido_paterno ?? '', phone_number: user?.phone ?? undefined },
    });
  } catch (err) {
    await releaseLock(c.env, target);
    throw err;
  }
  if (!res.ok) {
    await releaseLock(c.env, target);
    await recordFailedPayment(c.env, target, 'culqi', res.userMessage ?? 'Pago rechazado', b.email);
    throw new HttpError(402, res.requires3ds ? 'requiere_3ds' : 'pago_rechazado', res.userMessage ?? 'Pago rechazado.');
  }
  const ok = await confirmPayment(c.env, target, 'culqi', res.chargeId!, b.email);
  if (!ok) {
    // La retención se perdió en paralelo: devolvemos el cobro completo
    await createRefund(c.env, res.chargeId!, target.amountCents);
    throw new HttpError(409, 'retencion_vencida', 'No pudimos confirmar tu reserva a tiempo y anulamos el cobro.');
  }
  return c.json({ ok: true, reservationId: target.reservation.id, chargeId: res.chargeId });
});

// Pago simulado para desarrollo y demostraciones (solo con PAYMENTS_MODE = "demo")
payments.post('/payments/demo', async (c) => {
  if (c.env.PAYMENTS_MODE !== 'demo') throw badRequest('El modo demo está desactivado.');
  const b = await body(c, chargeSchema);
  const p = await readTicket(c.env, b.t);
  const target = await loadTarget(c.env, p.rid, p.eid);
  if (target.reservation.driver_id !== p.sub) throw unauthorized();
  await lockForPayment(c.env, target);
  const ok = await confirmPayment(c.env, target, 'demo', `demo_${crypto.randomUUID().slice(0, 12)}`, b.email);
  if (!ok) throw new HttpError(409, 'retencion_vencida', 'La retención venció.');
  return c.json({ ok: true, reservationId: target.reservation.id });
});

/**
 * Webhook de Culqi: idempotente (cada evento se procesa una sola vez) y sin confiar en el
 * cuerpo recibido: el cargo se vuelve a consultar en la API de Culqi antes de conciliar.
 */
payments.post('/webhooks/culqi', async (c) => {
  if (c.env.CULQI_WEBHOOK_USER && c.env.CULQI_WEBHOOK_PASSWORD) {
    const h = c.req.header('authorization') ?? '';
    const expected = 'Basic ' + btoa(`${c.env.CULQI_WEBHOOK_USER}:${c.env.CULQI_WEBHOOK_PASSWORD}`);
    if (!safeEqual(h, expected)) throw unauthorized('Credenciales del webhook inválidas.');
  }
  const raw = await c.req.text();
  let evt: { id?: string; type?: string; data?: unknown };
  try {
    evt = JSON.parse(raw);
  } catch {
    throw badRequest('JSON inválido');
  }
  if (!evt.id || !evt.type) throw badRequest('Evento sin id o tipo');
  const inserted = await run(
    c.env.DB,
    'INSERT OR IGNORE INTO webhook_events (id, provider, type, payload, received_at) VALUES (?,?,?,?,?)',
    evt.id,
    'culqi',
    evt.type,
    raw.slice(0, 20000),
    now(),
  );
  if (!inserted) return c.json({ ok: true, duplicate: true });

  let result = 'ignorado';
  let data: Record<string, unknown> | undefined;
  try {
    data = typeof evt.data === 'string' ? JSON.parse(evt.data) : (evt.data as Record<string, unknown> | undefined);
  } catch {
    data = undefined;
  }
  const chargeId = (data?.object === 'charge' ? data?.id : undefined) as string | undefined;
  if (chargeId && c.env.PAYMENTS_MODE === 'culqi' && c.env.CULQI_SECRET_KEY) {
   try {
    const charge = await getCharge(c.env, chargeId);
    const rid = charge?.metadata?.reservation_id;
    const known = await first(c.env.DB, 'SELECT id FROM payments WHERE provider_charge_id = ?', chargeId);
    if (charge && rid && !known) {
      // Cobro exitoso que no llegamos a registrar (p. ej. corte de red): confirmamos o devolvemos
      try {
        const target = await loadTarget(c.env, rid, charge.metadata?.extension_id || null);
        await lockForPayment(c.env, target);
        const ok = await confirmPayment(c.env, target, 'culqi', chargeId, charge.email);
        result = ok ? 'conciliado_confirmado' : 'conciliado_sin_confirmar';
      } catch {
        await createRefund(c.env, chargeId, charge.amount);
        result = 'conciliado_devuelto';
      }
    } else {
      result = known ? 'ya_registrado' : 'sin_metadata';
    }
   } catch (err) {
    // Si Culqi no responde, se borra el evento para que el reintento de Culqi lo procese de nuevo
    console.error('No se pudo conciliar el webhook', err);
    await run(c.env.DB, 'DELETE FROM webhook_events WHERE id = ?', evt.id);
    throw new HttpError(503, 'conciliacion_pendiente', 'No se pudo conciliar el evento; reintenta.');
   }
  }
  await run(c.env.DB, 'UPDATE webhook_events SET processed_at = ?, result = ? WHERE id = ?', now(), result, evt.id);
  return c.json({ ok: true, result });
});
