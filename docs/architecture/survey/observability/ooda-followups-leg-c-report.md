---
type: survey
status: snapshot
domains: [observability, application, agentic]
capabilities: [SupraLin, SupraRes, SupraTik]
issue: null
adr: []
---

# Leg C — AOP + OTEL at the engine level (OODA follow-ups programme)

- **Leg:** C (AOP + OTEL at the j-stack engine level)
- **Date:** Mon 2026-11-23
- **Fresh main head:** `581115c91f28dca128d7e5792c78dbaed0b14035` — "fix(6258): record the id-migration on post-login alias conflict", 2026-11-23T22:17:07Z (verified via GitHub MCP `list_commits`, Qunsultant/cfagent). All file:line evidence below is read from this head via authenticated MCP `get_file_contents` / `search_code` (no local tree used; a tree fetched hours earlier is not main).
- **Method:** RCA + draft issue bodies ONLY. No repo files edited, no push, no PR, no issues filed. The coordinator files the issues.
- **Scope note:** Fix 2 (job-spec exec modes, `researchJobConfig.ts` / `researchPipelineJobs.ts` / `jobDefinitionCatalog.ts`) is being prepared in parallel by another subagent; those files were not touched and this leg has no dependency on Fix 2.

## Answer to the user's question (short version)

**How much of OODA is AOP-enabled and OTEL-enabled? Almost all of it — at the engine level, not per job.** The premise in the task brief ("the logging seam today is NOT OTEL") is stale: real OTEL logs, metrics, and traces have shipped (#5081/#5082/#2808-S3) and, since #6250 (closed 2026-11-23), **one factory wires all three signals onto every executing host**, so OODA/research runs emit `job.run.settled` on all three signals with no per-job wiring. AOP at the engine level is likewise mostly there: the engine has exactly two join points (`runSettledObserver` + `journal`), and logging / metrics / tracing / retry / config / coded messages all ride them or adjacent one-home seams.

**Genuinely new engine-level gap: exactly ONE.** A run is not one trace: the engine's settle info carries no start time, duration, or traceparent, and the step journal carries no run context — so the run span is a zero-duration marker and every step span is a root span (one trace per step). Nothing in #6324, #2808 (zero sub-issues), or anywhere else files this. One draft issue below, under #6324.

Everything else the survey turned up is already covered: breaker/pacing → #3956; audit aspect → #5088; per-module wrapper adoption → #5088; transactional semantics → #6335/#3964; delivery suppression → #6329; timed_out retry → #6326; R2 archive dry → #6146; exec-vars inventory → #6333/#6343.

## Pre-reads (verified first, per brief)

- **#5119 (AOP compliance, under #5109): CLOSED 2026-11-17**, closed by PR **#5144 MERGED** (`feat(#5119): externalize research job AOP config and coded outcome messages`). Scope was the *research job*, not the engine: `src/config/researchJobConfig.ts` (OODA budget, 21:00–21:30 guard, concurrency/retry caps), coded `FAILURE_RESEARCH_*` entries in `src/outcomes/outcomeCatalog.json`, `assertResearchAopCompliance` + `createStructuredLogger` wired into `src/supra/supraflo/adapters/researchPipelineJobs.ts`, pins in `tests/research_aop_5119.test.ts`. Nothing in #5119 touches the engine's join points — engine-level AOP was still open, which is what this leg answers.
- **#3956 (Pacing/breaker/quota/adaptive demotion in the engine, parent #3549): OPEN.** Scope is exactly the engine breaker/pacing gap (pacing tiers label-only, engine has zero breaker/quota/429/demotion/backpressure). Reuse for any breaker/pacing gap found here.
- **#6324 (J-Stack Improvement programme container, under #5272): OPEN**, 15 sub-issues, all OPEN: #6325 (N1 partial outcome), #6326 (N2 retry timed_out), #6327 (N3 shardKey), #6328 (N4 alpaca breaker for research), #6329 (N5 deliver suppression), #6330 (N6 direct_rollback), #6332 (N7 concurrent jobs decision), #6333 (N8 exec vars + UX), #6334 (N9 analyze budgets), #6335 (N10 transactional decision), #6336 (N11 combo pins), #6337 (N12 direct-caller survey), #6338 (N13 Inngest/Restate evals), #6342 (analyze direct-call contract), #6343 (exec-vars inventory). None covers AOP/OTEL trace-linking. #6333/#6343 read: N8 owns the consolidated exec-vars surface; OTEL switches are already externalized (see OTEL map), so N8's inventory should list them as already-externalized, not re-externalize them.

## AOP coverage map (engine level)

The engine (`src/services/jobPipelineEngine.ts`, 4037 lines) has **exactly two join points**. Verified by grep on fresh main: `runSettledObserver` 2 hits, `journal` 9 hits, `breaker` **0**, `audit` **0**, `metering` **0**, `traceparent` **0**, `otel` 1 (a comment at :4013).

| Concern | Join point today | File:line evidence | Status at engine level |
|---|---|---|---|
| Logging | `runSettledObserver` + `journal` → S1 OTel logging observer | engine :295, :312; `src/observability/otelJobPipeline.ts` :65–88, :126–164 | ✅ COVERED (S1 #5081 closed) |
| Metrics / metering | Same two seams → S2 metrics observer | `src/observability/otelJobPipelineMetrics.ts` :58–76, :94–130 | ✅ COVERED (S2 #5082 closed). No separate `metering` identifier exists in the engine — metering IS this observer. |
| Tracing / correlation | Same two seams → S3 traces observer | `src/observability/otelJobPipelineTraces.ts` (whole file) | ⚠️ PARTIAL — spans exist, but unlinked (see Gap 1). S3 filed under #2808. |
| Retry | Per-node `retryBucket` via `pipelinePolicy`, resolved once per stage contract; env resolution #4782 S3 | engine :316–330 (policy/env), :2924–2966 (bucket validation + resolution) | ✅ COVERED except `timed_out` never retried → filed #6326 (N2). |
| Breaker | NONE in the engine. `withBreaker` is a call-site decorator | `src/breakers/breakerDecorator.ts` :38–48; wired at `etrade.ts`, `nasdaqListings.ts`, `publicData.ts`, `marketDataBreakerWrapper.ts`; NOT on either research-feed leg | 🔁 REUSE #3956 (engine half) + #6328 (research leg, filed). Do not file. |
| Audit | NONE in the engine. Audit rides manual `iaaaAudit()` calls + hash chain, not an interceptor | `src/security/iaaaAudit.ts`; 14-aspects doc: "Audit (manual `audit()` calls + hash chain, not interceptor-driven)" | 🔁 REUSE #5088 S9 (one aspect per capability, incl. audit). Do not file. |
| Transaction | `withTransaction` aspect exists; engine transactional semantics undecided | `src/aspects/transactionAspect.ts`; 14-aspects Q3 (ENFORCED for stores) | 🔁 REUSE #6335 (decision, filed) + #3964. Do not file. |
| Pacing | Tiers declared, dead (no consumer); only real pacing is the Alpaca outbound token bucket (provider-side) | `src/workflows/stageRunnerPorts.ts` :62–64, :330–333; #3956 body | 🔁 REUSE #3956 (engine half) + #6333 (UX/testing half). Do not file. |
| Delivery suppression | One module `(runId, destination)`; research deliver does not use it | `screenDeliverySuppression.ts` (per #6324 container survey) | 🔁 REUSE #6329 (N5, filed). Do not file. |
| Config externalization | Research job config (#5119); OTEL five-level switches; pipeline policy | `src/config/researchJobConfig.ts`; `src/config/otelModes.ts`; engine :316–330 | ✅ COVERED. Consolidated surface is #6333 (filed). |
| Coded messages | Outcome catalog; research codes via #5119 | `src/outcomes/outcomeCatalog.json`; S7 #5086 closed | ✅ COVERED. |
| Auth / scoping | NOT an engine join point; lives at agent/route boundaries (owner identity, locks, scope gates) | `src/workflows/screenRunAspects.ts` header (stock-screen map); 14-aspects doc (Security wrapper exists, ~0 call sites) | 🔁 REUSE #5088 S9. Do not file at engine level. |
| Durability | Per-stage in-memory option shipped; durability is not an overridable axis | #5282 closed; folds into #6333 (G8) | 🔁 REUSE #6333. Do not file. |

### The aspects layer as it stands (AOP idiom — sound, thin adoption)

- `src/observability/aspects.ts` (299 lines, #1743): `withObservability` + `withRequestObservability` — tracing → logging → metrics → correlation in one wrapper, sink-failure never fails the call.
- `src/aspects/`: `loggingAspect.ts`, `transactionAspect.ts`, `errorCodes.ts` (684 lines, shrink-only per 14-aspects Q2 ruling — folds into the single outcome catalog), `nodeAsyncHooks.d.ts`.
- `src/outcomes/outcomeAspects.ts`: the #817 founding wrappers (`withLogging`, `withExceptionHandling`, `withSecurity`, `codedMessage`).
- `src/workflows/screenRunAspects.ts`: the ONE file containing the literal string `joinPoint` on fresh main (plus its test) — and it is a **stock-screen-only** map (9 concerns → join points, wired at `ScreenerAgent.runScreen`). There is **no engine-level aspects map**; the engine's map in code is the factory + the three OTel observer modules. That is #5088's scope to inventory, not a new filing (see gap register).
- Wrapper adoption, verified on fresh main (not trusted from the doc): `withObservability(` 6 hits total (2 src call sites: `src/observability/scheduledJobOutcomes.ts`, `src/services/goalScreenWorkflowSubmission.ts`); `withLogging(` 0 call sites outside its definition per the 14-aspects doc baseline; `withTransaction(` 3 direct. The 14-aspects doc states this honestly: "The idiom is sound and the coverage is thin." **At the engine level specifically, adoption is NOT thin** — the factory wires the observers for every executing host (see wiring table). The thinness is per-module call sites, owned by #5088.
- Fit-gap 16-aspect stack (`docs/architecture/domains/code/14-cross-cutting-aspects.md` + `docs/architecture/domains/code/aop-fit-gap-analysis.md`): still absent as aspects — multi-tenancy context propagation, guardrails (prompt-injection/DLP as interceptors), cost tracking around LLM calls. Q7 (tracing/correlation/metrics as one interceptor) is **partial — "propagation across queue/workflow boundaries was the stated gap and remains open"** — this is the same family as Gap 1 below.

## OTEL coverage map (engine level)

Three signals, one composition, wired once. The composition lives in `src/observability/otelJobPipelineObservers.ts` (#6179, closed): `createOtelJobPipelineObserverDeps` / `createOtelJobPipelineObservers` / `getOtelJobPipelineObservers` (cached per env object) / `resolveJobPipelineControlObservers` (the factory resolver). Chain order mirrors the ScheduledAgent host exactly: run-settled observer logging → metrics → traces; journal wraps traces → metrics → logging → inner (a host's pre-existing journal is kept as the inner journal, never replaced; #6250). Every observer checks the per-domain `j1j7` gate first and no-ops when OFF; every observer is best-effort and can never fail, retry, or duplicate a run's records.

| Signal | What is emitted | File:line evidence | Status |
|---|---|---|---|
| Logs (S1, #5081 closed) | One `job.run.settled` log per terminally settled run (info/warn/error by state); `job.stage.step.started` / `.completed` / `.failed` with `durationMs` per step | `src/observability/otelJobPipeline.ts` :65–88, :126–164; via `createStructuredLogger`, component `job-pipeline` | ✅ LIVE (gated by j1j7, ON by default) |
| Metrics (S2, #5082 closed) | `job.runs` (run-settled count, via `recordJobRunSettled`); `job.stage.steps` + `job.stage.step.duration` (per step, via `recordJobStageStep`) | `src/observability/otelJobPipelineMetrics.ts` :58–76, :94–130 | ✅ LIVE (same gate). No run-duration metric exists — consequence of Gap 1 (no start time in the settle info). |
| Traces (S3, #2808) | One `job.run.settled` span per settled run; one `job.stage.step` span per step (nested via active OTel context) | `src/observability/otelJobPipelineTraces.ts` (whole file) | ⚠️ LIVE BUT UNLINKED (see Gap 1) |
| Export | OTLP/HTTP JSON; destinations Analytics Engine + R2 + console (all ON in config); Grafana Cloud OTLP fan-out leg behind `backend.enabled` | `config/otel.json`; `src/observability/otelBackend.ts` (fan-out: archive first, Grafana POST second best-effort, never changes status/throws); ingestion routes `/api/otel/v1/logs|metrics|traces` | ⚠️ HEALTH UNKNOWN LIVE — R2 archive dry since 2026-11-20 → #6146 (open, reuse). Whether AE/Grafana receive is not determinable from the repo (see "Could not determine"). |
| Switches / gates | Five levels: master → per-signal exporter → per-domain → per-domain level+sampling → per-destination (#5138). Resolution run > session > user > runtime (D1, #5086) > env > config file > built-in safe default (all OFF). Invalid fails closed to OFF with coded OBS-1001. | `src/config/otelModes.ts` (header documents all five levels); `config/otel.json` | ✅ COVERED. Only `j1j7` is ON (`enabled: true, level INFO, samplingRatio 1`); `iaaa`, `market-data`, `mcp-a2a`, `payments`, `platform`, `scheduler`, `stock-copilot` all OFF by design. |
| Trace context propagation (inbound) | W3C `traceparent` IS propagated in orchestrator / A2A / MCP / mesh (turn tools read the turn's traceparent; `funnelTraceIdForRun` makes the screen-run funnel `trace_id` the workflow traceparent's trace-id, `src/workflows/screenRunAspects.ts`) | `search_code "traceparent"`: 112 hits (orchestrator, asyncJobs, mcpChatNlq, …) | ✅ COVERED at the turn/chat layer. ❌ NOT carried into engine runs (Gap 1: engine has 0 `traceparent` hits). |

### Host wiring table (all executing hosts verified on fresh main)

The one factory is `src/services/jobPipelineControlFactory.ts` (#6250, **closed 2026-11-23T15:01:57Z**): `createJobPipelineControl(deps, {env|otel})` (:146–159). Pinned by `tests/job_pipeline_control_factory_6250.test.ts` (:266–320): the engine keeps exactly one `new JobPipelineControl(` (inside its bare factory); the Worker entry registers the env→observer resolver (`src/server.ts`, `setJobPipelineControlOtelResolver`); the factory never imports the OTel provider chain as a value (vite browser bundle cannot include Node `async_hooks` — PR #6261 lesson). Where no resolver is registered (browser bundle, unregistered tests) an `env` control is **bare — silent but safe** (:73–76, :181).

| Host / dispatch site | Wiring | Evidence |
|---|---|---|
| Research dispatch (OODA) | `env` passed → OTel wired | `src/workflows/researchScreenEngine.ts` :274, :293–294 ("ONE factory, with the caller's env … this run emits `job.run.settled`") |
| Research stage re-run | `env` passed → wired | `researchScreenEngine.ts` :619, :631–632 |
| MCP research dispatch | `env` passed → wired | `src/mcps/openaimp/researchJobCommands.ts` ("with the caller's env: the run emits `job.run.settled`") |
| ScheduledAgent host (incl. research steps in its registry, #5237) | `env: ctx.env` → wired; pre-existing feed-run observer chained FIRST | `src/agents/scheduledTasksPipeline.ts` :536–587, :848–884 |
| ThinkWorkflow host | `deps.env` → wired; workflow step journal threaded as inner journal | `src/workflows/jobPipelineWorkflowFlow.ts` :75–80 |
| Screener workflow | `{ env: this.env }` → wired | `src/workflows/screenerWorkflow.ts` |
| Options screen engine | `otel` set → wired | `src/workflows/optionsScreenEngine.ts` |
| Options stage control (executing ops) | `env` passed → wired | `src/supra/supraflo/core/optionsStageControl.ts` :544–572 |
| Goal screen / manual options screen | `otel` set → wired | `src/services/goalDrivenScreen.ts`; `src/agents/routes/etradeOptionsScreen.ts` |
| Async-job orphan settle | `runSettledObserver` invoked directly | `src/agents/orchestrator/asyncJobs.ts` |
| Research read-only stages view | Bare BY DESIGN (no run executes) | `researchScreenEngine.ts` :461–474 (comment says so) |
| Options stage control (reader) | Bare BY DESIGN (read-only) | `optionsStageControl.ts` :381–387 |
| In-memory / test hosts | Bare BY DESIGN (no env, no durable sink; no run executes) | `src/services/stageInMemoryExecution.ts`; `src/workflows/inMemoryWorkflowAdapter.ts` |

The S3 header's "workflow / options / in-memory hosts are not yet wired — same helper, later slice" is **stale**: #6179 delivered the shared helper and #6250 delivered the one factory. Every executing host is wired. The only remaining unwired-by-design cases execute no runs.

## Gap register (engine level only)

### Gap 1 — NEW, file it (the one draft issue in leg-c-issues.md)

**One trace per run: the engine has no run-context seam, so runs are unlinked.**

- **Evidence (fresh main):**
  - `JobRunSettledInfo` (`src/services/jobPipelineEngine.ts` :398–412) carries `jobId, runId, trigger, state, error?, kind?, originRunId?` — **no start time, no duration, no traceparent, no tenant/user**. A run's settle event therefore cannot say how long the run took or which trace it belongs to.
  - `JobStepJournal.do(name, fn)` (`engine` :312, used :3835–3868) carries only the step name — **no run context**. A step span cannot stamp `runId`/`jobId` and cannot nest under a run span.
  - The engine has **0 `traceparent` hits**; the engine's queue publisher seam (`engine` :297, `publisher: MessagePublisher | null`) carries no trace context, so a run dispatched via queue / workflow / scheduled tick starts a fresh trace instead of joining its trigger's trace.
  - The S3 module states this itself (`src/observability/otelJobPipelineTraces.ts` header, "Seam honesty"): "the engine's journal seam carries no run context (JobStepJournal.do receives only the step name) and the run-settled info carries no duration or traceparent — so a step span is a root span (one trace per step) and the run span is a zero-duration marker at the settle moment. Linking a run's steps into one trace needs a run-context seam in the engine (a later slice, not S3)."
- **Consequences today:** every `job.stage.step` span is a root span (one trace per step); the `job.run.settled` span is a zero-duration marker; a run cannot be followed end-to-end in Grafana; no run-duration metric can exist (`job.runs` is count-only); the #2808 requirement — "An event that cannot be linked to its parent trace is a gap, not an acceptable variant" — is unmet for engine runs.
- **Reuse assessment — genuinely new:** #2808 (the tracing programme) **has zero sub-issues** (verified `get_sub_issues` → `[]`); `search_issues "traceparent propagation engine"` returns only unrelated #3959; no #6324 sub-issue (N1–N13, #6342, #6343) covers it; #5088 is aspects alignment, not trace linking. **Reuse class: enhancement** — extends the existing `runSettledObserver` + `journal` seams and the S3 observers; no new signal, no new store, no new UX surface. File under **#6324** (engine-level, not per-job, not under #5109), with #2808 as the programme requirement it slices.
- **Scope for the draft:** (a) engine seam — add start time (+ duration) and traceparent to `JobRunSettledInfo`, thread run context through `JobStepJournal.do`; (b) dispatch — accept/propagate an inbound traceparent at dispatch (HTTP handler → engine dispatch; queue publisher message; workflow start params; scheduled tick); (c) observers — run span becomes a real span with duration, step spans become children of the run span and stamp `runId`/`jobId`; metrics observer records run duration through the same seam. Full body in `leg-c-issues.md`.

### Gaps checked and NOT filed (reuse — do the work there)

| Candidate gap | Covering issue (verified state) | Why not filed |
|---|---|---|
| Engine breaker / pacing / quota / adaptive demotion | #3956 OPEN (parent #3549); research-feed leg #6328 OPEN (filed) | Already owned. Engine half is #3956; filing again would duplicate. |
| Audit as an engine aspect (no engine audit join point) | #5088 S9 OPEN (parent #5080): "one aspect per capability (logging, metrics, tracing, error-reporting, audit, recording)" | Already owned. |
| Per-module `with*` wrapper adoption thin (withLogging 0 call sites, withObservability 2 src call sites, withTransaction 3) | #5088 S9 OPEN (acceptance: "a grep proves no per-module telemetry hook duplicates an aspect") + programme #1969 | Already owned; engine-level adoption is complete via the factory, thinness is per-module. |
| Transactional semantics for the engine | #6335 OPEN (decision, filed) + #3964 (compensation, forward-only) | Already owned/filed. |
| Research deliver suppression unverified | #6329 OPEN (N5, filed) | Already filed. |
| `timed_out` never retried | #6326 OPEN (N2, filed) | Already filed. |
| Partial-run outcome | #6325 OPEN (N1, filed) | Already filed. |
| Exec vars consolidated surface + inventory | #6333 OPEN + #6343 OPEN (filed) | Already filed; OTEL switches are already externalized, list as such in the inventory. |
| OTel R2 archive dry since 2026-11-20; export health unknown | #6146 OPEN (parent #5080) | Already owned; live diagnosis belongs there. Gap 1's live verification depends on #6146's export path being healthy (noted as a verification dependency, not a code blocker). |
| One attribution envelope (tenant/user/session/action on every event) | #6100 OPEN (parent #5080) | Already owned; overlaps Gap 1's tenant/user fields — Gap 1 carries only run/trace context, #6100 carries attribution. No overlap in scope. |
| Engine aspects map (no `SCREEN_RUN_ASPECTS`-style map for the engine) | #5088 S9 OPEN (inventory per-module hooks into the aspects layer) | The factory + observer modules ARE the map in code; a map module is #5088's inventory work. |
| Multi-tenancy / guardrails / LLM cost-tracking as aspects (absent per fit-gap doc) | #5088 S9 (aspects layer) + #2808 (trace kinds incl. agent/action) | Programme-owned, not engine-join-point work; no new filing from this leg. |

### Verified non-gaps (stated so they are not re-surveyed)

- **Bare controls in the browser bundle:** by design and documented (factory :73–76). No run executes in the browser — execution is server-side where the resolver is registered. Residual risk only: if a run ever executed in a browser context it would be silently unobserved; the factory test already pins the bare-control behavior (`tests/job_pipeline_control_factory_6250.test.ts` :226).
- **Only `j1j7` domain ON:** by design (`config/otel.json`; `otelModes.ts`). Engine telemetry is the `j1j7` domain; other domains OFF is the intended default, not a gap.
- **In-memory / read-only hosts unwired:** by design; no run executes there.
- **Grafana backend switch:** `config/otel.json` `backend.enabled` is `true` in the file, but the file's own `_comment` says "enabled false (the default: telemetry stays on the free-tier path until the owner sets the one Worker secret and flips the switch)". Value/comment drift — the comment is stale relative to the value, or the value was flipped without updating the comment. Flagged as an observation for the coordinator (#5164 owns the backend); not a new filing. If the switch is ON but `GRAFANA_CLOUD_API_KEY` is unset, the backend no-ops with a once-per-day coded OBS-1002/1006/1012 + audit event and the free-tier path carries on (`otelBackend.ts` header) — live state unknown, see below.

## Programme / issue state used (all read back 2026-11-23)

- #5080 [program] Observability — OPEN. Slices: #5081–#5086 CLOSED; #5087 S8 dashboard OPEN; #5088 S9 AOP alignment OPEN; #2808 tracing programme OPEN (0 sub-issues); #5138, #5164, #5169 CLOSED; #5264, #6098, #6100, #6146, #6155 OPEN; #6179 CLOSED; #6250 CLOSED 2026-11-23T15:01:57Z.
- #6324 container OPEN, 15 sub-issues all OPEN (listed in Pre-reads).
- #3956 OPEN (parent #3549). #5119 CLOSED, PR #5144 MERGED.

## Could not determine from the repo alone (needs the parent's browser / live check)

1. **Whether Analytics Engine is still receiving** (logs/metrics/traces) — #6146's open unknown; the R2 archive is only one destination and AE is not queryable from this session. If AE is also dry, the failure is upstream of the fan-out; if AE is live, it is the R2 transport specifically.
2. **Whether Grafana Cloud actually receives** — `backend.enabled: true` in `config/otel.json`, but whether the `GRAFANA_CLOUD_API_KEY` Worker secret is set, and whether linked (or any) traces appear in Grafana, is a live fact. A missing key means the backend leg silently no-ops (once-per-day coded message + audit event only).
3. **Whether a real OODA run's spans appear linked or unlinked in Grafana** — the code says unlinked (Gap 1), but the live trace view is the proof; also whether `job.run.settled` logs appear for the 2026-11-23 manual OODA runs (the factory header notes Grafana had zero `ai-search-agent` logs for a normally-settling OODA run before #6250 — post-#6250 live confirmation is still owed).
4. **The `backend.enabled` value-vs-comment drift** — needs the owner to confirm intent (ON with secret set, or comment-correct OFF). This is a one-line clarification, not a code change this leg files.
5. **Live export health generally** — no live log/metric/trace volume was observable from the repo; #6146's evidence (350 archived objects; traces 3 files, 1/day, 4 lines each) suggests the traces signal is barely emitting in prod, but the archive is a lagging indicator, not proof of the live path.

## Files produced

- `~/workspace/ooda-followups/leg-c-report.md` (this file)
- `~/workspace/ooda-followups/leg-c-issues.md` (one draft issue body, Gap 1, for filing under #6324)
