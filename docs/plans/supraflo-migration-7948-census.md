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
