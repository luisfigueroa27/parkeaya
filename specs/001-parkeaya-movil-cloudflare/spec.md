# Especificación: ParkeaYa móvil sobre Cloudflare

**Rama:** `001-parkeaya-movil-cloudflare` · **Estado:** implementada (pendiente de validar con credenciales reales) · **Base:** informe v0.2, capítulo IV

## Historias de usuario

### HU-1 · Encontrar una cochera desde el inicio (P1)
Como conductor quiero ver, al abrir la app, las cocheras cercanas en lista o en mapa, con precio y espacios libres, para decidir rápido dónde parquear.

**Criterios de aceptación**
1. El inicio muestra solo las cocheras, con un interruptor Lista / Mapa. (RF-035)
2. Se ordenan por cercanía a mi ubicación; si no doy permiso, al centro de Huamanga. (RF-037)
3. Puedo filtrar por tipo de vehículo, "más baratas" y "con espacio", y buscar por calle o nombre. (RF-038)
4. No se pide fecha ni hora para buscar. (RF-039)
5. Solo aparecen sedes aprobadas y publicadas. (RF-034)
6. En el mapa, los pines muestran el precio y el estado de disponibilidad, y puedo buscar en otra zona moviendo el mapa.

### HU-2 · Reservar y pagar (P1)
Como conductor quiero reservar un espacio para mi vehículo y pagar con Culqi.

1. Elijo un vehículo activo, la modalidad (horas o días), el día y la hora. (RF-040, RF-015)
2. Hasta 7 días de anticipación; mínimo 1 hora; respeta el horario de la sede y el permiso nocturno. (RF-041 a RF-044)
3. Al confirmar, el espacio queda retenido 5 minutos mientras pago con tarjeta o Yape; si no pago, se libera. (RF-049; ajustado de 10 a 5 minutos en la especificación 003)
4. Dos conductores no pueden quedarse con el mismo espacio. (RF-045 a RF-048)
5. Pago con tarjeta o Yape en el checkout de Culqi; la reserva se confirma solo si el cargo es exitoso. (RF-059 a RF-061)
6. Recibo un correo de confirmación. (RF-075)

### HU-3 · Gestionar mi reserva (P1)
1. Veo el código y la placa para mostrar al llegar (sin QR). (RF-073)
2. Puedo cancelar: con ≥ 1 h recibo el 80 %; con menos, no hay devolución. (RF-052 a RF-054)
3. Puedo ampliar por horas completas hasta 20 minutos antes del fin, pagando la diferencia. (RF-055, RF-056)
4. Recibo avisos al inicio sin ingreso, a 20 min del fin y a 10 min del fin. (RF-077 a RF-079)

### HU-4 · Registrarme con DNI (P1)
1. Valido mi DNI con RENIEC (APIs Perú) y mis nombres se completan solos. (RF-001, RF-002)
2. Registro, login y recuperación están protegidos con Turnstile. (RF-003, RF-004)
3. No puedo eliminar mi cuenta con reservas activas o saldo pendiente. (RF-009)

### HU-5 · Asistente de IA (P2)
1. Pregunto en lenguaje natural y recibo recomendaciones con precios y espacios reales. (RF-091 a RF-093)
2. El asistente no reserva ni cobra. (RF-094)

### HU-6 · Publicar y administrar sedes (P1, anfitrión)
1. Registro varias sedes con ubicación en el mapa, horario, modalidades, tipos, capacidad, tarifas, tarifa por retraso, medios de cobro y fotos. (RF-016 a RF-027, RF-029)
2. La primera sede queda pendiente; las siguientes se aprueban solas. (RF-028, RF-033)
3. Si me la rechazan veo el motivo y puedo reenviarla. (RF-032)
4. Administro operadores, cada uno en una sola sede. (RF-007, RF-008)

### HU-7 · Operar la sede (P1, anfitrión u operador)
1. Busco por placa o código y registro la entrada; si la placa no coincide, valido el DNI del titular. (RF-066, RF-070)
2. Registro vehículos sin reserva y cobro por bloques de 30 minutos. (RF-067, RF-071)
3. Registro la salida con el cobro por retraso o el cobro sin reserva y el medio de pago. (RF-057, RF-069, RF-065)
4. Imprimo el ticket o lo envío por WhatsApp. (RF-068, RF-072)

### HU-8 · Finanzas (P2, anfitrión)
1. Veo saldo disponible, pendiente, comisiones y movimientos. (RF-084)
2. Registro mi método de cobro y solicito liquidaciones desde S/ 100. (RF-083, RF-085)
3. Veo el estado y el comprobante. (RF-089, RF-090)
4. Exporto reportes a Excel (CSV) y PDF. (RF-095, RF-097, RF-098)

### HU-9 · Supervisión (P2, súper administrador)
1. Apruebo o rechazo sedes con motivo, viendo fotos y recibo. (RF-030, RF-031)
2. Apruebo, rechazo o marco pagadas las liquidaciones con comprobante. (RF-086 a RF-088)
3. Veo indicadores globales, usuarios y la auditoría. (RF-096, RF-099, RF-100)

## Fuera de alcance de esta versión
- Autenticación 3DS de Culqi.
- Notificaciones push (los avisos son en la app y por correo).
- Liquidación automática con Culqi (las transferencias se registran manualmente, como prevé el informe 1.5.4).
- Navegación GPS propia.

## Requisitos no funcionales (resumen)
RNF-01 seguridad, RNF-02 respuesta < 3 s, RNF-04 integridad de reservas y pagos, RNF-06 Android, iOS y web, RNF-07 mantenibilidad. Ver `plan.md`.
