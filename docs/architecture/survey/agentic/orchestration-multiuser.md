---
type: survey
status: snapshot
domains: [agentic, security, scheduling]
capabilities: [SupraRSI, SupraSec]
issue: null
adr: []
---

# Orchestration / multi-user / visibility — survey + filings

User questions 2026-11-23 18:33 EST. Survey on fresh main fetched 2026-11-23 ~18:35 EST
(`~/workspace/ooda-followups/cfagent-main2/`; pre-#6355-merge — `buildResearchJobDefinition`
still carries `params: { runId }` only for feed/enrich/generate/deliver).
Filing only — no code, no PR.

## 1. Who orchestrates the OODA stages?

**The engine — `JobPipelineControl` — orchestrates. The OrchestratorAgent owns the
stage runtimes. The route owns venue resolution + dispatch.**

Call chain (live path, both entry points):

- `POST /api/research/run` (`src/agents/routes/screenerResearch.ts:628`, manual) and
  `POST /api/research/scheduled-tick` (`:811`, nightly; idempotency guard
  `shouldFireResearchTick` against double-fire across the 21:00/21:30 ticks, #354)
  both call `dispatchResearchEngineRun` (`src/workflows/researchScreenEngine.ts:211`).
- `dispatchResearchEngineRun` builds a FRESH `JobPipelineControl` per dispatch through
  the ONE factory (#6250, `src/services/jobPipelineControlFactory.ts`), `invocation:
  "sync"`, defines the job `research:<runId>` (`researchEngineJobId`,
  `src/workflows/researchDataPorts.ts:23`), runs `control.runJob(engineJobId)` and
  awaits `dispatch.completion` — the HTTP dispatch is synchronous.
- The engine executes the six children in declared order (feed, enrich, analyze,
  generate, deliver, evaluate) via `execNode`. Each step handler
  (`registerResearchSteps`, `src/supra/supraflo/adapters/researchPipelineJobs.ts:149`) calls the
  wired deps. Stage inputs chain via PERSISTED artifacts: `stageInput`
  (`src/services/jobPipelineEngine.ts:1581`) reads the parent stage's persisted
  output, fail-closed (`stage_input_missing` — input is never fabricated).
- The analyze step delegates to the agent turn: `runOodaAnalysis` →
  `runResearchAndPublish` on the OrchestratorAgent → the research agent turn
  (run-scoped DO facet; the tenant agent is the `research:<login>` stub,
  `getResearchAgent`, `src/agents/orchestrator.ts:959-972`).
- The stage runtimes: feed/enrich call `ctx.getResearchAgent(input.userLogin)` →
  the tenant `research:<login>` DO (`ResearchAgent.runFeedStage` /
  `runEnrichStage`); generate/deliver call `ctx.runResearchAndPublish(...)`;
  evaluate calls the agent's evaluate. In the ThinkWorkflow residency the same
  stages call the owning Orchestrator DO through the actor gateway
  (`createWorkflowResearchStepDeps`, `src/supra/supraflo/adapters/researchWorkflowStageDeps.ts:54`,
  `requireStageInputs: true`).

Ownership table:

| Piece | Owner |
|---|---|
| Run lifecycle, stage order, checkpoints, retries, timeouts, stage-control ops | Engine (`JobPipelineControl`) |
| Stage runtimes (feed/enrich/analyze/generate/deliver/evaluate) | OrchestratorAgent + tenant `research:<login>` DO |
| Venue resolution + dispatch entry | Route (`screenerResearch.ts`) |
| Durable cross-eviction execution for jobs dispatched through it | ThinkWorkflow residency (`JobPipelineWorkflow`) |
| OTel run-settled observers (one factory wiring, #6250) | `jobPipelineControlFactory.ts` |

**Residency gap (filed):** the ThinkWorkflow residency wires research step deps
(`src/workflows/jobPipelineWorkflow.ts:414`, `createWorkflowResearchStepDeps`,
`invocation: "workflow-shard"`) but NO production caller dispatches a research job
through it — `startPipelineJobWorkflow` (the agent method,
`src/agents/scheduled-agent.ts:1885`) has no callers outside its own definition,
and research's `runResearchSchedule` bypasses the scheduled-firer host decision
(`src/services/scheduledTasks.ts:560`, sync-vs-host routing) by firing
`runResearchAndPublish` directly. The live path is the in-process dispatch.

**Events gap:** the engine publishes job status / stage actions through its
publisher seam (`publishJobStatus` / `publishStageAction`,
`jobPipelineEngine.ts:1321,1646,…`) but the research dispatch passes
`publisher: null` (`researchScreenEngine.ts:283`) — research runs publish NO
`job-pipeline-events`.

## 2. Concurrency matrix (observed on fresh main — CORRECTS #6332's premise)

#6332's premise ("a second dispatch of the same jobId is refused
`job_already_running`") is true for STABLE jobIds but does NOT describe the
research dispatch path: each research dispatch mints a fresh jobId
(`research:<runId>`), and `dispatchResearchEngineRun` builds a fresh control per
dispatch, so the guard in `dispatchResolved`
(`jobPipelineEngine.ts:1105-1130`, refuses when the instance is
queued/running/paused) is INERT for research. It bites only for stable jobIds
(catalog jobs re-dispatched via `runPipelineJobSchedule` / Run-now on the
ScheduledAgent host, `scheduled-agent.ts:1150`; workflow eviction replay via
`replayJob`, #4454).

| Case | Observed today |
|---|---|
| Same login, two simultaneous OODA jobs | ALLOWED — no refusal, no queue, no cap. Two fresh controls, two fresh runIds; each HTTP dispatch blocks (sync) until its run completes. |
| Multiple logins, one tenant | ALLOWED, independent at the agent level. Each login gets its own `research:<login>` DO instance; they share tenant settings (`agent_tenant_settings`: broker/provider selection) and the platform resources below. No per-tenant serialization exists. The research agent is addressed per LOGIN, not per tenant. |
| Multiple logins, multiple tenants | Independent DOs + independent tenant settings rows; shared only at the platform layer. |

Shared mutable state two concurrent runs contend on (same login or not):

- The tenant ResearchAgent DO (`research:<login>`) storage — `research_runs` /
  `research_evaluations`, the single SQLite owner; rows are keyed by runId but
  "latest" pointers (`getLatest()`) can interleave (see the turn-incomplete RCA).
- The shared orchestrator DO SQLite — the engine instance store
  (`createJobPipelineStoresFromSql`, keyed by jobId = `research:<runId>`) and the
  stage-event journal.
- The per-isolate Alpaca outbound token bucket (120 req/min,
  `ALPACA_OUTBOUND_RPM`, `src/security/outboundRateLimiter.ts`;
  `src/api/ingress.ts:184` — per-isolate, i.e. shared across all tenants in the
  isolate).
- LLM / model rate limits (the analyze turn).

Tenant model: memberships (`iaaa-membership:` KV prefix, `MembershipStore`)
map logins to tenants; tenant settings live in `agent_tenant_settings`
(migration 0027); per-tenant broker/provider selection served by
`GET/POST /api/tenant/settings/providers`. There is no multi-user-tenant
execution concept beyond shared settings — execution identity is the login.

**Decision:** #6332 EXTENDED (body updated, no new issue) — the decision now
covers the unguarded simultaneous runs (document the shared-state hazards) vs
bounded N / queue / start-or-attach at the dispatch layer.

## 3. Enrich as a consumer of feed / pipeline as producer-consumer + pub/sub

**How enrich consumes feed TODAY — the mechanism already exists, and it is NOT a
queue.** Feed step output is persisted as an engine artifact; enrich's
`stageInput` (`jobPipelineEngine.ts:1581`) reads the parent stage's persisted
output fail-closed (`stage_input_missing`); the enrich handler gets it as
`ctx.input` (`researchPipelineJobs.ts:195`) and passes it to
`runEnrichStage({…, feed: input})`. The deprecated process-local maps
(`researchFeedHandoff.ts` / `researchEnrichHandoff.ts`, #6093) are the old
bridge; the engine step output is the durable record. Same chaining for
generate (consumes the analyze report as `ctx.input`) and deliver (consumes
generate's `{report, publication}`).

**What does NOT exist is the queue half.** No stage boundary publishes a
message; no stage subscribes. Evidence:

- Engine has a publisher seam (`publishJobStatus` / `publishStageAction`) but the
  research dispatch passes `publisher: null`.
- Pub/sub exists for EVENTS only: `job-pipeline-events` consumer wired (#4425);
  #3958 routes queue events to a handler (open, under #3549).
- Exactly ONE stage boundary queues work today: `analysis-done` on
  `screener-events` with `mas_stage_claims` exactly-once (screener-agent).
- The engine has NO consumer seam. `mas_async_jobs` is a JOB queue (claim
  protocol, single guarded `UPDATE … AND status='queued'`,
  `src/data/asyncJobPorts.ts:10-39`), session-scoped reads — not a stage queue.
- The universal rule is already filed as #2870 (CFO lane — the stage
  producer/consumer pub/sub amendment: every stage stores its output durably
  BEFORE signalling completion, then publishes a message naming runId, stage
  completed, stage output ref, tenant + user, provider/broker provenance, next
  stage; the next stage subscribes and reads the stored output; idempotency via
  stage checkpoint first; out-of-order waits/re-queues, never fabricates).
  Do NOT re-file it; the research application is the new OODA issue.

## 4. Checkpoints — where they live, what views them

- `StageCheckpointStore` over the instances store
  (`createJobPipelineStageCheckpointStore`, `jobPipelineEngine.ts:1691`) —
  DO SQLite in production, D1 mirror for run records. The checkpoint is the
  resume truth (`resumeJob` requires it, else `job_no_checkpoint`).
  Per-stage terminal rows also persist in the stage-event journal (DO SQLite /
  D1 mirror, #6028/#6202).
- What views them today: NOTHING directly. The OODA stage panel reads checkpoint
  + stage-event journal but shows only status/duration/descriptor
  (`readResearchStages`, `researchScreenEngine.ts:457`). WorkflowRunsPanel
  references `"engine-checkpoint"` as a `recordedBy` and offers "Resume this
  stage from its checkpoint" — but no surface shows a checkpoint's CONTENTS
  (which units ran, attempts, artifact keys, resume position).
- Filed as an ENGINE issue (#6324): one checkpoint read route + viewer in
  Workflow Runs run detail.

## 5. Stage outputs — where they live, what views them

- Engine artifacts store (`stores.artifacts.getArtifact` on all three adapters:
  D1, DO SQLite, in-memory); keys `<keyPart(path)>/output`,
  `<keyPart(path)>/stage-output`, `<keyPart(path)>/shard-…/output`
  (`jobPipelineEngine.ts:608,3327,3445`); the run record carries `artifactKeys`.
- What views them today: the OODA page shows only DESCRIPTORS (`resultRef`) per
  stage. Downloads: #6344 (engine — one stage-artifact download route, filed,
  under #6324) + #6356 (OODA — per-stage CSV production on the OODA page,
  filed, under #5109). No INLINE view of a stage's output content exists.
- Filed as an OODA issue (#5109): inline stage-output viewer on the OODA page
  stage panel, via #6344's route, in #6362's component slot.

## 6. Run ledger scoping

- Reports are owner-scoped by `userLogin` (`listReports`, `runLedgerReads.ts`:
  "owner-scoped by userLogin, exactly like the DO read"); async jobs are
  session-scoped (`listAsyncJobs`); the engine's D1 job run records carry NO
  login and are deployment-level rows, "never attributed to the signed-in user"
  (`src/supra/supraflo/core/workflowRuns.ts` header).
- There is NO view showing runs across sessions for the same user, across users
  of a tenant, or across tenants. The tenant/membership model exists
  (`iaaa-membership:` KV) but no ledger view uses it.
- Filed as an OODA issue (#5109): define the scoping model (owner vs
  tenant-admin vs platform-admin — a privacy decision, not just a filter) + the
  three views. Read-path fixes stay with #6369/#6370/#6371.

## Filings (all verified by read-back 2026-11-23: open, `lane:clo-arsi`, parent via `get_parent`)

| Gap | New issue | Home | Reasoning |
|---|---|---|---|
| Orchestration ownership + undriven workflow residency | **#6375** | #5109 (OODA) | Research-specific: which residency executes research; engine cross-ref |
| Concurrency matrix + premise correction | — (**#6332 extended**, body updated, labels intact) | #5109 (already) | #6332 already owns the concurrency decision; no duplicate |
| Research stages as queue-driven producer/consumer | **#6376** | #5109 (OODA) | Research application of #2870's universal rule; engine consumer seam is a dependency |
| Checkpoint viewer | **#6377** | #6324 (engine) | Checkpoint store is engine-owned, generic across families |
| Stage-output viewer (inline) | **#6378** | #5109 (OODA) | OODA page surface; download route is #6344, CSVs are #6356 |
| Multi-session / multi-user / multi-tenant ledger views | **#6379** | #5109 (OODA) | Ask is research runs in the ledger; scoping may generalize later |

Note: the first filing run created #6375 but died parsing the minimal
`{"id","url"}` create response (known shape — the number lives in the URL);
#6375 was verified by read-back before the remaining four were filed. No
duplicate was created.

De-dup reads (bodies, not titles): #6332 (concurrent OODA jobs — extended, not
re-filed); #6344 (stage-artifact download route — owns the download half, not
the inline view); #6356 (per-stage CSVs — owns production, not the viewer);
#6362 (stage controls — controls only, no output viewing); #2870 (universal
pub/sub rule — owned by CFO lane, not re-filed, not touched); #3958
(job-pipeline-events consumer routing), #5784 (queue-consumer trigger), #5788
(per-workflow concurrency tuning) — reused, not re-filed; #6368 (demo —
depends on the visibility issues); #6369/#6370/#6371/#6372 (ledger read paths —
the scoping issue owns the model, not the read paths); #6355 (stage-output
artifact read); #6337 (cross-family survey); #6325 (partial outcomes); #6327
(shardKey); #6333 (exec-vars surface); #6336 (combination matrix).
