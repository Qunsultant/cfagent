# v2 API, MCP & SupraFlo Foundation Program (#7347)

**Status:** Active (2026-12-07). **Owner:** `#CDO-mha7`.  
**Epic:** [Qunsultant/cfagent#7347](https://github.com/Qunsultant/cfagent/issues/7347)

## Architecture Principles
1. **One `OpenAPIHono` Composition Root (`src/api/v2/app.ts`):** Do **not** build per-domain Hono/Scalar instances like `huntHonoApp.ts`. Domain route modules (`src/api/v2/routes/*.ts`) mount onto the single `OpenAPIHono` app via `.route()`, sharing one middleware stack (`hono/secure-headers`, `hono/cors`, `hono/csrf`, `resolveApiCaller` + `jose` auth, Zod validation hook + `{ ok: false, code, error }` error envelope), one OpenAPI 3.1 endpoint (`GET /api/v2/openapi.json`), one Scalar UI (`GET /api/v2/docs`), and one Streamable HTTP MCP mount (`ALL /mcp/v2` via `@hono/mcp`).
2. **In-Process Service Parity (REST <-> Services <-> MCP):** Neither REST calls MCP over HTTP nor MCP calls REST over HTTP. Both execute shared domain services (`src/services/*`) and `PlatformCommandRegistry`.
3. **One Async-Job Engine (SupraFlo):** Async API and MCP jobs route through SupraFlo (`src/services/supraFloJobs.ts` -> `JobPipelineControl` / `DiscreteJobWorkflow` / `D1JobRunRecordStore`) instead of parallel `agent_mcp_jobs` (`ctx.waitUntil`) or `mas_async_jobs` loops.
4. **Cloud-Agnostic Portability:** Web-standard `Request`/`Response` + `@hono/node-server` (`src/runtime/nodeServer.ts`) run the identical `v2` app on Cloudflare Workers and Node/Docker.

## Execution Rounds
- **Round 1 ([#7348](https://github.com/Qunsultant/cfagent/issues/7348), [#7349](https://github.com/Qunsultant/cfagent/issues/7349)):** Build full `v2` core infrastructure + portable FOSS ports (`@hono/zod-openapi`, `@hono/mcp`, `@hono/node-server`, `oauth4webapi`, `jose`, `openapi-fetch`, `cockatiel`, `croner`, `big.js`, `@tanstack/react-table`) and reference slice (`/api/v2/health`, `/api/v2/me`, `/api/v2/tokens/*`, `/api/v2/auth/oauth/:provider/start`, `/api/v2/jobs*` on SupraFlo, `/api/v2/ids/resolve`, `/mcp/v2`), leaving legacy routes and `chanfana` untouched.
- **Round 2 ([#7350](https://github.com/Qunsultant/cfagent/issues/7350), [#7351](https://github.com/Qunsultant/cfagent/issues/7351)):** Migrate existing Hono/`chanfana` surfaces (`GET /api/me`, `/api/opportunity-hunt/*`, `/api/docs`) onto `v2` & retire `chanfana`; consolidate `/mcp`, `/api/mcp`, `/mcp/scanner`, `agent_mcp_jobs`, and `mas_async_jobs` onto `@hono/mcp` + SupraFlo.
- **Round 3 ([#7352](https://github.com/Qunsultant/cfagent/issues/7352)):** Migrate the remaining 11 domain families (`docs/architecture/domains/application/api-domains.md`), swap remaining custom OAuth2/HMAC/breakers/cron/money/tables to FOSS packages, move UI callers to `openapi-fetch`, and retire/delete `src/server/routes/*`, `src/security/openapiSpec.ts`, and `src/client/*Api.ts` per `docs/operations/gitops.md` §22.
