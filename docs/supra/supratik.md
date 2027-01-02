# SupraTik — the scheduling capability

**Status:** Capability document, 2026-11-30. Issue: #6963.
**Capability map:** [`supralab.md`](supralab.md). **Decision record:**
[`../architecture/adr/scheduling/0042-supratik-one-scheduler.md`](../architecture/adr/scheduling/0042-supratik-one-scheduler.md)
(ADR 0042, accepted 2026-11-28 — the ADR decides; this document describes the
capability and links the ADR, never duplicates it). **Parameter scheme:**
[`../architecture/solution/supratik-d1-parameter-scheme.md`](../architecture/solution/supratik-d1-parameter-scheme.md).
**Epic:** #3121. **Design record:**
[`../architecture/solution/supratik-solution.md`](../architecture/solution/supratik-solution.md)
(the living record; every slice PR updates its status table). **SupraWays:**
[`supraways/supratik-supraway.md`](supraways/supratik-supraway.md)
(supratik-SW-1…supratik-SW-5).

## 1. What SupraTik is

SupraTik is temporal scheduling: cron triggers, schedule ticks, cadence. It
owns **when work starts** and nothing else (`supralab.md` §2). It is a
dispatcher/door into SupraFlo — it executes nothing. SupraFlo
([`supraflo.md`](supraflo.md)) is the only executor; SupraQue carries signals.

- SupraTik → dispatch → SupraFlo. A schedule firing causes a run; the run's
  execution, journal, and records are SupraFlo's.
- Failure looks like a missed or late tick, visible in schedule state — never
  silent.

## Schedule-channel flag residency (#7665 slice 1, #9187)

Schedule-channel flag values are SupraTik-owned configuration, resident
in `src/supra/supratik/core/scheduleChannelFlags.ts` behind the
`@supra/tik` barrel: they gate schedule channels, so they live with the
capability they gate, not with SupraSet flag resolution (which owns the
flag port/adapters only). The former `src/features/scheduleChannelFlags.ts`
is archived path-mirrored with a superseded-by marker; consumers import
`@supra/tik`. No scheduling behaviour changes in this residency move.

## Ownership (owner decision 2026-12-22)

| Owns | Does not own |
|---|---|
| When work starts: schedules, ticks, cadence, dispatch | Workflow execution, adapters, research logic |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

## 2. Decision: one scheduler (ADR 0042)

ADR 0042 was approved as-is by the owner on 2026-11-28. It decides the target
state — one scheduler for the platform — and authorized phase 1 (the
OrchestratorAgent as-is move), which merged as #6754 on 2026-11-29. It does
not decide D4 or D6, which remain open in the ADR.

D1 (the goal-operations parameter scheme) was decided separately by the owner
on 2026-11-28: **Option A — reuse the formula-registry parameter schema**. The
decision paper is
[`supratik-d1-parameter-scheme.md`](../architecture/solution/supratik-d1-parameter-scheme.md);
its implementation issue is #6743 (sub-issue of #3121).

## 3. How scheduling works today (verified 2026-11-30)

- Schedules are created through the define-and-schedule UX / `POST
  /api/schedules` with a pipeline-job callback; schedule state lives in D1.
- The ScheduledAgent fires due schedules and dispatches the job to
  `JobPipelineWorkflow` — R2 (workflow) residency is the default, and residency
  is configuration, not code (`supraflo.md` §2).
- Per-stage cadences exist; a stage cadence on a newly defined job takes effect
  at the host's next task declaration.
- Schedule firing is one dispatch door among several (UX manual, chat/MCP, API,
  A2A); every door converges on the same engine and spec.

## 4. Target state and open work

- **One scheduler:** config-file schedules, joints, and migration jobs converge
  onto the one SupraTik scheduler per ADR 0042's build order (the ADR carries
  the verified inventory and phases).
