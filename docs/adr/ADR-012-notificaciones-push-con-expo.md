# ADR-012: Notificaciones push con Expo Notifications y la cola de avisos

**Estado:** aceptada · **Fecha:** 2026-12-15 · **Especificación:** 004

## Contexto

Los avisos (reserva confirmada, ingreso, recordatorio de salida, sede aprobada, liquidaciones…) solo se veían al abrir la app. Se pidió que lleguen al panel de notificaciones del celular aunque la app esté cerrada, como en WhatsApp.

## Decisión

1. **Expo Push Service** como intermediario. La app obtiene un token de Expo (`getExpoPushTokenAsync`) y el Worker envía a `https://exp.host/--/api/v2/push/send`. Expo entrega por FCM en Android y por APNs en iOS con el mismo formato, así que el backend no maneja credenciales de Google ni de Apple: la llave FCM V1 vive en EAS.
2. **Un solo punto de entrada**: `notifyUser` ya guardaba cada aviso en la bandeja; ahora además encola un `PushJob`. Todos los avisos existentes se vuelven push sin tocar sus llamadas.
3. **La misma cola de correos** (`parkeaya-emails`) lleva ambos tipos (`QueueJob = EmailJob | PushJob`). No hace falta crear otra cola en Cloudflare, y el envío no retrasa la respuesta del API. Si Expo falla, solo ese mensaje se reintenta.
4. **Tokens en D1** (`push_tokens`), con el token como clave: si otra persona inicia sesión en el mismo celular, el token pasa a su cuenta. Se desactivan al cerrar sesión, al vencer la sesión, al eliminar la cuenta y cuando Expo responde `DeviceNotRegistered` (en el ticket o en el recibo, que se revisa cada 15 minutos).
5. **Canal de Android `avisos` con importancia alta**: el aviso aparece arriba de la pantalla con sonido, como en las apps de mensajería.

## Alternativas descartadas

- **FCM directo desde el Worker:** exige firmar JWT con la cuenta de servicio de Google en el Worker y otra integración para iOS.
- **Web Push / OneSignal:** no aplica a una app nativa sin navegador, o agrega un tercero más con sus propios datos de usuarios.
- **Enviar dentro de la solicitud:** cada pago o ingreso esperaría a Expo (cientos de ms) y un corte de Expo rompería la operación.

## Consecuencias

- `expo-notifications` es una librería nativa: la app pasa a la versión **1.1.0** (nuevo runtime de EAS Update) y requiere instalar un APK nuevo. Los APK 1.0.0 siguen funcionando, sin push.
- Hay que crear un proyecto de Firebase, poner `google-services.json` en `app/` y subir la llave FCM V1 a EAS (`docs/NOTIFICACIONES_PUSH.md`).
- Costo: Expo Push no cobra por mensaje; cada aviso suma operaciones a la cola de Cloudflare Queues, que en el plan gratuito alcanzan para el volumen esperado.
- La web no recibe push; sigue usando la bandeja.
