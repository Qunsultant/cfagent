# SupraTik — SupraWays

Ways owned by SupraTik. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supratik-SW-<n>`) so lanes updating concurrently cannot collide.

Capability: SupraTik. Program: #7407 (delivery programme; epic #6861). Design record: [`../../architecture/solution/supratik-solution.md`](../../architecture/solution/supratik-solution.md). Capability doc: [`../supratik.md`](../supratik.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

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

### Scheduled-screen claim way (supratik-SW-6)

Scheduled screens are claimed in SupraTik, never inside an agent:
triggers fire into SupraFlo (supratik-SW-1) and the slot claim is one
D1 record keyed by userLogin + slot, replacing
`claimScheduledExecution` and the `isScreenRunning` DO probe in the
#5828 ScreenerAgent deprecation (design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
A second claim for the same slot refuses by the record, not by asking
a Durable Object whether a screen is running. **Intent:** one claim,
one record, no probe. **Determinism:** deterministic claim.
**Dispatch:** cron, interval, and Run-now triggers. **Residency:**
Workers + D1. **Evidence:** the claim row naming userLogin, slot, and
run. **Enforcement:** the D1 claim's uniqueness plus the #5828
behavior proof that scheduled sharded screens fire with no DO probe.
Added 2026-12-12 by #5828.

### Build, consume, optimize way (supratik-SW-7)

SupraTik is built, consumed, and optimized the one way. **Build:**
Flex structure `src/supra/supratik/{ports,adapters,gateway,config,
index.ts}`; one class, one capability — larger files are removed or
refactored on touch, each responsibility its own small module
(suprahub-SW-1, suprahub-SW-7 split-on-touch, suprahub-SW-8 move-on-touch); Drizzle schema single source of
truth, drizzle-kit generated migrations only, drizzle-zod gateway
schemas, one schema generating the V2 API and MCP tool
(suprarec-SW-3, supravia-SW-2). Variations encountered — raw D1
prepare, schemaComponent DML entries, DO SQLite, hand-written
migrations or schemas — are converted, never carried. **Consume:**
through registered ports and gateway only, resolved in SupraReg,
identity and context enforced at the gateway (SupraSec, SupraWho);
no consumer imports internals or reaches a host object.
**Optimize:** measures recorded in SupraRec, SupraAud verdict over
the evidence, improvement candidates evaluated independently and
promoted only on verified net benefit; each improvement lands in
this way file with pattern and enforcement (suprahub-SW-9). This
way governs scheduling and claims in the #5828 ScreenerAgent deprecation
(design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
**Intent:** one way to build, consume, and improve SupraTik.
**Determinism:** deterministic core; generation determinism for
gateway and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
gateway-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.


## Dispatch parity (#7604/#7605, 2026-12-22)

The Worker firer skips due records Worker dispatch cannot execute (goal operations, retention, watchdogMissedSchedules, runPipelineJobSchedule) WITHOUT claiming them, counted as unhandled; executable set derived from existing callback lists. Cron re-enable remains owner cutover.

## #7734 slice: Worker-cron tick riders direct (2026-12-22)

The Worker tick wires `tickRiderFetch` to `createWorkerTickFetch` (SupraTik core/workerTick.ts) over the one existing `createDirectTickFetch`: reflection, reports-index-backfill, lifecycle digest, and the outcome recorder run in process; adaptation and corpus-sync alone fall through to the Orchestrator stub (named residue, DO data homes; corpus consumes CLO SupraKno gateway when landed). Reflection ORM leg has no Worker home yet, resolves undefined counted. Retention entry not swapped (no clean Worker host). Behaviour proof: `tests/supratik_worker_riders_direct_7734.test.ts`. Crons off, no cutover claimed.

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

### Reconcile on config change, never on wake (#7893)

Declared-task reconcile and prune fire when the declaration's
inputs change (resume/pause/context change), never from agent
lifecycle. Legacy alarm retirement is a gated, default-OFF
operator action until the #7506 inventory proves zero; removal
#7897. Enforcement: `tests/agent_onstart_empty_7893.test.ts`.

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

Way applied: one service home for autopilot policy, consumed by Worker gateway and SupraTik evaluation; no agent-owned deterministic leg, no bridge or fallback. Remaining DO surface is ratchet-pinned with owners named; unproven alarm shims stay until inventory proof.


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

Declared-task observe split (#7406): generic declared-task seeding/filtering and occurrence recording moved into `core/declaredTaskObserve.ts` behind the barrel; the strategy-scan product declaration (task, schedule, screener context gate, audit) stays in `src/agents/orchestrator/scheduledTasksObserve.ts` (180 to 131 lines), delegating to SupraTik. Host `src/agents/scheduled-agent.ts` unchanged at 49 lines. Behaviour unchanged: observe-only, stored row is source of truth, paused/deleted tasks stay undeclared.

## ScheduledAgent DO exit — Worker host (#8473, 2026-12-24)

Goal trigger (mesh goal gateway, agent schedule executor), firer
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
`adapters/doHost.ts` + `gateway/scheduledAgentGateway.ts` still exist
for the unrewired surfaces (Think turn hosting, request/NLQ
host surfaces, test doubles constructing the class); binding
deletion (wrangler `deleted_classes`) follows zero-caller proof
under #8473. Deploy held, crons off — merged is not live-proven.


## ScheduledAgent binding deletion (#8494, 2026-12-25)

`SCHEDULED_AGENT` binding, `ScheduledAgent` class, `adapters/doHost.ts`, and `gateway/scheduledAgentGateway.ts` are retired to path-mirrored archive; wrangler migration v24 `deleted_classes: ["ScheduledAgent"]`. Scheduling executes only on the Worker SupraTik runtime (#8473). Think agentic-loop turns fail closed by name on the Worker host. No data migration — DO rows abandoned. Deploy held — merged is not live-proven.
Schedule-maintenance split (#7406): the generic maintenance lifecycle — legacy migration sweep, unowned-baseline removal, unified-store adoption/record saving, IV record ensure, blank-broker repair sweep, and strategy-scan arm/adopt — moved into `core/scheduleMaintenance.ts` behind the barrel Facade. Gang of Four patterns named in code: Facade (barrel), Template Method (arm/adopt skeleton in `ensureStrategyScanSchedule`), Strategy (`BaselineRecordBuilderStrategy` per baseline kind; product `BaselineBindingStrategy` for broker binding/payload), Adapter (D1 unified-schedule ports adapted to `ScheduleStore`, unbound AGENT_DB adapts to null), Observer (`deps.audit` notification sink). Product screener execution context, storage keys, cron alias, and broker binding stay in `src/agents/orchestrator/scheduleMaintenance.ts` (954 to 207 lines), delegating to SupraTik. ScheduledAgent host retired on main (#8473); no host file touched. Behaviour unchanged: stored callback strings, storage keys, log events, audit types, and payload/record shapes identical. COO owns SupraTik; CFO optimizing. SOLID: single-responsibility core vs product binding, open/closed via Strategy, Liskov-substitutable ScheduleStore adapters, interface-segregated ports, dependency inversion on ports not D1. GRASP: Information Expert (maintenance owns lifecycle), Creator (baseline builders), Controller (Facade barrel), Low Coupling/High Cohesion (product stays orchestrator), Polymorphism (Strategy), Indirection (ports), Protected Variations (adapter null-store).
NLQ scheduling port split (#7406 slice B): `nlqSchedulingPort` (Adapter pattern: SDK scheduler surface adapted to the NLQ executor's `NLQSchedulingPort`) and `ScheduledAgentScheduleStub` (Proxy pattern: typed remote scheduler stub) moved from `src/agents/orchestrator/nlqPorts.ts` (1228 to 1180 lines) into `src/supra/supratik/ports/nlqScheduling.ts`, exported only through the `@supra/tik` Facade barrel; external callers consume the barrel, SupraTik-internal callers the relative port. Stock-screen and social-brief product ports stay in the orchestrator. No legacy re-export shim remains. Host retired on main (#8473). Behaviour unchanged. SOLID: SRP port vs product ports, OCP new adapters, LSP stub substitutable for port, ISP narrow NLQSchedulingPort, DIP executor depends on port. GRASP: Information Expert, Controller Facade, Low Coupling/High Cohesion, Polymorphism, Indirection, Protected Variations.

- #8628: dispatch/execution Worker-direct over D1; delegation archived on successor proof; named refusal over DO RPC.

## OrchestratorAgent DO exit — final deletion (#8485)

Scheduling for the retired OrchestratorAgent is served by the
SupraTik Worker runtime over D1 (host schedule surface delegates to
`createWorkerScheduledRuntime`); the research gateway reads
`RESEARCH_TASK_HEARTBEAT_MS` from the Worker host. Wrangler v25
deletes the last DO class; zero DO bindings remain. Deploy held —
merged is not live-proven.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 5 file(s) under `src/supra/supratik/`
(adapters/serviceRuntime.ts, config/catalogue.ts, gateway/research.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/supratik/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

QA masking fix (#8109): chain authority matrix is function-built (`chainOperationMatrix()`) so Stryker mutation proves verdicts; behaviour unchanged.

## Orchestrator home exit (#7614)

`src/agents/orchestrator/` is eliminated (17 files to 0). Scheduled-callback
handlers live in `src/supra/supratik/core/scheduledCallbackHandlers*.ts`
behind the Facade barrel; screener schedule maintenance and stock-Copilot
cycle live in SupraRes, pipeline gateway operations in SupraFlo, chat/Copilot
ports in SupraExp, A2A dispatch and worker table schema in SupraVia, skill
packs in SupraKno. Deprecated bodies are archived path-mirrored under
`archive/src/agents/orchestrator/`. Gateway only; NLQ surface is Copilot+MCP
through the gateway.
