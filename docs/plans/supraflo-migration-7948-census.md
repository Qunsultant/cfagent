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

## Legacy archive evidence (#8142, SupraOne/deprecation-process §10) — 28 archived in #8339

Regression check 2026-12-23 on current main: 28 src files archived
path-mirrored in #8339 are absent from `src/` and present under
`archive/`; only 3 carried a generic `superseded-by:` marker and none
carried a per-file §10 record. This section is the durable record;
the PR body carries the same records. Marker correction only:
each archived file now carries the machine-checkable
`superseded-by: <exact successor path>` (JSON files as a
`"superseded-by"` key, keeping valid JSON). Remaining legacy in
`src/` was 21 live-imported files (11 CSS, 8 CDO data/schema,
1 COO SupraTik orchestratorDelegation, ScheduleRunLedgerPanel),
tracked #8142. Update #8371 (2026-12-23): ScheduleRunLedgerPanel
test coverage migrated to WorkflowRunsPanel and the panel archived
(record at end of this section); remaining legacy in `src/` is
exactly 20, pin ratcheted 21 -> 20 in the same PR.

### Retention records (generator / errorCatalog)

- Generator `generate-options-catalog.deprecated.ts`: retained in
  `archive/` as record only, DO NOT RUN/IMPORT. Its header's
  "kept in case it is ever needed again" is NOT a fallback: archive
  is the record, never a bridge (deprecation-process §5). If
  regeneration is ever needed it is re-implemented in the successor
  home under a new issue. Live source is the 73 canonical JSON
  definitions seeded to D1.
- errorCatalog `errorCatalog.deprecated.json`: retained frozen as
  record only, never imported. Live successor
  `src/outcomes/outcomeCatalog.json` preserves all 22 old codes
  (verified 22/22 this PR) via legacyAliases; stored rows resolve
  at read time, never rewritten.

### CSRF approver gap (security code, §10)

Proposer: #CAIO-quns (#7387 deprecation, #8339 archive). Named
approver different from proposer: NONE FOUND in evidence searched
2026-12-23 — #7387 issue has 0 comments, the deprecations ledger
entry (2026-12-08) names no approver, the archived header names
none. `docs/supra/supraone.md` §4 records a CISO flag on the
SupraSec CSRF archive, which is a flag, not an approval signature.
Gap remains open for a named approver ≠ proposer to sign this
record; it is not filled by assertion here.

### Retired test

Archival record: archive/tests/iaaa_csrf_3113.deprecated.ts
- Successor: tests/csrf_hono_ingress_7387.test.ts
- Equivalence: successor tests the live Hono ingress gate (cross-origin form POST 403, safe methods, bearer pass, exempt paths, PUT/PATCH gated, no csrf_token minted, quota-save regression); the archived file unit-tested the retired double-submit module only
- Consumed: successor runs against worker.fetch ingress in CI
- Zero callers: archived test imported the removed @supra/sec/throttle/csrf.deprecated path — that import is gone from tests/ with this rename; no src importer
- Data: none
- Survivor decision: ingress contract test survives over retired-module unit test; coverage moved, not weakened
- Identical copy: git rename + marker header line only
- Rollback: revert this PR; trigger: successor test proven non-equivalent
- Deprecated by: #CAIO-quns, #8142 (module retired #7387)
- Observation window: successor live since #7387 (2026-12-08)
- Docs: this census section

### Per-file §10 records (28)

