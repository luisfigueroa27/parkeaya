# ADR-001: Cloudflare Workers con Hono en lugar de FastAPI

**Estado:** aceptada · **Fecha:** 2026-12-07

## Contexto

El informe proponía FastAPI y advertía (sección 5.4) que antes de afirmar que corre en Workers había que validar el runtime Python/ASGI. El docente pidió usar todo el stack de Cloudflare.

## Decisión

Implementar la API en TypeScript sobre Cloudflare Workers con el framework Hono. Las validaciones usan Zod.

## Consecuencias

Toda la lógica corre en el mismo runtime que D1, R2, KV, Durable Objects, Queues y Workers AI, con bindings nativos y sin servidores que administrar. Se pierde el ecosistema Python; las reglas de negocio se reescriben en TypeScript, que también usa la app.
