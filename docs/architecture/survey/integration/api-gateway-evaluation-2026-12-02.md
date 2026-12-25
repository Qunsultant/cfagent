---
type: survey
status: snapshot
domains: [integration, platform, security, application]
capabilities: [SupraHub, SupraVia, SupraWay]
issue: null
adr: [application/0034, data/0002]
---

# API Gateway evaluation — SupraHub / Qunsultant/cfagent

**Status:** DRAFT evaluation, 2026-12-02. Prepared for Venus's task "create a task to evaluate this" (2026-12-02 12:52 EST). Research + drafts only: no code changes, no PRs, no GitHub writes, no repo-file edits.
**Verified on:** origin/main `54fe2f707` (fetched 2026-12-02). Cloudflare docs fetched 2026-12-02.
**SupraWay draft companion:** `~/workspace/.work/supraway-transport-gateway-draft.md` (transport + edge-protection ways, technology-platform definition, full platform→capability map).

## 0. Bottom line

**Do not build a port/adapter for Cloudflare API Gateway now.**

Three facts, each verified, each independently sufficient:

1. **The premise changed.** The earlier owner decision (ADR 0034 D7, 2026-11-18) to "use API Shield schema validation on the free tier" rests on a docs reading the current Cloudflare docs contradict. Current docs (updated 2026-11-11, fetched 2026-12-02) say API Shield features require the paid Enterprise add-on, and Schema Validation is available only to customers with the API Security entitlement or invited Enterprise closed-beta customers. The free-tier limits table is resource caps, not availability ("These limits do not determine availability").
2. **The current spec does not fit even if Free were available.** Measured on main: `buildOpenApiSpec()` emits 326,734 bytes (~319 KiB), 265 paths, 260 operations. Free allows 200 KiB combined and 100 saved endpoints; Pro allows 500 KiB but only 250 endpoints. Only Business (2 MiB / 500 endpoints, $200/mo) fits as-is.
3. **It would not replace anything.** API Shield cannot do auth (IAAA/PDP stays in-Worker), cannot do door gates, cannot dispatch. It adds edge shape validation and (Enterprise-only) discovery/abuse detection — defense in depth, not a replacement for the Worker router. The correct shape, when the entitlement/price decision is ever made, is an *optional edge adapter* (which D7/D11 already said) — not a gateway build.

The decision D7 needs is therefore not "build the adapter" but "re-confirm the premise against the dashboard, or withdraw the free-tier assumption." That is an owner decision, not a code decision — exactly as D7's own STOP rule states.

## 1. Should we build a port/adapter for API Gateway?

### 1.1 What "port/adapter" means here

- **Port** = the gateway interface the platform depends on: "validate this request's shape against the API contract before it reaches a handler" and "know the endpoint inventory."
- **Adapter** = the Cloudflare API Gateway (API Shield) implementation of that port, configured as code. The other adapter for the same port today is the in-Worker validation: zod schemas at doors/handlers + the explicit-route table + the fail-closed terminus.

The repo already has this pattern (ADR 0002, port-first): domain code depends on interfaces in `src/data/*` with D1 + in-memory adapters behind composition roots. A gateway port would follow the same shape — but a port is only worth building when there are two implementations to swap, or one implementation to isolate. Today there is one implementation (in-Worker) and the second (API Shield) is not purchasable on our plan.

### 1.2 Recommendation: NO, not now — with the conditions that would flip it

**Do not build it now, for these reasons:**

- **Replacement cost exceeds the gain.** The in-Worker gateway already covers auth (IAAA PDP at the gate), explicit routing, fail-closed unmatched paths, per-route throttling, zod shape validation, and named refusals. API Shield would add exactly one thing we lack at the edge: rejecting malformed requests *before* Worker CPU is spent — plus Discovery and abuse detection, both Enterprise-only in current docs. That is a CPU-saving and inventory nicety, not a missing capability.
- **What the alternative lacks.** API Shield cannot replace the router: it has no notion of our caller identity (IAAA), no door gates, no dispatch modes, no SupraWho context. Any design that treats it as "the gateway" would leave a second gateway (the Worker) in place anyway — two gateways, which is exactly the duplication SupraLab §1.1 forbids. The only honest shape is "Worker router = the gateway; API Shield = an optional edge validation adapter in front of it," which is what D7/D11 already decided.
- **Platform-over-custom.** The rule points to using the platform service *where it covers the need*. For schema validation at the edge, the platform service (API Shield) is the right tool — when it is actually available to us. For auth, dispatch, and gating, no Cloudflare product covers the need, so the custom Worker router stays. Platform-over-custom does not mean "replace working custom code with an unavailable platform feature."
- **"Usage doesn't mean continue."** The existing custom router is not a reason to keep it — but the argument runs the other way too: the fact that we *would like* edge validation is not a reason to build an adapter for a product we cannot buy. The decision must be argued from what the alternative provides *on our plan*, and on our plan it provides mTLS (unconfigured, available) and nothing else from the API Shield set.
- **The premise is unverified and now contradicted.** D7's REQUIRED dashboard verification was never performed (design author had no dashboard access; no Terraform, no CI, no config exists in the repo — verified by grep 2026-12-02). The current docs contradict the 2026-11-18 reading. Building before the dashboard check would violate D7's own STOP rule.

