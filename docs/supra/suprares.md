# SupraRes — the screening and research capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraRes owns screening and research: every screen that selects symbols from a
universe, every hypothesis and research artifact, and every discovery run that
turns data into a candidate. Screens, goals, OODA, hunts, discovery, options
scans, and stock scans are SupraRes work. **SupraRes is not SupraRec:**
SupraRes discovers and selects; SupraRec is the ledger that records what ran
and what it found. The names differ by one letter and the jobs differ
completely — a screen result recorded in SupraRec is evidence, not the screen
itself.

SupraRes does not execute jobs. It defines what a screen looks for, which
universe it scans, and what a research artifact claims. SupraFlo executes the
screen run; SupraTik decides when it fires; SupraSim evaluates strategies
before capital is risked; SupraAud judges live performance.

## Ownership (owner decision 2026-12-22)

| Owns                                                          | Does not own                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------- |
| Screens, strategies, opportunities, collation, latest/history | Provider/broker adapters (consumes SupraTap), order placement |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. Screening contract

1. **One screen, one definition.** A screen names its universe, its filters,
   and its output shape as data. The same screen definition runs on every
   residency; a surface must not carry a private copy of the screen.
2. **Data resolves through SupraTap.** Index lists, universes, and market
   data come through SupraTap's one door — batch by default, micro-batch or
   real-time when the screen asks — never from a source fetch inside a
   screen. SupraRes carries no provider/broker adapters.
3. **Selection is SupraReg's.** Screen/universe identities are registered
   identities; an unknown universe or screen name refuses by name.
4. **Research artifacts are hypotheses with evidence.** A research artifact
   states its hypothesis, its inputs, and its result. An artifact without
   inputs is not evidence.
5. **Honest status.** A screen marked live must name its verification. A
   screen that exists as a door only, or as a job with no surface, stays
   door-only or job-only; an interface existing is not evidence that the
   screen ships.

## 2. Screens and research on main

### Stock screens

