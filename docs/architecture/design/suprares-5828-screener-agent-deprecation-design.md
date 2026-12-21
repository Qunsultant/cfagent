# SupraRes — ScreenerAgent complete deprecation design (#5828)

**Status:** design record, owner-directed 2026-12-12. Issue:
Qunsultant/cfagent#5828. **Owning capability: SupraRes** — research and
screening owns the screener; every other capability named here receives
its own piece into its own home, under its own lane's program. This
document is the coordination record every lane builds from: what moves
where, who provides it, who consumes it, and the proof that nothing
remains. Ways: [`../../supra/supraways/suprares-supraway.md`](../../supra/supraways/suprares-supraway.md)
(suprares-SW-22) and the matching way in each receiving capability's
file. Catalogue: [`../../supra/suprahub.md`](../../supra/suprahub.md);
base: [`../../supra/suprapod.md`](../../supra/suprapod.md).

## 1. Owner rulings this design implements

- ScreenerAgent is deprecated completely, in **one PR, no slices**, with
  **no dependency remaining** when it lands. The earlier live-proof gate
  on starting is overridden; live proof still gates closing #5828.
- **No code lives where it lives today.** Everything in and around the
  agent moves into its capability home. The Durable Object dependency is
  removed completely: logic, schema, configuration, and usage.
- **Coordination, never duplication.** Every lane's program is consumed
  through its ports — CTO, CDO, CFO (SupraTech), CIO (SupraRes), CEO
  (SupraDoc), CLO (SupraPub), CISO, and every other collaborator on the
  platform. CEO-aimp builds only what no lane owns: the deprecation
  itself, binding removal, and DO deletion.
- Reports work from SupraFlo/R2 with no broken links left behind;
  latest/history read D1 run records. No data migration: DO tables are
  deleted, history in them is frozen and unread.
- PayPerUse is deterministic (D1) and has nothing to do with A2A
  (agentic). The catalogue listing check that reads the A2A card is the
  defect and is decoupled.

## 2. Ground truth on main (verified 2026-12-12, main `467c77719`)

- `src/agents/screener-agent.ts` — 4,471 lines. Public surface includes
  the seven stage methods (`screenFeedStage`, `screenGatherStage`,
  `screenAnalysisStage`, `screenGoalStage`, `screenStoreStage`,
  `screenServeStage`, `screenDeliverStage`), `runScreen`,
  `runGoalScreen` and its legs, task lifecycle
  (`createScreenerTask` … `pruneExpiredScreenerTasks`), quota
  (`chargeScreenQuota`, `getUserRequestQuotaUsage`, overrides),
  `claimScheduledExecution`, `isScreenRunning`, `handleA2A`,
  `getLatest`/`getHistory`, the artifact getters
  (`getLatestPdf`, `getPdfByKey`, xlsx/csv/options/discovery variants),
  `generateAndStore*`, `consumeQueuedAnalysisDone`,
  `recordQueuedStageBoundary`, and `regenerateLatestReport`.
- Binding: `SCREENER_AGENT` in `wrangler.jsonc` (class `ScreenerAgent`,
  migration tag `v4` `new_sqlite_classes`); latest migration tag on main
  is `v16`, so deletion lands as the next tag with
  `deleted_classes: ["ScreenerAgent"]`. Env type:
  `src/types.ts` `SCREENER_AGENT: DurableObjectNamespace`.
- Blast radius: 289 files under `src/` + `tests/` mention
  `screener-agent`, `SCREENER_AGENT`, or `ScreenerAgent`; 46 under
  `src/` alone. Every one is inventoried (§4) before anything moves.
- Already migrated, consumed as-is, never rebuilt: pipeline stage logic
  (`createScreenerStageServices`, bound in the workflow path), scheduled
  screens through the engine, D1/R2 replacements for artifacts, ledger,
  quota, and slot claims, Worker-side queue consumption.
- Existing capability homes on main: `src/supra/suprares/` (ports,
  adapters, doors — strategy profiles), `src/supra/supradoc/` (report
  engine, renderers, writer, fetch, serve), `src/supra/suprapub/`
  (delivery adapters), `src/supra/supraflo/`, `src/supra/supratik/`
  (core, ports, doors, adapters), `src/supra/supravia/` (door
  catalogue, route dispatch), `src/supra/supraexp/` (nav config),
  `src/supra/supratap/feed/`, `src/supra/supraque/`.

## 3. Owning capability and capability map

