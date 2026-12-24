---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraRes, SupraTik]
issue: null
adr: []
---

# Stock programme Phase 2 preparation — verification against current main

Research only. No code changes, branches, PRs, or merges were made.
All file paths below were confirmed by a GitHub tool result (directory listing or
`get_file_contents` success) on `main` of `Qunsultant/cfagent`, unless marked otherwise.

## Baseline actually checked

- Main HEAD at check time: `eb3635a83af65fde40f30757f875016e405dbc00`
  ("Phase 5 slice 4 (#2000): stage events into #1743 as new type values only, no schema change").
  The Phase 1 base named in the task, `791fb66a`, is the **second** commit in that listing,
  so main has moved at least one commit past the Phase 1 rebase point — Phase 1 PR #2797
  needs a rebase check before Phase 2 lands on it.
- PR #2797 was found in the open-PR list: title
  `docs(2764): stock screener Phase 1 contract — canonical contract, DAG, state model`,
  head branch `fix/2764-phase1-contract-r2`. CI/merge status could **not** be re-verified:
  the MCP server does not currently advertise `get_pull_request` / `get_pull_request_status`
  / `get_issue`, so those tools were unavailable. Do not treat "pending CI/merge" as re-verified.
- The Phase 1 contract doc is **not** on main yet
  (`docs/stock-screener-phase1-contract.md` → "does not point to a file or directory"),
  consistent with PR #2797 still being open.

## 1. Does `src/agents/cf/broker.ts` exist? No — and neither does the directory

- `get_file_contents` for `src/agents/cf` returns: "The path does not point to a file or directory,
  or the file does not exist in the repository." So `src/agents/cf/broker.ts` **does not exist** on main.
- There is also **no `StageRunnerPort` family in main**: code search for `StageRunner`,
  `StageRunnerPort`, `RunnerPort`, and `stageRunner` all returned `total_count: 0`.
  If the parent programme's coordination notes name a "stage runner" from options programme
  #2621, that module is **not in main** under any of those names. The closest existing analogues are:

| Claimed name | Actual analogue in main | File |
|---|---|---|
| Stage runner / stage execution | `WorkflowPort` (`start`, `status`), `WorkflowHandle`, `WorkflowJobCommand`, `WORKFLOW_STEP_MAX_RETRIES = 3` | `src/workflows/workflowPorts.ts` |
| Stage runner (CF binding) | `CfWorkflowAdapter implements WorkflowPort`, `startWorkflowInstance`, `mapInstanceStatus` | `src/workflows/cfWorkflowAdapter.ts` |
| Stage runner (composition) | `createWorkflowPorts(env)` → `CfWorkflowAdapter` when the binding exists, else `null` | `src/workflows/createWorkflowPorts.ts` |
| Stage chain view | `PIPELINE_STAGE_ORDER`, `StageStatus`, `buildStageChainView(jobs)` | `src/services/stageChain.ts` |
| Shard/stage executor (async-job chains) | `ChainExecutorOptions`, `ShardRunner` type, `createChainLegExecutor` | `src/agentic/chainExecutor.ts` |
| Screen runner port (already exists!) | `ScreenRunner` interface (`runScreen`, `runGoalScreen`) in `ScreenerWorkflowDeps` | `src/workflows/screenerWorkflowFlow.ts` |
| Async-job queue (the `mas_async_jobs` thing) | **A table, not a file**: `src/data/asyncJobPorts.ts` documents "single table mas_async_jobs"; adapters `src/data/doSqliteAsyncJobAdapter.ts`, `src/data/inMemoryAsyncJobAdapter.ts`, factory `src/data/createAsyncJobPorts.ts` | see §4 |

