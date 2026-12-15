# Plan 004

## Arquitectura

```mermaid
sequenceDiagram
  participant App as App (Expo Notifications)
  participant API as Worker (Hono)
  participant D1
  participant Q as Cola (Queues)
  participant Expo as Expo Push Service
  participant FCM as FCM / APNs
  App->>App: permiso + getExpoPushTokenAsync
  App->>API: POST /me/push-token
  API->>D1: push_tokens (upsert)
  Note over API: cualquier evento (pago, ingreso, aprobación…)
  API->>D1: notifications (bandeja)
  API->>Q: { type: 'push', userId, title, body, data }
  Q->>API: consumidor
  API->>D1: tokens activos del usuario
  API->>Expo: POST /push/send (de a 100)
  Expo-->>API: tickets
  Expo->>FCM: entrega
  FCM->>App: aviso en el panel (app cerrada)
  API->>Expo: cada 15 min: /push/getReceipts
```

| Pieza | Decisión | Archivos |
|---|---|---|
| Datos | Migración `0002_push_tokens.sql`: `push_tokens` (token, usuario, plataforma, último uso, desactivado) y `push_tickets` (recibos por revisar) | `api/migrations/` |
| Registro | `POST /me/push-token`; `POST /auth/logout` acepta `pushToken`; eliminar la cuenta desactiva sus tokens | `api/src/routes/me.ts`, `auth.ts` |
| Envío | `notifyUser` encola un `PushJob` en la misma cola de correos (`QueueJob = EmailJob \| PushJob`); el consumidor llama a Expo | `api/src/domain/notify.ts`, `domain/push.ts`, `jobs/queue.ts`, `integrations/expo-push.ts` |
| Limpieza | Ticket con `DeviceNotRegistered` o recibo con ese error desactivan el token | `domain/push.ts`, `jobs/cron.ts` |
| App | `PushBridge` registra el celular, refresca la bandeja y abre la pantalla al tocar; canal `avisos` de importancia alta | `app/src/components/PushBridge.tsx`, `lib/push.ts`, `lib/notifications.ts` |
| Nativo | `expo-notifications` y `expo-device`; plugin con ícono y canal por defecto; `googleServicesFile` (FCM). Versión 1.1.0: nuevo runtime, requiere APK nuevo | `app/app.json`, `app/assets/notification-icon.png` |

Detalle de la decisión en `docs/adr/ADR-012-notificaciones-push-con-expo.md`. Puesta en marcha (Firebase, EAS, APK) en `docs/NOTIFICACIONES_PUSH.md`.
