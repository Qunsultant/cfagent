# API model and stack — one schema, one door, one docs page

**Status:** decided (Venus 2026-12-04). **Owner:** CTO lane (#CTO-mbshr).
**Programme:** #6439 (all APIs on Scalar). **Implementation:** #1024 (P2 contract
slice first, then the 11 family lanes). **This doc** lands with the P2 PR and
is the one place collaborators read before touching an API route.

## 1. What it is, in business terms

**The problem.** Every platform API is a route in a hand-built router, each
branch re-solving the same three questions — who is calling, is the request
well-formed, what does a failure look like — in its own way. The docs list
route names, but most routes show no contract, because only four groups of
routes have a real schema (pilot, stock, the opportunity hunt, CBO
commercial + platform); the rest carry the marker "schema: not yet
specified". APIs and MCP tools are two surfaces whose schemas are
maintained by hand, so they drift apart. Three different patterns carry
schemas today (the CBO registry, the hunt chanfana routes, the routeSchemas
registry) — the same job done three ways.

**The model.** Every platform API runs on ONE stack: one door, one schema,
one docs page, generated — never hand-written. A developer or operator
opens `/api/docs`, finds the operation, and calls it, knowing the docs,
the API, and the MCP tool all describe the same operation, because one
schema feeds all three.

**The value.** One way to build any API and one way to call it. No second
adapter to choose between. No hand-written schemas to keep in sync. No
drift between the API and the MCP catalogue. When the one stack improves
— a better docs page, a stricter validation, a faster door — every API
improves with it, and no consumer changes.

## 2. The target stack

