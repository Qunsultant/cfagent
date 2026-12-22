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

## Slice 5 (orchestrator/pipeline/workflows, stacked on slice 2 head d26ac4a37)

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
  Remaining .deprecated-named in src: 65 (slices 7-8; slice 7 archives
  2 screener workflow files -> 63).
- Census after slice 5: home 26 -> 46 files; `src/workflows/`
  84 -> 69; `src/agents/` 89 -> 83; `src/services/` 333 -> 332;
  archive/ 109 -> 111.
- Remains outside (not slice-5 SupraFlo-owned): product workflow
  semantics in `src/workflows/` (screen/options/research/saga/payment
  flows, 69 files incl. slice-3/4/7 targets), jobPipelineEngine and
  *PipelineJobs families in `src/services/` (slice 6 + engine slice),
  OrchestratorAgent + SupraTik/mesh/settings doors in
  `src/agents/orchestrator/` (COO/SupraTik, slice 7 DO census).
  Capability not done until slices 3/4/6/7/8 land and remains = 0.
- Runtime proof: tests/supraflo_home_slice5_7948.test.ts executes the
  moved pipeline executor on a real 4-stage job
  (feed->enrich->analyze->store): first run fails by name
  (slice5_injected_failure:analyze, executions 1/1/1/0), resume
  completes (executions 1/1/2/1, 4/4 stages completed, ledger record
  completed, brief restored) — expected equals actual. Moved
  workflow catalogue validates (7 families).
