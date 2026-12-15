# Plan 003

| Historia | Cambio | Archivos |
|---|---|---|
| HU-20 | `requireAuth` toma la sede del operador de la BD (no del token de 1 h); `PATCH /host/operators/:id` ya aceptaba `sedeId` y revoca sesiones. Pantalla con acción "Cambiar cochera" y confirmación. | `api/src/lib/auth.ts`, `app/src/app/anfitrion/operadores.tsx` |
| HU-21 | Nuevo `POST /host/operators/dni` (solo anfitrión, límite por anfitrión). El resultado queda en la caché de DNI (KV), así que crear la cuenta no repite la consulta. | `api/src/routes/host.ts`, `operadores.tsx` |
| HU-22 | El Checkout v4 de Culqi solo muestra tarjetas si no recibe una orden. Al tocar "Pagar", la página pide `POST /pay/order` y el Worker crea una orden nueva en Culqi (`POST /v2/orders`, un reintento si Culqi falla con 5xx); la página arma un Checkout nuevo con ella. Primero se guardaba la orden en KV y se reutilizaba: al reabrir el pago, Culqi mostraba a veces solo tarjeta (corregido el 15/12). Yape devuelve un token y se cobra igual que la tarjeta. | `api/src/integrations/culqi.ts`, `api/src/routes/payments.ts` |
| HU-23 | `HOLD_MINUTES = 5` en el Durable Object; `/config` lo publica; textos y FAQ del asistente (versión v2, se reindexa sola). | `SedeCoordinator.ts`, `public.ts`, `pago.tsx`, `reservar/[id].tsx` |
| HU-24 | Desde Android 15 las apps se dibujan de borde a borde y la ventana no se encoge con el teclado. `KeyboardSafe` (KeyboardAvoidingView con `padding` en Android e iOS) envuelve todas las pantallas y el chat. | `app/src/components/ui.tsx`, `app/src/app/(tabs)/asistente.tsx` |

Todo el cambio de la app es JavaScript: llega por EAS Update a los APK instalados con la misma versión de runtime (1.0.0).