| Piece | What it is | Role |
|---|---|---|
| Hono | The one API adapter (`src/api/honoAdapter.ts`) | The door every API route goes through. Proven in production on the hunt routes. No second adapter is built to compare. |
| zod | The one schema source (`src/api/routeSchemas.ts` — the one registry, SupraReg) | One zod schema per operation. It generates the API spec, the MCP catalogue, the docs, and request validation. |
| chanfana | OpenAPI generation + request validation from zod | Turns the zod schemas into the OpenAPI document and validates request bodies against them before the handler runs. |
| Scalar | The one docs UI, at `GET /api/docs` (#6801, merged) | The one place to read every API. Swagger is retired. |
| `/openapi.json` | The generated spec (`buildOpenApiSpec`) | The machine-readable list of every route and schema. Components come only from the zod registry. |
| MCP catalogue | `inputSchema` derived from `zodSchema` at catalogue build (G1, #7055) | No hand-written `jsonSchema` literals. The MCP tools cannot drift from their schemas. |
| Handlers | Framework-free contract handlers (`src/api/handlerContract.ts`, `src/api/handlers/`) — SupraFlo | The business logic, unchanged behind the door. A handler imports no framework; the adapter is the only framework touchpoint. |
| SupraWay | The one route-building way (`docs/supra/supraway.md`) | The way lanes build routes: one adapter, framework-free handlers, auth resolved once, bodies validated from zod, one error shape. |

**Rules of the stack.** No Durable Objects in the adapter path — the
adapter runs in the Worker; deterministic work stays on SupraFlo; DOs are
for agent turns only. No fallbacks — a family either runs behind the
adapter or behind the old router, never both; the old hand-rolled router
retires when the last family moves. Auth and IAAA behaviour (#945:
wired-session validation, idle expiry, step-up gating, PDP gates, audit
trail) are unchanged — the adapter resolves the caller once per request
and handlers read identity from the contract, never re-resolve it.

**SupraStack mapping.** SupraVia is the Hono door, with the schema as its
contract. SupraReg is the one registry the route definitions resolve
their schemas against. SupraFlo executes the handlers, unchanged behind
the door. SupraWho carries the identity the auth context resolves.
SupraWay is the one route-building way, enforced by the zero-unspecified
pin (G3, #7059). No new capability is created; nothing is duplicated.

**What is already done.** G1 (#7055, merged) — MCP `inputSchema` derived
from zod, 151 hand-written `jsonSchema` literals deleted. G2 (#7056,
merged) — 29 pilot + stock zod schemas, API routes from the same
schemas, explorer catalogue generated from the served spec. #6801
(merged as PR #7179) — Scalar at `/api/docs`, Swagger retired. P2
(#1024 Phase 2, this PR) — the one adapter + handler contract, with
`GET /api/me` ported as the proof route and the old branch deleted.

## 3. The migration shape

**P2 first.** The one adapter + handler contract. Lanes build against it —
see `docs/architecture/domains/application/api-adapter-contract.md` (the contract
itself; this doc does not duplicate it). The proof route is `GET /api/me`.

**Then the 11 family lanes, in Venus's order.** One pass per route:
schema + adapter together. The old router branch for a route is deleted
when the route moves — a clean cutover, no fallback. Lanes run in
parallel; merges are sequenced by one merge coordinator; full battery at
checkpoints, affected shards + pins per lane. G3, the zero-unspecified
pin (#7059), lands LAST — it compares generated outputs that only exist
once families are schemed.

| # | Family | Routes | To do |
|---|--------|--------|-------|
| 1 | Market data & screens | `/api/market-data/*`, `/api/market/*`, `/api/reports*`, `/api/opportunity-hunt/*`, `/api/retrieval/*` | 13 |
| 2 | Schedules, jobs & runs | `/api/schedule/*`, `/api/schedules*`, `/api/jobs/*`, `/api/chains/*`, `/api/traces`, `/api/retention/purge` | 16 |
| 3 | Access & identity (IAAA) | `/api/iaaa/*`, `/api/governance/*` | 32 |
| 4 | Auth & public | `/auth/*`, `/login`, `/api/public/*`, `/.well-known/*` | 12 |
| 5 | Commercial, billing & payments | `/api/payments/*`, `/api/premium/*`, `/api/revenue`, `/api/referrals*`, `/api/ads*`, `/api/external-ads*`, `/api/categories` | 21 |
| 6 | Trading & brokerage | `/api/etrade/*`, `/api/trading/*`, `/api/options/*`, `/trade/approve`, `/voice/trade` | 23 |
| 7 | MCP, agents & chat | `/mcp*`, `/api/mcp*`, `/a2a/*`, `/agents/*`, `/api/agents/*`, `/api/nlq`, `/api/chat`, `/nlq/webhook` | 10 |
| 8 | Saga (paid screener-to-trade) | `/api/saga/*`, `/api/meter/*` | 5 |
| 9 | Messaging & social | `/api/social/*`, `/slack*` | 11 |
| 10 | Privacy, user & personal | `/api/privacy/*`, `/api/user/*`, `/api/me`, `/api/features`, `/api/memory/*`, `/api/qa/*` | 11 |
| 11 | Observability & ops | `/api/telemetry/*`, `/api/audit/*`, `/api/admin/*`, `/api/products/*`, `/api/schema/*`, `/api/browser/*`, `/api/api-keys*` | 16 |

Counts from `docs/architecture/domains/application/api-domains.md`
(`API_ENDPOINT_CATALOG`, 183 entries; the 8 Meta & docs entries are not
a migration family). The old router retires when the last family moves.

**"Done" for a family means:** every route in the family has a zod
schema + an adapter-mounted handler + tests + a spec entry, the battery
is green, and the Deploy run is green. The family is then on the one
stack, and its old router branches are gone.

## 4. How collaborators help

**Claim one family at a time, in the order above.** One lane, one family
— single-lease claiming (gitops §24): before starting, check existing
branches and PRs for a claim on that family, then record an `Agent
Claim` comment on the family issue and notify #agentic-org. Do not start
a family another lane has claimed. Do not take two families at once.

**Build against the P2 contract.** Read
`docs/architecture/domains/application/api-adapter-contract.md` and the API
adapter way in `docs/supra/supraway.md` first. A route is one
definition in the contract route table plus one framework-free handler
in `src/api/handlers/` — no adapter change, no router-branch change.
The response schema must be a key in the one zod registry.

**One issue + PR per family, gitops discipline.** TDD red → green.
Preflight gates run BEFORE the PR is created (a draft PR is not a
holding pen). Policy Gate full evaluator against the PR body. Lane
label + agent hashtag on the issue and the PR. Merge queue only.
Verify the merge from primary sources (PR read `merged=true` AND the
change present in `origin/main`) plus the post-merge Deploy run green.
§15 completion report per slice.

**Do not:** build a second adapter; write a hand-rolled schema or a
hand-written `jsonSchema` literal; leave the old router branch running
beside the new route; file a separate docs PR (docs ride with the code
PR); re-decide the stack — Hono, zod, chanfana, Scalar are decided
(#1024, #6439). The MCP transport question (inside or outside the
adapter) stays open for the MCP & chat family lane to answer when its
turn comes — do not decide it in another family's slice.

**Where to look.** #1024 — the implementation vehicle (P2 definition,
framework decision, open questions). #6439 — the programme record
(domains, order, rulings). `docs/architecture/domains/application/api-domains.md`
— the 12 domains with counts and schemed status.
`docs/architecture/domains/application/api-adapter-contract.md` — the contract
to build against. `docs/supra/supraway.md` — the ways. #7059 — G3,
the sync pin, last.

## 5. References

- #6439 — programme record (all APIs on Scalar; approved shape).
- #1024 — implementation vehicle (Hono/zod/chanfana/Scalar; P2 + lanes).
- #6801 — Scalar re-homing (merged as PR #7179).
- #7055 (closed, G1), #7056 (closed, G2), #7059 (open, G3 last).
- `docs/architecture/domains/application/api-domains.md` — domains + counts.
- `docs/architecture/domains/application/api-adapter-contract.md` — the contract.
- `docs/supra/supraway.md` — the API + MCP generation way, the API
  adapter way, the route-building way.
