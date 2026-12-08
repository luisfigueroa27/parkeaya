# ParkeaYa · contexto para Claude Code

- Monorepo: `api/` (Cloudflare Worker con Hono + D1/R2/KV/DO/Queues/Workers AI) y `app/` (Expo SDK 58 + Expo Router).
- Flujo SDD con Spec Kit: constitución en `.specify/memory/constitution.md`, especificación en `specs/001-parkeaya-movil-cloudflare/`.
- Reglas de negocio solo en `api/src/domain/`. Toda operación que consume capacidad pasa por `api/src/durable/SedeCoordinator.ts`.
- Importes en céntimos; fechas en ms UTC; la UI usa hora de Lima (UTC−5).
- Antes de terminar un cambio: `cd api && npx tsc --noEmit && npm run test:e2e` (con `npm run dev:offline` corriendo) y `cd app && npx tsc --noEmit`.
- Identidad visual: `app/src/theme/index.ts` (añil, carmín, retama, piedra; Bricolage Grotesque y Figtree). La loseta de precio (`PriceTile`) es el elemento distintivo.
- En `app/` usa `npx expo install` para dependencias nativas (ver `app/AGENTS.md`).