- **Control plane off the DO:** the ScheduledAgent-as-control-plane design is
  superseded (owner directive 2026-11-29: no DO dependency for this work; DOs
  are for agent work only). Moving the control plane off the DO is part of the
  R2 parity programme, [R2 parity programme](../plans/supraflo-plan.md#2-r2-parity-programme) (#6783),
  whose scope includes enabling all SupraTik jobs on SupraFlo R2.
- **Parameter scheme:** #6743 implements D1 Option A (formula-registry
  parameter schema reuse) for goal operations.
- **Open decisions:** ADR 0042's D4 and D6 remain undecided; this document
  does not settle them.

## Dispatch parity (#7604/#7605, 2026-12-22)

The Worker firer skips due records Worker dispatch cannot execute (goal operations, retention, watchdogMissedSchedules, runPipelineJobSchedule) WITHOUT claiming them, counted as unhandled; executable set derived from existing callback lists. Cron re-enable remains owner cutover.

## #7734 slice: Worker-cron tick riders direct (2026-12-22)

The Worker tick wires `tickRiderFetch` to `createWorkerTickFetch` (SupraTik core/workerTick.ts) over the one existing `createDirectTickFetch`: reflection, reports-index-backfill, lifecycle digest, and the outcome recorder run in process; adaptation and corpus-sync alone fall through to the Orchestrator stub (named residue, DO data homes; corpus consumes CLO SupraKno doors when landed). Reflection ORM leg has no Worker home yet, resolves undefined counted. Retention entry not swapped (no clean Worker host). Behaviour proof: `tests/supratik_worker_riders_direct_7734.test.ts`. Crons off, no cutover claimed.

## 5. Boundaries

- SupraTik never executes jobs, never journals steps, never owns run records.
- SupraTik never decides allocation (SupraCap) or risk (SupraPre); it decides
  only when a dispatch fires.
- Residency, exec modes, and lifecycle controls are SupraFlo's; a schedule
  selects a job and a cadence, not an execution semantics.


## #7865 slice: MCP Explorer v2 + folder conformance (2026-12-17)