Stock screens run through the engine (`src/workflows/runStockScreenViaEngine.ts`,
`src/services/goalDrivenScreen.ts`) on R2 workflow residency (A3, #6798):
the Stock Hub, the screeners tab, and the goal-screen tab render them. The
goal screen is job `goalScreen` with quota/plan/ledger legs (PRD-GOALSCR,
live).

### Options screens

Options screens run through `optionsPipelineJobs` (PRD-OPTSCR, live) and the
options-screener tab; options chains pull per broker through SupraTap's
broker adapters via `optionsChainPipelineJobs` (PRD-OPTCHN, live). Strategy discovery is
`discoveryService` (PRD-DISC, live).

### OODA and opportunity hunt

OODA research is job `research`/`oodares` with the `analyze.ooda` + evaluate
stage and the ooda view (PRD-OODA, live, A3 J1). Opportunity hunt is job
`opportunity-hunt`/`opphunt` (PRD-OPPHUNT, live, A3 J5), executed by
`executeOpportunityHunt` (`src/services/opportunityHunt.ts`).

### Index lists and universes

Index lists are one artifact per (index, snapshotDate) in `mas_index_lists`,
refreshed through the feed job's universe-hydration step
(`executeIndexListRefreshJob`). Wikipedia lists hydrate today; Russell
(holdings) lists hydrate through the iShares holdings adapter in
SupraTap (`src/supra/supratap/adapters/providers/ishares/`, #8032),
bound in both live feed paths, floors respected, failures named.

### Multi-asset screening

Assets Hub is the multi-asset screening surface (forex, futures, commodities,
bonds). It renders as a screeners-hub view inside TradeHub
(`renderScreenersHub`, `effectiveSubTab === "assets-hub"`), feature-flagged
as `screener`.

## 3. Boundaries

- **SupraRes vs SupraRec:** SupraRes discovers and selects. SupraRec records
  what ran, what it found, and the evidence trail. A screen result in the
  ledger is SupraRec's record of SupraRes's work, not the screen.
- **SupraRes vs SupraBox:** SupraRes owns research questions, hypotheses, and
  screen definitions. SupraBox owns isolated sandbox compute. Research that
  needs isolation runs inside SupraBox; SupraBox does not ask research
  questions.
- **SupraRes vs SupraSim:** SupraRes finds candidates and states hypotheses.
  SupraSim evaluates strategies before capital is risked. A screen is not an
  evaluation and an evaluation is not a screen.
- **SupraRes vs SupraFlo:** SupraRes defines the screen. SupraFlo executes
  the run under lifecycle controls and writes the records under SupraRec's
  contract.
- **SupraRes vs SupraAud:** SupraAud judges live vs simulated performance and
  alpha decay. SupraRes does not judge its own screens.
- **SupraRes vs SupraReg:** SupraReg registers screen/universe identities.
  SupraRes defines what the registered screen looks for.

## 4. Landed vs open

**Landed on main:**

- Stock/options screens, goal screen, OODA, opportunity hunt, and discovery
  run on R2 (A3, #6798 merged and live).
- Index-list hydration for Wikipedia lists through the feed job.
- Assets Hub screeners-hub view inside TradeHub.
- Stock-screener operations defined once in `src/supra/suprares/doors/`
  (`screenerRoutes.ts` + `screenerSchemas.ts`, #7835), the SupraVia
  reference implementation (supravia-SW-3): route, MCP tool schema,
  OpenAPI and catalogue generated from that one definition.
- Screener A2A dispatch lives only in `src/supra/suprares/doors/screenerA2aDoors.ts`;
  the `src/agents/screenerA2aDispatch.ts` re-export shell was retired and
  archived path-mirrored in #8721 (first slice; dispatch files 22 -> 21).
- Options-screener operations defined once in
  `src/supra/suprares/doors/` (`optionsNames.ts` +
  `optionsSchemas.ts` + `optionsRoutes.ts`, #8031):
  `api_options_screen_run`/`mcp_options_screen_run` and
  `api_options_screen_read`/`mcp_options_screen_read` generate
  route, MCP tool, OpenAPI and catalogue; execution delegates to
  the existing options engine handler. Legacy
  `/trading/options/screen` keeps serving existing consumers
  until cutover (archive only with zero-caller proof).
  Standard layout complete: core/ ports/ adapters/ doors/
  seeds/ index.ts.

**Open:**

- #3959 — J registries for options, goal, strategy, and trading/saga/payment
  screens.
- #5828 — bespoke screener step-family deletion; blocked on #4437 generic
  redefinition.
- #6448 — OODA universe/sector pickers use the platform-wide standard picker.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product               | Complete features                                                                                      | Evidence                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Stock screens         | Engine screen runs; Stock Hub, screeners tab; goal-screen tab with quota/plan/ledger legs              | `src/workflows/runStockScreenViaEngine.ts`, `src/services/goalDrivenScreen.ts`, PRD-STKSCR/PRD-GOALSCR live |
| Options screens       | Strategy screens; options reports; premium path; per-broker chain pulls through SupraTap               | `optionsPipelineJobs`, `optionsChainPipelineJobs`, PRD-OPTSCR/PRD-OPTCHN live                               |
| OODA research         | `analyze.ooda` + evaluate stage; ooda view                                                             | Job `research`/`oodares`, PRD-OODA live                                                                     |
| Opportunity hunt      | Feed → evaluate → generate → deliver                                                                   | `src/services/opportunityHunt.ts`, PRD-OPPHUNT live                                                         |
| Discovery             | Setup/strategy discovery runs                                                                          | `discoveryService`, PRD-DISC live                                                                           |
| Index lists           | One artifact per (index, snapshotDate); feed-job hydration; Wikipedia + iShares holdings bound (#8032) | `mas_index_lists`, `executeIndexListRefreshJob`                                                             |
| Multi-asset screening | Screeners-hub view (forex, futures, commodities, bonds)                                                | TradeHub `renderScreenersHub`, feature flag `screener`                                                      |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## Direct generated doors (#7838, 2026-12-17)

Caller -> generated door -> service, per suprahub-SW-22; complete
composition design in
[`../architecture/solution/suprahub-solution.md`](../architecture/solution/suprahub-solution.md).
The screener
registry (`src/supra/suprares/doors/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF core with native Fluent v9 widgets/templates in the
seam (#7960): no `@rjsf/fluentui-rc` theme, no migration/northstar peer
chain, no `.npmrc` legacy-peer-deps exception — clean `npm ci` and
Docker `npm ci --omit=dev` resolve on React 19 with explicit deps.

## Screener service completion (#7838, 2026-12-17)

The 12 screener operations execute through the SupraRes service
(`src/supra/suprares/core/screenerService.ts`): typed methods
`(input, userLogin)`, no Request/path/header in the core. Generated
API doors and MCP tools call the service directly (SERVICE_PATH
deleted); legacy paths are retired with no alias (#7949) — the
generated doors at `/api/v2/screener/*` (plural `reports.*`,
`reports:regenerate`, `runs?view=latest`) are the only surface,
with persona/audience/scope declared once in the definition and
enforced by the PDP at both doors. Presets are D1-only (unbound DB is a named 503,
`SCREENER_PRESETS_DB_NOT_CONFIGURED`); regenerate is wired to
`regenerateLatestReport` (never 501); latest/history/tasks return
one envelope `{ok:true,result}` over the #7146 parent/child
collation read. Persona classification reuses the nav machinery;
audience minimum is enforced in `executeScreenerInput` with a named
403 (`SCREENER_AUDIENCE_FORBIDDEN`); service-token callers classify
as tenant. The retired presets handler is archived at
`archive/src/server/routes/handlers/screenerPresets.deprecated.ts`.

## Stock Screener v2 E2E run leg (#8018, 2026-12-20)

The v2 page run failed before any screen started: the body carries
the `dataMode` envelope claim (declared on the door schema), but the
one strict request parser (`parseStockScreenRequest`) did not declare
it, so every run refused 400 unknown-field — hidden behind a generic
Failed banner because most run-path codes were absent from the outcome
catalog. The parser now declares/splits `dataMode` like
`providerId`/`brokerId`; every run-path failure (audience, ledger,
provider, quota, already-running, paid seam, broker listings/support)
carries a catalogued code the page surfaces by name. Delivery is no
longer hardcoded off: defaults live in
`config/stock-screener-delivery.json` (leaf
`src/config/stockScreenerDelivery.ts`), the form carries the UX
selection, and the server resolves envelope > settings > env > policy
default (#6761) on both the v2 door and the broker screen route. The
page calls through one client seam
(`stockScreenerV2Client.ts`) until the generated typed client (CLO
#8005) replaces it. Proof: `tests/stock_screener_v2_e2e_8018.test.ts`
(authenticated dispatch, recorded history, report download, delivery
spec, coded legs). Live localhost proof owed (deploys paused);
paid-mode UX on the v2 page remains the commercial boundary — with
monetization on, a sync run refuses coded 402 by name.
**DO-exit D1 adapters (#7530):** `src/supra/suprares/adapters/d1ChallengerAdapter.ts`, `src/supra/suprares/adapters/d1GoalScenarioAdapter.ts`, `src/supra/suprares/adapters/d1ReselectionAdapter.ts`, `src/supra/suprares/adapters/d1ScreenerPresetAdapter.ts`, `src/supra/suprares/adapters/d1StrategyPolicyAdapter.ts`, `src/supra/suprares/adapters/d1StrategyReviewAdapter.ts`, `src/supra/suprares/adapters/d1StrategyWeightsAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/domains/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.

**Run-form delivery fields (#8103):** the Stock Screener v2 generated run form presents the delivery selection (pushToSlack, generatePdf) picked from the operation schema alongside universe/providerId/dataMode; generated section views project caller formData to the form schema's declared properties, so an undeclared key can never block submit as an additional property. Page form data and wire body come from the one typed builder (buildStockScreenRunPayload), pinned against the strict door schema, parser, AJV form validation, and dispatch-recorded run in tests/stock_screener_v2_run_form_8103.test.ts. Live page proof owed (deploys paused).

**Options Copilot doors home (#8127, 6b of #7466):** the options strategy screen door and options stage-control door live in `src/supra/suprares/doors/optionsStrategyDoor.ts` and `src/supra/suprares/doors/optionsStageControlDoor.ts` — moved verbatim out of the Orchestrator folder (thin-wrapper rule: the agent owns no copilot doors). The existing MCP tools (`run_options_strategy_screen`, `options_copilot_stage_control`) consume them unchanged: same names, schemas, acting-identity gate, HITL and audit. Server-only doors, direct import (screenerDoors precedent), not barrel-exported. Originals archived path-mirrored under `archive/src/agents/orchestrator/*.deprecated.ts`; zero old-path consumers pinned by `tests/options_doors_home_8127.test.ts`.

Both tools are direct MCP doors (`optionsCopilotMcpTools.ts`, server.registerTool on the one MCP server, catalogue derived from the SupraRes operations registry) — no platform command, no registry besides SupraReg (#8127 fix round, Mars 2026-12-21). Queued execution submits through the SupraFlo submit door in its capability home (`src/supra/supraflo/doors/supraFloJobs.ts`, #7948 slice 6); SupraRes owns the tools, SupraFlo owns execution.
**Stock Copilot door home (#8129, 6d-1 of #7466):** the Stock Copilot door lives in `src/supra/suprares/doors/stockCopilotDoor.ts` — moved verbatim out of the Orchestrator folder (thin-wrapper rule: the agent owns no copilot doors), field-level zod schemas in `src/supra/suprares/core/stockCopilotSchemas.ts` (one schema generating MCP now, API next slice). The five MCP tools (`stock_copilot_status`, `stock_copilot_control`, `stock_copilot_learnings`, `stock_copilot_evaluate`, `stock_copilot_introspect`) are direct MCP doors (`stockCopilotMcpTools.ts`, server.registerTool on the one MCP server, catalogue + chat turn tools derived from the SupraRes operations registry) — no platform command, no registry besides SupraReg. Same names, schemas, scopes (mcp:read status/introspect/learnings/evaluate; mcp:write control), acting-identity gate (`@supra/via/door-identity`), HITL proposal-filing gate, synchronous execution and audit; the door places no orders (execution stays behind the SupraExe boundary). Server-only doors, direct import, not barrel-exported. Original archived path-mirrored under `archive/src/agents/orchestrator/meshStockCopilotDoor.deprecated.ts` (identical apart from header); zero old-path consumers pinned by `tests/stock_copilot_doors_home_8129.test.ts`. `stock_copilot_remediate_gaps` is platform remediation, not Stock — filed as Qunsultant/cfagent#8300 under SupraVia, not moved here. Remaining Stock legs: cycle core (6d-2), turn binding/stage-job doors/API generation (6d-3).

## Providers vs brokers (owner decision 2026-12-22, supersedes #8055)

SupraRes carries neither folder. Providers live only in
`supratap/adapters/providers/` and brokers only in
`supratap/adapters/brokers/`; research consumes both through SupraTap in
batch, micro-batch, and real-time modes, mostly batch. The
`adapters/providers/` and `adapters/brokers/` folders created under
SupraRes by #8191 predate this correction; removing them is code work
outside the document change that recorded the decision.

Preset singularity completed (#8015 PR 2): run-time preset
resolution reads the same D1 ledger CRUD writes
(`resolvePresetFilter`, D1-only since #7893); the DO-SQLite and in-memory preset
adapters are retired (DO adapter archived path-mirrored, zero
callers both ways). An unbound AGENT_DB fails a preset-carrying
scheduled run loudly, never unfiltered.

### Default presets (#8015)

The default preset set is declared once in the SupraReg catalogue
(`src/supra/suprareg/catalogue/screenerPresets.ts`, 3 stock + 3
options) and seeded into the one D1 ledger `mas_screener_presets`
as `scope='system'` rows (idempotent upsert by stable
`system:<slug>` id on list). Users run defaults as-is, or customize
and save their own version: a `scope='user'` row with
`cloned_from` naming the source preset. System rows are visible to
every user, resolvable for scheduled runs, and not deletable by
users. Criteria use the same filter definition (strict parsers) as
user presets. Presets carry criteria only — no broker, provider
credential, or execution fields (broker selection/execution is
SupraExe; providers are read-only data via SupraTap).

## Filter/preset parity (#8015, 2026-12-20)

One filter definition, generated form: the server vocabulary
(`stockScreenerFilterFields` / `optionScreenerFilterFields`, 29 + 29
fields) is mirrored client-side by the one generated-form schema in
`src/supra/suprares/components/screenerFilterFields.ts` — one
descriptor per field (label, hint, control kind, enum options,
neutral value, display-unit scale). The stock and options criteria
panels are generated from it by the one `ScreenerCriteriaPanel`
component; no hand-defined rows, no invisible carry, no dropped
preset keys. Parity is pin-enforced
(`tests/screener_filter_parity_8015.test.ts`: descriptor keys ==
server zod field keys, count and names, both asset classes; full
29-field preset round-trip). Vocabulary lists (sectors, universes,
providers) stay SupraReg-owned (#7954) and are validated server-side,
never redefined in the form schema. Preset criteria are the same
filter definition, validated by the run path's strict parsers.

## OODA + Opportunity Hunt on one PlatformContext (#7743, 2026-12-20)

OODA (`oodares`) and Opportunity Hunt (`opphunt`) consume the one
shared SupraSet resolver and SupraReg catalogue through
`src/supra/suprares/doors/researchPlatformContext.ts` (barrel
`@supra/res/doors`), after feed + screener. Universe/sector
selections are catalogue pickers (#6448); unknown
universe/sector/provider refuses named
(`FAILURE_OODA_PROVIDER_MISMATCH` /
`FAILURE_OPPHUNT_PROVIDER_MISMATCH`), never substituted. Routes
and job executors delegate only; deterministic code lives in
the SupraRes home, nothing built for agents or Durable Objects.
Standard structure complete for SupraRes/SupraSet/SupraReg
(`{core,ports,adapters,doors,seeds,index.ts}`, pinned by
`tests/suprares_structure_7743.test.ts`); non-standard folders
dispositioned there, remainder move-in filed under #7743.
Census: context types 96 → 95 (`HuntAppContext` retired).

## #8128 6c-1 identity gate home (2026-12-23)

Options strategy/stage-control doors import the mesh door identity
gate (`requireActingLogin`/`MeshDoorError`) from its SupraVia core
home (`@supra/via/door-identity`) instead of the Orchestrator folder.
Import repoint only: no tool, schema, auth, or behaviour change.

SupraFlo slice 5 (#7948): screener port imports of the pipeline modules now resolve under `src/supra/supraflo/{core,doors}/` (capability home; formerly `src/agents/`). Import path only — SupraRes semantics unchanged.

## Options Copilot doors on the framework wrapper (#8167, 2026-12-23)

`run_options_strategy_screen` and `options_copilot_stage_control`
are declared once with `defineDoor` in
`src/supra/suprares/doors/optionsCopilotMcpTools.ts` and register
through the SupraVia framework wrapper (`registerDoors`,
imported via `@supra/via/doors`, #8421): same
tool names, mcp:write gate, HITL none, queued SupraFlo execution,
identity, mesh trace hop, and audit payloads as before — only the
hand-rolled registration wrapper is deleted. Metadata and the
catalogue/chat compatibility view derive from the declarations.
No HTTP route is mounted by this slice; the recorded catalogue
path is grandfathered as-is.

SupraFlo slice 8 (#7948): screener port imports of the engine/steps modules now resolve under `src/supra/supraflo/core/` (capability home; formerly `src/services/`). Import path only — SupraRes semantics unchanged.

## Conformance completion (#8446) — import-path/consumption only, semantics unchanged.

## ResearchAgent DO exit (#8468)

Research execution is the SupraRes Worker executor
(`src/supra/suprares/core/researchExecutor.ts`) over D1 research
ports + R2 capture/artifacts. RESEARCH_AGENT binding and the
ResearchAgent DO class are retired (wrangler v23 deleted_classes);
no Think turn, no runAgentTool, no DO storage, no data migration
(old DO rows abandoned). Publish/routes/A2A (workerHandler) compose
the executor in-process for an explicit login, fail-closed without
one. Interrupted-task recovery is the periodic stale sweep, never
agent startup. Deploy held: merged is not live.
Research task ledger (#7895): executor delegates task state to the D1 `research_tasks` ledger under SupraRec, fail-closed without D1; no DO task store in the live path.
Paid-screen tenant is account-derived for manual and scheduled callers alike (#3179 mechanism): stored account tenant wins, env default only with audited fallback when no account row exists. A fixed env tenant mismatches login-derived personal tenants and refuses pristine users 403; refusals always carry error+code through door projection.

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

**Screener quota/start detail (#8711):** a quota charge for a
first-run `login:<login>` account reconciles identity in the one
SupraSec quota port instead of refusing quota-unavailable. The paid
seam reserves `FAILURE_SCREENER_QUOTA_UNAVAILABLE` for quota-counter
causes; any other payment-workflow start failure answers
`FAILURE_SCREENER_PAYMENT_WORKFLOW_UNAVAILABLE` with the exact cause
in `detail`, never a masked quota label.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 25 file(s) under `src/supra/suprares/`
(adapters/researchPublish.ts, assets/equity, core/researchA2aDispatch.ts, core/researchExecutor.ts, core/screenerNames.ts, core/screenerOperations.ts, core/screenerPersona.ts, core/screenerSchemas.ts). Seed definitions live in `src/supra/suprares/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Options + goal latest/history (#8033, 2026-12-25)

The one parent/child collation (`core/screenerCollation.ts`) is
generalized by run kind — stock (`screener`), goal (`goal_screen`),
options (`options_scanner` + `options_strategy`) — through
`collateRunHistory` / `latestRunHistoryFromD1`
(`collateScreenerRuns` / `latestScreenerRunsFromD1` remain the
stock wrappers, behavior unchanged). Parent runs surface with
child opportunities merged, referenced shards are absorbed,
standalone canonical rows are runs (goal `body.result` hits;
options scanner opportunities / strategy ranked), and unreadable
rows are skipped, never fabricated. Artifact status is generated
only with a stored key for every kind and format, resolved
through the one SupraDoc status vocabulary
(`resolveStockReportFormatStatus`, consumed via
`@supra/doc/client` — SupraDoc owns the vocabulary; no SupraRes
copy exists). A recorded "generated" without a key is the named
failure `ARTIFACT_KEY_MISSING`. Options latest delegates to
`latestOptionsRunHistory` (canonical collated runs plus absorbed
legacy storage rows, deduped by timestamp); goal/options history
are SupraRes service reads (`goalHistory`/`optionsHistory`).
Deterministic options-run history code moved whole-file into
`core/optionsRunHistory.ts`; `src/agents/optionsRuns.ts` is a
delegate re-export only, archived after importers move to the
barrel (named follow-on). Retiring the legacy `options:last_runs`
writer cache is likewise a named follow-on, not claimed here.

Client boundary: pure SupraRes seed definitions are consumed through `@supra/res/client` only; the server barrel `@supra/res` must never enter the client graph (blank signed-in page, #8328 invariant).

EquityHub generation (#8823): `scripts/generate/operations/generate-operations.mjs` registration names the one `SCREENER_DOOR_DEFINITIONS` export in `src/supra/suprares/core/screenerOperations.ts` directly — `scripts/generate/operations/generate-operations.mjs` discovers it mechanically and `scripts/generate/generate-operation-contract-tests.mjs` imports the same export for contract cases. No projection registry, per-capability generator, or hand-kept catalogue entry exists. Thirteen screener operations migrate (37 total); legacy census shrinks to 512 api + 298 mcp.

## Data residency (#7665 slice 3)

SupraRes screening, strategy, options-discovery, screen-run-lock and related data ports/adapters formerly in `src/data/` are resident under `src/supra/suprares/{ports,adapters}/` (20 files). Consumers use cycle-safe per-file `@supra/res/data/...` surfaces where aggregate-barrel loading would change module-initialisation order; originals are archived path-mirrored `.deprecated.ts` with `superseded-by:` markers. Ambiguous/heuristic census rows and remaining research data files are named residue in the slice PR, not claimed resident here.
