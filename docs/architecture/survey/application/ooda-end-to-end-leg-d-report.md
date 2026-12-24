---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraFlo, SupraRes]
issue: null
adr: []
---

# Leg D — J-stack engine exec-mode palette (read-only survey)

- **Tree:** `~/workspace/ooda-end-to-end/cfagent-main/` (fresh main, fetched 2026-11-23 ~20:51 UTC; not re-fetched)
- **Date of survey:** 2026-11-23 (EST, afternoon)
- **Scope:** enumerate the engine's ACTUAL exec-mode palette as it exists on fresh main; how the research job is specified today; assessment against the resilience goal (never fail on slow network, small quota, or any limiting factor); gaps; and — per the 15:55 EST extension — whether the two OODA entry points resolve to the same job spec and exec modes. Sequence per the 15:57 EST direction: the OODA page URL first, the run-ledger button second.
- **Method:** read-only. No code edited, nothing pushed. Every claim below carries a `file:line` citation into the surveyed tree. Line numbers are from the files as read during this survey.

## 0. Headline findings (read this first)

1. **The URL path already routes through an engine job with a job spec.** The premise in the follow-up — "a direct `runResearchPipeline` call has no spec, the fix creates the routing" — is **not** how fresh main behaves. The OODA page's "Run research now" posts to `POST /api/research/run`, which dispatches `research:<runId>` on `JobPipelineControl` from the catalog `research` spec by default. The direct `runResearchPipeline` call still exists, but it lives **inside** the engine's `analyze.ooda` step (via the agent turn), not as a bypass around the engine. The only bypass is the emergency `direct_rollback` flag (see §6.4). **So the fix does not need to create routing; it needs to change the spec's exec modes (and the agent-turn seam, which is the in-flight #5109 work).**
2. **Both entry points resolve to the SAME job spec and the SAME exec modes.** The ledger OODA button and the OODA page button both POST to `/api/research/run` with the same server handler and the same `dispatchResearchEngineRun`. The only difference is the request body: the page posts an explicit `{brokerId, mode}` selection; the ledger posts `{}` and inherits the tenant default venue — which is exactly the #6301 blank-broker seam (§6.3).
3. **The research job today runs on the bare defaults.** Its spec sets `sequential / batch / async / monolith` — identical to `DEFAULT_JOB_EXECUTION_MODE` — with no per-stage overrides, no timeouts, no fan-out cap, no retry-bucket choice, no shards. Every resilience-relevant behaviour it currently gets comes from global defaults, not from a deliberate choice (§2).
4. **The palette covers retries, timeouts, sharding, pause/resume/replay, and delivery suppression — but NOT partial-run outcomes, NOT inter-call pacing delays, and NOT a queue/backpressure mode.** The three resilience requirements map as: (a) slow network — partly covered (retries + breaker + timeouts), with a hole (timeouts are never retried); (b) small quota — weakly covered (sharding + sequential + breaker exist, but there is no delay/rate knob and the pacing-tier field is dead config); (c) partial failure — **not covered at run level** (a failed shard fails the whole run; recovery is resume, not partial settle). Gaps are listed in §4 and §7(iii).
5. **The circuit breaker is not an engine exec mode.** It lives at provider call sites, and it is **not verified wired** into the research feed path (§1.9, gap G6).

---

## 1. The palette — every mode/field the engine exposes

### 1.1 The four execution-mode axes + durability (`JobExecutionMode`)

Defined at `src/data/jobPipelinePorts.ts:66-101`. Resolved/validated at `src/services/jobPipelineConfig.ts:117-175` (`resolveExecutionMode`, `assertExecutionModeSupported`).

| Axis | Values | Default | What it does | Research today |
|---|---|---|---|---|
| `concurrency` | `sequential` \| `parallel` | `sequential` | How a node's children and shards fan out (`src/data/jobPipelinePorts.ts:66-67`). Parallel stages fan out up to the cap (§1.4); sequential runs one unit at a time. | `sequential` (explicit in spec) |
| `pacing` | `batch` \| `online` | `batch` | `batch` = all input items in one pass; `online` = item-by-item as a stream (`src/data/jobPipelinePorts.ts:68-69`). Carried onto the stage-runner stage (`src/services/jobPipelineEngine.ts:2939`, `pacing: mode.pacing`). | `batch` (explicit in spec) |
| `delivery` | `sync` \| `async` | `async` | `sync` = the dispatcher awaits the terminal state; `async` = it returns a run handle (`src/data/jobPipelinePorts.ts:70-71`). | `async` (explicit in spec) |
| `shape` | `monolith` \| `sharded` | `monolith` | `monolith` = one execution unit; `sharded` = one unit per configured shard key (`src/data/jobPipelinePorts.ts:72-73`). | `monolith` (explicit in spec) |
| `durability` (optional) | `durable` \| `in-memory` | `durable` (absent = durable; `resolveExecutionMode` only adds the key when present, `src/services/jobPipelineConfig.ts:140-143`) | `durable` = persistent DO/D1 checkpoints (default); `in-memory` = explicit opt-in ephemeral execution (`src/data/jobPipelinePorts.ts:74-82`). In-memory stages get the explicit no-guarantee contract: `durable: false, resumable: false, checkpointSurvivesRestart: false, journalReuse: false` (`src/data/jobPipelinePorts.ts:74-82`, `src/services/jobPipelineConfig.ts:154-167`). | Not set (durable by default) |

**Combination rule — the one named refusal.** `online` pacing × `sync` delivery is refused with `job_execution_mode_unsupported` ("a synchronous dispatch cannot await the terminal state of an online (streaming) run. Use delivery `async` for online pacing") — `src/services/jobPipelineConfig.ts:158-175`. Every other combination is executable. The refusal is enforced at define time (`resolveJobDefinition`, `src/services/jobPipelineConfig.ts:393`) and at every dispatch (`dispatchResolved`, `src/services/jobPipelineEngine.ts:1108`; also `resumeJob`/`replayJob`, lines 1172, 1243). There is no silent downgrade.

**Per-node overrides.** Any node may override any axis via `executionMode?: Partial<JobExecutionMode>`, merged over the job's resolved mode at dispatch (`src/data/jobPipelinePorts.ts:162-163`; merge in `src/services/jobPipelineEngine.ts:3273-3281`, `effectiveMode`). A stage's own mode wins over the job's, per axis (`src/supra/supraflo/adapters/researchPipelineJobs.ts:466`, comment on #5916).

### 1.2 Sync vs async / queued execution

- **Job-level delivery** (§1.1) shapes only the dispatch contract. `JobPipelineControl.runJob` (`src/services/jobPipelineEngine.ts:1020-1130`): `sync` awaits the outcome (`dispatch.completion`); `async` returns `{ jobId, runId, state: "queued", completion }` — a handle whose `completion` promise resolves when the run settles (`src/services/jobPipelineEngine.ts:372-380, 1126-1130`). The same branch exists in `resumeJob` (lines 1193-1197) and `replayJob` (lines 1261-1265).
- **"Async" is not "queued behind a worker".** `dispatchResolved` mints a run id and starts `executeRun` immediately (`src/services/jobPipelineEngine.ts:1092-1130`); there is no queue, no queue depth, and no cross-run concurrency cap in the engine — a second dispatch while a run is `queued`/`running`/`paused` is refused with `job_already_running` (`src/services/jobPipelineEngine.ts:1099-1107`). So async delivery gives the caller a handle, not backpressure. Real queueing (if wanted) lives outside the job spec — e.g. the `mas_async_jobs` bridge / alarm drivers — not in this palette.
- **Research in practice behaves synchronously at the HTTP layer.** `dispatchResearchEngineRun` builds the control with `invocation: "sync"` (line 289) and **awaits** `dispatch.completion` before returning (lines 312-313: `const dispatch = await control.runJob(engineJobId, …); const runOutcome = dispatch.completion ? await dispatch.completion : null`). So even though the spec says `delivery: "async"`, a POST to `/api/research/run` does not return until the run settles (or fails). The spec's `async` only matters to `runJob`'s return contract, which the dispatch then overrides by awaiting.
- **Invocation driver.** `StageRunnerInvocation = "sync" | "async-alarm" | "workflow-shard"` (`src/workflows/stageRunnerPorts.ts`, `StageRunnerRunInput.invocation`); the research dispatch and the research stage re-run both use `"sync"` (`src/workflows/researchScreenEngine.ts`, control creation sites). The invocation is recorded on the plan (`src/workflows/stageRunnerPlan.ts:79`) and distinguishes drivers, not execution semantics, in the surveyed code.

### 1.3 Pacing (rate limiting, delays between calls)

