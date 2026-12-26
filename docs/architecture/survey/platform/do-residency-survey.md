---
type: survey
status: snapshot
domains: [platform, data, scheduling]
capabilities: [SupraFlo, SupraTik]
issue: null
adr: [scheduling/0030]
---

# DO-residency survey — SupraFlo R2 vs ScheduledAgent DO

**Scope:** read-only survey. No code written, no issue filed or edited, nothing pushed.
**Head verified:** `11edbe051` (`feat(#6906)`, main), repo `Qunsultant/cfagent`, tree `~/workspace/cfagent-work`.
**Date:** 2026-11-30. Program: #6783 SupraFlo R2 parity (sub-issue of #6704, CTO lane).
Owner directive 2026-11-29 (`docs/architecture/enterprise/supralab.md` §5):
no DO dependency — DOs are for agent work only; all jobs R2 by default.
**Starting point:** `docs/operations/supraflo-r2-parity.md` (verified on `1f596673e`,
2026-11-29). Its load-bearing claims were re-checked on `11edbe051` below;
where the code disagrees or has moved on, the delta is noted rather than
quoting the doc blindly.

## Verdict up front

1. **The etrade Run-now job does NOT touch a DO in its dispatch or
   execution on the browser path** — the client posts to the Worker-side
   `/api/data-providers/:id/feed-run` route, which builds the Worker-side
   dispatcher (`getPipelineDispatcher`), and `FEED_JOB_RESIDENCY` defaults
   to `workflow` (R2). The run executes in `JobPipelineWorkflow`.
   **Two remaining DO involvements in the etrade job, both outside the
   dispatch:** (a) every E*TRADE quote fetch reads the OAuth token out of
   the **SessionStore DO** (`sessionstore:etrade:token` — the credential
   reference the panel shows); (b) the **deployed** value of
   `FEED_JOB_RESIDENCY` is not in the repo (absent from `wrangler.jsonc` →
   default R2, but a dashboard-set `host` would flip every feed job to R1
   without a code change). The `FEED_DEADLINE_EXCEEDED … at the pipeline
   host door` text in the user's error does **not** prove the run was on
   the DO — that string is produced by shared module code on both
   residencies. The run's actual residency is decided by its run record
   (`workflowInstanceId` present ⇒ R2), a live-data read this survey did
   not do.
