# ADR-003: Un Durable Object por sede para evitar sobreventa

**Estado:** aceptada · **Fecha:** 2026-12-07

## Contexto

RF-048 exige que solicitudes simultáneas no excedan la capacidad ni asignen el mismo espacio. D1 no permite leer la disponibilidad y escribir la reserva dentro de una misma transacción interactiva.

## Decisión

Todas las operaciones que consumen capacidad (retención, ampliación y entrada sin reserva) pasan por el Durable Object `SedeCoordinator` de la sede, que las ejecuta una tras otra con una cola en memoria. El mismo objeto programa una alarma para liberar la retención de 10 minutos (RF-049) y difunde los cambios por WebSocket.

## Consecuencias

La concurrencia queda acotada por sede: dos sedes distintas nunca se bloquean entre sí, lo que escala horizontalmente. La prueba E2E (8 solicitudes simultáneas para 3 espacios) lo verifica. El cron revisa cada minuto como respaldo si una alarma falla.