**Flip conditions (any one re-opens the question):**

1. Dashboard confirms Schema Validation is enabled for our zone on our current plan (or the owner approves the Enterprise API Shield add-on / Business plan that fits the spec).
2. The one-spec work lands (#7059) AND the spec fits the plan's caps (or is split into ≤5 schemas that do).
3. A measured gap appears that only edge validation closes (e.g., malformed-request CPU spend dominating Worker cost) — with numbers, not assertion.

### 1.3 What already exists: the earlier decision

This question is not new. It was already decided, once, by the CBO lane with owner direction:

- **ADR 0034 D7** (`docs/architecture/adr/application/0034-cbo-api-layer.md:253`): "use API Shield schema validation on the free tier, configured as code (Terraform provider or Cloudflare API calls in CI/CD, versioned in the repo, applied post-build)." Free-tier facts as verified 2026-11-18: 100 saved endpoints, 5 uploaded schemas, 200 KiB, Block-only; JWT + discovery Enterprise-only; mTLS on every plan; 1 rate-limit rule.
- **Amended by D11** (`0034-cbo-api-layer.md:378`): the gateway is an OPTIONAL edge adapter only — the server is fully functional without it, and no slice may depend on edge validation being present.
- **Design doc §7** (`docs/architecture/domains/application/cbo-api-layer-design.md:371`): same decision, with rollout (money paths first, split into ≤5 schemas, staging validation before Block) and a per-zone budget note (the `api` hostname shares the zone's 100-endpoint/5-schema budget).
- **`docs/architecture/domains/business/payments-cbo.md:244`**: same summary.

**Nothing from that decision was ever implemented.** Verified 2026-12-02: no Terraform files, no `.github/workflows` API Shield references, no `schema_validation` code or config anywhere in `src/`, `config/`, `scripts/`, `.github/`. `docs/supra/supralab.md` §3.3.3 lists API Shield as "not used — No API Shield configuration." The §7.1 dashboard verification is recorded as REQUIRED, UNPERFORMED.

This evaluation therefore does not overturn D7 — it reports that D7's factual premise no longer matches the vendor's current docs, and that D7's own STOP rule blocks building until the dashboard check is recorded.

## 2. Why are we not using API Gateway today?

### 2.1 Short answer

Because the decision to use it was made with a verification step that was never performed, and the gateway we already have covers everything except the two things API Shield would add (edge shape validation, discovery) — both of which are Enterprise-gated in the current docs.

### 2.2 What our current gateway is (from the code)

The platform's gateway is the Worker itself — SupraVia, "the one ingress discipline" (`docs/supra/supravia.md`):

- **One Worker, one front door.** Worker `ai-search-agent` (`src/server.ts`), custom domain `agent.openaimp.com`, `workers_dev: false` (`wrangler.jsonc`). ASSETS serves static files; `run_worker_first` only for `/` and `/index.html`.
- **Explicit routes, no catch-all.** `src/server/routes/core.ts` is the Worker ingress sequence. Route families are explicit method+path pairs (#6914 pipeline-policy, #6920 broker orders, #6921 enrichment, `POST /api/chat` to the OrchestratorAgent turn). Hunt routes are explicit in `src/api/huntHonoApp.ts` (mounted at `core.ts:186`).
- **Fail-closed terminus.** Unmatched `/api/*` paths return 401/404 JSON in the Worker and are never forwarded to a Durable Object (`core.ts:349-357`: "Unmatched `/api/*` paths fail closed with 401 or 404 JSON in the Worker (never DO)").
- **Caller resolution at the gate.** The Worker resolves the API caller before dispatch (`src/server/resolveApiCaller.ts`) and replaces client-supplied identity headers with verified caller facts (`core.ts:340-346`: strips `x-user-login`/`x-principal-kind`, sets them from the resolved caller). Authorization is IAAA/PDP in-Worker.
- **Doors dispatch, they do not execute.** Mesh doors (stock screen, options strategy, Stock Copilot, stage control, config, payments), chat/MCP doors, schedule/event doors — each validates input shape, applies door gates, and dispatches into SupraFlo or a registered capability surface (`docs/supra/supravia.md` §2).
- **In-Worker throttling.** `src/api/ingress.ts` + `src/config/apiIngressModes.ts`: `WS_UPGRADE_BURST` 60/min, `PUBLIC_REST_BURST` 300/min, plus webhook signature checks and JSON-RPC error shapes. (Per-route, in code — not the Rate Limiting product.)
- **In-Worker shape validation.** zod schemas at doors and handlers (e.g., hunt routes via chanfana from zod schemas in `src/api/opportunityHuntSchemas.ts`); the one-spec work (#7059) is the convergence of the two spec generators, not a new validation layer.
- **Docs UI.** Scalar at `/api/opportunity-hunt/docs` (`huntHonoApp.ts:76`); Swagger at `/api/docs` (`core.ts:165`) — ruled retired by Venus 2026-12-02, Scalar is the one docs UI (#6801).

### 2.3 What it covers vs what API Shield would add

| Need | Covered today (in-Worker) | API Shield would add |
|---|---|---|
| Auth / caller identity | Yes — IAAA/PDP at the gate | Nothing (no auth concept of ours) |
| Explicit routing / dispatch | Yes — explicit routes + doors | Nothing |
| Fail-closed unknown paths | Yes — 401/404 terminus | Nothing |
| Request shape validation | Yes — zod at doors/handlers (after Worker CPU) | Same validation *before* Worker CPU (saves CPU on malformed requests) |
| Endpoint inventory | Partial — two hand-maintained catalogues (#7055 open) + MCP catalogue (generated, #6438) | API Discovery learns it from traffic — **Enterprise-only** |
| Abuse detection (volumetric) | No — in-app caps only (fan-out guard, throttles) | Volumetric abuse detection — **Enterprise-only** |
| mTLS (client certs) | No — not configured | mTLS with Cloudflare-managed CA — **available on every plan** (unconfigured) |
| JWT validation | No — IAAA session cookies, not JWTs at the edge | JWT validation — **Enterprise-only** |
| Rate limiting per consumer | Partial — 1 product rule (Free) + in-Worker throttles | Advanced rate limiting — **Enterprise add-on** |
| Management / monitoring | Partial — Workers Logs, Analytics Engine, OTel | Profile Analysis, schema dashboards — **Enterprise add-on** |

So the gap API Shield closes on our plan is narrow: edge shape validation (if available) and mTLS (available, unconfigured). Everything else it offers is Enterprise-gated.

## 3. Does API Gateway have a free tier?

**No — not as a product, in the current docs.** What is free is the *underlying zone plan* (Free/Pro/Business) plus a few individual API Shield components. The distinction matters and is where the 2026-11-18 reading went wrong.

### 3.1 Verified from Cloudflare's own docs (fetched 2026-12-02)

- **API Shield overview** — https://developers.cloudflare.com/api-shield/ : "Unless specified otherwise on a feature page, API Shield features require the paid API Shield add-on on an Enterprise plan." / "Enterprise-only paid add-on."
- **Plans** — https://developers.cloudflare.com/api-shield/plans/ (crawled 2026-12-02 17:54 UTC): "Customers with the API Security entitlement already have access to Schema Profiles through Schema Learning and Schema Validation. Cloudflare is opening a closed beta to invited Enterprise customers without the API Security entitlement. Interested customers can contact their account team to express interest. Closed beta access does not imply future plan availability or pricing." / "To subscribe to API Shield, upgrade to an Enterprise plan and contact your account team."
- **Schema Validation** — https://developers.cloudflare.com/api-shield/security/schema-validation/ (updated 2026-11-11): "Schema Validation compares incoming requests with an uploaded OpenAPI schema." Availability section repeats the entitlement / invited-Enterprise-beta wording. "Schema Validation 2.0 is the current version." Also: "Schema Validation 2.0 is a detection, not a control" (per the docs' own flow: upload → analyze `cf.schema_validation.uploaded.violated` in Profile Analysis → enforce with a WAF custom rule).

### 3.2 The limits table is caps, not availability

The Plans page's resource-limits table (zone-plan caps for *enabled uploaded schemas*):

| Plan type | Saved endpoints | Enabled uploaded schemas | Combined size of enabled schemas | Rule action |
|---|---|---|---|---|
| Free | 100 | 5 | 200 KiB | `Block` only |
| Pro | 250 | 5 | 500 KiB | `Block` only |
| Business | 500 | 10 | 2 MiB | `Block` only |
| Enterprise without API Shield | 3,000 | 10 | 5 MiB | `Log` or `Block` |
| Enterprise with API Shield | 10,000 | 10 | 10+ MiB | `Log` or `Block` |

The page states explicitly: "These limits do not determine availability for Application Profiles or other API Shield features." The Free row describes what the caps *would be* if the feature were enabled — not that it is enabled. The CBO doc's 2026-11-18 reading treated the table as availability; the current docs separate the two.

Related caps (Schema Validation page): body inspection — Free 1 KiB, Pro/Business 8 KiB, Enterprise 128 KiB. Bodies over the limit are not structurally inspected. (Our POST bodies routinely exceed 1 KiB — another reason Free validation would be near-useless even if available.) Operation cap: 10,000 total operations for enabled schemas (Enterprise with API Shield).

### 3.3 What IS free / list-priced (for the surrounding decision)

- **mTLS with a Cloudflare-managed CA:** every plan, including Free. (Bring-your-own CA is Enterprise-only.)
- **DDoS protection:** unmetered, every plan (inherited via the proxied custom domain; supralab §3.3.3 already counts it as used).
- **WAF:** Free = 5 custom rules + Free Managed Ruleset. Pro $20/mo billed annually ($25 monthly). Business $200/mo billed annually ($250 monthly).
- **Rate Limiting (product):** Free = 1 rule, IP-only counting, fixed 10-second period. Pro 2 rules, Business 5 rules. Advanced Rate Limiting (per-consumer, JSON-body/JWT-claim counting) is an Enterprise add-on.
- **Bot Management:** Bot Fight Mode on Free; Super Bot Fight Mode on Pro/Business; Bot Management with scores is Enterprise.
- **Cloudflare Access (Zero Trust):** Free $0 for up to 50 users (51st user blocked, not billed); Pay-as-you-go $7/user/month. (Third-party summaries of Cloudflare's plans pages, checked Oct–Nov 2026; confirm in the dashboard.)
- **Workers:** Free 100,000 requests/day; Workers Paid $5/mo (10M requests + 30M CPU-ms included, then $0.30/M requests). **Whether Workers Paid is attached to account `1e7e9bb45eca8d59ec86bbd6dac9b900` is still the open owner-side check** (the #6487 chain) — it gates `limits.cpu_ms` in wrangler.jsonc and DO/cron billing, but it does **not** gate API Shield availability. Do not conflate the two.

### 3.4 Correction to record

The CBO design doc cites a July 2026 Cloudflare blog line — "any Cloudflare customer can use Schema Validation" — as the basis for D7. The current docs (updated 2026-11-11) supersede that: Schema Validation is an entitlement/beta-gated Enterprise feature. **D7's free-tier premise should be treated as unproven until the dashboard check is recorded, and the dashboard is the authority** (per D7's own STOP rule). If the dashboard shows Schema Validation available on our zone, that fact — with a screenshot/quote — closes the question; if it shows Enterprise-only, D7 needs an owner re-decision (approve Enterprise/Business, or withdraw the adapter).

## 4. How is it configured in wrangler.jsonc?

**It is not. Nothing changes in `wrangler.jsonc`.**

There is no wrangler.jsonc/wrangler.toml key for API Shield, schema validation, endpoint management, or API Gateway. Verified 2026-12-02:

- Full read of `wrangler.jsonc` on main `54fe2f707`: no `api_shield`, `api_gateway`, `schema_validation`, or similar key. Its top-level keys are: `name`, `main`, `minify`, `compatibility_date`, `compatibility_flags`, `keep_vars`, `upload_source_maps`, `limits` (commented out — rejected on the Free plan, API error 100328, #6487), `workers_dev`, `routes`, `assets`, `workflows` (5 bindings), `r2_buckets`, `d1_databases`, `analytics_engine_datasets`, `ai`, `browser`, `send_email`, `queues` (producers + consumers + DLQs), `durable_objects` (13 bindings), `ai_search_namespaces`, `migrations`, `observability`, `triggers` (2 crons), `vectorize`, `flagship`, `vars` (one live var: `CF_DEPLOY_VERSION`).
- No `service_bindings` key exists (also verified by grep) — there are no Worker-to-Worker service bindings in the platform today.
- The official docs configure Schema Validation via **dashboard** (Web Assets > Schema validation > Add validation: upload an OpenAPI file, "Add schema and endpoints") or **Cloudflare API / Terraform**: `POST /zones/$ZONE_ID/schema_validation/schemas` (with `validation_enabled: false` first), then add schema operations as saved operations, then `PATCH` to activate, then analyze `cf.schema_validation.uploaded.violated` and enforce with a WAF custom rule. API token needs `Account API Gateway` or `Domain API Gateway` permission.
- One third-party blog (docnative.app, "Hono in Production") claims "Upload the schema via wrangler." That is wrong — no such wrangler feature exists. Do not follow it.

**What would be added instead (repo + CI, not wrangler):**

1. A CI post-build step that uploads the generated spec artifact via the Cloudflare API (or Terraform provider), versioned in the repo, applied post-build — exactly as D7 specified. The API token is an owner-side secret (CI `sync-secrets` pattern, never in `wrangler.jsonc`).
2. A staging validation step before enabling Block on any endpoint (Block-only on Free/Pro/Business means no log-first mode; on Enterprise, `Log` is available).
3. The spec artifact itself, generated in CI from `buildOpenApiSpec()` after #7059 (see §5).

No wrangler.jsonc key is invented, and no wrangler change is needed for any of this.

## 5. How do we make our API schemas available to it?

### 5.1 The spec source (today vs after #7059)

- **Today there are two spec generators** (the #7059 gap): chanfana's `huntOpenApiDocument()` (`src/api/huntHonoApp.ts:583`, from zod schemas in `src/api/opportunityHuntSchemas.ts`) and `buildOpenApiSpec()` (`src/security/openapiSpec.ts:987`, derived from `API_ENDPOINT_CATALOG` + `COMMERCIAL_ROUTES` + `PLATFORM_ROUTES`, plus the hunt set merged in). The one-spec work (#7059, sub-issue of #6439) is the precondition — uploading two divergent specs would validate against a contract that is not the one the server serves.
- **The spec is OpenAPI 3.0.3** (`openapiSpec.ts:1113`) — compatible. Cloudflare accepts OpenAPI v3.0; v3.1 uploads can succeed only with v3.0-compatible semantics. Unsupported in Schema Validation: all responses, external references, non-basic path templating, `uniqueItems`. Every parameter needs a `schema`; `servers` URLs must be absolute. Our spec's `servers[0].url` is `https://agent.openaimp.com` (pinned by `tests/openapi_spec.test.ts`).
- **Coverage caveat:** most catalogue paths currently carry an explicit "schema: not yet specified" marker (the spike pilot + stock sets have real schemas; the rest are markers, never invented schemas). Uploading the spec as-is would validate only the specified subset meaningfully. The #7059 + catalogue-completion work determines what the edge actually enforces.

### 5.2 Measured fit against the plan caps (2026-12-02, main `54fe2f707`)

Measured by bundling `buildOpenApiSpec()` with esbuild (chanfana stubbed — the 3 hunt paths fall back to catalogue stubs, so the true size is slightly larger):

| | Measured | Free cap | Pro cap | Business cap |
|---|---|---|---|---|
| Spec size (compact JSON) | **326,734 bytes (~319 KiB)** | 200 KiB — **over by ~60%** | 500 KiB — fits | 2 MiB — fits |
| Paths | 265 | — | — | — |
| Operations | **260** | 100 saved endpoints — **over by 160** | 250 — **over by 10** | 500 — fits |

Notes: Cloudflare calculates schema size *after processing an upload*, so the uploaded size may differ from the file size — but the margin makes the Free conclusion robust. The operation count is the binding constraint even on Pro (260 > 250). Re-measure exactly in CI/fresh install with the real chanfana (local node_modules is stale, chanfana missing — PR CI is the arbiter); the live `/openapi.json` requires an authenticated session (verified 401 unauthenticated, 2026-12-02), so the upload source is the CI-generated artifact, not a live fetch.

**Consequence:** on Free or Pro, the spec must be split (≤5 schemas on Free/Pro, ≤10 on Business) and the endpoint inventory prioritized (money paths + ledger + checkout + billing first, per the CBO design §7) — the rest sequenced or left to in-Worker validation only. Splitting is a SupraReg decision (which families form a schema), not a code accident.

### 5.3 Publication path (when the flip conditions are met)

1. **Generate** the one spec in CI from `buildOpenApiSpec()` after #7059 (JSON, OpenAPI 3.0.3). Validate it with Swagger Editor or equivalent before upload (Cloudflare's own guidance: generated schemas "may not be specific enough to import").
2. **Upload** with validation inactive: dashboard (Web Assets > Schema validation > Add validation) or API `POST /zones/$ZONE_ID/schema_validation/schemas` with `validation_enabled: false`.
3. **Add operations** as saved operations in the Web Assets inventory (dashboard adds them automatically on upload; via API they are added separately).
4. **Activate** (`PATCH validation_enabled: true`) — only after staging validation against representative traffic.
5. **Observe** `cf.schema_validation.uploaded.violated` in Profile Analysis. Schema Validation 2.0 is a *detection*: it does not mitigate by itself.
6. **Enforce** with a WAF custom rule on `cf.schema_validation.uploaded.violated` (start with Log on Enterprise; on Free/Pro/Business the action is Block-only, so the staging step in (4) is what protects legitimate traffic from a bad schema).
7. **Discovery alternative:** Schema Learning (learn the inventory from traffic) is the other Schema Profile source — Enterprise-only, not available to us. Do not plan around it.

### 5.4 What must be true of our spec first

- One generator (#7059) — no two specs.
- Fits the plan's caps, or is split into named family schemas (≤5 on Free/Pro) with the endpoint priority recorded.
- No external `$ref`s; all parameters carry schemas; bodies within the plan's inspection limit (Free 1 KiB — most of our POST bodies exceed this, so Free validation would skip body inspection for them).
- The spec stays generated from the catalogue, never hand-diverged (the coverage test in `tests/openapi_spec.test.ts` pins this).

## 6. Open items (owner / dashboard)

1. **Dashboard check (D7 §7.1, REQUIRED, UNPERFORMED):** confirm in the Cloudflare dashboard whether Schema Validation is enabled for our zone and on what plan. This single check settles §3. The design author had no dashboard access; it remains undone.
2. **Workers Paid on account `1e7e9bb45eca8d59ec86bbd6dac9b900`?** Still open (#6487 chain). Gates `limits.cpu_ms`, not API Shield.
3. **mTLS:** available on every plan with a Cloudflare-managed CA and unconfigured. If any client-cert requirement exists, that is a separate, cheap decision — it does not need API Shield.
4. **#7059 (one spec generator)** and **#7055 (one API catalogue)** are preconditions for any upload, independent of the plan question.
5. **Re-measure the spec** in CI/fresh install with real chanfana (local measurement used a stub; true size is slightly larger than 326,734 bytes).

## Sources

- Cloudflare API Shield plans — https://developers.cloudflare.com/api-shield/plans/ (crawled 2026-12-02 17:54 UTC)
- Cloudflare API Shield overview — https://developers.cloudflare.com/api-shield/ ("Enterprise-only paid add-on")
- Cloudflare Schema Validation — https://developers.cloudflare.com/api-shield/security/schema-validation/ (updated 2026-11-11)
- Cloudflare Schema Validation API — https://developers.cloudflare.com/api-shield/security/schema-validation/api/ (updated 2026-09-29)
- Repo: `docs/architecture/adr/application/0034-cbo-api-layer.md` D7/D11; `docs/architecture/domains/application/cbo-api-layer-design.md` §7; `docs/architecture/domains/business/payments-cbo.md:244`; `docs/supra/supralab.md` §3.3.3 (API Shield "not used"); `docs/supra/supravia.md`; `docs/supra/suprareg.md`; `src/security/openapiSpec.ts:987,1113`; `src/server/routes/core.ts:340-357`; `src/api/ingress.ts`; `wrangler.jsonc` (full read, main `54fe2f707`)
- Free-tier WAF/rate-limit/Access figures: third-party summaries of Cloudflare's plans pages, checked Oct–Nov 2026 (see §3.3) — confirm in the dashboard before budgeting.