2. **Other jobs still on the DO** are exactly the #6783 slices: A1 non-feed
   pipeline stages (code on main, #6796 still open), A2 step families
   (#6797), A3's 14 discrete jobs (#6798), B's 8 conditional candidates
   (#6799), C scheduled goals (#6800) — plus **token-renewal, which no
   slice covers**, and the ScheduledAgent's remaining platform duties
   (heartbeat alarm, onStart orphan settle, watchdog reconcile).
3. **Agents are still involved in the workflow, in three places:**
   the **SessionStore DO** token read (every fetch), the **OrchestratorAgent
   DO isolate** for MCP/Copilot feed dispatches (dispatch code runs there;
   the run itself is R2), and **ScheduledAgent** for goals + system
   schedules. No agent executes the feed pull itself on R2.
4. **GitHub coverage:** the failure issue exists — **twice**.
   #6926 and #6925 carry the identical title, both open, created 11
   seconds apart (see §5 — one must be closed as a duplicate).

---

## 1. The etrade Run-now trace (browser path)

Client: `src/client/dataProvidersApi.ts:283` — `POST
/api/data-providers/${id}/feed-run`.

| Hop | What happens | DO? | Evidence |
|---|---|---|---|
| 1. Worker fetch | `handleCoreLateRoutes` → `handleOpsDataWorkerRoutes` (Worker isolate, D1 ports) | No | `src/server/routes/core.ts:241`, `src/server/routes/opsDataApi.ts:50-110` (#6870, Epic #6853 Slice 4B). Zero-API-in-DO: "Every REST `/api/*` endpoint is handled in the Worker + D1" (`src/server/routes/core.ts:282-290`, #6858). |
| 2. Route handler | `handleDataProviderRoutes` → feed-run branch | No | `src/agents/routes/dataProviders.ts:1318` |
| 3. Door construction | `feedPipelineDoorFor(ctx)` returns the **Worker-side dispatcher**, not the ScheduledAgent DO stub | No | `src/agents/routes/dataProviders.ts:561-582` ("Issue #6796 — the default is the Worker-side dispatcher, not the ScheduledAgent DO stub"). `getPipelineDispatcher(ctx.env)` — `src/agents/pipelineDispatcher.ts:234`. |
| 4. Caller-side bound | `boundedFeedDispatch` races the 270s door bound (240s execution + 30s capture) | No | `src/agents/routes/dataProviders.ts:640-666` (#6710) |
| 5. Dispatch | `dispatcher.runPipelineJob` → `runPipelineJob` → feed job → `dispatchFeedJob` → `dispatchJobFor(…, FEED_DISPATCH_CORE)` | No | `src/agents/scheduledTasksPipeline.ts:1740` (`runPipelineJob`), `:1596` (`dispatchFeedJob`), `:1580` (`dispatchJobFor`) |
| 6. Residency select | `resolveFeedJobResidency`: `FEED_JOB_RESIDENCY` unset/empty ⇒ `"workflow"` (R2); `"host"` ⇒ R1; `"in-memory"` ⇒ R3 | No | `src/services/feedJobResidency.ts:26-35`. No `FEED_JOB_RESIDENCY` value in `wrangler.jsonc` (grep: no hits) — default applies unless set in the deployment dashboard. **Deployed value not verifiable from the repo.** |
| 7a. R2 start | `startJobDispatchFor` → `startPipelineJobWorkflow` → `JOB_PIPELINE_WORKFLOW` binding `.create()` (claim-check payload: ids + trigger only; definition read from D1) | No | `src/agents/scheduledTasksPipeline.ts:1420-1445`, `:978-1060` |
| 7b. R1 fallback | `dispatchControlFor` → `createScheduledAgentPipelineControl` — an **in-process** control built in the calling isolate over D1 stores (not a DO RPC) | No (in-process) | `src/agents/scheduledTasksPipeline.ts:1320-1336`, `:603-670` |
| 8. R2 execution | `JobPipelineWorkflow` composes the same step registry as the host, incl. feed steps; provider built by the capture factory with D1 capture port + R2-backed blob store; "the workflow residency has no DO storage, so the R2 seam stands in for the host's DO-shaped store" | No | `src/workflows/jobPipelineWorkflow.ts:175-230` (`feedStepDepsForWorkflow`, #3941), `:340-360` (feed step wired in this residency) |
| 9. Outcome await | `awaitJobWorkflowOutcomeFor` polls workflow status under the same 270s bound | No | `src/agents/scheduledTasksPipeline.ts:1254-1292` |
| 10. **The fetch itself** | adapter `getQuotesBatch` → `ETradeService.fetchQuotesRemote` → `ETradeClient.fetchQuotes` → `getValidTokens` → `readResolvedTokenSet` → `getKv` → **SessionStore DO** | **YES — DO callout** | `src/trading/dataProviders/adapters.ts:465` (`getQuotesBatch`), `src/services/etrade.ts:690` (`fetchQuotesRemote`), `src/trading/etrade/client.ts:492` (`fetchQuotes`), `:509` (`getValidTokens`), `src/security/etradeOAuth.ts:219` (`readResolvedTokenSet`), `:294-300` (`getKv`: `namespace: env.SESSION_STORE`), `:287-292` ("Tokens live in the SessionStore DO"). `src/security/session.ts:130-141` (`sessionStore(env)` over `env.SESSION_STORE`). The panel's credential reference `sessionstore:etrade:token` names this DO key. |

### The "pipeline host door" wording — read carefully

The user's second error,
`FEED_DEADLINE_EXCEEDED: … dispatch did not settle within 270000ms at the
pipeline host door`, is produced by `dispatchBoundFor`
(`src/agents/scheduledTasksPipeline.ts:1180-1186`) and by `runPipelineJob`
(`:1825`) — **shared module code on the dispatch path of both residencies**.
The string names the door *bound*, not the execution host. It is consistent
with an R2 run whose workflow instance outlived the 270s await (abandon-not-
abort: the instance keeps running; the caller refuses by name), and equally
consistent with an R1 run. **The error text alone cannot prove the run was
on the DO.** Deciding it needs the run record for `run:mx3gwwq7-1`
(`workflowInstanceId` present ⇒ R2; absent ⇒ R1/R3) — a live-data read, not
a code read. The retry-vs-deadline mismatch (backoff 10+20+40+80+160 = 310s
> 270s bound) is residency-independent.

### Parallel / legacy entry paths to the same route handler

- **MCP / Copilot:** `runFeedJobViaDoor` (`src/agents/orchestrator/meshDoors.ts:589-613`)
  also uses `getPipelineDispatcher(env)`. It runs inside the **OrchestratorAgent
  DO turn isolate** (the MCP turn executes there), so the dispatch *code*
  runs in a DO isolate — but the run it starts executes in R2. Same for the
  enrich/analyze/generate/deliver/chain `*ViaDoor` functions (`meshDoors.ts:869-1249,1566`).
- **DO httpEntry:** `OrchestratorAgent` still has the feed-dispatch
  start-only + enqueue dance for requests arriving at the DO
  (`src/agents/orchestrator.ts:3840-3920`, `startFeedDispatchBeforeEnqueue`,
  `enqueueHttpRequest`, `isFeedDispatchRequest` `:3867-3873`). The browser
  does not use this path (`/api/…` → Worker). The same handler
  (`handleDataProviderRoutes`) is also invoked from `routeRequest.ts:341`
  inside the DO for non-`/api` paths — a live second entry shape, not the
  browser's.
- **Scheduled tick:** `fireDuePipelineSchedules` (`src/services/pipelineTick.ts:56`)
  is Worker-side (ctx = env only, no DO), wired in `src/server/routes/queue.ts:357`
  on the `*/30` Worker cron. `wrangler.jsonc:290-296`: only `0 * * * *`
  (hourly heartbeat watchdog) and `*/30 * * * *` are live; `0 3` (token
  renewal) and `0 4` (retention) stay commented.
- **Scheduled firing:** `dispatchScheduledPipelineJob` equivalent —
  `src/agents/scheduledTasksPipeline.ts:900-977`: feed firing resolves
  `FEED_JOB_RESIDENCY` and starts a workflow instance when R2; non-feed
  firing resolves `PIPELINE_JOB_RESIDENCY` the same way (#6796).

### Feed-job inventory (one dispatch widening, not per-job migrations)

The feed registry (`src/services/feedPipelineJobs.ts:103-347`) holds **19
quotes feeds** (1 yahoo-nasdaq100 + sp100/sp500/dow/sp400 + 11 sector
quotes + alpaca/etrade/public nasdaq100) plus fundamentals / technicals /
sentiment / universe / options-chains — 26 catalog entries, all
configurations of the one feed job (per #6796 body; count re-verified in the
registry list). `etrade-nasdaq100-quotes` is at
`src/services/feedPipelineJobs.ts:302` (`sourceId: "etrade"`, `dataset:
"quotes"`, `family: "index100"`, consumers enrich/analyze/research).

---

## 2. What OTHER jobs still run on the DO — and which slice covers them

"Runs on the DO" below means dispatch or execution goes through the
ScheduledAgent DO (R1) or a DO-backed store. The program rule is that no
slice counts as done on R1 evidence.

### 2a. Pipeline stages (enrich / analyze / generate / deliver / chains)

| Family | Dispatch today (11edbe051) | Execution | Slice |
|---|---|---|---|
| Feed (all 19 quotes feeds + datasets) | R2 by default (`FEED_JOB_RESIDENCY`, workflow default) via Worker dispatcher | R2 `JobPipelineWorkflow` | Done — #4171 / PR #6702. No new issue needed for the move itself; the etrade failure is #6926. |
| Enrich / analyze / generate / deliver / chains (pipeline-composed, incl. per-stage run/resume/retry/cancel) | R2 by default via `PIPELINE_JOB_RESIDENCY` (`dispatchPipelineJob`, `src/agents/scheduledTasksPipeline.ts:1616-1621`) and the Worker dispatcher; the four completion hand-offs run on R2 | R2 (steps composed in `jobPipelineWorkflow.ts:385-445`) | **A1 #6796 — code on main, issue still OPEN.** The pin it changes (`tests/feed_residency_decision_3992.test.ts:12-14`, "non-feed pipeline jobs and chains remain host-resident") is the thing the slice changes; closure/live-proof is what is outstanding, not the dispatch code. |
| Options screen steps | Steps composed in R2 (`jobPipelineWorkflow.ts:433-436`) but verification owed | R2-composed, unverified | **A2 #6797** |
| Options chain (6 steps: feed/assemble/generate/store/serve/deliver) | Steps composed in R2 (`:437-441`) | R2-composed, unverified | **A2 #6797** |
| Screener pipeline steps (`screener.feed/gather/analysis`, `enrich.screener`/`analyze.screener`) | Steps composed in R2 (`:429-432`) | R2-composed, but the steps call back into `ScreenerAgent` via `deps.agentFor(userLogin)` in the DO residency; the workflow residency binds `stageServices` instead (`src/supra/supraflo/adapters/screenerPipelineJobs.ts:449-456`, #6699; `agentFor` bound at `:2359` via `screenerAgentStub`) | **A2 #6797** — done test requires the `ScreenerAgent` callback replaced by a workflow-resident equivalent, or an explicit decision that it stays. Whether `stageServices` already is that equivalent is verification owed, not a code gap. |
| Research steps (`analyze.ooda`, `evaluate.apply`) | Composed into the shared registry in the scheduled-agent residency (`src/agents/scheduledTasksPipeline.ts:656-660`, #5237) | R1 for the scheduled-agent composition; the R2 research path is the separate #6380/#6381 cutover (OODA dispatch builds an inline control today) | **Not in #6783 slices as a named item** — owned by #6380 (cutover) / #6381 (durable async) under #5109. Flagged here because a research *scheduled* firing is an A3 item (below) while the research *steps* are not. |

### 2b. The 14 discrete scheduled jobs — A3 #6798 (all open, all in the one issue)

| Job | Dispatch / execution today | Notes |
|---|---|---|
| Nightly OODA research (`research`, `oodares`; stored schedule `nightly-research`) | R1 (stored schedule; seeded paused/monthly). R2 path exists and is proven by the manual/MCP route (`dispatchResearchEngineRun`, `src/workflows/researchScreenEngine.ts:328`). Needs resume + re-time and the `FAILURE_RESEARCH_DEPS_MISSING` fix (research stage deps wired only in the engine seam, `src/agents/orchestrator.ts:1225-1235`). | A3 #6798 |
| `autonomousGoalScreen` | Flag-gated workflow-first (#1997) | A3 — make unconditional, remove flag gate + chain-mode direct path |
| `autonomousStrategyDiscovery` | R1, `runDiscoveryRequest` in-process (`src/services/scheduledTasks.ts:4410`) | A3 #6798 |
| `autonomousOptionsAnalysis` (direct branch only) | Direct branch runs `UnifiedOptionsService.execute()` in-process; sharded path already R2 | A3 #6798 |
| `opportunity-hunt` | Cron `0 7 * * *`, enabled; pure compute over D1 | A3 #6798 |
| `index-refresh-wikipedia` | Cron `0 4 * * 0` weekly per the issue body; D1-backed. **Discrepancy:** `wrangler.jsonc:293-295` has the `0 4` cron commented out — the Worker cron does not fire it; verify live whether the DO alarm still fires it. | A3 #6798 |
| Lifecycle digest pass | Every alarm tick, once-per-UTC-day guard; pure D1 reads + cfpay A2A sends | A3 #6798 |
| Reflection rider | Weekly, idempotent route-side; body not read — confirm before slicing (per issue) | A3 #6798 |
| Strategy-weight adaptation rider | ISO-week guard; pure compute over D1/ORM | A3 #6798 |
| Reports canonical-index backfill rider | Weekly guard + marker; D1 + index write | A3 #6798 |
| Retention pass | Stored system schedule, seeded paused/monthly; body not read — confirm before slicing (per issue). The `0 4` Worker cron is commented out, so it fires from the DO alarm today. | A3 #6798 |
| Stale-ledger sweep | Pure D1/ledger scan + prune | A3 #6798 |
| Stale-async-job sweep | Store scan over D1 async-job records | A3 #6798 |
| `runPipelineJobSchedule` / `runWorkflowStage` | Dispatch mechanisms, not jobs; the non-feed half is the A1 dispatch gap | A3 (no separate work) / A1 #6796 |

### 2c. The 8 conditional candidates — B #6799 (all open, all in the one issue)

| Job | Condition to meet before the R2 move |
|---|---|
| `daily-social-post` (`social.publish`) — disabled | Social stores are DO-backed; need D1 ports first |
| `pipeline:social-daily` | Same DO-store caveat; needs re-expression as a chain |
| `chain.execute` goals | Leg executors are DO-door calls today; needs workflow step equivalents |
| `autopilot-monthly-evaluation` | Stateless dry-run behind a route seam; needs design, not a mechanical move |
| `index-refresh-holdings` — disabled | No ETF holdings-file fetcher binding exists; moot until then |
| Knowledge corpus sync rider | Sync state in DO storage today; needs a D1 port |
| `collectIvHistory` | Arming not established; confirm before slicing |
| Screener pipeline steps (agent binding) | Covered by the A1 dispatch widening, but the `ScreenerAgent` callback needs a workflow-resident equivalent verified (same gap as A2) |

### 2d. Scheduled goals — C #6800 (open)

Goals live in the ScheduledAgent DO (`src/agents/scheduled-agent.ts:659, 3524, 3547`);
firing claims in DO storage (`goalFiringKey`, `:2722-2727`; in-isolate map
`:714-719` + `ctx.storage` markers). Operations execute in the DO tick
(`scheduled-agent.ts:3400-3940` — budget check via PaymentsAgentStub,
agentic-loop branch, `pipeline:` branch, `social.publish`,
`resource.*`, `index.refresh_*` all run in-process in the DO). Goal firing
records `workflowId: null` (`:2626-2640`) — the gap stated in code. Goal
doors stay on the DO: `listScheduledGoalsViaDoor` /
`triggerScheduledGoalViaDoor` (`src/agents/orchestrator/meshDoors.ts:503-547`,
comment: "The goal doors above stay on the DO (slice C)"), and
`agentScheduleExecutor.ts:76-124` uses `getScheduledAgentDoor` for goal
list/add/remove/trigger. A goal's *underlying job* follows that job's
residency (feed → R2, else host), but the goal machinery itself is
DO-resident. Done test (#6800): goal firing and goal operations execute on
R2 with live proof — or an explicit decision records that goals stay R1.

### 2e. NOT covered by any #6783 slice — the gaps this survey found

| Item | Still on the DO | Evidence | Coverage |
|---|---|---|---|
| **Brokerage token renewal** (E*TRADE token renewal — the credential the etrade feed job depends on) | Stored system schedule seeded + reconciled by `ScheduledAgent.onStart`; the `0 3` Worker cron is commented out, so it fires from the DO alarm. | `src/agents/scheduled-agent.ts:1454-1470` (six system schedules: token-renewal, retention, nightly-research, two sweeps, watchdog); `wrangler.jsonc:293-295` (`0 3` commented). | **Uncovered.** Not in A3's 14, not in B's 8. Needs a decision/issue of its own. |
| **E*TRADE / session token storage** | Tokens + sessions live in the **SessionStore DO** (`env.SESSION_STORE`); every feed fetch reads the token from it (§1 hop 10). | `src/security/etradeOAuth.ts:287-292` ("Tokens live in the SessionStore DO; the legacy KV fallback … never moves back to KV" — #329); `src/security/session.ts:123-141`. | **Uncovered.** No #6783 slice covers token/session storage. The #329 decision rules out KV; a D1 move would need a new decision. Until then, #6926's "no DO involvement" cannot be literally met for E*TRADE — the callout must either be accepted as out of scope or given its own issue. |
| **Social pipeline stores** | `runSocialDailyPipeline` stores built from `SESSION_STORE` DO namespace | `src/agents/scheduled-agent.ts:3551-3560` (`createSocialPipelineStoresFromNamespace(env.SESSION_STORE)`) | Partially B #6799 (`daily-social-post`, `pipeline:social-daily` — D1 ports first) |
| **DO ledger tables (frozen)** | `job_run_records`, `mas_reports`, `mas_job_outcomes`, `job_stage_events`, `mas_async_jobs` ledger role in DO storage — frozen pre-cutover history, not a live split (per parity doc) | Parity doc §"Remaining" item 4 | **#6627 (open)** — DROP after cutover verification. Cleanup, not parity. |
| **ScheduledAgent platform duties** (not jobs) | onStart orphan settle (`scheduled-agent.ts:1372-1411`, #4002); heartbeat alarm arming (`:1416-1433`, ADR 0030 #4234); missed-schedule watchdog reconcile; `getScheduledTasks` now returns only strategy-scan observe + stock-copilot tasks (`:1360-1369` — pipeline declarations moved to the Worker tick) | See cites. | Not slice work — the DO keeps these by design ("DOs are for agent work only"; the agent's own lifecycle duties stay). |
| **DO method surface** | `ScheduledAgent.runPipelineJob` (`scheduled-agent.ts:2730-2745`) and sibling pipeline verbs still exist and delegate to the module functions. No production caller found outside the dispatcher / routes / meshDoors layers (grep for `.runPipelineJob(` across `src/`, excluding those files and tests, returns nothing). | Grep 2026-11-30 | No slice — dead-ish surface; removal is cleanup, not parity. `getScheduledAgentDoor` remains live for goals + watchdog (`src/agents/orchestrator.ts:1463,2400`, `src/agents/orchestrator/meshDoors.ts:471`). |

### 2f. Things already off the DO (verified, for the record)

- Feed dispatch + control plane: Worker dispatcher (#6796) — §1.
- Pipeline dispatch + control plane: same dispatcher; `PIPELINE_JOB_RESIDENCY`
  (`workflow` default) — `src/agents/scheduledTasksPipeline.ts:1072-1110`
  (`PIPELINE_DISPATCH_CORE`).
- Scheduled pipeline tick: Worker `*/30` cron (`pipelineTick.ts:56`,
  `queue.ts:357`); `getScheduledTasks` no longer declares pipeline tasks.
- Run ledger: unified in D1 (#6101/#6103/#6235/#6609); DO tables frozen.
- Delivery suppression: D1 (`createD1DeliverySuppressor`,
  `src/services/workflowScreenDelivery.ts:85`; used at
  `scheduledTasksPipeline.ts:494` and `jobPipelineWorkflow.ts:71`).
  Note a stale comment in `jobPipelineWorkflow.ts` still describes "the
  door-backed async suppressor — claims go through the shared Orchestrator
  instance's claims door"; the code returns the D1 suppressor. Cosmetic
  mismatch, worth a drive-by correction, not a migration.
- `/api/*` routes: Worker + D1 (#6858 Zero-API-in-DO; #6870 ops-data routes).
- Screener / trading / payment / saga on-demand doors: R2 workflows
  (`ScreenerScreenWorkflow`, `TradingTradeWorkflow`, `PaymentWorkflow`,
  `SAGA_WORKFLOW`) — per parity doc; not re-verified in this survey beyond
  the workflow classes' existence.

---

## 3. Are Durable Object agents still involved in this workflow?

Short answer: **yes, in three places — but no agent executes the feed pull
itself on R2.** The feed pull runs in `JobPipelineWorkflow` (Cloudflare
Workflows, not a DO). The remaining involvements are the request/turn
isolate, the token store, and the goal/schedule machinery.

| Agent / DO | Role in the etrade feed-job workflow | Removed by the R2 move? |
|---|---|---|
| **ScheduledAgent** (DO, `src/agents/scheduled-agent.ts`) | **Not in the feed dispatch or execution path anymore.** The control plane moved to the Worker dispatcher (#6796). Still hosts: goal firing/operations (§2d), the six system-schedule alarms (incl. token-renewal), heartbeat alarm, onStart orphan settle, missed-schedule watchdog. Its pipeline verbs (`runPipelineJob` `:2730`, etc.) still exist as delegating methods with no production caller found outside dispatcher/routes/meshDoors. | No — the agent remains for agent work (the directive's point). Its *pipeline* duties are gone; its *schedule/goal* duties are slices A3/C work. |
| **OrchestratorAgent** (per-login DO) | **Request/turn isolate, not executor.** (a) The browser's `/api/data-providers/…/feed-run` does NOT run in it (Worker route, #6858/#6870). (b) The legacy non-`/api` entry and the DO httpEntry start-only/enqueue dance (`orchestrator.ts:3840-3920`) still route feed-dispatch requests through the DO when they arrive there. (c) MCP/Copilot feed runs execute the dispatch code inside the OrchestratorAgent turn isolate (`runFeedJobViaDoor`, `meshDoors.ts:589` → `getPipelineDispatcher` in-process); the run itself executes in R2. (d) The per-login `mas_async_jobs` store lives in this DO — the #6722 dispatch-row join reads it from the Orchestrator side. | Partially — the Worker route removed the browser path; the MCP path and the async-job store remain DO-side by architecture. |
| **ResearchAgent** (per-login DO) | **Not involved.** It owns research config/history/track record and the OODA research surface; it neither dispatches nor executes feed jobs. (Feed jobs list `research` as a *consumer* of their output.) | n/a |
| **ScreenerAgent** (DO) | **Not involved in the feed path.** Involved only in screener pipeline steps via the `agentFor` callback in the R1 residency (`src/supra/supraflo/adapters/screenerPipelineJobs.ts:222,449-456,2359`); the R2 residency binds `stageServices` instead (#6699). | A2 #6797 owns the verification/decision. |
| **SessionStore** (DO — not an agent, a storage DO) | **The hard DO callout in the etrade fetch path.** Every `fetchQuotes` reads the OAuth token from it (§1 hop 10). Also holds sessions and the social pipeline stores. | **No.** No #6783 slice covers it; #329 rules out KV. "No DO involvement at all" for E*TRADE cannot be literally true until this is decided (D1 port, or an explicit accepted-callout ruling). |
| **PaymentsAgentStub** (DO) | Goal budget checks only (`scheduled-agent.ts:3490-3510`); not in the feed path. | n/a |
| **TickerAgent** (DO) | WebSocket market quotes only; not in the feed path. | n/a |
| **JobPipelineWorkflow / ScreenerScreenWorkflow** (Cloudflare Workflows, R2) | The executors. Not DOs. | — (this is the destination) |

### The E*TRADE credential/token path, end to end

1. Panel shows credential reference `sessionstore:etrade:token` — a
   SessionStore DO key.
2. Connect/renew/revoke write tokens into the SessionStore DO
   (`src/security/etradeOAuth.ts:426-501`; `TOKEN_PORTS_ENABLED` path uses
   the same DO via `tokenFamilyPorts`, `:302-308`).
3. Every fetch reads them back: `getValidTokens` (`:1045`) →
   `readResolvedTokenSet` (`:219`) → `getKv` (`:294-300`,
   `namespace: env.SESSION_STORE`) → DO `kv_store` table. Isolate cache
   (`readTokenCache`/`tokenCacheKey`) serves repeats within one isolate;
   the DO read is the source of truth.
4. Token **renewal** (the freshness half) fires from the ScheduledAgent DO
   alarm (system schedule; §2e) — not from the Worker cron (`0 3`
   commented out). So both the read *and* the renewal of the E*TRADE
   credential are DO-backed today.

---

## 4. GitHub coverage (read-only; verified 2026-11-30)

### Program #6783 — all open

| Issue | State | Title |
|---|---|---|
| #6783 | open | [Program] SupraFlo R2 parity (parent #6704, CTO lane; filed by COO-spr9 at owner direction) |
| #6796 | open | [SupraFlo R2] Widen scheduled-pipeline dispatch to R2 — one pipeline, five stages (A1) |
| #6797 | open | [SupraFlo R2] Pipeline-composed step families onto R2 — options screen, options chain, screener steps (A2) |
| #6798 | open | [SupraFlo R2] Discrete scheduled jobs onto R2 (14) (A3) |
| #6799 | open | [SupraFlo R2] Conditional candidates (8) — move to R2 once their condition is met (B) |
| #6800 | open | [SupraFlo R2] Scheduled goals off the R1 DO (C) |

Note on #6796: the A1 *code* is on main (Worker dispatcher, `PIPELINE_JOB_RESIDENCY`
workflow default, Worker `*/30` tick — `changelog.d/6796-r2-dispatch.md`), but
the issue is still open. Per this repo's convention issues close only after
merge + §15 report with user approval, so "open" here means closure/live-proof
is outstanding, not that the dispatch is unbuilt. Same pattern presumably
applies to the other slices; this survey verified code presence, not closure
readiness.

### The etrade failure — filed, twice

| Issue | State | Title |
|---|---|---|
| **#6926** | open | [5109] etrade-nasdaq100-quotes Run-now fails FEED_FETCH_FAILED (101 requested, 0 received) — fix on SupraFlo R2 with no DO involvement (parent #5109, `lane:clo-arsi`, created 2026-11-30T16:30:37Z) |
| **#6925** | open | *Identical title* (parent #5109, `lane:clo-arsi`, created 2026-11-30T16:30:26Z — 11 seconds earlier) |

**#6925 and #6926 are apparent duplicates of the same filing.**
Same title, same parent, same labels, created 11s apart. One must be
closed as a duplicate of the other — do not file a third. (This survey
filed nothing.)

### Searches

- `repo:Qunsultant/cfagent etrade-nasdaq100-quotes` → 3 hits: #6926, #6925,
  #3632 (open, CTO lane: "[#3460] Broker-neutral stock quote feed:
  feed.etrade shard + planner/gate/assembly keyed on etrade" — older,
  related, not the R2 move).
- `repo:Qunsultant/cfagent FEED_FETCH_FAILED` → 4 hits: #6926, #6925,
  #3992 (open: feed-run deadline substrate, follow-up to #3976),
  #4002 (open: Yahoo feed-runs failing `FAILURE_ASYNC_JOB_FAILED`).
- `repo:Qunsultant/cfagent "feed R2"` (quoted phrase) → 0 hits.
- (a) *This feed failure* — covered by #6926 (modulo the #6925 duplicate).
- (b) *Moving feed jobs fully off the DO* — **no dedicated issue.**
  #6926 owns the etrade instance + the R2-no-DO requirement; the
  program-level "no DO dependency" rule lives in #6783, not in a
  feed-specific issue. The remaining feed-path DO dependency (SessionStore
  token read, §1 hop 10 / §2e) has **no issue at all**.

### Related open issues noted

- #6627 (open, under #6101): drop the frozen DO ledger tables after
  cutover verification — cleanup, not parity.
- #3632 (open, CTO lane): etrade feed shard — predates the R2 program.

---

## 5. Re-verification of the parity doc on 11edbe051 + follow-ups

`docs/operations/supraflo-r2-parity.md` was verified on `1f596673e`
(2026-11-29); head is now `11edbe051`. Spot-checks on the new head:

- ✅ "Feed jobs run on R2 by default (#4171, PR #6702)" —
  `resolveFeedJobResidency` returns `"workflow"` when unset
  (`feedJobResidency.ts:26-35`).
- ✅ "The control plane moves off the DO" — `feedPipelineDoorFor` builds
  the Worker dispatcher; `getScheduledTasks` returns only observe +
  copilot tasks (`scheduled-agent.ts:1360-1369`); pipeline tick is Worker
  `*/30` (`wrangler.jsonc:290-296`).
- ✅ "Run ledger unified in D1" — not re-verified line-by-line here; the
  DO tables are referenced as frozen in #6627 (open).
- ⚠️ "Live proof per family on R2. Feed has it." — **not established by
  this survey and in tension with the user's failed run.** A failed run is
  not proof of R2 execution, and the error text is residency-agnostic
  (§1). Live proof for the etrade feed specifically needs the run
  record's `workflowInstanceId` (or a fresh successful Run-now on R2).
- ⚠️ "The 19 quotes feeds are parameter sets; the 26 feed-catalog entries
  are configurations of the one feed job" — count re-verified in the
  registry (`feedPipelineJobs.ts:103-347`): 19 quotes datasets, 26
  catalog entries including options-chains/universe/fundamentals/
  technicals/sentiment. ✅
- ⚠️ A3's `index-refresh-wikipedia` "cron `0 4 * * 0` weekly, enabled" vs
  `wrangler.jsonc` with `0 4` commented out — the doc/issue and the
  deployment config disagree about how it fires. Needs a live check.
- ⚠️ The doc's "Remaining" item 1 cites `scheduled-agent.ts:1446-1466`
  for R1 dispatch; on `11edbe051` the non-feed dispatch goes through
  `dispatchPipelineJob` (R2 by default) — the A1 code has landed since
  the doc's verification commit. The doc is stale on this point, not
  wrong at its verification time.

### Follow-ups for the parent (no filing done — read-only task)

1. **Dedup #6925 vs #6926** — close one as a duplicate (same title,
   parent, labels, 11s apart). Verify the bodies are identical before
   closing; keep #6926 (the one recorded in MEMORY.md).
2. **Token-renewal has no slice** — it is DO-alarm-fired and is the
   freshness half of the E*TRADE credential. Decide: new issue under
   #6783 (or under #5109), or an explicit ruling that it stays R1.
3. **SessionStore token read** — decide the scope of "no DO involvement"
   for #6926: either file the D1-port move for E*TRADE tokens (new
   decision — #329 rules out KV, so this is a design question, not a
   mechanical move) or record an explicit accepted-callout ruling on
   #6926. Until then the R2 run still calls a DO on every fetch.
4. **Prove the etrade run's residency** — read the run record for
   `run:mx3gwwq7-1` (`workflowInstanceId`) or run a fresh Run-now and
   read back its residency + instance id. Do not assert R2 from the
   error text.
5. **Verify `FEED_JOB_RESIDENCY` in the deployment** — confirm it is
   unset (⇒ R2 default) and not `host`. Not determinable from the repo.
6. **Index-refresh-wikipedia firing** — reconcile the A3 "cron enabled"
   claim with the commented-out `0 4` cron.
7. **Stale "door/host" language** — `dataProviders.ts:12,719`
   ("pipeline host door since #3578"), `dispatchBoundFor`'s "at the
   pipeline host door" string, and the `FeedPipelineDoorLike` name all
   still say DO/host after the #6796 move. Cosmetic, but it is exactly
   what made the user's error look like a DO failure. A rename/comment
   pass would prevent the next misread.

### What this survey did NOT verify

- The deployed env values (`FEED_JOB_RESIDENCY`, `PIPELINE_JOB_RESIDENCY`)
  and the deployed app version — repo-only reads cannot see them.
- Live proof of any family's R2 execution (no browser / live run in this
  survey).
- The on-demand R2 doors' live behavior (screener/trading/payment/saga
  workflows) beyond the workflow classes' existence.
- The exact alarm-callback wiring that fires token-renewal (traced to the
  onStart reconcile comment; the callback dispatch itself was not fully
  read).