- MCP Explorer/Search Tools reads GET /api/v2/mcp/catalog (was legacy /api/mcp/catalog); execution and Claude/Cursor config use /mcp/v2 (was /api/mcp). Legacy /mcp, /api/mcp, /api/mcp/catalog remain server-side only until zero-caller proof both ways, then .deprecated.ts superseded-by + archive/ path-mirrored removal. Legacy schedules callers are NOT zero yet (Schedules/Copilot/Autopilot, doors/schedulesHandler.ts, copilotSchedulesWorkerApi.ts, trading.ts) - wiring exceptions pending api_tik/mcp_tik migration.
- Folder audit src/supra/supratik: adapters/ config/ core/ doors/ ports/ index.ts supratikCatalogue.ts conformant (peer catalogue loose). Loose duplicates asyncJobAlarmRetirement.ts, scheduledAgentDoor.ts: zero importers, archived archive/src/supra/supratik/*.deprecated.ts superseded-by core/doors versions.
- Outside-folder census: host wiring/routes/handlers/panels/schema/config/tests remain outside by design; this slice moves none and claims none.


## #7865 slice: v2 MCP metadata from registry (2026-12-17)

SUPRATIK_MCP_TOOL_METADATA is generated directly from SUPRATIK_DOOR_OPERATIONS (name/capability/scope/description) and included in V2_MCP_TOOL_METADATA, so mcp_tik_* tools carry catalogue metadata and scope. No legacy/fallback/indirection added. Field-complete zod input+output, query/body transport, typed outputs, scope enforcement, SupraReg/SupraSet/SupraExp generated UI, legacy bridge/alias removal and schedules exit remain sequential #7865 slices.


## #7865 slice: shared v2 door input transport (2026-12-17)

Shared readDoorInput: body JSON for post/put/patch, query parameters (primitive/JSON coercion, repeated keys) for other methods, wired into supratik/suprapub/supradoc v2 route generators. Invalid JSON returns 400 invalid_json; empty-object masking fallback removed. Typed zod output already parsed per operation; field-complete outputs, scope enforcement, generated UI, legacy removal remain sequential.


## #7865 slice: SupraTik MCP scope declaration (2026-12-17)

registerSupraTikMcpTools declares each operation scope via SupraSec declareToolScope (mcp:read/mcp:write from registry), so scope enforcement resolves mcp_tik_* instead of no declared scope. Caller propagation, field-complete outputs, generated UI, legacy removal remain sequential.

## onStart evacuation (#7893)

Copilot schedule reconcile + superseded declared-task prune are
config-change triggered (`reconcileScheduledTasks`, context-change
path), not wake-triggered. Legacy alarm retirement
(async-job + system-schedule) left onStart behind the managed
setting `orchestrator.legacyOnStartLegsEnabled` (default OFF,
UX-controllable) pending zero-inventory proof; removal #7897
(inventory via #7506). ScheduledAgent's own onStart legs are
#7894 (COO/TekHub).

## ScheduledAgent onStart evacuation (#7894)

ScheduledAgent has no onStart legs. The 11 wake legs converted to SupraTik service triggers: runServiceTriggers in src/supra/supratik/core/serviceTriggers.ts, invoked by the cron service schedule before onCron and callable as a config/operator trigger. Tables leg deleted: schedule settings move to D1 unified_schedule_settings (migration 20261217144600_schedule_settings_d1_7894, no-copy, starts empty), schedule tasks in unified_schedules. Async recover/stale/sweep run as one sweep in the service trigger, not duplicated per wake. Heartbeat alarm is interim residue until the SupraTik no-DO alarm plane (#7605); removal condition: alarm plane owns heartbeat, then delete ensureHeartbeatAlarm leg. Fleet pin: ScheduledAgent removed from onStart allowlist. Cutover report required before merge/switch: settings reset to defaults under no-copy, sync DO settings readers are the switch gate.

Sync-reader async refactor (#7899): readSettingRaw/writeSetting are async D1 service calls (unified_schedule_settings via host.bindings.agentDb); per-request ensureScheduleTables removed; no DO schema ensure remains in SupraTik.

Caller migration (#7865): jobsApi schedule/goal/approval callers consume api_tik doors direct; legacy schedules/MCP exit follows after caller migration, DO residue after that. Coordinate #7794 command-registry owners, no duplicate.

## #7865 legacy MCP endpoint exit (2026-12-18)

Legacy MCP endpoints /mcp, /api/mcp and /api/mcp/catalog are removed, including the platform-mcp-alias catalogue entry. The unified MCP surface is /mcp/v2 with catalogue GET /api/v2/mcp/catalog; /mcp/scanner* remains the paid scanner surface. The v2 catalogue/dispatch still use the legacy command-layer handler and buildMcpCatalog, coordinated with #7794 owners without duplication. Legacy schedules handler/routes/tools and DO residue remain sequential follow-on slices.

## #7865 legacy schedules jobsApi doors (2026-12-18)

New api_tik doors: schedule_tick_list, schedule_bulk_action, schedule_cancel, schedule_operation_list, goal_builtin_list, system_list, callback_list, workflow_stage_create, system_trigger. jobsApi consumes them direct; no legacy schedule paths remain in jobsApi. Legacy handler/routes/tools archive, bridge/command #7794, and DO residue remain sequential follow-ons.

## #7865 legacy schedules handler archive slice (2026-12-18)

New api_tik doors schedule_flags_get and schedule_flags_update; ScheduleChannelFlagsPanel, StockHub, WorkflowDefinitionFlow, and StrategyDiscoveryPanel consume api_tik direct. Remaining legacy schedules callers plainly: ScheduleControlsPanel controls (DO storage, DO-residue slice), legacy handler/routes/copilot bridge until controls and bridge exit. Handler archive follows zero-caller proof after those.

## #7865 schedule controls D1 doors (2026-12-18)

New api_tik doors schedule_controls_get and schedule_controls_update backed by D1 unified_schedule_settings via async controls variants; ScheduleControlsPanel consumes api_tik direct, no DO storage for controls. Remaining legacy schedules: handler/routes/copilot bridge archive after zero-caller proof, then bridge/command #7794, DO residue.

## #7865 legacy schedules routes archive (2026-12-18)

Legacy /api/schedules and /api/schedule route registrations removed: schedulesRunsRoutes archived path-mirrored as .deprecated.ts, trading schedule dispatch and copilot bridge /schedules branch removed. SupraTik api_tik_* doors are the only schedule surface. Handler helpers remain for orchestrator/workflow callers until extraction; then handler archive.

## #7979 autopilot service + close-out ratchet (2026-12-20)

Autopilot policy envelope moved from the Orchestrator agent folder to the service layer (`src/services/autopilotPolicy.ts`, env+audit deps only, D1 ports env-only fail-closed, no DO fallback); SupraTik monthly evaluation and Worker route dispatch consume the service directly. Deprecated alarm forwarding shims remain: deletion still requires the post-deploy alarm inventory proof (#7506/#7897), named in the close-out ratchet pin with exact remaining DO counts. Orchestrator is not yet deletable.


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
Superseded by api_tik_/mcp_tik_ doors, jobsApi, unified_schedules D1.
Residue: handler/workerHandler (CPO #7793 command layer, tests only in src),
orchestratorDelegation (live delegates), schedules handler helpers (live
orchestrator/workflow callers), DO host/binding (live callers) — archive
only on zero-caller proof, callers migrated same PR.


## #8128 6c-0 legacy archive (2026-12-23)

The SupraTik MCP door (`src/supra/supratik/doors/mcp.ts`) no longer
re-exports the archived Orchestrator mesh client
(`archive/src/agents/orchestrator/meshMcpClient.deprecated.ts`,
superseded by `src/services/platformTurnTools.ts`, #6771). The
re-export had zero consumers; no schedule behaviour, tool name, schema,
or auth change. Scheduling ownership and doors are unchanged.

## Move slice D — meshDoors/handler home (#8306, 2026-12-23)

- `goalScheduleService` → `src/supra/supratik/core/goalScheduleService.ts`; `scheduledA2aDispatch` → `src/supra/supratik/doors/scheduledA2aDispatch.ts`; schedules handler + helpers → `src/supra/supratik/doors/schedulesHandler.ts`; scheduled-goal mesh door section extracted from `meshDoors.ts` → `src/supra/supratik/doors/scheduledGoalsDoor.ts`. Old paths archived path-mirrored as `.deprecated.ts`; external consumers use `@supra/tik`, client uses `api_tik_*` doors.
- Consumed: CPO #7793 (no command/interaction layer added; existing command file only repoints its import) and CBO #8193 (non-SupraTik meshDoors families stay for 6c-1+).
- Goal-store reconciliation gap (named, not swapped): `api_tik_goal_*` executor uses the tikGoal store while the goal service/handler/mesh goal door use `unified_schedules` kind='goal'; reconciling them (incl. legacy client schedule-create payloads) is its own build under #8306 follow-up, not a silent rewire in this move.

SupraFlo slice 5 (#7948): schedule callback/trigger imports of scheduledTasksPipeline and its doors now resolve under `src/supra/supraflo/{core,doors}/` (capability home; formerly `src/agents/`). Import path only — SupraTik semantics unchanged.

## Data-ports home move (2026-12-23, programme #7675)

The unified schedule store/ports/adapters, schedule settings
(unified_schedule_settings + agent loop settings), tick history,
pending schedule approvals, the tikGoal store, and the chain
schedule ports/projection/authority/status door moved from
`src/data/` (loop-settings definition from `src/services/`) into
`src/supra/supratik/{ports,adapters,config,core,doors}/`.
Production consumers outside the capability consume them only
through the `@supra/tik` barrel; capability-internal consumers use
relative imports. Old paths are archived path-mirrored as
`.deprecated.ts` with superseded-by headers, zero callers both
ways, never deleted. No behaviour, schema, table, door name or
scope change; D1 tables and the drizzle schema home are unchanged.
Proof: `tests/supratik_data_ports_home.test.ts`.

Client-reachable consumers address the `@supra/tik/data-ports` subpath door (same moved units, no DO-host/core-jobs barrel surface) so `cloudflare:workers` stays out of the browser bundle; server consumers keep `@supra/tik`.

SupraFlo slice 8 (#7948): schedule/goal execution imports of the engine/steps modules now resolve under `src/supra/supraflo/core/` (capability home; formerly `src/services/`). Import path only — SupraTik semantics unchanged.

Import-path note (#7948 final slice): SupraFlo modules consumed here now live in `src/supra/supraflo/{core,ports,adapters,doors,seeds}/`; no behavior change.

## Move slice C — #8303 — orchestrator schedule* into the capability home (2026-12-23)

Moved into `src/supra/supratik/` (barrel-exported, import-path lines
only, no behaviour change): `core/scheduleCallbacks.ts` (callback
allow-lists), `core/scheduleCallbackRunRecords.ts` (per-run recording),
`core/scheduleWatchdog.ts` (missed-schedule sweep),
`core/schedulerCensus.ts` and `core/alarmInventory.ts` (the two
registers), `core/scheduleBindingGuard.ts` (fire-time binding guard),
`core/agentScheduleExecutor.ts` (executor deps); `doors/scheduledA2aDispatch.ts` (scheduled A2A dispatch) had already landed with slice D and is verified in the home. Split:
the callback outcome/broker/dispatch-stub contract types extracted
from the rider file into `core/scheduleCallbackTypes.ts`; the rider
callback bodies (`scheduledCallbacks.ts`), the Stock Copilot cycle
(`scheduledTasksCopilot.ts`), the strategy-scan observe declaration
(`scheduledTasksObserve.ts`), and schedule maintenance with the
screener execution context (`scheduleMaintenance.ts`) stay with
their owners — SupraTik owns when/record/dispatch, owners own what
fires. Host `src/agents/scheduled-agent.ts` unchanged at 49 lines;
capability home 79 files / 18,512 lines to 87 files / 21,258 lines on latest main (rebased over slices D and data-ports, which had already landed `doors/scheduledA2aDispatch.ts` and the data ports). Residue: maintenance arming arms and
the binding guard's screener-login resolver remain owner-side imports
until the maintenance split; DO binding/host retirement unchanged
(#7607).

Folder-move slice A (config/catalogue): the owned job catalogue, built-in scheduled goals, and system schedules (JSON + readers), schedule modes/vocabularies (list/row/source/sections, run-ledger), and firing guards/gates (due guard, kill-switch, firing-rate alert, frequency floor, paused trigger, start-paused, heartbeat watchdog, missed-schedule grace, goal-run retention, scheduled-job alert, stale async-job reap) now live physically in `src/supra/supratik/config/` behind the client-safe `@supra/tik/config` entry plus `@supra/tik/config/catalogue` for the trading-importing catalogue reader (tsconfig + vite aliases, before `@supra/tik`, split to avoid module cycles into low-level schedule services); external consumers repoint to those barrels, values and behaviour unchanged, proof derived from the catalogue data in `tests/supratik_config_folder_move.test.ts` (no hand pin). Host config/types stay named exports of the capability barrel, not the client-safe config entry. Residue: `src/services/scheduleControls.ts` (managed-settings service), job-definition catalogue (SupraFlo substrate), orchestrator schedule files remain outside for their own slices.

Ticker-push control (#8143): the schedules handler reads/writes the one ticker-push D1 record directly through shared helpers; no TickerAgent DO/binding remains (wrangler v20 deleted_classes).

DO batch extraction (#8143): SupraTik budget adapter imports `GUARD_ALLOWLIST` from the Payments Worker executor (`src/agents/payments/workerExecutor.ts`); PaymentsAgent DO/binding retired (wrangler v21). Import path only — SupraTik semantics unchanged.
Legacy batch #8142 (2026-12-23): canonical-home cutover of the final 20 deprecated-in-src files (import rewires only in this capability's surfaces; bodies unchanged, deprecated copies archived path-mirrored, pin 20 -> 0).

Declared-task observe split (#7406): generic declared-task seeding/filtering and occurrence recording moved into `core/declaredTaskObserve.ts` behind the barrel; the strategy-scan product declaration (task, schedule, screener context gate, audit) stays in `src/agents/orchestrator/scheduledTasksObserve.ts` (180 to 131 lines), delegating to SupraTik. Host `src/agents/scheduled-agent.ts` unchanged at 49 lines. Behaviour unchanged: observe-only, stored row is source of truth, paused/deleted tasks stay undeclared.
Schema: per-capability file `src/data/schema/opshub/supratik.ts` behind the `src/data/drizzleSchema.ts` barrel (#7895).
## Conformance completion (#8446) — import-path/consumption only, semantics unchanged.


Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.

## ScheduledAgent DO exit — Worker host (#8473, 2026-12-24)

Goal trigger (mesh goal door, agent schedule executor), firer
`__goal` dispatch, A2A `scheduled`, and the Orchestrator
callback/schedule/maintenance/watchdog shims now execute on the
Worker SupraTik runtime (`adapters/workerHost.ts`: env + D1 +
D1 alarms behind the existing host port) over the one service
composition (`adapters/serviceRuntime.ts`, shared with the DO
adapter — no second implementation). Derived census: zero
`SCHEDULED_AGENT` binding reads in `src/` outside the Env type
(`tests/supratik_worker_host_8473.test.ts`). Think turn legs
(agentic-loop goals) and sync DO SQL fail closed by name on the
Worker host. Remaining residency, not claimed complete: the
`SCHEDULED_AGENT` binding + `ScheduledAgent` class export +
`adapters/doHost.ts` + `doors/scheduledAgentDoor.ts` still exist
for the unrewired surfaces (Think turn hosting, request/NLQ
host surfaces, test doubles constructing the class); binding
deletion (wrangler `deleted_classes`) follows zero-caller proof
under #8494. Deploy held, crons off — merged is not live-proven.

## ScheduledAgent binding deletion (#8494, 2026-12-25)

`SCHEDULED_AGENT` binding, `ScheduledAgent` class, `adapters/doHost.ts`, and `doors/scheduledAgentDoor.ts` are retired to path-mirrored archive; wrangler migration v24 `deleted_classes: ["ScheduledAgent"]`. Scheduling executes only on the Worker SupraTik runtime (#8473). Think agentic-loop turns fail closed by name on the Worker host. No data migration — DO rows abandoned. Deploy held — merged is not live-proven.

Schedule-maintenance split (#7406): the generic maintenance lifecycle — legacy migration sweep, unowned-baseline removal, unified-store adoption/record saving, IV record ensure, blank-broker repair sweep, and strategy-scan arm/adopt — moved into `core/scheduleMaintenance.ts` behind the barrel Facade. Gang of Four patterns named in code: Facade (barrel), Template Method (arm/adopt skeleton in `ensureStrategyScanSchedule`), Strategy (`BaselineRecordBuilderStrategy` per baseline kind; product `BaselineBindingStrategy` for broker binding/payload), Adapter (D1 unified-schedule ports adapted to `ScheduleStore`, unbound AGENT_DB adapts to null), Observer (`deps.audit` notification sink). Product screener execution context, storage keys, cron alias, and broker binding stay in `src/agents/orchestrator/scheduleMaintenance.ts` (954 to 207 lines), delegating to SupraTik. ScheduledAgent host retired on main (#8473); no host file touched. Behaviour unchanged: stored callback strings, storage keys, log events, audit types, and payload/record shapes identical. COO owns SupraTik; CFO optimizing. SOLID: single-responsibility core vs product binding, open/closed via Strategy, Liskov-substitutable ScheduleStore adapters, interface-segregated ports, dependency inversion on ports not D1. GRASP: Information Expert (maintenance owns lifecycle), Creator (baseline builders), Controller (Facade barrel), Low Coupling/High Cohesion (product stays orchestrator), Polymorphism (Strategy), Indirection (ports), Protected Variations (adapter null-store).
NLQ scheduling port split (#7406 slice B): `nlqSchedulingPort` (Adapter pattern: SDK scheduler surface adapted to the NLQ executor's `NLQSchedulingPort`) and `ScheduledAgentScheduleStub` (Proxy pattern: typed remote scheduler stub) moved from `src/agents/orchestrator/nlqPorts.ts` (1228 to 1180 lines) into `src/supra/supratik/ports/nlqScheduling.ts`, exported only through the `@supra/tik` Facade barrel; external callers consume the barrel, SupraTik-internal callers the relative port. Stock-screen and social-brief product ports stay in the orchestrator. No legacy re-export shim remains. Host retired on main (#8473). Behaviour unchanged. SOLID: SRP port vs product ports, OCP new adapters, LSP stub substitutable for port, ISP narrow NLQSchedulingPort, DIP executor depends on port. GRASP: Information Expert, Controller Facade, Low Coupling/High Cohesion, Polymorphism, Indirection, Protected Variations.
## Stub-caller exit: cron record, retention, adaptation (#8559)

The Worker cron entry (`src/server/routes/queue.ts`) records its
dispatch row direct to the D1 run ledger
(`recordCronDispatchRun`), runs retention through the schedules
handler over the Worker context, and posts watchdog audit events
D1-direct — no stub fetch. The tick adaptation rider dispatches
in process (`core/tick.ts`: Worker ResearchExecutor + D1 settings
week marker). Corpus-sync remains the one named blocker: its
knowledge record store is DO blob KV with no D1 record-store
adapter, so the legacy fetch answers `CORPUS_SYNC_NO_WORKER_HOME`
503 by name instead of reaching a stub. Deploy held — merged is
not live-proven.

## Residual Orchestrator derefs exit (#8628)

Schedule dispatch is Worker-direct: `dispatchScheduleCallbackFromWorker`
runs the declared copilot cycle, goal cron, and generic callbacks on
the Worker SupraTik runtime (`executeScheduleCallbackDirect`,
non-recording — the firer claims only). Options analysis, order-draft
expiry, reminders, async jobs, and the stale-ledger sweep
(`core/ledgerSweep.ts`) execute direct over D1; an async job outside
the host session scope refuses by name
(`FAILURE_ASYNC_JOB_NOT_ON_HOST`). The orchestrator delegation adapter
is archived with successor proof; `trigger-retention` is served by the
schedules handler. `orchestratorAgentBinding` and the SupraSec envPort
orchestrator accessor are deleted. Binding/class deletion stays
#8485. Deploy held — merged is not live-proven.

## OrchestratorAgent DO exit — final deletion (#8485)

Scheduling for the retired OrchestratorAgent is served by the
SupraTik Worker runtime over D1 (host schedule surface delegates to
`createWorkerScheduledRuntime`); the research door reads
`RESEARCH_TASK_HEARTBEAT_MS` from the Worker host. Wrangler v25
deletes the last DO class; zero DO bindings remain. Deploy held —
merged is not live-proven.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 5 file(s) under `src/supra/supratik/`
(adapters/serviceRuntime.ts, config/catalogue.ts, doors/research.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/supratik/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

QA masking fix (#8109): chain authority matrix is function-built (`chainOperationMatrix()`) so Stryker mutation proves verdicts; behaviour unchanged.