**SupraRes owns the screener.** SupraRes is an **InvHub (Investment
Hub)** capability — suprahub.md §1 groups SupraCap, SupraRes, SupraSim,
and SupraBox under InvHub, CIO lane, research product — and a
**SupraPod base member** by owner ruling 2026-12-11 (the base-17
expansion: SupraRes, SupraTap, SupraSub, SupraExp, SupraDoc added to
the base; the membership edit rides the next code PR, and this design
is written to that ruling). Capability record:
[`../../supra/suprares.md`](../../supra/suprares.md). Screen
definitions, stage logic, and research semantics are SupraRes; the
agent was a host, never the owner.
Each piece of the agent moves to the capability that owns that concern:

| Piece today in/around ScreenerAgent | Owning capability | Home |
|---|---|---|
| Screen logic, stage services, definitions, goal legs | SupraRes | `src/supra/suprares/` |
| Execution: pipeline jobs, sharding, run dispatch, queue consumption | SupraFlo | `src/supra/supraflo/` |
| Scheduled triggers, slot claims (`claimScheduledExecution`) | SupraTik | `src/supra/supratik/` |
| Report generation, artifacts, regenerate | SupraDoc | `src/supra/supradoc/` |
| Delivery: Slack/email/webhook sends | SupraPub | `src/supra/suprapub/` |
| Run ledger, latest, history, task records | SupraRec | D1 run records |
| Report record and memory | SupraKno | report record home |
| PayPerUse gate and quota charging | SupraPay | deterministic D1 |
| Catalogue listing, registry tombstone | SupraReg | registry |
| V2 API, MCP, A2A doors | SupraVia | `src/supra/supravia/` + v2 routes |
| Panels, report views, chat surfaces | SupraExp | `src/supra/supraexp/` |
| Identity, policy at every door | SupraSec | door enforcement |
| Execution context on every run | SupraWho | validated context |
| Configuration values | SupraSet | `src/config/environment.config.json` |
| Queues and stage events | SupraQue | `src/supra/supraque/` |
| Data providers and feeds | SupraTap | `src/supra/supratap/` |

Nothing is left unmapped: a piece with no row in this table does not
exist in the end state, and a piece that fits no capability is marked
dead with evidence in the inventory (§4), never carried along.

## 4. Inventory method — first step, gate for everything after

Before any code moves, the inventory is produced and recorded on #5828.
One row per item, no item skipped:

1. **Methods** — every public and private method of `ScreenerAgent`,
   plus every exported type and helper in `src/agents/screener-agent.ts`.
2. **Tables and storage** — every DO SQLite table, KV key, and storage
   read/write the agent performs.
3. **Configuration** — every env var, config key, binding, and flag the
   agent reads, including `SCREENER_AGENT` itself and mode constants
   such as `SCREENER_ND_AGENT_CLASS`.
4. **Usage** — every caller: the 46 `src/` files and the test files
   that mention the agent, including casts to the full `ScreenerAgent`
   type, direct DO accessors, route-handler dispatch, the A2A surface,
   the catalogue listing check, and registry entries.

Each row carries exactly one disposition:

- **Live home** — owning capability, owning lane program, and the port
  or door that already serves it, with file evidence; or the new home
  this PR creates inside that capability.
- **Dead** — no caller, no live path, evidence named (grep result,
  retired route, superseding mechanism). Dead pieces are removed with
  the agent, not moved.
- **Missing** — needed, no home exists yet; the row names the
  capability and lane that builds it inside this same PR's coordination
  (§5). A missing row blocks the deletion step until its home lands.

The inventory is complete when the compiler agrees: removing the
`SCREENER_AGENT` Env binding and the class export produces zero
unresolved references outside the deprecated file itself (§9).

## 5. Coordination protocol — every lane, no duplication

For each receiving capability, the owning lane's program provides the
piece; CEO-aimp consumes it through the capability's ports and builds
none of it again. Before building, the landed and in-flight work of
that lane is checked and the check is recorded on #5828; coordination
is posted in #agentic-org naming #5828.

| Lane / program | Provides | CEO-aimp consumes via | CEO-aimp builds |
|---|---|---|---|
| CIO — SupraRes | screen logic, stage services, definitions | SupraRes ports/doors | binding re-point only |
| CEO — SupraDoc | report engine, artifacts, regenerate | SupraDoc engine/serve seam | artifact surface re-point |
| CLO — SupraPub | one delivery path, channel adapters | SupraPub delivery port | send-site removal |
| CFO — SupraTech | scheduling/dispatch program pieces | SupraTik/SupraFlo ports | claim re-point |
| CTO — platform/doors | V2 API/MCP door pattern (supravia-SW-2) | v2 route registration | A2A door as Worker dispatch |
| CDO — data layer | Drizzle schema, generated migrations | data layer (§8) | table definitions for claims/ledger |
| CISO — SupraSec | identity/policy enforcement at doors | SupraSec/SupraWho context | door wiring only |
| Every other lane | its capability's piece per §3 | that capability's ports | nothing in their home |

