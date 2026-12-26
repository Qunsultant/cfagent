---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraFlo, SupraRes]
issue: "#6892"
adr: []
---

# Stock screener (stockscr) on SupraFlo R2 — the reference PR

Research-only note for the OODA D1 rebind (#6892). Verified 2026-12-03
against GitHub read-back (`pull_request_read`, `issue_read`) and the
read-only tree at `~/workspace/ooda-conformance-tree` (main HEAD `0db6575`).
No repo changes, no issues, no PRs.

## 1. The reference PR — verified by read-back

- **PR #6894 — `feat(workflow): remove workflow-resident agent calls (#6699)`**
- **Merged:** 2026-11-30T10:06:10Z (10:06 EST), `merged: true`, `state: closed`
- **Author lane:** CAIO-quns (PR body signed "Agent #CAIO-quns"; labels
  `lane:caio-quns`, `auto-merge`; filed by user `OpenAIMP`)
- **Size:** +3,862 / −746, **54 files changed**
- **Closes:** issue #6699 ("workflows must not call agents unless the stage
  is an agent", sub-issue of epic #4437). Supersedes unmerged #6893.
  Its body states: "`#6892` is blocked by this PR's workflow-deps surface"
  and "`#6892` is blocked by this PR for the workflow research-deps surface".
- **Why this is the one:** issue #6797 (SupraFlo R2 parity slice A2 —
  "Pipeline-composed step families onto R2 — options screen, options
  chain, screener steps", status verified 2026-12-01 from code on main)
  records: "The convergence landed via the CAIO lane — issue #6699 …
  closed by PR #6894, merged 2026-11-30 10:06 EST … Options screen,
  options chain, generic screener steps — DONE on R2. … Bespoke screener
  steps … DONE on R2 via #6699."

### Companion PR (dispatch, not the rebind — read it second)

- **PR #6852 — `feat(supraflo): widen scheduled-pipeline dispatch to R2,
  control plane off the DO`** — merged 2026-11-29T22:03:53Z,
  `merged: true`, +3,286 / −1,283, 54 files, labels `lane:coo-spr9`,
  `lane:cto-mbshr`, `auto-merge`. Slice A1 (#6796). This is what makes
  non-feed pipeline jobs *dispatch* to R2 by default; #6894 is what makes
  their *stage bodies compute* there without a DO. Neither alone is the
  whole move.

### Ruled out (checked, not it)

- #6798 / PR #6982 — the A3 discrete-jobs move; for OODA it landed only
  the **dispatch seam**, not executable stages (see §3.5).
- #6702 — the feed job R2 move (#4171); feed only.
- #4780 — the options-chain move.
- #7109 — slice B (#6799), index-list refresh on the parameterized feed job.
- #6852 alone — dispatch widening without the stage-dep rebind.

## 2. Files changed in #6894 (full list, from PR read-back, 54 files)

New files marked `+`; the rest modified.

```
+ changelog.d/6699-workflow-residency-no-agent-calls.md
  src/agents/orchestrator/asyncJobs.ts
  src/agents/orchestrator/goalScreenDispatch.ts
  src/agents/orchestrator/reportDispatch.ts
  src/agents/scheduledTasksPipeline.ts
  src/agents/screener-agent.ts
+ src/data/d1DeliveryClaimsAdapter.ts
+ src/data/d1UserRequestQuotaAdapter.ts
  src/data/drizzleSchema.ts
  src/data/migrationRunner.ts
  src/data/schemaComponent/d1Catalogue.ts
  src/data/schemaComponent/dmlEntries.ts
  src/data/userRequestQuotaPorts.ts
  src/security/userRequestQuota.ts
  src/services/feedRunSettledObserverWiring.ts
+ src/services/followupChainServices.ts
  src/supra/supraflo/adapters/optionsChainPipelineJobs.ts
  src/services/optionsServeRecord.ts
  src/services/premiumQuota.ts
  src/services/scheduledReports.ts
  src/supra/supraflo/adapters/screenerPipelineJobs.ts
+ src/services/screenerStageServices.ts
  src/services/screeningDelivery.ts
  src/services/stockReportArtifacts.ts
  src/services/unifiedReportPipeline.ts
+ src/services/workflowScreenDelivery.ts
  src/workflows/jobPipelineWorkflow.ts
  src/workflows/manualOptionsResidency.ts
  src/workflows/optionsCanonicalLeg.ts
  src/supra/supraflo/adapters/researchWorkflowHost.ts
  src/supra/supraflo/adapters/researchWorkflowStageDeps.ts
  tests/catalogue_headers_5025.test.ts
  tests/d1_retry_policy_4930.test.ts
  tests/d1_unified_schedule_6503.test.ts
  tests/data_lifecycle_recreate_4383.test.ts
  tests/delivery_claims_door_4438.test.ts
  tests/dml_d1_catalogue_4384.test.ts
  tests/engine_unit_deadline_abort_6558.test.ts
  tests/generate_canonical_leg_3940.test.ts
  tests/neutrality_census_3525.test.ts
  tests/no_minting_elsewhere_5175.test.ts
  tests/options_canonical_leg_4060.test.ts
  tests/research_workflow_stage_inputs_6093.test.ts
  tests/schema_component_combined_expected_model.json
  tests/schema_component_d1_catalogue.test.ts
  tests/schema_component_d1_expected_model.json
  tests/schema_component_remainder_catalogue.test.ts
  tests/schema_equality_all_planes.test.ts
  tests/schema_equality_harness.ts
  tests/schema_recreate_runner.test.ts
  tests/schema_recreate_tenant_isolation.test.ts
  tests/single_pdf_path_s4.test.ts
  tests/trading_extraction_ledger.test.ts
+ tests/workflow_residency_no_agent_calls_6699.test.ts
```

## 3. The pattern #6894 established, precisely

### 3.1 The core move: same port interface, D1/R2 implementation

#6894 did **not** redesign the screener stages. It kept the exact
`ScreenerAgentPort` surface (the per-stage methods on the ScreenerAgent)
and supplied a second implementation of it that computes in the workflow
runtime over D1/R2 ports instead of the ScreenerAgent Durable Object:

- **New module `src/services/screenerStageServices.ts`** (784 lines,
  added by #6894): `createScreenerStageServices(env: Env):
  (userLogin: string) => ScreenerAgentPort`. It implements all stage
  bodies — feed, gather, analysis, store, serve, deliver, goal quota,
  goal artifacts — over the same service cores the agent's methods use.
  Its header states the residency differences explicitly, "named, never
  silent":
  - run state is **rebuilt per stage from the hand-off** (`ensureStageState`
    in the same file rebuilds the plan/task from the step input; the
    workflow journal is the durable state; **no DO state map**);
  - the scheduled-slot claim is a **D1 first-wins claim**;
  - the task ledger is the **D1 ledger** (#6072);
  - applied learnings read as `[]` with a named log
    (`screenerStageServices.learnings_skipped`) — the learnings table
    stayed DO-resident until the #6609 estate moves it (named skip, not
    a silent loss);
  - universe resolution runs the **D1-ports route bundle** (#4473);
  - store generates artifacts through the one generation module with
    **in-residency PDF** and writes **no DO LATEST/HISTORY caches**
    (canonical D1 is the read surface);
  - serve verifies artifact keys against **R2**;
  - the legacy goal dispatch refuses by name (goal composition on
    generic nodes is the production path, #6072–#6074).

### 3.2 The seam: `stagePortFor` — one resolver, fail-closed, no fallback

In `src/supra/supraflo/adapters/screenerPipelineJobs.ts` (#6894 made `agentFor`
optional on `ScreenerStepDeps` and added the optional `stageServices`
field, same `(userLogin) => ScreenerAgentPort` shape):

```ts
function stagePortFor(deps: ScreenerStepDeps, userLogin: string): ScreenerAgentPort {
  const port = deps.stageServices ?? deps.agentFor;
  if (!port) {
    throw new Error(
      "SCREENER_STAGE_PORT_MISSING: no screener stage port bound for this residency — workflow residency binds stageServices, DO residency binds agentFor (#6699)",
    );
  }
  return port(userLogin);
}
```

All 9 bespoke step handlers (`screener.feed/gather/analysis/goal/store/
serve/deliver` + `goal.quota` / `goal.artifacts`, at lines 1148, 1171,
1190, 1207, 1248, 1529, 1576, 1593, 1612) call `stagePortFor`. The rule:
**workflow residency binds `stageServices`, DO residency binds
`agentFor`; neither bound refuses by name; a step never falls back to
an unwired agent.** After #6894, `SCREENER_AGENT` / `screenerAgentStub` /
`getActiveLearnings` / `SCREENER_AGENT_UNBOUND` have **zero hits** in
`screenerPipelineJobs.ts` (per #6797 status).

### 3.3 The wiring: where the workflow residency binds it

`src/workflows/jobPipelineWorkflow.ts` — `createJobPipelineWorkflowDeps`
builds the workflow's deps once per workflow invocation:

- It requires `env.AGENT_DB` first (else `JobPipelineError
  "job_stores_unavailable"`), builds `stores =
  createJobPipelineStoresFromD1(db)`, and the D1 run recorder
  (`D1JobRunRecordStore`).
- The last argument of `createPipelineStepRegistry(...)` is
  `screenerStepDepsForWorkflow(env, feedDeps)` (line 480) — the
  workflow-resident screener deps. That function, in
  `src/supra/supraflo/adapters/screenerPipelineJobs.ts:2239`, is the mirror of
  `feedStepDepsForWorkflow`:

```ts
export function screenerStepDepsForWorkflow(env: Env, feedDeps: FeedStepDeps): ScreenerStepDeps {
  return {
    stageServices: createScreenerStageServices(env),
    ...createScreenerFeedDepsFactories(feedDeps, defaultBreakerRegistry().breakerFor("yahoo")),
    storeReport: buildWorkflowStoreService(env),
    deliverOutcome: buildWorkflowDeliverService(env),
    goalTaskLedgerFor: () => { /* D1 ScreenerTaskLedger via createD1ScreenerTaskStore(env.AGENT_DB); unbound = GOAL_TASK_LEDGER_NO_D1 */ },
    goalStockLegAnalyzedFor: /* createAnalyzedDatasetPorts(env); unbound = GOAL_STOCK_LEG_NO_ANALYZED_STORE */,
    goalOptionsLegDefineFor / goalOptionsLegScreenFor: /* createJobPipelineStoresFromD1(env.AGENT_DB); unbound = named refusal */,
  };
}
```

Quote/history deps for the screener steps are bound over the #3941
provider from the shared feed deps (#5823) — built once, shared by
feed and screener steps.

The generic steps were already D1 in this residency (same file's
comments): enrich/analyze/generate/deliver dataset stores are D1
(#3537/#3538/#3539); the generate canonical-report leg writes through
the env-only D1 store seam; deliver channel senders are env-built.

### 3.4 Which DO state was replaced by which D1 store/adapter/port

| DO state (before #6894) | D1/R2 replacement (in #6894) | Where |
|---|---|---|
| `ScreenerAgent` DO stub (`actorGateway.stub`, `SCREENER_AGENT` namespace) as the stage-body owner | `createScreenerStageServices(env)` implementing the same `ScreenerAgentPort` over D1/R2 ports | `src/services/screenerStageServices.ts` (new, 784 lines); bound via `stageServices` in `screenerStepDepsForWorkflow` |
| Orchestrator DO door `recordPipelineGenerateReport` (`actorGateway.stub<PipelineGenerateReportDoor>(env.ORCHESTRATOR_AGENT, SHARED_ORCHESTRATOR_INSTANCE)`) | Env-only canonical report persist: `recordPipelineGenerateReportFromEnv` over the D1 canonical store | `src/agents/orchestrator/reportDispatch.ts`; wired in `generateStepDepsForWorkflow` (`src/workflows/jobPipelineWorkflow.ts`) |
| Orchestrator DO delivery-claims door (`createDoorDeliverySuppressor` / `DeliveryClaimsDoor`) | D1 first-wins claims: `mas_delivery_claims` table, one `INSERT OR IGNORE` (`D1DeliveryClaims.claim`) | `src/data/d1DeliveryClaimsAdapter.ts` (new, 77 lines) + migration 0097; suppressor `createD1DeliverySuppressor` / `createWorkflowDeliveryClaimsSuppressor` in `src/services/workflowScreenDelivery.ts` (new, 452 lines) |
| Orchestrator DO user-request-quota counters | D1 quota ledger: `user_request_quota_charges` + `user_request_quota_overrides`, single conditional `INSERT … SELECT` so the window limit holds under concurrency without a DO thread; same tables/idempotency PK as the DO adapter | `src/data/d1UserRequestQuotaAdapter.ts` (new, 195 lines) + migration 0097; `src/security/userRequestQuota.ts`, `src/data/userRequestQuotaPorts.ts` |
| Orchestrator DO doors in the followup chain (`asyncJobs.ts`, −502 lines) | Residency-neutral services over D1 claims / R2 artifacts: `runFollowupDeliver`, `runFollowupNotify`, `runFollowupReport`, `recordKeylessOptionsServeWith` | `src/services/followupChainServices.ts` (new, 612 lines) |
| Orchestrator DO store/deliver doors (`buildDeliverDoor`) | Workflow store/deliver services | `createWorkflowScreenStoreService` / `createWorkflowScreenDeliverService` in `src/services/workflowScreenDelivery.ts`; `buildWorkflowDeliverService` replaces `buildDeliverDoor` in `jobPipelineWorkflow.ts` |
| Feed settle observer via DO | Folds outcomes through the D1 run-ledger adapter | `src/services/feedRunSettledObserverWiring.ts` |
| DO `mas_async_jobs` rows as a second ledger | **Not written from workflow residency** (retiring that queue-row ledger is #5963, evaluated in #5769 — out of scope) | PR body, Out of scope |
| Schema for all of the above | **Migration 0097** `MIGRATION_0097_WORKFLOW_CLAIMS_AND_QUOTA` (`0097_workflow_claims_and_quota`, 4 schema entries) | `src/data/migrationRunner.ts`, `src/data/drizzleSchema.ts` (`mas_delivery_claims`, `user_request_quota_charges`, `user_request_quota_overrides`), `src/data/schemaComponent/d1Catalogue.ts`, `dmlEntries.ts` |

Named boundaries #6894 deliberately left open (PR body, all visible,
none silent): applied learnings `[]` until #6609; screening-activity /
stage-transition records a named skip until `mas_screening_activity`
converges to D1 (#6008); stage-chain serve/deliver delays execute
immediately with a named delay-skipped record (#4280); quota windows
**restart from the D1 ledger at cutover — DO counters are not copied**
(owner no-copy rule, preserving the #2842 one-pool semantics).

### 3.5 How the dispatch chooses the R2 branch (companion PR #6852)

`src/services/pipelineJobResidency.ts` (#6852, slice A1 #6796):

```ts
export function resolvePipelineJobResidency(env): PipelineJobResidency {
  const raw = env?.["PIPELINE_JOB_RESIDENCY"];
  if (raw === undefined || raw === null || raw === "") return "workflow"; // R2, default
  // "workflow" | "host" | "in-memory", else throw by name
}
```

`dispatchScheduledPipelineJob` (`src/agents/scheduledTasksPipeline.ts:1294`,
widened by #6852) resolves `PIPELINE_JOB_RESIDENCY` and, on the default,
starts a `JobPipelineWorkflow` instance (R2) over the same D1 stores the
host control reads. Feed keeps its own selector (`FEED_JOB_RESIDENCY`,
#4171/#6715) and never falls back to `PIPELINE_`. #6852 also moved the
control plane off the ScheduledAgent DO: new Worker-side dispatcher
`src/agents/pipelineDispatcher.ts` (`getPipelineDispatcher(env)` — a
Worker-side context, no `agentCtx`, no DO storage; 38 DO methods became
1-line delegations) and new tick `src/services/pipelineTick.ts`
(`fireDuePipelineSchedules`, wired into `runTickEntryPoint`, Worker
`*/30` cron). The four completion hand-offs call the widened dispatch
instead of `control.runJob`.

### 3.6 The done test — what proved it runs on R2

**Conformance pin `tests/workflow_residency_no_agent_calls_6699.test.ts`**
(added by #6894, 337 lines, 15 tests). Two proofs, stated in its header:

1. **Source conformance:** no workflow-resident builder (the nine family
   slots `createJobPipelineWorkflowDeps` composes into
   `createPipelineStepRegistry`, plus the workflow-only modules those
   builders reach) wires an agent stub — no `actorGateway.stub`, no
   namespace `idFromName`/`get`, no orchestrator/screener door builders.
2. **Runtime:** the workflow deps build and their wired seams (claims
   suppressor, screener stage services, canonical record, store/deliver
   services, research refusal) execute against a **D1 double with every
   agent namespace poisoned** — any stub touch throws
   `POISONED_NAMESPACE_TOUCHED: <name> was reached from workflow residency`.

**Red→green (PR body):** the pin was red before implementation
(**11 failed / 2 passed**, including `POISONED_NAMESPACE_TOUCHED:
ORCHESTRATOR_AGENT` from workflow residency) and green after. Tier 1
green on the PR head: TypeScript strict type check PASS, affected suites
20 files / 233 tests PASS (including the pin), pin suites 506/506 PASS,
changed-file lint clean, Policy Gate diff checks PASS.

**Limits of the proof (stated in the sources, not glossed over):**
#6797's status (2026-12-01) says "The code half of the done test is
MET. … Live per-family proof on R2 is still owed (no live run yet)."
#6852's body likewise lists "live per-family proof on R2 (verified
separately after this lands)" as out of scope. So the reference PR proves
*code* residency (no DO calls, D1-backed execution in tests); it does
not by itself prove a live production run on R2.

## 4. What applies to the OODA rebind (#6892) — and what does not

Context (verified on main HEAD `0db6575`): OODA's six stages
feed→enrich→analyze→generate→deliver→evaluate are registered in
`src/supra/supraflo/adapters/researchPipelineJobs.ts` (`ResearchStepDeps`:
`runFeedStage`, `runEnrichStage`, `runOodaAnalysis`, `runGenerateStage`,
`runDeliverStage`, `runEvaluateStage`). The in-process builder
`createAgentResearchStepDeps` (same file, #6040) turns the agent's own
handles into those deps: feed/enrich/evaluate call methods on the
per-login ResearchAgent (`requireStage(...).runFeedStage(...)` etc.,
refusing `research_stage_unavailable` when the agent is not configured);
analyze/generate/deliver all funnel through the one publish entry
`handles.runResearchAndPublish(trigger, userLogin, { runId, stage })`.
The workflow-resident deps, `createWorkflowResearchStepDeps` in
`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts`, **refuse every stage by
name** (`RESEARCH_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND`) — that refusal
is itself #6894's work (before #6894 those deps called the owning
Orchestrator DO, which bound the seams once: feed/enrich →
`OrchestratorAgent.runResearchStage`, analyze/generate/deliver →
`runResearchAndPublish(stage: …)`, evaluate →
`OrchestratorAgent.runResearchEvaluate`). The file header names the
DO-bound state: "research stores, config, history/universe bundles,
publish ledger, HITL confirmations — all DO-resident, no D1 adapters
yet". `requireStageInputs: true` is already on: analyze must consume
the engine-persisted feed + enrich outputs via `ctx.input`, never
re-fetch. The dispatch seam already exists (`researchWorkflowHost.ts`:
`researchWorkflowResidencyAvailable` = `JOB_PIPELINE_WORKFLOW` binding
+ `AGENT_DB`; `startResearchJobWorkflow` defines `research:<runId>` and
starts one managed instance) — a dispatched run today creates the
instance and then fails at the analyze stage (feed/enrich are noop
steps in the spec, so the refusal first bites at analyze).

### 4.1 Applies directly (copy the shape, change the bodies)

- **Same port interface, D1/R2 implementation.** Build a
  `createResearchStageServices(env): (userLogin) => <ResearchStepDeps
  surface>` mirroring `createScreenerStageServices` — the six OODA stage
  bodies over D1/R2 ports, implementing the existing `ResearchStepDeps`
  interface (`src/supra/supraflo/adapters/researchPipelineJobs.ts:86`) unchanged, so the
  shared registry, the step handlers, and the sync path need no redesign.
  This is the single biggest transferable lesson: the rebind is a new
  *implementation* of an existing deps interface, not a new pipeline.
- **One resolver, fail-closed, no fallback.** Mirror `stagePortFor`:
  workflow residency binds the new research stage services; the DO path
  keeps binding `createAgentResearchStepDeps`; neither bound refuses by
  name (`RESEARCH_STAGE_PORT_MISSING`, in the style of
  `SCREENER_STAGE_PORT_MISSING`). The current blanket refusal in
  `createWorkflowResearchStepDeps` is exactly the placeholder this
  resolver replaces — stage by stage, as each D1 adapter lands.
- **One wiring function, mirror of `screenerStepDepsForWorkflow`.**
  A `researchStepDepsForWorkflow(env, …)` bound in
  `createJobPipelineWorkflowDeps` (`src/workflows/jobPipelineWorkflow.ts`,
  next to the `createWorkflowResearchStepDeps(env)` call at line 492),
  supplying the stage services plus the per-stage D1 ports (stores,
  config, publish ledger) with named refusals when a binding is absent
  (cf. `GOAL_TASK_LEDGER_NO_D1`, `GOAL_STOCK_LEG_NO_ANALYZED_STORE`).
- **Per-stage state rebuilt from the hand-off.** The screener pattern
  (`ensureStageState`: rebuild plan/task from the step input; the
  workflow journal is the durable state; no DO state map) is the answer
  to OODA's per-tenant DO state: each stage re-derives what it needs
  from `ctx.input` / the D1 stores instead of carrying a DO-side map.
  `requireStageInputs: true` already enforces the input side of this
  for analyze.
- **D1 first-wins claims for exactly-once guards.** The delivery-claims
  pattern (`mas_delivery_claims`, `INSERT OR IGNORE`, migration 0097)
  transfers to OODA's duplicate-suppression / scheduled-slot claims;
  the quota pattern (`user_request_quota_charges`, conditional
  `INSERT … SELECT`) transfers to any per-user research quota. New
  tables go through the same migration + D1-catalogue + census-pin
  route #6894 used (migrationRunner / drizzleSchema / d1Catalogue /
  dmlEntries + the schema test files it touched).
- **Named skips, never silent loss.** Where a DO-resident dependency
  cannot move yet (the screener precedent: learnings `[]` +
  `learnings_skipped` log; screening activity named skip until #6008;
  stage-chain delays executed immediately with a named record), OODA
  should do the same per dependency — and #6894's own list is the
  template for the rebind's boundary section.
- **The same done test.** A registry-wide pin in the style of
  `tests/workflow_residency_no_agent_calls_6699.test.ts`: (1) source
  conformance — no workflow-resident research builder wires an agent
  stub / namespace; (2) runtime — the research deps build and execute
  against a D1 double with every agent namespace poisoned. Red before
  (the current refusal throws, and any stub touch throws
  `POISONED_NAMESPACE_TOUCHED`), green after. Note the pin must be
  extended, not duplicated — one registry-wide pin covers both families.
- **Dispatch needs no new work.** #6852's `PIPELINE_JOB_RESIDENCY`
  (R2 default) and `dispatchScheduledPipelineJob` already cover
  non-feed families, and `researchWorkflowHost.ts` already dispatches
  `research:<runId>` durably. The rebind is a stage-deps change, not a
  dispatch change — exactly as #6894 was (it reused the existing
  workflow runtime, the identical step registry, and the D1 stores/run
  ledger; "no step porting").

### 4.2 Does NOT apply (genuine differences — do not force the pattern)

- **Analyze/generate/deliver are one publish leg, not three
  independent stage bodies.** In the sync path all three funnel through
  `runResearchAndPublish(trigger, userLogin, { runId, stage })`
  (`createAgentResearchStepDeps`, `src/supra/supraflo/adapters/researchPipelineJobs.ts`),
  an SDK agent-tool run owned by the ResearchAgent/Orchestrator. The
  screener had six separable port methods to re-implement one by one;
  OODA's analyze→generate→deliver is a single entry with a `stage`
  parameter and shared publish state. The rebind must either split
  that leg into three D1-backed stage bodies (the bigger job) or keep
  one D1-backed publish service behind the three deps — it cannot
  copy-paste the screener's per-method re-implementation. The
  `stage: "analyze" | "generate" | "deliver"` parameter and the
  `deferPublication` behaviour are part of the interface to preserve.
- **The deliver leg is bespoke Slack/email/webhook, not
  `deliver.apply`.** OODA delivery lives in
  `src/agents/orchestrator/researchPublish.ts` (gated Slack dispatch
  `#3177`, email with `createReportConfirmation`, outbound webhook via
  `OUTBOUND_WEBHOOK_URL`, held/confirmation bookkeeping) — it does not
  go through the generic `deliver.apply` + `resolveManualDelivery`
  path the screener's workflow deliver service uses. The SupraPub
  conformance question (use/enhance SupraPub vs. re-home the bespoke
  leg) has to be settled first; the screener's
  `buildWorkflowDeliverService` is not a drop-in for it. The publish
  ledger and HITL confirmations (`createReportConfirmation`) are among
  the DO-resident state named in `researchWorkflowStageDeps.ts` with no
  D1 adapters yet.
