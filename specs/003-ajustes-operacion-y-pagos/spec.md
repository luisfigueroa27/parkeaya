# Especificación 003: Ajustes de operación y pagos tras la prueba en celular

Rama: `003-ajustes-operacion-y-pagos` · Fecha: 2026-12-14 · Estado: implementada
Origen: observaciones al usar la versión publicada en un celular Android.

## Historias de usuario

### HU-20 · Mover a un operador de cochera (P1, anfitrión)
Como anfitrión con varias cocheras quiero cambiar a un operador de cochera sin crear otra cuenta.

- **CA-20.1** Cada operador activo tiene la acción "Cambiar cochera", que ofrece solo las otras cocheras aprobadas del anfitrión.
- **CA-20.2** Se pide confirmación antes de moverlo.
- **CA-20.3** Desde la siguiente solicitud deja de operar la cochera anterior, aunque su sesión siga abierta, y debe volver a iniciar sesión.
- **CA-20.4** No se puede asignar una cochera de otro anfitrión.

### HU-21 · Ver el nombre del operador al ingresar su DNI (P1, anfitrión)
- **CA-21.1** Al completar los 8 dígitos se consulta RENIEC y el nombre completo aparece debajo del DNI.
- **CA-21.2** Si el DNI no existe o ya tiene cuenta, se muestra el motivo debajo del campo y no se puede crear la cuenta.
- **CA-21.3** La consulta exige sesión de anfitrión y tiene límite de 5 por minuto.

### HU-22 · Pagar con Yape (P1, conductor)
- **CA-22.1** La página de pago ofrece tarjeta y Yape.
- **CA-22.2** El pago con Yape usa el mismo cargo con token que la tarjeta: el importe lo calcula el backend y la conciliación por webhook no cambia.
- **CA-22.3** Si Culqi no habilita Yape, el pago sigue disponible con tarjeta y la página lo indica, con la opción de reintentar.
- **CA-22.4** Cada vez que se toca "Pagar" se usa una orden nueva: abrir, cerrar y volver a abrir el pago muestra siempre tarjeta y Yape.

### HU-23 · Retención de 5 minutos (P1, conductor)
- **CA-23.1** El espacio queda retenido 5 minutos mientras se paga (antes 10). Aplica a reservas y ampliaciones.
- **CA-23.2** La app, la página de pago, los términos y el asistente muestran el mismo tiempo, leído de `/config`.

### HU-24 · El teclado no tapa lo que se escribe (P1, todos)
- **CA-24.1** En el chat con Parki, la caja de texto y el último mensaje quedan visibles sobre el teclado.
- **CA-24.2** En los formularios, el campo activo queda visible sobre el teclado.