Archival record: archive/src/client/FeedsPanel.deprecated.tsx
- Successor: src/client/WorkflowJobsPanel.tsx
- Equivalence: Owner 2026-12-11 one run place, no Feeds page (#7523); difference accepted: stored-index Feeds page removed, jobs run/view in WorkflowJobsPanel
- Consumed: WorkflowJobsPanel live client panel (router-wired)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; feed job definitions/status remain seeded/served, no data in panel
- Survivor decision: WorkflowJobsPanel survives over FeedsPanel (one run place)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7523 as in file header
- Observation window: deprecated before #8339 archive; successor live in client
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/agentsPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Sheet had no rules remain; ui-* utilities + tokens.css replace it (#5178)
- Consumed: primitives.css+tokens.css imported once by src/client/main.tsx; AgentsPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive over per-panel sheet
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired in place before archive; successor live
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/apiKeysPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-meta/ui-mono/ui-danger/ui-grow + Card/Flex/Notice primitives (#5178)
- Consumed: main.tsx imports primitives/tokens; ApiKeysPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/catalog/index.deprecated.ts
- Successor: src/supra/suprareg/client/index.ts
- Equivalence: Barrel re-exported suprareg catalogApi/strategyCatalogView; @supra/reg/client barrel is same surface (#7558)
- Consumed: live importers of @supra/reg/client in src/client (EquityHub, PatternsPanel, OptionsResearchPanel et al.)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; catalog data in D1/file definitions
- Survivor decision: SupraReg client barrel survives over client-local barrel
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7558 as in file header
- Observation window: zero importers at deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/dataProvidersPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-link/ui-mono/ui-meta/ui-scroll-frame etc. (#5178)
- Consumed: main.tsx primitives/tokens; DataProvidersPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/docsAndReports.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-page-frame/ui-link/ui-mono/ui-scroll-frame etc. (#5178)
- Consumed: main.tsx primitives/tokens; DocsAndReportsPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/feedsFamily.deprecated.ts
- Successor: src/client/WorkflowJobsPanel.tsx
- Equivalence: Stored-index family filter had no UI consumer (#7523); chain: FeedsPanel.tsx successor itself retired to WorkflowJobsPanel, dropdowns over seeded job list
- Consumed: WorkflowJobsPanel live; GET /api/data-providers feedJobs served
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; family declared by server catalog
- Survivor decision: one Jobs surface survives over family projection
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7523 as in file header
- Observation window: deprecated 2026-12-11, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/iaaaAdminPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Last consumers moved to ui primitives only (#6164 A3, named in IaaaAdminPanel.tsx); bespoke selectors retired, difference accepted
- Consumed: main.tsx primitives/tokens; IaaaAdminPanel/ServiceUserSection/AdminQueueWipePanel/PolicyProposalsPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/loggedInUsersPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Layout/text from Stack/Flex/Card+ui-meta, no bespoke class remains (#6164 A3)
- Consumed: main.tsx primitives/tokens; LoggedInUsersPanel/BootstrapProposalsPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/mcpEndpointsData.deprecated.ts
- Successor: src/client/mcpCatalog.ts
- Equivalence: Served MCP catalogue GET /api/mcp/catalog (src/mcps/openaimp/catalog.ts) read via mcpCatalog.ts; REST entries moved verbatim to src/client/restEndpointsData.ts (#6438)
- Consumed: mcpCatalog/restEndpointsData live client modules with src importers
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: catalogue data served from registry, not static file; retained there
- Survivor decision: served catalogue survives over static metadata
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #6438 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/options/strategyLibrary.deprecated.ts
- Successor: src/supra/suprareg/client/strategyCatalogView.ts
- Equivalence: Version-stamped cached view over GET /api/catalog/entries?kind=options, canonical JSON in D1 (#7543); census tests/options_catalog_census_7543
- Consumed: @supra/reg/client consumers (OrderTicketPanel, ScannerPanel, StrategyDiscoveryPanel et al.)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: 73 canonical definitions in src/supra/suprares/assets/options/strategies/*.json seeded to D1
- Survivor decision: canonical JSON+D1 survives over hand-written library
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/roleGrantsPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Stack/Flex/Card+ui-meta only, no bespoke class remains (#6164 A3)
- Consumed: main.tsx primitives/tokens; RoleGrantsPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/serviceTokensPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Stack/Flex/Card/Notice+ui-meta/ui-mono; fieldset becomes Stack+strong label, named difference (#6164 A3)
- Consumed: main.tsx primitives/tokens; ServiceTokensPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/workflowRuns.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-* utilities+tokens (#5178)
- Consumed: main.tsx primitives/tokens; WorkflowRunsPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/data/strategyProfilePorts.deprecated.ts
- Successor: src/supra/suprares/ports/strategyProfilePorts.ts
- Equivalence: Same port contract in SupraRes home, import via @supra/res barrel (#7402 S3)
- Consumed: successor in capability home with live src references
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: per-user strategy profile data unchanged, owned by SupraRes ports/adapters
- Survivor decision: capability home survives over src/data copy
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7402 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/errors/errorAspects.deprecated.ts
- Successor: src/outcomes/outcomeAspects.ts
- Equivalence: Outcome resolver supersedes error aspects (#2381); businessMessage to UI, technicalDetail to logs preserved
- Consumed: outcomeAspects imported across src (actors, agents, client panels)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: error codes preserved in outcomeCatalog.json legacyAliases (22/22, verified this PR)
- Survivor decision: outcome catalog/aspects survive over error catalog
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #2381 as in file header
- Observation window: long-retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/errors/errorCatalog.deprecated.json
- Successor: src/outcomes/outcomeCatalog.json
- Equivalence: Failure entries renamed 1:1, fields preserved verbatim; stored rows never rewritten, legacyAliases resolve at read (#2381); verified 22/22 old codes present in successor
- Consumed: outcomeCatalog consumed via outcomeAspects across src
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: RETAINED as archive record only (see retention note); live data in outcomeCatalog.json, owner outcomes module
- Survivor decision: outcomeCatalog survives; errorCatalog retained frozen, never imported
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #2381 as in file header
- Observation window: long-retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/server/catalog.deprecated.ts
- Successor: src/supra/suprareg/index.ts
- Equivalence: Barrel re-exported deprecated handler; @supra/reg barrel is the one surface (#7558), zero importers
- Consumed: platformApp registers catalog routes from @supra/reg
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; catalog data in D1
- Survivor decision: SupraReg barrel survives over server-local barrel
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7558 as in file header
- Observation window: zero importers at deprecation
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/server/routes/handlers/catalog.deprecated.ts
- Successor: src/supra/suprareg/api/catalogRoutes.ts
- Equivalence: v2 Hono/Zod/OpenAPI catalog routes registered in src/api/v2/platformApp.ts (#7558); no bridge/delegation route
- Consumed: registerCatalogRoutes(app) live in platformApp
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: catalog entries/definitions in D1 via CatalogService
- Survivor decision: v2 routes survive over legacy handler
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7558 as in file header
- Observation window: zero importers, census-pinned before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/services/researchStructureArms.deprecated.ts
- Successor: src/services/researchPipeline.ts
- Equivalence: Generic catalog-driven builder replaces ten hand-written arms; definitions in canonical JSON, vocabulary in SupraRes strategyVocabulary (#7543)
- Consumed: researchPipeline live with many src importers
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: structure definitions in canonical JSON/D1
- Survivor decision: catalog-driven builder survives over hand-written arms
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/shared/optionsStrategyVocabulary.deprecated.ts
- Successor: src/supra/suprares/core/strategyVocabulary.ts
- Equivalence: Vocabulary derived from canonical entries by buildOptionsStrategyVocabulary (#7543; header's src/shared/catalog home has since moved to SupraRes core)
- Consumed: strategyVocabulary consumed by researchPipeline et al.; tests/suprares_core_convergence_8007
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: canonical JSON definitions are source
- Survivor decision: derived vocabulary survives over hand-maintained vocabulary
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprares/assets/options/strategies/long_call.deprecated.json
- Successor: src/supra/suprares/assets/options/strategies/leaps_call.json
- Equivalence: Owner merge 2026-12-10: leaps_call survives long_call (DTE parameters), content merged, no alias map; tests/options_catalog_json_7542 pins pair
- Consumed: leaps_call.json among 73 canonical definitions seeded/served
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: definition content merged into leaps_call.json; loser id retired, retained archive record
- Survivor decision: leaps_call survives long_call (decided merge)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: deprecated tombstone before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprares/assets/options/strategies/short_put.deprecated.json
- Successor: src/supra/suprares/assets/options/strategies/cash_secured_put.json
- Equivalence: Owner merge 2026-12-10: cash_secured_put survives short_put (marginOrCollateral parameter), no alias map; tests/options_catalog_json_7542 pins pair
- Consumed: cash_secured_put.json among 73 canonical definitions
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: content merged into cash_secured_put.json; loser id retired
- Survivor decision: cash_secured_put survives short_put (decided merge)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: deprecated tombstone before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprares/migration/generator/generate-options-catalog.deprecated.ts
- Successor: src/supra/suprares/assets/options/strategies/leaps_call.json
- Equivalence: One-time slice-1 generator (#7542/#7543); its output, the 73 canonical JSON definitions, is the source now (marker names one representative; successor set is the whole strategies directory)
- Consumed: canonical JSON set seeded to D1 and served via catalog API
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: RETAINED as archive record only (see retention note); generated data lives in canonical JSON/D1
- Survivor decision: canonical JSON survives over generator; generator never re-run
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543/#7558 as in file header
- Observation window: one-time tool, deprecated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprasec/core/throttle/csrf.deprecated.ts
- Successor: src/api/v2/app.ts
- Equivalence: Hono built-in csrf middleware at Worker ingress createIngressApp (#7387); named differences: origin-based not double-submit token, application/json not checked by middleware (CORS preflight covers), csrf_token cookie no longer minted; tests/csrf_hono_ingress_7387 covers negative/safe/bearer/exempt/PUT-PATCH/no-mint
- Consumed: createIngressApp live ingress for v2+main routes; quota panel save regression case in successor test
- Zero callers: 1 test importer remained (tests/iaaa_csrf_3113.test.ts via @supra/sec alias) — archived path-mirrored in this PR, successor tests/csrf_hono_ingress_7387.test.ts; stale registry occupant in src/supra/suprasec/registry.ts removed in this PR; 0 production importers
- Data: no data; session cookie unchanged
- Survivor decision: framework middleware survives over custom gate (framework over custom)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7387 as in file header
- Observation window: deprecated 2026-12-08, successor live since, archived #8339; security code — approver gap named below
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/trading/options/strategies/catalog.deprecated.ts
- Successor: src/trading/options/strategies/catalogRuntime.ts
- Equivalence: Canonical JSON definitions loaded into D1 via CatalogService, served by catalog API, registry built by catalogRuntime (#7543)
- Consumed: catalogRuntime live registry builder; catalog API served
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: 73 canonical JSON definitions in SupraRes assets, seeded to D1
- Survivor decision: canonical JSON+D1 survives over hand-written registry
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/trading/setupCatalogOptionsFamilies.deprecated.ts
- Successor: src/supra/suprares/assets/options/strategies/call_debit_spread.json
- Equivalence: Family content lives in canonical entries' details.collections[] (defined_risk_spread/pmcc; marker names one representative entry, successor set is the strategies directory) (#7543)
- Consumed: canonical entries seeded/served; collections present in strategy JSON
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: collections data in canonical JSON/D1
- Survivor decision: canonical collections survive over setup-catalog families
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/workflows/startScheduledShardedChain.deprecated.ts
- Successor: src/workflows/runStockScreenViaEngine.ts
- Equivalence: Scheduled sharded chain on the one engine via submitStockScreenViaEngine (#4280); ScheduledTasksService submits through engine seam jobId=chainId
- Consumed: scheduledTasks.ts live caller of submitStockScreenViaEngine
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: run/ledger data in engine records, unchanged
- Survivor decision: one engine survives over bespoke chain start
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #4280 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/ScheduleRunLedgerPanel.deprecated.tsx
- Successor: src/client/WorkflowRunsPanel.tsx
- Equivalence: one ledger on Workflows (#7523, owner 2026-12-11); linkage (job/async/schedule/workflow, null as dash), family/trigger/reports filters, options Symbols/Actionable columns, OODA/Opportunity Hunt trigger buttons, masked account binding, documents columns and Details dialog all live in the successor. Test coverage migrated, not weakened: run_ledger_trigger_buttons_6157, run_ledger_filters_4262 (family/trigger), run_ledger_reports_fold_4262, run_ledger_newest_row_6926, run_ledger_options_columns_4332, account_binding_records_5102, schedule-3121-3605-ledger-links, schedule-3121-3650-ledger-undefined-jobid, schedule-3121-s2-parity, stock_copilot_sync_tools_3624, scheduler_copilot_surface_3122, typed_client_migration_7390. Named differences accepted: one row per run newest-first (no per-job collapse), no per-kind live counts on filter pills, filter selection refetches with family= instead of writing kind= to the URL, job click filters in place (Showing runs for) instead of run=<id> navigation (old address redirects to job=<id>).
- Consumed: WorkflowRunsPanel mounted in src/client/Chat.tsx (Workflows) and src/client/chat/SchedulerCopilotSurface.tsx; canonical GET /api/workflow-runs
- Zero callers: 0 src importers before archive; after test migration 0 importers/refs in src/tests/scripts/config/e2e except archive-path literals in census/evidence/tab-wiring pins; archived file imports/owns nothing live (archive excluded from build/tests)
- Data: none; run records unchanged in D1, read through canonical workflow-runs
- Survivor decision: WorkflowRunsPanel (one ledger) survives over the Schedules second ledger (owner #7523)
- Identical copy: yes — git rename, marker header lines only
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, deprecated #7523 (2026-12-11), archived #8371 (2026-12-23)
- Observation window: deprecated since 2026-12-11, successor live since #7523; archived 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

### Final 20 batch cutover records (#8142, 2026-12-23)

Archival record: archive/src/client/accountPanels.deprecated.css
- Successor: src/client/accountPanels.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 19 before = 19 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/accountPanels.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/agenticWalletPanel.deprecated.css
- Successor: src/client/agenticWalletPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 32 before = 32 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/agenticWalletPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/options/optionsResearch.deprecated.css
- Successor: src/client/options/optionsResearch.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 151 before = 151 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/options/optionsResearch.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/options/strategyDiscovery.deprecated.css
- Successor: src/client/options/strategyDiscovery.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 707 before = 707 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (12 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/options/strategyDiscovery.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/optionsResearch.deprecated.css
- Successor: src/client/optionsResearch.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 148 before = 148 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/optionsResearch.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/portfolioRiskPanel.deprecated.css
- Successor: src/client/portfolioRiskPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 46 before = 46 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/portfolioRiskPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/reports.deprecated.css
- Successor: src/client/reports.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 58 before = 58 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (5 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/reports.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/scannerPanel.deprecated.css
- Successor: src/client/scannerPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 79 before = 79 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/scannerPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/stockCopilotPanel.deprecated.css
- Successor: src/client/stockCopilotPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 13 before = 13 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (6 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/stockCopilotPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/styles.deprecated.css
- Successor: src/client/styles.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 1844 before = 1844 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (21 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/styles.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/workflowsHub.deprecated.css
- Successor: src/client/workflowsHub.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 147 before = 147 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/workflowsHub.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

AOP note (#8142 publish): canonical data/schema homes convert moved raw `throw new Error(` to cataloged `BusinessError` (extends Error, messages unchanged, Policy Gate m1) — the only body delta beyond the header in migrationRunner, migrations/index, d1Catalogue, doCatalogue, ormCatalogue, recreateRunner, remainderCatalogue; archived copies remain original + marker.

Archival record: archive/src/data/migrationRunner.deprecated.ts
- Successor: src/data/migrationRunner.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 151 before = 151 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (56 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/migrationRunner.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/migrations/index.deprecated.ts
- Successor: src/data/migrations/index.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 9 before = 9 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (146 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/migrations/index.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/d1Catalogue.deprecated.ts
- Successor: src/data/schemaComponent/d1Catalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 24 before = 24 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (5 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/d1Catalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/doCatalogue.deprecated.ts
- Successor: src/data/schemaComponent/doCatalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 25 before = 25 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/doCatalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/ormCatalogue.deprecated.ts
- Successor: src/data/schemaComponent/ormCatalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 16 before = 16 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/ormCatalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/recreatePlanner.deprecated.ts
- Successor: src/data/schemaComponent/recreatePlanner.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 20 before = 20 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (1 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/recreatePlanner.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/recreateRunner.deprecated.ts
- Successor: src/data/schemaComponent/recreateRunner.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 207 before = 207 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (2 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/recreateRunner.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/remainderCatalogue.deprecated.ts
- Successor: src/data/schemaComponent/remainderCatalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 26 before = 26 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (6 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/remainderCatalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts
- Successor: src/supra/supratik/adapters/orchestratorDelegation.ts (canonical live home, SupraTik 1 #8370 (COO); decisions #7215/#7614/#7615 remain tracked for the per-method successor cutovers, not blocking the canonical-home rename)
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 16 before = 16 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (5 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 49 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
