# Technology inventory — reorganized by architectural tier

The one record of what this platform is built on, organized by architectural tier. It replaces the flat `docs/architecture/foundations/technology/tech-stack.md` layout (In use now / Decided / Proposed) with per-tier USED and NOT USED groups, a Cloudflare-to-FOSS mapping for portability, and a full matrix at the end covering every technology on the platform.

## How to read it

- **Tiers (14):** UX, agentic, application, business, data, infrastructure, integration, network, observability, performance, platform, privacy, scheduling, security. Performance is a tier (performance-measurement technologies), not a subsection of observability.
- **Status (one per technology, explicit everywhere):** `Used` (in use now, verified), `Decided` (decided, not yet installed/landed), `Proposed` (proposed or recommended, not decided), `Rejected` (explicitly decided against), `Not used` (not in use; covers recommended-but-not-adopted and retired), `Unverified` (status could not be verified from the repo — do not assume).
- **Version:** the package version where it is an npm package; the binding/service name where it is a platform or hosted service (e.g. D1 binding `AGENT_DB`, Grafana Cloud free tier); `n/a — not a package` where it has no version (a method, framework, protocol, or standard).
- **Sources:** `docs/architecture/foundations/technology/tech-stack.md` (current record), `docs/architecture/technical/cloudflare-01.md`, `docs/architecture/enterprise/ADD.md`, `docs/architecture/enterprise/ADD-guidelines.md`, `docs/architecture/enterprise/agentic-IROS.md`, `docs/research/foss-data-platform-libraries.md`, `docs/supra/supralab.md`, `docs/supra/supradoc.md`, `docs/architecture/foundations/technology/tech-standards.md`, `docs/architecture/domains/observability/grafana-cloud-otlp-5164.md`, plus `package.json` and `wrangler.jsonc` on main for USED verification. Nothing is archived; these are sources, not duplicates.
- **Corrections applied (override stale doc text):** Grafana Cloud is USED in production (LGTM stack); Cloudflare Analytics Engine is OFF for performance data (owner direction 2026-11-25: Grafana only); Vectorize (`VECTOR_MEMORY`) is USED; `drizzle-zod` is DECIDED not used; Workers KV was REPLACED, first by SessionStore and then by D1 (#7385 deleted SessionStore; not used); AI Gateway, Hyperdrive, Workers Cache API are recommendations, not used. `package.json` lists only npm packages (43 dependencies + 18 devDependencies); it does not list platform services (wrangler.jsonc bindings), the runtime/toolchain, hosted services, or external APIs — those are verified from `wrangler.jsonc`, config, and the docs.
- **Cross-references:** a technology that spans tiers is listed in full under its primary tier and cross-referenced (one line) from the other tier. The matrix has exactly one row per technology.

## Technology listing — owner upload 2026-12-29 (version 1.0.0)

### Document control

| Field | Value |
|---|---|
| Version | 1.0.0 |
| Date | 2026-12-29 |
| Owner | CTO-mbshr |
| Source artifact | `technology-listing.pdf` — owner upload 2026-12-29, sha256 `54b1bc4f4eb056660c160bdbcffe60eca1227d209c8b3b20cedd7a15ca234154`; full contents merged below. Binary PDF itself pending upload: GitHub connector snapshot push is UTF-8 only and rejected the PDF, direct git push has no credentials in this environment — add the byte-identical PDF beside this document via web UI to close #9083 acceptance |
| Home | This document, the one technology listing; no duplicate listing |
| Issue | #9083, sub-issue of #7365; SupraKit related #8883 |
| Versioning | Semantic Versioning; every change increments version and adds a changelog row below |

### 1. Purpose and principles

1.1 Categorized listing of technologies, frameworks, standards, and management
models discussed, with purpose and status: In use, Candidate, Commercial,
Not chosen, Restricted (source PDF §1), mapped to this document's status
vocabulary (Used / Decided / Proposed / Rejected / Not used / Unverified).

1.2 Principles: open source for foundations; **free and open-source
technologies only — commercial options are listed explicitly and rejected on
cost, never adopted as foundations**; one mechanism per function; latest
best-of-breed subject to ecosystem compatibility; deterministic separated
from agentic; agents via MCP protocol only; API via one gateway; custom code
only where no framework covers the full requirement. Selection goal:
best in class — latest/greatest, fastest performance, secure, easy to use —
with evaluated alternatives and evidence before adoption is claimed.

1.3 **SupraKit reference.** SupraKit (proposed internal SDK standardizing
definition/generation, #8883, unpublished) must consult this listing for
relevant technologies for **building, consuming, maintaining, and
commercializing** SupraKit: creator/generator/validator/operator/consumer
surfaces, bindings, SDK generation, agentic UI, quality/delivery, and
management/measurement models. SupraKit documents point here; they do not
restate a second technology list. Commercial SDK generators below are
rejected on cost for SupraKit foundations.

### 2. Financial ledger and payments

| Technology | Purpose | Disposition |
|---|---|---|
| TigerBeetle | Financial-transactions database, deterministic idempotent transfers, fixed schema | Proposed — leading candidate, FOSS |
| Formance Ledger | Programmable ledger on PostgreSQL, customizable posting rules | Proposed — candidate, FOSS |
| Numscript | Formance proprietary posting language, not an international standard | Proposed only with Formance; proprietary-language risk named |
| Blnk | Inflight/scheduled, monitors, reconciliation | Proposed — candidate, simpler/younger, FOSS |
| Mojaloop | Payments switch, not a ledger | Rejected — not chosen, outdated |

One ledger only: TigerBeetle for correctness/throughput/idempotency;
Formance for customization. Decision open (§11.1), not decided here.

### 3. Languages and runtimes

| Technology | Purpose | Disposition |
|---|---|---|
| Zig | Systems language, TigerBeetle implementation | Proposed with TigerBeetle, FOSS |
| C / C++ / C# | Comparison only | Not used |
| Go | Formance/Blnk implementation | Proposed with those candidates, FOSS |
| TypeScript 5.9.3 | Platform language, one compiler | Used |
| Node.js 26 | Runtime in Docker | Used |
| Docker / docker-compose | Local runtime, Docker only | Used |

### 4. API gateway and web frameworks

| Technology | Purpose | Disposition |
|---|---|---|
| Hono 4.13.27 | Gateway, Web-standards, small, fast cold start, edge-suited, scales beyond edge | Used, FOSS |
| @hono/mcp | MCP in gateway; holds Hono 5 | Used, FOSS |
| @hono/zod-openapi 1.6.4 | Zod generates OpenAPI | Used, FOSS |
| Fastify | High-throughput Node | Proposed — candidate, FOSS |
| NestJS | Full-suite opinionated | Rejected — not chosen |
| OpenAPI | API specification | Used, open standard |
| Idempotency-Key | Stored-result replay in SupraVia middleware | Decided — required, not consistently implemented, not provided by Hono |

Generated routes make a framework change a medium generator-adapter change.

### 5. Schema, validation, and data

| Technology | Purpose | Disposition |
|---|---|---|
| Zod | One schema per operation | Used, FOSS |
| Drizzle ORM | Schema, generate-only migrations | Used, FOSS |
| Cloudflare Workers | Edge runtime | Used — platform service, portability mapping below |
| Cloudflare D1 | Authoritative deterministic store, no DO-to-D1 data migration | Used — platform service |
| Cloudflare R2 | Object storage, SupraFlo R2 modes | Used — platform service |
| Cloudflare Durable Objects | Agentic/reasoning only | Used, Restricted — deterministic work exits DO |
| Cloudflare Agents SDK | Agent runtime | Used, FOSS kit |
| SQLite | D1/DO foundation | Used, FOSS |

### 6. SDK and code generation

| Technology | Purpose | Disposition |
|---|---|---|
| Custom operations generator | Definition+Zod generates API/MCP/OpenAPI/client/SupraReg/tests/catalogue | Used — no external generator covers the full definition-to-surfaces mechanism |
| SupraKit | Internal SDK standardizing definition/generation | Proposed, unpublished (#8883) |
| Fern | SDK generator | **Rejected — commercial, no longer open source; rejected on cost** |
| Speakeasy | SDK/MCP, AI control plane, identity, security | **Rejected — commercial; rejected on cost** |
| Stainless | SDK generator | **Rejected — commercial; rejected on cost** |
| OpenAPI Generator | Spec-based generation | Proposed — FOSS candidate, client slice only |
| Kubb | TypeScript-first OpenAPI generation | Proposed — FOSS candidate |
| Hey API | TypeScript client generation | Proposed — FOSS candidate |
| openapi-typescript | Client type generation | Not used — installed but retired |
| openapi-fetch 0.17.0 | Typed client runtime | Used, FOSS |

### 7. Agentic, MCP, Copilot, and models

| Technology | Purpose | Disposition |
|---|---|---|
| MCP | Agent consumption over protocol only, built-in MCP client | Used, open protocol |
| CopilotKit | Agent-native React UI, human-in-the-loop | Proposed — FOSS candidate, not evaluated; commercial cloud rejected on cost |
| Vercel AI SDK | Streaming, tool calling, structured output | Proposed — FOSS candidate |
| LiteLLM | Model router, one configurable port | Decided — intended, FOSS |
| Ollama | Local model provider behind configurable port | Proposed — FOSS provider option |
| OpenAI | Model provider behind configurable port | Provider option only, never hard-route, never a foundation |
| Cloudflare Workers AI | Model provider behind configurable port | Provider option only, never hard-route |

### 8. UI, API exploration, and build

| Technology | Purpose | Disposition |
|---|---|---|
| Fluent UI | SupraExp, UI generated from Zod | Used, FOSS |
| Scalar | API exploration | Used, FOSS |
| Vite | Client build | Used, FOSS |
| React | UI layer | Used, FOSS |

### 9. Test, quality, and delivery

| Technology | Disposition |
|---|---|
| Vitest, Playwright, Prettier | Used, FOSS |
| CodeQL, GitHub Actions, Dependabot, GitHub.dev, Slack | Used — hosted tooling, not platform foundations |
| Codespaces | Rejected — not chosen |

### 10. Management and measurement models

COBIT; Balanced Scorecard; McKinsey/BCG/Deloitte; EFQM/Baldrige/Shingo;
CMMI; ISO/TOGAF; ITIL; OKR/KGI/KPI/KRI/CSF; SLI/SLO/SLA; DORA. Models over
one measures registry, not technologies; commercial consultancy frameworks
are reference models only, never adopted as paid foundations.

### 11. Decisions required (open, not decided here)

1. Ledger: TigerBeetle or Formance, one only.
2. Idempotency-Key once in SupraVia.
3. Retain custom generator; Kubb/Hey API client slice only; publish SupraKit.
4. Evaluate CopilotKit/Vercel AI SDK before adoption.
5. Fern/Speakeasy/Stainless excluded as foundations — rejected on cost.

### 12. Changelog

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 2026-12-29 | Owner-uploaded technology-listing.pdf (3 pages, 11 sections, sha256 recorded above) merged additively into this one home (#9083); commercial options listed rejected on cost; SupraKit reference §1.3. |

## Portability (ADR — to be filed)

The stack must run on Docker Compose locally before it can deploy on Cloudflare, and it must be portable across GCP, AWS, and Azure, with no dependency on Cloudflare at all except its FOSS kits (Agents SDK, ThinkAgents/Think, workerd, wrangler/miniflare). The governing ADR is to be filed (no ADR number assigned yet); it is carried by issues #7433 (Local Docker Compose deployment), #7434 (Multi-cloud runtime portability architecture), #7440 (Multi-cloud deployment manifests and runtime parity), and #5277 (J-stack portability). The "Cloudflare to FOSS mapping (portability)" section below is the per-service plan for that portability: every Cloudflare service has a named FOSS equivalent, or an honest "no FOSS equivalent named yet". A draft of the ADR is prepared alongside this inventory and is filed separately once numbered.

## UX — presentation tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| React + React DOM | ^19.0.0 | The UI library; every client panel is built from it. | Used | `src/client/`, 370 `.tsx` panels; `package.json` |
| Vite + @vitejs/plugin-react | ^6.0.0 / ^4.3.0 | The frontend build; fast dev and production bundling for the client. | Used | `vite build`, `vite.config.ts`; `package.json` (devDep) |
| Fluent UI React | ^9.75.1 | The client component library; panels build only from its primitives with token-only styling. | Used | `src/client/components/ui/`; `package.json` |
| @tanstack/react-table | 9.3.1 | Headless client tables; replaces hand-rolled table code in panels. | Used | Adopted 2026-12-07 (#7347/#7348); `package.json` |
| lightweight-charts | 5.3.0 | TradingView charting for price/IV series in panels. | Used | Client charts; `package.json` |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| uPlot | n/a — not a package | Tiny charting alternative for price/IV series, if lightweight-charts is ever replaced. | Proposed | tech-stack.md Proposed (Tier 2) |
| AG-UI | n/a — not a package (protocol) | Agent–UI protocol for agentic UX surfaces. | Proposed | ADD-guidelines.md Agentic UX (#3082, CPO lane); evaluated under #3142 |
| A2UI | n/a — not a package (protocol) | Agent–UI protocol for agentic UX surfaces. | Proposed | ADD-guidelines.md Agentic UX (#3082); evaluated under #3142 |
| axe-core | n/a — not a package | Automated accessibility test aid for panels (not a substitute for keyboard/screen-reader review). | Proposed | ADD.md §5.4.1, §5.4.16 — candidate only, not adopted |
| WCAG 2.2 AA | 2.2 AA (standard) | Accessibility target for supported web journeys; the bar panels must meet. | Decided | ADD.md §10.4 (Selected); tech-standards.md §4 (Required product target) |

## Agentic — agent runtime tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Agents SDK (`agents` package) | 0.32.0 | The agent runtime; Durable Object agents run on it. | Used | Agent runtime (Durable Object agents); `package.json`; ADD.md §5.2 |
| Cloudflare Think (`@cloudflare/think`) | 0.23.0 | Agentic runtime (ThinkAgents) for reasoning agents. | Used | ThinkAgents; `package.json` |
| Cloudflare AI Chat (`@cloudflare/ai-chat`) | 0.12.0 | AI chat runtime for conversational agent surfaces. | Used | AI chat; `package.json` |
| Cloudflare Voice (`@cloudflare/voice`) | ^0.5.0 | Voice runtime for voice agent surfaces. | Used | Voice; `package.json` |
| Vercel AI SDK (`ai`, `@ai-sdk/react`, `workers-ai-provider`) | ai 7.0.123, @ai-sdk/react 4.0.126, workers-ai-provider 4.0.0 | AI chat and model calls on Workers AI from the client and server. | Used | AI chat / model calls on Workers AI; `package.json` |
| Workers AI (`AI` binding) | n/a — platform service (binding `AI`) | On-edge model inference (LLM + embeddings) for agents. | Used | `wrangler.jsonc` `ai` binding; models incl. `@cf/zai-org/glm-4.7-flash`, `@cf/baai/bge-m3` (embeddings) |
| PortThink (Think/Agents SDK runtime) | n/a — not a package (runtime pattern) | The thin reasoning host for agent classes in `src/agents/`; retained only where a DO primitive is required. | Used | ADD.md §1, §5.1, §5.2 — 12 agent classes observed |
| MCP (Model Context Protocol) | n/a — not a package (protocol) | The protocol for MCP tool servers and clients; the one MCP door. | Used | ADD.md §10.4 ("MCP/A2A code is present"); `@modelcontextprotocol/sdk` |
| A2A (Agent-to-Agent protocol) | n/a — not a package (protocol) | Agent-to-agent communication protocol. | Used | ADD.md §10.4 ("MCP/A2A code is present"); canonical deployment to be validated before describing as live |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| LangGraph | n/a — not a package | Graph agents with durable execution; the FOSS agent-framework choice if the platform ever leaves the edge. | Proposed | IROS §9(d) ADOPT for graph agents; pair with Temporal/DBOS |
| CrewAI | n/a — not a package | Role-based agent crews. | Proposed | IROS §9(d) ADOPT/ADAPT |
| Mastra | n/a — not a package | Agent framework (open-core; avoid the `ee/` enterprise part). | Proposed | IROS §9(d) ADAPT — open-core; avoid `ee/` |
| AutoGen | n/a — not a package | Agent framework (Microsoft, archived). | Rejected | IROS §9(d) DO NOT ADOPT; evaluate Microsoft Agent Framework instead |
| Microsoft Agent Framework | n/a — not a package | AutoGen's successor; the framework to evaluate if a graph/crew framework is needed. | Proposed | IROS §9(d) Evaluate (named in the AutoGen row) |
| Temporal (server + SDKs) | n/a — not a package | Durable orchestration core (self-hosted); exactly-once side effects via idempotent activities. | Proposed | IROS §9(a) ADOPT as durable core (self-host); §10.2 primary choice |
| DBOS Transact | n/a — not a package | Durable orchestration (Postgres-native) as an alternative durable core. | Proposed | IROS §9(a) ADOPT if Postgres-centric; §10.2 primary choice |
| Restate (server) | n/a — not a package | Durable orchestration (source-available); an alternative durable core. | Proposed | IROS §9(a) ADAPT with counsel — source-available, not FOSS |
| Inngest (server/CLI) | n/a — not a package | Durable orchestration (source-available); an alternative durable core. | Proposed | IROS §9(a) ADAPT — source-available server; adopt SDKs + hosted, or accept SSPL |
| AWS Step Functions | n/a — not a package (hosted service) | Durable orchestration on AWS; only relevant if AWS-native. | Proposed | IROS §9(a) GAP — no FOSS equivalent; adopt only if AWS-native |
| ReAct / tool loops | n/a — not a package (pattern) | Bounded agent reasoning loops with steps, budgets, deadlines, stop conditions. | Decided | ADD.md §10.5 — target rule |
| Supervisor-worker / delegation | n/a — not a package (pattern) | Explicit agent task delegation with IDs, budgets, ownership, cancellation. | Decided | ADD.md §10.5 — target rule |
| Reflection / self-correction | n/a — not a package (pattern) | Bounded agent re-evaluation under explicit criteria; never self-approval of external actions. | Decided | ADD.md §10.5 — target rule |
| Adaptation, learning and RSI | n/a — not a package (pattern) | Outcome capture and change proposals through offline evaluation/issues/PRs/owner review; no runtime self-modification. | Decided | ADD.md §10.5 — target rule |
| Agent Mesh program #2225 | n/a — not a package (program/model) | The invocation model (channels, turns, doors, agents) for the agent fleet. | Decided | ADD-guidelines.md Agentic architecture; landed via #2256 |
| Think vs DO | n/a — not a package (decision topic) | The decision of when an agent runs on Think vs a Durable Object. | Decided | ADD-guidelines.md Agentic architecture; placed for #1926 |
| Alpaca MCP | n/a — not a package | MCP tool server for Alpaca (broker) tools. | Proposed | IROS §10.2 item 2 — named, no license/verdict stated |
| Public MCP | n/a — not a package | MCP tool server for Public.com tools. | Proposed | IROS §10.2 item 2 — named, no license/verdict stated |

## Application — application code tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| TypeScript | ^5.7.0 | The language for the whole codebase; type safety end to end. | Used | `src/`, `src/client/`; `package.json` (devDep) |
| Node.js | 22 | The runtime for CI test/build and the local toolchain. | Used | CI Test & Build (Node 22); tech-stack.md |
| Hono | 4.13.19 | The one web framework; the API layer (routing + built-in middleware). | Used | `src/api/v2/`, `OpenAPIHono` app; adopted 2026-12-07 (#7347/#7348); `package.json` |
| @hono/zod-openapi | 1.6.4 | The one validation + spec path for routes; validates and generates the OpenAPI 3.1 spec from the same zod schema. | Used | `createRoute` in routes; adopted 2026-12-07; `package.json` |
| @hono/mcp | 0.4.0 | The MCP door; Streamable HTTP MCP mounted inside Hono over the MCP SDK, same zod schemas as REST so contracts cannot drift. | Used | MCP mounting in Hono; adopted 2026-12-07; `package.json` |
| @hono/node-server | 2.1.11 | Portable Node/Docker entrypoint only; never in the Worker path. | Used | `src/runtime/nodeServer.ts`; adopted 2026-12-07; `package.json` |
| @scalar/hono-api-reference | 0.12.26 | The one docs UI (Scalar) for the API spec. | Used | Live at `/api/docs` and `/api/v2/docs`; `package.json` |
| openapi-fetch + openapi-typescript | 0.17.0 / ^7.13.0 | The one typed client; generates spec types from the OpenAPI spec. | Used | `createPlatformApiClient` (`src/client/v2/apiClient.ts`); `npm run gen:openapi`; `package.json` |
| oauth4webapi | 3.8.9 | The OAuth protocol library under the platform's own auth (PKCE); protocol, not an auth system. | Used | `src/security/oauth2Core.ts`, `src/security/v2/oauthClient.ts`; `package.json` |
| jose | 6.2.17 | The one JWT library; v2 HS256 tokens and the Apple client secret. | Used | `src/security/v2/tokenService.ts`; ADR 0034 D4; `package.json` |
| Zod | ^4.1.8 | Validation everywhere (request shapes, schedule payloads, screening schemas). | Used | `src/trading/screeningSchemas.ts` and throughout; `package.json` |
| cockatiel | 4.0.0 | Retry / circuit-breaker / timeout / bulkhead policies behind resilience ports. | Used | Adopted 2026-12-07 (#7347/#7348); `package.json` |
| croner | 11.1.0 | Timezone-aware cron parsing and next-run math. | Used | Adopted 2026-12-07 (#7347/#7348); `package.json`; see also Scheduling |
| big.js | 7.0.1 | Decimal-exact monetary boundary calculations; stops float rounding at order/draft boundaries. | Used | Adopted 2026-12-07 (#7347/#7348); `package.json` |
| csv-stringify | ^6.9.0 | CSV rendering for report output (the SupraDoc CSV renderer). | Used | ADOPTED 2026-12-03 (#7152); `package.json` |
| Vitest + @cloudflare/vitest-plugin | ^5.0.3 / ^1.4.11 | Tests, including the workerd suite and coverage. | Used | `test:pins`, workerd suite; `package.json` (devDep) |
| @vitest/coverage-v8 | ^5.0.3 | Test coverage measurement. | Used | `package.json` (devDep) |
| jsdom | ^30.1.3 | DOM environment for client tests. | Used | `package.json` (devDep) |
| ESLint + typescript-eslint | ^9.39.5 / ^8.72.2 | Linting for the codebase. | Used | `package.json` (devDep) |
| @cloudflare/workers-types | 5.20261031.1 | TypeScript types for Cloudflare Workers bindings. | Used | `package.json` (devDep) |
| TypeScript type definitions (@types/react, @types/react-dom, @types/big.js) | ^19.0.0 / ^19.0.0 / ^7.0.0 | Type definitions for React, React DOM, and big.js. | Used | `package.json` (devDep) |
| JSON Schema / OpenAPI | n/a — not a package (spec) | Generated contract representations; adapters, not competing definitions. | Used | ADD.md §8.2 — generated representations are adapters |
| `/openapi.json` (generated spec) | n/a — not a package (generated artifact) | The machine-readable list of every route and schema; components come only from the zod registry. | Used | `buildOpenApiSpec`; api-model-stack.md §2 — the generated spec, served from the one stack |
| MCP catalogue (`inputSchema` derived from `zodSchema`) | n/a — not a package (generated catalogue) | The MCP tools' schemas, derived from zod at catalogue build so they cannot drift from the API schemas; no hand-written `jsonSchema` literals. | Used | G1 (#7055, merged) — 151 hand-written `jsonSchema` literals deleted; api-model-stack.md §2 |
| Framework-free contract handlers | n/a — not a package (pattern) | Business logic unchanged behind the door; a handler imports no framework; the adapter is the only framework touchpoint. | Used | `src/api/handlerContract.ts`, `src/api/handlers/` (SupraFlo); api-model-stack.md §2 |
| UniversalEnvContext | n/a — not a package (config mechanism) | The one universal env context; resolves run/session/user/runtime/env/file/built-in config. | Used | `src/config/environment.ts`, `resolveUniversalContext`; ADD-guidelines.md Changelog (2026-11-25) |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| @hono/zod-validator | 0.9.1 | Shared validation helper for routes (decided for that helper only). | Not used | Installed but NOT YET USED — 0 imports in `src/` (only a comment in `src/api/requestValidation.ts`); routes validate through `@hono/zod-openapi`; `package.json` |
| @hono/otel | n/a — not a package | Automatic HTTP server spans on the Hono app, feeding the existing OTLP pipeline. | Decided | tech-stack.md Decided 2026-12-08 (#7396); not installed; landing issue TBD |
| @hono/cloudflare-workers | n/a — not a package | `upgradeWebSocket` replacing manual `WebSocketPair` plumbing. | Decided | tech-stack.md Decided 2026-12-08 (#7396); not installed; landing issue TBD |
| @hono/oidc-auth | n/a — not a package | OIDC provider integration for the Hono app. | Decided | tech-stack.md Decided 2026-12-08 (#7396); not installed; landing issue TBD |
| @hono/graphql-server | n/a — not a package | GraphQL API surface on Hono. | Decided | tech-stack.md Decided 2026-12-08 (#7396); not installed; landing issue TBD; no GraphQL API exists yet |
| Hono with fiberplane | n/a — not a package (dev tool) | Dev-time API inspection/debugging tool, not a package install. | Decided | tech-stack.md Decided 2026-12-08 (#7396); landing TBD |
| chanfana | retired (removed from `package.json`) | The former OpenAPI generator; superseded by `@hono/zod-openapi`. | Rejected | tech-stack.md Decided — Retired 2026-12-07 (#7350); `src/api/honoAdapter.ts` and `src/api/huntHonoApp.ts` migrated. NOTE: `docs/architecture/domains/application/api-model-stack.md` §2 still names chanfana in its target-stack table for "OpenAPI generation + request validation from zod" — that one row is stale and needs correcting to `@hono/zod-openapi`. Do not list chanfana as in use anywhere. |
| Swagger (docs UI) | n/a — not a package | The former docs UI; retired in favour of Scalar. | Rejected | api-model-stack.md §2 — "Swagger is retired"; #6801 (merged as PR #7179) — Scalar at `/api/docs` |
| SupraWay (`docs/supra/supraway.md`) | n/a — not a package (method/guide) | The one route-building way: one adapter, framework-free handlers, auth resolved once, bodies validated from zod, one error shape. | Decided | api-model-stack.md §2 (the one route-building way); ADD-guidelines.md Application architecture — referenced as the way to build |
| zod v4 `z.toJSONSchema()` | n/a — not a package (built into zod v4) | Generates JSON Schema from zod schemas, replacing hand-written jsonSchema+zodSchema pairs in MCP tools. | Proposed | tech-stack.md Proposed (Tier 1); already on zod ^4.1.8, no new dependency |
| fast-check | n/a — not a package | Property-based tests for parsers (cron, order-type mapping, trigger vocabulary). | Proposed | tech-stack.md Proposed (Tier 2) |
| papaparse | n/a — not a package | Parsing arbitrary user CSV (inbound only). | Proposed | tech-stack.md Proposed — only if arbitrary user CSV parsing is needed |
| date-fns (+ date-fns-tz) | n/a — not a package | Time-zone / session-boundary date math (ET midnight token cliff, pre/post-market windows). | Proposed | tech-stack.md Proposed (Tier 2); Temporal is the long-term answer |
| dayjs | n/a — not a package | DTE/expiry date math, if it grows beyond the current UTC helpers. | Proposed | tech-stack.md Proposed — only if date math grows; current `daysUntil` is a few UTC lines |
| cron-parser | n/a — not a package | Schedule preview / next-run computation from cron strings. | Proposed | tech-stack.md Proposed — only if schedule preview is added; repo stores cron strings but does not parse them today |
| decimal.js | n/a — not a package | Money precision, if it becomes an explicit requirement. | Proposed | tech-stack.md Proposed — only if money precision is required |
| mathjs | n/a — not a package | Math functions for the handful of uses in the codebase. | Proposed | tech-stack.md Proposed — heavy for the handful of functions used |
| jstat | n/a — not a package | Statistics/distributions library. | Proposed | tech-stack.md Proposed — old, untyped; @stdlib is the better source |
| DDD + hexagonal / ports-and-adapters | n/a — not a package (method) | Keeps domain services cohesive and isolates Cloudflare/provider variation behind ports. | Decided | ADD.md §10.4 — Selected |
| SOLID / GRASP / GoF | n/a — not a package (method) | Design guides for the codebase; patterns are guides, not mandatory class inventories. | Decided | ADD.md §10.4 — Selected |
| Contract-first, API-native, composability, enterprise integration patterns | n/a — not a package (method) | Version HTTP/MCP/A2A/webhook/queue/Workflow contracts; idempotency, correlation, adapter, saga where failure semantics require them. | Decided | ADD.md §10.4 — Selected |
| One API server (#5387) | n/a — not a package (architecture decision) | One router, one IAAA middleware chain, one OpenAPI spec, one validation layer; no duplicated rules. | Decided | ADD-guidelines.md Packaging and deployment; issue #5387 |
| One MCP server (#5386) | n/a — not a package (architecture decision) | One MCP server (fully secure, AOP-compliant, ADD.md-compliant). | Decided | ADD-guidelines.md Packaging and deployment; issue #5386 |
| 15-factor application methodology | n/a — not a package (method) | The repository's factor numbering for application design; no whole-system compliance score asserted. | Decided | ADD.md §10.4, §10.1 — Selected/applied |
| AOP / cross-cutting aspects | n/a — not a package (method) | Exception handling, coded outcomes/messages, structured/redacted logging, externalized config, security, transaction management at composition boundaries. | Decided | ADD.md §10.4, §5.4.13 — Selected |
| Semantic layer and distributed learning/data pipelines | n/a — not a package (method) | Canonical meaning/source records in governed services/D1; search/embedding/analytics as projections. | Decided | ADD.md §10.4 — Selected as approach |

## Business — business architecture tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| (none as a product technology) | — | No product technology is in use in the business tier; business capabilities are documented in `docs/supra/supralab.md` §4 and `docs/supra/product-master.md`, and their runtime stack is the Cloudflare mapping in supralab.md §3 (see Platform). | — | — |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| BIZBOK | n/a — not a package (method) | Capability and value-stream mapping for the business architecture. | Decided | ADD.md §10.4 — Selected |
| BABOK | n/a — not a package (method) | Requirements and acceptance criteria for business capabilities. | Decided | ADD.md §10.4 — Selected |
| BPM CBOK | n/a — not a package (method) | Process ownership and business process mapping. | Decided | ADD.md §10.4 — Selected |
| Product architecture | n/a — not a package (method) | Connects user journey/feature to capability, contract, service, data, entitlement, owner, evaluation. | Decided | ADD.md §10.4 — Selected |

## Data — data tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Cloudflare D1 (`AGENT_DB`, database `agentdb`) | n/a — platform service (binding `AGENT_DB`, database_id `8d1bebf1-b2c4-4a55-8673-03140afb8023`) | The relational store and system of record for durable application data (ADR 0040); migrations in `src/data/migrations`. | Used | `wrangler.jsonc` `d1_databases`; ADD.md §2.2 |
| Drizzle ORM (`drizzle-orm`) | ^0.45.4 | The single ORM for D1; type-safe queries and the schema definition (`src/data/drizzleSchema.ts`). | Used | Data access, D1 standard (ADR 0032); `package.json`; IROS §9(c) ADOPT |
| Drizzle Kit (`drizzle-kit`) | ^0.31.11 | The migration CLI; generates SQL migrations from the Drizzle schema. | Used | `drizzle.config.ts`, `generate` into `src/data/migrations/`; `package.json` (devDep) |
| SQLite | n/a — not a package (dialect, public domain) | The embedded/edge SQL dialect; D1 and Durable Object SQLite both run it. | Used | IROS §9(c) ADOPT for embedded/edge state; D1/DO SQLite |
| Cloudflare Vectorize (`VECTOR_MEMORY`, index `vector-memory`) | n/a — platform service (binding `VECTOR_MEMORY`) | Vector search / semantic long-term memory (1536-dim embeddings, cosine similarity, per-tenant). | Used | `wrangler.jsonc` `vectorize` (PR #6); ADD.md §2.2; cloudflare-01.md §4.5 ("`VECTOR_MEMORY` index in use") — note: zero hits in the old tech-stack.md; added here |
| Cloudflare AI Search (`AI_SEARCH`, namespace `default`, instance `screener-search`) | n/a — platform service (binding `AI_SEARCH`) | Corpus search over R2 documents (FINRA 4210, OCC ODD, order-types reference); auto-indexing/search over R2 PDFs. | Used | `wrangler.jsonc` `ai_search_namespaces` (#1169); ADD.md §2.2; cloudflare-01.md §4.6 |
| Cloudflare R2 (`REPORTS_BUCKET`, bucket `iros`) | n/a — platform service (binding `REPORTS_BUCKET`) | Object storage for report PDFs, XLSX/CSV exports, and corpus/raw artifacts; zero egress fees. | Used | `wrangler.jsonc` `r2_buckets` (#605); ADD.md §2.2 (bucket `iros` — the old tech-stack.md said `screener`, stale) |
| D1 identity/credential tables (`iaaa_sessions`, `iaaa_broker_tokens`, …) | n/a — D1 tables | The session and broker credential store (encrypted OAuth tokens, session lifetimes); replaced Workers KV, then SessionStore (#7385). | Used | `src/data/drizzleSchema.ts`; ADD.md §2.2 |
| mini-ORM (in-repo) | n/a — not a package (in-repo code) | The former Durable Object data-access standard; being retired in favour of Drizzle as the single ORM. | Used | Data access, Durable Object standard (ADR 0032); retiring per the one-ORM ruling (2026-12-05) |
| Cloudflare Basin (analytics lake) | n/a — platform service (Basin catalog + Pipelines on R2 bucket `cfagent-analytics`) | The analytics tier (not a database) — an append-only copy of selected feed artifacts (technicals bars archive) answering historical questions the pruned D1 tables cannot; derived, best-effort, lossy by design. D1 keeps OLTP; DO SQLite keeps per-object transactional state. | Used | `src/data/analyticsLakePorts.ts` (port), `src/data/basinLakeAdapter.ts` (Basin Pipelines streams), `src/aspects/analyticsLakeAspect.ts` (archiving aspect), `src/data/createAnalyticsLakePorts.ts` (composition root), `src/config/analyticsLakeConfig.ts`; `docs/operations/analytics-lake-basin.md`; #5813/#5814/#5816; catalog on R2 bucket `cfagent-analytics`, stream `analytics_events`, sink `analytics_sink` (roll-interval 30, namespace `market_data`, table `technicals_bars`), pipeline `analytics_pipeline` |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| DAMA-DMBOK / data governance | n/a — not a package (method) | Domain ownership, definitions, lineage, quality, lifecycle, retention, access, stewardship for data. | Decided | ADD.md §10.4 — Selected |
| drizzle-zod | n/a — not a package | Generates zod validation schemas from Drizzle tables, so validation matches the DB by construction. | Decided | tech-stack.md Decided 2026-12-08 (#7396) for ALL tables; landing inside #7388; not installed |
| drizzle-typebox | n/a — not a package | Generates TypeBox schemas from Drizzle tables (alternative validator generator). | Proposed | Drizzle validator package; at most one validator generator will be adopted |
| drizzle-valibot | n/a — not a package | Generates Valibot schemas from Drizzle tables (alternative validator generator). | Proposed | Drizzle validator package; at most one validator generator will be adopted |
| drizzle-arktype | n/a — not a package | Generates ArkType schemas from Drizzle tables (alternative validator generator). | Proposed | Drizzle validator package; at most one validator generator will be adopted |
| drizzle-seed | n/a — not a package | Deterministic test-data generation (seedable pRNG) for Drizzle tables. | Proposed | Drizzle package; test-data only if adopted, not the canonical seed mechanism |
| drizzle-graphql | n/a — not a package | GraphQL support for Drizzle schemas. | Proposed | Drizzle package; unrelated to schema management; no GraphQL API exists |
| eslint-plugin-drizzle | n/a — not a package | Lint rules for Drizzle codebases. | Proposed | Drizzle package; future lint guardrail only, if adopted |
| PostgreSQL | n/a — not a package | System of record (relational) if the platform ever leaves D1; the IROS durable-core companion. | Proposed | IROS §9(c) ADOPT as system of record; §10.2 item 4 |
| libSQL / Turso | n/a — not a package | Edge SQLite (libSQL-compatible) for edge state. | Proposed | IROS §9(c) ADOPT/ADAPT for edge SQLite |
| MinIO | RELEASE.2025-10-15T17-29-55Z (last tagged community release, 2025-10-15; AGPLv3) | S3-compatible object storage. SUPERSEDED by RustFS (user decision 2026-12-09). Kept here only as the rejected candidate: the community edition is archived and no longer maintained (repo archived 2026-04-25; no new binaries/images; Docker Hub images deleted 2026-09-11); the maintained successor AIStor is proprietary, not open source. | Rejected | Superseded by RustFS (user decision 2026-12-09); portability work #7434/#7440 |
| RustFS | 1.0.1 (Oct 2026; Apache 2.0) | S3-compatible object storage — the decided FOSS replacement for Cloudflare R2. Single binary / single Docker container; the most S3-compatible of the lightweight options (published tested S3 compatibility matrix: buckets, objects, multipart, presigned URLs, versioning, Object Lock, lifecycle, CORS, tags, server-side encryption). The store behind the new S3 adapter. Caveat: young (1.0 in Sep 2026), least battle-tested of the options; SeaweedFS is the proven fallback. | Decided | User decision 2026-12-09; portability work #7434/#7440 |
| AWS S3 SDK (`@aws-sdk/client-s3`) | v3 (latest; pin at adoption) | The S3 client library for the new S3 adapter implementing the `BlobStore` port (`src/services/blobStorePorts.ts`). Endpoint-configurable, so R2, RustFS, or AWS S3 sit behind the same port with no application-code change. The existing R2 adapter (`blobStoreR2Adapter.ts`) cannot be reused for RustFS — it calls the Workers R2 binding API (`env.REPORTS_BUCKET`), not S3 over HTTP; zero `S3Client` usage exists in the repo today. | Decided | User decision 2026-12-09; portability work #7434/#7440 |
| DuckDB | n/a — not a package (MIT) | Analytical query over R2 Parquet (discovery/analytics); replaces DataStudio's analytical half. | Proposed | IROS §9(c) ADOPT for analytics/backtest compute; FOSS §4/§6/§7 Fits as-is (library) / dockerized sidecar, rank 1 |
| ClickHouse | n/a — not a package | Tick/columnar analytics (queries S3 directly). | Proposed | IROS §9(c) ADOPT for tick/columnar analytics; FOSS §4 Conditional / not a product (duplicates DuckDB's job) |
| Valkey | n/a — not a package (BSD-3-Clause) | Redis-compatible FOSS cache/queue. | Proposed | IROS §9(c) ADOPT as Redis-compatible FOSS cache/queue |
| Redis | n/a — not a package | Cache/queue (the incumbent Redis-compatible API). | Rejected | IROS §9(c) ADAPT/AVOID as FOSS — use Valkey instead (tri-license RSALv2/SSPLv1/AGPLv3) |
| Dragonfly | n/a — not a package | Cache (source-available). | Proposed | IROS §9(c) ADAPT with counsel — source-available (BSL 1.1) |
| pgvector | n/a — not a package | Vector search as a Postgres extension, up to a few M vectors. | Proposed | IROS §9(c) ADOPT if already on Postgres |
| Qdrant | n/a — not a package | Dedicated vector search, if dedicated search outgrows pgvector. | Proposed | IROS §9(c) ADOPT for dedicated vector search; §10.2 item 4 |
| Milvus | n/a — not a package | Billion-scale vector search. | Proposed | IROS §9(c) ADOPT for billion-scale vectors |
| Chroma | n/a — not a package | Dev/small vector search and RAG. | Proposed | IROS §9(c) ADOPT for dev/small RAG only |
| Weaviate (core) | n/a — not a package | Vector search (open-core). | Proposed | IROS §9(c) ADAPT (open-core) |
| DataHub | n/a — not a package | Full data catalog (metadata management). | Proposed | FOSS §1/§6 Does not fit (Kafka + Elasticsearch/OpenSearch + MySQL/Postgres + 7+ containers; no SQLite/D1) |
| OpenMetadata | n/a — not a package | Full data catalog. | Proposed | FOSS §1/§6 Does not fit (now) — Java server + MySQL/Postgres + Elasticsearch/OpenSearch + Airflow |
| Amundsen | n/a — not a package | Data catalog (Lyft, LF AI & Data). | Rejected | FOSS §1/§6 Does not fit — archived Sept 2026; do not adopt |
| Apache Atlas | n/a — not a package | Data catalog (Hadoop-centric). | Proposed | FOSS §1/§6 Does not fit (HBase/JanusGraph + Solr + Kafka + ZooKeeper) |
| ODD Platform | n/a — not a package | Full data catalog (the only full catalog that fits; deferred). | Proposed | FOSS §1/§6/§7 Fits dockerized as sidecar (deferred; adopt last, when the D1-table catalog is outgrown) |
| Unity Catalog OSS | n/a — not a package | Lakehouse data catalog. | Proposed | FOSS §1/§6 Does not fit |
| CKAN | n/a — not a package | Dataset-publishing portal catalog. | Proposed | FOSS §1/§6 Does not fit |
| Magda | n/a — not a package | Federated public-data catalog. | Proposed | FOSS §1/§6 Does not fit |
| Datasette | n/a — not a package | Read-only viewer on exported snapshots; most direct DataStudio-viewer replacement. | Proposed | FOSS §1/§6/§7 Fits dockerized as sidecar |
| Egeria | n/a — not a package | Data catalog / governance framework. | Proposed | FOSS §1/§6 Does not fit |
| OpenLineage (spec + clients) | n/a — not a package | Lineage as client-only JSON events into D1; zero new infrastructure. | Proposed | FOSS §2/§6/§7 Fits as-is; §7 rank 3 |
| Marquez | n/a — not a package | OpenLineage reference backend / lineage viewer. | Proposed | FOSS §2/§6 Fits dockerized as sidecar; optional later as viewer |
| sqllineage | n/a — not a package | Static SQL parsing for lineage (CI library). | Proposed | FOSS §2/§6 Fits as-is (CI library) |
| SQLGlot (`lineage`) | n/a — not a package | Static SQL parsing for lineage (CI library). | Proposed | FOSS §2/§6 Fits as-is (CI library) |
| dbt lineage | n/a — not a package | Lineage from dbt `manifest.json`. | Proposed | FOSS §2 — no server, but needs a dbt project; no §6 verdict stated |
| GX Core (Great Expectations) | n/a — not a package | Data quality via declarative Expectation suites on exported snapshots. | Proposed | FOSS §3/§6/§7 Fits dockerized / CI sidecar; §7 rank 4 (GX Cloud discontinued 1 Jun 2026) |
| Soda Core | n/a — not a package | Data quality / YAML data contracts. | Rejected | FOSS §3/§6 Does not fit a strict FOSS policy — Elastic License 2.0 since Jan 2026, source-available not OSI |
| dbt tests (+ dbt-expectations) | n/a — not a package | Data quality via SQL tests. | Proposed | FOSS §3 — only viable on a snapshot; drags in a dbt project model that duplicates Drizzle's; no §6 verdict |
| Data Contract CLI (`datacontract`, ODCS v3) | n/a — not a package (MIT) | Data contracts in CI; replaces hand-written validators and the in-code product registry. | Proposed | FOSS §3/§6/§7 Fits as-is (CLI in CI); §7 rank 2 |
| Deequ | n/a — not a package | Data quality (Spark/warehouse only). | Proposed | FOSS §3/§6 Does not fit (Spark/warehouse only) |
| Apache Griffin | n/a — not a package | Data quality. | Rejected | FOSS §3/§6 Does not fit — retired to the Apache Attic; do not adopt |
| Pandera | n/a — not a package | Pandas dataframe schema validation (CI on exported frames). | Proposed | FOSS §3 — lightweight, niche, not a DQ platform; no §6 verdict |
| Apicurio Registry | n/a — not a package | Schema registry (CNCF Sandbox). | Proposed | FOSS §3/§6 Fits dockerized as sidecar — premature |
| Confluent Schema Registry | n/a — not a package | Schema registry (the alternative Apicurio is compared with). | Proposed | FOSS §3 — Confluent Community License (not OSI); no fit verdict stated |
| Karapace | n/a — not a package | Schema registry (Kafka-backed alternative). | Proposed | FOSS §3 — no fit verdict stated |
| DuckLake | n/a — not a package (MIT) | Lakehouse format (metadata in SQL tables + Parquet in R2). | Proposed | FOSS §4/§6 Fits as sidecar pattern — watch maturity (1.0 Apr 2026) |
| Apache Iceberg | n/a — not a package | Lakehouse table format, via DuckDB. | Proposed | FOSS §4/§6 Fits as format, via DuckDB — adopt only when multi-engine sharing or time travel is needed |
| Delta Lake | n/a — not a package | Lakehouse table format, via DuckDB. | Proposed | FOSS §4/§6 Fits as format, via DuckDB |
| Apache Arrow / Parquet | n/a — not a package | Columnar format + in-memory toolbox (the interchange layer). | Proposed | FOSS §4 — the interchange layer, not a query engine; no fit verdict stated |
| Trino / Presto | n/a — not a package | Distributed MPP query. | Proposed | FOSS §4/§6 Does not fit (JVM coordinator+worker cluster by design) |
| Apache DataFusion | n/a — not a package | Embeddable query engine (Rust, on Arrow); a toolkit for building engines. | Proposed | FOSS §4 Conditional / not a product |
| Polars | n/a — not a package | In-process DataFrame library for pipeline code. | Proposed | FOSS §4 Conditional / not a product (library, not a query service) |
| Ariga Atlas (Community Edition) | n/a — not a package | Schema drift/lint (CI complement); declarative diff + drift/lint alongside Drizzle Kit. | Proposed | FOSS §5/§6/§7 Fits as-is (CI tool); use the community build — default binary is proprietary (MSA) |
| Flyway (Redgate) | n/a — not a package | Schema migration (versioned SQL). | Proposed | FOSS §5 — solid but JVM + a parallel migration history vs Drizzle; no §6 verdict |
| Liquibase | n/a — not a package | Schema migration (changelogs). | Rejected | FOSS §5/§6 Does not fit a strict FOSS policy — FSL-1.1-ALv2 since Community 5.0, not OSI |
| DBmate | n/a — not a package | Schema migration (plain timestamped SQL). | Proposed | FOSS §5/§6 Fits, but redundant (vs Drizzle Kit) |
| golang-migrate | n/a — not a package | Schema migration (versioned up/down SQL). | Proposed | FOSS §5/§6 Fits, but redundant (vs Drizzle Kit) |
| goose | n/a — not a package | Schema migration (versioned up/down SQL; Go-function migrations). | Proposed | FOSS §5/§6 Fits, but redundant (vs Drizzle Kit) |
| Feast / MLflow (feature store / experiment tracking) | n/a — not a package | Feature store / experiment tracking. | Proposed | IROS §9(j) GAP/VERIFY — research before adopting; no single FOSS standard verified |
| FinLake-Bench / FINSABER (eval benchmarks) | n/a — not a package | LLM-agent evaluation benchmarks (not a shipped harness). | Proposed | IROS §9(j) GAP/VERIFY — benchmarks, not a shipped harness |

## Infrastructure — runtime, deploy, and platform substrate tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Cloudflare Workers (runtime) | n/a — platform service (Worker `ai-search-agent`, compat 2026-10-31) | The edge runtime; hosts the Worker, the API, and all platform services. | Used | `src/server.ts` entry; `wrangler.jsonc`; ADD.md §2.2 |
| workerd | n/a — not a package (bundled in wrangler) | The local Workers runtime for dockerized dev/CI and the workerd test suite. | Used | Dockerized dev/CI (#5277); `wrangler` 4.156.0 bundles it; ADD.md §5.4.17 |
| Wrangler | 4.156.0 | The deploy CLI and config; declares bindings, migrations, routes, secrets, telemetry. | Used | `wrangler.jsonc`; `package.json` (devDep); ADD.md §5.4.10 |
| @cloudflare/workers-sdk | n/a — not a package (bundled in wrangler; the Workers SDK) | Dev tooling and SDK for local Workers development. | Used | IROS §9(a) ADOPT; bundled in wrangler |
| miniflare | n/a — not a package (bundled in wrangler / @cloudflare/vitest-plugin) | Local simulator for Workers (dev and the workerd test suite). | Used | Bundled in wrangler / `@cloudflare/vitest-plugin`; IROS §9(a) ADOPT (workers-sdk / wrangler / miniflare) |
| Cloudflare Workflows | n/a — platform service (5 workflows) | Durable multi-step execution; the durable core for trade, payment, saga, job-pipeline, and discrete jobs. | Used | `wrangler.jsonc` `workflows` (trading-trade, payment, saga, job-pipeline, discrete-job); ADD.md §2.2 — note: tech-stack.md listed `screener-screen` as the 5th; it was retired (#6836) and `discrete-job` is the 5th |
| Durable Objects (4 classes) | n/a — platform service (4 classes bound) | Stateful agent runtimes; the DO primitive for agents only — deterministic state lives on D1 (#7385). | Used | `wrangler.jsonc` `durable_objects` (OrchestratorAgent, ScheduledAgent, ResearchAgent, TradingAgent — #8389 remainder, migrations to v21) |
| Browser Rendering (`BROWSER` binding) | n/a — platform service (binding `BROWSER`) | Headless browser for fetch/search legs, JS SPA rendering, screenshots, and DOM extraction. | Used | `wrangler.jsonc` `browser` (#2253); `src/services/browserAgent.ts`; cloudflare-01.md §4.10 (replaces regex HTML parsing via `@cloudflare/puppeteer`) |
| GitHub CI/CD | n/a — not a package (hosted service) | The delivery control surface (CI, deploy, secrets sync). | Used | ADD.md §5.4.14, §11; `.github/workflows/` |
| just-bash | ^3.6.0 | Shell task runner for repo scripts. | Used | `package.json` (devDep) |
| Cloudflare edge | n/a — platform service | The edge network the Worker runs on; global PoPs, routes, and bindings. | Used | ADD.md §5.4.9 — transport/boundary |
| HTTPS | n/a — not a package (protocol) | Encrypted transport for all exposed services. | Used | ADD.md §5.4.9; tech-standards.md §4 (Required for exposed services) |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Pulumi | 3.280.0 (`@pulumi/pulumi`, CLI 3.280.0) | Infrastructure as code in TypeScript — the one IaC home for registries, networking, secrets and clusters as stacks are adopted; no second configuration language. Foundation program only, no cloud resources declared; Wrangler remains the deploy path. | Decided | Owner direction 2026-12-15; `config/infra/pulumi/` (Pulumi.yaml, index.ts) |
| Zero-touch operations | n/a — not a package (method) | Automate repeatable, reversible, low-risk steps with scoped identity, audit, limits, and a human gate for high-impact actions. | Decided | ADD.md §10.4 — Selected |
| Docker (containers, one per architectural layer) | n/a — not a package (system tool) | Per-layer packaging for portability (Workers AND Docker); the container shape for the platform. | Decided | ADD-guidelines.md Packaging and deployment (decided/stated); container shape owner #5277 (J-stack portability, CAIO lane, under #5272); ADD.md §2.4 — existing-document claim to verify, not an adopted decision; no Dockerfile/compose in the repo; `wrangler.jsonc` containers block commented out (#4112, no container provisioned) |
| Cloudflare Containers | n/a — platform service | Container hosting on Cloudflare (SandboxAgent backend). | Not used | `wrangler.jsonc` containers block commented out (#4112); restore capped at `max_instances: 1`, `instance_type: lite` if ever restored |
| CNCF Cloud Native Maturity Model | n/a — not a package (method) | Readiness/quality prompt for cloud-native maturity. | Decided | ADD.md §10.4 — Selected as readiness/quality prompt; "do not claim maturity" |
| Cloud-neutral Well-Architected reviews | n/a — not a package (method) | Readiness/quality prompt (AWS/Azure/GCP frameworks as assessment references, not the architecture). | Decided | ADD.md §10.4 — Selected as readiness/quality prompt |

## Integration — integration and channels tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Cloudflare Queues (+ DLQs) | n/a — platform service (6 producer bindings, 3 consumers) | Message queueing for asynchronous jobs; decouples ingest, screening, and delivery. | Used | `wrangler.jsonc` `queues` (job-pipeline-events, screener-events, screener-events-delivery + DLQs); ADD.md §2.2 |
| MCP TypeScript SDK (`@modelcontextprotocol/sdk` + `@modelcontextprotocol/server`) | 1.32.2 + server 2.4.0 | The MCP layer; 30 command modules expose the platform to MCP clients. | Used | `src/mcps/`; `package.json`; ADD-guidelines.md D11 (compliant) |
| x402 + viem (`@x402/core`, `@x402/evm`, `viem`) | @x402/core, @x402/evm ^2.28.0; viem ^2.57.2 | Paid scanner route ($0.05 USDC) and agentic payments. | Used | Paid scanner route, agentic payments; `package.json`; ADD.md §4.1, §5.2 |
| E*TRADE (live broker adapter) | n/a — not a package (external API) | Live brokerage (account ••••4748, PROD); market data, option chains, order execution. | Used | Data-provider adapters behind the DataProvider ports; ADD.md §8.2 ("Keep Alpaca, E*TRADE, and other providers as adapters") |
| Alpaca (live broker adapter) | n/a — not a package (external API) | Live brokerage and market data (provider-neutral trading competency). | Used | Data-provider adapters; ADD.md §8.2 |
| Yahoo (delayed market data) | n/a — not a package (external API) | Delayed market data (quotes) via the Yahoo adapter. | Used | Data-provider adapters (delayed); tech-stack.md |
| Nasdaq (universe only) | n/a — not a package (external API) | Symbol/universe data (Nasdaq symbol directory). | Used | Data-provider adapters (universe only); tech-stack.md; IROS §10.2 item 5 |
| Public.com (broker/market-data adapter) | n/a — not a package (external API) | Broker/market-data provider adapter. | Used | Data-provider adapters; tech-stack.md |
| Slack (channel/integration) | n/a — not a package (external API) | Fleet coordination channel (#agentic-org) and alert delivery. | Used | ADD.md §2.2, §3.1, §5.4.1; Slack `#agentic-org` |
| Cloudflare Email Sending (`EMAIL` binding) | n/a — platform service (binding `EMAIL`) | Outbound mail from the Worker. | Used | `wrangler.jsonc` `send_email` (#2889); `src/services/cloudflareEmailSender.ts` |
| Stripe (billing/checkout) | n/a — not a package (external API) | Billing session minting (checkout/purchase) via Workers routes. | Used | supralab.md SupraSub — Stripe session minting via `billing-checkout`, `billing-purchase` routes |
| WebSocket | n/a — not a package (protocol) | Real-time channels (market quotes WebSocket, agent chat, MCP SSE). | Used | ADD.md §2.2, §5.1, §7; TickerAgent WebSocket |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| UCP (Universal Commerce Protocol) | n/a — not a package (protocol) | Commerce/checkout protocol for agent-driven purchases. | Proposed | ADD.md §10.4 — "ACP-commerce/UCP use must be validated before describing them as live"; ADD-guidelines.md Agentic UX (#3082, evaluated under #3142) |
| ACP-commerce | n/a — not a package (protocol) | Agent commerce protocol. | Proposed | ADD.md §10.4 — same as UCP; ADD-guidelines.md Agentic UX (#3082) |
| alpaca-py (official) | n/a — not a package | Official Alpaca SDK (Python); the FOSS broker client for Alpaca. | Proposed | IROS §9(i) ADOPT; the repo uses its own TS Alpaca adapter, not alpaca-py |
| ib_async (community) | n/a — not a package | IBKR socket API client (community, replaces ib_insync). | Proposed | IROS §9(i) ADOPT for IBKR socket API; not official/affiliated |
| IBKR official `ibapi` | n/a — not a package | Official IBKR API client. | Proposed | IROS §9(i) VERIFY license from IBKR distribution before use; license not verified [U] |
| ibind (IBKR Client Portal REST/WS) | n/a — not a package | REST-style IBKR access. | Proposed | IROS §9(i) ADOPT/ADAPT for REST-style IBKR access |
| schwab-py (community) | n/a — not a package | Schwab Trader API client (community). | Proposed | IROS §9(i) ADOPT/ADAPT; verify against current Schwab Trader API |
| E*TRADE clients (incl. pyetrade) | n/a — not a package | FOSS E*TRADE client wrappers (Python). | Proposed | IROS §9(i) GAP — no verified official FOSS E*TRADE client; build/adapt wrapper, verify license; the repo uses its own TS E*TRADE adapter |
| ccxt (crypto exchanges) | n/a — not a package | Crypto exchange client library. | Proposed | IROS §9(i) ADOPT for crypto venues; does not cover equities/options |
| yfinance (unofficial Yahoo) | n/a — not a package | Unofficial Yahoo market-data client. | Proposed | IROS §9(i) ADAPT with caution — no SLA, rate-limited, delayed |
| FIX engine (QuickFIX/J etc.) | n/a — not a package | FIX connectivity for venues. | Proposed | IROS §9(j) GAP/VERIFY — commonly cited, not verified |
| Apache Kafka | n/a — not a package | High-throughput streaming (quotes/news/filings). | Proposed | IROS §9(b) ADOPT for high-throughput streams; §10.2 item 3 |
| Redpanda (core) | n/a — not a package | Kafka-compatible streaming (source-available). | Proposed | IROS §9(b) ADAPT with counsel — source-available (BSL 1.1) |
| NATS | n/a — not a package | Low-latency messaging. | Proposed | IROS §9(b) ADOPT for low-latency messaging; §10.2 item 3 |
| Apache Pulsar | n/a — not a package | Streaming with multi-tenancy/geo-replication. | Proposed | IROS §9(b) ADOPT if multi-tenancy/geo-replication needed |
| AsyncAPI | n/a — not a package (spec) | Event/async API contracts. | Proposed | tech-standards.md §4 — adopt when they fit the event architecture |
| CloudEvents | n/a — not a package (spec) | Standard event envelope for queued/webhook events. | Proposed | tech-standards.md §4 — adopt when they fit the event architecture |
| Finnhub / Polygon (Massive) / Alpha Vantage | n/a — not a package (external APIs) | Complementary market-data providers with per-quote feed/entitlement/delay metadata. | Proposed | IROS §10.2 item 5 — named as complementary providers |

## Network — network tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Cloudflare edge | n/a — platform service | The edge network (PoPs, routes, custom domain `agent.openaimp.com`); the only intended front door. | Used | `wrangler.jsonc` `routes`, `workers_dev: false`; ADD.md §5.4.9 |
| TLS | n/a — not a package (protocol) | Encrypted transport for exposed services and service connections. | Used | tech-standards.md §4 (Required for exposed services) |
| Service bindings | n/a — not a package (platform mechanism) | Worker-to-Worker / Worker-to-service bindings for the platform's services. | Used | ADD.md §5.4.9; `wrangler.jsonc` bindings |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| API Shield | n/a — platform service | Cloudflare edge API security (schema validation, abuse protection) as an optional edge adapter. | Decided | ADD-guidelines.md ADR 0034 D11 — optional edge adapter only; not installed |

## Observability — observability tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| OpenTelemetry (API/SDK/Collector) | api ^1.10.0; sdk-trace/metrics/logs ^3.1.1; otlp-transformer ^0.301.2; resources 3.1.1; context-async-hooks ^3.1.1 | Traces, metrics, and logs with OTLP export; the single telemetry SDK for the platform. | Used | `src/observability/` (`otelMetrics.ts`, `otelTraces.ts`, `otelLogs.ts`, providers); `package.json`; IROS §9(e) ADOPT; ADD.md §10.4 — see also Performance |
| Grafana Cloud (Grafana + Loki + Tempo + Mimir + Pyroscope, hosted LGTM) | n/a — hosted service (Grafana Cloud free tier; stack `redparsnip2500`, instance `1929738`) | The observability backend in production: dashboards (Grafana), logs (Loki), traces (Tempo), metrics (Mimir), profiles (Pyroscope). | Used | OTLP export to `https://otlp-gateway-prod-us-east-2.grafana.net/otlp`; `config/otel.json` backend; `docs/architecture/domains/observability/grafana-cloud-otlp-5164.md` (#5164) — the plan doc's "Step 5 blocked" status is stale; Grafana Cloud is in use in production; see also Performance |
| Workers Logs / Cloudflare observability | n/a — platform service (observability enabled, head_sampling_rate 1, persist true) | Invocation logs (request/response metadata + console output) in the Cloudflare dashboard. | Used | `wrangler.jsonc` `observability` (#257, #4131; sampling 1 per owner direction 2026-11-24) |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Prometheus | n/a — not a package | Metrics backend (PromQL); the FOSS metrics store. | Proposed | IROS §9(e) ADOPT; not used — Mimir gives PromQL-compatible metrics without running a Prometheus server (grafana-cloud-otlp-5164.md) |
| Alloy (Grafana agent) | n/a — not a package | Vendor-neutral telemetry collector (OTel/Prometheus-compatible). | Proposed | IROS §9(e) named in the Grafana row; no separate verdict; not used — the repo uses its own OTel export |
| OpenTelemetry Collector | n/a — not a package | External OTLP export gateway outside the Worker runtime. | Proposed | ADD.md §5.4.13, §5.4.16 — candidate only, not adopted; only if a measured routing/processing gap exists |
| Cloudflare Analytics Engine | n/a — platform service (binding `OBSERVABILITY`, dataset `observability`) | The observability dataset/store for OTel metrics and events. | Not used | See Performance — OFF for OTel export (owner direction 2026-11-25: Grafana only); binding declared in `wrangler.jsonc` but the destination is off |

## Performance — performance tier

Performance is a tier (a quality attribute with its own measurement stack), not a subsection of observability.

**Performance measurement — what is live:** the live performance-measurement stack is OpenTelemetry (metrics/traces) plus Grafana Cloud (Mimir for metrics, Tempo for traces, Grafana for dashboards/alerts/SLOs). Cloudflare Analytics Engine is OFF for performance data (owner direction 2026-11-25: Grafana only), so it is not the live store. Cloudflare platform metrics (Workers/D1/Workflows/Durable Objects) are the built-in baseline under the custom OTel numbers. Pyroscope profiles server processes; on Workers (short-lived V8 isolates) there is no stable process to profile, so its signal for the backend is thin — the real performance signals are OTel metrics/traces.

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| OpenTelemetry (API/SDK/Collector) | api ^1.10.0; sdk-metrics/trace ^3.1.1 | The performance signals: latency histograms, throughput, error rates (metrics) and per-request span durations (traces). | Used | See Observability for the full entry; `src/observability/`; `package.json` |
| Grafana Cloud (Grafana + Loki + Tempo + Mimir + Pyroscope, hosted LGTM) | n/a — hosted service (Grafana Cloud free tier) | The performance backend in production: Mimir stores latency/throughput/error metrics, Tempo stores traces, Grafana visualizes them and alerts/SLOs on them. | Used | See Observability for the full entry; OTLP export to Grafana Cloud; in use in production |
| Cloudflare platform metrics (Workers / D1 / Workflows / Durable Objects) | n/a — platform service (built-in) | Built-in platform metrics (requests, errors, CPU time, D1/Workflow/DO activity) in the Cloudflare dashboard; the baseline under custom OTel numbers. | Used | Cloudflare dashboard; `wrangler.jsonc` observability |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Cloudflare Analytics Engine | n/a — platform service (binding `OBSERVABILITY`, dataset `observability`) | The observability dataset that would store OTel metrics/events for SQL queryability. | Not used | OFF for OTel export (owner direction 2026-11-25: Grafana only); binding declared in `wrangler.jsonc` but the destination is off in `config/otel.json`; not the live store |
| Grafana Faro | n/a — not a package | Real user monitoring (RUM) for the React frontend: Core Web Vitals, page load, exceptions. | Proposed | Grafana Faro — the frontend has no performance measurement today; the biggest gap |
| Grafana k6 | n/a — not a package | Load testing: how the system behaves under stress before production. | Proposed | Grafana k6 — FOSS, fits the FOSS-first rule; run against the deployed Worker |
| Grafana Synthetic Monitoring | n/a — not a package | External probes for uptime and latency from multiple regions. | Proposed | Grafana Synthetic Monitoring — not decided |
| Grafana SLO | n/a — not a package | Latency/availability objectives with burn-rate alerts, turning performance numbers into targets. | Proposed | Grafana SLO — part of Grafana Cloud; not configured |

## Platform — platform tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Cloudflare Flagship (`FLAGS` binding, app `IROS`, app_id `14c0030d-3a98-44ef-91b3-fb5024972c76`) | n/a — platform service (binding `FLAGS`) | Feature flags for the platform; native OpenFeature evaluation. | Used | `wrangler.jsonc` `flagship` (#1806, #1815, #1817); `src/features/cfFlagshipAdapter.ts` (env.FLAGS) |
| OpenFeature (+ flagd) | n/a — not a package (standard) | The vendor-neutral flag standard; evaluated natively via the Flagship binding. | Used | IROS §9(g) ADOPT as the vendor-neutral flag standard; `src/features/cfFlagshipAdapter.ts` |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Backstage | n/a — catalog descriptors (`config/catalog-info.yaml`, scaffolder template) | Internal developer platform: service/API catalogue, golden-path templates, TechDocs. Catalogue + capability template introduced; no Backstage app deployed yet. | Decided | Owner direction 2026-12-15; `config/catalog-info.yaml`, `config/backstage/templates/capability/` |
| Unleash | n/a — not a package | Feature-flag service (alternative to Flagship/OpenFeature). | Proposed | IROS §9(g) ADAPT — run unmodified Docker image (Apache-2.0) or accept AGPLv3; do not fork as SaaS without counsel |
| CNCF agntcy (truncated row) | n/a — not a package | Unverified — the row in the old tech-stack.md is truncated at `\| CNCF agntcy` (line 69) and its technology and status cannot be determined from the file; confirm with the owner before adopting or dropping it. | Unverified | Old tech-stack.md line 69 (truncated row) |
| One API server endpoint (`https://api.openaimp.com/api`) | n/a — not a package (endpoint) | The canonical API server endpoint. | Decided | ADD-guidelines.md ADR 0034 D12; DNS/route setup is part of the one-server build scope |
| One MCP server endpoint (`https://mcp.openaimp.com/mcp`) | n/a — not a package (endpoint) | The canonical MCP server endpoint. | Decided | ADD-guidelines.md ADR 0034 D12; DNS/route setup is part of the one-server build scope |
| SupraHub / SupraStack capabilities | n/a — not a package (capability names) | The platform-of-platforms capabilities (SupraFlo, SupraTik, SupraQue, SupraTap, SupraBox, SupraSim, SupraKno, SupraAud, SupraSyn, SupraExe, SupraCap, SupraPre, SupraLin, SupraSec, SupraExp, and others); each maps to the Cloudflare stack per supralab.md §3. | Decided | supralab.md §3 (Cloudflare-stack mapping, verified against `wrangler.jsonc` and ADD §7.2); ADD.md §7.2 (Available/Partial/Not available per capability — repository documentation/UI state only, not a production-readiness assertion) |

## Privacy — privacy tier

Privacy is enforced through the data and security tiers (D1 for policy/membership/session/credential state, IAAA for enforcement); there is no separate privacy product in use.

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| (none as a product technology) | — | Privacy is enforced via D1 (policy/membership/session/credential state) and IAAA (identity/policy enforcement) — see Data and Security. | — | supralab.md SupraSec; ADD.md §6.1 |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Privacy by Design / privacy engineering | n/a — not a package (method) | Minimize/classify data, define purpose/retention, prove export/erasure propagation. | Decided | ADD.md §10.4 — Selected |
| KMS / managed key service / platform secret bindings | n/a — not a package | Secrets in platform secret bindings or a managed key service; never persist plaintext credentials or put key material in D1. | Proposed | ADD.md §1, §6.1 — proposed target |
| ISO/IEC 42001 | n/a — not a package (standard) | AI governance program (conditional organizational governance). | Proposed | tech-standards.md §4 — conditional organizational governance program; no implementing technology named |
| SOC 2 | n/a — not a package (standard) | Customer/business compliance requirement (conditional). | Proposed | tech-standards.md §4 — conditional customer/business requirement; no implementing technology named |

## Scheduling — scheduling tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| Worker Cron triggers | n/a — platform service (crons `0 * * * *`, `*/30 * * * *`) | Scheduled firing: hourly heartbeat watchdog (`0 * * * *`, ADR 0030) and the `*/30` pipeline tick (SupraFlo R2 parity). | Used | `wrangler.jsonc` `triggers.crons` (#6796, #4234); the `0 3` renewal and `0 4` retention crons stay commented out |
| Durable Object alarms | n/a — platform service (DO alarms) | Per-instance scheduled alarms (heartbeat SDK alarm, ScheduledAgent ticks). | Used | ADD.md §2.2; ScheduledAgent; heartbeat watchdog re-arms the alarm when missing/stale |
| croner | 11.1.0 | Timezone-aware cron parsing and next-run math. | Used | See Application for the full entry; adopted 2026-12-07 (#7347/#7348); `package.json` |
| Cloudflare Workflows | n/a — platform service | Durable execution for long scheduled jobs (job-pipeline, discrete-job). | Used | See Infrastructure for the full entry; `wrangler.jsonc` `workflows` |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| cron-parser | n/a — not a package | Schedule preview / next-run computation from cron strings. | Proposed | tech-stack.md Proposed — only if schedule preview is added |

## Security — security tier

### Used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| IAAA (one security model) | n/a — not a package (security model) | The one security model; identity/policy enforcement at ingress and privileged boundaries (verify identity/policy, least privilege, default deny, tenant scoping, revocation, auditable approvals). | Used | ADD-guidelines.md Packaging and deployment ("one security model (IAAA)"); the IAAA/Hono middleware chain is the middleware layer; ADD.md §10.4 — Selected |
| RBAC (role-based access control) | n/a — not a package (model) | Role-scoped authorization where role scope fits, inside IAAA. | Used | ADD.md §10.4 — "Use RBAC where role scope fits" |
| WebCrypto (AES-GCM) | n/a — platform Web API | Session/credential encryption (AES-GCM) for D1 broker-token records. | Used | D1 credential adapter (`src/data/d1CredentialAdapter.ts`) |
| oauth4webapi | 3.8.9 | The OAuth protocol library under the platform's own auth (PKCE). | Used | See Application for the full entry; `package.json` |
| jose | 6.2.17 | The one JWT library; v2 HS256 tokens and the Apple client secret. | Used | See Application for the full entry; `package.json` |
| TLS | n/a — not a package (protocol) | Encrypted transport for exposed services and service connections. | Used | See Network for the full entry; tech-standards.md §4 (Required) |

### Not used

| Technology | Version | Purpose / benefit | Status | Where used / source |
|---|---|---|---|---|
| TBAC (task/resource-scoped policy) | n/a — not a package (model) | Task/resource-scoped authorization (finer than RBAC). | Proposed | ADD.md §10.4 — "evaluate task/resource-scoped policy … without claiming an existing TBAC implementation"; no TBAC implementation exists |
| Keycloak | n/a — not a package | Identity provider (IdP) for auth/identity. | Proposed | IROS §9(f) ADOPT for IdP |
| Ory (Hydra/Kratos etc.) | n/a — not a package | Cloud-native identity (OAuth/OIDC, accounts). | Proposed | IROS §9(f) ADOPT for cloud-native identity |
| OpenBao (Vault fork) | n/a — not a package | Secrets management (Linux Foundation Vault fork). | Proposed | IROS §9(f) ADOPT for secrets |
| HashiCorp Vault | n/a — not a package | Secrets management (the incumbent Vault). | Proposed | IROS §9(f) ADAPT/AVOID as FOSS — prefer OpenBao (BSL 1.1 since 2023) |
| @cloudflare/workers-oauth-provider | n/a — not a package | OAuth provider library for the shared server. | Rejected | ADD-guidelines.md ADR 0034 D11 — Out for the shared-server role (Workers-only and KV-bound, against the portability rule) |
| API Shield | n/a — platform service | Cloudflare edge API security as an optional edge adapter. | Decided | See Network for the full entry; ADD-guidelines.md ADR 0034 D11 — optional edge adapter only |
| SLSA | n/a — not a package (framework) | Supply-chain security (provenance, build integrity). | Proposed | tech-standards.md §4 — define provenance and SBOM requirements |
| SPDX / CycloneDX | n/a — not a package (spec) | SBOM formats for provenance. | Proposed | tech-standards.md §4 — define provenance and SBOM requirements |
| Syft | n/a — not a package | SBOM generation in CI. | Proposed | ADD.md §5.4.16 — candidate only, not adopted; requires issue-scoped fit/license/security/runtime review |
| OSV-Scanner | n/a — not a package | Known-vulnerability checks in CI. | Proposed | ADD.md §5.4.16 — candidate only, not adopted; same gate as Syft |
| Open Policy Agent (OPA) | 1.23.2 (Docker `openpolicyagent/opa:1.23.2`) | Policy engine for authorization decisions (Rego, default-deny). Policy-as-code foundation + localhost compose service introduced; deterministic code remains the authority until the SupraSec PDP seam is wired to OPA in its own slice (#7736). | Decided | Owner direction 2026-12-15; `config/policy/opa/suprahub/authz.rego` + tests, `docker-compose.yml` `opa` (tools profile); ADD.md §5.4.7, §5.4.16 |
| KMS / managed key service / platform secret bindings | n/a — not a package | Secrets in platform secret bindings or a managed key service. | Proposed | See Privacy for the full entry; ADD.md §1, §6.1 |
| SAML | n/a — not a package (protocol) | Federated identity (enterprise SSO). | Proposed | tech-standards.md §4 — conditional on customer requirements |
| SCIM | n/a — not a package (protocol) | User provisioning (with SAML). | Proposed | tech-standards.md §4 — conditional on customer requirements |
| mTLS / scoped API keys | n/a — not a package (mechanism) | Mutual TLS and scoped API keys for service-to-service auth. | Proposed | IROS §10.2 item 8 — named as a security/compliance need |
| OIDC (OpenID Connect) | n/a — not a package (protocol) | Federated identity via OIDC provider integration. | Decided | tech-stack.md Decided 2026-12-08 (#7396) via `@hono/oidc-auth`; not installed; landing issue TBD |
| OWASP ASVS | n/a — not a package (standard) | Required verification baseline for application security. | Decided | ADD.md §10.4 — Selected as structure for API/model reviews (not a compliance attestation); tech-standards.md §4 (Required verification baseline) |
| OWASP API Security | n/a — not a package (standard) | API security review structure. | Decided | ADD.md §10.4 — Selected (not a compliance attestation) |
| OWASP LLM Top 10 | n/a — not a package (standard) | Model/tool misuse review structure. | Decided | ADD.md §10.4 — Selected (not a compliance attestation); ADD-guidelines.md Agentic architecture |
| NIST CSF | n/a — not a package (framework) | Structure for security reviews. | Decided | ADD.md §10.4 — Selected (not a compliance attestation) |
| NIST AI RMF | n/a — not a package (framework) | Structure for AI-risk reviews. | Decided | ADD.md §10.4 — Selected (not a compliance attestation); tech-standards.md §4 (Required risk-management mapping for AI features) |
| Zero-trust security | n/a — not a package (method) | Verify identity/policy at ingress and privileged boundaries; least privilege, default deny. | Decided | ADD.md §10.4 — Selected |

## Cloudflare to FOSS mapping (portability)

Every Cloudflare technology in this inventory, mapped to its FOSS equivalent — the technology that replaces it when the stack runs off Cloudflare (local Docker Compose, then GCP / AWS / Azure). The FOSS side status is the status of the replacement in this inventory (Used / Proposed / not used). Where no FOSS equivalent is named in any repo source, the row says so honestly rather than inventing one. Patterns built on a kit (e.g. PortThink on Think) are covered by their underlying kit and have no separate row. The governing rule is the portability ADR (to be filed; see "Portability" above): no dependency on Cloudflare at all except its FOSS kits (Agents SDK, ThinkAgents/Think, workerd, wrangler/miniflare).

| Cloudflare technology | FOSS equivalent | FOSS side status | Portability note — what must be proved / decided |
|---|---|---|---|
| Cloudflare Workers (runtime) | workerd | Used | workerd is already the local runtime (dockerized dev/CI, workerd test suite). The portability work is to run the Worker on workerd under Docker Compose, not only in CI. |
| Durable Objects (4 classes) | No direct FOSS equivalent | Not used (no equivalent) | The hardest portability gap. The portability layer must provide single-instance + SQLite semantics (#5277); no FOSS store gives the DO primitive directly. |
| Cloudflare D1 (`AGENT_DB`) | libSQL (SQLite-compatible) | Proposed | D1→libSQL must prove the same SQL dialect and that the migration files in `src/data/migrations/` apply unchanged. Drizzle already speaks SQLite, so the ORM layer is portable. |
| Cloudflare R2 (`REPORTS_BUCKET`) | RustFS | Decided | R2→RustFS must prove S3 API compatibility for report/corpus blobs. RustFS is the decided S3 store (user decision 2026-12-09); MinIO is superseded (community edition archived/unmaintained). The S3 adapter implements the `BlobStore` port using the AWS S3 SDK with a configurable endpoint; the R2 adapter cannot be reused (Workers binding API, not S3 over HTTP). |
| Cloudflare Queues (+ DLQs) | NATS / Redpanda / Apache Kafka | Proposed | Must prove at-least-once delivery and DLQ semantics match the 6 producers / 3 consumers. NATS for low-latency, Kafka/Redpanda for high-throughput. |
| Cloudflare Workflows | Temporal / DBOS / Restate | Proposed | Must prove durable execution, saga and human-approval pause states, and the 5 workflows' semantics (trading-trade, payment, saga, job-pipeline, discrete-job). Workflows are Used (5 workflows, Infrastructure + Scheduling); the mapping row exists so the portability work can replace them. |
| Cloudflare Vectorize (`VECTOR_MEMORY`) | Qdrant / Milvus / Chroma | Proposed | Must prove 1536-dim embeddings, cosine similarity, and per-tenant scoping. Qdrant for dedicated search, Milvus for billion-scale, Chroma for dev/small RAG. |
| Cloudflare AI Search (`AI_SEARCH`) | No FOSS equivalent named yet | Not used (no equivalent named) | The corpus search needs a FOSS search engine decision — to be decided; no repo source names one. |
| Workers AI (`AI` binding) | No FOSS equivalent named yet — candidates: a FOSS-served model (vLLM, Ollama) or a provider-neutral inference API | Not used (no decision) | No decision. The inference path (LLM + embeddings) must be served off Cloudflare by a FOSS model server or a provider-neutral API; the choice is to be decided. |
| Cloudflare Analytics Engine | OpenTelemetry + Grafana (self-hosted LGTM) | Used (OTel + Grafana Cloud are the live stack) | Analytics Engine is already OFF; the live stack is OTel + Grafana. Portability is to self-host the LGTM stack (Mimir/Loki/Tempo) instead of Grafana Cloud. |
| Browser Rendering (`BROWSER` binding) | Playwright | Used | `@playwright/test` in package.json, `test:e2e: playwright test`; deterministic browser foundation (SupraAud testing, SupraRSI browser tooling). Puppeteer remains a proposed alternative. |
| Cloudflare Email Sending (`EMAIL` binding) | No FOSS equivalent named yet — SMTP via a FOSS mailer or a provider-neutral email API | Not used (no decision) | No decision. Outbound mail must move to SMTP / a FOSS mailer or a provider-neutral email API; no specific mailer named. |
| Worker Cron triggers | cron (standard Unix scheduler) / a FOSS scheduler | Proposed | Must prove the `0 * * * *` heartbeat and `*/30` pipeline tick fire identically off Cloudflare (host cron or a scheduler container in Docker Compose). |
| Cloudflare Flagship (`FLAGS` binding) | OpenFeature + flagd | Proposed (OpenFeature Used; flagd not in use) | OpenFeature is already the evaluation standard; the portability work is to run self-hosted flagd instead of the Flagship binding. |
| ASSETS (static assets, `wrangler.jsonc` `assets`) | Static hosting on any object store / CDN | Proposed | Static assets are plain files; the portability work is the hosting/binding (object store such as RustFS + any CDN/reverse proxy), not the content. |
| Cloudflare edge | No specific FOSS equivalent named yet — the target cloud's ingress / a FOSS reverse proxy | Not used (no decision) | No decision. The edge (PoPs, routes, custom domain) is replaced by the target cloud's ingress or a FOSS reverse proxy; no specific proxy named. |
| Cloudflare platform metrics | OpenTelemetry + Grafana (already live) | Used | Platform metrics are the built-in baseline; OTel metrics already cover the custom numbers. Portability is to keep the same metric names/semantics off Cloudflare. |
| Workers Logs / Cloudflare observability | OpenTelemetry logs + Loki (self-hosted or Grafana Cloud) | Used | Workers Logs are the Cloudflare dashboard logs; off Cloudflare they are OTel logs into Loki (self-hosted LGTM or Grafana Cloud). |
| Cloudflare Containers | Docker | Decided | Containers are not used (commented out); Docker is the portability mechanism (Docker Compose locally). No separate container platform is needed off Cloudflare. |
| Service bindings | HTTP service-to-service calls | Proposed | No binding mechanism is needed off Cloudflare; services call each other over HTTP. Must prove the same low-latency, authenticated service-to-service calls without the binding mechanism. |
| API Shield | No FOSS equivalent named yet — an API gateway / WAF would be needed | Not used (no decision) | API Shield is Decided, not used, so this is lower priority. An API gateway/WAF would be needed for the same edge protection; no specific gateway named. |
| Cloudflare Basin (analytics lake) | Apache Iceberg (open table format) + DuckDB / DuckLake (query side) | Proposed (Iceberg, DuckDB, DuckLake are all Proposed) | Basin is Used (analytics lake, #5813/#5814/#5816). The FOSS lakehouse is Iceberg tables (open format) queried by DuckDB, with DuckLake as the lakehouse-format option. No Cloudflare service is needed for the lakehouse off Cloudflare. |
| Cloudflare Think (`@cloudflare/think`) | FOSS kit — allowed under the ADR exception; no replacement needed | Used | ThinkAgents/Think is a Cloudflare FOSS kit (the ADR exception). Note: IROS §9(a) marks the Think license [U] (unverified) — verify the license when the ADR is filed. |
| Cloudflare AI Chat (`@cloudflare/ai-chat`) | FOSS kit (Agents SDK family) — allowed under the ADR exception; no replacement needed | Used | Part of the Agents SDK family; license to be verified when the ADR is filed. |
| Cloudflare Voice (`@cloudflare/voice`) | FOSS kit (Agents SDK family) — allowed under the ADR exception; no replacement needed | Used | Part of the Agents SDK family; license to be verified when the ADR is filed. |
| Wrangler | FOSS kit (MIT/Apache-2.0) — allowed; no replacement needed | Used | The deploy CLI and local toolchain; already runs off Cloudflare. Off Cloudflare it remains the local dev tool (workerd/miniflare), while the target cloud uses its own deploy. |
| @cloudflare/workers-sdk | FOSS kit (MIT/Apache-2.0) — allowed; no replacement needed | Used | Dev tooling/SDK, bundled in wrangler. No replacement needed. |
| miniflare | FOSS kit (MIT/Apache-2.0) — allowed; no replacement needed | Used | The local simulator; already runs off Cloudflare (Docker Compose local). No replacement needed. |
| workerd | FOSS kit (Apache-2.0) — allowed; no replacement needed | Used | The Workers runtime itself; the FOSS runtime the local deployment runs on. No replacement needed. |
| @cloudflare/workers-types | FOSS kit (MIT/Apache-2.0) — allowed; no replacement needed | Used | TypeScript types only (devDependency). No replacement needed. |
| @cloudflare/vitest-plugin | FOSS kit (MIT/Apache-2.0) — allowed; no replacement needed | Used | Test plugin only (devDependency, in the Vitest row). No replacement needed. |
| @hono/cloudflare-workers | Not a Cloudflare service — a Hono package (adapter for Workers); no mapping needed | Decided (not installed) | Hono itself is portable (MIT); the adapter is only needed while routes run on Workers. No Cloudflare replacement is involved. |
| @cloudflare/workers-oauth-provider | Rejected — no mapping needed | Rejected | Rejected for the shared-server role (Workers-only and KV-bound, against the portability rule); nothing to port. |

## Full matrix — every technology on the platform

One row per technology. Tier(s) lists every tier it belongs to (primary tier first). Status is the single classification. Version is the package version, the binding/service name for platform/hosted services, or `n/a — not a package` for methods, frameworks, protocols, and standards. Where used / source is the primary evidence. Purpose/benefit is in the per-tier sections above; it is not repeated here.

| Technology | Tier(s) | Status | Version | Where used / source |
|---|---|---|---|---|
| React + React DOM | UX | Used | ^19.0.0 | `src/client/`; `package.json` |
| Vite + @vitejs/plugin-react | UX | Used | ^6.0.0 / ^4.3.0 | `vite.config.ts`; `package.json` |
| Fluent UI React | UX | Used | ^9.75.1 | `src/client/components/ui/`; `package.json` |
| @tanstack/react-table | UX | Used | 9.3.1 | Adopted 2026-12-07 (#7347/#7348); `package.json` |
| lightweight-charts | UX | Used | 5.3.0 | Client charts; `package.json` |
| uPlot | UX | Proposed | n/a — not a package | tech-stack.md Proposed (Tier 2) |
| AG-UI | UX | Proposed | n/a — not a package | ADD-guidelines.md Agentic UX (#3082) |
| A2UI | UX | Proposed | n/a — not a package | ADD-guidelines.md Agentic UX (#3082) |
| axe-core | UX | Proposed | n/a — not a package | ADD.md §5.4.1, §5.4.16 (candidate only) |
| WCAG 2.2 AA | UX | Decided | 2.2 AA | ADD.md §10.4; tech-standards.md §4 |
| Agents SDK (`agents` package) | Agentic | Used | 0.32.0 | Agent runtime; `package.json` |
| Cloudflare Think (`@cloudflare/think`) | Agentic | Used | 0.23.0 | ThinkAgents; `package.json` |
| Cloudflare AI Chat (`@cloudflare/ai-chat`) | Agentic | Used | 0.12.0 | AI chat; `package.json` |
| Cloudflare Voice (`@cloudflare/voice`) | Agentic | Used | ^0.5.0 | Voice; `package.json` |
| Vercel AI SDK (`ai`, `@ai-sdk/react`, `workers-ai-provider`) | Agentic | Used | ai 7.0.123, @ai-sdk/react 4.0.126, workers-ai-provider 4.0.0 | AI chat / model calls; `package.json` |
| Workers AI (`AI` binding) | Agentic | Used | binding `AI` | `wrangler.jsonc` `ai` binding |
| PortThink (Think/Agents SDK runtime) | Agentic | Used | n/a — not a package | ADD.md §1, §5.1, §5.2 |
| MCP (Model Context Protocol) | Agentic | Used | n/a — not a package | ADD.md §10.4; `@modelcontextprotocol/sdk` |
| A2A (Agent-to-Agent protocol) | Agentic | Used | n/a — not a package | ADD.md §10.4 |
| LangGraph | Agentic | Proposed | n/a — not a package | IROS §9(d) ADOPT |
| CrewAI | Agentic | Proposed | n/a — not a package | IROS §9(d) ADOPT/ADAPT |
| Mastra | Agentic | Proposed | n/a — not a package | IROS §9(d) ADAPT (open-core) |
| AutoGen | Agentic | Rejected | n/a — not a package | IROS §9(d) DO NOT ADOPT |
| Microsoft Agent Framework | Agentic | Proposed | n/a — not a package | IROS §9(d) Evaluate |
| Temporal (server + SDKs) | Agentic | Proposed | n/a — not a package | IROS §9(a) ADOPT; §10.2 |
| DBOS Transact | Agentic | Proposed | n/a — not a package | IROS §9(a) ADOPT if Postgres-centric; §10.2 |
| Restate (server) | Agentic | Proposed | n/a — not a package | IROS §9(a) ADAPT (source-available) |
| Inngest (server/CLI) | Agentic | Proposed | n/a — not a package | IROS §9(a) ADAPT (source-available) |
| AWS Step Functions | Agentic | Proposed | n/a — not a package | IROS §9(a) GAP; adopt only if AWS-native |
| ReAct / tool loops | Agentic | Decided | n/a — not a package | ADD.md §10.5 |
| Supervisor-worker / delegation | Agentic | Decided | n/a — not a package | ADD.md §10.5 |
| Reflection / self-correction | Agentic | Decided | n/a — not a package | ADD.md §10.5 |
| Adaptation, learning and RSI | Agentic | Decided | n/a — not a package | ADD.md §10.5 |
| Agent Mesh program #2225 | Agentic | Decided | n/a — not a package | ADD-guidelines.md; landed via #2256 |
| Think vs DO | Agentic | Decided | n/a — not a package | ADD-guidelines.md; #1926 |
| Alpaca MCP | Agentic | Proposed | n/a — not a package | IROS §10.2 item 2 |
| Public MCP | Agentic | Proposed | n/a — not a package | IROS §10.2 item 2 |
| TypeScript | Application | Used | ^5.7.0 | `src/`, `src/client/`; `package.json` (devDep) |
| Node.js | Application | Used | 22 | CI Test & Build (Node 22); local toolchain |
| Hono | Application | Used | 4.13.19 | `src/api/v2/`; adopted 2026-12-07 (#7347/#7348); `package.json` |
| @hono/zod-openapi | Application | Used | 1.6.4 | `createRoute`; adopted 2026-12-07; `package.json` |
| @hono/mcp | Application | Used | 0.4.0 | MCP mounting in Hono; adopted 2026-12-07; `package.json` |
| @hono/node-server | Application | Used | 2.1.11 | `src/runtime/nodeServer.ts`; adopted 2026-12-07; `package.json` |
| @scalar/hono-api-reference | Application | Used | 0.12.26 | `/api/docs`, `/api/v2/docs`; `package.json`; api-model-stack.md §2 (Scalar, the one docs UI) |
| openapi-fetch + openapi-typescript | Application | Used | 0.17.0 / ^7.13.0 | `createPlatformApiClient`; `npm run gen:openapi`; `package.json` |
| oauth4webapi | Application, Security | Used | 3.8.9 | `src/security/oauth2Core.ts`; `package.json` |
| jose | Application, Security | Used | 6.2.17 | `src/security/v2/tokenService.ts`; ADR 0034 D4; `package.json` |
| Zod | Application | Used | ^4.1.8 | `src/trading/screeningSchemas.ts`; `package.json` |
| cockatiel | Application | Used | 4.0.0 | Adopted 2026-12-07 (#7347/#7348); `package.json` |
| croner | Application, Scheduling | Used | 11.1.0 | Adopted 2026-12-07 (#7347/#7348); `package.json` |
| big.js | Application | Used | 7.0.1 | Adopted 2026-12-07 (#7347/#7348); `package.json` |
| csv-stringify | Application | Used | ^6.9.0 | ADOPTED 2026-12-03 (#7152); `package.json` |
| Vitest + @cloudflare/vitest-plugin | Application | Used | ^5.0.3 / ^1.4.11 | `test:pins`, workerd suite; `package.json` (devDep) |
| @vitest/coverage-v8 | Application | Used | ^5.0.3 | `package.json` (devDep) |
| jsdom | Application | Used | ^30.1.3 | `package.json` (devDep) |
| ESLint + typescript-eslint | Application | Used | ^9.39.5 / ^8.72.2 | `package.json` (devDep) |
| @cloudflare/workers-types | Application | Used | 5.20261031.1 | `package.json` (devDep) |
| TypeScript type definitions (@types/react, @types/react-dom, @types/big.js) | Application | Used | ^19.0.0 / ^19.0.0 / ^7.0.0 | `package.json` (devDep) |
| JSON Schema / OpenAPI | Application | Used | n/a — not a package | ADD.md §8.2 |
| `/openapi.json` (generated spec) | Application | Used | n/a — not a package | `buildOpenApiSpec`; api-model-stack.md §2 |
| MCP catalogue (`inputSchema` derived from `zodSchema`) | Application | Used | n/a — not a package | G1 (#7055, merged); api-model-stack.md §2 |
| Framework-free contract handlers | Application | Used | n/a — not a package | `src/api/handlerContract.ts`, `src/api/handlers/`; api-model-stack.md §2 |
| UniversalEnvContext | Application | Used | n/a — not a package | `src/config/environment.ts`; ADD-guidelines.md Changelog (2026-11-25) |
| @hono/zod-validator | Application | Not used | 0.9.1 | Installed but NOT YET USED — 0 imports in `src/`; `package.json` |
| @hono/otel | Application | Decided | n/a — not a package | tech-stack.md Decided 2026-12-08 (#7396); not installed |
| @hono/cloudflare-workers | Application | Decided | n/a — not a package | tech-stack.md Decided 2026-12-08 (#7396); not installed |
| @hono/oidc-auth | Application | Decided | n/a — not a package | tech-stack.md Decided 2026-12-08 (#7396); not installed |
| @hono/graphql-server | Application | Decided | n/a — not a package | tech-stack.md Decided 2026-12-08 (#7396); not installed |
| Hono with fiberplane | Application | Decided | n/a — not a package | tech-stack.md Decided 2026-12-08 (#7396); dev tool, not a package |
| chanfana | Application | Rejected | retired (removed from `package.json`) | Retired 2026-12-07 (#7350); api-model-stack.md §2 still names it — that row is stale, correct to `@hono/zod-openapi` |
| Swagger (docs UI) | Application | Rejected | n/a — not a package | Retired in favour of Scalar; #6801 (merged as PR #7179); api-model-stack.md §2 |
| SupraWay (`docs/supra/supraway.md`) | Application | Decided | n/a — not a package | api-model-stack.md §2; ADD-guidelines.md Application architecture |
| zod v4 `z.toJSONSchema()` | Application | Proposed | n/a — not a package | tech-stack.md Proposed (Tier 1); built into zod v4 |
| fast-check | Application | Proposed | n/a — not a package | tech-stack.md Proposed (Tier 2) |
| papaparse | Application | Proposed | n/a — not a package | tech-stack.md Proposed |
| date-fns (+ date-fns-tz) | Application | Proposed | n/a — not a package | tech-stack.md Proposed (Tier 2) |
| dayjs | Application | Proposed | n/a — not a package | tech-stack.md Proposed |
| cron-parser | Application, Scheduling | Proposed | n/a — not a package | tech-stack.md Proposed |
| decimal.js | Application | Proposed | n/a — not a package | tech-stack.md Proposed |
| mathjs | Application | Proposed | n/a — not a package | tech-stack.md Proposed |
| jstat | Application | Proposed | n/a — not a package | tech-stack.md Proposed |
| DDD + hexagonal / ports-and-adapters | Application | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| SOLID / GRASP / GoF | Application | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| Contract-first, API-native, composability, enterprise integration patterns | Application | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| One API server (#5387) | Application | Decided | n/a — not a package | ADD-guidelines.md; issue #5387 |
| One MCP server (#5386) | Application | Decided | n/a — not a package | ADD-guidelines.md; issue #5386 |
| 15-factor application methodology | Application | Decided | n/a — not a package | ADD.md §10.4, §10.1 — Selected/applied |
| AOP / cross-cutting aspects | Application | Decided | n/a — not a package | ADD.md §10.4, §5.4.13 — Selected |
| Semantic layer and distributed learning/data pipelines | Application | Decided | n/a — not a package | ADD.md §10.4 — Selected as approach |
| BIZBOK | Business | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| BABOK | Business | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| BPM CBOK | Business | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| Product architecture | Business | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| Cloudflare D1 (`AGENT_DB`, database `agentdb`) | Data | Used | binding `AGENT_DB`, database `agentdb` | `wrangler.jsonc` `d1_databases`; ADR 0040 |
| Drizzle ORM (`drizzle-orm`) | Data | Used | ^0.45.4 | `src/data/drizzleSchema.ts`; ADR 0032; `package.json`; IROS §9(c) ADOPT |
| Drizzle Kit (`drizzle-kit`) | Data | Used | ^0.31.11 | `drizzle.config.ts`; `package.json` (devDep) |
| SQLite | Data | Used | n/a — not a package (public domain) | IROS §9(c) ADOPT; D1 / DO SQLite |
| Cloudflare Vectorize (`VECTOR_MEMORY`, index `vector-memory`) | Data | Used | binding `VECTOR_MEMORY`, index `vector-memory` | `wrangler.jsonc` `vectorize` (PR #6); ADD.md §2.2 |
| Cloudflare AI Search (`AI_SEARCH`, namespace `default`, instance `screener-search`) | Data | Used | binding `AI_SEARCH`, namespace `default`, instance `screener-search` | `wrangler.jsonc` `ai_search_namespaces` (#1169) |
| Cloudflare R2 (`REPORTS_BUCKET`, bucket `iros`) | Data | Used | binding `REPORTS_BUCKET`, bucket `iros` | `wrangler.jsonc` `r2_buckets` (#605) |
| D1 identity/credential tables | Data | Used | `AGENT_DB` | `src/data/drizzleSchema.ts` (#7385) |
| mini-ORM (in-repo) | Data | Used | n/a — not a package | ADR 0032; retiring per the one-ORM ruling (2026-12-05) |
| DAMA-DMBOK / data governance | Data | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| drizzle-zod | Data | Decided | n/a — not a package | tech-stack.md Decided 2026-12-08 (#7396); landing inside #7388 |
| drizzle-typebox | Data | Proposed | n/a — not a package | Drizzle validator package; at most one validator generator |
| drizzle-valibot | Data | Proposed | n/a — not a package | Drizzle validator package; at most one validator generator |
| drizzle-arktype | Data | Proposed | n/a — not a package | Drizzle validator package; at most one validator generator |
| drizzle-seed | Data | Proposed | n/a — not a package | Drizzle package; test-data only if adopted |
| drizzle-graphql | Data | Proposed | n/a — not a package | Drizzle package; no GraphQL API exists |
| eslint-plugin-drizzle | Data | Proposed | n/a — not a package | Drizzle package; future lint guardrail only |
| PostgreSQL | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT as system of record; §10.2 item 4 |
| libSQL / Turso | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT/ADAPT for edge SQLite |
| MinIO | Data | Rejected | RELEASE.2025-10-15T17-29-55Z (AGPLv3; community edition archived, unmaintained) | Superseded by RustFS (user decision 2026-12-09) |
| RustFS | Data | Decided | 1.0.1 (Oct 2026; Apache 2.0) | Decided S3 store replacing R2; portability #7434/#7440 |
| AWS S3 SDK (`@aws-sdk/client-s3`) | Data | Decided | v3 (latest; pin at adoption) | S3 client for the new S3 adapter behind the `BlobStore` port; portability #7434/#7440 |
| DuckDB | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT; FOSS §4/§6/§7 Fits as-is, rank 1 |
| ClickHouse | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT; FOSS §4 Conditional / not a product |
| Valkey | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT |
| Redis | Data | Rejected | n/a — not a package | IROS §9(c) ADAPT/AVOID as FOSS — use Valkey instead |
| Dragonfly | Data | Proposed | n/a — not a package | IROS §9(c) ADAPT with counsel (BSL 1.1) |
| pgvector | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT if already on Postgres |
| Qdrant | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT; §10.2 item 4 |
| Milvus | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT for billion-scale vectors |
| Chroma | Data | Proposed | n/a — not a package | IROS §9(c) ADOPT for dev/small RAG only |
| Weaviate (core) | Data | Proposed | n/a — not a package | IROS §9(c) ADAPT (open-core) |
| DataHub | Data | Proposed | n/a — not a package | FOSS §1/§6 Does not fit |
| OpenMetadata | Data | Proposed | n/a — not a package | FOSS §1/§6 Does not fit (now) |
| Amundsen | Data | Rejected | n/a — not a package | FOSS §1/§6 Does not fit — archived Sept 2026 |
| Apache Atlas | Data | Proposed | n/a — not a package | FOSS §1/§6 Does not fit |
| ODD Platform | Data | Proposed | n/a — not a package | FOSS §1/§6/§7 Fits dockerized as sidecar (deferred) |
| Unity Catalog OSS | Data | Proposed | n/a — not a package | FOSS §1/§6 Does not fit |
| CKAN | Data | Proposed | n/a — not a package | FOSS §1/§6 Does not fit |
| Magda | Data | Proposed | n/a — not a package | FOSS §1/§6 Does not fit |
| Datasette | Data | Proposed | n/a — not a package | FOSS §1/§6/§7 Fits dockerized as sidecar |
| Egeria | Data | Proposed | n/a — not a package | FOSS §1/§6 Does not fit |
| OpenLineage (spec + clients) | Data | Proposed | n/a — not a package | FOSS §2/§6/§7 Fits as-is; §7 rank 3 |
| Marquez | Data | Proposed | n/a — not a package | FOSS §2/§6 Fits dockerized as sidecar |
| sqllineage | Data | Proposed | n/a — not a package | FOSS §2/§6 Fits as-is (CI library) |
| SQLGlot (`lineage`) | Data | Proposed | n/a — not a package | FOSS §2/§6 Fits as-is (CI library) |
| dbt lineage | Data | Proposed | n/a — not a package | FOSS §2 — needs a dbt project; no §6 verdict |
| GX Core (Great Expectations) | Data | Proposed | n/a — not a package | FOSS §3/§6/§7 Fits dockerized / CI sidecar; §7 rank 4 |
| Soda Core | Data | Rejected | n/a — not a package | FOSS §3/§6 Does not fit a strict FOSS policy (Elastic License 2.0) |
| dbt tests (+ dbt-expectations) | Data | Proposed | n/a — not a package | FOSS §3 — only viable on a snapshot; no §6 verdict |
| Data Contract CLI (`datacontract`, ODCS v3) | Data | Proposed | n/a — not a package | FOSS §3/§6/§7 Fits as-is (CLI in CI); §7 rank 2 |
| Deequ | Data | Proposed | n/a — not a package | FOSS §3/§6 Does not fit (Spark/warehouse only) |
| Apache Griffin | Data | Rejected | n/a — not a package | FOSS §3/§6 Does not fit — retired to the Apache Attic |
| Pandera | Data | Proposed | n/a — not a package | FOSS §3 — lightweight, niche; no §6 verdict |
| Apicurio Registry | Data | Proposed | n/a — not a package | FOSS §3/§6 Fits dockerized as sidecar — premature |
| Confluent Schema Registry | Data | Proposed | n/a — not a package | FOSS §3 — Confluent Community License (not OSI); no fit verdict |
| Karapace | Data | Proposed | n/a — not a package | FOSS §3 — no fit verdict stated |
| DuckLake | Data | Proposed | n/a — not a package | FOSS §4/§6 Fits as sidecar pattern — watch maturity |
| Apache Iceberg | Data | Proposed | n/a — not a package | FOSS §4/§6 Fits as format, via DuckDB |
| Cloudflare Basin | Data | Used | n/a — platform service (Basin catalog + Pipelines on bucket `cfagent-analytics`) | Analytics lake (technicals bars archive); #5813/#5814/#5816; `docs/operations/analytics-lake-basin.md` |
| Delta Lake | Data | Proposed | n/a — not a package | FOSS §4/§6 Fits as format, via DuckDB |
| Apache Arrow / Parquet | Data | Proposed | n/a — not a package | FOSS §4 — the interchange layer; no fit verdict |
| Trino / Presto | Data | Proposed | n/a — not a package | FOSS §4/§6 Does not fit |
| Apache DataFusion | Data | Proposed | n/a — not a package | FOSS §4 Conditional / not a product |
| Polars | Data | Proposed | n/a — not a package | FOSS §4 Conditional / not a product |
| Ariga Atlas (Community Edition) | Data | Proposed | n/a — not a package | FOSS §5/§6/§7 Fits as-is (CI tool); use the community build |
| Flyway (Redgate) | Data | Proposed | n/a — not a package | FOSS §5 — JVM + parallel migration history; no §6 verdict |
| Liquibase | Data | Rejected | n/a — not a package | FOSS §5/§6 Does not fit a strict FOSS policy (FSL-1.1-ALv2) |
| DBmate | Data | Proposed | n/a — not a package | FOSS §5/§6 Fits, but redundant |
| golang-migrate | Data | Proposed | n/a — not a package | FOSS §5/§6 Fits, but redundant |
| goose | Data | Proposed | n/a — not a package | FOSS §5/§6 Fits, but redundant |
| Feast / MLflow (feature store / experiment tracking) | Data | Proposed | n/a — not a package | IROS §9(j) GAP/VERIFY |
| FinLake-Bench / FINSABER (eval benchmarks) | Data | Proposed | n/a — not a package | IROS §9(j) GAP/VERIFY — benchmarks, not a harness |
| Cloudflare Workers (runtime) | Infrastructure | Used | n/a — platform service (Worker `ai-search-agent`) | `src/server.ts`; `wrangler.jsonc`; ADD.md §2.2 |
| workerd | Infrastructure | Used | n/a — not a package (bundled in wrangler) | Dockerized dev/CI (#5277); ADD.md §5.4.17 |
| Wrangler | Infrastructure | Used | 4.156.0 | `wrangler.jsonc`; `package.json` (devDep) |
| @cloudflare/workers-sdk | Infrastructure | Used | n/a — not a package (bundled in wrangler) | IROS §9(a) ADOPT; bundled in wrangler |
| miniflare | Infrastructure | Used | n/a — not a package (bundled in wrangler / @cloudflare/vitest-plugin) | IROS §9(a) ADOPT; bundled in wrangler |
| Cloudflare Workflows | Infrastructure, Scheduling | Used | n/a — platform service (5 workflows) | `wrangler.jsonc` `workflows`; ADD.md §2.2 |
| Durable Objects (4 classes) | Infrastructure | Used | n/a — platform service (4 classes bound) | `wrangler.jsonc` `durable_objects` (4 bound, v21; #8389) |
| Browser Rendering (`BROWSER` binding) | Infrastructure | Used | binding `BROWSER` | `wrangler.jsonc` `browser` (#2253); cloudflare-01.md §4.10 |
| GitHub CI/CD | Infrastructure | Used | n/a — not a package (hosted service) | ADD.md §5.4.14, §11; `.github/workflows/` |
| Pulumi | Infrastructure | Decided | 3.280.0 | `config/infra/pulumi/`; owner direction 2026-12-15 |
| just-bash | Infrastructure | Used | ^3.6.0 | `package.json` (devDep) |
| Cloudflare edge | Infrastructure, Network | Used | n/a — platform service | `wrangler.jsonc` `routes`; ADD.md §5.4.9 |
| HTTPS | Infrastructure | Used | n/a — not a package | ADD.md §5.4.9; tech-standards.md §4 |
| Zero-touch operations | Infrastructure | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| Docker (containers, one per architectural layer) | Infrastructure | Decided | n/a — not a package (system tool) | ADD-guidelines.md; container shape owner #5277; no Dockerfile/compose in repo |
| Cloudflare Containers | Infrastructure | Not used | n/a — platform service | `wrangler.jsonc` containers block commented out (#4112) |
| CNCF Cloud Native Maturity Model | Infrastructure | Decided | n/a — not a package | ADD.md §10.4 — Selected as readiness prompt |
| Cloud-neutral Well-Architected reviews | Infrastructure | Decided | n/a — not a package | ADD.md §10.4 — Selected as readiness prompt |
| Cloudflare Queues (+ DLQs) | Integration | Used | n/a — platform service (6 producers, 3 consumers) | `wrangler.jsonc` `queues`; ADD.md §2.2 |
| MCP TypeScript SDK (`@modelcontextprotocol/sdk` + `@modelcontextprotocol/server`) | Integration | Used | 1.32.2 + server 2.4.0 | `src/mcps/`; `package.json`; ADD-guidelines.md D11 |
| x402 + viem (`@x402/core`, `@x402/evm`, `viem`) | Integration | Used | @x402/core, @x402/evm ^2.28.0; viem ^2.57.2 | Paid scanner route; `package.json`; ADD.md §4.1 |
| E*TRADE (live broker adapter) | Integration | Used | n/a — not a package (external API) | Data-provider adapters; ADD.md §8.2 |
| Alpaca (live broker adapter) | Integration | Used | n/a — not a package (external API) | Data-provider adapters; ADD.md §8.2 |
| Yahoo (delayed market data) | Integration | Used | n/a — not a package (external API) | Data-provider adapters (delayed) |
| Nasdaq (universe only) | Integration | Used | n/a — not a package (external API) | Data-provider adapters (universe only); IROS §10.2 item 5 |
| Public.com (broker/market-data adapter) | Integration | Used | n/a — not a package (external API) | Data-provider adapters |
| Slack (channel/integration) | Integration | Used | n/a — not a package (external API) | ADD.md §2.2, §3.1, §5.4.1; `#agentic-org` |
| Cloudflare Email Sending (`EMAIL` binding) | Integration | Used | binding `EMAIL` | `wrangler.jsonc` `send_email` (#2889) |
| Stripe (billing/checkout) | Integration | Used | n/a — not a package (external API) | supralab.md SupraSub — Stripe session minting |
| WebSocket | Integration | Used | n/a — not a package | ADD.md §2.2, §5.1, §7; TickerAgent |
| UCP (Universal Commerce Protocol) | Integration | Proposed | n/a — not a package | ADD.md §10.4; ADD-guidelines.md Agentic UX (#3082) |
| ACP-commerce | Integration | Proposed | n/a — not a package | ADD.md §10.4; ADD-guidelines.md Agentic UX (#3082) |
| alpaca-py (official) | Integration | Proposed | n/a — not a package | IROS §9(i) ADOPT |
| ib_async (community) | Integration | Proposed | n/a — not a package | IROS §9(i) ADOPT |
| IBKR official `ibapi` | Integration | Proposed | n/a — not a package | IROS §9(i) VERIFY license; license not verified [U] |
| ibind (IBKR Client Portal REST/WS) | Integration | Proposed | n/a — not a package | IROS §9(i) ADOPT/ADAPT |
| schwab-py (community) | Integration | Proposed | n/a — not a package | IROS §9(i) ADOPT/ADAPT |
| E*TRADE clients (incl. pyetrade) | Integration | Proposed | n/a — not a package | IROS §9(i) GAP — no verified official FOSS client |
| ccxt (crypto exchanges) | Integration | Proposed | n/a — not a package | IROS §9(i) ADOPT for crypto venues |
| yfinance (unofficial Yahoo) | Integration | Proposed | n/a — not a package | IROS §9(i) ADAPT with caution |
| FIX engine (QuickFIX/J etc.) | Integration | Proposed | n/a — not a package | IROS §9(j) GAP/VERIFY |
| Apache Kafka | Integration | Proposed | n/a — not a package | IROS §9(b) ADOPT; §10.2 item 3 |
| Redpanda (core) | Integration | Proposed | n/a — not a package | IROS §9(b) ADAPT (source-available) |
| NATS | Integration | Proposed | n/a — not a package | IROS §9(b) ADOPT; §10.2 item 3 |
| Apache Pulsar | Integration | Proposed | n/a — not a package | IROS §9(b) ADOPT if multi-tenancy/geo-replication needed |
| AsyncAPI | Integration | Proposed | n/a — not a package | tech-standards.md §4 |
| CloudEvents | Integration | Proposed | n/a — not a package | tech-standards.md §4 |
| Finnhub / Polygon (Massive) / Alpha Vantage | Integration | Proposed | n/a — not a package (external APIs) | IROS §10.2 item 5 |
| TLS | Network, Security | Used | n/a — not a package | tech-standards.md §4 (Required) |
| Service bindings | Network | Used | n/a — not a package | ADD.md §5.4.9; `wrangler.jsonc` bindings |
| API Shield | Network, Security | Decided | n/a — platform service | ADD-guidelines.md ADR 0034 D11 — optional edge adapter only |
| OpenTelemetry (API/SDK/Collector) | Observability, Performance | Used | api ^1.10.0; sdk-trace/metrics/logs ^3.1.1; otlp-transformer ^0.301.2 | `src/observability/`; `package.json`; IROS §9(e) ADOPT |
| Grafana Cloud (Grafana + Loki + Tempo + Mimir + Pyroscope, hosted LGTM) | Observability, Performance | Used | n/a — hosted service (Grafana Cloud free tier; stack `redparsnip2500`, instance `1929738`) | OTLP export to Grafana Cloud; `config/otel.json`; grafana-cloud-otlp-5164.md (#5164); in use in production |
| Workers Logs / Cloudflare observability | Observability | Used | n/a — platform service (enabled, sampling 1, persist true) | `wrangler.jsonc` `observability` (#257, #4131) |
| Prometheus | Observability | Proposed | n/a — not a package | IROS §9(e) ADOPT; not used — Mimir gives PromQL metrics without running Prometheus |
| Alloy (Grafana agent) | Observability | Proposed | n/a — not a package | IROS §9(e) named in the Grafana row; not used |
| OpenTelemetry Collector | Observability | Proposed | n/a — not a package | ADD.md §5.4.13, §5.4.16 — candidate only |
| Cloudflare Analytics Engine | Observability, Performance | Not used | binding `OBSERVABILITY`, dataset `observability` | OFF for OTel export (owner direction 2026-11-25: Grafana only); binding declared in `wrangler.jsonc`, destination off in `config/otel.json` |
| Cloudflare platform metrics (Workers / D1 / Workflows / Durable Objects) | Performance | Used | n/a — platform service (built-in) | Cloudflare dashboard; `wrangler.jsonc` observability |
| Grafana Faro | Performance | Proposed | n/a — not a package | Grafana Faro (frontend RUM); the frontend has no performance measurement today |
| Grafana k6 | Performance | Proposed | n/a — not a package | Grafana k6 (load testing); FOSS |
| Grafana Synthetic Monitoring | Performance | Proposed | n/a — not a package | Grafana Synthetic Monitoring (external probes) |
| Grafana SLO | Performance | Proposed | n/a — not a package | Grafana SLO (objectives + burn-rate alerts); part of Grafana Cloud, not configured |
| Cloudflare Flagship (`FLAGS` binding, app `IROS`, app_id `14c0030d-3a98-44ef-91b3-fb5024972c76`) | Platform | Used | binding `FLAGS`, app `IROS` | `wrangler.jsonc` `flagship` (#1806, #1815, #1817); `src/features/cfFlagshipAdapter.ts` |
| OpenFeature (+ flagd) | Platform | Used | n/a — not a package | IROS §9(g) ADOPT; evaluated natively via Flagship `FLAGS` |
| Unleash | Platform | Proposed | n/a — not a package | IROS §9(g) ADAPT |
| Backstage | Platform | Decided | n/a — catalog descriptors | `config/catalog-info.yaml`, `config/backstage/templates/`; owner direction 2026-12-15 |
| CNCF agntcy (truncated row) | Platform | Unverified | n/a — not a package | Old tech-stack.md line 69 (truncated row); confirm with the owner |
| One API server endpoint (`https://api.openaimp.com/api`) | Platform | Decided | n/a — not a package | ADD-guidelines.md ADR 0034 D12 (`https://api.openaimp.com/api`) |
| One MCP server endpoint (`https://mcp.openaimp.com/mcp`) | Platform | Decided | n/a — not a package | ADD-guidelines.md ADR 0034 D12 (`https://mcp.openaimp.com/mcp`) |
| SupraHub / SupraStack capabilities | Platform | Decided | n/a — not a package | supralab.md §3; ADD.md §7.2 |
| Privacy by Design / privacy engineering | Privacy | Decided | n/a — not a package | ADD.md §10.4 — Selected |
| KMS / managed key service / platform secret bindings | Privacy, Security | Proposed | n/a — not a package | ADD.md §1, §6.1 — proposed target |
| ISO/IEC 42001 | Privacy | Proposed | n/a — not a package | tech-standards.md §4 — conditional governance program |
| SOC 2 | Privacy | Proposed | n/a — not a package | tech-standards.md §4 — conditional requirement |
| Worker Cron triggers | Scheduling | Used | crons `0 * * * *`, `*/30 * * * *` | `wrangler.jsonc` `triggers.crons` (#6796, #4234) |
| Durable Object alarms | Scheduling | Used | n/a — platform service | ADD.md §2.2; ScheduledAgent; heartbeat watchdog |
| IAAA (one security model) | Security | Used | n/a — not a package | ADD-guidelines.md; ADD.md §10.4 — Selected |
| RBAC (role-based access control) | Security | Used | n/a — not a package | ADD.md §10.4 — "Use RBAC where role scope fits" |
| WebCrypto (AES-GCM) | Security | Used | n/a — platform Web API | D1 credential adapter |
| TBAC (task/resource-scoped policy) | Security | Proposed | n/a — not a package | ADD.md §10.4 — evaluate; no implementation claimed |
| Keycloak | Security | Proposed | n/a — not a package | IROS §9(f) ADOPT for IdP |
| Ory (Hydra/Kratos etc.) | Security | Proposed | n/a — not a package | IROS §9(f) ADOPT for cloud-native identity |
| OpenBao (Vault fork) | Security | Proposed | n/a — not a package | IROS §9(f) ADOPT for secrets |
| HashiCorp Vault | Security | Proposed | n/a — not a package | IROS §9(f) ADAPT/AVOID — prefer OpenBao |
| @cloudflare/workers-oauth-provider | Security | Rejected | n/a — not a package | ADD-guidelines.md ADR 0034 D11 — Out for the shared-server role |
| SLSA | Security | Proposed | n/a — not a package | tech-standards.md §4 — define provenance and SBOM requirements |
| SPDX / CycloneDX | Security | Proposed | n/a — not a package | tech-standards.md §4 — SBOM formats |
| Syft | Security | Proposed | n/a — not a package | ADD.md §5.4.16 — candidate only |
| OSV-Scanner | Security | Proposed | n/a — not a package | ADD.md §5.4.16 — candidate only |
| Open Policy Agent (OPA) | Security | Decided | 1.23.2 | `config/policy/opa/`; compose `opa` service; owner direction 2026-12-15 |
| SAML | Security | Proposed | n/a — not a package | tech-standards.md §4 — conditional on customer requirements |
| SCIM | Security | Proposed | n/a — not a package | tech-standards.md §4 — conditional on customer requirements |
| mTLS / scoped API keys | Security | Proposed | n/a — not a package | IROS §10.2 item 8 |
| OIDC (OpenID Connect) | Security | Decided | n/a — not a package | tech-stack.md Decided 2026-12-08 (#7396) via `@hono/oidc-auth` |
| OWASP ASVS | Security | Decided | n/a — not a package | ADD.md §10.4; tech-standards.md §4 |
| OWASP API Security | Security | Decided | n/a — not a package | ADD.md §10.4 |
| OWASP LLM Top 10 | Security | Decided | n/a — not a package | ADD.md §10.4; ADD-guidelines.md Agentic architecture |
| NIST CSF | Security | Decided | n/a — not a package | ADD.md §10.4 |
| NIST AI RMF | Security | Decided | n/a — not a package | ADD.md §10.4; tech-standards.md §4 |
| Zero-trust security | Security | Decided | n/a — not a package | ADD.md §10.4 — Selected |

## Coverage notes and cross-checks

- **Every technology in the per-tier sections appears in the matrix, and every matrix row appears in a per-tier section.** Cross-referenced technologies (e.g. OpenTelemetry under observability and performance, croner under application and scheduling) have exactly one matrix row, with all applicable tiers listed.
- **package.json coverage:** all 61 package.json entries (43 dependencies + 18 devDependencies) are accounted for. Sub-packages of one technology are grouped into a single row (OpenTelemetry's 7 packages; MCP SDK's 2 packages; x402's 2 packages; React + React DOM; ESLint + typescript-eslint; Vitest + @cloudflare/vitest-plugin; the `@types/*` definitions). No package.json entry is missing.
- **wrangler.jsonc coverage:** every binding is accounted for — D1 `AGENT_DB`, R2 `REPORTS_BUCKET`, Queues (6 producers + 3 consumers + DLQs), Workflows (5), Vectorize `VECTOR_MEMORY`, AI Search `AI_SEARCH`, Workers AI `AI`, Browser Rendering `BROWSER`, Email `EMAIL`, Analytics Engine `OBSERVABILITY` (declared, OFF for OTel export), Flagship `FLAGS`, Durable Objects (4 classes), Cron triggers, ASSETS, and observability. No KV binding exists (confirmed — KV was replaced, ultimately by D1; SessionStore deleted #7385). No Hyperdrive, no AI Gateway, no containers (commented out).
- **Stale rows corrected from the old tech-stack.md:** R2 bucket is `iros` (not `screener`); Workflows are trading-trade, payment, saga, job-pipeline, discrete-job (screener-screen retired #6836); Durable Objects are 4 classes (#8143 batch retired five to v21; #8389 tracks the remainder); Analytics Engine is OFF (not the live store); Grafana Cloud is USED in production (not decided-but-blocked); Vectorize was missing entirely (added); Flagship was missing entirely (added); `api-model-stack.md` §2 still names chanfana (stale — correct to `@hono/zod-openapi`).
- **Not technologies (excluded from the matrix, noted here):** SupraHub capability names (SupraFlo, SupraTik, etc.) are capabilities, not technologies — their Cloudflare-stack mapping is in supralab.md §3 and noted under Platform. The DO class names (OrchestratorAgent, ScreenerAgent, etc.) are instances of Durable Objects, not technologies — the technology is Durable Objects. The D1/DO adapter file counts in ADD.md §2.2 are filename counts, not technologies. The IROS explicit NO-FOSS gaps (consolidated real-time market data, exchange connectivity, broker custody, index/GICS licensing, hosted orchestration control planes, licensed datasets) are gaps, not technologies. The standards without an implementing technology (e.g. NIST SSDF, SAML/SCIM where conditional, ISO/IEC 27001) are listed in `docs/architecture/foundations/technology/tech-standards.md` §4 and noted in their tiers, not given matrix rows.
- **Unverified:** one entry — `CNCF agntcy` (truncated row in the old tech-stack.md line 69). Its technology and status could not be determined; confirm with the owner.
- **Portability additions (user direction 2026-12-09):** RustFS (Decided; the S3 store replacing R2 — single binary/container, most S3-compatible lightweight option) and the AWS S3 SDK (`@aws-sdk/client-s3`, Decided; the client for the new S3 adapter implementing the `BlobStore` port). MinIO is Rejected — superseded by RustFS (community edition archived/unmaintained, last release 2025-10-15, AIStor successor proprietary). Cloudflare Basin is Used (analytics lake, #5813/#5814/#5816 — corrected from an earlier "not used" draft, which was wrong: Basin is in use in code). The Cloudflare-to-FOSS mapping covers every Cloudflare technology in the inventory (33 rows, including the FOSS-kit exceptions and the honest "no FOSS equivalent named yet" rows for AI Search, Workers AI, Email, the edge, and API Shield). The portability ADR is to be filed (no number yet); it is carried by #7433, #7434, #7440, #5277.


## Hub / capability decision table

Every technology in play, and every alternative considered for the same capability, mapped to its hub and capability. Duplicates are alternatives to evaluate — **one installed implementation per capability**, behind one portable Supra port, with proven adapters. SupraHub is a multi-cloud platform: no single cloud (including Cloudflare) is the design; each cloud is one deployment target behind the port.

### How to read this table

- **Stack class** — `agentic` (agent/model/tooling stack), `deterministic` (workflow, scheduling, data-plane logic that must behave identically every run), or `shared` (foundation used by both).
- **Decision** — `Select` (the one implementation for the capability), `Used` (in the codebase today), `Evaluate` (candidate; not installed until a proof decides), `Adapter` (supported behind the Supra port for a specific target; never the design), `Reject` (considered and not adopted; recorded so it is not re-proposed without new evidence).
- **Owner-decided vs recommended** — rows marked **(owner-decided 2026-12-15)** are settled. Rows marked **(recommended — not owner-selected)** are assistant recommendations awaiting an owner decision; they must not be read as selections already made. `Used` rows state current code reality, not a new decision.
- **Priority** — P0 = gate before this work starts; P1 = first proof slice; P2 = second wave; P3 = later / on evidence; Maintain = keep what is used; None = rejected, no work. Priorities, sequence, dependencies, and open decisions live in the CAIO prioritization file under `docs/plans/CAIO/` (dated 2026-12-15); see `docs/plans/CAIO/7654-tech-stack-prioritization.md`.
- **Hub** — stated only where ownership is recorded (RSIHub owns SupraRSI and SupraSyn; SupraTik is COO-owned on the Operations platform with TekHub stewarding its runtime). Hub ownership per `docs/supra/suprahub.md` / skills router.

| Hub | Capability | Stack class | Technology | Decision | Why select | Why reject | Value | Port / adapter | Priority |
|---|---|---|---|---|---|---|---|---|---|
| RSIHub | SupraRSI — agent dev/runtime | agentic | Google ADK (TypeScript) | Select (recommended — not owner-selected) | TypeScript-native agent definition/runtime matching the codebase; portable, not tied to one cloud; one agent definition with deployment-selected adapters | Not yet proven in this codebase; cannot natively deploy onto Letta; adds a runtime to learn and pin | One portable agent runtime for SupraRSI instead of scattered per-agent substrate | SupraRSI agent runtime port; ADK is the primary adapter | P2 |
| RSIHub | SupraRSI — agent dev/runtime | agentic | Cloudflare Think / Agents | Adapter (used today) | Already the substrate of existing agents; native Cloudflare deployment | Cloudflare-specific; making it the design would break the multi-cloud boundary | Existing agents keep running; Cloudflare stays a first-class target without owning the design | SupraRSI agent runtime port; Think is the Cloudflare adapter | Maintain |
| RSIHub | SupraRSI — agent dev/runtime | agentic | Pydantic AI | Evaluate | Strong typed agent framework where Python is the right tool | Python-only; a second general agent runtime beside ADK would be parallel drift | Python-specific agent work without forcing TypeScript | SupraRSI agent runtime port; Python adapter only if a Python use case is proven | P3 |
| RSIHub | SupraRSI — agent dev/runtime | agentic | Letta | Reject | Stateful-agent memory and portability claims | Duplicates Think/SupraRSI responsibilities; parallel runtime; ADK cannot deploy onto it; revisit only if stateful memory/portability proves decisive in a benchmark | Avoids a second agent platform to operate | None — no port binding | None |
| RSIHub | SupraRSI — agent dev/runtime | agentic | LangGraph (as agent runtime) | Reject | Popular graph-based agent orchestration | Parallel agent runtime beside ADK/Think; graph orchestration belongs to SupraFlo (see SupraFlo rows) | One agent runtime, one workflow engine | None — no port binding | None |
| RSIHub | SupraRSI — agent dev/runtime | agentic | Docker Agent | Reject | Native to the Docker agentic stack already adopted for SupraBox | Parallel agent runtime; Docker's value here is sandbox/MCP/deployment, not a second agent definition model | Keeps Docker adoption focused where it won (SupraBox, MCP, SupraPod) | None — no port binding | None |
| RSIHub | SupraRSI — agent dev/runtime | agentic | OpenAI Agents SDK | Evaluate | Mature SDK; useful reference for handoffs/guardrails | Vendor-anchored; parallel runtime if adopted generally | Comparison point for the ADK decision | SupraRSI agent runtime port; only if evaluation overturns ADK | P3 |
| RSIHub | SupraRSI — agent dev/runtime | agentic | Mastra | Evaluate | TypeScript-native agent framework | Parallel runtime beside ADK; no proven advantage recorded yet | Comparison point for the ADK decision | SupraRSI agent runtime port; only if evaluation overturns ADK | P3 |
| RSIHub | SupraSyn — tool/code synthesis | agentic | OpenHands | Select (owner-decided 2026-12-15) | Unattended sandboxed repository/PR work; on-demand code generation for problems with no existing solution, inside a sandbox container; the one candidate able to evaluate a production issue, reproduce, edit, test, and open a PR | Needs sandbox, model gateway, and trace plumbing around it — it is not the whole loop | Production self-fix path: issue → reproduce → fix → tests/evals → PR for human/queue merge | SupraSyn synthesis port; OpenHands runs inside the SupraBox sandbox adapter | P1 |
| RSIHub | SupraSyn — tool/code synthesis | agentic | OpenCode | Reject (evaluated alternative — not a parallel install; owner-decided 2026-12-15) | Interactive coding experience | Interactive-first, not unattended sandboxed PR work; installing beside OpenHands is parallel drift | Recorded as the interactive alternative if the use case changes | None — no port binding unless the decision is revisited | None |
| RSIHub | SupraSyn — tool/code synthesis | agentic | Goose | Reject (evaluated alternative — not a parallel install; owner-decided 2026-12-15) | General MCP automation | General automation, not repository/PR synthesis; parallel install beside OpenHands | Recorded as the general-MCP-automation alternative | None — no port binding unless the decision is revisited | None |
| RSIHub | SupraSyn — tool/code synthesis | agentic | Codex CLI | Evaluate | Strong coding agent; CLI form factor | Vendor-anchored; unattended sandbox/PR fit unproven here | Benchmark comparator for OpenHands on real issues | SupraSyn synthesis port; evaluation harness only | P3 |
| RSIHub | SupraSyn — tool/code synthesis | agentic | Gemini CLI | Evaluate | Strong coding agent; CLI form factor | Vendor-anchored; unattended sandbox/PR fit unproven here | Benchmark comparator for OpenHands on real issues | SupraSyn synthesis port; evaluation harness only | P3 |
| RSIHub | SupraSyn — tool/code synthesis | agentic | SWE-agent | Evaluate | Research-proven issue-to-patch approach | Research tooling; operational fit unproven | Benchmark comparator for OpenHands | SupraSyn synthesis port; evaluation harness only | P3 |
| InvHub | SupraBox — sandbox execution | shared | Docker Sandboxes | Select (owner-decided 2026-12-15) | Primary sandbox: local/Docker-first, portable, matches the Docker deployment base; supersedes the earlier Cloudflare-first sandbox recommendation under the multi-cloud boundary | Managed scale/GPU/Windows/macOS needs are served by the Daytona adapter, not natively | Safe unattended execution for SupraSyn and agent tooling on any Docker host | SupraBox sandbox port; Docker Sandboxes is the primary adapter | P1 |
| InvHub | SupraBox — sandbox execution | shared | Daytona | Adapter (owner-decided 2026-12-15) | Managed scale, GPU, Windows/macOS, snapshots/forks | Managed-service dependence if made primary | Reach beyond local Docker without changing the SupraBox port | SupraBox sandbox port; Daytona adapter | P3 |
| InvHub | SupraBox — sandbox execution | shared | Cloudflare Sandbox | Adapter | Native when the deployment target is Cloudflare | Cloudflare-specific; cannot be the design under the multi-cloud boundary | Cloudflare target parity behind the same port | SupraBox sandbox port; Cloudflare adapter | P3 |
| InvHub | SupraBox — sandbox execution | shared | E2B | Reject | Managed code-interpreter sandboxes | Another managed sandbox beside Docker Sandboxes + Daytona; no recorded advantage that justifies a third | Avoids sandbox sprawl | None — no port binding | None |
| InvHub | SupraBox — sandbox execution | shared | Modal | Evaluate | Managed GPU/serverless execution | Overlaps Daytona's adapter role; unproven need | GPU burst option if Daytona proves insufficient | SupraBox sandbox port; evaluation only | P3 |
| InvHub | SupraBox — sandbox execution | shared | Runloop | Evaluate | Managed dev-environment sandboxes | Overlaps Docker Sandboxes/Daytona; unproven need | Comparator if sandbox requirements change | SupraBox sandbox port; evaluation only | P3 |
| WisHub/SecHub | SupraLin / SupraAud — agent observability & audit | shared | Arize Phoenix | Select (recommended — not owner-selected) | OpenInference-native tracing/evals for agents; self-hostable, portable; supersedes the earlier Langfuse lean | Not yet run here; trace accuracy and operating cost to prove in the P1 slice | Detect-and-diagnose feed for the self-fix loop; audit evidence for agent runs | SupraLin trace port (OTLP/OpenInference in); Phoenix is the primary backend | P1 |
| WisHub/SecHub | SupraLin / SupraAud — agent observability & audit | shared | Langfuse | Evaluate (alternative) | Meets OpenTelemetry via OTLP/HTTP with OpenInference mapping; also touches SupraSet (prompts/config) | No gRPC ingestion; mapping accuracy to prove; adopting both Phoenix and Langfuse would be parallel observability | Fallback if Phoenix proof fails; one backend only | SupraLin trace port; alternative backend behind the same OTLP contract | P3 |
| WisHub/SecHub | SupraLin / SupraAud — agent observability & audit | shared | LangSmith | Reject | Polished tracing/evals | Vendor-hosted, LangChain-anchored; neither LangGraph nor a hosted-only backend fits the multi-cloud boundary | Avoids vendor lock-in in the audit path | None — no port binding | None |
| WisHub/SecHub | SupraLin / SupraAud — agent observability & audit | shared | OpenTelemetry | Used (select as the instrumentation standard) | Already in use with Think/Agents and the D1 run/stage ledger; vendor-neutral | Generic spans alone do not carry agent semantics — needs OpenInference conventions | One instrumentation contract every backend consumes | SupraLin trace port; OTLP is the wire contract | Maintain |
| WisHub/SecHub | SupraLin / SupraAud — agent observability & audit | shared | OpenInference | Select (recommended — not owner-selected) | Agent semantic conventions (LLM/tool/retrieval spans) on top of OpenTelemetry | Convention adoption must be enforced in instrumentation, or traces degrade to generic spans | Comparable agent traces across runtimes and backends | SupraLin trace port; semantic-convention layer over OTLP | P1 |
| SecHub | SupraAud — evaluation | agentic | Inspect AI | Evaluate | Structured model/agent evaluation harness | Parallel eval tooling beside Phoenix evals if adopted without a gap | Rigorous evals where Phoenix evals fall short | SupraAud eval port; evaluation only | P3 |
| SecHub | SupraAud — evaluation | agentic | DSPy | Evaluate | Programmatic prompt/pipeline optimization | Optimization framework, not an eval/audit system of record | Prompt optimization experiments | SupraAud eval port; evaluation only | P3 |
| WisHub | SupraKno — agent memory / knowledge | agentic | VectorMemory / Cloudflare Vectorize | Used (Cloudflare adapter) | In code today with D1/DO state and AI Search | Cloudflare-specific store; cannot be the portable design | Working memory today; migration path, not a rewrite | SupraKno memory port; Vectorize is the Cloudflare adapter | Maintain |
| WisHub | SupraKno — agent memory / knowledge | agentic | pgvector (on PostgreSQL) | Select (recommended — not owner-selected) | Portable vector store co-located with relational data; one data platform for memory, search, and records | Requires the PostgreSQL adoption below; ANN tuning to prove at scale | Memory that moves across clouds with the rest of the data | SupraKno memory port; pgvector is the primary adapter | P3 |
| WisHub | SupraKno — agent memory / knowledge | agentic | Mem0 | Evaluate | Purpose-built agent memory layer | Adopt only if benchmark-proven against VectorMemory/pgvector; otherwise parallel memory semantics | Memory quality if benchmarks justify it | SupraKno memory port; evaluation only | P3 |
| WisHub | SupraKno — agent memory / knowledge | agentic | Letta (memory) | Reject | Stateful memory is its core claim | Memory welded to a rejected parallel runtime; SupraKno owns memory semantics | Memory stays a Supra capability, not a runtime feature | None — no port binding | None |
| WisHub | SupraKno — agent memory / knowledge | agentic | Zep | Reject | Temporal knowledge-graph memory | Parallel memory system; no proven gap in VectorMemory/pgvector recorded | Avoids memory sprawl | None — no port binding | None |
| RSIHub | SupraRSI — model gateway | agentic | LiteLLM | Select (recommended — not owner-selected) | One gateway across model providers behind the existing LLM gateway port; portable, self-hostable | Another service to operate; provider-feature lag possible | Model choice becomes configuration; OpenHands/ADK/agents share one model door | Existing LLM gateway port; LiteLLM is the primary adapter | P1 |
| RSIHub | SupraRSI — model gateway | agentic | Cloudflare AI Gateway | Adapter (dependence rejected) | Native when deployed on Cloudflare; caching/analytics there | Depending on it would tie model access to one cloud | Cloudflare-target parity without design dependence | LLM gateway port; Cloudflare adapter | P3 |
| RSIHub | SupraRSI — model gateway | agentic | Direct provider SDKs (per-agent) | Reject | Fastest path to a single provider's newest features | Every agent wires its own provider, keys, retries, and accounting — ungovernable sprawl | One governed model door; keys and spend in one place | None — all model access through the LLM gateway port | None |
| RSIHub | SupraRSI — model gateway | agentic | Docker Model Runner | Evaluate | Local model serving inside the Docker stack | Local-only; complements rather than replaces a multi-provider gateway | Local/offline model option behind the same port | LLM gateway port; evaluation only | P3 |
| TekHub | SupraFlo — workflow engine | deterministic | SupraFlo (j-stack: JobPipelineControl + stage runner + journal) | Used (select — the only workflow engine) | One engine executes every workflow family; stage records, journaling, retry/replay already built on it | — (incumbent; gaps are filed against SupraFlo, not routed around) | Deterministic execution with auditable stage records everywhere | SupraFlo stage contract is the port; job families are specs, not engines | Maintain |
| TekHub | SupraFlo — workflow engine | deterministic | Temporal | Evaluate (residency-adapter candidate only) | Durable execution at scale; possible residency where SupraFlo's own runner is not the host | As a second engine it would split the ledger, journal, and stage semantics — that form is rejected | Scale/residency option without a second workflow semantics | SupraFlo residency adapter candidate; same stage contract and ledger | P3 |
| TekHub | SupraFlo — workflow engine | deterministic | LangGraph (workflows) | Reject | Graph workflows for agents | Second workflow engine beside SupraFlo; agent graphs are SupraRSI concerns, deterministic flow is SupraFlo's | One engine, one scheduler, one ledger | None — no port binding | None |
| TekHub | SupraFlo — workflow engine | deterministic | Google ADK workflows | Reject (as workflow engine) | Convenient agent-flow primitives inside ADK | Second workflow engine; ADK is adopted (if selected) for agent definition/runtime, not deterministic orchestration | Deterministic flow stays in SupraFlo even where agents run on ADK | None — ADK agent stages are called by SupraFlo, not vice versa | None |
| TekHub | SupraFlo — workflow engine | deterministic | DBOS | Evaluate | Database-backed durable execution | Same second-engine risk as Temporal; no recorded gap it uniquely fills | Comparator for the residency-adapter question | SupraFlo residency adapter candidate; evaluation only | P3 |
| TekHub | SupraFlo — workflow engine | deterministic | Restate | Evaluate | Durable execution with a simple programming model | Same second-engine risk; no recorded gap it uniquely fills | Comparator for the residency-adapter question | SupraFlo residency adapter candidate; evaluation only | P3 |
| TekHub | SupraQue — eventing / queues | shared | NATS JetStream | Select (recommended — not owner-selected) | Portable, lightweight, durable streaming that runs anywhere Docker runs; fits multi-cloud | New infrastructure to operate; exactly-once semantics still an application concern | One event backbone across clouds and local Docker | SupraQue event port; JetStream is the primary adapter | P3 |
| TekHub | SupraQue — eventing / queues | shared | Kafka | Evaluate | Proven high-throughput event streaming | Heavier operations than JetStream for current scale | Scale option if event volume outgrows JetStream | SupraQue event port; evaluation only | P3 |
| TekHub | SupraQue — eventing / queues | shared | Redis Streams | Reject (as primary) | Already familiar; simple streams | Cache-first store as the event backbone; durability/retention semantics weaker than JetStream | Eventing semantics owned by SupraQue, not borrowed from a cache | Adapter only where an incumbent Redis must be bridged; never primary | None |
| TekHub | SupraQue — eventing / queues | shared | Cloudflare Queues | Adapter | Native when deployed on Cloudflare | Cloudflare-specific; cannot be the design | Cloudflare-target parity behind the same port | SupraQue event port; Cloudflare adapter | P3 |
| WisHub | Data platform (all capabilities) | shared | PostgreSQL + pgvector | Select (recommended — not owner-selected) | Portable primary data platform: relational integrity (3NF, FKs), vectors, and full-text search in one store, on any cloud or Docker host | Migration from D1-centric persistence is real work; must ride the CDO ORM foundation, not a hand-rolled track | Data that is not stranded on one cloud; one store for records, memory, and search | ORM port (CDO foundation); PostgreSQL is the primary adapter | P3 |
| WisHub | Data platform (all capabilities) | shared | Cloudflare D1 | Used (adapter) | In use today; all durable data currently lands in D1 behind ORM adapters | Cloudflare-specific; cannot be the portable design | Working persistence today; Cloudflare target parity | ORM port; D1 is the Cloudflare adapter | Maintain |
| WisHub | Data platform (all capabilities) | shared | SQLite | Adapter (local) | Zero-service local/Docker development and edge embedding | Single-writer limits; not the multi-user primary | Local parity for development and Docker proof | ORM port; SQLite is the local adapter | Maintain |
| WisHub | Search (SupraKno / retrieval) | shared | PostgreSQL FTS + pgvector | Select (recommended — not owner-selected) | Lexical + vector hybrid search in the primary data store; no separate search cluster to run | Ranking quality at large corpus scale to prove | Search without another stateful system | Search port; PostgreSQL hybrid is the primary adapter | P3 |
| WisHub | Search (SupraKno / retrieval) | shared | Cloudflare AI Search | Used (adapter) | In use today for report/knowledge indexing | Cloudflare-specific; cannot be the portable design | Working search today; Cloudflare target parity | Search port; AI Search is the Cloudflare adapter | Maintain |
| WisHub | Search (SupraKno / retrieval) | shared | OpenSearch | Evaluate | Dedicated search at scale; rich ranking | Another stateful cluster to operate; adopt only on a proven ranking/scale gap | Scale option if PostgreSQL hybrid search proves insufficient | Search port; evaluation only | P3 |
| TekHub | MCP / tools | agentic | SupraReg (tool/capability registry) | Used (select — registry of record) | Capability routes and tool bindings are SupraReg registry bindings, not seeded rows or ad-hoc lists | — (incumbent; gaps filed against SupraReg) | One catalogue every agent, job, and picker reads | SupraReg is the registry port; tools bind through it | Maintain |
| TekHub | MCP / tools | agentic | Docker MCP Gateway (with MCP Catalog/Toolkit) | Evaluate (adapter candidate) | Curated MCP servers, gateway governance, native to the adopted Docker stack | Must bind through SupraReg, not become a second registry; governance fit to prove | Tool supply and gateway controls without hand-rolling | SupraReg binding; Docker MCP Gateway as a tool-source adapter | P3 |
| TekHub | MCP / tools | agentic | Composio | Reject | Large hosted tool catalogue | Hosted third-party tool plane beside SupraReg; credentials and semantics leave the platform | Tools stay registered, governed, and portable | None — no port binding | None |
| TekHub | MCP / tools | agentic | Arcade | Reject | Hosted tool/auth layer for agents | Same hosted-tool-plane problem as Composio | Tools stay registered, governed, and portable | None — no port binding | None |
| RSIHub | SupraRSI — agent channels / protocols | agentic | A2A (agent-to-agent protocol) | Evaluate | Interoperability with external agents | Protocol adoption before SupraRSI itself is a controlled capability is premature | External-agent reach when SupraRSI matures | SupraRSI channel port; evaluation only | P3 |
| TekHub | SupraPod — deployment | shared | Docker / Docker Compose | Used (select — primary deployment) | Docker-first deployment already the base (local Docker proof, Compose services); portable across clouds and on-prem | Compose is not a multi-node orchestrator; scale-out is the Kubernetes question | One deployment shape from laptop to cloud VM | SupraPod deployment port; Compose is the primary adapter | Maintain |
| TekHub | SupraPod — deployment | shared | Kubernetes | Evaluate | Multi-node orchestration at scale | Operational weight unjustified until scale demands it; must not become a second deployment semantics | Scale option behind the same SupraPod port | SupraPod deployment port; evaluation only | P3 |
| TekHub | SupraPod — deployment | shared | Google Cloud Run | Adapter | Managed containers on GCP | Cloud-specific; adapter only | GCP target parity | SupraPod deployment port; Cloud Run adapter | P3 |
| TekHub | SupraPod — deployment | shared | AWS Lambda | Adapter | Managed functions on AWS | Cloud-specific and function-shaped; adapter only where the shape fits | AWS target parity where suitable | SupraPod deployment port; Lambda adapter | P3 |
| TekHub | SupraPod — deployment | shared | Cloudflare Workers | Adapter (used today) | Current production runtime target | Cloudflare-specific; one target, never the design | Cloudflare target parity; existing deployment keeps running | SupraPod deployment port; Workers adapter | Maintain |
| SecHub | Browser / testing (SupraAud + SupraRSI browser tooling) | shared | Playwright | Used (corrected — in code via `@playwright/test` / `test:e2e`; previously listed only as Proposed) | Browser foundation for end-to-end tests and agent browser tooling; already wired into CI | — (incumbent) | Real-browser proof of user surfaces; agent browser actions on the same foundation | Browser port; Playwright is the primary adapter | Maintain |
| SecHub | Browser / testing (SupraAud + SupraRSI browser tooling) | shared | Stagehand | Evaluate | AI-assisted browser automation on top of Playwright | Adopt only if proven against plain Playwright for agent tasks; otherwise another layer | Resilient agent browsing if it earns its place | Browser port; evaluation layer over Playwright | P3 |
| SecHub | Browser / testing (SupraAud + SupraRSI browser tooling) | shared | Browser Use | Reject | Popular agent-browser framework | Parallel browser stack beside Playwright; Python-centric | One browser foundation for tests and agents | None — no port binding | None |
| Operations platform (COO-owned; TekHub stewards runtime) | SupraTik — scheduling | deterministic | SupraTik | Used (select — the only scheduler) | One scheduler for every job; default schedule and schedule semantics owned in one place; SupraFlo executes, SupraTik schedules | — (incumbent; gaps filed against SupraTik) | No per-job cron sprawl; schedules visible and governable in one place | SupraTik schedule port; jobs declare specs, SupraTik owns timing | Maintain |
| Operations platform (COO-owned; TekHub stewards runtime) | SupraTik — scheduling | deterministic | Cloudflare Cron Triggers | Adapter | Native timer when deployed on Cloudflare | A timer is not a scheduler; semantics (defaults, visibility, governance) stay in SupraTik | Cloudflare target parity for wake-ups | SupraTik wake-up adapter; never the schedule of record | Maintain |
| Operations platform (COO-owned; TekHub stewards runtime) | SupraTik — scheduling | deterministic | Ad-hoc cron / in-code timers | Reject | Zero-infrastructure scheduling | Ungoverned, invisible, per-job scheduling — exactly what SupraTik exists to replace | One scheduler, one place to look | None — all scheduling through SupraTik | None |
| TekHub | SupraReg — registry | shared | SupraReg | Used (select — registry of record) | Capability routes are SupraReg bindings; one catalogue for capabilities, tools, providers, and pickers | — (incumbent; gaps filed against SupraReg) | Single source of truth instead of seeded rows and static lists | SupraReg is the registry port | Maintain |
| TekHub | SupraReg — registry | shared | Docker MCP Catalog / Toolkit | Evaluate (tool-source adapter) | Curated MCP server supply inside the adopted Docker stack | A catalogue of tools is not the platform registry; must feed SupraReg, not rival it | Tool supply without a second registry | SupraReg ingestion/binding adapter; evaluation only | P3 |
| TekHub | SupraReg — registry | shared | Seeded registry rows / static config lists | Reject | Simple to start | Registry data duplicated into seed tables and code lists drifts from the bindings of record | Registry truth lives in exactly one place | None — routes and catalogue entries are SupraReg bindings | None |
| TekHub | SupraSet — configuration / settings | shared | SupraSet (externalized config, seeded to D1, UX-manageable) | Used (select — config mechanism; consolidation in progress) | Config zero-in-code: every variable/constant/default externalized, one canonical definition, one resolution path, missing config refuses by name | Consolidation (#6899 line) not yet complete everywhere; gaps filed, not routed around | Operators change behaviour without code deploys; no duplicated defaults | SupraSet config port; values seeded to the data platform, managed in UX | Maintain |
| TekHub | SupraSet — configuration / settings | shared | Langfuse (prompts/config) | Evaluate (only if adopted for SupraLin/SupraAud) | Prompt management beside traces if Langfuse wins the observability evaluation | Must not become a second config source of truth beside SupraSet | Prompt lifecycle where traces live, if that backend is chosen | SupraSet binding; prompt assets only, never general config | P3 |
| TekHub | SupraSet — configuration / settings | shared | In-code constants / env-only configuration | Reject | Fastest to write | Violates config zero-in-code; duplicated defaults and silent fallbacks | Configuration is data: visible, seeded, UX-manageable | None — code holds logic only | None |
| TekHub | SupraSet — configuration / settings | shared | Cloudflare env vars / wrangler vars | Adapter (deployment binding only) | Native binding mechanism on the Cloudflare target | Deployment bindings are not the config source of truth | Cloudflare target parity without config drift | SupraSet deployment adapter; values originate in SupraSet | Maintain |

### Notes

- **One installed implementation per capability.** `Evaluate` and `Reject` rows are not installed. An evaluation that wins replaces the incumbent through its port; it does not join it.
- **Ports before products.** Every `Select`/`Adapter` row binds through the named Supra port. Replacing an adapter must not change capability semantics, the ledger, or the registry.
- **Cloudflare is a target, not the design.** Think, Vectorize, D1, AI Search, Queues, Cron Triggers, Workers, and AI Gateway rows are adapters for the Cloudflare deployment target. The portable primary in each capability is the `Select` row.
- **Deterministic core stays deterministic.** SupraFlo is the only workflow engine and SupraTik the only scheduler. Agent runtimes (ADK, Think) are called by SupraFlo for agent stages; they do not orchestrate deterministic flow.
- **Playwright correction.** Playwright is `Used` (`@playwright/test`, `test:e2e`), mapped to SupraAud/testing and SupraRSI browser tooling — not merely Proposed.

## Technology listing — framework consumption, decisions, evaluations (owner, 2026-12-28)

This is the one canonical technology document: inventory, framework-consumption sequence, decisions, and evaluations live here only; plans and decision records point here and never restate the definition. Every technology maps hub -> capability, one installed per capability, duplicates are owner decisions. Documentation decisioning is upfront, adoption is gradual: each item is Select, Evaluate, or Reject below, sequenced, with a workstream sub-issue under #9061 filed before any adoption slice. No adoption code beyond P0 existing frameworks lands in PR #9066; nothing unapproved is installed.

Framework-consumption sequence, in order, each step consuming the framework before any custom mechanism is considered: (1) generated definitions and the one CTO generation pipeline; (2) one SupraVia Hono middleware gateway generating API+MCP from definitions; (3) generated client from the gateway contract; (4) generated fast-check property and contract tests in SupraOps QA; (5) OpenTelemetry instrumentation through the existing OTLP pipeline; (6) Playwright journeys and the SupraIVV live proof; (7) scorecard/dashboard evidence. Custom census: the generated census (archive, doors, residency, manual tests) is the measurement; no manual census, and custom code that duplicates a framework capability is a deprecation candidate in the daily loop, classified by owning capability.

| Technology | State | Owning capability | Dependency / next step |
|---|---|---|---|
| Client generator: Kubb vs Hey API | Evaluate (select one after evaluation) | SupraVia (contract), SupraExp (consumption) | Depends on gateway OpenAPI generated from definitions; evaluate both against the generated contract, one winner, no hand-written client; remainder until owner decides |
| fast-check | Select — adopted, in generation routine | SupraOps | Generated property tests every PR (`npm run qa:supraops`); manual pins retire on proof |
| OpenTelemetry | Select — used; `@hono/otel` decided 2026-12-08 (#7396), not installed | SupraOps | Existing OTLP pipeline; gateway spans land with SupraVia middleware, no second telemetry SDK |
| Idempotency middleware | Evaluate | SupraVia | One gateway middleware concern (with validation, tenant/broker checks, limits, audit); evaluate existing Hono ecosystem middleware before custom code; remainder until decided |
| Vercel AI SDK (`ai`, `@ai-sdk/react`) | Evaluate — select (adopt) or reject (remove), decision owed | SupraRSI (agent tools), SupraExp (client) | Currently used; decide adopt fully behind the agent seam or remove in favour of the gateway/MCP path; no parallel chat stack either way |
| CopilotKit / AG-UI | Evaluate (#3082 survey) | SupraExp | Agent-to-UI transport evaluation against Copilot+MCP through the gateway; remainder until decided |
| Ledger (credits/money) | Evaluate | SupraPay / SupraRev (FinHub) | Deterministic money/credits; evaluate existing ledger libraries vs D1 double-entry on the ORM foundation; credits capture gap in P0 proof feeds this |
| Auth | Evaluate | SupraSec | Signed-in session gap #8549 is the immediate remainder; evaluate against existing session machinery before any new auth stack |
| Commercial foundations | Reject | SupraHub (all hubs) | No commercial platform foundation adopted; FOSS, port-first, multi-cloud; vendor services only behind named seams with a port |

