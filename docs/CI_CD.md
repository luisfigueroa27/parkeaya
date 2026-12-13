# CI/CD con GitHub Actions (criterio 12)

Archivo: [`.github/workflows/ci-cd.yml`](../.github/workflows/ci-cd.yml)

```mermaid
flowchart LR
  P[push o pull request] --> A[API: tipos + 70 pruebas Vitest + 28 E2E]
  P --> B[App: tipos + 12 pruebas Jest]
  A --> E[E2E Playwright: app web y parkeaya.online]
  B --> E
  E -->|solo main| D1[Migraciones D1 + deploy API]
  E -->|solo main| W[Deploy web parkeaya.online]
  D1 --> H[Prueba de humo /health]
  D1 --> U[EAS Update si cambió app/]
```

| Job | Cuándo | Qué hace |
|---|---|---|
| `api` | Siempre | `npm ci`, verificación de tipos, Vitest con cobertura, 28 pruebas E2E contra `wrangler dev` |
| `app` | Siempre | Verificación de tipos y Jest con cobertura |
| `e2e` | Si `api` y `app` pasan | Playwright: exporta la app para web y recorre el flujo de reserva; prueba parkeaya.online |
| `deploy-api` | Push a `main` | `wrangler d1 migrations apply --remote` y `wrangler deploy`; luego verifica `/health` |
| `deploy-web` | Push a `main` | `wrangler deploy` de `web/` y verificación de la portada |
| `app-update` | Push a `main` que cambió `app/` | `eas update --channel preview` |

La cobertura y el reporte de Playwright quedan como artefactos de cada ejecución. Las pruebas de carga tienen su propio workflow manual: [`carga-k6.yml`](../.github/workflows/carga-k6.yml).

## Configurar los secretos (una sola vez)

En GitHub: **Settings › Secrets and variables › Actions › New repository secret**.

| Secreto | De dónde sale |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare › **My Profile › API Tokens › Create Token** › plantilla **Edit Cloudflare Workers**. Agrega el permiso **Account › D1 › Edit**. En *Zone Resources* elige `parkeaya.online`. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare › **Workers & Pages** › columna derecha, *Account ID* |
| `EXPO_TOKEN` | expo.dev › **Account settings › Access tokens › Create token** |

Recomendado: **Settings › Branches › Add rule** para `main` con *Require status checks to pass* (`api`, `app`, `e2e`). Así nada se fusiona sin pruebas en verde.

## Ejecutar lo mismo en tu computadora

```bash
cd api && npm test            # unitarias + integración
cd app && npm test            # Jest
cd e2e && npm test            # levanta API, app web y página, y corre Playwright
```
