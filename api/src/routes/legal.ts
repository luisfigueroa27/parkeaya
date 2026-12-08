import type { Env } from '../env';

// Texto base de términos y privacidad (RF-011). Revísalo con tu docente o un asesor
// legal antes de publicar la app: es una plantilla académica, no asesoría legal.

const TERMINOS = [
  ['Objeto', 'ParkeaYa es una plataforma que conecta a conductores con anfitriones que ofrecen espacios de estacionamiento en Huamanga. ParkeaYa no opera las cocheras: cada anfitrión es responsable de su servicio.'],
  ['Cuentas', 'Para reservar o publicar una cochera debes registrarte con tu DNI, que validamos con RENIEC a través de un proveedor autorizado. Eres responsable de mantener tu contraseña en reserva.'],
  ['Reservas y pagos', 'El pago en línea se procesa con Culqi; ParkeaYa no almacena los datos de tu tarjeta. Mientras pagas, el espacio queda retenido hasta 10 minutos. La reserva se confirma solo cuando el pago es aprobado.'],
  ['Cancelaciones', 'Puedes cancelar hasta una hora antes del inicio y recibirás la devolución del 80 % del importe en un plazo estimado de 2 a 3 días hábiles. Si cancelas con menos de una hora de anticipación, no hay devolución.'],
  ['Ampliaciones y retrasos', 'Puedes ampliar tu reserva hasta 20 minutos antes de que termine, si hay disponibilidad. Si retiras tu vehículo después de la hora de fin, la cochera puede cobrarte la tarifa por retraso que publica.'],
  ['Comisión', 'ParkeaYa cobra una comisión del 10 % sobre el importe de cada reserva pagada en línea. Los anfitriones pueden solicitar la liquidación de su saldo desde S/ 100.'],
  ['Asistente de IA', 'El asistente recomienda cocheras con la información disponible en la plataforma. No confirma reservas ni procesa pagos, y sus respuestas pueden contener errores.'],
];

const PRIVACIDAD = [
  ['Datos que tratamos', 'DNI, nombres y apellidos (validados con RENIEC), fecha de nacimiento, correo, celular, placas de tus vehículos, reservas y pagos. De los pagos solo guardamos el identificador del cargo de Culqi, nunca el número de tarjeta.'],
  ['Para qué los usamos', 'Para crear tu cuenta, gestionar reservas, identificar tu vehículo en la cochera, enviarte avisos sobre tus reservas y cumplir obligaciones legales.'],
  ['Ubicación', 'Usamos tu ubicación solo mientras usas la app y solo para mostrarte cocheras cercanas. No hacemos seguimiento continuo.'],
  ['Con quién los compartimos', 'Con el anfitrión de la cochera que reservas (nombre, placa y horario), con Culqi para procesar pagos y con Cloudflare, que aloja la plataforma.'],
  ['Tus derechos', 'Puedes acceder, rectificar o eliminar tus datos conforme a la Ley N.° 29733 de Protección de Datos Personales. Escríbenos por el canal de soporte de la app.'],
];

export function legalPage(env: Env, doc: 'terminos' | 'privacidad') {
  const title = doc === 'terminos' ? 'Términos y condiciones' : 'Política de privacidad';
  const items = doc === 'terminos' ? TERMINOS : PRIVACIDAD;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · ${env.APP_NAME}</title>
<style>body{margin:0;background:#F1F2F6;color:#161A33;font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:680px;margin:0 auto;padding:28px 20px 60px}h1{font-size:28px;margin:8px 0 4px}h2{font-size:18px;margin:28px 0 6px}
.brand{font-weight:800;font-size:20px}.brand{color:#1C2470}.muted{color:#5E6378;font-size:14px}</style></head>
<body><main><div class="brand">ParkeaYa</div><h1>${title}</h1><p class="muted">Versión académica · Huamanga, Ayacucho</p>
${items.map(([h, p]) => `<h2>${h}</h2><p>${p}</p>`).join('')}
</main></body></html>`;
}
