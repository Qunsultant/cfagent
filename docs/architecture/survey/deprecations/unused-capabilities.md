---
type: survey
status: snapshot
domains: [deprecations, agentic, platform]
capabilities: [SupraFlo]
issue: null
adr: []
---

# Unused J-stack engine + ThinkWorkflow capabilities — inventory + filings

User directive 2026-11-23 18:59 EST: "Ensure this is fixed: enrich already consumes feed
via the engine's persisted step-output handoff, not a queue. The queue half doesn't exist:
the dispatch passes publisher: null, the engine has no consumer seam, and the only stage
boundary that queues work today is the screener's analysis-done event. NO NULLS — and ALL
capabilities of the engine J-stack and ThinkWorkflow must be utilized by OODA. Identify ALL
the capabilities that are not utilized by OODA and create sub-issues for it, including
queueing as a sub-issue."

Survey on fresh main head `a5b12e2` (fetched 2026-11-24T00:01Z, `~/workspace/ooda-followups/cfagent-main5/`,
verified = live main head). Filing only — no code, no PR.

## 0. Corrections that shape this inventory

- **Two-databases correction (fresh main a5b12e28, recorded in MEMORY.md 2026-11-23):** there is NO
  single platform-wide orchestrator database. Both agents are PER-LOGIN Durable Object instances,
  each with its own isolated SQLite (`this.ctx.storage.sql`). ResearchAgent (`research-agent.ts:205`):
  one DO per login, `research:<userLogin>`; its SQLite holds `research:latest` (single-key overwrite,
  last writer wins), `research:history` (capped 20, read-modify-write), `research_runs` (keyed by
  run_id, never clobber), `research_evaluations`. OrchestratorAgent (`orchestrator.ts:297`): also
  per-login; its SQLite holds `mas_messages`, `mas_async_jobs`, run-registry tables, `mas_events`,
  `mas_memory`, `mas_settings`, confirmations, autopilot, presets, verdicts, referrals, ads,
  watchlists, AND the engine job-instance store + run recorder (dispatch passes `sql: ctx.getOrm()`).
  The one genuinely shared orchestrator instance is `shared_orchestrator` — used only by
  A2A/scheduled/governance, NOT by the OODA dispatch. Shared across logins/tenants: only the D1
  mirror, `shared_orchestrator`, SessionStore kv, Alpaca token bucket, LLM limits. Checkpoint store
  is NOT a separate database (`stage_checkpoint_json` on the instance row in the per-login
  orchestrator SQLite); D1 `AGENT_DB` is the shared mirror (engine rows carry no login);
  `mas_reports` is a DO-SQLite table in the shared `mas_*` catalogue.
- **ExecutionContext track (parallel, filed the same evening — no overlap with this track):**
  #6383 (adopt the existing `ExecutionContext` across the OODA dispatch, #5109), #6384 (engine D1
  run records carry the full context, #6324), #6385 (async jobs carry the full context, #5109),
  #6386 (report rows carry the full context, #5109), #6387 (instance records, checkpoints, and
  stage-output artifacts carry the full context, #6324); #6379 extended. Context carriage
  (tenant/user/session/trace/family/linkage on records) is owned there — none of the 10 issues
  filed here duplicates it. Note for #6387: stage-EVENT rows (`job_stage_events`) are not named
  in its title; their attribution rides the run linkage (runId + jobId) — no separate issue filed.
- **PortThinkWorkflow precision (fresh main a5b12e28):** `JobPipelineControl` is a PLAIN class
  (`jobPipelineEngine.ts:953`, no extends) — NOT a subclass of PortThinkWorkflow. The control is
  constructed and driven INSIDE a PortThinkWorkflow instance (the `JobPipelineWorkflow` instance
  hosts the control it builds; the control is the engine, the PortThinkWorkflow instance is its
  durable host). No body filed here claims otherwise.
- **#6037 slice (b) LANDED on main** (commit `a5b12e28`, 2026-11-23T23:47:58Z): five rule values now
  read from `ResearchConfig.rules` in `researchPipeline.ts`; `resolveResearchRules` now has a caller.
  The "zero callers" finding in #6352/#6360/#6373 is superseded for those five values.
