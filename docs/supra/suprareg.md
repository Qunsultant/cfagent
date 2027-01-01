# SupraReg — the one-registry capability

Client boundary (#8912): pure seed definitions via narrow client entries only (`@supra/res/client`); server barrels never enter the client graph. Allow AND block lists are externalized config (`config/full-verification.json` `clientImports`, block wins, `@supra/*` default-deny); add/remove an entry there — no code change — enforced always by the required `client-graph` full-verification step.

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

## Capability definition (#8695)

SupraReg is the generated catalogue surface, not a hand-maintained
one. Capabilities author one definition in their home
(`docs/architecture/solution/suprahub-solution.md`);
the one CTO pipeline (#8116) generates the catalogue entry.
Policy Gate check (u) rejects new manual catalogue/registry/door
files outside generated/definition paths.

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraReg owns registry discipline: every platform-selectable thing has one
registered identity, one validating reader, and one resolution path. A job,
step, capability, vocabulary value, parameter source, or picker option must
not be listed twice in two homes that can drift. Registries may be typed by
domain; the capability rule is one registry per selectable domain, never a
second list beside it.

SupraReg does not execute registered work. It proves what exists, what it is
called, which version/identity a surface may select, and which unknown names
refuse by name.

## Ownership (owner decision 2026-12-22)

| Owns                                                         | Does not own                                 |
| ------------------------------------------------------------ | -------------------------------------------- |
| Catalogue definitions and provider/broker selection metadata | Adapters, data, execution of registered work |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 1. Registry contract

1. **One identity per selectable thing.** Ids are stable and unique inside
   their registry. Aliases resolve to the canonical id; an alias collision is
   a validation failure, not a runtime guess.
2. **One reader validates.** The registry reader validates on load/read and
   refuses unknown, duplicate, conflated, or unsupported entries by name.
   An invalid replacement registry is never installed over the previous one.
3. **Surfaces read through the registry.** UX pickers, API binders, schedulers,
   and engine dispatch resolve names through the registry reader. A surface
   must not carry its own copy of the list.
4. **Registration is not execution.** A registered job/step/capability still
   needs SupraFlo to run it, SupraTik to fire it, SupraSet to configure it,
   and SupraRec to record it.
5. **Honest status.** A registry entry marked shipped/available must name its
   verification. Contract-only or planned entries stay planned; an interface
   existing is not evidence that the capability ships.

## 2. Registries on main

### Job catalogue

`config/job-catalogue.json`, read by `src/supra/supraflo/core/jobCatalogue.ts`, is the one
externalized list of schedulable jobs for the surfaces it covers. Each job is
listed once with a stable unique id, kind, operation/callback address,
default cadence where applicable, and broker/mode/account requirements. The
reader validates uniqueness and address shape on every read; planner views,
create-form pickers, system-job maps, and schedule-kind classification read
through it.

#5880 remains open: the one externalized job catalogue is the tracked target,
and migration of every workflow job list onto it is not claimed complete by
this document.

### Job definition specs

`src/supra/supraflo/core/jobDefinitionCatalog.ts` carries versioned `JobDefinitionSpec`
records: stages, steps, parameters, execution mode, axes, and schedule
defaults as data. Specs are validated on load and addressable by id +
version. An unknown stage/step/mode or undeclared parameter refuses by name
before a run starts.

Catalogue-to-D1 seeding and UX stage editing are #6897 (open). Until that
lands, file catalogue specs and D1-stored definitions must not be described
as one already-seeded editing surface.

### Parameter registry

`src/supra/supraflo/core/jobDefinitionParamRegistry.ts` owns named enum sources and named
parameter derivations for job specs. A spec parameter that names an unknown
`enumSource` or `derivation` refuses at load/validation time. This keeps
family binders data-driven: the spec names the source/derivation, the
registry resolves it, and no family carries a private copy of the rule.

### Vocabulary and picker registry

The SupraReg catalogue (`src/supra/suprareg/catalogue/*`) is the one
definition per selectable axis: provider, dataset, universe, sector,
exchange, broker, asset, and mode, plus the typed capability vocabulary
(`catalogue/capabilities.ts`) and mode axes (`catalogue/modes.ts`). The
server vocabulary reader (`src/config/vocabulary.ts`) derives its axes,
conflations, and provider × dataset matrix from the catalogue
(`catalogue/vocabulary.ts`) and validates ids/aliases and defaults; a
value on the wrong axis refuses with a pointer to the axis it belongs
to. `config/vocabulary.json` keeps only the externalized defaults block
(operator configuration) — it defines no axis (#8016). Client pickers
read the same definition through the reader or `@supra/reg/client`;
the stock-screen provider list derives from the `stockScreen`
capability declaration, never a hand-narrowed copy. Enforcement:
`tests/vocabulary_singularity_8016.test.ts` pins zero duplicate
definitions in the former duplicate homes.

The standardized picker is a surface over this registry: a picker renders
registry values and returns canonical ids. It does not own a second option
list. Adoption is still open where surfaces have not converged: #6448 tracks
OODA universe/sector pickers using the platform-wide standard picker, and
#6683 tracks run-input surfaces using the standard vocabulary picker.

### Capability registry

`src/agentic/capabilityRegistry.ts` carries one typed `CapabilityEntry` per
agentic/pipeline capability: stable id, stage, capability statement, source,
inputs/outputs, provenance, owner, status, and verification test. Its honesty
rule is SupraReg's status rule in concrete form: `shipped` requires a passing
verification reference; contract-only entries remain planned.

This registry is the capability inventory for planner/validator/MCP-facing
reads. It does not compile goals, synthesize schedules, execute steps, or
replace the job catalogue.

### Step registry

`JobStepRegistry` (`src/services/jobPipelineSteps.ts`) is the engine's step
registry. `createPipelineStepRegistry`
(`src/supra/supraflo/adapters/enrichPipelineJobs.ts`) composes the full registry every
residency builds: generic feed/enrich/analyze/generate/store/deliver steps and
registered family steps. A spec names a step; the registry resolves it; an
unregistered step is a definition/registry failure, not a reason for a host to
invent a handler.

The bespoke screener step family still registers through this same registry.
Deleting that family in favour of generic steps/ports is #5828 (open), and J
registries for additional screen families are #3959 (open).

### Workflow catalogue

`src/workflows/workflowCatalog.ts` declares runnable workflow families and
their stages for control-plane/UI addressing. It is a declaration surface over
registered runtime facts, not a second engine: stage ids, retry buckets, and
checkpoint claims reuse the existing vocabularies and pins.

### API registry

`API_ENDPOINT_CATALOG` (`src/client/iaaaEndpointCatalog.ts:68`) is the one
API catalogue: 183 entries, each one route, identified by method+path, with
its handler, door, and owner. `buildOpenApiSpec()`
(`src/security/openapiSpec.ts:697`) derives the one OpenAPI spec from it
(plus `COMMERCIAL_ROUTES` and `PLATFORM_ROUTES`). A route is registered
when it appears in the catalogue and in the spec the generator derives
from it. The pilot + stock component schemas are generated from the single
zod registry (`src/api/routeSchemas.ts`, #7056 G2); the hunt's routes are
generated by chanfana from its zod schemas (`huntOpenApiDocument()`,
`src/api/huntHonoApp.ts:680`).

The explorer catalogue (`REST_APIS_CATALOG`,
`src/client/restEndpointsData.ts`) is a GENERATED view of the same spec
joined with a presentation overlay (`src/client/restEndpointOverlay.ts`),
written by `scripts/generate/generate-rest-catalog.mjs` (#7056 G2) — it is not a
second hand-maintained catalogue. The validating readers are the route
pins (`tests/route_schemas_7056.test.ts`,
`tests/rest_catalog_generated_7056.test.ts`): they prove the generated
components equal the frozen served shapes and the checked-in catalogue
equals the generator output.

The validating reader is the OpenAPI drift check (`src/api/openApiDrift.ts`)
over `API_INGRESS_ROUTES`: it proves the ingress surface matches the spec.
Its coverage today is 14 ingress routes only — the rest of the catalogue
(~100+ paths) is unchecked, so the drift check proves the ingress surface,
not the whole catalogue. A catalogue-completeness pin does not exist yet;
widening the drift check beyond the ingress routes is #6439 scope item 5.

Forbidden alternatives: a second hand-maintained catalogue (retired by
#7056 — `REST_APIS_CATALOG` is generated now, not hand-written); a route
defined outside the catalogue inventory (the hunt routes were defined
three times — chanfana app, catalogue entries, and `HUNT_SPEC_PATHS` —
unified by #7056: the gate is gone, the hunt is defined twice, chanfana
app + catalogue entries); a second spec generator.

### MCP registry

`buildMcpCatalog()` (`src/mcps/openaimp/catalog.ts:58`) is the one generated
MCP catalogue, derived from `McpToolFactory.getToolDefinitions()`
(`src/services/platformCommandRegistry.ts:53`; `McpToolFactory` is
`PlatformCommandRegistry`). Each tool is registered once in the factory; tool
identity is the tool name. The catalogue is served at `GET /api/mcp/catalog`
(`src/server/routes/platform.ts:350`) and the client reads it through
`src/client/mcpCatalog.ts`. Landed via #6438.

The validating reader is the completeness pin
(`tests/mcp_registry_completeness_5041.test.ts`): it proves the catalogue is
generated from the factory. Its own lists are not yet clean — the QUEUED list
holds 33 dead names and the sync set holds 10 unregistered names, both
rotting silently until #6439 scope item 4 fixes the pin — so the pin proves
the catalogue's derivation, not that the pin's lists are current.

Forbidden alternatives: a hand-written tool list beside the factory
(`src/client/mcpEndpointsData.deprecated.ts` is frozen; deletion only at zero
consumers plus an owner decision); a tool outside the factory. One limit on
what "registered" covers today: each tool's schema is hand-written twice —
a `jsonSchema` literal and a `zodSchema` in `IMcpToolCommand`
(`src/patterns/interfaces.ts:230-241`) — with no pin that they match; zod as
the single schema source is #6439 scope item 2.

### Operation catalogue (#7793)

`OPERATION_CATALOGUE` (`src/supra/suprareg/catalogue/operationCatalogue.ts`,
read via `@supra/reg/operations`) is the one registry of MCP/API
operations. Owner ruling: no commands/interaction layer; one platform
registry = SupraReg; new operations auto-appear. Each capability
declares its operations once in its own home (`*_DOOR_OPERATIONS` /
`*_OPERATIONS`); the aggregator holds one import + one family adapter
per capability (SupraTik, SupraPub, SupraSec, SupraRes screener,
SupraSet, SupraLin, SupraDoc today) and derives the catalogue — no
per-operation list edit anywhere. The declaration shape
(`catalogue/operations.ts`, pure and client-safe) carries slug,
operation, actual + canonical (`api_<slug>_<op>` / `mcp_<slug>_<op>`,
#7843) names, scope, method/path (supravia-SW-10), description, and
input/output Zod schema references. The aggregator is server-only
(it imports capability doors), so it rides the `@supra/reg/operations`
subpath, never the client catalogue barrel or the `@supra/reg`
seeding barrel; reads are `operationEntries(slug?)` /
`operationEntry(name)` in the `pickerEntries` style — a separate
typed accessor, not a `PickerKind`, because operations carry
schemas/method/path, not picker precedence. Enforcement:
`tests/suprareg_operation_catalogue_7793.test.ts` (derived census,
suprareg-SW-1). Forbidden alternative: a hand-listed operation/tool
metadata list beside a capability registry.

### Module bindings (decision 12)

Code never addresses a file by its path. Code addresses a stable
logical name, and this registry maps names to files — one barrel
per capability is the only importable entry, one alias map
(`tsconfig` paths) carries the names, and this section is the
binding list. A rename or reorganization changes exactly one
entry here (plus the alias map); zero consumer changes. The
design is
[`docs/architecture/solution/single-registry-module-resolution.md`](../architecture/solution/single-registry-module-resolution.md)
(decision 12, Proposed); the lint enforcement is #7188 and the
binding line itself is #7187, both filed and unbuilt — this
section is the first binding, landed by #7215, pinned by
`tests/supratik_barrel_7215.test.ts` (barrel + alias + this entry
must agree).

| Logical name | Barrel (only importable entry) | Capability            |
| ------------ | ------------------------------ | --------------------- |
| `@supra/tik` | `src/supra/supratik/index.ts`  | SupraTik (scheduling) |

## 3. Boundaries

- **SupraReg vs SupraSet:** SupraReg says what may be selected and what it is
  called. SupraSet resolves tunable values for the selected thing.
- **SupraReg vs SupraFlo:** SupraReg proves a definition/step exists and is
  addressable. SupraFlo executes it under lifecycle controls.
- **SupraReg vs SupraTik:** SupraTik fires schedules for registered jobs. A
  schedule must not invent a job identity outside the catalogue/definition
  registry.
- **SupraReg vs SupraExp:** SupraExp renders pickers and catalogue surfaces.
  The options come from SupraReg readers; the UX does not become the registry.
- **SupraReg vs SupraRec:** SupraRec stamps definition version and registered
  identities into run records so evidence names exactly what ran.

## 4. Landed vs open

**Landed on main:**

- Job catalogue reader and validation (#5880 machinery present; programme
  still open).
- Versioned job definition specs with load-time refusal by name.
- Parameter enum-source/derivation registry.
- Vocabulary registry with axis/conflation/provider-dataset validation.
- Capability registry with shipped-requires-verification honesty rule.
- One composed pipeline step registry used by workflow residency.
- Module binding for `@supra/tik` → `src/supra/supratik/index.ts` (#7215).

**Open:**

- #5880 — one externalized job catalogue as the single unique job list used
  by schedules, workflows, and queues.
- #6897 — catalogue → D1 seeding + UX stage editing for job definitions.
- #3959 — J registries for options, goal, strategy, and trading/saga/payment
  screens.
- #6448 / #6683 — standardized picker adoption on remaining surfaces.
- #5828 — bespoke screener step-family deletion; registry convergence is not
  complete while bespoke steps remain registered.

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

| Product                    | Complete features                                                                                                                                                                                                                                         | Evidence                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Job catalogue              | One externalized schedulable-job list; stable unique job id; kind; operation/callback address; default cadence where applicable; broker/mode/account requirements; uniqueness/address validation on read; planner/picker/system-job/schedule-kind readers | `config/job-catalogue.json`, `src/supra/supraflo/core/jobCatalogue.ts`, #5880 open |
| Job definition specs       | Versioned `JobDefinitionSpec`; stages; steps; parameters; execution mode; axes; schedule defaults; id+version addressing; load-time refusal for unknown stage/step/mode and undeclared parameter                                                          | `src/supra/supraflo/core/jobDefinitionCatalog.ts`                                  |
| Parameter registry         | Named enum sources; named derivations; unknown `enumSource`/`derivation` refusal at load/validation                                                                                                                                                       | `src/supra/supraflo/core/jobDefinitionParamRegistry.ts`                            |
| Vocabulary/picker registry | Axes `provider`, `dataset`, `universe`, `sector`, `exchange`, `broker`, `asset`, `mode`; ids/aliases; defaults; conflations; provider×dataset matrix; wrong-axis refusal; picker returns canonical ids                                                    | `config/vocabulary.json`, `src/config/vocabulary.ts`, #6448/#6683 open             |
| Capability registry        | `CapabilityEntry` id, stage, capability statement, source, inputs, outputs, provenance, owner, status, verification test; `shipped` requires passing verification; contract-only stays planned                                                            | `src/agentic/capabilityRegistry.ts`                                                |
| Step registry              | One composed `JobStepRegistry`; generic feed/enrich/analyze/generate/store/deliver steps; registered family steps; unregistered step refusal; bespoke screener family still registered until #5828                                                        | `src/services/jobPipelineSteps.ts`, `createPipelineStepRegistry`                   |
| Workflow catalogue         | Families `stock`, `options`, `trading`, `payment`, `saga`, `goal`, `strategy`; stage declarations with label, persists, publishes, consumesStageMessage, runtime ids, retry bucket, checkpoint claims; catalogue assertion                                | `src/workflows/workflowCatalog.ts`                                                 |
| Stage-family registry      | Families `stock`, `options`, `trading`, `payment`, `saga`, `strategy`, `goal`, `jobs`; stage ids validated against family runtime ids                                                                                                                     | `src/workflows/stageMessage.ts`                                                    |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## SupraPub one-job wiring (#7884)

Deliver-job channel vocabulary `DELIVER_CHANNEL_IDS` (slack/email/webhook/ux) is defined once in the catalogue (`catalogue/channels.ts`); SupraSet `pub.deliverJob.channels` and SupraPub deliverJobs consume it, no local copy (#7884).

## #8129 6d-1 Stock Copilot family move (2026-12-23)

`OPERATION_CATALOGUE` (`src/supra/suprareg/catalogue/operationCatalogue.ts`)
moves the five Stock Copilot operations (`stock_copilot_status`,
`stock_copilot_control`, `stock_copilot_learnings`,
`stock_copilot_evaluate`, `stock_copilot_introspect`) from the mesh-door
family to the `suprares-stock-copilot-doors` family, derived from the
SupraRes operations registry
(`src/supra/suprares/doors/stockCopilotMcpTools.ts`). Catalogue
discovery only: tool names, scopes and synchronous execution are
unchanged; the generated-catalogue direction (#8168) is unaffected.

SupraFlo slice 8 (#7948): catalogue/seed-row imports of jobPipelineSteps/engine now resolve under `src/supra/supraflo/core/` (capability home; formerly `src/services/`). Import path only — SupraReg semantics unchanged.

## #8340 Trading family catalogue entries (2026-12-23)

`OPERATION_CATALOGUE` gains the eight SupraExe trading operations
(`propose_stock_trade`, `propose_options_trade`, `start_trade_approval`,
`decide_trade_approval`, `get_trading_accounts`, `get_trading_positions`,
`get_trading_quote`, `get_trade_approval_status`), derived from
`TRADING_OPERATIONS`
(`src/supra/supraexe/doors/tradingMcpTools.ts:TRADING_OPERATIONS`) through
one family adapter — no per-operation list edit. Catalogue scope maps the
declared gate scope (`mcp:trade` → `write`/`post`, `mcp:read` →
`read`/`get`); the gate itself enforces the exact declared scope, and door
metadata carries the catalogue `write`/`read` axis. Declared method/path
(`/api/v2/exe/trading/<operation>`) is catalogue identity following the
Options precedent; no REST route is mounted by this slice. Execution
parity is sync for propose/start/decide and queued (`supraflo`) for the
four reads/status. Discovery only: names, scopes, HITL on start/decide,
and execution modes are unchanged.

**Screener legacy exit (#7949):** The operation catalogue derives the 13 screener entries through `OPERATION_CATALOGUE` / `operationEntries()` (#7949 legacy exit); screener door names are never hand-carried in the catalogue.

## Default screener presets (#8015)

The default preset set is declared once in the catalogue
(`src/supra/suprareg/catalogue/screenerPresets.ts`, 3 stock + 3
options, stable `system:<slug>` ids) and seeded into the one D1
preset ledger as `scope='system'` rows. The catalogue is the
definition home; SupraRes owns seeding, clone/customize, and
resolution (`docs/supra/suprares.md`). Editing a definition here
updates the system row in place on reseed and never touches user
clones.
Snap doors (#8388): Browser tools aggregate from
SUPRARSI_BROWSER_OPERATIONS, dispatch through the SupraPub registry
operation pub_slack_transaction_snap, approval ticket through
TRADING_OPERATIONS. No per-operation catalogue list edit.

## SupraPub uniform fields (#8446)

SupraPub declares uniform fields in-place on its 13 door operations (snap replaced the pre-trade approval operation, #8486); the catalogue aggregator consumes op capability/slug/operation/apiName/mcpName/source directly, trade scope maps to write. No second declaration.

## #8436 Clean+reseed chain job (2026-12-24)

`suprareg-clean-reseed` is the one full clean+reseed job on
SupraFlo (R2): `clean.run -> seed.run -> verify.run`, schedule disabled — manual Run Now only, never
SupraTik-scheduled, never startup-triggered, health/readiness
never triggers it. The run door gates it platform-admin only
plus explicit `confirmation="CLEAN_AND_RESEED"`, refused by
name (`CLEAN_RESEED_PLATFORM_ADMIN_ONLY` /
`CLEAN_RESEED_CONFIRMATION_REQUIRED`) before dispatch; the
clean step re-evaluates the guard from the run's real trigger
and door-stamped params (`CLEAN_RESEED_MANUAL_ONLY` for any
non-manual trigger) before any table drops — zero tables
dropped on refusal.

Clean semantics are CDO-owned (confirmed 2026-12-24 via
CDO-mha7) behind the named `CleanReseedCleanPort` in
`src/supra/suprareg/core/cleanReseed.ts`, so CDO can replace
or claim the implementation without touching the wiring:
drop all application tables including `__drizzle_migrations`,
no row carried over, recreate schema via CDO `cleanDatabase`
(#8489, Drizzle Kit migration SQL in journal order, FK check
zero) — consumed by the clean port, no parallel drop code;
seeding is the existing `seed.run` mechanism unchanged. Verify compares
expected-vs-actual: tables (pre-clean census),
`__drizzle_migrations` vs journal, providers 5, routes 5,
definitions as generated (53), foreign_key_check 0; mismatch
fails `CLEAN_RESEED_VERIFY_COUNT_MISMATCH` naming each field.
Definitions seed area is 53 (51 catalogue + seeding +
clean-reseed; migration job removed #8439). `postdeploy-seed.mjs` stays until
smart-seeding equivalence (#7827). Merged is not delivered:
owner Docker delete-and-rerun proof is owed after merge.

Generated operations manifest: regenerated by `npm run gen:all`, drift-checked by `gen:check` in required CI (#8645).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 37 file(s) under `src/supra/suprareg/`
(catalogue/accountTypes.ts, catalogue/assetTypes.ts, catalogue/brokers.ts, catalogue/channels.ts, catalogue/horizons.ts, catalogue/indexes.ts, catalogue/jobs.ts, catalogue/modes.ts). Seed definitions live in `src/supra/suprareg/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Seeding-conformance absorption (#7827, #8070)

The superseded #8070 delta not absorbed by merged #8763 (231 paths:
src 129, tests 79, archive 20, config 1, eslint 1, scripts 1) is
preserved path-mirrored under `archive/` (zero-live) with superseded-by
markers naming the live successor on main. The 20 already-archived
paths are preserved once at their single-archive homes; the
`archive/archive/**` double-archive copies are removed (20 files,
7,789 lines) and superseded-by markers restored on the 39
single-archive paths that had them stripped (census baseline
regenerated exact, successorLess 575 to 519, unmarked 560 to 504).
Joint successors #8763, #8913 and this absorption close #8070 on
mechanical successor proof; no live
surface, door, NLQ, manual catalogue, or manual pin is added. Merged is
not delivered: owner Docker proof for #7827 remains owed.

## Operation-generation absorption (#7793)

The superseded operation-generation branches (#8072, #8005) are absorbed
by preservation, not by landing their door-era surface: every functional
file not already absorbed on main is preserved path-mirrored under
`archive/` (zero-live) with a superseded-by marker naming the one
generator (`scripts/generate/operations/generate-operations.mjs`), the generated
mirrored parity suite, or the live successor file. The survivor remains
one definition + one Zod schema generating API/MCP/OpenAPI/client/
SupraReg seed through the one generator, with the legacy remainder
shrink-only in the generated census. No hand-built doors, NLQ, manual
catalogue, or manual pins are added by the absorption.

Generated unique URLs platform-wide; nav/action catalogs regenerated, duplicateCanonical=0 (#8823).
The operation catalogue derives the five SupraSoc biz operations from `SUPRASOC_DOOR_OPERATIONS` uniform fields (#7793); it never restates their names, scopes, or paths.

Knowledge-corpus seed manifest (#8550): runtime seed data resident in `src/supra/suprakno/seeds/knowledge-corpus-seed-manifest.json`, exported via `@supra/kno`; code imports from `docs/` are rejected by Policy Gate (y).

## Review-owner registry (#9007)

SupraReg owns the one review-owner definition,
`src/supra/supraops/generation/reviewOwners.ts`: each executive
domain with its lane, its registered GitHub account (or `null`
while unregistered), whether that account is shared between
lanes, its capability list, and any extra owned paths outside
capability homes. Capability paths are generated from the list
(`src/supra/<capability>/**` plus `docs/supra/<capability>.md`),
never hand-duplicated. The definition is data only; SupraOps
generation derives `.github/CODEOWNERS` and
`config/ci/owner-reviews.json` from it, and Policy Gate check
(ab) enforces approval from every touched domain. Registering
a lane is a one-line change here plus regeneration — until
then its domains fail closed, by design.

## No data migration (#9035)

Owner ruling 2026-12-28: legacy tables and legacy transforms are
deleted, never carried forward. Seeding is canonical seed only
(18 seed sets), history restarts, and Policy Gate check (ab)
rejects reintroduction and requires an owner-consultation
reference on capability-touching diffs.

SupraTap slice A (#7665) removes cadence from feed seed
definitions (freshness budget only; SupraTik owns schedule) and
keeps provider identity in the SupraReg catalogue: the moved
provider contract derives ids, kinds, and capabilities from
catalogue data, with no private registry beside SupraReg.
