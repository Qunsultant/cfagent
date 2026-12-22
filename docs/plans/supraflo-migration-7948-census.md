# SupraFlo migration + legacy deprecation census (#7948)

Owner direction 2026-12-20: multiple PRs migrate SupraFlo into
`src/supra/supraflo/` {core,ports,adapters,doors,seeds}; deprecate ALL
legacy in place and archive it; DO-independent platform. No legacy
left parallel.

## Census at base 01bfc74dd (re-census each slice)

- Home `src/supra/supraflo/`: 18 files before slice 1, 21 after.
- Outside: `src/workflows/` 92, `src/agents/` 90, `src/services/` 333.
- Legacy `.deprecated.ts` in src: 65 files, most still referenced by
  name — each needs caller extraction before archive; none archived
  on name-grep alone.
- `archive/` already holds 90 files path-mirrored.

## Slice plan (one PR per logical change set, serial merge)

1. Pure stage engine: stageBatching, stageConfig, stageAdvice → core/.
   No DO/binding entanglement. (This PR.)
2. Stage contract: stageMessage, stageRuntimeIds, stageRunnerPlan,
   stageRunnerCheckpoint(+Adapter) → core/ports.
3. Stage transport/consumers: stageQueueTransport, stageBoundaryEmitter,
   stageReportConsumer/Production, stageTabularConsumer → adapters/doors.
4. Workflow classes: jobPipeline/discrete/payment/saga ThinkWorkflow
   classes → core; wrangler binding/class-name plan per class.
