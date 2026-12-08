# ADR-005: Autenticación propia con JWT en lugar de Better Auth

**Estado:** aceptada · **Fecha:** 2026-12-07

## Contexto

Better Auth se integraba con Neon. En Workers se necesita una solución sin dependencias de Node y con roles propios (conductor, anfitrión, operador, admin).

## Decisión

Contraseñas con PBKDF2-SHA256 (100 000 iteraciones, límite de Workers), token de acceso JWT de 1 hora y refresh token aleatorio de 30 días guardado como hash en D1, con rotación en cada uso. Las cuentas desactivadas pierden acceso al instante porque cada solicitud revisa el estado del usuario.

## Consecuencias

Control total del flujo y cero dependencias. A cambio, funciones como OAuth o 2FA quedan como trabajo futuro.
