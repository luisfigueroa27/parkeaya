# ADR-006: Checkout de Culqi alojado en el Worker

**Estado:** aceptada · **Fecha:** 2026-12-07

## Contexto

La app es React Native y Culqi Checkout es una librería web. Los datos de tarjeta no deben pasar por ParkeaYa.

## Decisión

El Worker sirve `/pay/checkout` con Culqi Checkout Custom. La app la abre en un WebView con un ticket de pago firmado (vence con la retención). Culqi tokeniza la tarjeta o Yape; el backend crea el cargo con el importe que él calcula, bloquea la reserva antes de cobrar y confirma o devuelve el cargo.

## Consecuencias

La misma página sirve para Android, iOS y web. La autenticación 3DS no está implementada y queda documentada como limitación.