- **Run-id minting is non-standard and load-bearing.** Research runs
  still mint `rsr_<time>_<rand>` (`src/services/researchPipeline.ts`
  `newRunId`, now delegated to the #5175 one-id authority
  `mintRunId`); the research job id (`research:<runId>`), checkpoint
  keys, and generation ids embed the full research run id, and
  `executionTreeIds.ts` explicitly lists research as "NOT in this
  slice (legacy, pending #5175 migration)". The screener rebind did
  not have to touch minting. #6892 must decide: keep the legacy mint
  through the one authority (and keep `research:<runId>` as the job
  id), or migrate to the engine's `run:<time>-<counter>` — a decision
  with ledger/URL/checkpoint consumers, not a mechanical rename.
- **Feed/enrich are noop steps in the research spec, not real stages.**
  In the screener the feed stage does real work (universe, quotes) and
  was rebound in full. In OODA the spec's feed/enrich steps are
  placeholders whose outputs analyze consumes via `ctx.input`; the
  real feed/enrich work happens in `runFeedStage`/`runEnrichStage` on
  the agent (`src/services/researchPipeline.ts`). The rebind's feed and
  enrich bodies are therefore mostly "persist the hand-off / consume
  the hand-off", and the refusal first bites at analyze — the
  sequencing and the done test must reflect that (a green feed/enrich
  proves nothing until analyze computes).
- **SupraWho: the route voids the resolved `ExecutionContext`.**
  `handleScreenerResearchRoutes`
  (`src/server/routes/handlers/screenerResearch.ts:320/328`) receives
  the resolved `ExecutionContext` and voids it, carrying the legacy
  `ScreenerExecutionContext` instead. The screener rebind had no such
  carrier problem — its stages are keyed by `userLogin` alone. #6892
  (with #6998/#6739) must decide how the execution context travels
  into workflow residency; a `createResearchStageServices(env)` that
  only takes `userLogin` cannot carry it.
- **No live proof exists for either family.** #6894's done test is
  code-level (pin red→green + Tier 1 green); #6797 and #6852 both
  record live per-family proof on R2 as still owed. #6892 should not
  claim the screener as "live-proven on R2" — it is code-proven, and
  OODA's live proof will be the first live proof for either family.
- **R1 stays.** #6894 kept the DO residency as a supported path
  (`agentFor` still bound on the host; "R1 stays as a supported
  residency/fallback — not deleted", per #6797). #6892 should do the
  same: the refusal is replaced by a residency-selected binding, not
  by deleting the sync/DO path the manual route and MCP dispatch still
  use.

## 5. Sources

- PR #6894 read-back (`pull_request_read`, method `get`): title, body,
  `merged: true`, `merged_at: 2026-11-30T10:06:10Z`, labels, +3,862/−746,
  54 files. Files list: `pull_request_read`, method `get_files`,
  pages 1–2 (30 + 24 = 54, no duplicates).
- PR #6852 read-back (method `get`): title, `merged: true`,
  `merged_at: 2026-11-29T22:03:53Z`, labels, +3,286/−1,283, 54 files.
- Issue #6797 read-back (method `get`): status block naming #6894 as
  the A2 convergence, with file:line citations.
- Issue #6796 read-back (method `get`): A1 gap + done test.
- `docs/supra/supraflo-r2-parity.md` (on main): program #6783, slices
  A1 (#6796) / A2 (#6797) / A3 (#6798) / B (#6799) / C (#6800); "Feed
  jobs run on R2 by default (#4171, PR #6702)"; "no DO dependency"
  program rule.
- `docs/supra/supraflo.md` §6: stock screener (`screener`/`stockscr`)
  is the reference implementation.
- Code on main HEAD `0db6575` (read-only tree): the files cited in §3–§4
  (`screenerStageServices.ts`, `screenerPipelineJobs.ts`,
  `jobPipelineWorkflow.ts`, `researchWorkflowStageDeps.ts`,
  `researchWorkflowHost.ts`, `researchPipelineJobs.ts`,
  `researchPipeline.ts`, `researchPublish.ts`, `screenerResearch.ts`,
  `pipelineJobResidency.ts`, `d1DeliveryClaimsAdapter.ts`,
  `d1UserRequestQuotaAdapter.ts`, `migrationRunner.ts`,
  `workflow_residency_no_agent_calls_6699.test.ts`,
  `executionTreeIds.ts`).
- Note: GitHub search API rate-limited (403) partway through the search;
  identification rests on the direct PR/issue read-backs above, not on
  search ranking.
