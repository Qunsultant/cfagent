---
type: survey
status: snapshot
domains: [scheduling]
capabilities: [SupraTik]
issue: "#3121"
adr: []
---

# #3121 Phase 2 survey — scheduling inventory on current main

- **Commit surveyed:** `20d26df2` (`docs(4120): correct the KV claim in the Cloudflare manifest`), `origin/main`
- **Method:** read-only. `git fetch origin 'main:refs/remotes/origin/main'` in `~/workspace/fix-yahoo-row-gapfill`, then `git show origin/main:<path>` / `git grep` on `origin/main`. No working-tree changes, no branches, no PRs, no issues. (The clone's working tree already had unrelated local Yahoo-gapfill modifications; none were touched.)
- **Baseline:** `docs/architecture/solution/supratik-solution.md` (verified at mains `3c352390` / `90fb058b`, Nov 2026) was used as a checklist, and every item below was re-verified against `20d26df2`. Where S0 and current main differ, the difference is flagged `CHANGED SINCE S0`.
- **Scope note:** "store" below means a distinct persistence mechanism + owner, not a table. "Writer" means a function that creates a new `job_run_records` row or a new `mas_async_jobs` row (status mutations and adjacent-table writes are listed separately and NOT counted). "Read path" means a distinct (endpoint → store) pair serving a UI surface, plus internal watchdog reads listed separately.

## Headline: the one fact Phase 2 must design around

**CHANGED SINCE S0 — the Worker crons are OFF.** `wrangler.jsonc:224-235` (issue #4112, owner direction): *"NO schedules and NO triggers. Every cron entry is commented out, so nothing fires — no ScheduledAgent tick, no nightly research run, no retention pass. The `scheduled()` handler and `resolveCronEntryPoint` stay in code and become unreachable, so restoring a schedule is an uncomment here, not a code change."* The three cron strings (`0 3 * * *`, `*/30 * * * *`, `0 4 * * *`) still exist only as commented JSON and as the in-code inventory `src/services/scheduleSystems.ts:92` (`WORKER_CRON_TRIGGERS_INVENTORY`). All of §1-T1, §2-W2, §5-E1's wake-up, and both watchdogs' "tick" assumptions are therefore currently unreachable in production. #3123/#3124 must state whether the unified design assumes the crons come back (uncomment) or must work without them.

---

## 1. Schedule stores

| # | Kind | Storage | Modules that read/write it | Routes / APIs that expose it |
|---|------|---------|----------------------------|------------------------------|
| S-1 | T2 SDK alarm schedules | **Agents SDK job queue, `cf_agents_jobs`** — framework-owned table in the agent DO; no cfagent DDL. Armed via `ctx.schedule` / `ctx.scheduleEvery`; listed via the Agent base `listSchedules()` (context type `src/agents/routes/schedules.ts:123-124`; wired in `src/agents/orchestrator.ts:581,640,754` as `listSchedules: () => this.listSchedules()`). Hung-timeout mechanism is the SDK's `cf_agents_jobs.hung_timeout_seconds`, 30 s default (S0 §7 O1). | `src/agents/orchestrator.ts` (arming sites incl. `:1317`, `:1798`); `src/agents/routes/schedules.ts` (`armFromTiming` `:282-286`, `ctx.schedule(timing.cron, …, { idempotent: true })`); `src/actors/cfAgentsAdapter.ts:67` (`createCfActorSchedule` → `ActorSchedulePort`, `src/actors/actorPorts.ts:233`); Think declarations via `getScheduledTasks` (§5-E14) | `GET /api/schedules` (`src/agents/routes/schedules.ts:285`); `GET /api/schedules/:id` (`:456`); `POST /api/schedules/create` (`:~650`); `POST /api/schedules/:id/trigger|pause|resume`, `PUT /:id`, `DELETE /:id` (see §4) |
| S-2 | T2 paused schedules | **DO SQLite table `paused_schedules`** — `src/data/pausedSchedulePorts.ts:39` (`PAUSED_SCHEDULES_TABLE`). Two production adapters over the same table: sync `SqlPausedScheduleStore` (`src/data/doSqlitePausedScheduleAdapter.ts:118`) and async `DoSqlitePausedScheduleStore` (`:143`); test double `InMemoryPausedScheduleStore` (`src/data/inMemoryPausedScheduleAdapter.ts:12`). Port: `PausedScheduleStore` (`pausedSchedulePorts.ts:68`, `save/get/list/remove`). | `src/services/scheduleManagement.ts` (`scheduleToPausedRecord` `:41`, `pausedRecordToListItem` `:66`, `resolveScheduleUpdate` `:104`); `src/agents/routes/schedules.ts` (`pausedStore()` factory `:258` via `createOptionsDiscoveryPorts`, `src/data/createOptionsDiscoveryPorts.ts:129-130`); `src/agents/routes/maintenance.ts:62` (wipe list) | Same `/api/schedules` family as S-1: list merges paused rows back in (`routes/schedules.ts:296-306`); pause `:480`, resume `:509`, delete-of-paused `:335-342`, detail fallback `:465-468` |
| S-3 | T3 tick-polled goal schedules | **ScheduledAgent DO key-value, key `"goals"`** — `src/agents/scheduled-agent.ts:415` (`getGoals()` reads `ctx.storage.get("goals")`, seeds from `DEFAULT_SCHEDULES` when empty) and `:424` (`saveGoals()` writes `ctx.storage.put("goals", goals)`). No SQL, no table. Seeds: `DEFAULT_SCHEDULES`, `src/schedule.ts:83` (8 shipped goal ids). Adjacent KV keys in the same DO, not schedule stores: `"tickHistory"` (`:427-436`, cap 50) and `"jobRunRecords"` (`:447`, cap 500 — the goal half of the ledger, see §2-W3). | `src/agents/scheduled-agent.ts` (`getGoals` `:414`, `saveGoals` `:423`, `listGoals` `:1994`, `addGoal` `:2073`, `removeGoal` `:2149`, `setGoalEnabled` `:2162`, `triggerGoal` `:2621`, `onCron` `:1172`); timing `isDue`/`isValidCron`/`zonedDateParts` in `src/schedule.ts:375,346,245`, re-exported by `src/services/consolidatedScheduling.ts` | `GET/POST /api/schedule/goals`, `POST /api/schedule/goals/:id/enabled`, `POST …/trigger`, `DELETE /api/schedule/goals/:id`, `GET /api/schedule/ticks`, `GET /api/schedule/operations`, `GET /api/schedule/builtin-goals` — all in `src/server/routes/trading.ts:48-180` (`handleTradingScheduleRoutes`), forwarding to the `SCHEDULED_AGENT` "default" stub |
| S-4 | Synthesized / chain schedules (projection) | **D1 tables `agent_chains` + `agent_synthesized_schedules`** (Drizzle schema, `src/data/drizzleSchema.ts` via `src/data/d1ChainScheduleAdapter.ts:17-24`). Port `ChainScheduleStore` (`src/data/chainSchedulePorts.ts:95`); production adapter `D1ChainScheduleAdapter` (`d1ChainScheduleAdapter.ts:103`); test double `InMemoryChainScheduleAdapter` (`src/data/inMemoryChainScheduleAdapter.ts:19`). This is a **projection** of DO transitions, not the live store: `createChainScheduleAdapter` returns null when `AGENT_DB` is unbound (`src/data/createChainSchedulePorts.ts:35-41`); `reconcileChainSchedules` (`src/data/chainScheduleProjection.ts:230`) is invoked from `ScheduledAgent.reconcileChainScheduleProjection` (`scheduled-agent.ts:2307-2344`, after `synthesizeChainSchedule` `:2263`). | `src/data/chainScheduleProjection.ts` (`projectTransition` `:130`, `reconcileChainSchedules` `:230`); `src/data/createChainSchedulePorts.ts` (`projectAfterTransition` `:60`, `readChainStatus` `:119`); `src/data/chainStatusRoute.ts:16` (admin-gated reconcile route) | No user-facing schedule CRUD. Read-only status via `readChainStatus` (`createChainSchedulePorts.ts:119`); admin reconcile route (`src/data/chainStatusRoute.ts`) |
| S-5 | T4 async-job follow-up chains | **DO SQLite table `mas_async_jobs`** — DDL in `src/data/doSqliteAsyncJobAdapter.ts:54` (`CREATE TABLE IF NOT EXISTS mas_async_jobs …`), indexes `:70,77,132-133`, additive-column migrations `:85-130` (`parent_job_id`, `job_kind`, `channel`, `not_before`, `stage`, `chain_id`, `stuck_alerted_at`, `trigger`, `triggered_by`, `schedule_id`, `last_activity_at`, `error_code`). Port family in `src/data/asyncJobPorts.ts` (queue/read ports; scan SQL as data `:318` `ACTIVE_JOB_PAYLOADS_SQL`, `:329` `LIST_RUNNING_SQL`). | `src/agents/orchestrator/asyncJobs.ts` (insert via `submitAsyncJob` `:358`; reads via `ports(ctx)`); `src/agents/orchestrator.ts` (`submitAsyncJob` wrapper `:1711`, `listAsyncJobs` `:1733`, `getAsyncJob`); `src/agents/routes/workflowRuns.ts:93` (`workflowRunRows`) | `GET /api/jobs` (`src/agents/orchestrator.ts:2805`, `listAsyncJobs`); `GET /api/workflow-runs` (`src/agents/routes/workflowRuns.ts:525`); `?tab=queues` (Queues tab); `POST /api/maintenance/clear-table` (wipe, `src/client/AdminQueueWipePanel.tsx:59`) |
| S-6 | T1 Worker cron duties | **No store — deployment config, currently disabled.** `wrangler.jsonc:224-235`: all three `triggers.crons` entries commented out (#4112, see headline). The dispatch code survives: `src/server.ts:304-306` (`scheduled()` → `handleScheduledEvent`); `src/server/routes/queue.ts:197` (`handleScheduledEvent`, thin dispatch via `resolveCronEntryPoint`); named entry points `src/services/consolidatedCronEntries.ts` (`runTickEntryPoint` `:292`, `runRenewTokensEntryPoint` `:469`, `runRetentionEntryPoint` `:525`, `runCronEntryPoint` `:591`, `resolveCronEntryPoint` `:104`). In-code inventory of the (disabled) triggers: `src/services/scheduleSystems.ts:92`. | `src/services/consolidatedCronEntries.ts`; `src/server/routes/queue.ts`; `src/observability/scheduledJobOutcomes.ts` (per-tick trace, `WORKER_TICK_CRON` `:45,180`) | No management API. Dispatch reporting only: `POST /schedules/record-cron-dispatch` (`src/agents/routes/schedules.ts:1009` → `src/agents/routes/cronDispatchRecord.ts`, `handleCronDispatchRecordRoute`) |

**Not schedule stores (excluded from the count, recorded so #3123 does not re-home them):**

- Guard markers in `mas_settings` (`research_scheduled_last_run`, reflection/adaptation/corpus-sync weekly guards, `reports_index_backfill_last_run`) and `agent_digest_pass_days` — durable *guards* for the §1.2 tick fan-out, not schedules. Fan-out itself lives in `runTickEntryPoint` (`consolidatedCronEntries.ts:292`) — 7 dispatches (ScheduledAgent `onCron` + research + reflection + adaptation + corpus sync + reports-index backfill + digest pass).
- Pipeline job definitions/instances (`src/services/jobPipelineEngine.ts`, `deps.stores.definitions/instances`) behind Think-declared pipeline tasks (`ScheduledAgent.getScheduledTasks`, `scheduled-agent.ts:671`, `declarePipelineTasks`). **Candidate 7th store — backing not traced in this survey** (whether DO KV or DO SQLite); #3123 should pin it before unifying, since pipeline jobs are the `job-pipeline` ledger system (§2-W6).
- `mas_job_outcomes` / `mas_job_outcomes_meta` — the outcome sink (`src/supra/supraflo/core/jobOutcomes.ts:59` `recordJobOutcome`), not a schedule store.
- `mas_opportunity_scans` — scan-result store with no schedule linkage columns (S0 B-L-03, open #3314).

### §1 count: 6 distinct schedule stores

S-1 SDK `cf_agents_jobs` · S-2 `paused_schedules` (DO SQLite) · S-3 `goals` DO KV key · S-4 D1 `agent_chains`/`agent_synthesized_schedules` (projection) · S-5 `mas_async_jobs` (DO SQLite) · S-6 Worker cron config in `wrangler.jsonc` (disabled). The same logical schedule can therefore live in up to three places at once (live SDK row + paused copy + D1 projection), and the goal store shares its DO with two ledger-adjacent KV keys.

---

## 2. Run-ledger writers

Store primitives (3 — everything below funnels through one of these):

- **P-A — `SqlJobRunRecordStore.record`** (`src/data/doSqliteJobRunRecordAdapter.ts:197-199` → `recordSync` `:123`, `INSERT INTO job_run_records …` `:126`, per-job prune to `JOB_RUN_RECORDS_PER_JOB_CAP = 100`, `src/data/jobRunRecordPorts.ts:34`; table `job_run_records`, `:31`). DO SQLite in the OrchestratorAgent. Builder `buildJobRunRecord` (`src/supra/supraflo/core/jobRunRecords.ts:82`, systems allowlist incl. `worker-cron` `:48-65`).
- **P-B — `ScheduledAgent.recordJobRun`** (`src/agents/scheduled-agent.ts:454-466`): builds via `buildJobRunRecord({ system: "scheduled-agent-goal", … })` (`:458`) and appends to the DO KV `"jobRunRecords"` key, newest-first, cap `SCHEDULED_AGENT_JOB_RUN_CAP = 500` (`src/supra/supraflo/core/jobRunRecords.ts:44`).
- **P-C — `submitAsyncJob` queue insert** (`src/agents/orchestrator/asyncJobs.ts:358` → `ports(ctx).queue` insert, `src/data/doSqliteAsyncJobAdapter.ts:168` `INSERT INTO mas_async_jobs … 'queued' …`; prunes terminal rows `:380-381` in the caller).

### 2a. `job_run_records` creators (6 functions)

| # | Function | Module:line | Kind served | Notes |
|---|----------|-------------|-------------|-------|
| W-1 | `recordScheduleCallbackRun` | `src/agents/orchestrator/scheduleCallbackRunRecords.ts:147` (store write `storeRecord` `:81`, via P-A) | T2 creatable callbacks (SDK firings + manual triggers) + the four internal callbacks wrapped since #3788 | Called from `src/agents/orchestrator.ts:1385,1422,1450,1590,1609,1622,1648,1744` (method wrappers) and from the trigger route when the callback has no wrapper (`src/agents/routes/schedules.ts:571-579`). `RECORDED_SCHEDULE_CALLBACKS` gate imported at `routes/schedules.ts:95`. Linkage via `buildLedgerLinkage` (`src/services/consolidatedScheduling.ts:146`). Named gap (open #3394): SDK firings of unwrapped internal-only callbacks (`executeAsyncJob`, `expireStaleOrderDraft`, `collectIvHistory`, `autoRenewETradeTokens`) leave no row. |
| W-2 | `recordCronDispatchRun` | `src/agents/orchestrator/scheduleCallbackRunRecords.ts:110-117` (via P-A; row built by `buildCronDispatchRecord`, `src/services/consolidatedCronEntries.ts:150-158`) | T1 Worker cron dispatches | Reached only through `POST /schedules/record-cron-dispatch` (`src/agents/routes/cronDispatchRecord.ts`, `handleCronDispatchRecordRoute`, background-attribution gate, 401 otherwise). Currently unreachable in production — crons disabled (§1-S-6). |
| W-3 | `recordGoalRun` closure (→ `recordJobRun`) | `src/agents/scheduled-agent.ts:1233` (closure) → `recordJobRun` `:454` (via P-B) | T3 goal firings | Defined inside `onCron`; every terminal point in the goal loop records through it (`:1311,1323,1347,1369,1375,1410,1416,1422,1436,1535,1541,1568,1575,1606,1615,1628,1633` …). Schedule id IS the goal id; `trigger` derived from `triggeredBy` via `buildLedgerLinkage`. Disabled/not-due goals record nothing. |
| W-4 | `runScheduleWatchdog` (ScheduledAgent) | `src/agents/scheduled-agent.ts:509` (missed-fire row `:575`, heartbeat row `:630`, both via P-B `recordJobRun`) | T3 goals (missed-fire detection) | Called at the end of every `onCron` (`:1980`). One skipped row per missed expected tick (claim-first exactly-once) + one `schedule.watchdog_heartbeat` success row per tick (`SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID`). Reads `getJobRuns` (`:519`) — see §3-R7. |
| W-5 | `watchdogMissedSchedules` (orchestrator) | `src/agents/orchestrator/scheduleWatchdog.ts:102` (missed-fire row `:177`, heartbeat row `:230`, both via P-A `store.record(buildJobRunRecord({ system: "orchestrator-schedule", … }))`); wrapper `src/agents/orchestrator.ts:1770` (`async watchdogMissedSchedules()`) | T2 durable SDK schedules (missed-fire detection) | Scans SDK schedules + `store.latestByJob(schedule.id)` (`:157`). Armed on the same 15-min tick as the #3784 sweep (comment at `orchestrator.ts:1757-1760`). **Same missed-fire job split across two writers**: W-4 covers goals (KV), W-5 covers SDK schedules (SQLite). |
| W-6 | `recordTerminal` (JobPipelineEngine) | `src/services/jobPipelineEngine.ts:1540` (`buildJobRunRecord({ system: "job-pipeline", … })` `:1543` → `deps.runRecorder.recordRun(record)` `:1563`) | Pipeline jobs (Think-declared tasks, `ScheduledAgent.getScheduledTasks` `:671`) | The `runRecorder` adapter (which store it lands in) was not pinned in this survey — #3123 must trace it; it is the third `system` value in the builder allowlist alongside `scheduled-agent-goal` and `orchestrator-schedule`. |

### 2b. `mas_async_jobs` creators (4 functions)

| # | Function | Module:line | Kind served | Notes |
|---|----------|-------------|-------------|-------|
| W-7 | `submitAsyncJob` | `src/agents/orchestrator/asyncJobs.ts:358` (via P-C; restamps `asyncJobId` to the minted row's own id, `:371-378`) | T4 chains + every other async-job submission (generic entry point, not schedule-specific) | The single insert primitive. Callers include `recordScreenerRunMainJob` (`:1460`), `retryAsyncJob` (`:1568` area), chain planners (`:767,1322,2369,2411,2461,2520,2677`), `OrchestratorAgent.submitAsyncJob` (`src/agents/orchestrator.ts:1711`), `routeRequest.ts:247`, `chatTurnHelpers.ts:136`, `httpEntry.ts:79`. |
| W-8 | `recordScreenerRunMainJob` | `src/agents/orchestrator/asyncJobs.ts:1335` (mints main job + follow-up specs via W-7, `:1455-1462`) | T4 — the finished screener run as main async job | Also submits lifecycle notifications. `chainReport=false` records + notifies without the report chain (S0 B-T4-01). |
| W-9 | `scheduleScreenerFollowups` | `src/agents/orchestrator/asyncJobs.ts:1475` → delegates to W-8 (`:1481`) | T4 — the chain minter (public name) | Thin delegating wrapper; the S4 ledger stamping rides the payload/result (`buildLedgerLinkage`, `restampLedgerLinkageAsyncJobId`, `stampLedgerLinkageIntoResult` — `consolidatedScheduling.ts:146,222,247`). |
| W-10 | `retryAsyncJob` | `src/agents/orchestrator/asyncJobs.ts:1495` (resubmits recorded payload verbatim + `retryOf` via W-7) | T4 — per-stage retry | Refuses a second retry while an earlier retry is queued/running/completed; failed row stays failed. |

### Not ledger writers (excluded from the count — listed so #3123 does not double-count them)

- `executeAsyncJob` (`asyncJobs.ts:1621`) — **writes no `job_run_records` row** (S4 design: a chain step's run record IS its `mas_async_jobs` row); it mutates the row's status/result. It does call `recordJobOutcome` (`:1414`) into the adjacent `mas_job_outcomes` sink.
- `recordKeylessOptionsServe` (`asyncJobs.ts:1586`) — delegates to `recordOptionsServeReport` (`src/services/optionsServeRecord.ts`); writes the options-serve record / `mas_opportunity_scans` history, **not** `job_run_records` or `mas_async_jobs`.
- `recordJobOutcome` (`src/supra/supraflo/core/jobOutcomes.ts:59`) — writes `mas_job_outcomes` (+ meta watermark), the third history table read by Autopilot (§3-R4). Called from `asyncJobs.ts:1414` and `goalScreenDispatch.ts:138` (`recordGoalRunOutcome`, `src/services/goalScreenReports.ts:183`).
- `recoverQueuedAsyncJobs` (`asyncJobs.ts:457`) — re-arms queued rows as SDK alarms via `ctx.schedule(…, "executeAsyncJob", …, { idempotent: true, retry: { maxAttempts: 1 } })`; creates SDK alarm rows, not ledger rows. (It is a scan — §5-E2.)
- `sweepStaleAsyncJobs` (`asyncJobs.ts:1206`) / `recoverStaleRunningAsyncJobs` (`:709`) — status transitions + stuck alerts only.

### §2 count: 10 distinct ledger-writer functions

6 `job_run_records` creators (W-1–W-6) + 4 `mas_async_jobs` creators (W-7–W-10), funneling through 3 store primitives (P-A, P-B, P-C). Note the asymmetry: the `job_run_records` ledger is itself split across **two stores** (OrchestratorAgent DO SQLite via P-A, ScheduledAgent DO KV via P-B) with no shared write path — the two halves are only merged client-side (§3).

---

## 3. Ledger readers

| # | Read path (endpoint → store) | Server code | Client surface(s) |
|---|------------------------------|-------------|-------------------|
| R-1 | `GET /api/schedules/runs` → `SqlJobRunRecordStore.listByJob` / `listRecent` (OrchestratorAgent DO SQLite, P-A) | `src/agents/routes/schedules.ts:430` (`/schedules/runs`, `:444` `/schedules/:id/runs`); store methods `src/data/doSqliteJobRunRecordAdapter.ts:201,209` | `jobsApi.listScheduleRuns` (`src/client/jobsApi.ts:72`); `ScheduleRunLedgerPanel` (`src/client/ScheduleRunLedgerPanel.tsx:227`); `JobsPanel` (`src/client/JobsPanel.tsx:100`) |
| R-2 | `GET /api/schedule/runs` → `ScheduledAgent.listJobRuns` → KV `getJobRuns` (P-B) | `src/server/routes/trading.ts:134` → `sched.listJobRuns(jobId, limit)`; `src/agents/scheduled-agent.ts:468` (`listJobRuns`), `:447` (`getJobRuns`, normalizes legacy rows via `normalizeJobRunRecord`) | `jobsApi.listGoalRuns` (`src/client/jobsApi.ts:51`); `ScheduleRunLedgerPanel` (`:228`); `JobsPanel` (`:98`); `ScheduledGoalsPanel` (`src/client/ScheduledGoalsPanel.tsx:90`, per-goal history, limit 20) |
| R-3 | `GET /api/workflow-runs` → `mas_async_jobs` via `workflowRunRows` | `src/agents/routes/workflowRuns.ts:525` (list); rows via `createAsyncJobPorts(sql).read.workflowRunRows` (`:93`, port in `src/data/asyncJobPorts.ts`); detail `GET /api/runs/details` (`src/client/WorkflowRunsPanel.tsx:1094`) | `WorkflowRunsPanel` (`src/client/WorkflowRunsPanel.tsx:495`); deep link `?tab=workflow-runs&run=<id>` |
| R-4 | `GET /api/autopilot/jobs` → `mas_job_outcomes` via `listJobOutcomes` | `src/agents/routes/autopilot.ts:110` (`listJobOutcomes(ctx.ensureTables(), limit)`) | `AutopilotControlCenter` (`src/client/components/AutopilotControlCenter.tsx:567`) — **reads the outcome sink, not either ledger** |
| R-5 | `GET /api/jobs` → `mas_async_jobs` via `listAsyncJobs` | `src/agents/orchestrator.ts:2805` (`/(?:^|\/api)\/jobs$/`); `listAsyncJobs` (`:1733` → `src/agents/orchestrator/asyncJobs.ts` `listAsyncJobs`); also used by shard-job reconcile (`orchestrator.ts:959`, `listAsyncJobs(100)`) | Queues tab (`?tab=queues`); chat-turn job listing (`src/agents/orchestrator/chatTurnHelpers.ts:138`) |
| R-6 | (internal) `store.latestByJob` | `src/data/doSqliteJobRunRecordAdapter.ts:205`; used by the orchestrator watchdog (`scheduleWatchdog.ts:157`) | Internal — missed-fire detection, not a UI surface |
| R-7 | (internal) `ScheduledAgent.getJobRuns` | `src/agents/scheduled-agent.ts:447`; used by the goals watchdog (`:519`) and `getLatestJobRun` (`:476`) | Internal — missed-fire detection + per-goal latest-run lookup |

**Read-path facts for #3123/#3124:**

- The two panels that claim to show "the" ledger each perform **two** reads and merge client-side: `ScheduleRunLedgerPanel.tsx:227-228` (`listScheduleRuns` + `listGoalRuns`) and `JobsPanel.tsx:98-101` (same two + `listSystems` `:101`, `jobsApi.ts:59`). `ScheduledGoalsPanel.tsx:90` reads only the goal half. There is no single server-side merged read.
- The tick-history read is a third, separate path: `GET /api/schedule/ticks` (`trading.ts:126` → `sched.getTickHistory`, `scheduled-agent.ts:1999`) via `scheduleApi.getTickHistory` (`src/client/scheduleApi.ts:49`) — aggregate ticks, not per-run records.
- Run-history surfaces read **three different tables**: `job_run_records` (R-1/R-2), `mas_async_jobs` (R-3/R-5), `mas_job_outcomes` (R-4). `mas_opportunity_scans` is read nowhere as run history (unjoinable, #3314).

### §3 count: 5 UI/API ledger read paths (+ 2 internal)

R-1, R-2 (the two halves of `job_run_records`), R-3, R-4, R-5 — plus internal R-6/R-7. The #3124 "single ledger read path" target has to collapse R-1+R-2 at minimum, and decide the fate of R-3/R-4/R-5, which read different tables for different surfaces.

---

## 4. Management code paths

### 4a. T2 — SDK alarm schedules (`/api/schedules` family, `src/agents/routes/schedules.ts:244` `handleSchedulesRoutes`)

| Operation | Server implementation | Client implementation(s) |
|-----------|----------------------|--------------------------|
| List | `:285` `GET /api/schedules` — `ctx.listSchedules()` + paused rows merged in (`:296-306`, `pausedRecordToListItem`, `scheduleManagement.ts:66`); `?type=` filter | `SchedulesPanel.tsx:228` (direct fetch); `ScheduledOptionsManager.tsx:206` (direct fetch); `jobsApi.listSchedules` (`jobsApi.ts:66`) |
| Detail | `:456` `GET /api/schedules/:id` — `ctx.getScheduleById`, paused-store fallback (`:465-468`) | `SchedulesPanel.tsx:326`; `ScheduledOptionsManager.tsx:712` |
| Create | `:~650` `POST /api/schedules/create` (also `POST /api/schedules`) — allow-list gate (`CREATABLE_SCHEDULE_CALLBACKS`, `src/agents/orchestrator/scheduleCallbacks.ts`), duplicate suppression via `findDuplicateSchedule` (`:874`, `src/services/scheduleDedupe.ts:77`), provenance stamp, broker/mode stamp (#3655), monetization guard (#2373) | `SchedulesPanel` (via `jobsApi.createSchedule`, `jobsApi.ts:118`); `ScheduledOptionsManager.tsx:500` (direct fetch) |
| Cancel / delete | `:319` `POST /api/schedules/cancel` or `DELETE /api/schedules/:id` — `ctx.cancelSchedule`, else `pausedStore().remove` (`:335-342`); audit `schedule.cancelled` | `SchedulesPanel.tsx:611` (DELETE); `ScheduledOptionsManager.tsx:490,530` (cancel); `jobsApi.deleteSchedule` (`jobsApi.ts:104`) |
| Cancel-all | `:353` `POST /api/schedules/cancel-all` — iterates every `cf_agents_jobs` row owned by the instance (incl. async-job rows) | `ScheduleQueueView` → `AdminQueueWipePanel` (see §4d) |
| Pause | `:480` `POST /api/schedules/:id/pause` — `scheduleToPausedRecord` (`scheduleManagement.ts:41`) → `pausedStore.save` → `ctx.cancelSchedule`; audit `schedule.paused` | `SchedulesPanel.tsx:286`; `ScheduledOptionsManager.tsx:559`; `jobsApi.pauseSchedule` (`jobsApi.ts:91`) |
| Resume | `:509` `POST /api/schedules/:id/resume` — `pausedStore.get` → `timingFromDefinition` → `armFromTiming` (re-creates with a **new schedule id**, `:282-286`) → `store.remove`; audit `schedule.resumed` with `newScheduleId` | Same three call sites as pause |
| Trigger | `:534` `POST /api/schedules/:id/trigger` — refuses paused with 409; stamps payload `{ trigger: "manual", scheduleId }`; if callback in `RECORDED_SCHEDULE_CALLBACKS` the wrapper records (W-1), else the route wraps the call in `recordScheduleCallbackRun` (`:571-579`); audit `schedule.triggered` | `SchedulesPanel.tsx:276`; `jobsApi.triggerSchedule` (`jobsApi.ts:86`) |
| Update | `:581` `PUT /api/schedules/:id` — `resolveScheduleUpdate` (`scheduleManagement.ts:104`); paused jobs update in place in the paused store; live jobs are cancel + re-create (new id); provenance carried verbatim (`carryScheduleProvenance`, `consolidatedScheduling.ts:587`) | `SchedulesPanel.tsx:301` |
| System-job triggers (no schedule row) | `:939` `trigger-screen`, `:961` `trigger-renew`, `:976` `trigger-options-analysis`, `:1035` `trigger-retention` (#255), `:1281` `trigger-iv-collection` (#15), `:1322` `trigger-discovery` (#126); `POST /schedules/record-cron-dispatch` `:1009` | `ScheduledOptionsManager` system jobs (`src/client/scheduledOptionsManager/systemJobs.ts:7,12,18`, `TRIGGER_ROUTES` `:28-29`; fired at `ScheduledOptionsManager.tsx:584,684`) |
| Callbacks list | `:455` `GET /api/schedules/callbacks` | `jobsApi.listScheduleCallbacks` (`jobsApi.ts:80`) |

### 4b. T3 — goal schedules (`/api/schedule/*` family)

| Operation | Server implementation | Client implementation |
|-----------|----------------------|-----------------------|
| List | `src/server/routes/trading.ts:73` `GET /api/schedule/goals` → `sched.listGoals()` (`scheduled-agent.ts:1994` → `getGoals`) | `scheduleApi.listGoals` (`src/client/scheduleApi.ts:45`); `ScheduledGoalsPanel` |
| Add | `trading.ts:100` `POST /api/schedule/goals` → `sched.addGoal` (`scheduled-agent.ts:2073`; provenance stamped at the route from the session login, DO-side `schedule.goal.added` audit in the method) | `scheduleApi.addGoal` (`:55`), `addBuiltinGoals` (`:94`), `addResourceGoals` (`:184`) |
| Enable toggle | `trading.ts:~155` `POST /api/schedule/goals/:id/enabled` → `sched.setGoalEnabled` (`:2162`) | `scheduleApi.setGoalEnabled` (`:202`) |
| Trigger | `trading.ts:~165` `POST …/trigger` → `sched.triggerGoal` (`:2621`, runs `onCron` with `forceGoalId`) | `scheduleApi.triggerGoal` (`:210`) |
| Delete | `trading.ts:~175` `DELETE /api/schedule/goals/:id` → `sched.removeGoal` (`:2149`) | `scheduleApi.removeGoal` (`:217`) |
| Ticks / runs / systems | `GET /api/schedule/ticks` (`:126`), `GET /api/schedule/runs` (`:134`, §3-R2), `GET /api/schedule/systems` (`:144`, `SCHEDULE_SYSTEMS` + `WORKER_CRON_TRIGGERS_INVENTORY`) | `scheduleApi.getTickHistory` (`:49`); `jobsApi.listGoalRuns` / `listSystems` |
| Non-route entry paths (same DO methods, different actors) | A2A: `dispatchScheduledA2A` (`src/agents/scheduledA2aDispatch.ts:239`, invoked `scheduled-agent.ts:2210`); mesh door: `triggerScheduledGoalViaDoor` (`src/agents/orchestrator/meshDoors.ts:404`, via `src/mcps/openaimp/meshDoorCommands.ts:305`) | — |

### 4c. T1 — Worker cron duties

No management API exists. The only "management" is code + config: entry points `runTickEntryPoint` / `runRenewTokensEntryPoint` / `runRetentionEntryPoint` (`consolidatedCronEntries.ts:292,469,525`), dispatch `handleScheduledEvent` (`queue.ts:197`), and the commented-out `wrangler.jsonc` triggers. Pause/resume/trigger/delete are not defined for cron duties; the #2331 provisioning gate (`runTickEntryPoint` skips + records a skipped dispatch row when unprovisioned) is the only runtime control.

### 4d. T4 — follow-up chains + admin queue

| Operation | Implementation |
|-----------|----------------|
| Chain ops (retry / recover / sweep) | `retryAsyncJob` (§2-W10); `recoverQueuedAsyncJobs` / `recoverStaleRunningAsyncJobs` (§5-E2/E3); `sweepStaleAsyncJobs` (§5-E4). No dedicated chain-management UI; rows are visible via `GET /api/jobs` (§3-R5) and `?tab=queues`. |
| Queue view (home) | `ScheduleQueueView` (`src/client/ScheduleQueueView.tsx:25`, `fetchAdminOverview` from `iaaaAdminApi`) embedding `AdminQueueWipePanel` (`src/client/AdminQueueWipePanel.tsx`); mounted at `?tab=schedules&view=queue` (`src/client/SchedulesHome.tsx:119-125`, platform-admin gated at the route) |
| Wipe / purge | `POST /api/maintenance/clear-table` (tables `mas_async_jobs`, `mas_job_outcomes`, `mas_job_outcomes_meta`, `mas_events`, `paused_schedules` — `AdminQueueWipePanel.tsx:59,373`); `POST /api/schedules/cancel-all` (§4a); `POST /api/maintenance/kv-wipe`, `GET /api/maintenance/events-export` (S0 §1.3-S4; routes in `src/agents/routes/maintenance.ts`) |
| Home shell | `SchedulesHome` (`src/client/SchedulesHome.tsx:88-125`): views `list` (SchedulesPanel + embedded ScheduledOptionsManager), `runs` (ScheduleRunLedgerPanel), `goals` (ScheduledGoalsPanel), `queue` (ScheduleQueueView); deep links `schedule=<id>` / `run=<id>` via `src/client/schedulesHomeView.ts` |

### §4 count: 10 management code paths

T2: (1) `handleSchedulesRoutes` server, (2) `SchedulesPanel` direct-fetch client, (3) `ScheduledOptionsManager` direct-fetch client, (4) `jobsApi.ts` wrappers · T3: (5) `handleTradingScheduleRoutes` server, (6) `ScheduledAgent` DO goal methods, (7) `scheduleApi.ts` client · T1: (8) `consolidatedCronEntries` entry points (no UI) · T4/admin: (9) `asyncJobs` chain ops, (10) `ScheduleQueueView`/`AdminQueueWipePanel`. Two T2 clients + `jobsApi` all call the same endpoints with different code (e.g. pause/resume exists in `SchedulesPanel.tsx:286`, `ScheduledOptionsManager.tsx:559`, and `jobsApi.ts:91,97`).

---

## 5. Evaluation scans — every place that scans schedules to find due items

| # | Scan / evaluation pass | Module:line | What it scans | Bound / cadence |
|---|------------------------|-------------|---------------|-----------------|
| E-1 | `ScheduledAgent.onCron` goal loop | `src/agents/scheduled-agent.ts:1172` (`onCron`); loop `for (const goal of goals)` after `getGoals()`; due check `isDue(goal.cron, goal.lastRun, now, goal.timeZone)` (`:1227`, `src/schedule.ts:375`); watchdog at end `:1980`; `recordTick` `:1989` | Every stored goal in the `goals` KV key; disabled skipped unless `forceGoalId`; 23 h anti-double-fire guard + `"0 */6 * * *"` never-due quirk preserved | Wake-up is the `*/30` Worker tick via `runTickEntryPoint` (`consolidatedCronEntries.ts:292`) — **currently unreachable, crons disabled** (§1-S-6). Manual entry via `triggerGoal` (`:2621`, `onCron` with `forceGoalId`). |
| E-2 | `recoverQueuedAsyncJobs` | `src/agents/orchestrator/asyncJobs.ts:457`; scan `ports(ctx).read.listQueued` → `src/data/doSqliteAsyncJobAdapter.ts:341-343` | `mas_async_jobs` rows `status='queued'` for this session, re-armed at remaining `not_before` delay via SDK `schedule` (`idempotent: true, retry: { maxAttempts: 1 }`) | `LIMIT 100`, oldest first (`doSqliteAsyncJobAdapter.ts:343`). Called from `OrchestratorAgent.onStart` (recovery path). |
| E-3 | `recoverStaleRunningAsyncJobs` | `src/agents/orchestrator/asyncJobs.ts:709`; scan `LIST_RUNNING_SQL` (`src/data/asyncJobPorts.ts:329`) | `mas_async_jobs` rows `status='running'` for this session (stuck detection, `stuck_alerted_at`, 2 h stale threshold, 30-day cutoff — S0 B-T4-04) | Batch-capped via the SQL `LIMIT ?`; called from `onStart` recovery. |
| E-4 | `sweepStaleAsyncJobs` | `src/agents/orchestrator/asyncJobs.ts:1206`; wrapper `src/agents/orchestrator.ts:1760`; arming `ensureStaleAsyncJobSweepSchedule` (`:1798`, `STALE_ASYNC_JOB_SWEEP_INTERVAL_SECONDS = 15 min`, `:222`) | Same running-rows scan as E-3, as a recurring sweep (reap/alert) | 15-min SDK interval (`scheduleEvery`); also run once at `onStart` (`orchestrator.ts:1128`). |
| E-5 | `sweepStaleLedgerTasks` | `src/agents/orchestrator.ts:1243`; arming `ensureStaleSweepSchedule` (`:1317`, `STALE_SWEEP_INTERVAL_SECONDS = 6 h`, `:217`) | Stale task/ledger records for the user (research + screener sweep/prune counts in the return type) | 6-h SDK interval; also run once at `onStart` (`:1112`). |
| E-6 | `watchdogMissedSchedules` (orchestrator) | `src/agents/orchestrator/scheduleWatchdog.ts:102`; wrapper `src/agents/orchestrator.ts:1770`; arming comment `:1757-1760` ("same 15-minute tick as the #3784 sweep") | All SDK schedules (`listSchedules`) joined against `store.latestByJob` (`:157`); flags durable schedules whose last run is older than expected tick + grace | 15-min SDK interval; writes missed-fire rows (W-5). |
| E-7 | `runScheduleWatchdog` (goals) | `src/agents/scheduled-agent.ts:509`; called at end of `onCron` (`:1980`) | Every enabled goal joined against KV `getJobRuns` (`:519`, grouped by `jobId`); first-seen attribution; grace `MISSED_SCHEDULE_GRACE_MINUTES` (0 disables) | Once per `onCron` tick; writes missed-fire rows + heartbeat (W-4). |
| E-8 | `removeUnownedBaselineSchedules` | `src/agents/orchestrator/scheduleMaintenance.ts:125`; wrapper `src/agents/orchestrator.ts:883`; called at `onStart` (`:1098`, else-branch when no screener context) | All SDK schedules (`listSchedules`) vs. owning instance; removes baselines not owned by this instance | On agent start only. |
| E-9 | `migrateLegacyScreenSchedules` | `src/agents/orchestrator/scheduleMaintenance.ts:87`; called at `onStart` (`orchestrator.ts:1093-1096`, when a screener context exists) | Legacy app-created baseline screen schedules; one-time migration away from them | On agent start, authenticated path only. |
| E-10 | `ensureStrategyScanSchedule` | `src/agents/orchestrator/scheduleMaintenance.ts:153`; called at `onStart` (`orchestrator.ts:1095-1096`) | SDK schedules (existence check via `listSchedules`, `:1311` pattern); arms the hourly full-catalog strategy scan (`STRATEGY_SCAN_CRON`) once per user | On agent start, authenticated path only. |
| E-11 | `findDuplicateSchedule` (create dedupe) | `src/services/scheduleDedupe.ts:77`; called from the create route (`src/agents/routes/schedules.ts:874`) | Existing SDK schedules: same callback + canonical payload + cadence → suppress + audit `schedule.duplicate_suppressed` | Per create request (a list scan on every create). |
| E-12 | `ensureStaleSweepSchedule` existence check | `src/agents/orchestrator.ts:1311` (`listSchedules`, match `callback === "sweepStaleLedgerTasks"` + `payload.userLogin`, `:1314`) → `scheduleEvery` `:1317` | SDK schedules, to decide whether to arm the E-5 sweep | On agent start. |
| E-13 | `ensureStaleAsyncJobSweepSchedule` existence check | `src/agents/orchestrator.ts:1779,1792` (`listSchedules`, match `callback === "sweepStaleAsyncJobs"`, `:1795`) → `scheduleEvery` `:1798` | SDK schedules, to decide whether to arm the E-4 sweep | On agent start. |
| E-14 | SDK alarm dispatch (framework-side) | Agents SDK job queue over `cf_agents_jobs` (no cfagent scan loop — the SDK owns due evaluation); cfagent surface: `ActorSchedulePort` (`src/actors/actorPorts.ts:233`, `src/actors/cfAgentsAdapter.ts:67`); hung recheck indexed in `src/data/frameworkQueueIndexSchema.ts` | All armed SDK schedules (T2 + Think-declared tasks + recovery re-arms) | Continuous (SDK scheduler); 30 s hung default. |
| E-15 | Think `getScheduledTasks` reconciliation (framework-side) | `src/agents/orchestrator.ts:1352` (`getScheduledTasks` — strategy-scan observe tasks + Stock Copilot cycle tasks via `scheduledTasksCopilot.ts`); `src/agents/scheduled-agent.ts:671` (pipeline tasks via `declarePipelineTasks`); reconcile path `reconcileCopilotScheduledTasks` (`orchestrator.ts:1335`) | Declared-task set vs. live SDK rows; Think reconciles on startup / request | On start + per request (framework-driven). |

**Scan facts for #3124:**

- There is **no cfagent-owned alarm scan**: E-14 is the only due-evaluation for T2, and it lives in the Agents SDK. #3124's "single alarm scan" therefore means either a cfagent scan over `cf_agents_jobs` (new) or consolidating the *surrounding* scans (E-2–E-13) — the target needs that decision recorded.
- The same two tables are scanned by five overlapping passes with different bounds: `mas_async_jobs` by E-2 (LIMIT 100 queued), E-3/E-4 (running, stuck/2 h/30-day), E-6 (via ledger join); `cf_agents_jobs` (via `listSchedules`) by E-8/E-9/E-10/E-11/E-12/E-13.
- Two missed-fire watchdogs (E-6 for SDK schedules, E-7 for goals) implement the same idea against different stores with different grace/claim mechanics.
- `onCron` (E-1) is the only tick-evaluated scan, and its wake-up is currently disabled (crons off) — its only live entry is manual `triggerGoal`.

### §5 count: 15 evaluation points

13 cfagent-owned (E-1–E-13) + 2 framework-side (E-14 SDK alarm dispatch, E-15 Think declaration reconciliation). The 7-dispatch tick fan-out (§1.2) is a dispatch list inside `runTickEntryPoint`, not an additional scan, and is not counted separately.

---

## 6. Before-counts (Phase 2 baseline)

| Dimension | Count | The list that justifies it |
|-----------|-------|----------------------------|
| Distinct schedule stores | **6** (+1 unconfirmed candidate) | §1: S-1 `cf_agents_jobs` · S-2 `paused_schedules` · S-3 `goals` KV · S-4 D1 `agent_chains`/`agent_synthesized_schedules` · S-5 `mas_async_jobs` · S-6 `wrangler.jsonc` crons (disabled). Candidate: pipeline job definitions/instances (backing untraced). |
| Ledger writers | **10** | §2: W-1–W-6 (`job_run_records`) + W-7–W-10 (`mas_async_jobs`), through 3 primitives (P-A SQLite store, P-B KV, P-C queue insert). Excluded and named: `executeAsyncJob` (no row), `recordKeylessOptionsServe` (options-serve record), `recordJobOutcome` (`mas_job_outcomes`), `recoverQueuedAsyncJobs` (SDK re-arm, not a ledger row). |
| Management code paths | **10** | §4: T2 (routes, SchedulesPanel, ScheduledOptionsManager, jobsApi) = 4 · T3 (routes, DO methods, scheduleApi) = 3 · T1 (cron entry points, no UI) = 1 · T4/admin (asyncJobs ops, QueueView/AdminQueueWipePanel) = 2. |
| Evaluation scans | **15** | §5: E-1–E-13 cfagent-owned + E-14/E-15 framework-side. |
| Ledger read paths | **5 UI/API + 2 internal** | §3: R-1/R-2 (two halves of `job_run_records`), R-3 (`mas_async_jobs` workflow runs), R-4 (`mas_job_outcomes` Autopilot), R-5 (`mas_async_jobs` `/api/jobs`); internal R-6/R-7 (watchdog reads). |

---

## 7. Biggest duplication findings (for #3123 / #3124 design)

1. **One ledger, two stores, two read APIs, client-side merge.** `job_run_records` is written to OrchestratorAgent DO SQLite (P-A, W-1/W-2/W-5/W-6) *and* to ScheduledAgent DO KV under the `"jobRunRecords"` key (P-B, W-3/W-4), with different caps (100/job vs 500 total), different read shapes (`listByJob`/`listRecent` vs `listJobRuns` over a KV array), and different endpoints (`/api/schedules/runs` vs `/api/schedule/runs`). Both `ScheduleRunLedgerPanel` and `JobsPanel` fetch both and merge in the browser. This is the central #3123 unification: one schedule store implies one ledger store, or at minimum one server-side merged read.
2. **Pause/resume is copy-and-recreate with identity churn, across two stores.** Pausing a T2 schedule cancels the SDK row and copies its definition into `paused_schedules` (S-2); resuming re-arms it as a *new* SDK schedule with a new id (`routes/schedules.ts:509-532`, audit carries `newScheduleId`); updating a live schedule is cancel + re-create the same way (`:581`). The list endpoint then merges the two stores at read time (`:296-306`). Goal pause is a boolean flag in KV (`setGoalEnabled`) — a third, incompatible pause semantic for the same user-visible action.
3. **Two missed-fire watchdogs, two scans, two claim mechanics.** `watchdogMissedSchedules` (E-6/W-5, SDK schedules, SQLite `latestByJob`) and `runScheduleWatchdog` (E-7/W-4, goals, KV `getJobRuns`) detect the same failure mode with separate grace handling, separate heartbeat rows, and separate audit events — and both depend on a tick that is currently not firing (crons disabled).
4. **Five overlapping scans over two tables, each with its own bounds.** `mas_async_jobs` is scanned by recovery-queued (LIMIT 100), recovery-stale-running, and the 15-min stale sweep; `cf_agents_jobs` (via `listSchedules`) is scanned by baseline reconciliation, legacy migration, strategy-scan ensure, duplicate check, and two sweep-arming existence checks — all at `onStart` or per-create, each re-listing the full schedule set. #3124's single-scan target must absorb E-2–E-13, not just the two stale sweeps.
5. **Three management dialects for one concept.** T2 and T3 have separate API families (`/api/schedules/*` vs `/api/schedule/*`), separate client modules (`jobsApi.ts` vs `scheduleApi.ts`), and the T2 clients themselves disagree (direct `fetch` in `SchedulesPanel`/`ScheduledOptionsManager` vs `jobsApi` wrappers); triggers exist in four shapes (generic `/:id/trigger`, seven `trigger-*` system routes, goal `triggerGoal`, A2A/mesh-door triggers). Meanwhile T1 has *no* management surface at all — and is currently disabled entirely (#4112), so the S5 entry points, the record route, and the #2037 tick trace are dead code in production until the crons are uncommented. #3123 must rule on whether the unified store restores the crons first, or designs a scheduler that does not need them.
6. **Run history is three tables, not one ledger.** `job_run_records` (R-1/R-2), `mas_async_jobs` (R-3/R-5), and `mas_job_outcomes` (R-4, Autopilot) each serve a different surface, and `mas_opportunity_scans` remains unjoinable (open #3314). Any "single ledger read path" that only merges R-1+R-2 leaves WorkflowRunsPanel and Autopilot on separate histories.

---

## 8. Open items / what this survey did not verify

- The `runRecorder` adapter behind `JobPipelineEngine.recordTerminal` (W-6): which physical store the `job-pipeline` rows land in.
- The backing store of pipeline job definitions/instances (candidate 7th store, §1).
- Whether `?tab=queues` reads via `GET /api/jobs` (R-5) or another endpoint (only the server handler was verified).
- Live behavior: everything above is code-read at `20d26df2`; no deploy, sign-in, or firing was exercised (read-only survey; no browser work).

## 9. Sources

- Baseline checklist: `docs/architecture/solution/supratik-solution.md` (S0–S6 amendments; verified at older mains — re-verified here at `20d26df2`).
- Primary code: `src/schedule.ts`, `src/server.ts`, `src/server/routes/queue.ts`, `src/server/routes/trading.ts`, `src/agents/scheduled-agent.ts`, `src/agents/orchestrator.ts`, `src/agents/orchestrator/asyncJobs.ts`, `src/agents/orchestrator/scheduleCallbackRunRecords.ts`, `src/agents/orchestrator/scheduleWatchdog.ts`, `src/agents/orchestrator/scheduleMaintenance.ts`, `src/agents/routes/schedules.ts`, `src/agents/routes/cronDispatchRecord.ts`, `src/agents/routes/autopilot.ts`, `src/agents/routes/workflowRuns.ts`, `src/services/consolidatedScheduling.ts`, `src/services/consolidatedCronEntries.ts`, `src/supra/supraflo/core/jobRunRecords.ts`, `src/services/scheduleManagement.ts`, `src/services/scheduleSystems.ts`, `src/services/jobPipelineEngine.ts`, `src/supra/supraflo/core/jobOutcomes.ts`, `src/data/jobRunRecordPorts.ts`, `src/data/doSqliteJobRunRecordAdapter.ts`, `src/data/pausedSchedulePorts.ts`, `src/data/doSqlitePausedScheduleAdapter.ts`, `src/data/asyncJobPorts.ts`, `src/data/doSqliteAsyncJobAdapter.ts`, `src/data/chainSchedulePorts.ts`, `src/data/d1ChainScheduleAdapter.ts`, `src/data/createChainSchedulePorts.ts`, `src/data/chainScheduleProjection.ts`, `src/client/SchedulesHome.tsx`, `src/client/SchedulesPanel.tsx`, `src/client/ScheduledOptionsManager.tsx`, `src/client/ScheduledGoalsPanel.tsx`, `src/client/ScheduleRunLedgerPanel.tsx`, `src/client/ScheduleQueueView.tsx`, `src/client/JobsPanel.tsx`, `src/client/WorkflowRunsPanel.tsx`, `src/client/components/AutopilotControlCenter.tsx`, `src/client/jobsApi.ts`, `src/client/scheduleApi.ts`, `wrangler.jsonc`.