5. Orchestrator/pipeline/dispatcher evacuation (coordinate COO #7904).
6. services/*Jobs executors → capability homes; job definitions seeds.
7. DO deprecation: every DO class censused; deterministic ownership
   extracted to D1/services (coordinate CDO #7918, CBO #7848,
   CEO #5828 screener); zero callers both ways; rename
   `.deprecated.ts` superseded-by; archive/ path-mirrored; bindings
   and DO migrations removed per class.
8. Legacy sweep: all 65 `.deprecated.ts` + legacy-named surfaces —
   found/deprecated/archived/remaining census updated each slice,
   remaining items filed as sub-issues, never parallel.

## Legacy census

| State | Count |
|---|---|
| Found (.deprecated.ts in src) | 65 |
| Archived already (archive/) | 90 files |
| Deprecated this slice | 0 (move slice; no zero-caller proof yet) |
| Remaining | 65, tracked #7948 slices 7-8 |

## Slice 2 (stage contract) — stacked on slice 1 head 2877a51f6

- Moved (5): stageMessage, stageRuntimeIds, stageRunnerPlan,
  stageRunnerCheckpoint `src/workflows/` -> `src/supra/supraflo/core/`;
  stageRunnerPorts (directly coupled pure contract) ->
  `src/supra/supraflo/ports/`. stageMessage + stageRuntimeIds
  blob-identical; plan/checkpoint/ports import-path lines only.
- Rewired: 101 files (src + tests), path literals and census pins
  updated not weakened; old-path references in src/tests: 0 both
  ways. Barrel `src/supra/supraflo/index.ts` + ports barrel export
  the five modules; no export-name collisions.
- Census after slice 2: home 21 -> 26 files; `src/workflows/`
  89 -> 84; `src/agents/` 90, `src/services/` 333 unchanged.
- Remains outside: stageRunnerCheckpointAdapter (not pure: logger +
  store projection) stays in `src/workflows/` for slice 3
  adapters/doors, imports rewired; slices 3-8 unchanged.
- Legacy: no deprecated file in slice-2 scope, nothing archived
  (moved code lives on in the home). Deprecated-named in src
  re-censused: 65 = 40 .ts + 2 .tsx + 20 .css + 3 .json, remaining
  slices 7-8; archive/ still 90 files. Historical docs/surveys
  still name old paths (not rewired).

## Slice 7 (DO deprecation census + legacy sweep, stacked on slice 2 head d26ac4a37)

- DO census (wrangler.jsonc): 10 bound classes, all live Think agents
  with production binding callers (grep counts excl. types.ts):
  OrchestratorAgent 113, TradingAgent 31, ScheduledAgent 32,
  PaymentsAgent 16, SandboxAgent 13, AiSearchAgent 12, ResearchAgent
  11, SlackAgent 7, BrowserAgent 6, TickerAgent 5. None is
  zero-caller; no binding/migration removal this slice — removal per
  class requires its deterministic extraction + caller cutover first
  (CDO #7918 data, CBO #7848, CEO #5828 screener, COO #7904
  orchestrator/SupraTik). Already deleted+unbound: OptionsScannerMCP
  v16, SessionStore v17, ScreenerAgent v18, ReportAssetAgent v19
  (pin: tests/supraflo_do_legacy_slice7_7948.test.ts).
  ScreenerAgent file remains as static A2A shell (src/a2a/index.ts
  caller), CEO #5828 — not crossed. ScheduledAgent is thin delegate
  shell over @supra/tik; alarm/RPC still executes in DO until COO
  firer/alarm/host cutover (#7604/#7605/#7607) — named blocker.
- Legacy sweep: exact-import census of all 65 deprecated-named files
  (prod/deprecated/test importers): 34 zero-import, 31 still imported
  (incl. 10 CSS live-imported, data/schemaComponent catalogue family
  41 prod importers for doCatalogue, migrationRunner, supratik
  orchestratorDelegation 4 prod). Archived this slice (zero importers
  both ways, SupraFlo-owned): screenerWorkflow.deprecated.ts,
  screenerWorkflowFlow.deprecated.ts -> archive/src/workflows/
  (pure git rename, pins updated to archive/absent, not weakened).
- Census after slice 7 (re-censused on rebase onto slice 2
  d26ac4a37): home 26, workflows 84->82, agents 89,
  services 333; legacy in src 65->63 (38 .ts + 2 .tsx + 20 .css +
  3 .json); archive 109->111.
- Remaining 63 itemized by owner/grounds: 31 still-imported (caller
  extraction first, mostly CDO data/schema + client CSS + SupraTik
  delegation COO); 32 zero-import but other-lane/pin-owned (client
  panels/CSS, catalog/SupraRes options, SupraSec csrf, orchestrator
  settings doors, scheduleManagement SupraTik) — archive only with
  owning lane or as filed sub-issues under #7948, never parallel.
  doSqliteAsyncJobAdapter zero-import but CDO schema-catalogue pins
  capture its SQL — CDO #7918 grounds, left.
- Runtime proof (owner addendum): tests/supraflo_do_legacy_slice7_7948
  executes feed->analysis->store x 4 units through home
  planRun/planNext/resumeUnits/checkpointFromStageRows: expected
  12 entries/13 attempts/12 completed rows/1 named failure
  (slice7_injected_failure:u3, resumed exactly) — actual matches,
  0 never-attempted.

## Slice 8 (agents/services/workflows remainder + legacy sweep, stacked on slice 7)

- Moved into home (45): engine/stage core from src/services
  (jobPipelineEngine, jobPipelineControlFactory, jobPipelineSteps,
  jobPipelineEvents, jobPipelineDeadLetter, agenticStageControl,
  workflowStageSchedule, workflowLifecycle, stageChain,
  stageInMemoryExecution, stageTimeouts, jobStageEvents,
  jobStageStatus, pipelineChains, pipelineTick, discreteJobDispatch,
  discreteJobExecutors, discreteJobResidency, pipelineJobResidency,
  asyncJobGate, jobCatalogueResolution -> core/); stage families
  analyze/chain/generate/options PipelineJobs -> adapters/; agents
  pipeline, pipelineDispatcher, scheduledTasksPipelineDoors,
  orchestrator runBridge + meshOptionsStageControlDoor -> doors/,
  pipelinePolicySettings -> config/; workflows residency
  workflowCatalog, workflowPorts, createWorkflowPorts,
  workflowInstanceSeam, workflowEventWait, workflowCommandEnvelope,
  cfWorkflowAdapter, legRegistry, jobPipelineWorkflowFlow,
  runLedgerQueueTransport, blocks blockContract/contractStack/
  plannerPort/uniformExecution -> adapters/. Importers rewired
  (399 files), old-path references in src/tests/scripts: 0.
  Disjoint from slices 3/4/6 moved+modified sets.
- Legacy archived (40): every zero-prod-importer .deprecated file
  (exact-import census) + cascade (errorCatalog, handlers/catalog,
  pausedSchedulePorts, doSqlitePausedScheduleAdapter) + test-only
  meshResearchDoor, feedsFamily, startScheduledShardedChain ->
  archive/ path-mirrored. Legacy in src 63 -> 24.
- Census after slice 8: home 26 -> 71 files; workflows 82 -> 67,
  agents 89 -> 78, services 333 -> 306; archive 111 -> 151.
- Remaining legacy 24, all prod-imported live code, itemized:
  client CSS/panel 12 (ScheduleRunLedgerPanel + 11 .css),
  data/schema+migration 11 (migrationRunner 81 importers,
  doCatalogue family, doSqlite adapters), SupraTik
  orchestratorDelegation 1. Caller extraction / canonical rename
  per owning lane; filed as sub-issue #8142 under #7948, never parallel.
- Remaining SupraFlo-owned outside home, itemized + filed:
  slice 5 orchestrator/scheduledTasksPipeline/trading-trade-workflow
  (#8139) + DO agent classes 10 bound none zero-caller (#8143);
  services enrich/research/screener/optionsChain PipelineJobs +
  shardExecutors (#8140); workflows product-family flows/blocks
  options/saga/payment/screener/research/stock (#8141); records
  ledger services workflowRuns/jobRunRecords/runLedger* (#8144).
  All parented under #7948. Not zero; no claim otherwise.
- Runtime proof: tests/supraflo_home_slice8_7948 executes moved
  JobStepRegistry record step through home planner/checkpoint,
  feed->analysis->store->serve x 5 units: expected 20 planned
  entries / 21 attempts / 20 completed rows / 1 named failure
  (slice8_injected_failure:u4, resumed exactly) / 0
  never-attempted — actual matches.
