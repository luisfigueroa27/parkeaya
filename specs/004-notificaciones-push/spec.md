# Especificación 004: Notificaciones push

Rama: `004-notificaciones-push` · Fecha: 2026-12-15 · Estado: implementada (pendiente T309, prueba en el celular)
Origen: pedido del dueño del producto: "que las notificaciones le salgan al usuario aunque no tenga abierta la app, como WhatsApp".

## Contexto

Hasta la versión 1.0 los avisos (RF-077 a RF-081) se guardaban en la bandeja de la app y algunos se enviaban por correo. El usuario solo los veía si abría la app.

## Historias de usuario

### HU-30 · Recibir avisos con la app cerrada (P1, todos los roles)
Como usuario quiero que los avisos de ParkeaYa aparezcan en el panel de notificaciones del celular aunque la app esté cerrada.

- **CA-30.1** Todo aviso que llega a la bandeja de la app también se envía como notificación push a los celulares con sesión iniciada en esa cuenta.
- **CA-30.2** En Android el aviso usa el canal "Avisos de ParkeaYa" con importancia alta: aparece arriba de la pantalla, con sonido y vibración, y queda en el panel.
- **CA-30.3** Con la app abierta, el aviso también se muestra y la campana se actualiza.
- **CA-30.4** El ícono del aviso es la marca de ParkeaYa en blanco y el color de acento es carmín.

### HU-31 · Tocar el aviso lleva a lo que importa (P1)
- **CA-31.1** Conductor: un aviso de reserva abre esa reserva.
- **CA-31.2** Anfitrión y operador: los avisos de operación abren la operación; las liquidaciones abren las finanzas.
- **CA-31.3** Administrador: una sede por revisar abre esa sede.
- **CA-31.4** Funciona con la app abierta, en segundo plano o cerrada.

### HU-32 · Control y privacidad (P1)
- **CA-32.1** La app pide permiso después de iniciar sesión (diálogo del sistema en Android 13+ e iOS).
- **CA-32.2** Si el permiso está apagado, la bandeja lo indica y ofrece activarlo o abrir los ajustes.
- **CA-32.3** Al cerrar sesión, al vencer la sesión o al eliminar la cuenta, el celular deja de recibir avisos de esa cuenta.
- **CA-32.4** Si otra persona inicia sesión en el mismo celular, los avisos pasan a su cuenta.
- **CA-32.5** Si el celular desinstala la app, el API deja de enviarle (respuesta `DeviceNotRegistered` de Expo).
- **CA-32.6** Un usuario recibe avisos en sus 5 celulares usados más recientemente como máximo.

### HU-33 · Confiabilidad (P2, equipo)
- **CA-33.1** El envío no retrasa la respuesta del API: pasa por la cola.
- **CA-33.2** Si Expo no responde, el mensaje se reintenta (Queues).
- **CA-33.3** Cada 15 minutos se revisan los recibos de Expo.