Rules that bind every row:

- A piece that exists or is in flight in a lane's program is consumed,
  never copied, never reimplemented in CEO-aimp code.
- A second implementation of any capability concern is drift; the
  inventory row names the one implementation.
- Where a lane's piece is missing, that lane builds it in its own home
  as part of this coordination; CEO-aimp does not fill another lane's
  home.
- CEO-aimp's own build list is exactly: the inventory, binding
  re-points, shared-type extraction, the rename to
  `screener-agent.deprecated.ts` with header and deprecation-ledger
  entry, `deleted_classes`, and the verification proof (§9).

## 6. Flex folder and naming structure

Every receiving capability uses the one Flex shape, so reorganizing or
renaming later is a folder move behind the barrel, never a rewrite:

```
src/supra/<capability>/
  index.ts        barrel — the one import surface
  ports/          contracts other capabilities consume
  adapters/       implementations (D1, R2, channel, provider)
  doors/          API/MCP/chat entry, thin consumers of the service
  config/         capability configuration, externalized
```

- Consumers import the barrel or a port, never a deep internal path.
- Files are named for the capability concern they implement
  (`screenStageServices.ts`, `reportArtifacts.ts`), never for the host
  they came from; no file keeps an agent name after the move.
- Shared types the agent exported move to the owning capability's
  `ports/`; nothing imports from a `*.deprecated.*` file (gitops §22).
- The deprecated file is frozen: header naming what superseded it, one
  entry in `docs/architecture/transition/deprecations.md`, zero
  consumers, no new features.
- **Both CEO-defined layout ways apply to every file this deprecation
  touches, not only `screener-agent.ts`:**
  - **Split-on-touch (suprahub-SW-7):** a slice touching an oversized
    file extracts the responsibility it touches into
    `src/supra/<capability>/` in the same slice; one responsibility
    per class and per file; no new or grown file exceeds the line
    budget; extraction is behavior-preserving, imports updated through
    the capability barrel.
  - **Move-on-touch (suprahub-SW-8):** a file whose responsibility
    belongs to a capability moves into its capability home in the same
    slice — rename, imports updated through barrel and alias map, and
    the SupraReg registry entry names the one home. Genuinely
    platform-shared files stay in their shared home, named as such.
  Every caller file, route handler, service, and test helper the
  inventory (§4) touches is judged by both ways in the same PR.

## 7. V2 API and MCP contract

Doors follow supravia-SW-2 exactly; no parallel mechanism:

- One strict per-field Zod schema per operation, written once. The REST
  route, the MCP tool `inputSchema`, and the OpenAPI document are all
  generated from that schema — never hand-written, never duplicated.
- Where an operation reads or writes a table, its schema is generated
  from the Drizzle schema with drizzle-zod (§8), then narrowed per
  field; the generated schema is the single source for validation,
  API, and MCP.
- Routes register the v2 way (`createRoute` + `register*Routes` under
  `src/api/v2/routes/`), with OpenAPI regeneration and its check in the
  same PR.
- The A2A screener surface is preserved as Worker service dispatch over
  the same doors; latest/history/tasks read D1 filtered by service
  login. The product catalogue listing no longer reads the A2A card —
  listing is SupraReg/SupraSku data, decoupled from the agentic
  surface.
- Capability doors stay thin: a door validates, resolves identity and
  context (SupraSec/SupraWho), and calls the one service. No logic in
  the door, no second door catalogue.

## 8. Data layer — Drizzle only, everything generated

- The Drizzle schema (`src/data/drizzleSchema.ts`) is the single source
  of truth for every table this deprecation touches: scheduled-slot
  claims, run/task records, artifact records, quota records.
- Migrations are generated by drizzle-kit from the schema
  (`drizzle.config.ts`: dialect sqlite, out `src/data/migrations/`).
  **No manual migration SQL, ever.** A schema change without its
  generated migration does not land; a hand-edited migration does not
  land.
- drizzle-zod generates insert/select/update schemas from the tables
  (`src/data/drizzleSchemas.ts` pattern); doors and services consume
  the generated schemas (§7). No hand-written row schema duplicates a
  table.
- All reads and writes go through the data layer with the Drizzle D1
  driver; no direct D1 use, no DDL in code (suprarec-SW-3).
