# SupraRes design

Capability: SupraRes (`docs/supra/suprares.md`). Ways: `docs/supra/supraways/suprares-supraway.md`.

## DO-exit D1 adapters (#7530)

Slice: the SupraRes share of the 23-adapter DO-exit build (#7530, census `docs/architecture/domains/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/suprares/adapters/d1ChallengerAdapter.ts`, `src/supra/suprares/adapters/d1GoalScenarioAdapter.ts`, `src/supra/suprares/adapters/d1ReselectionAdapter.ts`, `src/supra/suprares/adapters/d1ScreenerPresetAdapter.ts`, `src/supra/suprares/adapters/d1StrategyPolicyAdapter.ts`, `src/supra/suprares/adapters/d1StrategyReviewAdapter.ts`, `src/supra/suprares/adapters/d1StrategyWeightsAdapter.ts`, exported from `src/supra/suprares/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then #7531 deprecates/archives the DO adapters and #7533 pins zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

## Run-form contract (#8103)

The generated run form's picked properties, the page form data, and the wire payload are one field set derived from the operation schema: delivery selection (pushToSlack, generatePdf) is presented in the form, caller formData is projected to declared properties before RJSF/AJV validation, and buildStockScreenRunPayload builds both form data and POST body. The builder is hand-typed residue until the generated typed client (CLO #8005) replaces the seam; the #8103 pin fails in CI if a builder field is not declared in the strict door schema.

## Options Copilot doors home (#8127)

Design: deterministic copilot doors are capability code, not agent code. The two options doors moved verbatim from `src/agents/orchestrator/` to `src/supra/suprares/doors/`; only relative import depth changed. The shared door identity gate (`MeshDoorError`/`requireActingLogin`) resolves from the SupraVia core home (`src/supra/supravia/core/doorIdentity.ts`, #8283) — one implementation for every capability door. No new MCP tool, no command registry; existing tools unchanged.

Fix round (#8127): the two options command classes are retired; both tools register directly from `optionsCopilotMcpTools.ts` (one operations registry generating /mcp/v2 registration, catalogue definitions and dispatch), preserving mcp:write scope, identity gate, queued execution and audit. Declared Doors framework imported via `@supra/via/doors` (#8421).

## Stock Copilot door home (#8129, 6d-1)

Design: same copilot-door way as Options (#8127). The Stock door moved verbatim from `src/agents/orchestrator/meshStockCopilotDoor.ts` to `src/supra/suprares/doors/stockCopilotDoor.ts`; only relative import depth changed. Field-level zod schemas live in the capability core (`core/stockCopilotSchemas.ts`), extracted verbatim from the retired command classes — one schema generating the MCP surface now and the API surface in 6d-3 (the REST handler already validates its evaluate symbol through it). One operations registry (`doors/stockCopilotMcpTools.ts`) generates /mcp/v2 direct registration, openaimp catalogue definitions + dispatch, chat turn tools (`tool_openaimp_stock_copilot_*`, #3721 declaration/steering revived against platformTurnTools), and the SupraReg catalogue adapter. Scopes, identity gate, HITL proposal filing, synchronous execution (#3624, never queued) and audit payloads are unchanged; no live-order path is created. `stock_copilot_remediate_gaps` is excluded: platform remediation with fail-open identity and DO-sql, identify-and-filed as Qunsultant/cfagent#8300 under SupraVia #7677. Remaining: cycle core (6d-2, SupraTik coordination), turn binding + stage/job doors + API generation (6d-3).

## Options Copilot framework doors (#8167)

Design: the two options doors keep their handlers, schemas, and
mesh-door identity gate verbatim; declaration replaces the local
operations registry as the one definition. The SupraVia wrapper
owns gate/parse/span/audit/queue dispatch; this home injects the
SupraFlo queue port. The compatibility operations view derived
from the declarations keeps the SupraReg aggregator and
catalog/chat dispatch unchanged in this slice.

## One D1 preset ledger + default presets (#8015)

Design: preset CRUD, run-time resolution, and the default set share
one D1 ledger (`mas_screener_presets`). Defaults are declared once
in the SupraReg catalogue and seeded idempotently as
`scope='system'` rows on list; a customized default saves as a
`scope='user'` clone carrying `cloned_from`. System rows resolve
for every user (including scheduled runs) and are not user-deletable
(delete is scope='user' + owner-scoped). The in-memory preset
store/port is removed; the DO-SQLite adapter was already archived
(#7531). Schema: predeploy migration
`20261224230000_preset_scope_8015.sql` (`scope`, `cloned_from`,
scope index). Live proof owed while deploys are paused.

## Conformance completion (#8446) — import-path/consumption only, semantics unchanged.

## ResearchAgent DO exit (#8468)

Executor composition: `researchExecutorForLogin(env, login)` (null
without explicit identity) → D1 research ports (runs/settings/
evaluations/tasks), SupraSet config, R2 capture blob
(`createR2CaptureBlobStorage`, absent bucket = outcome-only as in
workflow residency), SupraDoc artifacts on R2. Analyze leg in
researchPublish calls `runResearch` directly (feed/enrich when the
engine supplied them); executionPath records `executor`. A2A
research is a workerHandler surface. Registry records ResearchAgent
retired with this successor; agent-as-a-tool door not-exposed.
Research task ledger (#7895): executor delegates task state to the D1 `research_tasks` ledger under SupraRec, fail-closed without D1; recovery is the periodic stale sweep.
Paid-screen submission resolves tenant from the stored commercial account (resolveTickTenant) for every caller; door projection preserves error-only refusal bodies instead of stripping to {}.

## Screener old-naming/door removal (#7949)

The one screener definition in SupraRes doors generates REST + 13 MCP tools + OpenAPI + SupraReg catalogue entries with persona/audience/scope PDP enforcement, direct service execution (no old dispatch hop, no DO in path), grammar census generated in CI, screener zero, no hand-maintained grandfather list (platform-wide remainder deferred on #7949). Old dispatch archived path-mirrored, zero callers.

## Screener one definition (#8578 slice 1, 2026-12-25)

The 13 screener operations are declared once via SupraVia
`defineDoor` (`SCREENER_DOOR_DEFINITIONS` in
`src/supra/suprares/doors/screenerRoutes.ts`): schema,
permission (scope/persona/audience), named
`screenerService.*` service entry, immutable
`api_screener_*` operationId. `SCREENER_OPERATIONS`, catalogue,
REST routes and MCP tools derive from the definitions; dispatch
executes `definition.service.execute`. Paths/names/scopes/
persona minimums unchanged (tasks stays tenant-minimum).

## Screener quota/start detail (#8711)

Paid-seam start failures are coded by cause in
`src/server/routes/handlers/paidStockScreenSeam.ts`: quota-counter
causes keep `FAILURE_SCREENER_QUOTA_UNAVAILABLE`; all other
`submitPaidScreen` start failures answer
`FAILURE_SCREENER_PAYMENT_WORKFLOW_UNAVAILABLE` (catalogued in
`src/outcomes/outcomeCatalog.json`) with the exact cause in
`detail`. Quota identity reconciliation lives in the one SupraSec
quota port, consumed by every screener charge caller.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 25 file(s) under `src/supra/suprares/`
(adapters/researchPublish.ts, assets/equity, core/researchA2aDispatch.ts, core/researchExecutor.ts, core/screenerNames.ts, core/screenerOperations.ts, core/screenerPersona.ts, core/screenerSchemas.ts). Seed definitions live in `src/supra/suprares/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Options + goal latest/history solution (#8033, 2026-12-25)

One collation mechanism serves every screen kind: the SupraRes
core collation is parameterized by run kind (stock / goal /
options) over the canonical ledger sources per kind, instead of
a per-screen read copy. Composition: canonical rows (parent
collation rows + standalone result rows) resolve through the
existing ledger adapter and blob-pointer resolution; child
opportunities merge into parents; referenced shards are
absorbed; legacy options storage rows are absorbed by timestamp
dedupe on the options latest read only. Artifact honesty is
consumed, not reimplemented: the SupraDoc status vocabulary
resolver decides generated/failed/missing/never-attempted/
skipped, with generated trusted only alongside a stored key and
a keyless recorded "generated" surfaced as the named
`ARTIFACT_KEY_MISSING` failure. Consumers outside the capability
delegate only (route handler, agent re-export); the service
exposes `goalHistory`/`optionsHistory` beside the stock
latest/history reads. No new route, door, schema, or durable
object is added; live proof is owed after merge/deploy.

Client boundary: pure SupraRes seed definitions are consumed through `@supra/res/client` only; the server barrel `@supra/res` must never enter the client graph (blank signed-in page, #8328 invariant).

Solution shape (#8823): screener API, MCP, OpenAPI, typed client, SupraReg seed rows, and contract cases all derive from the single screener definition through `scripts/generate/operations/generate-operations.mjs`; view operations keep route identity via the declared `?view=` query (`runs?view=latest` vs history), never path alone. No parallel generator or hand-maintained catalogue is introduced.
