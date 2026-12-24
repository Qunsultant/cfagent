---
type: survey
status: snapshot
domains: [observability, data]
capabilities: [SupraLin]
issue: "#4774"
adr: []
---

# Run / transaction id inventory — Qunsultant/cfagent

**Scope:** every id that identifies a run or a transaction, surveyed from code.
**Base:** fresh main tarball fetched 2026-11-17 15:21 EST into
`~/workspace/verify-priority-queue/4774/ids-survey/tree/` (main moves hourly;
nothing below is from memory — every line was verified by grep on that tree,
except Area 1, which lives in the unmerged #4774 work tree).
**Destination:** attach as a comment to follow-up **#5175** ("Standardize
run/transaction ids — one id scheme (one of everything)", attached to #4774).
**Classes:** (a) human-facing short id · (b) minted-per-instance unique id ·
(c) static definition/catalog id.

**Counts:** Area 1: 30 · Area 2: 27 · Area 3: 14 · Area 4: 10 · Area 5: 21 ·
Area 6: 12 · **TOTAL: 114**

---

## Area 1 — Short ids under the #4774 ruling (30)

Source: `src/services/executionTreeIds.ts` — **NOT on main**; it is the
in-flight #4774 implementation (PR #5173, open). The ruling itself is
issue #4774 comments 6912854849 (2026-11-16) + 6959360479 (2026-11-17).
Catalog placements below are on main unless marked [PR #5173].

| # | Id | Identifies | Minted / defined | Class |
|---|----|-----------|------------------|-------|
| 1.1 | `stockscr` | the stock-screener chain/family | ruled 2026-11-16; wired to catalog id `stock-screener` (`src/supra/supraflo/core/jobDefinitionCatalog.ts`, `src/workflows/workflowCatalog.ts:169`) [PR #5173] | (a) |
| 1.2 | `optionsscr` | the options-screener chain/family | ruled 2026-11-16; wired to catalog id `options-screener` (`workflowCatalog.ts:215`) [PR #5173] | (a) |
| 1.3 | `goalscr` | the goal-screen chain/family | ruled 2026-11-16; wired to catalog id `goal-screen` (`workflowCatalog.ts:377`) [PR #5173] | (a) |
| 1.4 | `strategyscr` | the strategy-discovery chain/family | ruled 2026-11-16; wired to catalog id `strategy-discovery` (`workflowCatalog.ts:397`) [PR #5173] | (a) |
| 1.5 | `feedsrc` | the feed chain (`*-pipeline` job ids) | ruled 2026-11-16; wired to `CHAIN_PIPELINE_CATALOG` (`src/services/chainPipelineJobs.ts:100`) [PR #5173] | (a) |
| 1.6 | `tradscr` | the trading-leg family — PROPOSED, not wired | proposed in PR #5173 body only; user ruling owed | (a) |
| 1.7 | `payrun` | the payment-run family — PROPOSED, not wired | proposed in PR #5173 body only; user ruling owed | (a) |
| 1.8 | `sagarun` | the saga-run family — PROPOSED, not wired | proposed in PR #5173 body only; user ruling owed | (a) |
| 1.9 | `chain` | level: a chain | `EXECUTION_TREE_LEVEL_SHORT_IDS.chain`, `executionTreeIds.ts` [PR #5173] | (a) |
| 1.10 | `pipe` | level: a pipeline | same, `.pipeline` [PR #5173] | (a) |
| 1.11 | `wf` | level: a workflow | same, `.workflow` [PR #5173] | (a) |
| 1.12 | `job` | level: a job | same, `.job` [PR #5173] | (a) |
| 1.13 | `stage` | level: a stage | same, `.stage` [PR #5173] | (a) |
| 1.14 | `unit` | level: a sub-stage (one execution unit inside a stage, one shard key) | same, `.unit` [PR #5173] | (a) |
| 1.15 | `task` | level: a task | same, `.task` [PR #5173] | (a) |
| 1.16 | `run` | level: a run | same, `.run` [PR #5173] | (a) |
| 1.17 | `txn` | level: a transaction (one ledger / transaction-aspect unit) | same, `.txn` [PR #5173] | (a) |
| 1.18 | `ooda:observe` | candidate-level OODA step: observe | `oodaStepShortId("observe")`, `executionTreeIds.ts` [PR #5173]; bare stage string in `src/services/researchPipeline.ts:189` (`OodaStep`) | (a) |
| 1.19 | `ooda:orient` | candidate-level OODA step: orient | same, `oodaStepShortId("orient")` [PR #5173] | (a) |
| 1.20 | `ooda:decide` | candidate-level OODA step: decide | same, `oodaStepShortId("decide")` [PR #5173] | (a) |
| 1.21 | `ooda:act` | candidate-level OODA step: act | same, `oodaStepShortId("act")` [PR #5173] | (a) |
| 1.22 | `respipe:configure` | run-level research-pipeline stage: configure | `researchPipelineStageShortId("configure")`, `executionTreeIds.ts` [PR #5173]; `PipelineStage` in `researchPipeline.ts:203` | (a) |
| 1.23 | `respipe:observe` | run-level research-pipeline stage: observe | same, `researchPipelineStageShortId("observe")` [PR #5173] | (a) |
| 1.24 | `respipe:orient` | run-level research-pipeline stage: orient | same [PR #5173] | (a) |
| 1.25 | `respipe:decide` | run-level research-pipeline stage: decide | same [PR #5173] | (a) |
| 1.26 | `respipe:build-and-price` | run-level stage: build-and-price | same [PR #5173] | (a) |
| 1.27 | `respipe:challenge-and-gate` | run-level stage: challenge-and-gate | same [PR #5173] | (a) |
| 1.28 | `respipe:rank-and-report` | run-level stage: rank-and-report | same [PR #5173] | (a) |
| 1.29 | `respipe:evaluate-later` | run-level stage: evaluate-later | same [PR #5173] | (a) |
| 1.30 | `<level>:<local-id>` | one printable id for one instance at one level (e.g. `chain:feedsrc`, `run:run-m9x-1`, `job:stock-screener`) | `qualifyExecutionId(level, localId)`, `executionTreeIds.ts` [PR #5173]; the local id is never rewritten, the prefix disambiguates | (a) |

Notes: `observe`/`orient`/`decide` appear at BOTH levels — `ooda:observe`
is the candidate loop's step, `respipe:observe` the run-level stage; that
collision is what 1.18–1.29 resolve. The bare stage strings are UNCHANGED;
the qualified short id rides alongside each trace entry (`shortId` on
`oodaTrace`/`stageTrace` entries, `researchPipeline.ts` [PR #5173]).

---

## Area 2 — Per-instance run ids (27)

| # | Format | Identifies | Minted / defined | Class |
|---|--------|-----------|------------------|-------|
| 2.1 | `run-<time36>-<counter36>` | one engine run | `JobPipelineControl.newRunId`, `src/services/jobPipelineEngine.ts:726-728` (default; injectable via `deps.newRunId`); used at `:812` | (b) |
| 2.2 | `rsr_<time36>_<rand6>` | one research-pipeline run | `newRunId()`, `src/services/researchPipeline.ts:675-676`; used at `:690` (`opts.runId ?? newRunId()`) | (b) |
| 2.3 | bare `crypto.randomUUID()` | one async job (the MCP job-receipt jobId) | `src/agents/orchestrator/asyncJobs.ts:443`; row PK `mas_async_jobs.job_id` (see 5.9 — SAME format, four roles) | (b) |
| 2.4 | Cloudflare Workflows `instanceId` | one ThinkWorkflow instance (one durable workflow run) | minted by the Cloudflare Workflows runtime; surfaced as `event.instanceId` / `created.id` (`src/workflows/jobPipelineWorkflow.ts:379`, `src/supra/supraflo/adapters/optionsWorkflowHost.ts:277,288`) | (b) |
| 2.5 | bare `crypto.randomUUID()` as `chainId` | one options-chain submission attempt (also its trace id) | `src/services/scheduledTasks.ts:1364` (autonomousOptionsAnalysis); also `src/agents/routes/schedules.ts:2071`, `src/agents/orchestrator/asyncJobs.ts:1636` when absent | (b) |
| 2.6 | `saga-<time36>-<rand6>` | one saga (cross-domain saga run) | `src/agents/routes/sagaEntry.ts:108`, minted when the caller supplies no `sagaId` | (b) |
| 2.7 | `<prefix>_<time>_<rand6>` | one goal / scenario record (`mas_goals.id`) | `newId(prefix)`, `src/data/doSqliteGoalScenarioAdapter.ts:23`; exact prefix argument not verified in this survey (kind-dependent) | (b) |
| 2.8 | `screener:<timestamp>` | one screener run (legacy call sites) | inline template at `src/services/scheduledTasks.ts:1974,2089`, `src/agents/screener-agent.ts:3990`, `src/services/runSummaries.ts:463`, `src/agents/orchestrator/scheduledCallbacks.ts:516,543` | (b) |
| 2.9 | `screen:<login>:<universe>:<startedAt>` | one screen run, lock-scoped | `src/agents/screener-agent.ts:1298` | (b) |
| 2.10 | `stock_scanner:<timestamp>:<universe>` | one stock-scanner run | `src/services/scheduledTasks.ts:1869` | (b) |
| 2.11 | `options_scanner:<timestamp>` | one options-scanner run | `src/agents/routes/premium.ts:446` | (b) |
| 2.12 | `options_scanner:unified:<ISO>:<thesis>` | one unified options-scanner run | `src/agents/routes/etradeOptionsScreen.ts:390` | (b) |
| 2.13 | `options-panel:scheduled:<symbol>:<ISO>` | one scheduled options-panel run | `src/services/scheduledTasks.ts:4600` | (b) |
| 2.14 | `iv_collection:<date>` | one IV-collection run | `src/services/scheduledTasks.ts:5478` | (b) |
| 2.15 | `retention:<cutoffIso>` | one retention run | `src/security/storageRetention.ts:513` | (b) |
| 2.16 | `goal_screen:<timestamp>:<goalKind>` | one goal-scenario discovery run | `src/services/scheduledTasks.ts:2307` (underscore spelling — see gap G8) | (b) |
| 2.17 | `options:<chainId>` | one options-chain serve/generate run | `src/supra/supraflo/adapters/optionsChainPipelineJobs.ts:582,679` | (b) |
| 2.18 | `options:<timestamp>` | one options serve-record run | `src/services/optionsServeRecord.ts:692,842` | (b) |
| 2.19 | `discovery:<timestamp>:<symbols>` | one discovery run | `src/services/scheduledTasks.ts:4141` | (b) |
| 2.20 | `discovery:<run.id>` | one discovery run (same run, second spelling) | `src/services/scheduledTasks.ts:4389-4390` (also its `generationId`) | (b) |
| 2.21 | `discovery:profile-derived:<symbols>` | one profile-derived discovery run | `src/services/scheduledTasks.ts:4752` | (b) |
| 2.22 | `discovery:no-view:<symbols>` | one no-view discovery run | `src/services/scheduledTasks.ts:5129` | (b) |
| 2.23 | `nlq-panel:<uuid>` | one NLQ panel run | `src/agents/nlqOptionsStrategy.ts:926` | (b) |
| 2.24 | `nlq-scan:<uuid>` | one NLQ scan-pipeline run | `src/agents/nlqOptionsStrategy.ts:1494` | (b) |
| 2.25 | `options-screen:plain:<ISO date>` | one plain options-screen run | `src/workflows/optionsScreenEngine.ts:809` | (b) |
| 2.26 | `enrichment-calibration:<provider>:<time>` | one enrichment-calibration run | `src/enrichment/enrichmentPorts.ts:423` | (b) |
| 2.27 | `shard-scan:<chainId>:<symbol>` | one per-symbol shard scan (one unit of a sharded chain) | `shardScanRunId(chainId, symbol)`, `src/workflows/optionsScreenEngine.ts:211-212`; used at `src/supra/supraflo/adapters/optionsChainPipelineJobs.ts:368`, `src/services/shardExecutors.ts:798` | (b) |

Cross-ref: the derived per-step instance id `run:<runId>/<step>#<index>`
is listed once, in Area 5 (#5.4), not here.

---

## Area 3 — Job / chain definition ids (14)

| # | Id | Identifies | Defined | Class |
|---|----|-----------|---------|-------|
| 3.1 | `stock-screener` | the stock-screener workflow family | `src/workflows/workflowCatalog.ts:169` (`WorkflowDeclaration.id`) | (c) |
| 3.2 | `options-screener` | the options-screener workflow family | `workflowCatalog.ts:215` | (c) |
| 3.3 | `goal-screen` | the goal-screen workflow family | `workflowCatalog.ts:377` | (c) |
| 3.4 | `strategy-discovery` | the strategy-discovery workflow family | `workflowCatalog.ts:397` | (c) |
| 3.5 | `trading-leg` | the trading-leg workflow family | `workflowCatalog.ts:253` | (c) |
| 3.6 | `payment-run` | the payment-run workflow family | `workflowCatalog.ts:283` | (c) |
| 3.7 | `saga-run` | the saga-run workflow family | `workflowCatalog.ts:337` | (c) |
| 3.8 | `screener` | the ONE job-definition spec in the job definition catalog (the stock screener's definition) | `src/supra/supraflo/core/jobDefinitionCatalog.ts:85` (`JobDefinitionSpec.id`); no other spec exists in the catalog | (c) |
| 3.9 | `<feed.jobId>-pipeline` | one feed chain job (per feed job), e.g. `yahoo-nasdaq100-quotes-pipeline` | `CHAIN_PIPELINE_CATALOG`, `src/services/chainPipelineJobs.ts:111` | (c) |
| 3.10 | `<source>-<dataset>-pipeline` | one feed chain job, dataset-qualified form | `chainPipelineJobs.ts:124-126` (also `<jobId without -quotes>-pipeline` at `:125`) | (c) |
| 3.11 | `research:<runId>` | one research engine job (one nightly research run on the engine) | `src/workflows/researchDataPorts.ts:21` ("Canonical engine job id for a research run"); triggers dispatch it (#5120, PR #5145) | (b) |
| 3.12 | `options-chain:<chainId>` | one options-chain engine job (one chain) | `optionsChainJobId(chainId)`, `src/services/optionsChainJobDefinition.ts:48`; `src/supra/supraflo/adapters/optionsWorkflowHost.ts:371,397` | (b) |
| 3.13 | `strategy-screen:<runId>` | one strategy-screen engine job | `src/workflows/optionsScreenEngine.ts:156` (job id `strategy-screen:<runId>`) | (b) |
| 3.14 | `pipeline:<jobId>:<nodePath>` | one node (stage/step path) inside a job definition | `src/supra/supraflo/core/jobDefinitionCatalog.ts:42` (commented format for node addressing) | (c) |

Note: the research job 3.11 exists as an id format and its triggers dispatch
it, but the `analyze.ooda` step itself is not registered on main yet
(#5118, PR #5143 open).

---

## Area 4 — Transaction ids (10)

| # | Id | Identifies | Minted / defined | Class |
|---|----|-----------|------------------|-------|
| 4.1 | `pay_<uuid8>` | one payment draft — AND its `mas_transactions` row: the draft id IS the transaction id | minted at proposal time, `src/agents/mas.ts:184` (also `src/payments/ledger.ts:107`); `mas_transactions.id TEXT PRIMARY KEY`, `src/data/schemaComponent/ormCatalogue.ts:169` | (b) |
| 4.2 | `gateway_ref` | the gateway-side transaction (charge/refund) for a `mas_transactions` row | assigned by the payment gateway (Stripe/PayPal/LemonSqueezy/sandbox — `src/agents/mas.ts:180,327,353`); `mas_transactions.gateway_ref TEXT`; completion matches `WHERE id = ? OR gateway_ref = ?` (`src/data/schemaComponent/doDmlEntries.ts:279`) | (b) |
| 4.3 | `task_<uuid8>` | one task proposal (non-payment draft) | `src/agents/mas.ts:265` (also `src/agents/mcpAdapter.ts:166`) | (b) |
| 4.4 | `ord_<uuid8>` | one local (E*TRADE-side) order | `src/services/etrade.ts:392` (also stored as `orderId` at `:441,467,488`) | (b) |
| 4.5 | `order_ref` (broker execution id) | one broker-side executed order | assigned by the broker once placed; `mas_trades.order_ref TEXT` (`src/data/schemaComponent/ormCatalogue.ts:307`); undefined until placed (`src/services/etrade.ts:476`) | (b) |
| 4.6 | `mas_trades.id` TEXT PK | one trade record | `mas_trades.id TEXT PRIMARY KEY` (`ormCatalogue.ts:307`); minting site NOT established in this survey (see gap G5) | (b) |
| 4.7 | `agent_native_ledger_rows.id` TEXT PK | one native-ledger row (D1) | `src/data/drizzleSchema.ts:855` | (b) |
| 4.8 | `agent_journal_accounts.id` / `agent_journal_entries.id` TEXT PK | one journal account / entry (D1) | `drizzleSchema.ts:803,810` | (b) |
| 4.9 | D1 commercial/payment tables, each `id TEXT PRIMARY KEY` | one row each: payment proofs, credit claims/redemptions, refunds, top-up drafts, runs-pack drafts, bundle purchases, CFPay channel purchases, paid submissions | `agent_payment_proof_redemptions`, `agent_credit_claims`, `agent_credit_redemptions`, `agent_refunds`, `agent_top_up_drafts`, `agent_runs_pack_drafts`, `agent_bundle_purchases`, `agent_cfpay_channel_purchases`, `agent_paid_submissions` (`drizzleSchema.ts`) | (b) |
| 4.10 | `proof_<uuid12>` | one agent-DID payment-authorization proof | `src/agents/did.ts:314,406` | (b) |

Cross-ref: the `txn` level short id (`txn:<local-id>`) is Area 1 (#1.17,
unmerged PR #5173); the transaction ROW ids above are this area. The D1
transaction aspect has NO transaction identity at all — see gap G2.

---

## Area 5 — Execution ids (21)

| # | Id | Identifies | Minted / defined | Class |
|---|----|-----------|------------------|-------|
| 5.1 | `job-stage:<runId>:<stageId>:<unitId>` | one stage execution (unit `-` when a stage has no units) | `stageExecutionId(runId, stageId, unitId?)`, `executionTreeIds.ts` [PR #5173]; the live format is the prefix of the CloudEvents id at 5.3 | (b) |
| 5.2 | `job-step:<runId>:<nodePath>:<stepIndex>:<shardKey>:<itemIndex>` | one journaled step invocation (the durability key for exactly-once execution) | `stepExecutionId(...)`, `executionTreeIds.ts` [PR #5173]; live format in `src/services/jobPipelineEngine.ts:3291` (`job-step:${ctx.runId}:${path || "root"}:${stepIndex}:${eff.shardKey ?? "-"}:${itemIndex ?? "-"}`) | (b) |
| 5.3 | `job-stage:<runId>:<stageId>:<unitId>:<action>:<at>:<suffix>` | one stage-action CloudEvents event | `jobStageActionEvent(input)`, `src/services/jobPipelineEvents.ts:155-162` (`id: job-stage:…:<action>:<at>:<suffix>`); SAME base format as 5.1 with action/at/suffix appended — one format, two roles (execution id vs event id), stated explicitly | (b) |
| 5.4 | `run:<runId>/<step>#<index>` | one trace-step instance, DERIVED (not stored) | `researchStepInstanceId(runId, shortId, index)`, `executionTreeIds.ts` [PR #5173]; index = position in `oodaTrace`/`stageTrace` | (b) |
| 5.5 | `mas_events.id` TEXT PK + `rowid` | one audit-chain event (hash-chained log) | `src/data/schemaComponent/ormCatalogue.ts:75` (`id TEXT PRIMARY KEY`); verification reads `ORDER BY rowid ASC` (`src/data/ormFacade.ts:151`); checkpointed window via `audit_chain_last_verification` (see 5.19) | (b) |
| 5.6 | `previous_event_hash` → `event_hash` | the audit-chain hash link (each event's hash covers the previous) | same table, `ormCatalogue.ts:75` | (b) |
| 5.7 | `mas_reports.id` TEXT PK + `run_id` + `generation_id` | one canonical report row (one served/stored report) | `src/data/schemaComponent/doCatalogue.ts:650-655` (`id TEXT PRIMARY KEY, run_id TEXT NOT NULL, …, generation_id TEXT`) | (b) |
| 5.8 | `mas_job_outcomes.id` TEXT PK | one job-outcome record (one job's outcome row) | `doCatalogue.ts:540-543` (`id TEXT PRIMARY KEY, kind, trigger, status, …`) | (b) |
| 5.9 | `mas_async_jobs.job_id` TEXT PK | one async-job ledger row (DO) | `doCatalogue.ts:293`; SAME minted uuid as Area 2 #2.3 and the MCP receipt jobId — one format, four roles (receipt jobId, DO row PK, D1 `agent_async_jobs.jobId`, `job_run_records.asyncJobId`), stated explicitly | (b) |
| 5.10 | `job_run_records.id` INTEGER AUTOINCREMENT | one D1 job-run record row | `src/data/drizzleSchema.ts` (`job_run_records`: `id: integer("id").primaryKey({ autoIncrement: true })`, `jobId`, `scheduleId`, `asyncJobId`) | (b) |
| 5.11 | `job_pipeline_instances.job_id` PK + `currentRunId` | one engine job instance (one job's durable instance + its current run) | `drizzleSchema.ts` (`job_pipeline_instances`: `jobId` PK, `currentRunId`, `runScheduleId`, `runAsyncJobId`) | (b/c) |
| 5.12 | `job_pipeline_definitions.job_id` PK | one engine job definition (D1 projection) | `drizzleSchema.ts` (`job_pipeline_definitions`) | (c) |
| 5.13 | `job_pipeline_artifacts.id` TEXT PK + `runId` | one engine job artifact (one artifact of one run) | `drizzleSchema.ts` (`job_pipeline_artifacts`: `id` PK, `runId`) | (b) |
| 5.14 | `job_analyzed/enriched/generated/delivered_datasets` | one persisted engine dataset per stage family (run-keyed) | `drizzleSchema.ts` (`job_analyzed_datasets`, `job_enriched_datasets`, `job_generated_datasets`, `job_delivery_datasets`) | (b) |
| 5.15 | `agent_chains.id` TEXT PK + `chainId` | one agent-composed chain (D1) | `drizzleSchema.ts` (`agent_chains`: `id` PK, `tenantId`, `workspaceId`, `chainId`) | (b) |
| 5.16 | `agent_chain_audit.id` TEXT PK + `chainId` | one agent-chain audit record (D1) | `drizzleSchema.ts` (`agent_chain_audit`) | (b) |
| 5.17 | `agent_trace_records.id` TEXT PK + `correlationId` / `causationId` | one trace record (D1) | `drizzleSchema.ts` (`agent_trace_records`) | (b) |
| 5.18 | `agent_audit_chain.id` TEXT PK | one D1 audit-chain row | `drizzleSchema.ts` (`agent_audit_chain`) | (b) |
| 5.19 | `audit_chain_last_verification` | the last-verified audit-chain checkpoint (a mas_settings KEY, not a row id) | `AUDIT_CHAIN_LAST_VERIFICATION_KEY`, `src/services/auditChainVerification.ts:58`; `mas_settings.key TEXT PRIMARY KEY` (`doCatalogue.ts`) | (b) |
| 5.20 | `generationId` — 4 formats | one report generation (one run's one generated output) | `options_research:<runId>` (`researchPipeline.ts:1062`); `options:<chainId>:<format>` (`optionsChainPipelineJobs.ts:679`); `goal-screen:<taskId>` (`goalScreenDispatch.ts:101`, `screeningRuntime.ts:387`); `discovery:<run.id>` (`scheduledTasks.ts:4390`); carried in `mas_reports.generation_id` | (b) |
| 5.21 | Stage vocabularies (static) | the addressable stage/step ids of each family | stock 13 runtime ids `plan, brokerStart, acquireUniverse, fetchQuotes, enrich, computeIndicatorsAndScores, applyFilters, rankAndGrade, detectStandouts, persistCanonicalResults, analysis-done, shapeReport, deliver` (`workflowCatalog.ts:175-189`); options/strategy 8 `plan, chainFetch, enrich, screen, risk, persistCanonicalResults, shapeReport, deliver` (`src/workflows/stageRuntimeIds.ts:101-110`; `STRATEGY_PIPELINE_STAGES` = the same list, `:136`); payment 14 `gate-check, record-coverage-required, record-quota-exhausted, consume-coverage, record-checkout, record-approval, record-expiry, record-rejection, confirm-paid, record-payment, record-native-ledger, record-usage, issue-failure-credit, start-screener` (`stageRuntimeIds.ts:20-34`); saga 5 `record-audit-saga-started, start-payment-leg, record-audit-payment-started, record-audit-screen-completed, compensate-failed-screen` (`:44-49`); trade-approval 2 `await-approval, settle-trade` (`:60`); catalog display stages 6 `feed, gather, analysis, store, serve, deliver` (`workflowCatalog.ts:192-197`); research 8 `PipelineStage` (see 1.22–1.29); OODA 4 (see 1.18–1.21) | (c) |

---

## Area 6 — Anything else that identifies a run or a transaction (12)

| # | Id | Identifies | Minted / defined | Class |
|---|----|-----------|------------------|-------|
| 6.1 | `unified_schedules.id` TEXT PK (+ `alarm_id`) | one scheduled task (one unified schedule) | `doCatalogue.ts:1031` (`id TEXT PRIMARY KEY, kind, state, …, alarm_id, …`); the TickerAgent ticker-push record lives here too (one `unified_schedules` row per push) | (b) |
| 6.2 | Goal-leg run ids — THREE spellings of one concept | one goal-screen leg run | `goal-screen:<taskId>` (`goalScreenDispatch.ts:100,143`, `screeningRuntime.ts:386`); `goal-screen:<idempotencyKey>:options` / `:stocks` (`src/services/goalDrivenScreen.ts:163,319`); `goalScreen:<idempotencyKey>` (`src/agents/screener-agent.ts:3129,3241`) — see gap G8 | (b) |
| 6.3 | `saga-<sanitized>` | one ThinkWorkflow saga instance (workflow instance id) | `sagaWorkflowInstanceId(sagaId)`, `src/workflows/sagaJourneyGate.ts:196-199` (sanitizes to `[A-Za-z0-9_-]`, truncates >100 chars); the sagaId it wraps is Area 2 #2.6 | (b) |
| 6.4 | Evaluation / track-record ids (group) | one adaptation audit / outcome / comparison-arm / strategy-weight record | `mas_adaptation_audit.id` TEXT PK, `mas_outcomes.id` TEXT PK + `recommendation_ref`, `mas_outcome_tracking.id` TEXT PK + `recommendation_ref` + `seq`, `mas_comparison_arm_outcomes.id` TEXT PK + `run_id` (`doCatalogue.ts`); `mas_strategy_weights_v2` keyed by `strategy` (no run id), `mas_strategy_reviews` / `mas_strategy_weight_versions` keyed by strategy+version | (b) |
| 6.5 | `session_id` | one session (the tenant/session scope of audit + transaction rows) | `mas_events.session_id` / `mas_transactions.session_id` (`ormCatalogue.ts:75,169`); session key is the user login (or `"default"`) — `src/agents/orchestrator/asyncJobs.ts` `ctx.sessionKey()` | (b) |
| 6.6 | Delivery identities (group) | one delivery (one run delivered under one identity) | scheduled `<trigger>:<tenant>:<universe>:<minute>` and manual `manual:<timestamp>:<universe>` (`scheduledDeliveryIdentity` / `manualDeliveryIdentity`, `src/services/deliveryIdentity.ts`); engine legs use `workflow:<jobId>` (`optionsChainPipelineJobs.ts:824`, `src/supra/supraflo/adapters/screenerPipelineJobs.ts:335`) | (b) |
| 6.7 | `<runId>::<destination>` | one delivery-suppression claim (one (run, destination) pair) | `deliverySuppressionKey(runId, destination)`, `src/supra/suprapub/core/suppression.ts` (via `src/services/deliverJobs.ts:965,973`); the delivery identity (6.6) is its left half | (b) |
| 6.8 | MCP job receipt `{ jobId, status: "queued", statusUrl: "/api/jobs/<jobId>" }` | one queued MCP call (the receipt, not the result) | `src/agents/orchestrator/asyncJobs.ts:440-443,560`; jobId is Area 2 #2.3 (same uuid) | (b) |
| 6.9 | Misc minted ids (group) | one bundle purchase / gate / retention row / free-access grant / bundle entitlement / referral-code rule / referral code / redemption / MCP call / command ref / observer event / RSI trial event / client strategy leg | `bp-<uuid>` (`src/agents/routes/agenticPayments.ts:2754`); `gate_<uuid8>` (`src/agents/routes/payments.ts:322`); `retention_<uuid8>` (`src/agents/routes/schedules.ts:1745`); `freeaccess-<uuid8>`, `bent-<uuid8>`, `coderule-<uuid8>`, `code-<uuid8>`, `red-<uuid8>` (`src/data/d1*Adapter.ts`); `call_<uuid8>` (`src/mcps/client/mcpClient.ts:54`); `ref_<uuid8>` (`src/mcps/openaimp/commands.ts:1377`); `evt_<uuid12>` (`src/patterns/observer.ts:35`); `trial_evt_<uuid8>` (`src/rsi/trialLedger.ts:208`); client strategy ids `<optionType>_<strike>_<side>_<time>_<rand>` and `STOCK_<side>_<qty>_<rand>` (`src/client/options/strategyDiscoveryEngine.ts:332`, `strategyLibrary.ts:58,88`) | (b) |
| 6.10 | Runs-pack ids (group) | one runs-pack draft / version / balance (paid-run packs, D1) | `agent_runs_pack_drafts.id` TEXT PK + `versionId`, `agent_runs_pack_versions`, `agent_runs_pack_balances` (`drizzleSchema.ts`) | (b) |
| 6.11 | `idempotencyKey` | one goal-leg invocation (caller-supplied; uuid fallback) | `src/services/goalDrivenScreen.ts:155,163,309,319,321` (`goal-screen:<idempotencyKey ?? crypto.randomUUID()>:options|:stocks`; also carried as `goalId`) | (b) |
| 6.12 | `agent_chains.chainId` TEXT NOT NULL | one agent-composed chain's chain id (D1) | `drizzleSchema.ts` (`agent_chains.chainId`); minting site NOT established in this survey (see gap G5) | (b) |

---

## Same format, two roles — stated explicitly (not double-counted)

1. **Bare `crypto.randomUUID()`** — the async-job id (2.3) IS the MCP receipt
   jobId (6.8) IS the DO row PK `mas_async_jobs.job_id` (5.9) IS the D1 row PK
   `agent_async_jobs.jobId` IS `job_run_records.asyncJobId`. One minted value,
   four roles.
2. **`pay_<uuid8>`** — the payment draft id (4.1) IS the `mas_transactions`
   row id. One minted value, two roles.
3. **`job-stage:<runId>:<stageId>:<unitId>`** — the stage execution id (5.1)
   IS the prefix of the CloudEvents stage-action event id (5.3).
4. **`goal-screen`** — the catalog family id (3.3) IS the prefix of the
   goal-leg run ids (6.2).
5. **Options/strategy stage list** — `STRATEGY_PIPELINE_STAGES` IS
   `OPTIONS_PIPELINE_STAGES`, the identical 8-item list (5.21).
6. **`run:<runId>/<step>#<index>`** (5.4) is the derived form of the
   per-step instance id discussed in Area 2 — listed once, in Area 5.
7. **`saga-<time36>-<rand6>`** (2.6, the sagaId) vs **`saga-<sanitized>`**
   (6.3, the workflow instance id) — two different shapes for the same saga.
8. **`txn`** (1.17, short id, PR #5173 only) vs the transaction ROW ids in
   Area 4 — level label vs row identity, different things.

---

## GAPS — runs or transactions with NO id (or an id problem)

- **G1 — No `mas_runs` table.** There is no central run table on main (zero
  hits for `mas_runs` in `src/`). Run records are scattered across
  `mas_job_outcomes` (5.8), `mas_reports.run_id` (5.7), D1 `job_run_records`
  (5.10), and the Workflow Runs projection (`src/supra/supraflo/core/workflowRuns.ts`).
  No single id names "the run" across all four.
- **G2 — The D1 transaction aspect has no transaction identity.** No
  `transactionId`/`txnId` exists in `src/aspects/transactionAspect.ts`;
  units are named only by backend kind. The `txn` level short id (1.17)
  exists only in unmerged PR #5173.
- **G3 — No evaluation id.** Zero hits for `evaluationId`/`evaluation_id`:
  the research evaluation artifact has no dedicated id; it is keyed by
  run/report only.
- **G4 — Per-step instance ids are derived, not stored.** `run:<runId>/
  <step>#<index>` (5.4) is computed from runId + step + index; no stored
  field exists (deliberate in PR #5173, follow-up proposed).
- **G5 — Minting sites not established in this survey:** `mas_trades.id`
  (4.6) and `agent_chains.chainId` (6.12). Both are TEXT keys whose
  minting call was not found by grep.
- **G6 — No single run-id authority.** The legacy run ids in Area 2
  (#2.8–2.27) are minted inline at each call site with no shared minter,
  so one logical run can carry several different ids at once (engine
  `run-…` + `screener:<timestamp>` + a `mas_reports` row id, etc.).
- **G7 — No id for the `analyze.ooda` step yet.** The step is not
  registered on main (#5118, PR #5143 open); the `ooda:` names (Area 1)
  are names, not an engine step id, until it lands.
- **G8 — Three spellings of the goal-screen run id.** `goal-screen:<…>`
  (6.2, hyphen), `goal_screen:<timestamp>:<goalKind>` (2.16, underscore),
  `goalScreen:<idempotencyKey>` (6.2, camelCase) — same concept, three
  formats, plus the family id `goal-screen` (3.3) as a fourth use of the
  string.
- **G9 — Two delivery-id schemes.** Legacy scheduled/manual delivery
  identities (6.6) vs engine `workflow:<jobId>` (6.6) — a delivery can be
  named two ways depending on which leg sent it.
- **G10 — The short-id system itself is not on main.** Everything in
  Area 1 lives only in PR #5173 (open, CI in flight). On main today there
  is no short-id system at all.
- **G11 — Proposed family ids unruled.** `tradscr` / `payrun` / `sagarun`
  (1.6–1.8) are proposed in the PR #5173 body only; the user has not ruled
  them yet.
- **G12 — `mas_goals` id prefix unverified.** The format is
  `<prefix>_<time>_<rand6>` (2.7) but the exact prefix argument was not
  verified in this survey.