- Bulk inserts respect the D1 bound-parameter cap through the one
  chunked mechanism; no statement binds more variables than D1 accepts.
- DO storage ends completely: no data migration, no backfill, DO tables
  deleted with the class. D1 starts from the records the migrated
  paths already write; latest/history read those records.
- Artifact bodies live in R2 through the shared SupraDoc writer/fetch/
  serve seam; generation fails closed by name when the bucket binding
  is absent — never a silent skip, never a DO fallback.

## 9. Verification gates — deletion is last, proof is first

The PR lands only when every gate passes, in this order:

1. **Inventory complete** (§4): every method, table, config item, and
   usage row carries a disposition with evidence; zero missing rows.
2. **Compiler proof**: `SCREENER_AGENT` removed from `wrangler.jsonc`
   bindings and from the Env type, class export removed — typecheck
   green proves no caller remains. Casts to the full agent type
   (including the scheduled-tasks service) are gone, not narrowed.
3. **Behavior proof**: scheduled screens fire through SupraTik into
   SupraFlo with the D1 slot claim (userLogin + slot key) and no
   `isScreenRunning` DO probe; manual and goal screens run through the
   engine; reports generate, store, serve, and regenerate from
   SupraDoc/R2; latest/history answer from D1; A2A answers through
   Worker dispatch; catalogue listing answers without the A2A card;
   PayPerUse charges through the deterministic D1 gate.
4. **Blast radius**: every test file importing a changed module runs
   green, not only the Tier 1 affected set. Tier 1
   (`scripts/verify-tier1.sh`) green on the final head; Policy Gate
   diff checks green; neutrality census green.
5. **Deletion last**: only after gates 1–4, the rename to
   `screener-agent.deprecated.ts`, the deprecation-ledger entry, and
   the next wrangler migration tag carrying
   `deleted_classes: ["ScreenerAgent"]`, after confirming no external
   binding references the class.
6. **Live proof** after merge and deploy: a scheduled screen, a manual
   screen, a goal screen, report download, and latest/history in the
   signed-in product. #5828 closes only on that proof plus the owner's
   close decision, with the §15 completion report posted.

## 10. Sequencing inside the one PR

One PR carries the whole deprecation; the order inside it is fixed:

1. Inventory recorded on #5828; coordination posted to #agentic-org;
   each lane confirms its piece or its build inside its own home.
2. Missing homes built by their owning lanes; CEO-aimp builds only its
   §5 list.
3. Bindings re-pointed capability by capability (§3 order: SupraRes,
   SupraFlo, SupraTik, SupraDoc, SupraPub, SupraRec, SupraKno,
   SupraPay, SupraReg, SupraVia, SupraExp, substrate).
4. Shared types extracted to ports; doors registered the v2 way;
   schemas generated; migrations generated.
5. Compiler proof, behavior proof, blast radius, Tier 1 (§9).
6. Rename, ledger entry, `deleted_classes` — last.
7. Publish on current main, re-checked immediately before push;
   MERGE WINDOW posted at enrollment, CLEAR after merge; queue behind
   any open window. §15 and live proof follow merge (§9 gate 6).

## 11. Build — how the capability is built

SupraRes after the deprecation is built the one way every capability
is built:

- **Flex structure** (§6): `src/supra/suprares/{ports,adapters,doors,
  config,index.ts}`. Ports state the contracts (stage services, screen
  definitions, strategy profiles); adapters implement them over D1/R2
  and provider seams; doors are thin consumers; the barrel is the one
  import surface.
- **One class, one capability (SRP).** Larger files are removed or
  refactored as they are touched: the 4,471-line agent class does not
  move as a class — each responsibility lands as its own small module
  in its owning capability (suprahub-SW-1 singular responsibility and
  implementation; suprahub-SW-7 split-on-touch). No file in the end
  state carries two capabilities' logic, and no class carries two
  responsibilities.
- **Data layer** (§8): Drizzle schema single source of truth,
  drizzle-kit generated migrations only, drizzle-zod schemas.
- **Doors generated** (§7): one Zod schema per operation generates the
  V2 API route, the MCP tool, and the OpenAPI document.
- **Deterministic core, agentic edge.** Screen legs, quota, claims,
  and charging are deterministic services; interpretation and copilot
  surfaces are the agentic edge over the same ports. Agentic never
  overrides deterministic authority, arithmetic, or authorization.

## 12. Consume — how the capability is consumed

- **Through ports and doors only.** Other hubs and capabilities
  consume SupraRes through its registered ports (HTTP API, MCP,
  events — portable contracts resolved through SupraReg) and its V2
  doors. No consumer imports SupraRes internals; no consumer reaches
  a host object.
