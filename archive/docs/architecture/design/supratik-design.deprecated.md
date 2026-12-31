# Deprecated — supratik-design.md (taxonomy migration)

> **Deprecated 2026-12-23 (architecture taxonomy migration, #8051).**
> Consolidated verbatim into SupraTik solution.
> Successor: `docs/architecture/solution/supratik-solution.md`.
> Archived path-mirrored; original preserved verbatim below.
> superseded-by: docs/architecture/solution/supratik-solution.md

---

# SupraTik scheduling design

Program: #7407 (SupraTik delivery programme; epic #6861). Capability:
SupraTik (TekHub-owned, `docs/supra/suprahub.md`). Capability document:
`docs/supra/supratik.md`. Ways: `docs/supra/supraways/supratik-supraway.md`.
This document is the living design record for the scheduling consolidation.
Every slice PR updates the status table below in the same PR that moves code;
a slice that changes the design updates this document first, in that PR.

## Problem

Scheduling lived inside agents. The tick, the callbacks, goal firing,
schedule CRUD, and the schedule stores sat in the OrchestratorAgent and then
the ScheduledAgent Durable Object, with state in DO storage. Schedules could
be created through several paths with unsourced ids, consumers could arm
their own timers, and the Worker schedules handler cannot reach DO storage —
Trigger Now, resume, and fire fail there today (#7594). One capability, a
scattered implementation, and a DO dependency under deterministic work.

## Design principles

1. One of everything: one scheduler, one schedule-creation path, one store,
   one tick engine, one barrel (`@supra/tik` + pin test).
2. A service, never an agent/DO: SupraTik owns when work starts and nothing
   else. Execution, journal, and run records are SupraFlo's; no deterministic
   scheduling code lives in an agent or a Durable Object.
3. D1 only, fail closed: schedule state lives in D1 behind the ScheduleStore
   port; no DO fallback, no KV fallback. A store move creates the D1 tables
   empty — existing rows are not copied.
4. Portable engine, thin host: the tick engine runs behind tick, schedule
   store, run ledger, and budget ports and never calls a DO, reads
   `ctx.storage`, touches an `*_AGENT` binding, or arms an alarm. The host is
   a replaceable adapter; Worker Cron, a Queues consumer, or croner can host
   the same engine with zero engine changes.
5. Move, never copy; deprecate in place, never delete: superseded scheduling
   code stays as `.deprecated.ts` / `@deprecated` pointing at its successor,
   with zero implementation left behind.
6. No behaviour change in move slices: same firings, same records, same
   provenance. Restructuring only; existing tests move with the code.
7. Externalized config: system schedule definitions and loop-settings
   defaults live in config files; chat/UX overrides are stored in D1. No
   hardcoded cadences or defaults in code.
8. Broker/provider neutral: the tenant's broker and data-provider selections
   are recorded on the schedule and used at firing. No broker or provider is
   assumed; there is no silent fallback.
9. Basic guidelines (owner, 2026-12-11): conformance, compliance, alignment;
   SupraHub homes with barrel/alias/registry, ports-only, structure flexible
   for renaming/reorg, all SupraHub folders created/used; libraries and
   frameworks over custom code; V2 API/MCP/services with field-level Zod, one
   schema → API + MCP; Drizzle schema the single source of truth,
   drizzle-kit generate only, never hand-written migrations, no row copies;
   no DO dependence, no deterministic code in agents or DOs; full-stack,
   platform-wide, permanent; deprecation in place (`.deprecated.ts`, zero
   implementation left behind); ADD.md compliance (AOP, OTEL); no hardcoded
   values — externalized/configurable + UX-managed; SupraTik is the only
   scheduling capability and it is a service — never SupraFlo, never an
   agent/DO; capabilities learned from `docs/supra/` and optimized as
   touched. Fleet first. Regression first.

## Structure

Built on main today (`src/supra/supratik/`, landed via #7572 and the
#7606 one-PR thin-agent extraction):

```
src/supra/supratik/
  index.ts                  barrel — only import surface (@supra/tik)
  config/                   host config, audit actor, loop types
  core/                     tick, callbacks, jobs, goals, retention,
                            research, copilot, autopilot, audit,
                            callback execution, goal execution,
                            synthesized, approvals, agentic loop,
                            async-jobs host context, settings,
                            stores, watchdog, onStart, contexts
  ports/                    tick, scheduleStore, runLedger, budget,
                            host (the ScheduledAgent host port)
  adapters/                 d1 (production), do (deprecated, the drain),
                            doHost (thin-agent delegate installer),
                            budget wiring,
                            orchestratorDelegation.deprecated
  gateway/                    schedules routes, jobs dispatch, MCP,
                            pipeline, request, research, a2a, nlq,
                            screener
```

The agent file (`src/agents/scheduled-agent.ts`) is a thin Think
wrapper — a few dozen lines delegating every deterministic surface
to this tree through the host port (#7606); it owns no data, logic,
config, or gateway. Synthesized records are D1-authoritative (#7617).
Alarm/RPC-invoked service code still executes in the DO isolate
until the firer cutover (#7604), the alarm plane (#7605), and host
retirement (#7607), which remain owner-gated; the dispatcher move
is filed as #7602 and its tick-engine slice merged (#7603).
The filed final state remains #7406: `config/` split by concern and
`core/` split by subdomain; the #7260 import migration is still
ahead. Wiring
outside the tree: the `@supra/tik` alias (tsconfig + vite), the SupraReg
module-binding entry, D1 tables in `src/data/drizzleSchema.ts`, externalized
config (`src/supra/supratik/config/system-schedules.json`), and the Schedules panels.

## SupraWays (consumption contract)

Numbering is capability-scoped (`supratik-SW-<n>`, owner ruling 2026-12-11).
Full definitions: `docs/supra/supraways/supratik-supraway.md`.

### The one-scheduler way (supratik-SW-1)

SupraTik is the only scheduling capability — a service on Workers/D1, never
an agent, never a Durable Object. Every scheduler, trigger, and alarm site
in the platform is registered in the scheduler census; a new site outside
SupraTik fails the census gate until it is dispositioned in the register in
the same PR. Nothing schedules except through SupraTik: a consumer registers
a schedule or asks for a dispatch; it never arms its own timer. Grounded by
the census register and gate (slice 1, PR #7229).

**Intent:** one owner of "when work starts" so cadence, dedup, and evidence
never fork per caller. **Determinism:** deterministic census measurement
over the tree on every run. **Dispatch:** registration-time gate; firings
dispatch through the tick port. **Residency:** Workers/D1; the tick host
adapter is the one remaining DO residency, removed by the dispatcher-move
slice. **Exec mode:** fail closed on an unregistered site. **Attendance:**
unattended; disposition is a reviewed register entry. **Evidence:** the
census register + `tests/scheduler_census_6861.test.ts`.

### The sourced-creation way (supratik-SW-2)

A schedule is created through one path and only with a recorded source —
kind, job identity, arming origin. Generated row ids are minted by the one
helper (`sch_<uuid>`); the unified creators refuse a row with no source; the
heartbeat alarm carries its source at arming and in the display rule.
Legacy rows stored without a source are untouched: creation is refused,
history is never rewritten. Grounded by slice 1 (PR #7229).

**Intent:** every schedule answers "who armed this and why" from its own
record. **Determinism:** deterministic refusal; one id-minting helper.
**Dispatch:** creation gateway (UX, API, MCP) converge on the one creator.
**Residency:** D1 schedule store. **Exec mode:** fail closed on a sourceless
create. **Attendance:** unattended; provenance is visible on the record.
**Evidence:** provenance on the schedule record +
`tests/schedule_creation_source_6861.test.ts`.

### The D1-store way (supratik-SW-3)

Schedule state lives in D1 only, behind the ScheduleStore port, and fails
closed when the binding is absent — no DO fallback, no KV fallback, ever.
The DO `unified_schedules` table and the `"goals"` KV key are never read or
written. A store move creates the D1 tables empty; existing rows are not
copied. Grounded by `src/supra/supratik/ports/scheduleStore.ts`; retention
(#7216), options-discovery stores (#7217), and loop settings (#7481) moved
the same way, each with its pin test.

**Intent:** one store of record the Worker can read without a DO hop.
**Determinism:** deterministic fail-closed refusal. **Dispatch:** reads and
writes through the port only. **Residency:** D1. **Exec mode:** throw named
when unbound; never silently degrade to a second store. **Attendance:**
unattended. **Evidence:** the port contract +
`tests/supratik_retention_d1_7216.test.ts`,
`tests/issue_7217_supratik_options_stores.test.ts`,
`tests/supratik_loop_settings_d1_7481.test.ts`.

### The portable-engine way (supratik-SW-4)

The tick engine runs behind ports — tick dispatch, schedule store, run
ledger, budget — and the engine itself never calls a Durable Object, never
reads `ctx.storage`, never touches an `*_AGENT` binding, never arms an
alarm. The host is a thin adapter that wires the ports; the tick port
carries no host identity, so Worker Cron, a Queues consumer, or croner can
host the same engine with zero engine changes. Today the host adapter is
still the ScheduledAgent DO; swapping it is the dispatcher-move slice. The
port discipline is built; the swap is not claimed here. Grounded by the
barrel and ports on main (#7215 via #7572).

**Intent:** the dispatcher is replaceable; scheduling semantics never fork
per host. **Determinism:** same engine, same dispatch list, pinned rider
order, whatever hosts it. **Dispatch:** tick port; a rider with a direct
gateway runs in process, the rest fall through to the deprecated stub fetch —
named, never silently dropped. **Residency:** engine portable, data in D1,
host residency is the adapter's. **Exec mode:** direct gateway first, named
fallback. **Attendance:** unattended. **Evidence:** the port contracts in
`src/supra/supratik/ports/` + `tests/supratik_barrel_7215.test.ts`.

### The barrel way (supratik-SW-5)

Consumers address `@supra/tik`, never a file inside `src/supra/supratik/`.
One barrel, one alias map (tsconfig + vite), one SupraReg module-binding
entry, kept in agreement by pin test; everything inside the tree can be
reorganized behind the barrel without a consumer change. Grounded by
decision 12 (`docs/architecture/solution/single-registry-module-resolution.md`)
as landed in #7215.

**Intent:** one import surface so the capability's internals stay free to
move. **Determinism:** build-time agreement check. **Dispatch:** n/a (build
rule). **Residency:** n/a. **Exec mode:** the pin fails the build on
disagreement or a deep import. **Attendance:** unattended. **Evidence:** the
SupraReg module-binding entry + `tests/supratik_barrel_7215.test.ts`.

## Capabilities used / not used

Used: SupraFlo (execution residency — SupraTik dispatches, SupraFlo runs),
SupraRec (run ledger and firing evidence), SupraReg (barrel module binding),
SupraSet (externalized config), SupraVia (schedule gateway), SupraQue
(dispatch signals), SupraWho (identity at the gateway).
Not used: SupraTap (ingest — opposite direction), SupraRes (screening —
consumer only), SupraCap / SupraPre (allocation and risk decisions are
never SupraTik's).

## Dispatch parity (#7604/#7605, 2026-12-22)

The Worker firer skips due records Worker dispatch cannot execute (goal operations, retention, watchdogMissedSchedules, runPipelineJobSchedule) WITHOUT claiming them, counted as unhandled; executable set derived from existing callback lists. Cron re-enable remains owner cutover.

## #7734 slice: Worker-cron tick riders direct (2026-12-22)

The Worker tick wires `tickRiderFetch` to `createWorkerTickFetch` (SupraTik core/workerTick.ts) over the one existing `createDirectTickFetch`: reflection, reports-index-backfill, lifecycle digest, and the outcome recorder run in process; adaptation and corpus-sync alone fall through to the Orchestrator stub (named residue, DO data homes; corpus consumes CLO SupraKno gateway when landed). Reflection ORM leg has no Worker home yet, resolves undefined counted. Retention entry not swapped (no clean Worker host). Behaviour proof: `tests/supratik_worker_riders_direct_7734.test.ts`. Crons off, no cutover claimed.

## Slice status (updated by every slice PR)

| Slice | State |
|---|---|
| Slice 1 — census gate, heartbeat source, one creation path (#6861) | merged (PR #7229) |
| #7215 — OrchestratorAgent removal, `src/supra/supratik/` tree, barrel | merged (PR #7572); Deploy check, §15, closure outstanding |
| #7216 — retention data to D1 | merged (PR #7516); cutover pending |
| #7217 — options-discovery stores to D1 | merged (PR #7568), issue closed; cutover pending |
| #7218 — D3 job definitions | merged (PR #7246); closure outstanding |
| #7420 — externalized system schedule definitions | merged (PR #7430); Deploy check, §15, closure outstanding |
| #7481 — loop-settings D1 home | merged (PR #7493); Deploy check, §15 outstanding |
| #7491 — coded message for the Worker host-unavailable error | merged (PR #7582); §15, closure outstanding |
| #7424 — watchdog markers to D1 | merged (PR #7599); §15, closure outstanding |
| #7425 — ScreenerAgent Worker gateway | open, not started |
| #7427 / #7428 / #7429 — externalization follow-ups | open |
| #7492 — routable URLs for Schedules action buttons | covered by #7494 (merged PR #7500); close pending |
| #7584 — feed host-residency leg removal | open; rides on #6796 |
| #7585 — one job catalogue with default schedules | open, filed |
| #7594 — schedules actions work from the Worker handler | open, filed; references #7421 |
| #7406 — full directory move | open; first slice landed, full move ahead |
| #7602 — dispatcher move, tick off the ScheduledAgent DO | filed; #7603 portable goal-tick engine merged (PR #7641); firer cutover (#7604) and host retirement (#7607) pending separate approval |
| #7606 — one-PR thin-agent extraction (#7614–#7622 surfaces, #7617 D1 synthesized records) | this slice: agent file 5,586 lines to a thin wrapper; surfaces extracted verbatim into the folders; isolate execution remains until #7604/#7605/#7607 |
| #7596 — this design record and the SupraWays | merged (PR #7597) |

Merges are sequenced one PR at a time through the Merge Queue, never over
red. A merge is not a deploy: live proof waits for the Deploy run and the
owner's browser instruction, and no live proof is claimed until then.


## #7865 slice: MCP Explorer v2 + folder conformance (2026-12-17)

- MCP Explorer/Search Tools reads GET /api/v2/mcp/catalog (was legacy /api/mcp/catalog); execution and Claude/Cursor config use /mcp/v2 (was /api/mcp). Legacy /mcp, /api/mcp, /api/mcp/catalog remain server-side only until zero-caller proof both ways, then .deprecated.ts superseded-by + archive/ path-mirrored removal. Legacy schedules callers are NOT zero yet (Schedules/Copilot/Autopilot, gateway/schedulesHandler.ts, copilotSchedulesWorkerApi.ts, trading.ts) - wiring exceptions pending api_tik/mcp_tik migration.
- Folder audit src/supra/supratik: adapters/ config/ core/ gateway/ ports/ index.ts supratikCatalogue.ts conformant (peer catalogue loose). Loose duplicates asyncJobAlarmRetirement.ts, scheduledAgentGateway.ts: zero importers, archived archive/src/supra/supratik/*.deprecated.ts superseded-by core/gateway versions.
- Outside-folder census: host wiring/routes/handlers/panels/schema/config/tests remain outside by design; this slice moves none and claims none.


## #7865 slice: v2 MCP metadata from registry (2026-12-17)

SUPRATIK_MCP_TOOL_METADATA is generated directly from SUPRATIK_GATEWAY_OPERATIONS (name/capability/scope/description) and included in V2_MCP_TOOL_METADATA, so mcp_tik_* tools carry catalogue metadata and scope. No legacy/fallback/indirection added. Field-complete zod input+output, query/body transport, typed outputs, scope enforcement, SupraReg/SupraSet/SupraExp generated UI, legacy bridge/alias removal and schedules exit remain sequential #7865 slices.


## #7865 slice: shared v2 gateway input transport (2026-12-17)

Shared readGatewayInput: body JSON for post/put/patch, query parameters (primitive/JSON coercion, repeated keys) for other methods, wired into supratik/suprapub/supradoc v2 route generators. Invalid JSON returns 400 invalid_json; empty-object masking fallback removed. Typed zod output already parsed per operation; field-complete outputs, scope enforcement, generated UI, legacy removal remain sequential.


## #7865 slice: SupraTik MCP scope declaration (2026-12-17)

registerSupraTikMcpTools declares each operation scope via SupraSec declareToolScope (mcp:read/mcp:write from registry), so scope enforcement resolves mcp_tik_* instead of no declared scope. Caller propagation, field-complete outputs, generated UI, legacy removal remain sequential.

## #7893 slice: Orchestrator onStart evacuation (2026-12-17)

Reconcile/prune are config-change triggered; legacy alarm retirement is gated default-OFF pending inventory proof, removal #7897. Agent onStart is an explicit no-op, pinned by `tests/agent_onstart_empty_7893.test.ts`.

## ScheduledAgent onStart evacuation (#7894)

ScheduledAgent has no onStart legs. The 11 wake legs converted to SupraTik service triggers: runServiceTriggers in src/supra/supratik/core/serviceTriggers.ts, invoked by the cron service schedule before onCron and callable as a config/operator trigger. Tables leg deleted: schedule settings move to D1 unified_schedule_settings (migration 20261217144600_schedule_settings_d1_7894, no-copy, starts empty), schedule tasks in unified_schedules. Async recover/stale/sweep run as one sweep in the service trigger, not duplicated per wake. Heartbeat alarm is interim residue until the SupraTik no-DO alarm plane (#7605); removal condition: alarm plane owns heartbeat, then delete ensureHeartbeatAlarm leg. Fleet pin: ScheduledAgent removed from onStart allowlist. Cutover report required before merge/switch: settings reset to defaults under no-copy, sync DO settings readers are the switch gate.

Sync-reader async refactor (#7899): readSettingRaw/writeSetting are async D1 service calls (unified_schedule_settings via host.bindings.agentDb); per-request ensureScheduleTables removed; no DO schema ensure remains in SupraTik.

Caller migration (#7865): jobsApi schedule/goal/approval callers consume api_tik gateway direct; legacy schedules/MCP exit follows after caller migration, DO residue after that. Coordinate #7794 command-registry owners, no duplicate.

## #7865 legacy MCP endpoint exit (2026-12-18)

Legacy MCP endpoints /mcp, /api/mcp and /api/mcp/catalog are removed, including the platform-mcp-alias catalogue entry. The unified MCP surface is /mcp/v2 with catalogue GET /api/v2/mcp/catalog; /mcp/scanner* remains the paid scanner surface. The v2 catalogue/dispatch still use the legacy command-layer handler and buildMcpCatalog, coordinated with #7794 owners without duplication. Legacy schedules handler/routes/tools and DO residue remain sequential follow-on slices.

## #7865 legacy schedules jobsApi gateway (2026-12-18)

New api_tik gateway: schedule_tick_list, schedule_bulk_action, schedule_cancel, schedule_operation_list, goal_builtin_list, system_list, callback_list, workflow_stage_create, system_trigger. jobsApi consumes them direct; no legacy schedule paths remain in jobsApi. Legacy handler/routes/tools archive, bridge/command #7794, and DO residue remain sequential follow-ons.

## #7865 legacy schedules handler archive slice (2026-12-18)

New api_tik gateway schedule_flags_get and schedule_flags_update; ScheduleChannelFlagsPanel, StockHub, WorkflowDefinitionFlow, and StrategyDiscoveryPanel consume api_tik direct. Remaining legacy schedules callers plainly: ScheduleControlsPanel controls (DO storage, DO-residue slice), legacy handler/routes/copilot bridge until controls and bridge exit. Handler archive follows zero-caller proof after those.

## #7865 schedule controls D1 gateway (2026-12-18)

New api_tik gateway schedule_controls_get and schedule_controls_update backed by D1 unified_schedule_settings via async controls variants; ScheduleControlsPanel consumes api_tik direct, no DO storage for controls. Remaining legacy schedules: handler/routes/copilot bridge archive after zero-caller proof, then bridge/command #7794, DO residue.

## #7865 legacy schedules routes archive (2026-12-18)

Legacy /api/schedules and /api/schedule route registrations removed: schedulesRunsRoutes archived path-mirrored as .deprecated.ts, trading schedule dispatch and copilot bridge /schedules branch removed. SupraTik api_tik_* gateway are the only schedule surface. Handler helpers remain for orchestrator/workflow callers until extraction; then handler archive.

## #7979 autopilot service + close-out ratchet (2026-12-20)

Design: deterministic autopilot/trading policy is a Worker service consumed over existing gateway (Worker autopilot handler, SupraTik monthly evaluation); agents hold no autopilot state, tables, or storage ports. Alarm plane stays SupraTik-only; shim deletion is gated on zero-inventory proof, not on code removal. Close-out pin ratchets remaining Orchestrator DO counts to zero as parallel extraction PRs merge.


Dispatch parity (#7604/#7605): the Worker firer skips due records Worker dispatch cannot execute (goal operations, retention, watchdogMissedSchedules, runPipelineJobSchedule) WITHOUT claiming them, counted as unhandled; executable set derived from existing callback lists. Cron re-enable remains owner cutover.
## DO-exit programme 2026-12-21 (#7585 slice)

One job catalogue: `src/supra/supratik/config/job-catalogue.json` now states nightly-research at its seeded nightly interval `tests/supratik_one_job_catalogue_7585.test.ts` derives the invariant from the config files (SW-23, no hand-maintained counts) that every system duty and builtin goal resolves to exactly one catalogue entry with the same default. Residue: system-schedules/builtin-goals remain seed sources until derived readers land; tick riders and discrete jobs are not yet catalogue entries; DO binding/host/firer/alarm exit (#7604/#7605/#7607) not yet done.

## #7865 archive-the-rest slice (2026-12-22)

Zero-caller deprecated cluster archived path-mirrored, never deleted:
`archive/src/client/scheduleApi.deprecated.ts`,
`archive/src/services/scheduleManagement.deprecated.ts`,
`archive/src/data/pausedSchedulePorts.deprecated.ts`,
`archive/src/data/inMemoryPausedScheduleAdapter.deprecated.ts`,
`archive/src/data/doSqlitePausedScheduleAdapter.deprecated.ts`.
Superseded by api_tik_/mcp_tik_ gateway, jobsApi, unified_schedules D1.
Residue: handler/workerHandler (CPO #7793 command layer, tests only in src),
orchestratorDelegation (live delegates), schedules handler helpers (live
orchestrator/workflow callers), DO host/binding (live callers) — archive
only on zero-caller proof, callers migrated same PR.

## Move slice D — meshGateways/handler home (#8306, 2026-12-23)

- `goalScheduleService` → `src/supra/supratik/core/goalScheduleService.ts`; `scheduledA2aDispatch` → `src/supra/supratik/gateway/scheduledA2aDispatch.ts`; schedules handler + helpers → `src/supra/supratik/gateway/schedulesHandler.ts`; scheduled-goal mesh gateway section extracted from `meshGateways.ts` → `src/supra/supratik/gateway/scheduledGoalsGateway.ts`. Old paths archived path-mirrored as `.deprecated.ts`; external consumers use `@supra/tik`, client uses `api_tik_*` gateway.
- Consumed: CPO #7793 (no command/interaction layer added; existing command file only repoints its import) and CBO #8193 (non-SupraTik meshGateways families stay for 6c-1+).
- Goal-store reconciliation gap (named, not swapped): `api_tik_goal_*` executor uses the tikGoal store while the goal service/handler/mesh goal gateway use `unified_schedules` kind='goal'; reconciling them (incl. legacy client schedule-create payloads) is its own build under #8306 follow-up, not a silent rewire in this move.

## Data-ports home move (2026-12-23, programme #7675)

The unified schedule store/ports/adapters, schedule settings
(unified_schedule_settings + agent loop settings), tick history,
pending schedule approvals, the tikGoal store, and the chain
schedule ports/projection/authority/status gateway moved from
`src/data/` (loop-settings definition from `src/services/`) into
`src/supra/supratik/{ports,adapters,config,core,gateway}/`.
Production consumers outside the capability consume them only
through the `@supra/tik` barrel; capability-internal consumers use
relative imports. Old paths are archived path-mirrored as
`.deprecated.ts` with superseded-by headers, zero callers both
ways, never deleted. No behaviour, schema, table, gateway name or
scope change; D1 tables and the drizzle schema home are unchanged.
Proof: `tests/supratik_data_ports_home.test.ts`.

Client-reachable consumers address the `@supra/tik/data-ports` subpath gateway (same moved units, no DO-host/core-jobs barrel surface) so `cloudflare:workers` stays out of the browser bundle; server consumers keep `@supra/tik`.
## Move slice C — #8303 — orchestrator schedule* into the capability home (2026-12-23)

Moved into `src/supra/supratik/` (barrel-exported, import-path lines
only, no behaviour change): `core/scheduleCallbacks.ts` (callback
allow-lists), `core/scheduleCallbackRunRecords.ts` (per-run recording),
`core/scheduleWatchdog.ts` (missed-schedule sweep),
`core/schedulerCensus.ts` and `core/alarmInventory.ts` (the two
registers), `core/scheduleBindingGuard.ts` (fire-time binding guard),
`core/agentScheduleExecutor.ts` (executor deps); `gateway/scheduledA2aDispatch.ts` (scheduled A2A dispatch) had already landed with slice D and is verified in the home. Split:
the callback outcome/broker/dispatch-stub contract types extracted
from the rider file into `core/scheduleCallbackTypes.ts`; the rider
callback bodies (`scheduledCallbacks.ts`), the Stock Copilot cycle
(`scheduledTasksCopilot.ts`), the strategy-scan observe declaration
(`scheduledTasksObserve.ts`), and schedule maintenance with the
screener execution context (`scheduleMaintenance.ts`) stay with
their owners — SupraTik owns when/record/dispatch, owners own what
fires. Host `src/agents/scheduled-agent.ts` unchanged at 49 lines;
capability home 79 files / 18,512 lines to 87 files / 21,258 lines on latest main (rebased over slices D and data-ports, which had already landed `gateway/scheduledA2aDispatch.ts` and the data ports). Residue: maintenance arming arms and
the binding guard's screener-login resolver remain owner-side imports
until the maintenance split; DO binding/host retirement unchanged
(#7607).


Folder-move slice A (config/catalogue): the owned job catalogue, built-in scheduled goals, and system schedules (JSON + readers), schedule modes/vocabularies (list/row/source/sections, run-ledger), and firing guards/gates (due guard, kill-switch, firing-rate alert, frequency floor, paused trigger, start-paused, heartbeat watchdog, missed-schedule grace, goal-run retention, scheduled-job alert, stale async-job reap) now live physically in `src/supra/supratik/config/` behind the client-safe `@supra/tik/config` entry plus `@supra/tik/config/catalogue` for the trading-importing catalogue reader (tsconfig + vite aliases, before `@supra/tik`, split to avoid module cycles into low-level schedule services); external consumers repoint to those barrels, values and behaviour unchanged, proof derived from the catalogue data in `tests/supratik_config_folder_move.test.ts` (no hand pin). Host config/types stay named exports of the capability barrel, not the client-safe config entry. Residue: `src/services/scheduleControls.ts` (managed-settings service), job-definition catalogue (SupraFlo substrate), orchestrator schedule files remain outside for their own slices.

Ticker-push design (#8143): record control is deterministic D1 helper work at the schedules gateway; the feed socket is a Worker accept; no DO sits between control plane and record.
