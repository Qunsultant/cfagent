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

## Slice 3 (stage transport/consumers) — recomposed on main 5111a2435 (#8235 merged)

- Moved (6): stageQueueTransport, stageBoundaryEmitter,
  stageReportConsumer, stageReportProduction, stageTabularConsumer,
  stageRunnerCheckpointAdapter `src/workflows/` ->
  `src/supra/supraflo/adapters/`. Consumers execute claim/generate
  work, so adapters not doors (doors execute nothing). Import-path
  and logger-component lines only; no logic change.
- Rewired: 46 files (src + tests), path literals and census pins
  updated not weakened; old-path references in src/tests: 0.
  Adapters barrel + capability barrel export the six modules
  (stageReportProduction named exports avoid the stageAnalysisKey
  re-export collision with core).
- Census after slice 3 (re-censused on recomposed tree): home
  27 -> 33 files; `src/workflows/` 84 -> 78; `src/agents/` 86,
  `src/services/` 322 (main moved since slice-3 first census).
- Remains outside: workflow classes (slice 4), orchestrator/
  pipeline/dispatcher (slice 5, COO #7904), services/*Jobs
  (slice 6), DO/legacy sweep (slices 7-8; CDO #7918, CBO #7848,
  CEO #5828 coordination). runLedgerQueueTransport stays for
  slice 4/5 census (ledger transport, not stage transport).
- Legacy: no deprecated file in slice-3 scope, nothing archived;
  deprecated-named in src re-censused 60 (= 35 .ts + 2 .tsx +
  20 .css + 3 .json), archive/ 263 files.

## Slice 4 (workflow classes) — recomposed serially on #8068 composed head on main 5111a2435 (#8235 merged)

- Moved (5, 2,118 lines): jobPipelineWorkflow (773),
  paymentWorkflow (794), sagaWorkflow (442, CrossDomainSagaWorkflow),
  discreteJobWorkflow (59), portThinkWorkflow (50)
  `src/workflows/` -> `src/supra/supraflo/adapters/`. Blob-identical
  to main 5111a2435 apart from the lines below; moved files differ only in
  import/export specifiers (normalized-blob equality verified).
  Log component strings (`workflows/paymentWorkflow`,
  `workflows/sagaWorkflow`) deliberately unchanged — runtime
  identifiers, not paths.
- Bindings/class_names unchanged: wrangler.jsonc untouched
  (PAYMENT_WORKFLOW/PaymentWorkflow, SAGA_WORKFLOW/
  CrossDomainSagaWorkflow, JOB_PIPELINE_WORKFLOW/JobPipelineWorkflow,
  DISCRETE_JOB_WORKFLOW/DiscreteJobWorkflow); no DO migration.
  `src/server/exports.ts` re-exports the same class names from the
  new home. No barrel re-export added: jobPipelineWorkflow imports
  `@supra/flo`, so re-exporting adapters from the SupraFlo barrel
  would cycle; consumers keep deep imports as before the move.
- Rewired: 45 files (src + tests), 65 path replacements (imports,
  sourceFile/file literals, census pins updated not weakened);
  old-path references in src/tests: 0 (except the two log
  component strings above). TradingTradeWorkflow stays product
  (`src/agents/trading-trade-workflow.ts`), import rewired only.
- Census after slice 4 (re-censused on recomposed tree): home
  33 -> 38 files; `src/workflows/` 78 -> 73.
- Runtime proof: `tests/supraflo_home_slice4_7948.test.ts` executes
  DiscreteJobWorkflow.run -> one durable step
  `resource.rollup_daily` -> real executor against D1 stand-in:
  expected 1 step/success/detail 2026-12-19, actual matched;
  unknown job refuses by name (`discrete_job_unknown`) inside the
  step. Saga class run proof remains
  `tests/saga_audit_forwarder_2041.test.ts` (3 refused rows).
- Remains outside: slices 5
  (orchestrator/pipeline/dispatcher), 6 (services/*Jobs), 7 (DO
  deprecation), 8 (legacy sweep) unchanged; workflow *Flow modules
  stay in `src/workflows/` for their owning slices.
- Legacy: no deprecated file in slice-4 scope, nothing archived
  (moved code lives on in the home); remaining 60 deprecated-named
  tracked slices 7-8.
## Slice 6 (*Jobs executors) — recomposed onto main 0d4d3a0f2 (2026-12-23, supersedes #8069)

Census: 14 `src/services/*Jobs.ts` outside the home. Ownership
split by what the code computes, not its filename:

- Moved to the SupraFlo home (3, SupraFlo-owned mechanism):
  `shardJobs` -> `core/` (shard.execute planning/advance on the
  async-job rails), `storePipelineJobs` -> `adapters/` (generic
  `store.apply` engine stage over the dataset ports),
  `supraFloJobs` -> `doors/` (unified SupraFlo submit/ID door).
  Import-path lines only; barrel + doors/adapters barrels export
  them; 40 caller/test files rewired, census pins repointed not
  weakened.
- Stay, product-owned (11): analyze/analyzePipeline,
  enrich/enrichPipeline, generate/generatePipeline,
  chainPipeline, optionsChainPipeline, optionsPipeline,
  researchPipeline, screenerPipeline. These compute product
  semantics (rule sets, rendering, screen/options/research
  composition); SupraFlo executes them, it does not own them.
  Their capability-home moves belong to their owning lanes
  (screener CEO #5828; definitions-to-seeds under #7827
  items 1-6 / #7951-#7956), filed as remainder on #7948, not
  crossed here. Deep SupraFlo imports in enrich/research/
  screener job files rewired to the `@supra/flo` barrel.
- Adjacent *Jobs already in capability homes (8, verified, no
  move): SupraPub deliver/deliverPipeline, SupraTap
  feed/feedPipeline + seeds/feedJobs, SupraReg catalogue/jobs,
  SupraTik core/jobs + doors/jobs.
- `src/client/scheduledOptionsManager/systemJobs.ts` discrepancy
  resolved: client-only derived view of the one externalized
  catalogue (`supra/supraflo/core/jobCatalogue.ts`); no server duplicate
  exists. It stays client UX, pinned by
  `tests/job_catalogue_5880.test.ts`.
- Census after slice 6 (composed tree on main 0d4d3a0f2, slices
  3-4 already merged): home 39 -> 42 files; `src/services/` 318
  files; `src/workflows/` 73, `src/agents/` 86. Remaining
  outside: 11 product *Jobs (above), slices 5/7/8.
- Runtime proof (owner addendum 2026-12-20):
  `tests/supraflo_slice6_runtime_7948.test.ts` executes the
  moved executors through the barrel — store.apply for all 5
  storeOf kinds (expected 5, actual 5; counts 101/99/2 each,
  artifact refs recorded), shard advance across three providers
  (1 spec each), SupraFlo submit door (exactly 1 workflow
  create), failures by name STORE_ARTIFACT_UNREADABLE and
  supraflo_unknown_job. Owner-Docker/D1 persisted-count proof
  remains the live gate, not claimed here.
## Slice 7 (DO deprecation census + legacy sweep, recomposed onto main ea2acf36c 2026-12-23, supersedes #8071)

- DO census (wrangler.jsonc, re-censused on main ea2acf36c): 10 bound
  classes, all live Think agents with production binding callers
  (binding-name grep counts in src excl. types.ts):
  ORCHESTRATOR_AGENT 111, TRADING_AGENT 31, SCHEDULED_AGENT 29,
  PAYMENTS_AGENT 15, SANDBOX_AGENT 13, AI_SEARCH_AGENT 12,
  RESEARCH_AGENT 11, SLACK_AGENT 7, BROWSER_AGENT 6, TICKER_AGENT 5. None is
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
- Census after slice 7 (composed tree on main ea2acf36c, slices 1-4
  and 6 merged, #8250 DO-exit landed): home 42, workflows 73->71,
  agents 86, services 318; legacy deprecated-named in src 56->54
  (29 .ts + 2 .tsx + 20 .css + 3 .json); archive 314 files.
- Remaining 54: still-imported need caller extraction first;
  zero-import other-lane/pin-owned files archive only with owning
  lane or as filed sub-issues under #7948, never parallel (slice 8
  carries the next sweep).
- Runtime proof (owner addendum): tests/supraflo_do_legacy_slice7_7948
  executes feed->analysis->store x 4 units through home
  planRun/planNext/resumeUnits/checkpointFromStageRows: expected
  12 entries/13 attempts/12 completed rows/1 named failure
  (slice7_injected_failure:u3, resumed exactly) — actual matches,
  0 never-attempted.
## Slice 5 (orchestrator/pipeline/workflows, recomposed onto main 1f58a69db 2026-12-23, supersedes #8271 and #8150)

- Coordinate COO #7904: closed/merged 2026-12-20 (Orchestrator onStart
  evacuation, empty onStart) — no live overlap; this slice moves the
  deterministic pipeline/dispatch/workflow-residency code out of
  `src/agents/` + `src/workflows/` + `src/services/` into the home.
  The OrchestratorAgent DO class itself stays a thin Think wrapper
  (SupraRSI/agent home, slice 7 DO census owns binding removal);
  SupraTik schedule surfaces in `src/agents/orchestrator/` stay COO.
- Moved (20): pipeline, scheduledTasksPipeline, workflowCatalog,
  envStrings, blocks/{blockContract,contractStack,uniformExecution}
  -> core/; pipelineDispatcher, scheduledTasksPipelineDoors,
  pipelineTick -> doors/; cfWorkflowAdapter, inMemoryWorkflowAdapter,
  createWorkflowPorts, workflowInstanceSeam, orchestrator/runBridge
  -> adapters/; workflowPorts, workflowEventWait,
  workflowCommandEnvelope, legRegistry, blocks/plannerPort -> ports/.
  Imports rewired repo-wide (src+tests), barrel exports added
  (DO-coupled scheduledTasksPipelineDoors/scheduledTasksPipeline not
  barrelled). Old-path references in src/tests: 0.
- Legacy (2 archived, zero callers both ways, @deprecated stubs):
  workflows/runLedgerQueueTransport and
  agents/orchestrator/runLedgerReconcile ->
  archive/ path-mirrored as .deprecated.ts. Slice-5-scope legacy: 0.
  Remaining .deprecated-named in src: 49 (slice 8 / owning lanes).
- Census after slice 5 (composed tree on main 1f58a69db, slices
  1-4, 6, 7 merged): home 42 -> 62 files; `src/workflows/`
  71 -> 56; `src/agents/` 77 -> 71; `src/services/` 315 -> 314;
  archive/ 353 -> 355.
- Remains outside (not slice-5 SupraFlo-owned): product workflow
  semantics in `src/workflows/` (screen/options/research/saga/payment
  flows, 56 files), jobPipelineEngine and
  *PipelineJobs families in `src/services/` (slice 8 + engine slice),
  OrchestratorAgent + SupraTik/mesh/settings doors in
  `src/agents/orchestrator/` (COO/SupraTik, slice 7 DO census).
  Capability not done until slice 8 lands and remains = 0.
- Runtime proof: tests/supraflo_home_slice5_7948.test.ts executes the
  moved pipeline executor on a real 4-stage job
  (feed->enrich->analyze->store): first run fails by name
  (slice5_injected_failure:analyze, executions 1/1/1/0), resume
  completes (executions 1/1/2/1, 4/4 stages completed, ledger record
  completed, brief restored) — expected equals actual. Moved
  workflow catalogue validates (7 families).
## Slice 8 (agents/services/workflows remainder + legacy sweep, recomposed onto slices 1-7 merged tree 2026-12-23, supersedes #8151)
- Moved into home (26): engine/stage core from src/services
  (jobPipelineEngine, jobPipelineControlFactory, jobPipelineSteps,
  jobPipelineEvents, jobPipelineDeadLetter, agenticStageControl,
  workflowStageSchedule, workflowLifecycle, stageChain,
  stageInMemoryExecution, stageTimeouts, jobStageEvents,
  jobStageStatus, pipelineChains, discreteJobDispatch,
  discreteJobExecutors, discreteJobResidency, pipelineJobResidency,
  asyncJobGate, jobCatalogueResolution -> core/); stage families
  analyze/chain/generate/options PipelineJobs + jobPipelineWorkflowFlow
  -> adapters/; orchestrator pipelinePolicySettings -> config/.
  (pipeline/pipelineDispatcher/scheduledTasksPipelineDoors/runBridge
  and workflows residency already moved by slice 5.) Importers
  rewired repo-wide; old-path import references verified on the
  composed tree.
- Legacy archived (34): zero-prod-importer .deprecated files
  (exact-import census) + cascade + test-only meshResearchDoor,
  feedsFamily, startScheduledShardedChain -> archive/ path-mirrored.
  Legacy deprecated-named in src 54 -> 21.
- Census after slice 8 (composed tree, slices 1-7 merged): home
  62 -> 88 files; workflows 56 -> 54, agents 80 -> 74, services
  317 -> 292; archive 316 -> 350.
- Remaining legacy 21, all prod-imported live code: client
  CSS/panel 12, data/schema+migration 8, SupraTik
  orchestratorDelegation 1. Caller extraction / canonical rename
  per owning lane; filed as sub-issue #8142 under #7948, never parallel.
- Remaining SupraFlo-owned outside home, itemized + filed:
  DO agent classes 10 bound none zero-caller (#8143);
  services enrich/research/screener/optionsChain PipelineJobs +
  shardExecutors (#8140); workflows product-family flows/blocks
  options/saga/payment/screener/research/stock (#8141); records
  ledger services workflowRuns/jobRunRecords/runLedger* (#8144);
  orchestrator remainder #8139. All parented under #7948.
  Not zero; no claim otherwise.
- Runtime proof: tests/supraflo_home_slice8_7948 executes moved
  JobStepRegistry record step through home planner/checkpoint,
  feed->analysis->store->serve x 5 units: expected 20 planned
  entries / 21 attempts / 20 completed rows / 1 named failure
  (slice8_injected_failure:u4, resumed exactly) / 0
  never-attempted — actual matches.
