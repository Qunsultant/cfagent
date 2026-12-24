---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraKno, SupraRes]
issue: null
adr: []
---

# RCA — Evaluate stage of OODA research run `research:mwu2akp6-1`

- **Scope:** evaluate stage only (stage 6 of 6, the last stage). RCA only — no fixes, no GitHub writes, no filing.
- **Run:** `research:mwu2akp6-1`, manual, OODA page, 2026-11-23 9:14:59 PM EST. Banner: "Done — canonical report stored (research:mwu2akp6-1 · engine/durable · 6 stages)." Outcome: 0 qualified / 0 watchlist / 14 rejected.
- **Observed evaluate row (OODA page):** evaluate — 0ms — 0/1 units — result `research:mwu2akp6-1:evaluate (0 evaluated)`, status `completed`.
- **Fresh main surveyed:** `d9ba14d395a8071ba060f2a5dfcd1bbc701456c1` (tarball fetched 2026-11-24 ~03:40 UTC; head verified via authenticated `list_commits` — same head as the generate and deliver RCAs, main has not moved since). All file:line citations are against this head.
- **Parent ruling:** fix stage by stage, RCA first, feed first, then enrich, analyze, generate, deliver, evaluate; #6354 and the rest of the sequence stay parked.
- **Shared findings reused, not re-derived:** the feed RCA (`~/workspace/ooda-followups/rca-feed-stage.md`), enrich RCA (`rca-enrich-stage.md`), analyze RCA (`rca-analyze-stage.md`), generate RCA (`rca-generate-stage.md`), and deliver RCA (`rca-deliver-stage.md`) already map the ledger read path — the OODA page reads `readResearchStages` over the per-login orchestrator DO SQLite; the ledger dialog reads only `body.stages` from `mas_reports`, which research bodies don't carry by design (#6369); the engine-stage join reads the wrong database, ScheduledAgent SQLite vs per-login OrchestratorAgent SQLite — the same two-database mismatch as the replay 404 (#6398); `stagesFromEngineViews` drops the descriptor. The feed fix issue is now #6416 (new sub-issue under #5109, filed per the user's 2026-11-23 decision instead of extending #6369). The envelope mismatch is established: analyze returns the publish envelope, not the report, and the unwrap defect is pending a user decision (new sub-issue under #5109 vs fold into #6416). This RCA cites those findings and focuses on what is evaluate-specific.
- **Headline finding (new, §1):** the evaluate stage never ran its work — not because its input was wrong-shaped (as with generate/deliver) but because its dep is unwired on every production dispatch path. The handler treats a missing dep as "nothing to evaluate" and returns a null output in 0ms, silently. So "(0 evaluated)" means "evaluate never ran", not "evaluate ran and found nothing". And the descriptor cannot distinguish the two: a wired evaluate on this 0-idea run would read identically "(0 evaluated)" — only the stage artifact (null vs an evaluation object) and the `research_evaluations` row can tell them apart.

## 1. What happened in evaluate during `research:mwu2akp6-1`

### 1.1 The handler — independent, and dep-optional by design

The six stages are siblings under one `research` wrapper node (`src/supra/supraflo/core/jobDefinitionCatalog.ts:323-347`): root → `research` (`noop`) → `[feed, enrich, analyze, generate, deliver, evaluate]`; evaluate is child index 5 (nodePath `0/5`). In the sequential branch the engine passes each sibling the previous sibling's composed output as its `input` (`src/services/jobPipelineEngine.ts:3484`), and each node persists its own composed output to `<keyPart(ownPath)>/stage-output` (`:3445`).

Evaluate is independent of that chain: its handler never reads `ctx.input` — confirmed from evaluate's side, as the generate RCA predicted (`rca-generate-stage.md` §1.6). The handler (`src/supra/supraflo/adapters/researchPipelineJobs.ts:329-367`):

```ts
registry.register(EVALUATE_APPLY_STEP, async (ctx) => {
  const params = (ctx.params ?? {}) as { runId?: string; userLogin?: string; brokerId?: string; mode?: string; };
  const runId = params.runId || ctx.jobId.replace(/^research:/, "");
  const userLogin = params.userLogin || "";
  if (!userLogin) {
    throw new Error(codedMessage("FAILURE_RESEARCH_OWNER_MISSING"));
  }
  try {
    const evaluation = deps.runEvaluateStage
      ? await deps.runEvaluateStage({ runId, userLogin, evaluationStore: deps.evaluationStore })
      : null;
    if (evaluation && deps.evaluationStore) {
      deps.evaluationStore.saveEvaluation(runId, JSON.stringify(evaluation));
    }
    return {
      output: evaluation,
      descriptor: `${researchArtifactKey(runId, "evaluate")} (${evaluation ? evaluation.aggregates.evaluated : 0} evaluated)`,
    };
  } catch (err) {
    structuredLog.error("researchPipelineJobs.evaluate_apply_failed", { jobId: ctx.jobId, runId, error: ... });
    throw new Error(codedMessage("FAILURE_RESEARCH_EVALUATE_FAILED"));
  }
});
```

Three properties matter, all different from generate/deliver:

- **No guard, no `not_configured`.** Unlike feed/enrich/generate/deliver, which return a `{ stage, runId, status: "not_configured" }` output when unwired or mis-input, evaluate has no no-op output. A missing dep yields `evaluation = null` and the handler returns `{ output: null, descriptor: "... (0 evaluated)" }` with status `completed`. The absence is silent: no log line marks it, no structured event fires, no `stepStatus` is set (§2.3).
- **Missing owner throws, missing dep does not.** `!userLogin` throws `FAILURE_RESEARCH_OWNER_MISSING` and fails the stage. A missing `runEvaluateStage` dep is treated as a legitimate "nothing to evaluate". The dep is optional in the type (`runEvaluateStage?:`, `researchPipelineJobs.ts:137-142`, docstring: "Execute the §9 outcome evaluation pass for a run or due runs"). For this run `userLogin` was present (post-#6355 params), so the handler proceeded to the dep check — and found no dep.
- **Errors fail the stage.** A throw inside `runEvaluateStage` is logged (`researchPipelineJobs.evaluate_apply_failed`) and rethrown as `FAILURE_RESEARCH_EVALUATE_FAILED`. Nothing threw this run, because nothing ran.

### 1.2 The dep is unwired on every production dispatch path

`runEvaluateStage` is wired in exactly two places in `src`, and neither is the dispatch that ran this run:

| Path | Wires `runEvaluateStage`? | Evidence |
|---|---|---|
| Manual OODA-page dispatch (`POST /research/run`) | **No** | `researchDeps` at `src/agents/routes/screenerResearch.ts:667-708` wires `runFeedStage`, `runEnrichStage`, `runGenerateStage`, `runDeliverStage` — and `execute` for analyze. No `runEvaluateStage`, no `evaluationStore`. |
| Scheduled tick dispatch | **No** | `researchDeps` at `screenerResearch.ts:871-912` — same four deps, no evaluate dep. |
| Mesh/A2A door (`runAgentComposedResearchViaDoor`) | **No (wires none itself)** | `src/agents/orchestrator/meshResearchDoor.ts:94-113` forwards caller-supplied `input.researchDeps`; no in-repo caller supplies `runEvaluateStage`, and the door wires none itself. |
| MCP `run_research_job` door | **No** | `src/mcps/openaimp/researchJobCommands.ts:120-138` passes no `researchDeps` at all; its `execute` is the stub returning `{ dispatched: true }`. The whole dispatch is fake there, so evaluate wiring is moot until that door is real. |
| ScheduledAgent residency controls (sync host + workflow-shard mirror) | **No** | `src/agents/scheduledTasksPipeline.ts:578,878` call `createDefaultResearchStepDeps()` with no overrides — `runEvaluateStage` is included only when an override provides it (`researchPipelineJobs.ts:394`). The mirror control "only mirrors the definition; the steps never execute here" in any case. |
| MCP `define_pipeline_chain` control | **No** | `researchJobCommands.ts:212`, same bare `createDefaultResearchStepDeps()`. |
| Workflow residency deps | **Yes** | `src/supra/supraflo/adapters/researchWorkflowStageDeps.ts:120-121`: `runEvaluateStage` → `door().runResearchEvaluate(...)` → `OrchestratorAgent.runResearchEvaluate` (`src/agents/orchestrator.ts:1039`) → `agent.evaluateRun(...)`. The residency has no production caller. |
| Per-stage control (`executeResearchStageControl`) | **Yes** | `screenerResearch.ts:791-796`: `runEvaluateStage` → `agent.evaluateRun(evalCtx.runId, evalCtx.userLogin)` (returns `null` when the agent has no `evaluateRun`). This is the dep the OODA page's per-stage Re-run button uses (§1.7). |

So for `research:mwu2akp6-1`, `deps.runEvaluateStage` was `undefined` and `deps.evaluationStore` was `undefined`. The handler returned `output: null`, descriptor `(0 evaluated)`, in 0ms. The evaluate stage did not fail, did not refuse, and did not evaluate — it did nothing, and its nothing is indistinguishable in the row from a real empty evaluation (§1.3).

### 1.3 What evaluate would have done if wired — a real but empty evaluation

The dep, where wired, is `ResearchAgent.evaluateRun(runId, userLogin)` (`src/agents/research-agent.ts:1249-…`):

1. Reads the run's report JSON from the ResearchAgent's `research_runs` row (`runs.getReportJsonValue(runId)`); if it is not a string, returns `null`. For this run the report exists — `persistRun` stored it (`research-agent.ts:1469-1495`) — so this step would have succeeded.
2. Builds `StoredIdeaRecord[]` from `report.ideas`. For this run, `ideas = []` → zero idea records.
3. Resolves history/universe deps (degrading to undefined on failure, never throwing), builds the provider, loads config, and calls `runResearchEvaluation({ provider }, ideas, runId, config)` (`src/services/researchPipeline.ts:1572`).
4. Inserts the evaluation into `research_evaluations` (`insertEvaluation`, `research-agent.ts:1327-1332`), meters a `research_evaluation` usage event (best-effort), and projects thesis-realization to D1 telemetry (#1742, best-effort, failure-isolated, idempotent by outcome id).

`runResearchEvaluation` evaluates each idea against later prices: a fresh quote per idea (unavailable → `dataQualityFailures++`, null scores), an invalidation heuristic (eval spot outside the breakeven band ±2%), an intrinsic P&L estimate (legs' intrinsic value at eval spot minus opening cost; null when no legs), and a direction score (`scoreDirection`, `researchPipeline.ts:1688`: bullish → eval spot > entry spot; bearish → <; non-directional → null). Aggregates: `evaluated`, `invalidated`, `avgPnlPerUnit`, `dataQualityFailures`, `directionAccuracy` (`ResearchEvaluation`, `researchPipeline.ts:1547-1566`).

With zero ideas the loop body never runs and no provider call happens. The result would have been a real, empty evaluation:

```ts
{ runId: "mwu2akp6-1", evaluatedAt: "<now>", rulesVersion: "1.0.0", ideas: [],
  aggregates: { evaluated: 0, invalidated: 0, avgPnlPerUnit: null, dataQualityFailures: 0, directionAccuracy: null },
  note: "Evaluated under rules 1.0.0; original records unmodified." }
```

**The descriptor would have read identically "(0 evaluated)".** The wired and unwired cases differ only in the artifact (an evaluation object vs `null`) and in the `research_evaluations` row (present vs absent). Any verification of the fix that reads only the stage row cannot tell them apart — it must read the artifact and the row (§4).

### 1.4 What evaluate evaluates — this run's ideas, not the run

Evaluate is the §9 outcome-evaluation pass: it scores **this run's published ideas** against later prices. It does not evaluate the run's process, the rejected symbols, the report quality, or the feed/enrich/analyze work. Its inputs are the stored idea records (symbol, structure, legs, economics, thesis, invalidation, entry spot, quote timestamp, rules version, outlook) and a fresh quote per idea. Its outputs are per-idea invalidation / P&L-estimate / direction-correctness and the aggregates.

**The #6373 criteria question, answered from the code.** The scoring dimensions are hard-coded in `runResearchEvaluation` (invalidation heuristic, intrinsic P&L estimate, direction score) plus the five aggregates. A repo-wide grep finds no "criteria" list in any research evaluation code path — there is no externalized criteria file the stage reads. The "38 evaluate criteria, 0 effectively externalized" from #6373 is an issue-level survey count, not a code artifact. It does not change this run's evaluate row: the stage never ran, and when it runs it scores the fixed dimensions above. Externalizing the criteria is a separate design question (#6373's), not this RCA's.

**The calibration loop — what evaluate is for.** Evaluate's output is consumed not by the next stage of this run but by a **future** run's analyze: `runResearch` reads the track record once at run start (`research-agent.ts:758-763`, `getTrackRecord()` at `:1222`, best-effort — failure means the pipeline runs without feedback) and passes it as `deps.trackRecord`; the pipeline builds `evaluationFeedback` (`researchPipeline.ts:951-977`): per-family evaluated counts, win rates, avg R-multiples, and whether each family records a per-family direction accuracy. Reordering applies only when a family has a recorded direction accuracy AND ≥ 10 evaluated ideas (`MIN_EVALUATED_FOR_ORDERING = 10`, `:947`). For this run, `evaluationFeedback.evaluated === 0` and the statement read: "No evaluated ideas are recorded yet, so no structure was reordered on history: the loop has nothing to feed back." (analyze RCA §2.1 table). The loop is currently empty — no evaluated ideas exist on record for this tenant. Evaluate is the only stage whose output feeds a future run rather than the next stage of its own run — and it is the only stage that has never produced a record.

### 1.5 How the 0ms was spent — nothing, synchronously

The 0ms is a synchronous early return, not a skip — the same millisecond-resolution signature as generate/deliver (generate RCA §1.3): the engine's duration is `Math.max(0, Date.parse(endedAt) - Date.parse(startedAt))` (`src/services/jobPipelineEngine.ts:843`), and start/end fell in the same millisecond. The step **did execute**: a unit exists, its status is `completed`, and a terminal row was written. A never-run stage would have no terminal row and the OODA read would render it `"pending"` (`readResearchStages` docs, `src/workflows/researchScreenEngine.ts:494-…`).

But unlike generate/deliver, evaluate's 0ms carries **no machine-readable signature**. Generate/deliver return `{ stage, runId, status: "not_configured" }`, and the OODA read surfaces that as `stepStatus: "not_configured"` on the row. Evaluate returns `output: null`, and `readStageOutputStatus` (`researchScreenEngine.ts:472-483`) returns `null` for a null output (`output && typeof output === "object"` fails) — so evaluate's `stepStatus` is null. The data cannot distinguish this 0ms from a healthy instant completion either. Across the six stages there are now two different 0ms meanings with two different data signatures: generate/deliver = `stepStatus: "not_configured"` (visible in the data, invisible on every surface); evaluate = no signal at all.

**Correction recorded (deliver RCA's open question, answered):** the deliver RCA (§2.3) asked whether evaluate's row also carries a non-null `stepStatus`. It does not. Generate and deliver remain the only two stages whose rows carry `stepStatus: "not_configured"`; evaluate joins feed, enrich, and analyze with `stepStatus: null`.

**Fix 2 bounds (for the record):** evaluate's per-stage timeout is 600,000ms (the engine default) and its retry bucket is `"report"` (`src/config/researchJobConfig.ts:161,178`). `timed_out` is never retried at the engine level. A per-stage retry of evaluate would call `evaluateRun` again — and `insertEvaluation` is a plain `INSERT` with no dedup by run id (`src/data/doSqliteResearchStoreAdapter.ts:164-172`), so a retry would insert a **second** evaluation row for the same run (different `eval_` id). The track record tolerates this ("when a run was evaluated more than once, the LATEST evaluation wins", `src/services/researchTrackRecord.ts:1-11`), but row counts double. A retry-idempotency question for the fix, not for this RCA to decide.

### 1.6 The other live paths that could still evaluate this run

The engine stage is not the only way this run gets evaluated. Three paths are live today, and none of them writes to the engine stage artifact:

- **Per-stage Re-run from the OODA page.** The stage-control deps wire `runEvaluateStage` (`screenerResearch.ts:791-796`), and `executeResearchStageControl` (`researchScreenEngine.ts:650-…`) builds its control with `...input.researchDeps`, so a Re-run of evaluate would call `agent.evaluateRun` for real. For this run it would produce the real empty evaluation of §1.3 (0 ideas, aggregates all zero/null) and insert the `research_evaluations` row. The stage row would then carry the evaluation artifact — but note the descriptor would still read "(0 evaluated)".
- **POST /research/evaluate.** A direct manual endpoint (`screenerResearch.ts:1625-1640`): `{ runId }` → `agent.evaluateRun(body.runId, userLogin)` → `{ evaluation }`. Available immediately, outside the engine.
- **The scheduled tick's due-run pass.** After each scheduled dispatch, the tick calls `agent.evaluateDueRuns(userLogin)` (`screenerResearch.ts:922-933`; `#583 docx §9`: runs older than 24h with no evaluation row, best-effort, never fails the tick). `evaluateDueRuns` (`research-agent.ts:1427-1467`) selects via `selectRunsDueForEvaluation` (`researchPipeline.ts:1704-…`: `createdAt < now - minAgeMs`, no evaluation row yet, oldest first, cap 5) and calls `evaluateRun` per due run. `research:mwu2akp6-1` becomes due ~9:15 PM EST 2026-11-24; the first tick that can pick it up is the 11/25 21:00 UTC tick (the 11/24 tick fires while the run is only ~19h old).

**The disconnect:** a due-run or manual evaluation lands in `research_evaluations` only. The engine stage row for this run would still read "(0 evaluated)" with a null artifact — the stage row and the evaluation record are disconnected stores with no join. A reader who finds the evaluation row later cannot tell from the stage row that it exists, and a reader of the stage row cannot find the evaluation. The surfacing spec (§3.2) must join them at read time.

### 1.7 Errors/warnings recorded

None surfaced on the step (status `completed`). The dep-absent path is silent by design — no log line marks it, no structured event fires, no warn is emitted. The only signals are the artifact's null (§2.1) and the absent `research_evaluations` row (§2.5), neither of which any surface renders today. Note the failure modes that did *not* occur: a missing owner would have thrown `FAILURE_RESEARCH_OWNER_MISSING` and failed the stage; a throw inside `evaluateRun` would have been logged as `researchPipelineJobs.evaluate_apply_failed` and rethrown as `FAILURE_RESEARCH_EVALUATE_FAILED`. Neither happened, because the stage never reached its work. Also note `evaluateRun`'s own silent nulls: a missing report JSON or an unresolvable login returns `null` (not an error) — so even wired, a missing report would produce the same "(0 evaluated)" null-artifact row as the unwired case.

## 2. What evaluate records, field by field

Five stores touch this run. The evaluate facts each carries — and drops. The store map itself (locations, engines, D1-mirror absence) is the feed RCA's §2; this section gives only the evaluate-specific contents.

### 2.1 Stage-output artifact (the durable evaluate record)

- **Where:** the engine writes the step handler's `output` to `<keyPart(0/5)>/stage-output` under the run id (`src/services/jobPipelineEngine.ts:3445`; `executeUnit` returns `executed.output`, `:3595-3639`), DO-SQLite-backed in the **per-login OrchestratorAgent DO SQLite** (feed RCA §2.1). The write is `current ?? null` — so a null output is still written.
- **What it carries for this run** — JSON `null`. Exactly one value: the absence of an evaluation. The artifact exists and holds `null`.
- **What it would carry post-fix** — the `ResearchEvaluation` object (§1.3): `runId`, `evaluatedAt`, `rulesVersion`, `ideas: []`, `aggregates: { evaluated: 0, invalidated: 0, avgPnlPerUnit: null, dataQualityFailures: 0, directionAccuracy: null }`, `note`.
- **What it drops:** the *why* of the null. Three states collapse into one null artifact: (a) dep unwired (this run), (b) dep wired but the report JSON missing (`evaluateRun` returns null), (c) dep wired and the report carried 0 ideas (a real empty evaluation is an object, not null — so (c) is actually distinguishable in the artifact; (a) and (b) are not). A reader of the artifact alone cannot distinguish "dep unwired" from "report missing" — the distinction requires the dispatch deps (code) or the `research_runs` row (does the report exist? for this run, yes — so (a) is the finding, by elimination).

### 2.2 Checkpoint (engine instance record)

- **Where:** `stage_checkpoint_json` on the job instance row, same per-login orchestrator SQLite (feed RCA §2.2).
- **What it carries for evaluate:** stage kind, `startedAt` / `endedAt` (same millisecond), `durationMs` (**0**), unit list (1 unit, attempt, status), `resultRef` = the descriptor string `research:mwu2akp6-1:evaluate (0 evaluated)`. The OODA page's live view reads this (`readResearchStages`, `researchScreenEngine.ts:494-620`).
- **What it drops:** everything in §2.1 except the descriptor string — including the fact that the descriptor's count is ambiguous three ways (§1.3, §1.7). The checkpoint is gone after settlement in the general case; the persisted terminal rows (§2.3) are the fallback.

### 2.3 Stage events (terminal rows)

- **Where:** `job_stage_events` in the per-login orchestrator DO SQLite, written by the engine at settlement (feed RCA §2.3).
- **What the evaluate row carries:** `stage_status: "completed"`, `duration_ms: 0`, `result_ref: "research:mwu2akp6-1:evaluate (0 evaluated)"`, `unit_count: 1`, `failed_unit_count: 0`, timestamps, definition version.
- **D1 mirror: ABSENT for this run** — same as feed/enrich/analyze/generate/deliver (feed RCA §2.3): the dispatch passes no `stageEventsMirror` (#6388).
- **`stepStatus` is null — the signal that does not exist.** `readStageOutputStatus` returns the artifact output's `status` field, and a null output has none (§1.5). So evaluate's row carries no `stepStatus`, unlike generate/deliver (`"not_configured"`). The client never renders `stepStatus` anyway (zero hits in `src/client`, generate RCA §2.3) — but for evaluate there is nothing to render even if it did.

### 2.4 Canonical `mas_reports` body (the report) — ABSENT for this run, and evaluate's output would never be in it

- **Where it would be:** the full `ResearchReport` spread into the canonical body (`src/workflows/researchCanonicalLeg.ts:63-74`), stored by `storeReportAtGeneration` (`src/agents/orchestrator/researchPublish.ts:143-147`).
- **For `research:mwu2akp6-1`, there is no canonical body** — written only by `generateAndStoreResearchReport`, which runs only (a) in the analyze leg when `stage !== "analyze"` or (b) in the generate stage, which took `not_configured` (generate RCA §1.5, §2.4). The ledger's report-only path has nothing to attach for this run even if the family filter were fixed.
- **Evaluate-specific:** the report body carries `evaluationFeedback` — the track-record read *into* analyze (`researchPipeline.ts:951-977`, `finishReport` `:1451`), not this run's own evaluation. For this run that field reads `evaluated: 0` with the statement "No evaluated ideas are recorded yet, so no structure was reordered on history: the loop has nothing to feed back." The report never carries its own evaluation: the evaluation lives in `research_evaluations` (§2.5), and the report type has no evaluation field for its own run. Even post-fix, the canonical body would say "0 evaluated on record" — the evaluate stage's own output is not in the body it helps produce. (For this run the `evaluationFeedback` exists only in the analyze artifact's embedded report — the canonical body is absent.)
- **What it drops (when it exists):** `body.stages` — by design (feed RCA §2.4).

### 2.5 `research_evaluations` table (the real evaluate record store) — NO ROW for this run

- **Where:** `research_evaluations` (`id, run_id, evaluated_at, evaluation_json`) in the **ResearchAgent DO SQLite** (`src/data/doSqliteResearchStoreAdapter.ts:161-187`; ensured by `createResearchStorePorts`, `src/agents/research-agent.ts:316-320`), plus the D1 telemetry projection (#1742, best-effort, idempotent by outcome id) and the advisory usage event (`research_evaluation` category, `research-agent.ts:1335-1350`).
- **What it carries:** one row per evaluation (append-only snapshots; a run evaluated more than once gets multiple rows, latest wins in the track record, `researchTrackRecord.ts:1-11`). `listEvaluatedRunIds` returns every `run_id` in the table.
- **For this run: no row.** `evaluateRun` was never called in-engine, `evaluateDueRuns` has not fired for it (not yet 24h old), and no manual `/research/evaluate` call was made. The D1 telemetry projection and the usage event likewise never fired for this run.
- **What it drops:** the stage context — the table records the evaluation, not that it came from the engine's evaluate stage, a due-run pass, or a manual call. A later due-run evaluation of this run would be indistinguishable in this table from an in-engine one, except by `evaluatedAt` (days later, not run-time).

### 2.6 The `evaluationStore` port is dead — and wiring it would double-persist

- The `ResearchEvaluationStorePort` interface is declared (`src/workflows/researchDataPorts.ts:78-82`: `listRunReportJson`, `listEvaluationJson`, `getRunReportJson`, `saveEvaluation`) and `createResearchEvaluationStore` wraps a port (`:94-100`), but **no code in `src` constructs a port or calls `createResearchEvaluationStore`** (repo-wide grep: zero callers). The handler's save branch (`researchPipelineJobs.ts:349-351`, `if (evaluation && deps.evaluationStore) deps.evaluationStore.saveEvaluation(...)`) can therefore never fire in production — `deps.evaluationStore` is always `undefined` in every dispatch path surveyed.
- Persistence happens only inside `evaluateRun` itself (`insertEvaluation`, `research-agent.ts:1327-1332`). The store port is redundant with it: `insertEvaluation` is a plain `INSERT` with no dedup by run id (`doSqliteResearchStoreAdapter.ts:164-172`). If a fix wired BOTH `runEvaluateStage` and an `evaluationStore`, the same evaluation would be inserted twice (two rows, different `eval_` ids, same `run_id`). The minimal fix wires the dep only and leaves the store unwired — or removes the dead branch as a separate cleanup decision (§4.1).

### 2.7 What is NOT recorded anywhere (finding)

- **Why evaluate is 0.** Dep-unwired vs report-missing collapse into one null artifact and one descriptor (§2.1). The distinction requires code-reading (the deps) or the `research_runs` row (report present → dep-unwired, by elimination).
- **Any evaluation for this run.** No `research_evaluations` row, no D1 telemetry projection, no usage event (§2.5).
- **The calibration loop's emptiness as a run-scoped fact.** Only the report's `evaluationFeedback` statement says it ("No evaluated ideas are recorded yet…"), and the canonical body carrying it is absent for this run — it exists only in the analyze artifact's embedded report.
- **Per-idea evaluation detail.** It would live only in the evaluation object, which does not exist for this run. For a 0-idea run there is no per-idea detail to miss — but the *absence of any evaluation record* is itself unrecorded anywhere except by the null artifact.
- **The resolved venue** on this run's records (same as feed/enrich/analyze/generate/deliver, feed RCA §2.6) — evaluate needs no venue (it re-quotes symbols through the provider, but the venue is not stamped on the evaluation).

## 3. What the run ledger shows today vs what it should show

### 3.1 Today: nothing about evaluate — and the OODA page cannot tell the story either

The two shared misses apply unchanged (feed RCA §3.1): the Workflow Runs ledger row for `research:mwu2akp6-1` shows **nothing** for evaluate — the dialog renders "No stages recorded" (`src/client/WorkflowRunsPanel.tsx:774`) because the row's `stages` array is empty. (a) The report-only path never fires for research rows, and research bodies carry no `body.stages` by design. (b) The engine-stage join reads the ScheduledAgent DO SQLite while the evaluate checkpoint and terminal rows live in the per-login OrchestratorAgent DO SQLite.

**An evaluate-specific miss, the same shape as generate/deliver's but with less signal:** even the OODA page — the one surface that *does* show the six stages — cannot tell evaluate's story. Its evaluate row reads `completed · 0ms · 0/1 units · Result: research:mwu2akp6-1:evaluate (0 evaluated)`. The "(0 evaluated)" is the only visible hint, and it is ambiguous three ways (§1.3, §1.7): dep unwired, report missing, or zero ideas evaluated. There is no `stepStatus` to disambiguate it (null, §2.3) — generate/deliver at least carry `"not_configured"` in the data. A reader of the OODA page sees a completed 0ms stage and must already know the dep is unwired to understand it did nothing — and must already know the run carried 0 ideas to understand that a wired evaluate would have read the same.

### 3.2 What it should show — surfacing spec

For this run, the ledger's evaluate row should read (through the existing `WorkflowRunStage` shape — `stage / status / durationMs / detail / reason / error / input / output`, `workflowRuns.ts:445`):

- `stage: "evaluate"`, `status: "completed"`, `durationMs: 0`
- `detail`: `Evaluate — not run: no evaluate dep is wired on the dispatch path, so the stage returned no evaluation. This run's report carried 0 ideas, so a wired evaluation would also read (0 evaluated) — the difference is the record: no research_evaluations row exists for this run, and the stage artifact is null. The calibration loop has nothing to feed back: 0 evaluated ideas on record.`
- `output` (evidence object): `{ status: "dep_unwired", evaluated: 0, ideasInReport: 0, evaluationRowExists: false, evaluationId: null, trackRecordEvaluated: 0, note: "No evaluated ideas are recorded yet, so no structure was reordered on history." }`
- `reason`: `research_stage_evaluate_dep_missing: runEvaluateStage is not wired on the dispatch path (manual + scheduled route deps)` — the row must name the cause, not merely the count. `error`: null (this is a no-op, not a failure — the handler treats a missing dep as null, not an error; the stage did not error).
- The row should link to the canonical report for the track-record statement (`evaluationFeedback` — for this run, in the analyze artifact's embedded report, since no canonical body exists) and to the `research_evaluations` table (where the row would be) — the detail lives there; the ledger only needs to point at it, not duplicate it.

**Derivation rule (reuse-first):** the distinction lives in two reads the orchestrator-side read already has access to: the stage artifact (null vs an evaluation object) and the `research_evaluations` table (row present or absent for the run id). No new write, no schema change, no new store. The descriptor `"(0 evaluated)"` must **never** be presented as the evaluation count without the artifact check: it is identical in all three states (§1.3). The synthesis must say which state the run is in — dep unwired, report missing, or zero ideas evaluated — and must not invent an evaluation where none exists.

**Post-fix shape of the same row** (when the dep-wiring fix in §4 lands, evaluate runs for real):

- `stage: "evaluate"`, `status: "completed"`, `durationMs: <0 or small — a 0-idea evaluation is still instant>`
- `detail`: `Evaluate — 0 ideas evaluated (report carried 0 ideas); aggregates: evaluated 0, invalidated 0, avg P&L n/a, direction accuracy n/a; evaluation stored (<eval id>, <evaluatedAt>); track record still empty — 0 evaluated ideas on record.`
- `output`: `{ status: "evaluated", evaluated: 0, invalidated: 0, avgPnlPerUnit: null, dataQualityFailures: 0, directionAccuracy: null, evaluationId: "<eval id>", evaluatedAt: "<ts>", ideasInReport: 0, trackRecordEvaluated: 0 }`
- `reason` / `error`: null on a clean run. On a run WITH ideas, the detail carries the counts (`evaluated N, invalidated M, avg P&L $X, direction accuracy Y%, data-quality failures Z`) and the evidence object carries the same. On a stage failure (`FAILURE_RESEARCH_EVALUATE_FAILED`), `reason` must name the coded error — never a bare "failed".
- Note the verification trap: a 0-idea run's post-fix row looks identical to the pre-fix row in duration and descriptor. **The verification must read the artifact and the `research_evaluations` row, not the row's duration or descriptor** (§4.1).

The synthesis must handle **both** shapes (pre-fix null artifact and post-fix evaluation object), or land after the dep fix. The detail text differs; the read path does not.

**Dependency (a) — the shared ledger read-path fix, decided in the feed step:** new issue #6416 (route research job ids to the orchestrator-side stage read, project the descriptor into `detail`). This spec assumes #6416 lands as specified. If it lands differently, this spec changes as follows:

- If the routing lands via the **D1 mirror** (#6388) instead of the DO read: the evaluate detail **cannot be written at all, and what it would show is actively misleading**. The D1 stage-event mirror carries only terminal rows (status, duration, `result_ref`) — not artifacts, not the `research_evaluations` table — so the null-vs-evaluation distinction is unreachable, and the row would read `Evaluate — completed, 0ms, (0 evaluated)` with no story. That is worse than for feed/enrich (whose descriptors at least carry real counts) and worse than for generate/deliver (whose `stepStatus` at least names the no-op in the data): for evaluate, the descriptor is identical in all three states, so a D1-routed row presents "dep unwired" as "evaluated zero ideas". It should be recorded as a known limitation of a D1-routed fix, and the fix should not claim evaluate surfacing. For evaluate, a D1-routed fix is worthless without the artifact + evaluations-table read.
- If #6416's implementation instead extends `stagesFromEngineViews` with an artifact read (rather than routing to `readResearchStages`): the spec is unchanged in content — the projection still reads the evaluate artifact and the `research_evaluations` row — but the code location moves. The detail text is unchanged either way.

**Dependency (b) — the unwrap defect (new sub-issue under #5109 vs fold into #6416 — user decision pending): evaluate is UNCHANGED by the unwrap.** Evaluate never reads `ctx.input`, never reads the analyze artifact, and never reads the canonical body; it reads the report from `research_runs` (`persistRun`), which the unwrap does not touch. Post-unwrap, the surfacing spec is identical — the only difference is that the run around it now has a canonical body and a PDF, neither of which evaluate consumes. There is one adjacent effect, not a spec change: post-unwrap, runs that qualify ideas will actually HAVE ideas to evaluate, so the first wired evaluate on a qualifying run is where the empty-evaluation shape stops being the story and the counts start being real. The spec needs no unwrap-conditional branch.

**Venue naming:** same rule as feed/enrich/analyze/generate/deliver — the report does not name the venue for this run, so any venue in the detail must resolve the same default the provider used (`config/vocabulary.json` defaults via the existing resolver) and label it "(default)" — never present a re-derived default as a recorded selection. Evaluate's detail for this run names no venue (it did no venue-dependent work; the re-quote provider is venue-independent and the venue is not stamped on the evaluation).

## 4. Fix direction

Two fixes, different homes — concurring with the analyze, generate, and deliver RCAs §4, not re-deciding them. They must not be conflated: one is a pipeline/dispatch defect, the other is a ledger-read gap. Evaluate adds one seam the earlier RCAs did not name: the dep is missing, not mis-shaped.

### 4.1 THE DEFECT — wire `runEvaluateStage` on the dispatch: NEW sub-issue under #5109 (recommended)

- **What:** wire `runEvaluateStage` into the dispatch `researchDeps` on both route entry points — the manual run deps (`src/agents/routes/screenerResearch.ts:667-708`) and the scheduled-tick deps (`:871-912`) — in the same shape as the stage-control dep (`:791-796`): `async (evalCtx) => { const agent = ctx.getResearchAgent(evalCtx.userLogin); if (!agent?.evaluateRun) return null; return agent.evaluateRun(evalCtx.runId, evalCtx.userLogin); }`. The dispatch's `baseDeps` spreads `input.researchDeps` (`researchScreenEngine.ts:252-260`), so route-side wiring suffices — no change to the dispatch itself, no change to the handler (its dep-optional contract stays as is), no change to the residency deps (already wired, `researchWorkflowStageDeps.ts:120-121`).
- **Why it is its own issue, not part of #6416:** it is not a ledger question. It is a stage that never runs on any production dispatch path: no evaluation is ever produced in-engine, no `research_evaluations` row is ever written by a run, and the calibration loop (`evaluationFeedback`) is permanently empty — every analyze reads "No evaluated ideas are recorded yet". #6416 is the feed ledger-surfacing fix; this defect is the reason the evaluate stage the user is RCA-ing is 0ms with a null artifact. It is also the reason the #6355 live-verification criterion "analyze consuming persisted feed/enrich outputs with no second fetch" was the wrong shape of proof for the run as a whole: the consumption was real, but the downstream handoffs were broken — and evaluate was never even connected.
- **Also in scope for the same issue (same drift, same file area):** nothing else. The `requireStageInputs` drift belongs to the unwrap issue (analyze RCA §4.1); the `evaluationStore` question is answered here, not opened: do NOT wire `evaluationStore` — `evaluateRun` already persists via `insertEvaluation`, and wiring the store would double-insert (§2.6). Removing the dead `saveEvaluation` branch is a cleanup decision for the PR review, not a requirement of this fix. The MCP stub dispatch is out of scope: its `execute` returns `{ dispatched: true }` and no researchDeps exist there at all — evaluate wiring is moot until that door is real.
- **Files a fix PR would touch (no code changes now):**
  1. `src/agents/routes/screenerResearch.ts` — wire `runEvaluateStage` in the manual-run `researchDeps` and the scheduled-tick `researchDeps` (same shape as the stage-control dep). Two blocks, one review.
  2. Tests: pin the dispatch deps (manual + scheduled) include `runEvaluateStage` — a dep-presence pin, not a behavior pin; pin the wired path end to end in the existing research stage pin suites (a run with 0 ideas yields an evaluation object artifact + a `research_evaluations` row, descriptor still "(0 evaluated)"; a run with ideas yields the aggregates) — per gitops §7. Also pin the dep-absent behavior is NOT preserved as expected: the pin must assert the production deps carry the dep, so a future removal fails the test.
  3. Explicitly **not** touched: the step handler (its dep-optional contract stays — the stage-control path and tests rely on it); `evaluateRun` itself (correct given a report); the `evaluationStore` port (dead — do not wire, §2.6); `body.stages` synthesis (refused by design); the D1 mirror (#6388); the due-run pass (separate path, already works).
- **Verification for the fix PR:** a live manual OODA-page run, then: the evaluate artifact is an evaluation object (not null); a `research_evaluations` row exists for the run; the track record's evaluated count increments on the NEXT run's analyze (`evaluationFeedback.evaluated > 0` — the loop closes). **The duration and descriptor are NOT verification criteria for this fix** — a 0-idea run's post-fix row is 0ms with "(0 evaluated)", identical to the pre-fix row; only the artifact and the row prove the fix. A passing test alone does not verify this — live run + artifact/row read-back, or it does not count.
- **Ordering:** this fix lands independently of the unwrap — evaluate does not depend on it (dependency (b) is none). It can land before, after, or with the unwrap; there is no ordering constraint. One sequencing note: until the unwrap lands, most runs carry 0 ideas, so the first wired evaluates will all be empty evaluations — the verification must check the artifact/row, not the counts (§3.2, §4.1). (Note: the enrich fix ownership is also undecided — the enrich RCA recommended extending #6369, predating the user's #6416 choice; the analyze RCA recommends revisiting enrich to ride with #6416 too. The same question applies here: whether the evaluate *surfacing* rides with #6416 or its own issue is the user's call, separate from the dep-wiring defect issue, which is its own issue either way.)

### 4.2 THE SURFACING — the evaluate ledger row: extend #6416

- **What:** add the evaluate detail synthesis to #6416's read-path fix (same PR if #6416 has not landed, otherwise a follow-on change under #6416): in the ledger stage projection, synthesize the evaluate detail and evidence object from the stage artifact (null vs evaluation object) + the `research_evaluations` row presence, per §3.2 (handling both the pre-fix null artifact and the post-fix evaluation object). No route change beyond #6416's.
- **Why #6416 and not a new issue:** the user chose a new per-stage issue for feed (#6416) over extending #6369; the evaluate surfacing is the same read-path work with an evaluate-specific projection — it needs the orchestrator-side read #6416 establishes, and it adds one projection to it. A new sub-issue would duplicate #6416's read-path half. A #6355 follow-up issue would be the wrong home — #6355 fixed the stages running; this is the ledger read. (The alternative — folding the surfacing into the dep-wiring issue — is the user's call; this RCA recommends against it, because the wiring is a pipeline defect with its own verification, and the surfacing is read-path work that belongs with #6416's projection. But if the user folds them, the projection only ever needs the post-fix shape — and the dep-wiring verification already reads the artifact and the row.)
- **Why not #6369:** #6369 owns the ledger-no-stages gap generally, but the user has already moved the feed fix out of #6369 into #6416; evaluate surfacing follows the same home as feed.
- **What the surfacing must also carry (evaluate-specific, beyond #6416's descriptor half):** the artifact-null vs evaluation-object distinction, plus the `research_evaluations` row join. #6416's descriptor projection alone does nothing for evaluate in any shape: the descriptor is "(0 evaluated)" pre- and post-fix, wired and unwired. The projection must read the artifact and the evaluations table — and the client should render the distinction too: the OODA page's stage row currently shows no `stepStatus` and no `attempt` anywhere in `src/client`, and for evaluate there is no `stepStatus` to render in any case. Whether a client rendering of the evaluation state lands in this PR or in #6362's stage-control work is an implementation decision; the ledger row must not depend on it.
- **Verification:** a live manual OODA-page run, then the Workflow Runs ledger dialog for that run shows the evaluate row carrying duration + the detail naming the dep state (pre-fix) or the evaluation aggregates (post-fix); read-back of the stage artifact confirms the null-vs-object claim, and read-back of the `research_evaluations` table confirms the row claim; on the NEXT run, read-back of that run's report `evaluationFeedback` confirms the track-record count moved. A passing test alone does not verify this — live run + artifact/row read-back, or it does not count.

### 4.3 What this RCA does not own

- #6378 (stage-output viewer — the per-symbol drill-down complement; for evaluate, the artifact viewer is where the evaluation object would be inspected); #6370 (outcome/trigger join — why the row reads "skipped"); #6388 (D1 stage-event mirror); #6329 (delivery suppression — evaluate has no delivery interaction); #6381/#6399 (durable analyze turn / eviction re-entry); #6354 (the `quote_quality` vs `chain_failed` question); #6322 (the near-band hole); #6373 (outlook/evaluate criteria externalization — the 38 criteria are not read by the stage; externalizing them is a design question, not a ledger or wiring question); the banner over-claim ("Done — canonical report stored" with an empty reportId — not filed anywhere yet, generate RCA §4.3); the dead `evaluationStore` branch removal (cleanup decision, §2.6, §4.1); the MCP stub dispatch (evaluate unwired there too, but the whole dispatch is a stub — moot until that door is real).
- **Open items this RCA leaves unresolved:** (1) the analyze RCA's §1.2 count tension — 13 reported `quote_quality` rejections vs the default `maxChainsPerRun: 12` budget; resolution is a read-back of the analyze artifact's embedded report (`configSnapshot.maxChainsPerRun` + `rejected[]`), a verification step, not a fix. (2) The AAPL thesis-rejection cause (null technicals vs misaligned trend/momentum) — same read-back. (3) The regime value for this run (feed's open item, not evaluate's). (4) The 9:17 PM ledger lag (cause not established, feed RCA §3.1). (5) The unwrap-defect issue's home (new sub-issue under #5109 vs fold into #6416 — user decision pending). (6) The enrich fix ownership (extend #6369 vs ride #6416 — user decision pending). (7) This tenant's HITL setting (deliver's open item — evaluate has no HITL gate; the setting is irrelevant to this stage, stated here so it is not misattributed). (8) Whether a per-stage evaluate retry should be idempotent — a retry would insert a second `research_evaluations` row for the same run (plain INSERT, no dedup, §1.5); the track record tolerates it (latest wins), but it is an open question for the wiring fix's review.

## 5. The six stages, together — what the sequence proves about this run

Feed ran for real (36/100 quotes, 3720ms) and enrich ran for real (36 symbols enriched, 12289ms), and analyze consumed both persisted outputs with no second fetch (1010ms, 0 ideas, 14 rejected — 13 chain failures on expirations outside the bands, 1 thesis rejection, AAPL's cause still unread). But the handoff downstream of analyze was broken in two independent ways: analyze returned the publish envelope instead of the report, so generate and deliver took `not_configured` (0ms each, bare descriptors, `stepStatus` set in the data and rendered nowhere) — no canonical report body, no PDF, no delivery, and the OODA banner over-claimed "canonical report stored" with an empty report id. And evaluate never ran at all: its dep is unwired on every production dispatch path, so it returned a null artifact in 0ms — "(0 evaluated)" meaning "never ran", not "ran and found nothing". The ledger shows nothing about any of it, for two independent reasons of its own: research bodies carry no `body.stages` by design (#6369), and the engine-stage join reads the ScheduledAgent's database while the checkpoints live in the per-login orchestrator's (the same two-database mismatch as the replay 404, #6398) — and even if the join worked, the descriptor projection drops the counts. What remains open: the count tension (13 chain rejections vs a 12-chain budget), the AAPL thesis cause, the regime value, the 9:17 PM ledger lag, the tenant's HITL setting (deliver's item, not evaluate's), the unwrap issue's home (new sub-issue vs fold into #6416), and the enrich fix's ownership — plus the fix that closes the loop this run exposed: until the evaluate dep is wired, the calibration loop stays empty, every future analyze reads "No evaluated ideas are recorded yet", and no structure is ever reordered on history.
