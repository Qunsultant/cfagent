---
type: survey
status: snapshot
domains: [agentic]
capabilities: [SupraFlo, SupraRes]
issue: null
adr: []
---

# One way of running OODA: J-stack through ThinkWorkflow — survey + filings

User directives 2026-11-23 18:56 EST:
1. There must be ONE way of running this job and that is on the J-stack through
   ThinkWorkflow. Ensure OODA does that. And why is it synchronous? It must
   support long-running workflows and long-running agents.
2. What's the split — break it down by all the parties and the overlaps.

Survey on fresh main fetched 2026-11-23 ~18:56 EST
(`~/workspace/ooda-followups/cfagent-main3/`; head `67295805`, 2026-11-23T23:38:02Z,
verified via authenticated `list_commits`). Filing only — no code, no PR.

## 1. The split — every party, what each owns, where each overlaps, its gap

The three-line version from the last survey (engine orchestrates / OrchestratorAgent
owns stage runtimes / route owns venue + dispatch) is true but incomplete. The full
split has 16 parties.

| Party | Owns | Overlaps with | Gap |
|---|---|---|---|
| 1. `JobPipelineControl` (engine, `src/services/jobPipelineEngine.ts:553`) | Run lifecycle, stage order (`execNode`), checkpoints, retries, timeouts, stage-control ops (`runStage`/`rerunStage`/`resumeStage`/`cancelStage`), run outcomes (`completed \| failed \| cancelled`) | The factory (construction); the OrchestratorAgent (stage runtimes execute through its deps); the residency (the same control is built inside the workflow flow, with the step.do journal threaded in) | None in itself — the gaps are in which driver hosts it (see 4, 5, 6) |
| 2. The ONE factory (`createJobPipelineControl`, `src/services/jobPipelineControlFactory.ts`, #6250) | Control construction on every host + the OTel run-settled observers on every executing control | Every host: inline dispatch, stage read, stage control, workflow flow, scheduled-agent mirror control | None — the single construction home; every host already uses it |
| 3. ThinkWorkflow residency (`JobPipelineWorkflow`, `src/workflows/jobPipelineWorkflow.ts:423`; flow `src/workflows/jobPipelineWorkflowFlow.ts:58`) | Durable cross-eviction execution; the `step.do` journal (replay re-uses journaled step results); eviction replay with proof (workflow instance id must match the recorded dispatching instance, #4454); the workflow instance id; definition read at run start (claim-check: payload carries ids + trigger only) | Engine (same control, journal threaded in as the inner journal); OrchestratorAgent (stage deps call the shared Orchestrator DO through the actor gateway, `researchWorkflowStageDeps.ts:54`); the scheduled firer (host route decision); the workflow binding (`JOB_PIPELINE_WORKFLOW`, `wrangler.jsonc:53`) | **Undriven for research**: the residency wires research step deps (`jobPipelineWorkflow.ts:414`, `createWorkflowResearchStepDeps`, `invocation: "workflow-shard"`) but NO production caller dispatches a research job through it |
| 4. Inline residency (`dispatchResearchEngineRun`, `src/workflows/researchScreenEngine.ts:211`) | The live research dispatch today: builds a fresh control per dispatch, defines `research:<runId>`, runs it | Engine (same control class, driver `invocation: "sync"`); route (venue + dispatch); OrchestratorAgent (stage runtimes) | **Awaits completion** (`:320` `await dispatch.completion`) — the HTTP dispatch is synchronous; dies with the isolate; no eviction replay |
| 5. OrchestratorAgent (`src/agents/orchestrator.ts`) | Stage runtimes: feed/enrich via `getResearchAgent` → tenant `research:<login>` DO (`:959-972`); analyze/generate/deliver via `runResearchAndPublish`; evaluate via `runResearchEvaluate`; the scheduled callback `runResearchSchedule` (`:1263`); the research task ledger + heartbeat | Engine (deps); ResearchAgent (tenant DO); route (`ctx.runResearchAndPublish`) | `runResearchSchedule` bypasses the engine entirely (calls `runResearchAndPublish` directly); the analyze turn is dispatched by `runAgentTool` inside `runResearchAndPublish` |
| 6. ResearchAgent + tenant `research:<login>` DO (`src/agents/research-agent.ts`) | The pipeline itself (`runResearch` `:730` → `runResearchPipeline` `:782` + `persistRun`); config/history/track record/account bindings; feed/enrich stage execution; the agent turn (`run_options_research` `:254` → `runResearchOnTenant` `:678` → tenant `runResearch`) | OrchestratorAgent (called by it; its `runResearchAndPublish` calls back into it); engine (the analyze leg executes on the tenant agent as step work per Fix 1, #6331) | The turn's internals are invisible to the engine (no per-symbol progress, no turn checkpointing); a direct call silently re-executes feed/enrich inline (#6342) |
| 7. `runResearchAndPublish` (publish path, `src/agents/orchestrator/researchPublish.ts:161`) | The analyze leg dispatch (agent turn via `runAgentTool` `:373`, or the feed branch executing the pipeline as engine step work per Fix 1); the completion guard (`:349`); the task ledger + heartbeat (`:301-314`); generate/deliver legs | Engine (analyze/generate/deliver legs call it as deps); ResearchAgent (turn + `getLatest()`); route (manual/scheduled `execute`) | Direct callers bypass the engine (`runResearchSchedule`; the Copilot turn itself when no feed is present); the heartbeat only heartbeats the task ledger — it extends no deadline and makes nothing durable |
| 8. The route (`handleScreenerResearchRoutes`, `src/agents/routes/screenerResearch.ts`) | Venue resolution + dispatch entry (`POST /research/run` `:628`, `POST /research/scheduled-tick` `:811`, stage-control routes); the 21:00/21:30 idempotency guard (`shouldFireResearchTick`, #354) | Engine (dispatch); OrchestratorAgent (`ctx`); ResearchAgent (`getResearchAgent` for feed/enrich deps) | Awaits the dispatch → the HTTP request holds open until the run settles |
| 9. The scheduled-firer host decision (`src/services/scheduledTasks.ts:558-632`) | Host-vs-sync routing for scheduled firers: host only when the (broker, mode) pair derives + `AGENT_DB` + `JOB_PIPELINE_WORKFLOW.create` are configured + no snapshot input (`scheduledFirerDispatchRoute`); resolved once per run (`resolveScheduledFirerHostDispatch`) | `startPipelineJobWorkflow` (the host path); the discovery/options firers (consumers at `:4373`, `:5043`) | **Research never consults it**: `runResearchSchedule` does not call it at all |
| 10. `startPipelineJobWorkflow` (`src/agents/scheduledTasksPipeline.ts:804`; agent method `src/agents/scheduled-agent.ts:1949`) | Mirroring the definition into D1 + starting the workflow instance via the managed seam (`startManagedWorkflowInstance`, #2989) with a deterministic id | The residency; the scheduled agent's pipeline control (mirror control, `invocation: "workflow-shard"`) | **The agent method has no callers** — the whole host-start path is undriven (for every family, not just research) |
| 11. The A2A door (`src/agents/researchA2aDispatch.ts`) | The agent-to-agent `research.run` operation (service identity, `configOverride`) | ResearchAgent (`executor.runResearch` `:198` → `ResearchAgent.runResearch`, `research-agent.ts:561`) | Direct pipeline call, no engine job; persists only the agent's own run record |
| 12. The MCP surface (`src/mcps/openaimp/researchJobCommands.ts:40`, `run_research_job`) | The MCP dispatch + per-stage control via `executeResearchStageControl` | Engine dispatch + stage control | Dispatches through the engine BUT with a stub `execute` (`:120-135`) returning `{dispatched: true}` — the analyze leg returns the receipt as the "report"; no real research happens |
| 13. The Copilot turn (`research-agent.ts:254-276`, `run_options_research`) | The chat-turn research path | ResearchAgent (tenant instance); the engine's analyze leg (the turn IS the dispatch path when no feed is present — inside `runResearchAndPublish`) | The turn calls the pipeline directly, no engine job; the mesh door (`src/agents/orchestrator/meshResearchDoor.ts`) is unwired dead code with a stub execute (#6349) |
| 14. The stored-schedule callback (`runResearchSchedule`, `src/agents/orchestrator.ts:1263`, feat(6298) `d27075d0`) | The stored-schedule firing (owner resolution, schedule ledger row) | `runResearchAndPublish`; the schedule ledger | Bypasses the engine entirely — no six-stage engine job, no Workflow Runs row with stages |
| 15. The `direct_rollback` flag (`research_engine_direct_rollback`, `researchScreenEngine.ts:80-81,115,243`) | The emergency fallback: `dispatchResearchEngineRun` runs `input.execute` directly | The dispatch seam (`cutoverMode: "direct_rollback"`) | Fabricates stage rows, has no stage control; while it exists it is a second way of running the job |
| 16. The workflow binding itself (`wrangler.jsonc:53`, `JOB_PIPELINE_WORKFLOW`, `concurrency: { limit: 1 }`) | Platform-level workflow-instance capacity for the one workflow class | Every family that dispatches through it (options, strategy, screener, payment, saga, pipeline) | **Limit 1 serializes workflow instances** — routing all research through it makes the limit a shared bottleneck the one-way change must address (raise it, per-job workflow, or named queueing) |

Three drivers, one stage runner (`StageRunnerInvocation = "sync" | "async-alarm" | "workflow-shard"`,
`src/workflows/stageRunnerPorts.ts:198` — "Same plan, same checkpoints; only the driver differs"):
- `sync` — the driver the research dispatch uses today (in-process await).
- `async-alarm` — the DO-alarm-driven driver (the sharded chain, `src/services/shardJobs.ts:444,473`).
- `workflow-shard` — the ThinkWorkflow driver (the residency, `jobPipelineWorkflow.ts:416`).

## 2. How many ways the research job runs today — enumerated

| # | Way | Through the engine? | Sync/async | Residency / driver |
|---|---|---|---|---|
| 1 | OODA page → `POST /api/research/run` (manual) | Yes — `dispatchResearchEngineRun` | Sync (awaits `dispatch.completion`, `:320`) | Inline, `sync` |
| 2 | Nightly tick → `POST /api/research/scheduled-tick` | Yes — `dispatchResearchEngineRun` (trigger `scheduled`) | Sync | Inline, `sync` |
| 3 | Stored schedule → `runResearchSchedule` → `runResearchAndPublish` directly | **No** — bypasses the engine entirely | Sync (awaited by the callback) | None (direct pipeline) |
| 4 | Define-flow schedule → `runPipelineJobSchedule` → ScheduledAgent door | Attempted engine, fails `FAILURE_RESEARCH_DEPS_MISSING` (#6361) | — (fails) | None |
| 5 | Copilot turn → `run_options_research` → `runResearchOnTenant` → tenant `runResearch` → `runResearchPipeline` directly | **No** | Sync (turn awaits) | None (direct pipeline) |
| 6 | A2A door → `executor.runResearch` → `ResearchAgent.runResearch` → `runResearchPipeline` directly | **No** | Sync | None (direct pipeline) |
| 7 | MCP `run_research_job` → `dispatchResearchEngineRun` with stub `execute` | Yes, but fake — analyze returns `{dispatched: true}` | Sync | Inline, `sync` |
| 8 | Per-stage control → `executeResearchStageControl` (`run`/`rerun`/`resume`) | Yes | Sync (awaits completion) | Inline, `sync` |
| 9 | `direct_rollback` flag on → `dispatchResearchEngineRun` runs `input.execute` directly | **No** — fabricated stage rows | Sync | None |
| 10 | ThinkWorkflow residency (`JobPipelineWorkflow`) | Wired but **undriven** — no production caller for research | — (never runs) | `workflow-shard` |

So: **ten ways, three of them engine-dispatched-and-real (1, 2, 8), one engine-dispatched-but-fake (7), one attempted-and-failing (4), four outright bypasses (3, 5, 6, 9), and the one sanctioned way (10) never runs.**

## 3. Why is it synchronous?

The job spec is ALREADY async: the research spec sets `delivery: "async"`
(`src/supra/supraflo/core/jobDefinitionCatalog.ts:419`, plus `durability: "durable"` from Fix 2).
The engine's `dispatchResolved` (`src/services/jobPipelineEngine.ts:1111-1145`)
returns a handle `{jobId, runId, state: "queued", completion}` for async delivery —
it does NOT await. The sync-ness is in the dispatch seam and the HTTP layer:

- `dispatchResearchEngineRun` awaits `dispatch.completion` (`researchScreenEngine.ts:320`)
  and the routes await the dispatch — so the HTTP request holds open until the run
  settles. Same for the per-stage control ops (`:674-693`) and the MCP dispatch.
- The control-level `invocation: "sync"` (`:291`) is the stage-runner driver, not the
  job's delivery mode. The job says async; the driver says sync; the seam awaits
  anyway. All three layers would have to change for the run to be truly async.

### What breaks when a run is long

1. **The HTTP request holds open for the whole run.** The OODA page POST and the
   nightly tick both await settlement. The platform bounds a request's lifetime, so
   a long run risks the request dying while the run continues — and the in-process
   control lives in the isolate serving the request, so the run dies with it.
2. **The analyze stage deadline is 600,000 ms** (Fix 2 per-stage tables,
   `src/config/researchJobConfig.ts:157-161`; engine default 600 s,
   `jobPipelineEngine.ts:2977`). A turn past it is recorded `timed_out`, the run
   fails — and `timed_out` is NEVER retried: the retry rule is
   `retryable = code === "job_step_failed"` only (`:3683-3685`), and
   `job_stage_timed_out` is not retryable. (#6326 owns the fix.)
3. **The analyze leg is one awaited `runAgentTool` call** (`researchPublish.ts:373`).
   The engine cannot see the turn's internals or per-symbol progress; an
   eviction/restart mid-turn loses the turn, and the only recovery is re-running
   the WHOLE analyze leg (stage resume restarts the stage), not resuming the turn
   mid-flight. No turn checkpointing exists.
4. **The inner `oodaBudgetMs` (90,000 ms, `researchJobConfig.ts:360`) bounds ONE OODA
   loop attempt** inside the turn — it is not a durability mechanism.
5. **The heartbeat only heartbeats the task ledger** (`researchPublish.ts:301-314`) —
   it extends no deadline and makes nothing durable.
6. **The in-process control dies with the isolate**: no eviction replay. The workflow
   flow's replay proof (`job_already_running` + matching workflow instance id,
   `jobPipelineWorkflowFlow.ts:95-118`) applies only to workflow-dispatched runs.
7. **The workflow binding's concurrency limit is 1** (`wrangler.jsonc:53`) — even the
   durable path serializes workflow instances today.

### What the ThinkWorkflow residency gives that inline does not

- The workflow is the async boundary: the HTTP caller gets a workflow instance id
  back immediately; the workflow runs to settlement inside the workflow runtime
  (`runJobPipelineWorkflowFlow` awaits the run's outcome and returns it as the
  workflow result).
- `step.do` journal: a workflow replay re-uses journaled step results, while the
  engine's persisted checkpoints carry the resume semantics.
- Eviction replay with proof: a replayed flow re-enters with the persisted instance
  still `running` and resumes only when the workflow instance id matches.
- Claim-check discipline: the payload carries ids + trigger only; the definition is
  read from the job stores at run start.

### What dispatching research through it actually requires

1. A research host start seam — the options pattern (`startOptionsScreenWorkflow`,
   `src/supra/supraflo/adapters/optionsWorkflowHost.ts:330-380`, called from
   `src/agents/routes/etradeOptionsScreen.ts:324`): define the job on a host control,
   mirror the definition into D1, `startManagedWorkflowInstance` with the
   deterministic id (`workflowIdForJob(jobId)`, #2989 managed seam), return the
   instance id. **No `researchWorkflowHost.ts` exists today.**
2. The per-run definition must be where the residency can read it: the workflow
   payload carries `jobId` + `trigger` only, and the definition is read from the
   stores at run start — the per-run `research:<runId>` definition (built per
   dispatch by `buildResearchJobDefinition`) must be persisted in the D1 mirror
   (`startPipelineJobWorkflow` does this mirroring for stable catalog jobs, `:837-878`).
3. Every entry point must call the host start instead of the inline dispatch (route,
   tick, schedule callback, Copilot turn, MCP, A2A, stage-control re-runs).
4. The residency's step deps already exist with `requireStageInputs: true`
   (`researchWorkflowStageDeps.ts:54`) — the analyze leg in the residency consumes
   persisted feed/enrich and refuses to re-fetch.
5. The workflow binding concurrency limit (1) must be addressed or its queueing
   behaviour named.
6. The sync await in `dispatchResearchEngineRun` goes away for the workflow path:
   the route returns the workflow instance id + run id immediately; the OODA page
   polls the stage read (`readResearchStages` already reads checkpoint + journal)
   instead of awaiting settlement.

## 4. De-dup (bodies read, not titles)

- #6375 (orchestration ownership + undriven residency): owns the ownership question
  and names the undriven residency. Issue A is its ENFORCEMENT (route every entry
  point through the residency; remove/record the bypasses) — distinct scope, A
  depends on it.
- #6348 (schedule firing): owns "scheduled runs dispatch the one engine job".
  Issue A extends it to "through the workflow residency" — dependency, not duplicate.
- #6349 (Copilot): owns routing the turn through the one dispatch. Issue A owns the
  residency for all entries including Copilot — dependency.
- #6353 (MCP): owns the real execute. Issue A owns the residency — dependency.
- #6342 (direct-call contract): owns the analyze prerequisite contract; Issue A
  depends on it for the bypass-removal decisions. Note: #6353's body cites #6342 as
  "under #6324" — it was re-parented to #5109 by the separation audit.
- #6361 (Define "Schedule this definition"): owns the schedule half of #6347; Issue
  A depends on it for the Define entry.
- #6319 (nightly trigger): owns restoring the tick; Issue A depends on it for the
  scheduled path's live proof.
- #6325 (partial outcomes, engine), #6326 (retry timed_out, engine), #6336
  (combination-matrix pins, engine), #6377 (checkpoint viewer, engine): engine
  halves of Issue B, already filed — Issue B depends on them, does not re-file them.
- #6355 (0 ms stages): prerequisite — the stages must execute before the residency
  question is live-provable. Issue A/B depend on it (PR #6374 open, not merged).
- No existing issue owns "ONE way = ThinkWorkflow residency" or "durable async +
  long-running agents" in full. Both are new.

## 5. Filings

- Issue A → **#6380** under #5109 (cross-ref #6324): OODA runs the ONE way — on the
  J-stack through the ThinkWorkflow residency. Filed 2026-11-23, verified by
  read-back (open, `lane:clo-arsi`, parent #5109).
- Issue B → **#6381** under #5109: Long-running OODA — the synchronous dispatch goes
  away (durable async through the residency + a resumable analyze turn). Filed
  2026-11-23, verified by read-back (open, `lane:clo-arsi`, parent #5109). Engine
  halves already owned (#6325, #6326, #6336, #6377), so no new engine issue; the
  reasoning is recorded in the body.