- **Sibling track filed (same evening):** #6380 (ONE way — ThinkWorkflow residency) and #6381
  (long-running — synchronous dispatch goes away), both under #5109. This inventory does NOT re-file
  them. #6382 (Cloudflare-visualization, under #6324) owns the platform dashboard view.

## 1. The inventory

Status: USED / PARTIAL / NOT USED (engine-missing = the capability does not exist yet in the
engine; the fix is a build, not a wiring). Owner = the issue that already owns the gap; "NEW"
= filed by this track (number filled in §2).

### A. Dispatch seams — nulls and absences in the research dispatch

| # | Capability / seam | Status | Evidence (fresh main a5b12e2) | Owner |
|---|---|---|---|---|
| A1 | `publisher` (stage-status publication) | NOT USED | `publisher: null` at `researchScreenEngine.ts:283` (dispatch), `:629` (stage control), `:474` (read control). Research runs publish nothing. | #6376 (owns the wiring) + extended by this track with the no-nulls rule |
| A2 | `stageEventsMirror` (D1 mirror of stage rows) | NOT USED on the dispatch path | Dispatch control passes `stageEvents` (DO) only; `executeResearchStageControl` (`:635`) and `readResearchStages` (`:480`) pass the mirror when `d1` is present. Engine writes the mirror best-effort only when the dep is present (`jobPipelineEngine.ts:2440-2452`). The read falls back to the D1 mirror when the DO has nothing (`researchScreenEngine.ts:498-501`) — so for every dispatch-path run the fallback is empty. | NEW under #5109 |
| A3 | `policy` / `settings` (per-tenant `pipeline.*` settings map) | NOT USED | `DispatchResearchEngineInput` has NO `settings` field (`researchScreenEngine.ts:84-106`); the dispatch passes `env` only (`:293-296`). `JobPipelineDeps.settings` is absent, so the policy resolves env-only. Stored per-tenant `pipeline.*` settings do not apply to research runs. | #5490 (OPEN — scope names `researchScreenEngine.ts` explicitly) |
| A4 | `ephemeralFallback` / `ephemeralReason` (why a run went ephemeral) | PARTIAL | `DispatchResearchEngineResult` carries both (`researchScreenEngine.ts:117-118`), but `POST /research/run` returns `storageMode` only (`screenerResearch.ts:729`) and the run record never stamps them. `ResearchStorageMode` is `durable \| in-memory` (`researchJobConfig.ts:13`), so the panel sees the mode but never the reason. | NEW under #5109 |
| A5 | Per-stage `maxParallel` | NOT USED | Engine supports per-node `maxParallel` (`jobPipelinePorts.ts:178`; worker pool `jobPipelineEngine.ts:3424-3445`). Fix 2 added timeouts/retryBuckets tables (`researchJobConfig.ts`) but no maxParallel table, no env carrier, no `perStage` arg. | NEW under #5109 (Fix 2 pattern; #6333 owns the UX surface) |
| A6 | Per-stage timeouts / retryBuckets | USED | Fix 2 (PR #6345 merged, main `19cb7732`): `DEFAULT_RESEARCH_STAGE_TIMEOUTS_MS` + `DEFAULT_RESEARCH_STAGE_RETRY_BUCKETS` + env carriers + `perStage` arg. | #6346 |
| A7 | Per-stage modes (4 axes) | USED | `RESEARCH_STAGE_MODES` env JSON + stored `ResearchConfig.stageModes` (`researchJobConfig.ts:26-27,39-141`), merged in the dispatch (`researchScreenEngine.ts:302-306`). | #5916 / #5975 |
| A8 | Durability (explicit) | USED | Spec sets `durability: "durable"` (`jobDefinitionCatalog.ts:419-424`, Fix 2). | #6346 |
| A9 | Durability as a per-stage AXIS | NOT USED | `EXECUTION_MODE_AXES` has no durability axis; the four axes only. | #6333 (G8 one-line axes addition in scope) |
| A10 | `newRunId` | USED | Dispatch passes `newRunId: () => runId` (`researchScreenEngine.ts:281-282`); the report/run id minted above is also the engine's persisted workflow run id. | — |
| A11 | `runRecorder` | USED | Durable recorder + D1 mirror (`researchScreenEngine.ts:176-196`). | — |
| A12 | `runSettledObserver` | USED | The ONE factory wires the OTel run-settled observers onto every control it builds (`jobPipelineControlFactory.ts`); the dispatch builds through it, so research runs emit `job.run.settled`. | — |
| A13 | `journal` | USED | The factory wires the OTel journal; the workflow flow threads the `step.do` journal as the inner journal (`jobPipelineWorkflowFlow.ts:78`). | — |
| A14 | `stageEvents` (DO) | USED | Dispatch passes it when `input.sql` (`researchScreenEngine.ts:288-290`, #6028). | #6028 |
| A15 | `env` (policy resolution) | USED | Dispatch passes the caller's env (`researchScreenEngine.ts:293-296`, #4782 S3); the retry policy resolves from it. | #4782 S3 |

### B. Engine + ThinkWorkflow capabilities

| # | Capability | Status | Evidence | Owner |
|---|---|---|---|---|
| B1 | ThinkWorkflow residency (`workflow-shard` driver) | NOT USED (wired, undriven) | Residency wires research step deps (`jobPipelineWorkflow.ts:414`, `createWorkflowResearchStepDeps`, `invocation: "workflow-shard"`) but NO production caller dispatches research through it. | #6380 |
| B2 | Durable async dispatch (no HTTP-bound await) | NOT USED | Spec already says `delivery: "async"` (`jobDefinitionCatalog.ts:419`); the dispatch awaits `dispatch.completion` (`researchScreenEngine.ts:320`) and the routes await the dispatch. | #6381 |
| B3 | `async-alarm` driver | NOT USED | Research uses the `sync` driver (`researchScreenEngine.ts:291`); the alarm driver is the sharded chain's (`shardJobs.ts:444,473`). | #6381 |
| B4 | Child runs / fan-out-as-independent-runs | Engine-missing | No child-workflow primitive; sharding fans units inside ONE run (`jobPipelineEngine.ts:3307-3420`), so one shard's failure fails the run (#6325). `createBatch` has zero production hits (#5784). | NEW under #6324 |
| B5 | Durable waits (`step.sleep` / `waitForEvent`) | Engine-missing | No `step.sleep` / `waitForEvent` in the engine; the ThinkWorkflow host offers `step.do` (`jobPipelineWorkflowFlow.ts:78`) but no sleep/wait step. The deliver HITL hold (#277) and the analyze turn's long wait hold the isolate instead of parking. | NEW under #6324 |
| B6 | Signals / queries / updates | Engine-missing | "There is no way to send a signal to a running job or query its live state beyond the stored `getJob` view" (#5279). | #5279 (OPEN, CAIO lane) |
| B7 | Keyed dedup ("Previously accepted") | Engine-missing | No dispatch-time dedup by business key. The `job_already_running` guard refuses only a second dispatch of the SAME jobId, and each research dispatch mints a fresh `research:<runId>`, so the guard is inert for research (#6332's extension). | #6332 (decision; start-or-attach is an option in its scope) |
| B8 | Restart-from-journal-entry | Engine-missing | `resumeJob` requires the checkpoint (`job_no_checkpoint`, `jobPipelineEngine.ts:1179`); the journal exists but no operation restarts from an arbitrary journal entry. #6377 views checkpoint contents but offers no restart-from-entry action. | NEW under #6324 |
| B9 | Worker versioning / pinned in-flight semantics | Engine-missing | `defineJob` upserts version+1 but nothing pins a running job to the definition version it started with (#5278). | #5278 (OPEN, CAIO lane) |
| B10 | Per-step retry config | Engine-missing | `JobStepConfig` carries `step` + `params` only (`jobPipelinePorts.ts:144-147`) — no retry field. Retry is per-node via `retryBucket` (`:187`); the analyze step (one awaited turn) and the feed step (cheap fetch) share the stage's bucket. | NEW under #6324 |
| B11 | Schedules with backfill | Engine-missing | Job schedule config exists (`JobNodeConfig.schedule`, `jobPipelinePorts.ts:188`) with cron/interval but no backfill. The nightly tick has no catch-up: a missed 21:00 tick means no research that day. #4112 says NO schedule on the workflow binding (owner decision — coordinate, do not re-litigate). | NEW under #6324 (first consumer: nightly #6319) |
| B12 | Transactional settlement / multi-write txns / atomic settlement | Engine-missing | No `BEGIN`/`COMMIT` in the engine/adapters; the designed answer is forward-only compensation, not rollback (#3964). | #6335 (decision, no build) |
| B13 | Saga primitive as an engine mode | Exists as a step primitive | `sagaCompensation.ts` (forward-only compensation, single call site, rail-aware, deduped, fail-loud); no engine-mode exposure. | #6335 (decision — the saga question is inside its scope) |
| B14 | Consumer seam (stage claims input from a queue) | Engine-missing | Engine has a publisher seam but NO consumer seam (leg-answers (f); #6376's survey). #3958 routes `job-pipeline-events` to a handler (event surfacing, not a stage consumer); #5784 is workflow-instance triggers (queue → new workflow instance, not stage consumption); `mas_async_jobs` is a JOB queue (claim protocol), not a stage queue. | NEW under #6324 (#6376 depends on it) |
| B15 | Stage queues (publisher seam) | Seam exists; OODA passes null | Publisher seam (`publishJobStatus` / `publishStageAction`, `jobPipelineEngine.ts:1321,1646`) exists; the research dispatch passes `publisher: null`. Only one stage boundary queues work today: the screener's `analysis-done` event on `screener-events` with `mas_stage_claims` exactly-once. | #6376 (owns the wiring; extended by this track with the no-nulls rule) |
| B16 | Breaker (research feed) | Exists; research not wired | Research feed is breaker-protected on neither leg (Alpaca via token bucket only; E*TRADE leg bypasses `EtradeService.getQuoteAsync`). | #6328 (both legs) |
| B17 | Delivery suppression `(runId, destination)` | Exists; research deliver doesn't claim | `deliverResearchReport` sends directly with no suppressor reference; research re-sends on resume/re-run are possible. | #6329 (verification + routing if absent — its scope (b) owns the wiring) |
| B18 | Partial-run outcome | Engine-missing | Outcomes are `completed \| failed \| cancelled` only; a failed shard fails the whole run. | #6325 |
| B19 | Retry `timed_out` units | Engine-missing | `job_stage_timed_out` is not retryable (`jobPipelineEngine.ts:3626-3653` — the timeout branch throws before the retry branch). | #6326 |
| B20 | Sharded shape / `ctx.shardKey` | Engine-missing (step-side) | Research steps never read `ctx.shardKey`, so sharded research would duplicate the full feed per shard. | #6327 |
| B21 | Per-child input binding (parallel on a chaining node) | Engine-missing | `execNode` fans children under a worker pool (`jobPipelineEngine.ts:3424-3445`) but all children share one input, so parallelising the research root would mis-execute the hand-off chain. | #6336 (re-scoped to engine improvement: per-child input binding or a named refusal) |
| B22 | Combination-matrix pins | Verification | 32 combos − 1 named refusal (`online+sync`); several execute degenerately with no pin recording it. | #6336 |
| B23 | One trace per run (OTEL) | Engine gap | Real OTEL logs/metrics/traces shipped (#5081/#5082/#2808-S3; one factory wires all three signals since #6250), but no single trace per run. | #6358 |
| B24 | Cloudflare dashboard visualization (platform step history) | Exists on the platform; OODA creates no instance | The residency IS real Cloudflare Workflows (`JobPipelineWorkflow extends PortThinkWorkflow extends ThinkWorkflow`, `@cloudflare/think/workflows 0.23.0`); the dashboard Workflows page + instance detail shows per-instance step history — but OODA creates no instance today (no `JOB_PIPELINE_WORKFLOW.create()`, no instance id). | #6382 (under #6324; blocked on #6380/#6381) |
| B25 | Checkpoint viewer | Store exists; no surface | `StageCheckpointStore` over the instances store (`jobPipelineEngine.ts:1691`); nothing shows a checkpoint's contents (unit states, attempts, artifact keys, resume position). | #6377 (scope includes resume position per stage — D3 is owned here) |
| B26 | Stage-output inline viewer | No surface | Downloads exist (#6344) and CSVs (#6356), but no inline view of a stage's output on the OODA page. | #6378 |
| B27 | Artifact download route | Engine-missing | Step-output artifacts exist but no single download route addresses them. | #6344 |
| B28 | Job-level pause / resume / cancel | Exists; research has no route/client | Engine offers `pauseJob` (`jobPipelineEngine.ts:1152`), `resumeJob` (`:1170`), `cancelJob` (`:1282`). No `pauseJob`/`cancelJob`/`resumeJob` callers in any route or client file; the job-status `CONTROL_PATH` is per-stage only (`run|rerun|stop|resume|cancel` on stages); WorkflowRunsPanel offers job-level Replay + Retry only. | NEW under #5109 |
| B29 | Per-stage pause / restart / replay / run | Exists (engine ops); panel gaps | Engine per-stage ops exist (`runStage` :1618, `rerunStage` :1666, `resumeStage` :1793, `cancelStage` :1836 + vocabulary wrappers); per-stage Stop is the internal `stageDesired` "pause" marker (:1743), not exposed as an op. | #6362 (owns the pause/restart/replay/run decisions) |
| B30 | `replayJob` (definition-version-pinned replay) | PARTIAL | The route (`POST /api/jobs/:jobId/runs/:runId/replay`, `jobStatus.ts`), the door (`replayJobRun`, `meshDoors.ts:442` → `replayPipelineRunViaDoor` → ScheduledAgent `replayRun`, `scheduled-agent.ts:1447-1459`), and the Workflow Runs Replay button exist (#4467, CLOSED). Whether a RESEARCH run replays through the ScheduledAgent door is UNVERIFIED from the repo: the research definition lives in the per-login orchestrator SQLite, and the door routes to the ScheduledAgent (a different DO). | No new issue — live verification is the next step, owned by the demo #6368 (a replay cell). If live verification shows it 503s/fails for research, file then. |
| B31 | `getJobStages` (engine stage read) | Not used by research — not a gap | Research reads stages via its own checkpoint + stage-event journal read (`readResearchStages`, `researchScreenEngine.ts:457`), which is the richer path (survives checkpoint loss). `getJobStages` (`jobPipelineEngine.ts:1443`) is used by the ScheduledAgent host control. No second read is needed. | — (recorded, no issue) |

### C. Deliberately NOT gaps (recorded so the next survey does not re-flag them)

| Capability | Why not a gap |
|---|---|
| `in-memory` durability | Refused by rule for research — resume/replay depend on durable checkpoints (#6333). The demo #6368 records it as a REFUSED cell, not a success cell. |
| `online` pacing | Inert for research — no `inputs.items` to stream. Do not add an item stream to justify the mode (leg-answers (e)). |
| `inputs.items` fan-out | Consumed by the engine for fan-out (`jobPipelineEngine.ts:3397`); research has no items (a chaining pipeline, not a fan-out). |
| `outputs` config (reports/formats/channels) | Validated by the engine (`jobPipelineConfig.ts:271-276,365-367`) but consumed by NO family to drive delivery — declarative metadata, not a capability. The deliver stage handles channels itself. |
| Job `schedule` on the research spec | Deliberately disabled (`schedule: { enabled: false }`, `jobDefinitionCatalog.ts:425`); the route cron + stored schedule are the mechanism. The trigger is #6319's, the firing path #6348's. |
| `retired` stages | No stage to retire; the op exists for when one is needed. |
| `fetchBatched` (batching primitive) | Dead primitive — zero callers on fresh main (`breakerDecorator.ts:55-68`). Not OODA's: it belongs to the options scanner's snapshot loop (wire-or-delete there), not to the research pipeline. |
| `NonRetryableError` / poison declaration | Served by the coded-error convention today — a step can already return a coded config error that is not retried; no dedicated type is needed. No issue. |
| Batch reset / batch cancel-terminate | Temporal parity line with no demonstrated OODA need; operational nice-to-have. No issue. |
| Step-output size guard (1 MiB cap) | No evidence OODA hits it. No issue. |
| Per-stage `run` op | EXISTS on the route/client/OODA page (`executeResearchStageControl`, `run` op); the WorkflowRunsPanel wiring gap is #6362's. |

## 2. Filings by this track

**Queueing — EXTENDED, not filed.** #6376 already owns the publisher fix in scope ("Wire the
research dispatch's publisher (today `null`) to the existing `job-pipeline-events` publisher seam")
and records the consumer seam as a dependency. This track EXTENDED #6376's body with a "No nulls"
section: the two EXECUTING controls (dispatch + stage control) must pass a real publisher, never
null; the read-only control is explicitly exempt (it executes nothing — a null publisher there is
not a gap, recorded so the next survey does not re-flag it); the other dispatch nulls are cross-ref
(#5490 for policy/settings; the two NEW #5109 issues below for stageEventsMirror and
ephemeralFallback).

**NEW issues (10) — all filed 2026-11-23, verified by read-back (open, `lane:clo-arsi`, parent via
`get_parent`):**

Under #5109 (OODA applies an existing engine capability):
- **#6388** stageEventsMirror wiring.
- **#6389** per-stage maxParallel table.
- **#6390** job-level pause/cancel.
- **#6391** ephemeralFallback forwarding + stamping.

Under #6324 (the capability itself must be built/extended at engine level):
- **#6392** engine consumer seam.
- **#6393** durable waits (`step.sleep` / `waitForEvent`).
- **#6394** child runs / fan-out-as-independent-runs.
- **#6395** restart-from-journal-entry.
- **#6396** per-step retry config.
- **#6397** schedule backfill.

Filing scripts: `file-issues.py` (creates), `verify-issues.py` (read-back), `extend-6376.py`
(#6376 extension). Bodies: `bodies/01-…​10-….md`.

## 3. Counts

- Capabilities inventoried: 46 rows (A1–A15, B1–B31, plus 11 deliberate non-gaps in §C).
- USED: 9 (A6, A7, A8, A10–A15).
- PARTIAL: 2 (A4 ephemeralFallback; B30 replayJob).
- NOT USED, already owned: 25 (A1 #6376, A3 #5490, A9 #6333; B1 #6380, B2/B3 #6381, B6 #5279,
  B7 #6332, B9 #5278, B12/B13 #6335, B15 #6376, B16 #6328, B17 #6329, B18 #6325, B19 #6326,
  B20 #6327, B21/B22 #6336, B23 #6358, B24 #6382, B25 #6377, B26 #6378, B27 #6344, B29 #6362).
- NEWLY filed by this track: 10 issues — 9 on NOT USED rows (A2, A5, B4, B5, B8, B10, B11, B14,
  B28) plus the PARTIAL A4 (ephemeralFallback, also counted in PARTIAL above).
- NOT USED, deliberately not filed: 1 (B30 replayJob — live verification first, via the demo #6368).
- Not gaps: 11 (§C).

## 4. Nulls found in the research dispatch (the "no nulls" list)

1. `publisher: null` — dispatch (`researchScreenEngine.ts:283`), stage control (`:629`), read control (`:474`). Owned by #6376 (executing controls); read-only control explicitly exempt (extension recorded there).
2. `stageEventsMirror` absent on the dispatch control (present on the stage-control and read controls). NEW #5109 issue.
3. `policy` / `settings` absent — the dispatch passes `env` only; no `settings` field on `DispatchResearchEngineInput`. Owned by #5490.
4. `ephemeralFallback` / `ephemeralReason` dropped by the route (`screenerResearch.ts:729` returns `storageMode` only) and never stamped on the run record. NEW #5109 issue.
5. No per-stage `maxParallel` table/carrier/arg (the `perStage` argument carries only timeouts + retryBuckets after Fix 2). NEW #5109 issue.
6. `journal` / `runSettledObserver` — NOT nulls: the ONE factory wires both (OTel journal + run-settled observers) on every control it builds. Recorded so the next survey does not re-flag them.