- **Registered once.** Screen definitions, job definitions, and door
  operations register in SupraReg with one identity and one validating
  reader; discovery is by registration. The catalogue listing reads
  registry data, never an agent card.
- **Identity and context on every call.** SupraSec enforces who may
  run and see a screen at the door; SupraWho carries the validated
  execution context into every run record; SupraSet supplies
  configuration. A consumer supplies intent and parameters — never
  credentials, never a private copy of a screen definition.
- **Consumers:** SupraExp surfaces (panels, chat), SupraTik scheduled
  firings, SupraCap allocation reading research conclusions, SupraSim
  evaluation, SupraAud verdicts over run evidence, and external
  consumers of the SupraPod base through the same doors. Each stands
  on the base contract: registration, identity, configuration,
  records, execution, delivery.

## 13. Optimize — how the capability improves

- **Measures first.** Every run records its evidence in SupraRec:
  universe size, scanned count, stage outcomes, artifact keys,
  delivery record, quota charge. A screen that scans zero is a named
  failure with a recorded cause, never a silent empty result.
- **SupraAud verdict.** Performance and alpha-decay audit reads the
  ledger evidence and judges research quality; the verdict, not the
  screen's own claim, states whether research is working.
- **RSI loop, governed.** Improvement candidates (definition tuning,
  stage changes, new screens) are put forward against recorded evidence,
  evaluated independently (SupraSim/SupraBox), and promoted only on
  verified net benefit — never judged by criteria the candidate
  itself changed. RSI is the last phase, after governed research,
  evaluation, simulation, and paper/shadow operation.
- **Ways carry the improvement.** Each optimization lands as a change
  to the owning capability's way with pattern and enforcement, so the
  next lane inherits the improvement by following the way — the
  capability-maintenance way (suprahub-SW-9) applied to SupraRes and
  every receiving capability.

## 14. Drizzle consumption — preferred way and variations retired

The preferred way, as posted in
[`suprapub-design.md`](suprapub-design.md) and
[`supratik-design.md`](supratik-design.md) and stated as
suprarec-SW-3 (the data-layer way): **Drizzle schema is the single
source of truth; drizzle-kit generates every migration, never
hand-written; drizzle-zod generates door schemas from the tables; one
schema generates the V2 API and the MCP tool.** Every piece moved in
this deprecation lands on the preferred way only.

Variations existing in code today, and their disposition here:

| Variation | Where it exists | Disposition in #5828 |
|---|---|---|
| Raw D1 `.prepare(` | 10 files under `src/` (data adapters, migration runner, aspects) | Converted where a moved piece touches it; no moved piece lands on raw prepare |
| schemaComponent DML entries | `src/data/schemaComponent/` (dmlEntries, doDmlEntries, executors) | Screener entries re-expressed as Drizzle schema + generated migration; DO DML entries for the agent deleted with the class |
| DO SQLite storage | ScreenerAgent tables and KV | Deleted with the class; no migration, no backfill |
| Hand-written migration SQL | Any migration not generated by drizzle-kit | Forbidden for every table this PR touches; schema change and its generated migration land together |
| Hand-written row/door schemas | Schemas duplicating a table shape | Replaced by drizzle-zod generated schemas (§7) |

A variation encountered while moving a piece is converted in the same
PR, never carried into the capability home. The inventory (§4) names
the variation on every row it touches, so conversion is proven row by
row, not asserted.

## 15. What this design settles

- The screener's proper home is **SupraRes**; ScreenerAgent was a host
  whose every concern belongs to a named capability (§3).
- Every lane knows its piece, its port, and what it must not rebuild
  (§5), and the matching SupraWay in each capability file states the
  same obligation where that lane works.
- The end state has no DO in the screener path — logic, schema,
  configuration, and usage all live in capabilities, on Workers, D1,
  and R2, behind generated V2 API/MCP doors.

## Options + goal collation generalization (#8033, 2026-12-20)

`collateRunHistory(kind, …)` in `src/supra/suprares/core/screenerCollation.ts`
generalizes the stock parent/child collation to goal (`goal_screen`
parents + `body.result` standalone rows) and options
(`options_scanner`/`options_strategy` standalone + parent rows).
`latestOptionsRunHistory` absorbs legacy DO-storage rows by
timestamp dedupe. Move-in: `src/agents/optionsRuns.ts` →
`core/optionsRunHistory.ts`, `src/services/stockReportFormatStatus.ts`
→ `core/reportFormatStatus.ts`, delegate re-exports remain until
importers move to the barrel (named follow-on, archive then).