Terminology collision to avoid in Phase 2: "broker" in this repo already means three other things,
none of which is an execution broker:
- E*TRADE broker routes: `src/agents/routes/etradeBroker.ts`, `etradeBrokerScreen.ts`, etc.
- Tenant broker selection / broker gate (#2594): `src/agents/routes/brokerGate.ts`,
  `src/agents/routes/brokerEnvironment.ts`, `GET/POST /api/tenant/settings/providers`
  (`changelog.d/2594-provider-broker-slice1.md`).
- Data-provider "broker" selections in the same #2594 slice.
A Phase 2 "broker" must be named so it cannot be confused with these (e.g. `ScreenExecutionBroker`,
not `Broker`).

## 2. The actual execution core in main (what a broker would wrap)

The de facto execution core is **not a broker class**. It is a layered set, with
`ScreenerAgent` as the single owner of stock screening:

- `src/agents/screener-agent.ts` — `ScreenerAgent extends PortThink`
  - Key methods: `runScreen(req)` (lock → `runScreenInner`), `runSharded(req)`
    (`Promise.all` over `shardableUniverses()`, **not durable**), `runGoalScreen(req)`,
    `createScreenerTask / beginScreenerTask / completeScreenerTask / failScreenerTask`,
    `claimScheduledExecution`, `getLatest / getHistory`, `getLatestPdf / getPdfByKey / getLatestXlsx / getXlsxByKey / getCsvByKey`.
  - DO storage keys: `screener:latest`, `screener:history`, `screener:pdf:…`, `screener:xlsx:…`,
    `screener:latest.csv`; blobs in R2 when bound, else legacy DO storage.
  - Inner pipeline (in `runScreenInner`): `acquireUniverse` → `screenUniverse` (over
    `DynamicMarketScreener`) → `buildAllStocks` → `attachFactorGrades` → `attachTechnicals`
    → `selectStandouts`, plus screener task ledger, learnings, provider-fallback markers,
    and PDF/XLSX/CSV generation with `withRetry` + `resolvePipelinePolicy`.
- `src/trading/screenerPipeline.ts` — the shared pipeline helper library (header, issue #259/#959:
  "It is NOT itself an entry point"). Key exports: `acquireUniverse`, `screenUniverse`,
  `toScannedStock`, `attachTechnicals`, `attachFactorGrades`, `buildAllStocks`,
  `selectStandouts`, `createStockSubrequestBudget`, `nasdaqUniverseRouteBundle`,
  `nasdaqUniverseSeamFromSql`, `yahooQuoteProviderFromRoute`, `etradeQuoteProviderFromRoute`,
  `quotesProvidersFromRoute`, `bindEtradeQuoteDeps / bindYahooQuoteDeps / bindLiveQuotesQuoteDeps`,
  `fetchYahooQuotes`, `yahooUniverseListings`, `screenUniverse`, `YAHOO_PROVIDER_ID`.
  Uses `DEFAULT_PIPELINE_POLICY` (`src/services/pipelinePolicy.ts`), `withRetry`
  (`src/services/resilience.ts`), `withRetries` (`src/trading/liveScreener.ts`),
  `BusinessError` (`src/outcomes/outcomeAspects.ts`).
- `src/trading/screener.ts` — `DynamicMarketScreener implements IMarketScreener`,
  `inferSectorFromCompanyName`, `resolveStockSector`, `calculateDynamicRsi`.
  (The pipeline header claims both triggers shared `DynamicMarketScreener.evaluateUniverse`
  via `screenWithQuotes`; the class method list was not separately re-verified — cite the header, not a method signature.)
- `src/trading/liveScreener.ts` — `withRetries`, `filterTechnologySymbols`.
- `src/services/screeningRuntime.ts` — `createLiveStockScreener`, `createProductionScreeningRegistry`,
  `createYahooStockScreener`, `runProductionGoalScreen`, `executeGoalScreenRun`, `executeScreenBacktest`.
  Note: this is mostly the **goal-screen** runtime; the stock path uses it via
  `ScreenerAgent.runGoalScreen`, not via `runScreen`.
- `src/workflows/screenerWorkflow.ts` — `ScreenerScreenWorkflow extends ThinkWorkflow`
  (thin by design; delegates to `runParentFlow` / `runShardFlow`). Its `screenerAgentRunner`
  adapts a `ScreenerAgent` DO stub to the `ScreenRunner` port; `buildDeps` wires
  `shardStore: createShardJobAdapter(env)`, `storeReport` (→ orchestrator
  `recordWorkflowScreenReport` / `recordWorkflowGoalScreenReport`), and `deliverOutcome`
  (→ orchestrator `deliverWorkflowScreenOutcome` with delivery id `workflow:<jobId>` —
  see discrepancy note in §3).
- `src/workflows/screenerWorkflowFlow.ts` — `runShardFlow` (execute → store → deliver → project;
  store/deliver errors recorded on the output, never thrown; a throwing runner is an
  infrastructure failure retried up to `WORKFLOW_STEP_MAX_RETRIES`, then the child errors),
  `runParentFlow` (fan-out, poll, collate, project; **the parent never stores or delivers**,
  it only collates children's stored/delivered flags), `collateShards`,
  `stageTransitionsForShard`, `shardCommandFor`, `goalShardRequest`, `shardScreenRequest`,
  `SCREENER_WORKFLOW_CAPABILITY = "screener-workflow"`.
- `src/workflows/screenerWorkflowRoutes.ts` — `asyncRequestedFromBody`, `asyncRequestedFromQuery`,
  `manualWorkflowJobId`, `workflowTenantId`, `screenModeFieldsFromRequest`,
  `screenModeSelectionFromFields`, `admitScreenModeSelection`, `tryStartScreenerWorkflow`
  (null → caller falls back to sync; **ND commands throw instead of falling back** when the
  `SCREENER_ND_MODE` gate is closed), `workflowAcceptedResponse` (202, `jobId`/`workflowId`/`queued`).
- `src/agents/orchestrator/asyncJobs.ts` — `submitAsyncJob`, `executeAsyncJob`, `retryAsyncJob`
  (only a failed job; a second retry while an earlier retry is queued/running/completed is refused;
  retry carries `retryOf`), `recoverQueuedAsyncJobs`, `getAsyncJob`, `listAsyncJobs`,
  `recordScreenerRunMainJob`, `scheduleScreenerFollowups`, `maybeAlertStuckRunning`.
  `executeAsyncJob` dispatches capabilities `followup.report`, `followup.deliver`,
  `followup.notify`, and `shard.execute` (→ `executeShardJob`), and on shard completion runs
  `planShardAdvance` (never fails the completed shard).
- `src/services/shardJobs.ts` — `planFeedStart`, `planNextFeedShard`, `planAssembleShard`,
  `planGenerateShards`, `planStoreShards`, `planServeJob`, `planShardAdvance`, `assessFeedGate`,
  `chainRowsFromSql`, `PIPELINE_STAGE_ORDER`, `SHARD_RETRY_BUCKET`, `FEED_SHARD_KEYS`
  (`nasdaq | etrade | yahoo`), `GenerateShardKey` (`assemble | pdf | xlsx | csv`),
  plus options-specific `planOptionsFeedShards`.
- `src/services/shardExecutors.ts` — `executeShardJob(deps, payload)` dispatching
  feed `nasdaq/etrade/yahoo`, generate `assemble/pdf/xlsx/csv`, and `store` (→
  `orm.storeCanonicalReport`, i.e. the `mas_reports` row; blob must read back or the format
  is dropped from serve links). Retry is `withRetry` under `pipelinePolicy` via
  `SHARD_RETRY_BUCKET`. **Serve/deliver are NOT executed here** — serve is the
  `followup.report` job, deliver the `followup.deliver` job.
- `src/services/scheduledTasks.ts` — `ScheduledTasksService` (`autonomousMarketScreen`,
  `autonomousMarketScreenSharded`, `autonomousGoalScreen`, `writeScreenerEventTelemetry`,
  `buildDiscoveryDeliveryOutcome`, `discoveryDeliveryOpportunities`).
  This one class serves **both** stock screens and options discovery — it is shared, not stock-owned.
- `src/agents/orchestrator/scheduledCallbacks.ts` — `autonomousMarketScreen`,
  `autonomousGoalScreen`, `autoRenewETradeTokens`, `collectIvHistory`, etc.
  Scheduled callbacks are deliberately no-throw (platform callback retry is not relied on);
  failures are audited and returned as `{ success: false }`, not thrown.
- `src/agents/orchestrator/shardJobReconcile.ts` — shard-job reconciliation (small file, 3.6 KB).
- `src/services/stageChain.ts` — view-only: `buildStageChainView`.

### Existing AOP join points (reuse these; do not build a new framework)

- `src/services/pipelinePolicy.ts` — `PipelinePolicy`, `RetryPolicy`, `NotificationPolicy`,
  `DEFAULT_PIPELINE_POLICY`, `resolvePipelinePolicy(env)`, `shouldNotify`.
- `src/services/resilience.ts` — `withRetry`, `computeBackoffDelayMs`, `parseRetryAfterSeconds`,
  `retryAfterMsForError`, `RateLimitError`.
- `src/breakers/breakerDecorator.ts` — `withBreaker`, `fetchBatched`.
- `src/breakers/breakerPorts.ts` — `CircuitBreaker`, `BreakerRegistry`, `createBreakerRegistry`,
  `resolveBreakerPolicyFor`, `BreakerPolicy`, `DEFAULT_BREAKER_POLICY`, `BREAKER_PROVIDER_IDS`,
  `BreakerOpenError / BreakerBudgetExhaustedError / BreakerFallbackError`.
- `src/breakers/marketDataBreakerWrapper.ts` — market-data breaker wrapper (used for Yahoo history in shards).
- `src/outcomes/outcomeAspects.ts` + `src/outcomes/outcomeCatalog.json` — the **one** outcome catalog:
  `OutcomeCatalogEntry`, `resolveOutcome`, `getOutcome`, `codedMessage`, `normalizeOutcomeCode`,
  `LEGACY_OUTCOME_ALIASES`, `BusinessError`, and aspect wrappers `withLogging`,
  `withExceptionHandling`, `withSecurity`.
- `src/observability/aspects.ts`, `src/aspects/loggingAspect.ts`, `src/aspects/transactionAspect.ts`,
  `src/aspects/errorCodes.ts` — the other existing aspect modules.
- `src/services/screenerTaskLedger.ts` — durable screener task records + escalation
  (used by `ScreenerAgent`; ledger failures never break a screen).

## 3. Planner: there is no single planner — logic is scattered across five seams

Code search for `screeningPlanner` returned 0 hits. The nearest "planner" artefacts are
**not** executable stock planners:

- `src/agents/nlq/llmPlanning.ts` — `planWithLLM`, `planNLQ`, `validateNLQPlanWithLLM`,
  `plannerPrompt` (NLQ text → plan; includes an untrusted-content rule). NLQ-only.
- `src/agents/nlq/planning.ts`, `src/agents/nlq/schema.ts` — NLQ planning/schema (not fetched in full).
- `src/workflows/screenIntentInterpreter.ts` — `createScreenIntentInterpreter(env)`,
  `SCREEN_CRITERIA_GENERATION_SCHEMA` (ND workflow runs only: the interpreter proposes criteria
  as data; audit is mandatory before any shard executes).
- `src/agentic/capabilityRegistry.ts` — a **static inventory** (`CAPABILITY_REGISTRY`,
  `SCHEDULING_SUBSTRATES`, `COMPOSITION_MEMORY`, `WORKED_EXAMPLES`), whose header says it is
  "read by the planner" — but no executable planner consumes it for stock screening.
  It is documentation/inventory, not a composition engine.

The actual stock "planning" (provider capabilities + screening facets) is composed inline,
in different places per path:

| Planning concern | Where it actually lives |
|---|---|
| Criteria validation (the one shared schema, #959) | `src/trading/screeningSchemas.ts`: `parseStockScreenRequest`, `parseStockScreenerFilter`, `stockScreenerFilterSchema`, `universeNameSchema` (plus options/strategy schemas in the same file — shared file, see §6) |
| Defaults / facet configuration | `src/trading/screenerConfig.ts`: `DEFAULT_SCREENER_CONFIG`, `getScreenerConfig` (acquisition, retry, indicators, grades, yahoo, universes) |
| Provider capability composition | `src/trading/screenerPipeline.ts`: `acquireUniverse` (Nasdaq universe + E*TRADE/Yahoo quote deps via `nasdaqUniverseRouteBundle`, `etradeQuoteProviderFromRoute`, `yahooQuoteProviderFromRoute`, `quotesProvidersFromRoute`, `bind*QuoteDeps`); `src/trading/dataProviders/registry.ts`: `DataProviderRegistry`, `CapabilityAssignment`; `src/trading/dataProviders/providerConfigStore.ts` (re-exports `src/data/providerConfigPorts` + `doSqliteProviderConfigAdapter`); `src/trading/dataProviders/contract.ts` (`DataProvider`, `DataRunContext`); `src/trading/dataProviders/lifecycle.ts` (`transitionProvider`, `transitionProviderViaPort`) |
| Facet computation (indicators/grades/technicals) | `src/trading/screeningIndicators.ts`: `computeScreeningIndicators`, `classifySentiment/RangeZone/ValueZone`, `compute6VoteCompositeBias`; `src/trading/factorGrades.ts`: `computeFactorGrades`, `percentileToGrade`, `compositeToQuantRating`; `src/trading/technicals.ts` (Yahoo technicals); `src/trading/screener.ts`: `DynamicMarketScreener` + `calculateDynamicRsi` |
| Universe / shard fan-out planning | `src/trading/universes.ts` (`shardableUniverses`), `src/services/shardJobs.ts` (`planFeedStart`, `planShardAdvance`), `src/workflows/screenerWorkflowFlow.ts` (`shardCommandFor`, `collateShards`) |
| Delivery planning (channels, follow-ups) | `src/services/screenerFollowups.ts`: `screenerOutcomeFromRunResult`, `planDeliveryFollowups`, `planInitialFollowups`, `planLifecycleNotifications`, `resolveScreenerFollowupConfig`; `src/services/screeningDelivery.ts`: `deliverScreeningContent`, `createScreeningDeliverySenders`, `formatDiscoveryDelivery / formatGoalScreenDelivery / formatBundleDelivery` |

So a Phase 2 "planner extraction" is really: lift the inline composition out of
`ScreenerAgent.runScreenInner` + the route handlers into one function that composes
**these existing pieces in this order** (validate → resolve provider/capability set →
acquire universe → screen → indicators → grades → technicals → standouts → report).
It must not invent a new capability model, a second registry, or a second schema.

## 4. The five stock entry paths — routes, persistence, retries, delivery

Dispatch note: HTTP routing is sequential delegation in `OrchestratorAgent.onRequest`
(`src/agents/orchestrator.ts`, ~line 2383), which calls the route handlers below in order.
`src/server.ts` only re-exports the agents; it does not own these routes.

### Path 1 — Manual REST (synchronous, plus sharded-sync variant)

- **Routes/handlers:**
  - `POST|GET /api/etrade/screen` → `src/agents/routes/etradeBroker.ts`
    (`handleEtradeBrokerRoutes`, ~line 271) → `src/agents/routes/etradeBrokerScreen.ts`
    (`executeEtradeScreen`, `executeEtradeScreenListings`, `manualScreenDeliveryEnrichment`).
    `executeEtradeScreenListings` is the listings branch; it never constructs a `ScreenerAgent`.
  - `POST|GET /api/market-data/screen` (also `/foss/screen`, `/yfinance/screen`) →
    `src/agents/routes/marketDataResearch.ts` (`handleMarketDataCompareScreenRoutes`, ~line 288),
    Yahoo provider, via `ctx.getScreenerAgent(userLogin)`.
  - Both validate through the one schema first (`parseStockScreenRequest` in
    `src/trading/screeningSchemas.ts`; ND selection via `admitScreenModeSelection`).
- **Execution:** `ScreenerAgent.runScreen` (single universe) or `runSharded` (universe `ALL`
  → `Promise.all` per shardable universe). "Already running" (screen-run lock) → 429, retryable;
  other failure → 502 after publishing the failure.
- **Persistence (three places, in this order in the E*TRADE path):**
  1. `ScreenerAgent` DO storage: latest/history + report blobs (see §2).
  2. Canonical copy: `ctx.persistScreenerReportCanonical` →
     `src/agents/orchestrator/reportDispatch.ts` (`persistScreenerReportCanonical`,
     one `mas_reports` row per generation, user-scoped, deduped re-deliveries to one row).
  3. Audit events (`etrade.screened`, `market_data.screener.executed`) + screener task ledger.
  Market-data path: same, with `market_data.screener.enqueued` on the async branch.
- **Retries:** provider fetches via `withRetries`/`withRetry` under `pipelinePolicy`;
  report generation retries via `withRetry` + `resolvePipelinePolicy` inside `ScreenerAgent`.
  No whole-run retry at this layer — the client retries on 429/502.
- **Delivery:** `publishOrBridge` (in `etradeBrokerScreen.ts`): if `ctx.asyncJobId` is set,
  delivery is skipped here (the workflow owns it); else if `scheduleScreenerFollowups`
  exists, it schedules follow-ups from `screenerOutcomeFromRunResult("stock", …)`;
  else `publishManualScreenerRun`. Manual delivery fields ride the request
  (`emailTo`, `pushToSlack`, `slackChannel`, `webhookUrl`, `generatePdf`).
  **Market-data path has no deliver step** (its async branch sets `deliver: false`;
  its sync branch stores only).

### Path 2 — Async REST workflow (same two REST routes, `async` requested)

- **Trigger:** `asyncRequestedFromBody` / `asyncRequestedFromQuery` in
  `src/workflows/screenerWorkflowRoutes.ts`; E*TRADE path sets `deliver: true`,
  market-data path sets `deliver: false`; both pass `source`/`trigger` (`manual`),
  `tenantId: workflowTenantId(env)`, per-universe shards, filters, and optional
  `screenMode`/`screenIntent`.
- **Handlers:** `tryStartScreenerWorkflow` → `createWorkflowPorts` → `CfWorkflowAdapter`
  → `ScreenerScreenWorkflow` → `runParentFlow` / `runShardFlow` (see §2).
  On success the route returns `workflowAcceptedResponse` (202). If the port is
  unavailable or start fails, it returns `null` and the caller **falls through to sync**
  — except ND commands, which throw (fail-closed, never silently downgraded).
- **Persistence:** child-owned: `storeReport` (orchestrator `recordWorkflowScreenReport`
  → canonical `mas_reports` row) + shard projection rows via `createShardJobAdapter`;
  parent collates and projects; read-back is via the workflow status surface
  (`workflowStatusUrl(jobId)` → `/api/jobs/history?chainId=…`).
- **Retries:** workflow steps up to `WORKFLOW_STEP_MAX_RETRIES` (3); store/deliver
  steps do **not** retry the whole shard — a store/deliver error is recorded on the
  child output (`storeError`/`deliverError`) and the run continues.
- **Delivery:** child `deliverOutcome` → orchestrator `deliverWorkflowScreenOutcome`
  with a deterministic delivery id. **Discrepancy to resolve in Phase 2:**
  the flow header says the id is `workflow:<jobId>:<shardId>`, but the wiring code in
  `src/workflows/screenerWorkflow.ts` passes `` `workflow:${command.jobId}` `` (no shard id).
  Do not assume per-shard dedup exists until this is checked in code review.
  Goal-screen workflow commands use a different door (`recordWorkflowGoalScreenReport`,
  `deliverWorkflowGoalScreenOutcome`) — out of stock scope, do not merge them.

### Path 3 — Chat mesh (MCP door)

- **Handler:** `src/agents/orchestrator/meshScreenDoor.ts`:
  `runStockScreenViaDoor`, `meshScreenDoorContextFromMcp`, `MeshScreenDoorContext/Seams/Input`.
  Code search shows it is referenced from `src/mcps/openaimp/meshDoorCommands.ts`
  (the `run_stock_screen` door command); that file was not fetched, so the exact
  command wiring is search-evidenced only.
- **Execution:** workflow-only, by design — **no direct-`ScreenerAgent` fallback**
  (the header states a fallback would recreate the #2487 bypass). Paid branch:
  budget check → `PaymentWorkflow`, then the screen runs under its own workflow.
  ND rules enforced at the door (intent without `non-deterministic` mode, or ND mode
  without an intent, both refuse with zero workflow starts).
- **Persistence/retries/delivery:** the workflow's own store/deliver/projection
  (Path 2 mechanics); the door polls the workflow status + collation until its await
  deadline, then returns a terminal note with `workflowStatusUrl(jobId)`.
  The door itself adds no store, no retry, and no delivery.

### Path 4 — NLQ (natural-language stock screen)

- **Port:** `src/agents/orchestrator/nlqPorts.ts`: `nlqStockScreenPort(ctx).runScreen`
  (requires a real user login; synthetic/`default` login throws). Order:
  1. Paid branch (`runChatPaidScreen`) when chat monetization is on;
  2. `runChatScreenViaWorkflow` — start via `WorkflowPort`, poll the `mas_reports`
     read-back (`readJobHistory` / `collationFromRows`) until collation or terminal status
     (with extra polls for projection lag);
  3. Fallback only if **no run was started**: direct `ScreenerAgent.runScreen`
     (`trigger: "manual"`, `maxItems: 10`). Once a run exists, every outcome returns
     as a result — never a second run.
- **NLQ planning:** `src/agents/nlq/llmPlanning.ts` (`planNLQ`, `planWithLLM`),
  `src/agents/nlq/planning.ts`, `src/agents/nlq/schema.ts`; ND interpretation via
  `src/workflows/screenIntentInterpreter.ts` inside the workflow (Path 2).
- **Persistence:** workflow path → canonical store via the workflow (Path 2);
  direct path → `ScreenerAgent` DO storage; additionally `src/agents/nlq/execution.ts`
  persists an NLQ stock screen's canonical `mas_reports` copy (issue #982, mirroring the
  REST route's caller-layer persist, generation `screener:<timestamp>`, source `"screener"`),
  **best-effort — persistence failure must not break the screen**.
- **Delivery:** none chat-side besides the workflow's own deliver step; the direct
  fallback returns the result to the caller.
- **Open divergence (verify before Phase 2, do not assume):**
  `src/agents/nlq/execution.ts` (~line 576, trading domain) also contains a direct
  `etrade.screenStocks(screenFilters)` path with its own scan-ledger/mismatch handling.
  Whether that is a live NLQ execution path or legacy code was not established in this
  pass — Phase 2 must confirm it before claiming "one NLQ path".

### Path 5 — Scheduled, including sharded

- **Scheduling surface:** `src/agents/routes/schedules.ts` (`handleSchedulesRoutes`:
  `POST /api/schedules/create`, `GET /api/schedules`, `POST /api/schedules/cancel(-all)`,
  `GET /api/schedules/:id`, `POST /api/schedules/:id/pause|resume|trigger`,
  `PUT /api/schedules/:id`) with a callback allow-list; `makeRunScheduleCallback`
  invokes the named method on the orchestrator (dynamic `this[callback]`).
  Trigger-now and cron/interval arming go through `ctx.schedule` / `scheduleEvery`
  (idempotent).
- **Callback chain:** `OrchestratorAgent.autonomousMarketScreen`
  (`src/agents/orchestrator.ts`, ~line 1130) →
  `src/agents/orchestrator/scheduledCallbacks.ts` (`autonomousMarketScreen`, no-throw) →
  `ScheduledTasksService.autonomousMarketScreen` (`src/services/scheduledTasks.ts`, ~line 941).
- **Monolithic scheduled run:** `ScreenerAgent.runScreen` (same lock covers manual,
  scheduled, trigger-now, and workflow runs; duplicate scheduled runs keyed on the minute
  slot are skipped via `claimScheduledExecution` / `skippedDuplicate`).
  Persistence: DO latest/history + blobs via the agent; audit (`screener.run_completed`,
  `screener.opportunities_detected`, `screener.screen_failed`); **no
  `persistScreenerReportCanonical` call was seen inside `autonomousMarketScreen` itself**
  — whether scheduled monolithic runs get a canonical `mas_reports` row via another seam
  (event-bus subscriber / follow-up) is an open question for Phase 2, not a verified fact.
  Delivery: `publishScreenerEvent` → `ScreenerEventBus` + `registerScreenerPublishers`
  (Slack/email/webhook subscribers) with delivery id
  `<trigger>:<universe>:<minute>`; failure path publishes `screener.failed` and writes an
  assistant message via ORM. Provider fallback: E*TRADE auth-dead → Yahoo run with a
  `providerFallback` marker (#1527).
- **Sharded scheduled run** (`options.sharded`, `autonomousMarketScreenSharded`, ~line 809):
  requires the shard-submit port (wired in `orchestrator.ts` ~line 1201 as
  `(spec) => this.submitAsyncJob(spec)`); without it, it throws rather than running
  unsharded under a sharded label. Flow: `planFeedStart` (`shardJobs.ts`) →
  `submitAsyncJob` → `executeAsyncJob` (`shard.execute`) → `executeShardJob`
  (`shardExecutors.ts`: feed nasdaq → etrade → yahoo, then generate assemble/pdf/xlsx/csv,
  then store → `orm.storeCanonicalReport`) → `planShardAdvance` → follow-up jobs
  (`followup.report` serve, `followup.deliver`, `followup.notify` via `screenerFollowups`).
  **Sharded chains bypass `runScreen`** (#1993 note in the code), so they never get the
  screen-run lock the same way, and the #1527 Yahoo fallback does **not** apply to the
  sharded path (a fallback run runs unsharded). Shard-failure merge rule in code today:
  feed/assemble failures throw for every chain type; per-format generate/store failures
  are non-fatal **for options chains only** (#2621 P0) — stock chains keep the throw.
  Phase 1's adopted "shard failure partial/marked" decision is therefore **not yet the
  stock sharded behaviour**; it is a Phase 2 behaviour change, not a restatement.

### Adjacent surfaces that are NOT one of the five paths (do not fold in silently)

- `src/agents/routes/screenerResearch.ts` — read/report surface (`GET /api/screener/latest`,
  `/api/screener/report.pdf|xlsx|csv`, goal-screen report serving, research/adaptation routes).
  Not a screen entry path.
- Goal screens (`runGoalScreen`, `goalScreenDispatch`, `screeningRuntime.executeGoalScreenRun`,
  `autonomousGoalScreen`) — same agent/workflow machinery, different domain and delivery doors.
  Out of stock Phase 2 scope unless explicitly added.
- `src/client/MarketDataResearchHub.tsx` — the research-hub front end whose screener subtab
  calls `/api/market-data/screen` (Path 1, market-data branch). The hub itself is UX, not a sixth execution path.

## 5. Reuse candidates vs gaps

### Reuse (already exists — Phase 2 wires these, it does not rebuild them)

- Single validation: `screeningSchemas.parseStockScreenRequest` (+ `parseStockScreenerFilter`).
- Single config: `screenerConfig.DEFAULT_SCREENER_CONFIG / getScreenerConfig`.
- Single pipeline functions: `screenerPipeline.acquireUniverse / screenUniverse /
  buildAllStocks / attachTechnicals / attachFactorGrades / selectStandouts`.
- Single agent owner: `ScreenerAgent` (lock, ledger, DO storage, report blobs).
- Single runner port (workflow children): `screenerWorkflowFlow.ScreenRunner`.
- Single workflow port: `workflowPorts.WorkflowPort` + `cfWorkflowAdapter.CfWorkflowAdapter` +
  `createWorkflowPorts`.
- Single async-job queue + ports: `asyncJobPorts` (+ `doSqlite`/`inMemory` adapters,
  `createAsyncJobPorts`), `asyncJobs.submit/execute/retry/recover`.
- Single shard planning + execution: `shardJobs` planners, `shardExecutors.executeShardJob`,
  `shardJobPorts` + adapters (`createShardJobPorts`), `shardJobReconcile`.
- Single outcome catalog + aspects: `outcomes/outcomeCatalog.json`, `outcomeAspects`
  (`resolveOutcome`, `codedMessage`, `BusinessError`, `withLogging/withExceptionHandling/withSecurity`).
- Single policy/retry/breaker: `pipelinePolicy`, `resilience.withRetry`, `liveScreener.withRetries`,
  `breakerDecorator.withBreaker/fetchBatched`, `breakerPorts` registry.
- Single canonical store + delivery planning: `reportDispatch.persistScreenerReportCanonical`
  (`mas_reports`), `screenerFollowups` (outcome → follow-up planning,
  `screenerOutcomeFromRunResult`), `screeningDelivery` (channel senders/formatters),
  `screenerSlackDelivery` (Slack leg), `screenerTaskLedger`.
- Single provider registry: `dataProviders/registry.DataProviderRegistry`,
  `providerConfigStore`, `contract`, `lifecycle`.
- Static capability inventory (reference only): `capabilityRegistry.CAPABILITY_REGISTRY`.

### Gaps (do not exist — Phase 2 must create, minimally)

1. **No execution broker.** No interface or module owns: validate → admit mode →
   choose sync / workflow / async-job-chain → fan out → persist → deliver, across paths.
   Each path re-implements that sequence with different fallbacks (REST falls back to sync;
   mesh refuses to fall back; NLQ falls back only pre-start; scheduled sharded throws instead).
2. **No screening planner.** No function composes provider capabilities + facets
   (validate → capability set → universe → screen → indicators → grades → technicals →
   standouts) as one callable unit; the composition lives inside
   `ScreenerAgent.runScreenInner` and, separately, inside `shardExecutors.generateAssemble`.
3. **No unified run request/outcome.** `ScreenerRunRequest` (agent), `WorkflowJobCommand`
   (workflow), `ShardPayload` (async-job chain), `NLQStockScreenPort` input, and the
   scheduled callback payload are five shapes for the same run.
4. **No unified delivery dedup.** Phase 1's adopted suppression key `(runId, destination)`
   has no shared helper: workflow delivery uses `workflow:<jobId>` (see §3 discrepancy),
   scheduled delivery uses `<trigger>:<universe>:<minute>`, manual delivery uses follow-up
   jobs, market-data has no delivery. Do not claim dedup exists.
5. **No unified fan-out.** Three mechanisms: `runSharded` (`Promise.all`, in-memory),
   workflow parent/child fan-out (durable), async-job chain (`planShardAdvance`, durable).
6. **No single "already running" / duplicate rule.** Agent lock (sync), minute-slot skip
   (scheduled), `manualWorkflowJobId` + workflow `existing` flag (workflow), and the
   async-job `retryOf` guard are four different dedup mechanisms.
7. Phase 1 contract items with **no code yet**: pattern pinning at run, replay charging
   (recovery replay not re-charged / intentional replay charged), and the
   partial/marked shard-failure rule for stock chains (see §4, Path 5). These are
   Phase 2 behaviour work, not extraction-only work — flag them as such in planning.

### Explicitly NOT to create (per task + per existing singletons)

No generic AOP framework (use `pipelinePolicy` / `breakerDecorator` / `outcomeAspects` /
`observability/aspects` / `transactionAspect`); no second recorder (use the capture/
outcome recorder already wired through `screenerPipeline` provider deps);
no second catalog (use `src/outcomes/outcomeCatalog.json`); no second port layer
(extend `WorkflowPort`, `ScreenRunner`, `asyncJobPorts`, `shardJobPorts` — do not invent
a parallel port family); no second unit store (use `mas_reports` + DO latest/history +
shard projection as they are).

## 6. Options programme #2621 overlap — files stock Phase 2 must NOT change unilaterally

What #2621 actually is in main (evidence, not assumption):

- The only #2621-named artefact is `changelog.d/2621-p0-artifact-contract.md`:
  "One options artifact contract (#2621 P0): per-format non-fatal generation for options runs
  (`runOptionsArtifactFormats`…), one `assembleOptionsResult()` used by both the sync route
  and the sharded serve planner…, and per-format failed handling in the shard executors/planner
  so a failed PDF still ships XLSX+CSV… No sync/sharded runtime merge, no selection, thesis,
  mode, cap, content, delivery, or scheduling change."
- Plus `tests/options_p0_artifact_contract_2621.test.ts` and options-only branches in the
  shared files below. **There is no separate #2621 shared-runtime module in main.**
  "Reuse shared runtime from #2621" therefore means: reuse the existing shared files
  below, which options also uses — it does not mean "import a #2621 layer".

Shared files (stock + options) — coordinate any change with the options programme;
do not refactor unilaterally:

- `src/services/shardJobs.ts` — contains both `planFeedStart` (used by stock sharded
  schedules) and `planOptionsFeedShards`, `planShardAdvance`, `SHARD_RETRY_BUCKET`,
  `PIPELINE_STAGE_ORDER`. A stock-only change to retry buckets or stage order hits options chains.
- `src/services/shardExecutors.ts` — `executeShardJob` dispatches options symbol feeds
  (`chain.screenType === "options"`) in the same function as stock feed/generate/store
  shards, and carries the #2621 P0 options-only non-fatal generate/store branches
  (comments explicitly say "Stock chains keep the throw").
- `src/services/unifiedReportPipeline.ts` — `runReportPipeline`, `generateReportStage`,
  `storeReportStage`, `serveReportStage`, plus the #2621 P0 options artefacts
  (`runOptionsArtifactFormats`, `assembleOptionsResult`, `assembleOptionsResultForServe`
  per the changelog). Used by both domains' report paths.
- `src/services/scheduledTasks.ts` — one `ScheduledTasksService` for stock screens,
  goal screens, and options discovery/analysis. Do not refactor the class for stock alone.
- `src/services/screenerFollowups.ts` — `ScreenerKind = "stock" | "options" | "discovery" | "goal"`;
  follow-up planning/delivery is shared across kinds.
- `src/services/screeningDelivery.ts` — discovery/goal/bundle formatters alongside stock delivery.
- `src/trading/screenerPipeline.ts` — stock pipeline functions reused by options
  assemble (`buildAllStocks`, `screenUniverse`, `attachTechnicals`, `attachFactorGrades`
  are imported by `shardExecutors.generateAssemble`).
- `src/trading/screeningSchemas.ts` — stock + options + strategy schemas in one file.
- `src/services/pipelinePolicy.ts`, `src/services/resilience.ts`,
  `src/breakers/breakerDecorator.ts`, `src/breakers/breakerPorts.ts`,
  `src/outcomes/outcomeAspects.ts`, `src/outcomes/outcomeCatalog.json`,
  `src/data/asyncJobPorts.ts` (+ adapters), `src/data/shardJobPorts.ts` (+ adapters),
  `src/workflows/workflowPorts.ts`, `src/workflows/cfWorkflowAdapter.ts`,
  `src/agentic/chainExecutor.ts`, `src/services/stageChain.ts`,
  `src/agents/orchestrator/asyncJobs.ts`, `src/agents/orchestrator/reportDispatch.ts`
  (`mas_reports`) — all cross-domain singletons.
- Tables, not files, also shared: `mas_async_jobs` (queue), `mas_reports` (canonical reports),
  `mas_events` (audit/telemetry). Any DDL or row-shape change needs cross-domain agreement;
  `asyncJobPorts.ts` already notes the table's DDL "had THREE homes" — do not add a fourth.

Stock-owned (safe to move first, options regression surface smallest):
`src/agents/routes/etradeBrokerScreen.ts`, `src/agents/routes/marketDataResearch.ts`
(stock-screen sections only), `src/agents/screener-agent.ts` (stock methods; note it also
carries `getLatestOptionsPdf/Xlsx/Csv` — keep those untouched),
`src/workflows/screenerWorkflowFlow.ts` (stock shards; goal-shard code paths stay),
`src/workflows/screenerWorkflowRoutes.ts`, `src/agents/orchestrator/meshScreenDoor.ts`,
`src/agents/orchestrator/nlqPorts.ts` (stock-screen port only; the file also carries
scheduling/social ports).

## 7. Phase 2 extraction plan — smallest safe slice first

Slice order is by blast radius, not by architectural neatness. Each slice must land
behind the existing tests for its path before the next slice starts.

1. **Slice 1 — One normalized run spec for the two REST routes (no behaviour change).**
   Introduce a single internal `StockScreenRunSpec` built once from
   `parseStockScreenRequest` + `admitScreenModeSelection` + delivery fields, used by
   both `executeEtradeScreen` and the market-data handler. No change to execution,
   persistence, or responses. Pins the divergence (E*TRADE `deliver: true` vs
   market-data `deliver: false`) as data, not as two code paths.
2. **Slice 2 — Broker the REST async-or-sync branch (broker first, planner second).**
   Move `tryStartScreenerWorkflow` + the sync fallback (including the ND fail-closed
   rule and the "unbound → sync" rule) into one broker function used by both REST
   routes. NLQ and mesh keep their own workflow-polling for now — their await/deadline
   semantics differ and forcing them in would change chat behaviour.
   This slice creates the broker's *shape* (validated spec in, handle-or-result out)
   without touching `ScreenerAgent` internals.
3. **Slice 3 — Unify REST persist-then-deliver ordering behind existing seams.**
   Route both REST paths through `persistScreenerReportCanonical` →
   `publishOrBridge`-equivalent ordering exactly once (today the E*TRADE path persists
   after publishing per shard in the ALL branch and before publishing in the single
   branch — reconcile that ordering explicitly, with a test, before calling it unified).
   No new store, no new delivery channel.
4. **Slice 4 — Extract the planner from `ScreenerAgent.runScreenInner` (highest care).**
   Lift validate → provider/capability resolution → `acquireUniverse` → `screenUniverse` →
   indicators → grades → technicals → standouts into a pure composition function in
   `screenerPipeline` (or a thin planner module that only calls those functions).
   `ScreenerAgent` keeps: lock, task ledger, owner resolution, DO storage, report blobs.
   Prove equivalence with the existing screener tests before any caller switches.
   Do **not** move the goal-screen composition in the same slice.
5. **Slice 5 — Route scheduled monolithic runs through the broker/planner.**
   `autonomousMarketScreen` keeps its event-bus delivery and audit contract, but its
   screen call goes through Slices 1–4. Keep the #1527 Yahoo fallback and the
   minute-slot duplicate skip byte-identical in behaviour; add a test for each.
6. **Slice 6 — Sharded scheduled runs through the broker (last, shared machinery).**
   Replace the bespoke `autonomousMarketScreenSharded` submission with the broker's
   async-job-chain submission using existing `planFeedStart` / `planShardAdvance` /
   `executeShardJob`. This is last because it touches every shared file in §6 and
   needs options regression runs. In the same slice, implement the Phase 1 stock
   shard-failure rule (partial/marked) as an explicit, tested change — today stock
   chains throw where options chains degrade, so this is behaviour change, not extraction.
7. **Slice 7 (deferred, coordinated) — NLQ + mesh onto the broker; delivery dedup.**
   Only after Slices 1–6 are green: move NLQ's workflow-or-direct choice and mesh's
   workflow-only rule onto the broker as *policies* (not as a forced common path —
   mesh's no-fallback rule and NLQ's pre-start-only fallback must survive as named
   policies). Implement `(runId, destination)` delivery suppression as a helper in
   `screenerFollowups` (shared with options), resolving the §3 delivery-id discrepancy
   first. Pattern pinning and replay-charging (Phase 1 decisions) belong here or in a
   follow-up, not silently inside extraction slices.

## 8. Risks

- **DO-boundary risk:** `ScreenerAgent` is a Durable Object with per-owner addressing
  (`resolveScreenerAgentName`, `SHARED_ORCHESTRATOR_INSTANCE`, orchestrator stub in
  `screenerWorkflow.ts`). Extracting the planner must not move storage/lock/ledger
  ownership across the DO boundary or break per-owner reads.
- **Fail-closed semantics:** ND gate (workflow routes + mesh door + NLQ paid branch),
  monetization gates, and the "already running" 429 are safety behaviour, not boilerplate.
  Any broker refactor that unifies fallbacks risks silently downgrading an ND request
  to a deterministic run — the exact failure the current code comments warn against.
- **Partial/qualified results:** partial-quote qualification (`PartialQuoteQualification`,
  qualified partial reports), provider fallback markers, and standout/ledger rejection
  accounting must survive planner extraction byte-for-byte in provenance.
- **Delivery at-least-once:** today delivery is at-least-once in several paths
  (workflow deliver retries share the direct path's property; follow-up jobs are the
  dedup point). Unifying delivery before dedup exists risks double delivery; unifying
  dedup before the delivery-id discrepancy is resolved risks lost delivery.
- **Shared-file regression:** every slice after Slice 3 touches a file options also uses
  (§6). Stock-only test runs are insufficient; options screener + sharded-chain tests
  must run for Slices 4–7.
- **Three fan-outs, three failure models:** in-memory `Promise.all` (sync sharded),
  durable workflow fan-out, durable async-job chain. Collapsing them without preserving
  each path's retry/partial semantics will change user-visible behaviour.
- **Base drift:** main is already past the Phase 1 rebase point (`791fb66a` → `eb3635a`);
  rebase/merge Phase 1 first, or Phase 2 will be built on a stale contract.

## 9. Open questions (do not guess these in code)

1. Where, if anywhere, does a scheduled **monolithic** run get a canonical `mas_reports`
   row? (No `persistScreenerReportCanonical` call was found inside
   `autonomousMarketScreen`; an event-bus subscriber or follow-up may do it.)
2. Is `src/agents/nlq/execution.ts`'s direct `etrade.screenStocks` path live or legacy?
   It is a second NLQ screen shape that Phase 2 must confirm or deprecate explicitly.
3. What is the chat entry point beyond the MCP mesh door — does `Chat.tsx` / the chat
   turn path reach `nlqStockScreenPort`, `meshScreenDoor`, or both? (Not established here.)
4. Workflow delivery id: header says `workflow:<jobId>:<shardId>`, wiring passes
   `workflow:<jobId>`. Which is the intended dedup key, and does the outcome sink key on it?
5. What is the exact Phase 1 contract status of PR #2797 (CI green? approved? merged?) —
   unverifiable with the currently advertised read tools; confirm via the parent agent's
   browser/CI view before starting Phase 2.
6. Do the Phase 1 decisions (pattern pinned at run; recovery replay not re-charged,
   intentional replay charged; delivery suppression by `(runId, destination)`) belong
   inside Phase 2 extraction, or as separate behaviour slices after it? (Recommended: separate,
   Slice 7+ — see §7.)
7. Is `ScreenerAgent.getLatestOptionsPdf/Xlsx/Csv` + options report code in
   `screener-agent.ts` in scope for any stock extraction, or explicitly fenced off?
8. Does the options programme have a stage-runner module on a branch (not main) that
   Phase 2 is expected to converge with, given zero `StageRunner*` hits on main?
   If so, Phase 2's broker interface should be reviewed against that branch before
   Slice 2, not after.