- **What exists:** only the `batch`/`online` axis (§1.1). `batch` feeds the whole item list in one pass; `online` feeds item-by-item with each item's output chaining to the same item of the next step (`src/workflows/stageRunnerPorts.ts:190-200`, `StageRunnerStage.pacing`). For the research job this axis is **inert as specified**: the research nodes carry no `inputs.items`, so there is no item stream for either pacing to shape; the run is a single unit per stage.
- **What does NOT exist:** there is **no inter-call delay, no requests-per-second, no min-interval, and no quota-aware pacing knob** anywhere in `JobExecutionMode`, `JobNodeConfig`, or `pipelinePolicy`. Nothing in the palette says "wait N ms between provider calls". (Gap G2.)
- **Pacing tiers — declared but dead on this path.** `StagePacingTier = "fast" | "slow" | "crawl"` with default `"fast"` (`src/workflows/stageRunnerPorts.ts:52-58`); the comment says slow/crawl units are "queued, never retried tightly". But: (a) `stageForNode` — the function that compiles a job node into a runner stage — never sets `pacingTier` on the compiled stage (`src/services/jobPipelineEngine.ts:2892-2947`: it sets `stage`, `execution`, `timeoutMs`, `pacing`, `maxParallel`, `retryBucket` — no `pacingTier`); (b) a repo-wide search finds `pacingTier`/`stagePacingTier` only in `src/workflows/stageRunnerPorts.ts:186,330-333` (the field, the resolver, and its default) — **no consumer** in the engine or any driver. So a research spec cannot use tiers today even if it wanted to. (Gap G3.) Related: `shardPacing` no longer exists anywhere in `src/` — it was removed (per programme memory, #5833); do not go looking for it.
- **Batching primitive (adjacent, not a mode).** `fetchBatched` chunks items through a batch endpoint, order-preserving, **sequential** — "a burst of parallel chunks would defeat the budget the batching exists to respect" (`src/breakers/breakerDecorator.ts:52-68`). Available to provider call sites, not settable from a job spec.

### 1.4 Sharding (shard counts, how shards are formed)

- **Shape + shard keys.** `shape: "sharded"` makes one execution unit per configured shard key (`src/data/jobPipelinePorts.ts:72-73`). Keys come from `processing.shards: string[]` — node-level first, else the job root's (`src/data/jobPipelinePorts.ts:137-142`; consumed in `execNode`, `src/services/jobPipelineEngine.ts:3307-3316`). A node may also set `processing.checkpointEverySteps` (default 1) and `processing.inMemory` (default OFF) (`src/data/jobPipelinePorts.ts:130-142`).
- **Refusal, not silent monolith.** Sharded shape with zero shard keys is refused with `job_shards_not_configured` (`src/services/jobPipelineEngine.ts:3311-3316`).
- **Fan-out cap.** `maxParallel` per node (positive integer, refused — never clamped — otherwise, `src/data/jobPipelinePorts.ts:176-183`; validated again in `stageForNode`, `src/services/jobPipelineEngine.ts:2903-2913`). Effective cap: `stageMaxParallel` — sequential stages return 1; parallel stages return `node.maxParallel ?? DEFAULT_MAX_PARALLEL_SHARDS` (`src/workflows/stageRunnerPorts.ts:336-341`). `DEFAULT_MAX_PARALLEL_SHARDS = 4` (`src/workflows/workflowPorts.ts:133`). A cap on a sequential node is inert, not an error (`src/services/jobPipelineEngine.ts:2903-2913` comment).
- **Execution.** `execNode` (`src/services/jobPipelineEngine.ts:3286-3420`): units are planned via `planRun` with one unit per shard key; if `execution === "parallel"` and more than one unit is started, they run under `Promise.all`, else sequentially (lines 3373-3390). Per-shard outputs are persisted per shard (`<path>/shard-<key>/output`) and composed into a by-shard map (`src/services/jobPipelineEngine.ts:3396-3410`).
- **Shard key reaches the step.** The step context carries `shardKey: string | null` (`src/services/jobPipelineSteps.ts:38,132`; engine `RunContext`/active-unit tracking at `src/services/jobPipelineEngine.ts:544-545, 3495`). **But the research steps ignore it:** no `shardKey` reference exists in `src/supra/supraflo/adapters/researchPipelineJobs.ts` or `src/services/researchFeedHandoff.ts`. Consequence: switching the research job to `shape: "sharded"` today would run the **same full-universe feed once per shard**, not partition the universe. Partitioning needs the feed/enrich steps to consume `ctx.shardKey` (a change in `researchPipelineJobs.ts`, not in the engine). (Gap G5.)
- **Research today:** `shape: "monolith"`, no `processing.shards` anywhere in the spec — a single unit per stage.

### 1.5 Retry policy (retries, backoff, timeouts)

Three layers, all engine-owned, none per-family:

**(a) The policy table — `pipelinePolicy`.** `src/services/pipelinePolicy.ts:33-103`. Three buckets, code defaults, overridable by Worker env (`PIPELINE_*`) then settings map (`pipeline.*` keys), resolved by `resolvePipelinePolicy` (never throws; invalid values ignored with a log line):

| Bucket | maxAttempts | baseDelayMs | maxDelayMs | jitterRatio |
|---|---|---|---|---|
| `acquisition` (quote/chain/listings fetches, all providers) | 3 | 250 | 4,000 | 0.25 |
| `delivery` (email/Slack/webhook sends) | 3 | 500 | 8,000 | 0.25 |
| `report` (PDF/XLSX generation, compute) | 2 | 500 | 4,000 | 0.25 |

Attempts are clamped 1..10, delays 0..120,000 ms, jitter 0..1 at resolve time. Per-fetch timeout budget `fetchTimeoutMs = 15,000` ms, settable 1,000..120,000 via `pipeline.fetchTimeoutMs` / `PIPELINE_FETCH_TIMEOUT_MS` (`src/services/pipelinePolicy.ts:80-103, 380-390`).

**(b) Which bucket a stage retries under.** `STAGE_RETRY_BUCKET` (`src/workflows/stageRunnerPorts.ts:80-87`): `feed`/`gather` → `acquisition`; `analysis`/`store`/`serve` → `report`; `deliver` → `delivery`. Job stages (any `job:<nodePath>` id, which is what research stages are) default to `"report"` — `JOB_STAGE_DEFAULT_RETRY_BUCKET` (`src/workflows/stageRunnerPorts.ts:170`, resolved in `stageRetryBucket`, lines 317-326). Per-node `retryBucket` wins over both, and must name one of the three buckets or the definition is refused (`src/data/jobPipelinePorts.ts:184-195`; `src/services/jobPipelineEngine.ts:2915-2938`). `stageForNode` maps the chain-kind names (`feed`, `generate`, `store`, `serve`, `deliver`) through the table; any other kind takes the job-stage default unless the node declares one (`src/services/jobPipelineEngine.ts:2920-2938`).

Applied to the research job's six stages (all `job:<nodePath>` ids): `feed` → `acquisition` (3 attempts); `generate` → `report` (via `generate`→`analysis` mapping, 2 attempts); `deliver` → `delivery` (3 attempts); `enrich`, `analyze`, `evaluate` → `report` (2 attempts, the job-stage default). Note the asymmetry this creates: the research **feed** stage retries under acquisition, but the **analyze** stage — which runs the agent turn that does the actual OODA work — retries under `report`, i.e. **one retry of the whole agent turn**, not three.

**(c) How the engine retries a unit.** `executeUnit` (`src/services/jobPipelineEngine.ts:3479-3729`): budget from `resolveStageRetryBudget(this.policy, stage)` (line 3496; `src/workflows/stageRunnerPorts.ts:317-322`); on failure it sleeps `computeBackoffDelayMs(budget, tries)` — exponential `baseDelayMs * 2^(retryIndex-1)` capped at `maxDelayMs`, ±`jitterRatio` (`src/services/resilience.ts:34-47`) — then re-derives the resume position from persisted hand-offs and retries (lines 3655-3672). Rules that matter:
- **Poison is dead-lettered immediately:** a coded configuration error (unknown step, unconfigured shard, etc.) can never succeed on retry (`src/services/jobPipelineEngine.ts:3643-3654`).
- **`job_step_failed` and uncoded throws are retryable** within the budget; uncoded stays retryable deliberately ("a transient failure such as the gateway's 'temporarily unavailable' names retry as its own remedy", #4544 — same lines).
- **Timeout is NOT retried.** A unit past its per-unit deadline is recorded `timed_out` and the error is rethrown immediately — no retry, no backoff (`src/services/jobPipelineEngine.ts:3626-3653`). A slow network that trips the stage deadline fails the unit outright. (Gap G4.)
- Attempts are recorded on the ledger (`attempt`, `startedAt` kept across retries so the window stays the wall clock, lines 3540-3560).

**(d) Timeouts (deadlines).** Three budgets, in increasing scope:
- **Per-unit stage deadline:** default `STAGE_TIMEOUTS.stageMs = DEFAULT_SHARD_TIMEOUT_MS = 600_000` ms (10 min) (`src/services/stageTimeouts.ts:29-33`; `src/workflows/workflowPorts.ts:136`). Env knob `STAGE_TIMEOUT_MS` (`src/services/stageTimeouts.ts:36-64`). Per-node `timeoutMs` wins; the result is clamped to the run deadline whenever one applies (`resolveStageTimeoutMsForNode`, `src/services/stageTimeouts.ts:80-111`; applied in `stageForNode`, `src/services/jobPipelineEngine.ts:2933-2938`). Enforced by racing the unit against the deadline (`withUnitDeadline`, `src/services/jobPipelineEngine.ts:3729-3742`); breach = `job_stage_timed_out`.
- **Feed run deadline:** 240,000 ms (4 min) via `resolveFeedExecutionDeadlineMs` (`src/services/jobPipelineEngine.ts:153-166`) → `feedJobTimeouts.executionMs` (`src/services/feedJobTimeouts.ts:70`). `executeRun` races a feed job's execution tree against it and settles the run **failed** on breach, "exactly like any other failure" (`src/services/jobPipelineEngine.ts:347-348` comment). The stage deadline is clamped to this run deadline for feed jobs, so the 600 s stage bound can never fire first on a feed run.
- **Research's own loop budget (not an engine mode):** `oodaBudgetMs = 90,000` ms default, `maxParallelCandidates = 4`, `retryMaxAttempts = 2` (`src/config/researchJobConfig.ts`, `DEFAULT_RESEARCH_JOB_CONFIG`). These govern the OODA loop **inside** `runResearchPipeline`, not the engine step that invokes it — see §4/G9 for the mismatch this creates.

### 1.6 Sequential vs parallel stage execution

- Stages (children of a node) execute **in declared definition order**: "the definition's declared order IS the plan's canonical order" (`src/workflows/stageRunnerPorts.ts`, job-stage plan comment); the engine walks children in order (`src/services/jobPipelineEngine.ts:1479-1481` and the `execNode` child walk). There is no mode that parallelises *stages* — `concurrency: parallel` parallelises **units within a stage** (shards), not stages. Sequential stage order is structural, not a setting.
- Within a stage, `concurrency` + `maxParallel` decide (§1.4). Research today: all six stages sequential, one unit each — strictly serial.

### 1.7 Circuit breaker behavior

- **Not a job-spec mode.** There is no breaker field in `JobExecutionMode` or `JobNodeConfig`. The breaker lives at provider call sites, as a decorator: `withBreaker(breaker, fn, opts)` — "budget gate → breaker gate → retry (withRetry reuse) → fallback" (`src/breakers/breakerDecorator.ts:1-48`).
- **Semantics** (`src/breakers/breakerPorts.ts:1-120`): closed → open after `failureThreshold` consecutive **retryable** failures; open → half-open after `resetTimeoutMs`, lazily on the next call; at most `halfOpenMaxProbes` concurrent probes while half-open; calls rejected while open cost **zero provider calls and zero budget**. Defaults: `failureThreshold: 3`, `resetTimeoutMs: 30_000` ms, `halfOpenMaxProbes: 1` (`src/breakers/breakerPorts.ts:68-73`). Per-provider overrides via env/settings (`breaker.<id>.*`, `BREAKER_<ID>_*` — lines 237-246). Provider ids: `etrade`, `public`, `yahoo`, `alpaca`, `nasdaq` (lines 50-56). One budget spend per `execute()`, never per retry attempt and never per symbol inside a batch call; budget exhaustion serves the fallback (a qualified partial) instead of throwing mid-scan — unless no fallback exists, in which case it is a business error (`src/breakers/breakerDecorator.ts:1-37`; `src/breakers/breakerPorts.ts:87-99, 178-182`). Permanent failures are rethrown immediately and never count toward the trip threshold (`shouldRetry`, lines 95-99).
- **Wired call sites (surveyed):** `src/services/etrade.ts`, `src/services/nasdaqListings.ts`, `src/services/publicData.ts`, `src/services/checkoutPortGuard.ts`, `src/breakers/marketDataBreakerWrapper.ts` (all import `withBreaker` from `src/breakers/breakerDecorator.ts`). **Not found in the research path:** a search for `withBreaker` / `marketDataBreakerWrapper` / `fetchTimeoutMs` in `src/agents/research-agent.ts`, `src/services/researchFeedHandoff.ts`, `src/services/researchPipeline.ts`, `src/services/researchProviders.ts` returns nothing. Whether the research feed's provider (built in `ResearchAgent.buildProvider` / `runFeedStagePipeline`) is breaker-wrapped underneath is **unverified in this survey** — do not claim the research run is breaker-protected until that wiring is read. (Gap G6.)

### 1.8 Delivery suppression

- Exists in the **deliver-job family**, keyed `(runId, destination)`: `DeliverySuppressor` / `AsyncDeliverySuppressor`, "the ONE module (screenDeliverySuppression), injected with the residency's store — the host injects the durable `mas_delivery_claims` store, the workflow residency the door-backed async suppressor (#4438)" (`src/services/deliverJobs.ts:554-575`). Suppressed pairs are recorded `already_delivered` and **the sender is never called** for them (`src/services/deliverJobs.ts:75-76, 710-740, 841-910`). The step output carries the canonical claim keys — `runId::destination` — as `suppressedClaims` (`src/services/deliverJobs.ts:600-625`; `src/services/deliverPipelineJobs.ts:553-561`). Absent a suppressor, a fresh in-memory one is used and claims hold only for that run (`src/services/deliverJobs.ts:554-575`).
- A deliver run itself can settle `partial`: `DeliverRunResult.status: "completed" | "partial" | "failed"`, with per-(report × channel) pair outcomes (`src/services/deliverJobs.ts:589-640`). **This partial outcome belongs to the deliver job's own result, not to the engine run outcome** (§1.10).
- **Research caveat (unverified):** the research `deliver` stage is `RESEARCH_DELIVER_STEP` (`research.deliver`, `src/supra/supraflo/adapters/researchPipelineJobs.ts:41`), whose handler delegates to `ctx.runResearchAndPublish(..., { stage: "deliver" })` — the research publication path, not the `deliverJobs`/`deliverPipelineJobs` family. Whether research delivery goes through the `(runId, destination)` suppressor was **not established** in this survey. Do not claim no-double-delivery for research until that is read. (Gap G10.)

### 1.9 Recovery: resume / re-run / replay (replay vs re-charge)

- **Checkpointing (the substrate for all three).** `JobCheckpoint` (`src/data/jobPipelinePorts.ts:236-260`): node path, step/item/shard/child indices, artifact keys. `checkpointEverySteps` defaults to 1 (persist after every step; `src/data/jobPipelinePorts.ts:137-142`, `src/services/jobPipelineConfig.ts:393`). Step outputs persist to the artifact store by default; `inMemory` processing opts out (`src/data/jobPipelinePorts.ts:30-40`). Completed units are never handed back by the plan (`planNext`/`resumeUnits` rule, `src/services/jobPipelineEngine.ts:16-18`); a resume re-offers only `failed`, `timed_out`, `queued`, `stopped` units (`RESUME_STATUSES`, `src/workflows/stageRunnerPlan.ts:51`).
- **`resumeJob`** (`src/services/jobPipelineEngine.ts:1157-1197`): resumes the live/paused run **from its checkpoint** — same run id, completed stages/units kept, failed/timed_out units re-executed. This is the engine's recovery path for a partially-failed run.
- **`retryJob`** (`src/services/jobPipelineEngine.ts:1319-1351`): a **new** run, kind `"re-run"`, linked to the origin run id. It re-executes from scratch (a fresh dispatch owns none of its predecessor's artifacts — the run id is the claim scope; `executeUnit`, `src/services/jobPipelineEngine.ts:3496-3530`).
- **`replayRun`** (`src/services/jobPipelineEngine.ts:1040-1090`): a **new** run, kind `"replay"`, that replays a retained run **under the exact definition version the original ran with** — resolved from append-only definition history (`getDefinitionVersion`). Named refusals, never guesses: unknown run → `job_run_not_found`; pre-retention run (no version stamp, #5887) → `replay_pre_retention_run`; unresolvable version → `replay_definition_version_unresolved`. Schedule/async-job links are NOT copied ("a replay is the operator's new run, not a second firing"). Shares the one dispatch tail with `runJob` so a replay cannot drift into a second execution path (lines 1089-1092).
- **`replayJob`** (`src/services/jobPipelineEngine.ts:1218-1266`, #4454): different — re-enters the **same** run id after a workflow eviction, only when the recorded workflow-instance id matches.
- **Re-charge:** **no charging or metering call exists in the surveyed engine + research dispatch path**, so "recovery replay, not re-charge" holds vacuously for research: a resume reuses persisted artifacts (no re-fetch of completed stages), and a replay re-executes under the pinned definition version. The programme rule (phase 1: "recovery replay not re-charged / intentional replay charged", #2764) was stated for the stock programme; for the research job there is no meter to re-charge. If a charge is ever introduced, the `kind` (`replay` vs `re-run` vs `original`, stamped on the run record per #4767) is the discriminator to key it on — it already exists.

### 1.10 Run outcomes — there is no "partial"

- `JobRunSettledInfo.state: "completed" | "failed" | "cancelled"` only (`src/services/jobPipelineEngine.ts:397-427`). `executeRun` (`src/services/jobPipelineEngine.ts:2570-2775`): success settles `completed` (lines 2700-2720); any unit error — including a timed-out or retry-exhausted unit — settles the run `failed` (catch block, lines 2722+; a feed-deadline breach "settles EXACTLY like any other failure", lines 2762-2772); pause/cancel settle `paused`/`cancelled` with outstanding units recorded `cancelled`, never vanished.
- The stage-runner contract's comment that a timed-out unit means "the run proceeds as a qualified partial" (`src/workflows/stageRunnerPorts.ts:181`) describes the **chain/stage-runner** vocabulary, not `JobPipelineControl`: in the engine, `executeUnit` throws on timeout and the run fails (§1.5c). The only `partial` in the surveyed code is the deliver job's own per-pair result (§1.8). **A failed shard therefore fails the whole research run today; there is no mode that says "tolerate N failed shards".** (Gap G1.)

### 1.11 Scheduling, durability, retirement (adjacent modes)

- **Schedule:** `JobScheduleConfig { enabled, cron?, interval?, registrationId?, reason? }` (`src/data/jobPipelinePorts.ts:100-125`); an enabled schedule requires a cron or an interval (`src/services/jobPipelineConfig.ts:196-232`). Any node is individually schedulable. Research spec: `schedule: { enabled: false }`. The nightly tick is a route (`POST /research/scheduled-tick`, `src/agents/routes/screenerResearch.ts:811,864`), guarded by the 21:00–21:30 UTC window (`isWithinResearchGuardWindow`, `src/config/researchJobConfig.ts`).
- **Storage mode:** `storageMode: "durable"` default, `"in-memory"` optional (`src/config/researchJobConfig.ts`, `DEFAULT_RESEARCH_JOB_CONFIG`). If no durable store is reachable, the dispatch falls back to in-memory **ephemerally** and logs it (`resolveResearchEngineAdapters`, `src/workflows/researchScreenEngine.ts:170-230`) — checkpoints then do not survive a restart.
- **Retire:** `retired: true` on a node means the stage never executes again in any run of the job; a dispatch carrying a retired stage refuses, a live run reaching it settles `cancelled` with the stage named (`src/data/jobPipelinePorts.ts:186-195`; `src/services/jobPipelineEngine.ts:2990-3005`).
- **Per-stage control:** pause / cancel / retire / run / rerun / stop / resume per `(runId, stageId)` via `controlResearchStage` / `executeResearchStageControl` (`src/workflows/researchScreenEngine.ts`, `ResearchStageOp = "status" | "run" | "rerun" | "stop" | "resume" | "cancel"`).

---

## 2. How the research job is specified today

### 2.1 The catalog spec (quoted)

`src/supra/supraflo/core/jobDefinitionCatalog.ts:323-421` (`research`, short id `oodares`):

```ts
research: {
  id: "research",
  shortId: "oodares",
  name: "Nightly OODA research",
  version: 1,
  description:
    "oodares — the six-stage nightly OODA options research pipeline: feed → enrich → analyze → generate → deliver → evaluate.",
  stages: [
    {
      kind: "research",
      step: "noop",
      children: [
        { kind: "feed", step: "noop" },
        { kind: "enrich", step: "noop" },
        { kind: "analyze", step: "analyze.ooda" },
        { kind: "generate", step: "noop" },
        { kind: "deliver", step: "noop" },
        { kind: "evaluate", step: "evaluate.apply" },
      ],
    },
  ],
  parameters: [
    { name: "runId", label: "Run ID", type: "text", required: false,
      description: "Optional run identifier for the research:<runId> engine job." },
    { name: "sourceId", label: "Source ID", type: "text", required: false, default: "primary-feed",
      description: "Primary market data source id." },
    { name: "dataset", label: "Dataset", type: "text", required: false, default: "quotes",
      description: "Dataset name fed into the research pipeline." },
    { name: "trigger", label: "Trigger", type: "select", required: false,
      options: ["manual", "scheduled"], default: "manual",
      description: "How the research run was triggered." },
    { name: "cron", label: "Cron", type: "text", required: false,
      description: "Optional cron expression for scheduled runs." },
    { name: "universe", label: "Universe", type: "select", required: false, enumSource: "universes",
      description: "The universe the research run screens. Absent ⇒ the run's configured universe; an unsupported id is refused by name before the run starts (#6032)." },
    { name: "brokerId", label: "Broker", type: "text", required: false,
      description: "The broker whose venue the run quotes from (resolved and validated at run time, #6036)." },
    { name: "mode", label: "Mode", type: "select", required: false, enumSource: "tradeModes",
      description: "The trade mode the run resolves against the selected broker." },
  ],
  executionMode: {
    concurrency: "sequential",
    pacing: "batch",
    delivery: "async",
    shape: "monolith",
  },
  schedule: { enabled: false },
},
```

### 2.2 What it sets vs what it leaves at default

| Field | Set in spec? | Value / default that applies |
|---|---|---|
| `executionMode.concurrency` | **Set** | `sequential` — identical to `DEFAULT_JOB_EXECUTION_MODE` |
| `executionMode.pacing` | **Set** | `batch` — identical to the default |
| `executionMode.delivery` | **Set** | `async` — identical to the default |
| `executionMode.shape` | **Set** | `monolith` — identical to the default |
| `executionMode.durability` | Not set | `durable` (default) |
| Per-stage `executionMode` | **Not set on any stage** | Each stage inherits the job mode |
| Per-stage `timeoutMs` | Not set | 600 s global stage default (`STAGE_TIMEOUT_MS` knob), clamped to the 240 s feed run deadline for feed jobs |
| Per-stage `maxParallel` | Not set | `DEFAULT_MAX_PARALLEL_SHARDS` (4) — inert, since nothing is parallel |
| Per-stage `retryBucket` | Not set | Table/default: feed → `acquisition` (3 attempts); generate → `report` (2); deliver → `delivery` (3); enrich/analyze/evaluate → `report` (2) |
| `processing.shards` | Not set | No shards; single unit per stage |
| `processing.checkpointEverySteps` | Not set | 1 (checkpoint after every step) |
| `processing.inMemory` | Not set | `false` (persisted hand-offs) |
| `schedule` | Set | `{ enabled: false }` (nightly run comes via the tick route, not a job schedule) |
| `retired` | Not set | No stage retired |

**In short: the spec's `executionMode` block is a verbatim copy of the defaults.** Nothing in it is a resilience choice. All resilience the run currently gets is incidental (global retry table, global 600 s timeout, checkpoint-every-step, durable stores).

### 2.3 How the spec becomes a run (the override seams)

- Spec → raw job config: `buildJobConfigFromSpec` — "the spec's mode becomes the root's execution mode" (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:1-13`). Per-stage overrides the flow can collect: `params`, `modes`, `schedules`, `timeouts`, `maxParallel`, `retryBuckets`, `processing.checkpointEverySteps` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:14-40`).
- Run-time definition: `buildResearchJobDefinition(runId, config)` (`src/supra/supraflo/adapters/researchPipelineJobs.ts:437-520`) reads `jobDefinitionSpec("research")`, binds params (`runId`, `sourceId`, `dataset`, `trigger`, `cron`), builds the job id `research:<runId>` (`researchEngineJobId`), wires the real steps (`research.feed`, `research.enrich`, `analyze.ooda` with `brokerId`/`mode` params, `research.generate`, `research.deliver`, `evaluate.apply`), and applies per-stage mode overrides: "a stage's own mode wins over the job's, per axis" (#5916, lines 466-477).
- **The per-stage override carriers, in precedence order** (lowest → highest): deployment default `RESEARCH_STAGE_MODES` (JSON env var; validated by `validateResearchStageModes`, unknown stage/axis refused by name) → stored `ResearchConfig.stageModes` (persisted through the settings API; `mergeResearchStageModes`, `src/config/researchJobConfig.ts`). Both are **empty by default** — no stage override exists unless an operator sets one. Only the four axes `concurrency | pacing | delivery | shape` may be overridden (`EXECUTION_MODE_AXES`, same file) — **durability is not an overridable axis**.
- The OODA page itself edits the stored carrier: the settings editor in `ResearchRunsPanel` handles `stageModes` as an object edited by the execution section (`src/client/options/ResearchRunsPanel.tsx:501-570`). The universe is also a stored-config field there (line 294), not a run-button parameter.

---

## 3. Assessment against the resilience goal

Goal (user, 2026-11-23 15:54 EST): first `alpaca/paper` + `nasdaq100`; the research job must be resilient and reliable — never fail on slow network, small quota, or any other limiting factor; then generalise to all universes.

### 3a. Slow network — timeouts, retries with backoff

| Requirement | Covered? | By what |
|---|---|---|
| Per-provider-call timeout | **Partly** | `fetchTimeoutMs` 15 s default (`pipelinePolicy`), settable 1 s–120 s. But: not verified wired into the research feed path (§1.7) — the research agent builds its own provider; whether that provider applies `fetchTimeoutMs` was not established. |
| Per-stage deadline so a hung stage cannot hang the run | **Yes** | 600 s default stage timeout, `STAGE_TIMEOUT_MS` knob, per-node `timeoutMs`, clamped to the 240 s feed run deadline (`stageTimeouts.ts`, `jobPipelineEngine.ts:3729-3742`). |
| Retries with exponential backoff + jitter | **Yes, for step failures** | `executeUnit` + `pipelinePolicy` budgets + `computeBackoffDelayMs` (§1.5c). Feed gets 3 attempts (acquisition); analyze/deliver get 2–3. |
| Retry after a **timeout** | **No — gap G4** | `timed_out` throws immediately with no retry (`jobPipelineEngine.ts:3626-3653`). The most likely slow-network failure mode (a call that hangs past the deadline) is exactly the one that is not retried. |
| Breaker so a dead provider stops being hammered | **Yes as a mechanism; unverified for research** | `withBreaker`, 3 failures → open 30 s, zero calls while open (§1.7). Wiring into the research feed path not verified (G6). |
| Analyze stage's own budget vs the engine's | **Mismatch — gap G9** | The OODA loop's `oodaBudgetMs` (90 s) is far shorter than the engine's 600 s stage timeout, and the loop's `retryMaxAttempts` (2) is uncoordinated with the engine's retry of the whole agent turn. A slow agent turn can exhaust the loop budget while the engine still allows time, and vice versa. |

### 3b. Small quota / rate limits — pacing, sharding, sequential fallback, async queueing

| Requirement | Covered? | By what |
|---|---|---|
| Sequential fallback (do less at once) | **Yes** | `concurrency: sequential` is the default and the research spec's current value; parallel is opt-in per node. |
| Sharding (split the universe, bound the blast radius) | **Mechanism yes; usable for research no — gap G5** | `shape: sharded` + `processing.shards` + `maxParallel` cap (default 4) exist. But the research steps ignore `ctx.shardKey`, so sharding the research job today would duplicate the full-universe feed per shard instead of partitioning it. |
| Inter-call delay / rate limiting | **No — gap G2** | No delay/rate knob exists in the palette. `pacing` is only batch/online. |
| Pacing tiers (slow/crawl under provider pressure) | **No — gap G3** | Field declared, resolver exists, zero consumers; `stageForNode` never sets it. |
| Async queueing (absorb bursts, don't fail the caller) | **No — gap G7** | `delivery: async` returns a handle but starts execution immediately; no queue, no depth, no cross-run cap. The only backpressure is refusal (`job_already_running`). The research HTTP dispatch awaits completion anyway, so the caller still waits. |
| Breaker budget gate (spend quota once per execution, not per retry/symbol) | **Yes as a mechanism; unverified for research** | One budget spend per `execute()` (§1.7). Wiring for research unverified (G6). |
| Small-quota survival via fallback data | **Partly, at provider sites only** | `withBreaker` fallback must be self-labelling (e.g. cached provenance) and the decorator never invents market data (`breakerPorts.ts:87-99`). Whether the research feed supplies a fallback is unverified. |

### 3c. Partial failures — shard failure = partial/marked, not whole-run failure; recovery replay, not re-charge

| Requirement | Covered? | By what |
|---|---|---|
| Shard failure marks the shard, run continues | **No — gap G1** | No partial run outcome exists in `JobPipelineControl` (`completed \| failed \| cancelled` only). A failed/timed-out unit throws and the run settles `failed`. Per-pair `partial` exists only inside the deliver job's own result. |
| Recovery by resuming from checkpoint | **Yes** | `resumeJob` + `planNext`/`RESUME_STATUSES`: completed units never re-run; failed/timed_out/queued/stopped units are re-offered from persisted hand-offs (§1.9). Checkpoint after every step by default. |
| Recovery by replay under the exact original config | **Yes** | `replayRun` pins the original definition version, with named refusals (§1.9). |
| Replay not re-charged | **Vacuous yes** | No charging exists in the surveyed path; resume reuses persisted artifacts (§1.9). |
| Delivery not duplicated on recovery | **Partly — unverified for research** | `(runId, destination)` claim suppression exists in the deliver-job family (§1.8); the research deliver stage's use of it is unverified (G10). |

---

## 4. Gaps — modes the engine lacks (add to the engine, never fork a per-family copy)

| # | Gap | Evidence | Fix (engine-side) |
|---|---|---|---|
| G1 | **No partial-run outcome.** A failed/timed-out shard fails the whole run; there is no "tolerate N failed shards / settle partial" mode. | `JobRunSettledInfo.state: "completed" \| "failed" \| "cancelled"` (`src/services/jobPipelineEngine.ts:397-427`); `executeRun` catch settles `failed` (lines 2722-2775). | Add a per-stage/per-job partial-tolerance mode to the engine (e.g. a node-level `tolerateFailedUnits` / partial-settle rule in `execNode` + a `partial` terminal state in `JobRunSettledInfo` and the recorder). Files: `src/services/jobPipelineEngine.ts`, `src/data/jobPipelinePorts.ts`, `src/data/jobRunRecordPorts.ts`. |
| G2 | **No inter-call delay / rate-limit knob.** `pacing` is only `batch \| online`; nothing says "wait N ms between provider calls". | `JobExecutionMode` axes (`src/data/jobPipelinePorts.ts:66-101`); `resolveExecutionMode` (`src/services/jobPipelineConfig.ts:117-150`). | Add a pacing-delay field to the engine's execution config (job-level and/or per-node), consumed by step execution sleeps. Files: `src/data/jobPipelinePorts.ts`, `src/services/jobPipelineConfig.ts`, `src/services/jobPipelineEngine.ts` (`execSteps`/`executeUnit`). |
| G3 | **Pacing tiers (`fast \| slow \| crawl`) are dead config.** Declared and resolvable, never set by `stageForNode`, never consumed. | `src/workflows/stageRunnerPorts.ts:52-58, 186, 330-333`; `stageForNode` (`src/services/jobPipelineEngine.ts:2892-2947`) sets no `pacingTier`; repo-wide search finds no consumer. | Either wire the tier into the plan and the queue/transport drivers (so `slow`/`crawl` demote under provider pressure) or remove the field. Files: `src/services/jobPipelineEngine.ts`, `src/workflows/stageRunnerPorts.ts`, the stage-queue transport. Do not leave a mode that looks settable but does nothing. |
| G4 | **Timeouts are never retried.** The likeliest slow-network failure (hang past the deadline) fails the unit outright. | `executeUnit` `timed_out` branch rethrows immediately (`src/services/jobPipelineEngine.ts:3626-3653`). | Make `timed_out` retryable within the stage's budget (or add a distinct retryable-deadline mode), in the engine's `executeUnit`. File: `src/services/jobPipelineEngine.ts`. |
| G5 | **Sharding is unusable for research until the steps partition.** The engine hands the step `ctx.shardKey`, but the research feed/enrich steps never read it. | Step ctx carries `shardKey` (`src/services/jobPipelineSteps.ts:38,132`); zero `shardKey` references in `src/supra/supraflo/adapters/researchPipelineJobs.ts` / `src/services/researchFeedHandoff.ts`. | Research steps consume `ctx.shardKey` to partition the universe (feed) and the symbol set (enrich). File: `src/supra/supraflo/adapters/researchPipelineJobs.ts` (step registrations). No engine change needed for the mechanism — only the step side. Until then, keep `shape: monolith`. |
| G6 | **The breaker is not a job-spec mode and is not verified wired for research.** Protection depends on provider call sites, and none was found in the research feed path. | No breaker field in `JobExecutionMode`/`JobNodeConfig`; no `withBreaker` in `research-agent.ts`, `researchFeedHandoff.ts`, `researchPipeline.ts`, `researchProviders.ts`; wired sites are `etrade.ts`, `nasdaqListings.ts`, `publicData.ts`, `marketDataBreakerWrapper.ts`. | (a) Verify/read the research feed's provider construction (`ResearchAgent.buildProvider`, `runFeedStagePipeline`) and wire it through `withBreaker`/`marketDataBreakerWrapper` (alpaca breaker) if absent; (b) optionally add a breaker-policy reference to the engine job config so a spec can name it. Files: `src/agents/research-agent.ts`, `src/services/researchFeedHandoff.ts`, `src/breakers/*`; if (b), `src/data/jobPipelinePorts.ts` + `src/services/jobPipelineEngine.ts`. |
| G7 | **No queue/backpressure mode.** `async` delivery starts work immediately; the only overload behaviour is refusing the second dispatch. | `dispatchResolved` (`src/services/jobPipelineEngine.ts:1092-1130`); `job_already_running` guard (lines 1099-1107). | If queueing is wanted, add it once at the engine/dispatch layer (bounded queue with a named mode), not per family. Files: `src/services/jobPipelineEngine.ts`, `src/services/jobPipelineControlFactory.ts`. (Alternatively, accept refusal + client-side retry; record the decision.) |
| G8 | **Durability is not a per-stage overridable axis.** `EXECUTION_MODE_AXES` is only `concurrency \| pacing \| delivery \| shape`. | `src/config/researchJobConfig.ts` (`EXECUTION_MODE_AXES`). | Minor: add `durability` to the axes if a stage ever needs to opt into `in-memory` (research should not). File: `src/config/researchJobConfig.ts`. |
| G9 | **The analyze step's inner budgets are outside the engine's modes and uncoordinated with them.** `oodaBudgetMs` 90 s vs engine stage timeout 600 s; loop `retryMaxAttempts` 2 vs engine retry of the whole agent turn (report bucket, 2 attempts). | `DEFAULT_RESEARCH_JOB_CONFIG` (`src/config/researchJobConfig.ts`); engine retry (§1.5c). | Align the budgets in one place (e.g. derive the loop budget from the stage's effective timeout, or set the analyze stage's `timeoutMs` to bound the turn and raise `oodaBudgetMs` to fit inside it), and decide which layer retries what so a transient failure is not retried twice at two layers. Files: `src/config/researchJobConfig.ts`, `src/supra/supraflo/adapters/researchPipelineJobs.ts` (stage `timeoutMs`), `src/services/researchPipeline.ts` (loop budget). |
| G10 | **Research delivery's suppression is unverified.** `(runId, destination)` claim suppression is proven for the deliver-job family, not for the research `deliver` stage's publication path. | `src/services/deliverJobs.ts:554-575, 600-625`; research deliver delegates to `runResearchAndPublish` (`src/supra/supraflo/adapters/researchPipelineJobs.ts`, `RESEARCH_DELIVER_STEP`). | Read the research publication path and confirm it claims `(runId, destination)` (or route research delivery through the same suppressor). Files: `src/agents/orchestrator/researchPublish.ts`, `src/services/deliverJobs.ts`. |
| G11 | **The `direct_rollback` bypass still exists.** Behind the `research_engine_direct_rollback` flag, a run executes with no engine job, no spec, and no exec modes, with fabricated stage rows. | `isResearchEngineCutoverEnabled` + rollback branch (`src/workflows/researchScreenEngine.ts:66-79, 223-247`). | Keep it as an emergency-only flag, but record explicitly that rollback runs are non-resilient (no modes apply); or remove the flag and the branch. File: `src/workflows/researchScreenEngine.ts`. |

**Not gaps (do not "fix"):** `online+sync` refusal (deliberate); `job_shards_not_configured` refusal (deliberate); `job_already_running` refusal (deliberate); `shardPacing` (removed by design, #5833 — do not reintroduce as a per-family knob).

---

## 5. Dependency notes — the two in-flight PRs (seams only, no re-diagnosis)

- **Turn-incomplete fix (under #5109).** Seam: the `analyze.ooda` step's `runOodaAnalysis` delegates to the agent turn — `input.execute` → `triggerManualResearch` (`src/services/researchTriggers.ts:54-60`) → `runResearchAndPublish` (`src/agents/orchestrator/researchPublish.ts:161`, which resolves the `ResearchAgent` at line 207 and runs the turn at line 332) → `ResearchAgent.runResearch` (`src/agents/research-agent.ts:654-657`) → `runResearchPipeline` (line ~708). **Exec modes govern the step invocation, not the turn's internals:** the engine can retry the whole analyze unit (report bucket, 2 attempts), time it out (600 s default), pause/resume/cancel it — but it cannot see or steer the turn itself. Any exec-mode change is orthogonal to the turn fix; the turn fix is a precondition for any mode to matter (a turn that never completes fails the analyze unit under every mode).
- **Blank-broker defaults fix (#6301).** Seam: venue resolution in the `/research/run` handler — `resolveResearchVenue` (`src/agents/routes/screenerResearch.ts:633-650`) — and the per-run `brokerId`/`mode` params carried on the analyze step (`src/supra/supraflo/adapters/researchPipelineJobs.ts`, analyze branch). The palette has no broker/mode axis (venue is a run parameter, not an exec mode). The ledger entry point is the one exposed to this seam (§6.3); the OODA page is not, because it posts an explicit selection.

---

## 6. Extension — do both entry points resolve to the same job spec and exec modes?

**Answer: yes — same door, same handler, same dispatch, same spec, same modes.** There is no second job and no bypass on either path on fresh main.

### 6.1 The two client controls

| Entry point | Control | Client code | What it posts |
|---|---|---|---|
| OODA page (`?tab=options-screener&view=ooda`) — **first, per 15:57 EST sequencing** | "Run research now" button | `src/client/options/ResearchRunsPanel.tsx:606-619` (`runNow()`), rendered by `src/client/OodaResearchPage.tsx:12,46`; route mapping `src/client/router.ts:310` (`view === "ooda"` → `options-screener`/`ooda`) | `POST /api/research/run` with `{brokerId, mode}` from the page's venue selectors (empty strings omitted). Universe comes from the stored settings config (line 294), not from the button body. Response read for `engineJobId`, `cutoverMode`, `storageMode`, `stages`. |
| Run ledger (`?tab=schedules&view=runs`) — second | "OODA" button | `src/client/ScheduleRunLedgerPanel.tsx:493-512` (`runNow("ooda")`) → `triggerResearchRun()` in `src/client/jobsApi.ts:317-330` | `POST /api/research/run` with an **empty body `{}`**. Comment at `jobsApi.ts:314-316`: "Reuses the existing manual door (`POST /api/research/run`): one trigger path, and the run lands in this ledger like any other." |

### 6.2 The single server path (both converge here)

`POST /research/run` handler, `src/agents/routes/screenerResearch.ts:628-730`:

1. Resolves the venue via `resolveResearchVenue` (#6036; unset → tenant default; misspelt mode / unsupported broker × mode → coded 400).
2. Reads the owner's stored per-stage modes via `storedStageModesFor` — from `agent.getResearchConfig().stageModes` (`src/agents/routes/screenerResearch.ts:95-108`, called at lines 658 and 863).
3. Calls `dispatchResearchEngineRun` (`src/workflows/researchScreenEngine.ts:209`) with `trigger: "manual"`, the venue, the stored stage modes, and an `execute` callback that runs the agent turn (`triggerManualResearch(ctx.runResearchAndPublish, …)`).

`dispatchResearchEngineRun` (same file):
- Cutover gate `isResearchEngineCutoverEnabled` (lines 66-79): the engine is the default; only the explicit emergency flag `research_engine_direct_rollback` selects the direct branch (see §6.4).
- Engine path: builds the control through the one factory (`createJobPipelineControl`, `invocation: "sync"`, retry policy from the caller's env), builds the definition with `buildResearchJobDefinition(runId, …)` — which reads `jobDefinitionSpec("research")` and merges `RESEARCH_STAGE_MODES` (env) with the stored stage modes (`mergeResearchStageModes`, #5916/#5975) — then `control.defineJob(definition)` and `control.runJob(engineJobId, { trigger })`, awaiting `dispatch.completion`.
- The scheduled tick (`POST /research/scheduled-tick`, `src/agents/routes/screenerResearch.ts:811,864`) and the MCP/mesh doors (`src/mcps/openaimp/researchJobCommands.ts:120`, `src/agents/orchestrator/meshResearchDoor.ts:94`) call the **same** `dispatchResearchEngineRun`. There are four callers of one dispatch, not four dispatches.

**Job spec each path uses (both):** the catalog `research` spec (`src/supra/supraflo/core/jobDefinitionCatalog.ts:323-421`), materialised per run as `research:<runId>` by `buildResearchJobDefinition` (`src/supra/supraflo/adapters/researchPipelineJobs.ts:437-520`). Exec modes for both: job `sequential / batch / async / monolith`, no per-stage overrides unless set through `RESEARCH_STAGE_MODES` or the stored settings — and those carriers are **shared**: the handler reads the stored stage modes for every caller, so a mode set from the OODA page's settings editor applies identically to a ledger-button run ("a run started from the settings page and a run started by the tick resolve the same modes", `src/workflows/researchScreenEngine.ts`, dispatch comment).

### 6.3 The one real difference between the entry points (venue, not modes)

The ledger posts `{}` — no `brokerId`, no `mode` — so its run resolves the venue from the **tenant default** (`resolveResearchVenue` with both undefined). The OODA page posts the user's explicit selection. For the first target (`alpaca/paper` + `nasdaq100`):

- The OODA page can name `alpaca/paper` directly in the request.
- The ledger run gets `alpaca/paper` **only if the tenant default resolves to it** — which is precisely what the #6301 blank-broker fix governs. If the tenant default is blank/unresolved, the ledger path inherits the blank-broker defect while the page path does not.

This is a seam note, not a palette gap: the fix for the ledger path is the #6301 default (one canonical defaults home), not a second job spec. **No second spec may be created for the ledger** — one engine, one job (`research:<runId>`), no bypasses.

### 6.4 The direct pipeline call — where it actually sits

- `runResearchPipeline` is called by `ResearchAgent.runResearch` (`src/agents/research-agent.ts:654-708`; the call itself at line ~708, after the account-binding lookup at lines 693-706). `runResearch` is invoked by `runResearchAndPublish` (`src/agents/orchestrator/researchPublish.ts:161-332`), which is the `execute` callback the route handler hands to `dispatchResearchEngineRun`.
- So the direct call is **the analyze step's implementation**, executed under the engine job: the engine's `analyze.ooda` step invokes `runOodaAnalysis`, which calls `input.execute`, which runs the agent turn, which runs the pipeline. It has no job spec of its own **because it does not need one** — it runs inside the `analyze` stage of `research:<runId>`, governed by that stage's modes (timeout, retry bucket, concurrency, durability) and by the run's checkpoint/resume. The statement "a direct `runResearchPipeline` call has no spec" is true only of the call in isolation; on the URL path the call is nested inside a spec'd engine job.
- The genuine no-spec path is the **direct rollback**: when `research_engine_direct_rollback` is enabled, `dispatchResearchEngineRun` calls `input.execute` directly, returns `cutoverMode: "direct_rollback"`, and fabricates stage rows with status `"unknown"` ("Direct rollback has no durable per-stage checkpoint", `src/workflows/researchScreenEngine.ts:223-247`). That path has no spec, no modes, no stage control — and it is reachable from **both** entry points (both go through the same dispatch). It is emergency-only by design ("the direct branch exists solely behind the explicit emergency flag (a declared-incident rollback)", lines 66-79). Gap G11 records it as such.

### 6.5 Extension verdict

- **No routing fix is needed to unify the entry points** — they are already unified on one door, one handler, one dispatch, one spec. The work is: (a) put the resilient modes **in that one spec** (see §7(ii)); (b) fix the agent-turn seam (#5109 in-flight) so the analyze step can complete; (c) fix the tenant default (#6301 in-flight) so the ledger path's inherited venue is `alpaca/paper`. The runs-page button then reuses the same spec with no additional work — which is the correct order per the 15:57 EST sequencing (URL first, ledger second, same job).

---

## 7. Required endings

### (i) Palette table

| # | Mode / field | File:line | What it does | Default | Valid values / combinations | Research uses it today? |
|---|---|---|---|---|---|---|
| 1 | `executionMode.concurrency` | `src/data/jobPipelinePorts.ts:66-67, 84-101` | Children/shard fan-out within a stage | `sequential` | `sequential \| parallel` (any combination; parallel needs shards to matter) | Yes — `sequential` (spec) |
| 2 | `executionMode.pacing` | `src/data/jobPipelinePorts.ts:68-69` | Item feeding: whole list vs item-by-item stream | `batch` | `batch \| online`; `online+sync` refused (`job_execution_mode_unsupported`, `src/services/jobPipelineConfig.ts:158-175`) | Yes — `batch` (spec); inert (no items) |
| 3 | `executionMode.delivery` | `src/data/jobPipelinePorts.ts:70-71` | Dispatch contract: await terminal state vs return handle | `async` | `sync \| async` | Yes — `async` (spec); dispatch awaits completion anyway (§1.2) |
| 4 | `executionMode.shape` | `src/data/jobPipelinePorts.ts:72-73` | One unit vs one unit per shard key | `monolith` | `monolith \| sharded`; sharded with no keys refused (`job_shards_not_configured`, `src/services/jobPipelineEngine.ts:3311-3316`) | Yes — `monolith` (spec) |
| 5 | `executionMode.durability` | `src/data/jobPipelinePorts.ts:74-82` | Durable checkpoints vs opt-in ephemeral (no resume/journal) | `durable` | `durable \| in-memory` (optional key) | No — default durable |
| 6 | Per-node `executionMode` override | `src/data/jobPipelinePorts.ts:162-163`; `src/services/jobPipelineEngine.ts:3273-3281` | Per-stage, per-axis override of the job mode | Inherit job mode | Any `Partial<JobExecutionMode>` | No — no stage sets one |
| 7 | Per-stage modes via `RESEARCH_STAGE_MODES` / stored `stageModes` | `src/config/researchJobConfig.ts` (`EXECUTION_MODE_AXES`, `mergeResearchStageModes`); `src/supra/supraflo/adapters/researchPipelineJobs.ts:466-477` | The two carriers for research per-stage overrides (env JSON, stored settings); stored wins per stage+axis | Both empty | Axes `concurrency \| pacing \| delivery \| shape` only (durability excluded) | No — both empty |
| 8 | `timeoutMs` (per node) | `src/data/jobPipelinePorts.ts:170-176`; `src/services/stageTimeouts.ts:80-111` | Per-unit stage deadline; wins over global default, clamped to run deadline | 600,000 ms (`DEFAULT_SHARD_TIMEOUT_MS`, `src/workflows/workflowPorts.ts:136`; knob `STAGE_TIMEOUT_MS`) | Any positive finite ms | No |
| 9 | Feed run deadline | `src/services/jobPipelineEngine.ts:153-166`; `src/services/feedJobTimeouts.ts:70` | Whole-run deadline for feed jobs; breach settles run `failed` | 240,000 ms | Env/injected override, positive finite ms | Yes — applies (clamps stage timeout) |
| 10 | `maxParallel` (per node) | `src/data/jobPipelinePorts.ts:176-183`; `src/workflows/stageRunnerPorts.ts:336-341` | Cap on concurrently started units for a parallel stage | 4 (`DEFAULT_MAX_PARALLEL_SHARDS`, `src/workflows/workflowPorts.ts:133`); sequential stages → 1 | Positive integer; refused, never clamped | No (inert — nothing parallel) |
| 11 | `retryBucket` (per node) | `src/data/jobPipelinePorts.ts:184-195`; `src/workflows/stageRunnerPorts.ts:80-87, 317-326` | Which `pipelinePolicy` retry budget a stage's units retry under | Per table (`feed`/`gather`→`acquisition`, `analysis`/`store`/`serve`→`report`, `deliver`→`delivery`); job stages→`report` | `acquisition \| delivery \| report` only | No — defaults apply (feed 3, generate 2, deliver 3, enrich/analyze/evaluate 2 attempts) |
| 12 | Retry budgets (`pipelinePolicy`) | `src/services/pipelinePolicy.ts:33-103, 380-390` | Attempts + exponential backoff + jitter + per-fetch timeout; env (`PIPELINE_*`) / settings (`pipeline.*`) overrides | acquisition 3/250/4000/0.25; delivery 3/500/8000/0.25; report 2/500/4000/0.25; `fetchTimeoutMs` 15,000 ms | Attempts 1–10; delays 0–120,000 ms; jitter 0–1; fetch timeout 1,000–120,000 ms | Yes — via engine defaults |
| 13 | Unit retry loop + backoff | `src/services/jobPipelineEngine.ts:3479-3729`; `src/services/resilience.ts:34-47` | Retries a failed unit within its budget with exp backoff + jitter; poison dead-lettered; timeout never retried | Budget from §12 | — | Yes |
| 14 | `processing.shards` | `src/data/jobPipelinePorts.ts:137-142`; `src/services/jobPipelineEngine.ts:3307-3316` | Shard keys forming the sharded shape's units | `[]` (none) | Any string array; empty + `sharded` = refusal | No |
| 15 | `processing.checkpointEverySteps` | `src/data/jobPipelinePorts.ts:130-142` | Persist a checkpoint after every N steps | 1 | Positive integer | No — default 1 |
| 16 | `processing.inMemory` | `src/data/jobPipelinePorts.ts:130-142` | In-memory hand-offs instead of persisted artifacts | `false` | Boolean | No |
| 17 | `pacingTier` (`fast \| slow \| crawl`) | `src/workflows/stageRunnerPorts.ts:52-58, 186, 330-333` | Provider-pressure tier units are queued at | `fast` | `fast \| slow \| crawl` | **No — dead config, no consumer (G3)** |
| 18 | Circuit breaker (`withBreaker`) | `src/breakers/breakerDecorator.ts:38-48`; `src/breakers/breakerPorts.ts:50-120` | Budget gate → breaker gate → retry → fallback; open = zero calls/zero budget; trip 3 failures, reset 30 s, 1 half-open probe | Threshold 3 / 30,000 ms / 1 probe | Per-provider env/settings overrides | **Not a job-spec mode; research wiring unverified (G6)** |
| 19 | Delivery suppression `(runId, destination)` | `src/services/deliverJobs.ts:554-575, 600-625`; `src/services/deliverPipelineJobs.ts:268-275, 553-561` | Claims turn duplicate sends into `already_delivered`; sender never called | Durable `mas_delivery_claims` store (or door-backed async suppressor); absent → in-memory, run-scoped | — | Unverified for research deliver (G10) |
| 20 | Resume / re-run / replay | `src/services/jobPipelineEngine.ts:1157-1197` (resume), `1319-1351` (retry/re-run), `1040-1090` (replayRun), `1218-1266` (replayJob) | Resume from checkpoint (same run); re-run (new run, kind `re-run`); replay (new run, kind `replay`, pinned definition version); re-enter same run after eviction | — | Named refusals for replay (`job_run_not_found`, `replay_pre_retention_run`, `replay_definition_version_unresolved`) | Yes — available, unused by research today |
| 21 | `schedule` (per node) | `src/data/jobPipelinePorts.ts:100-125`; `src/services/jobPipelineConfig.ts:196-232` | Cron/interval schedule per node; enabled requires cron or interval | `{ enabled: false }` | Cron / interval grammar | Yes — disabled (tick route instead) |
| 22 | `retired` (per node) | `src/data/jobPipelinePorts.ts:186-195` | Stage never executes again; dispatch refuses / live run settles `cancelled` | `false` | Boolean | No |
| 23 | Per-stage control (`run/rerun/stop/resume/cancel/status`) | `src/workflows/researchScreenEngine.ts` (`ResearchStageOp`) | Address one stage of `research:<runId>` by `(runId, stageId)` | — | Six ops | Yes — available via `/research/runs/:runId/stages/:stageId` |
| 24 | `storageMode` (`durable \| in-memory`) | `src/config/researchJobConfig.ts` (`DEFAULT_RESEARCH_JOB_CONFIG`); `src/workflows/researchScreenEngine.ts:170-230` | Adapter mode for the job's stores; ephemeral fallback to in-memory when no durable store is reachable | `durable` | `durable \| in-memory` | Yes — durable |
| 25 | Research loop budgets (not engine modes) | `src/config/researchJobConfig.ts` (`oodaBudgetMs` 90,000; `maxParallelCandidates` 4; `retryMaxAttempts` 2) | Budgets for the OODA loop inside `runResearchPipeline` | As listed | Env-overridable bounded ints | Yes — apply inside analyze |

### (ii) Recommended resilient combination for the research job — `alpaca/paper` + `nasdaq100`

This combination uses **only modes the engine already provides**, applied to the one spec both entry points share (`research`, `src/supra/supraflo/core/jobDefinitionCatalog.ts:323-421`). It is a recommendation for the implementing change, not a change made by this survey. Venue (`alpaca/paper`) and universe (`nasdaq100`) are run parameters, not exec modes — they ride the analyze params and the stored config, and the ledger path depends on the #6301 tenant default for them (§6.3).

**Job level** (edit the spec's `executionMode` block):

| Mode | Recommended value | Reason |
|---|---|---|
| `concurrency` | `sequential` (keep) | Stages must run in order (feed → enrich → analyze → generate → deliver → evaluate); parallelising stages is not supported and would break the hand-off chain. Sequential is also the quota-friendliest shape. |
| `pacing` | `batch` (keep) | The research job has no item stream, so `online` buys nothing and `online+sync` is refused. Revisit only if a stage ever gains an item stream. |
| `delivery` | `async` (keep) | The dispatch already awaits `completion`, so the HTTP caller sees a synchronous result while the job keeps the async handle for stage control and ledger reads. Do not switch to `sync`: it adds nothing here and would forbid any future `online` pacing. |
| `shape` | `monolith` (keep for now; `sharded` is phase 2) | Sharding the nasdaq100 universe is the right phase-2 shape, but the feed/enrich steps ignore `ctx.shardKey` today (G5) — switching now would duplicate the full feed per shard. Keep monolith until the steps partition by shard key; then `sharded` on feed/enrich with `maxParallel` 2–4. |
| `durability` | `durable` (explicit; never `in-memory` for research) | Resume/replay depend on durable checkpoints and artifacts. The ephemeral fallback already exists for when no durable store is reachable; it must stay a fallback, never the configured mode. |

**Per-stage overrides** (via the existing carriers — `RESEARCH_STAGE_MODES` env default and/or the stored `stageModes` the OODA page edits; both are empty today, §2.3):

| Stage | `timeoutMs` | `retryBucket` | `maxParallel` | Reason |
|---|---|---|---|---|
| `feed` | 240,000 (align with the feed run deadline) | `acquisition` (explicit; already the table default) | — (sequential) | Feed is the provider-facing stage: it needs the acquisition budget (3 attempts, 250 ms base backoff) and a deadline that matches the run deadline instead of the incidental 600 s. |
| `enrich` | 600,000 (default; make explicit) | `report` (explicit; already the default) | — | Enrich is compute over feed output; 2 attempts of the whole stage is the correct budget once the feed has already retried its fetches. |
| `analyze` | 600,000 (explicit; must exceed `oodaBudgetMs` + agent-turn latency — see G9) | `report` (explicit; already the default) | — | Analyze runs the agent turn: 2 attempts means one full re-run of the turn. Do **not** raise this to `acquisition` — the turn is not a provider fetch, and a third attempt would re-run the whole OODA loop a third time. Align `oodaBudgetMs` inside this timeout (G9). |
| `generate` | 600,000 (default; make explicit) | `report` (explicit; already the default) | — | Report generation; 2 attempts matches the `report` bucket's design. |
| `deliver` | 300,000 (explicit; sends should not linger) | `delivery` (explicit; already the default) | — | Delivery gets the delivery budget (3 attempts, 500 ms base, 8 s cap) — the most patient bucket, correct for channel sends. |
| `evaluate` | 600,000 (default; make explicit) | `report` (explicit; already the default) | — | Post-hoc evaluation; same reasoning as enrich/generate. |

**Non-spec settings that belong with the combination** (same change, not separate work):
- `pipelinePolicy` stays at defaults (acquisition 3/250/4000, report 2/500/4000, delivery 3/500/8000, `fetchTimeoutMs` 15,000). Do not raise attempts globally — per-stage buckets already differentiate. If Alpaca rate-limits, the lever is G2 (a delay knob), not more attempts.
- `checkpointEverySteps: 1` (default) — keep; it is what makes resume exact after a mid-run failure.
- Verify (do not assume) the research feed provider is breaker-wrapped for `alpaca` (G6) before calling the combination resilient: the spec modes alone do not protect the feed.
- Keep `schedule: { enabled: false }` on the spec; the nightly run stays on the tick route with its 21:00–21:30 UTC guard.

**What this combination deliberately does not include:** `parallel` concurrency (no shards to parallelise yet), `sharded` shape (G5), `online` pacing (no item stream), `in-memory` durability (would forfeit resume), and any per-family retry/breaker copy (reuse the engine's — G1–G7 are engine additions, not research-local ones).

### (iii) Gaps (modes missing from the engine)

G1 — no partial-run outcome (shard failure fails the whole run; resume is the only recovery).
G2 — no inter-call delay / rate-limit knob (pacing is only batch/online).
G3 — pacing tiers (`fast`/`slow`/`crawl`) declared but dead — never set, never consumed.
G4 — timeouts are never retried (`timed_out` throws immediately).
G5 — sharding unusable for research until the feed/enrich steps consume `ctx.shardKey` (engine mechanism exists; step side missing).
G6 — the breaker is not a job-spec mode and its wiring into the research feed path is unverified.
G7 — no queue/backpressure mode (`async` starts work immediately; overload = refusal).
G8 — durability is not a per-stage overridable axis.
G9 — the analyze step's inner loop budgets (`oodaBudgetMs` 90 s, `retryMaxAttempts` 2) are outside the engine's modes and uncoordinated with the engine's retry/timeout.
G10 — research delivery's use of the `(runId, destination)` suppression is unverified.
G11 — the `direct_rollback` emergency bypass runs with no spec and no modes (reachable from both entry points).

Full detail, evidence, and fix locations for each gap: §4. Entry-point unification verdict: §6.5.
