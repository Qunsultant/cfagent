---
type: survey
status: snapshot
domains: [platform]
capabilities: []
issue: null
adr: []
---

# Hosts & Surfaces Survey — Qunsultant/cfagent

Survey of the tree at `~/workspace/data-model/cfagent-main/` (fresh `main`, 2026-11-17). Read-only; nothing edited, branched, or filed.
Conventions: paths are repo-relative; `file:line` cites the tree surveyed. Anything not verified by direct read is marked **UNVERIFIED**.
The governed data path in this repo is the port/adapter layer under `src/data/` (415 files, `create*Ports.ts` factories built over a `SqlStorage` handle) plus the ORM in `src/orm/`; raw `ctx.storage.sql` / `sql.exec` with inline SQL is the bypass (see §7).

---

## 1. Durable Objects

### 1.1 Manifest — `wrangler.jsonc`

- Worker entry: `src/server.ts` (`wrangler.jsonc:4`, `"main": "src/server.ts"`); every bound DO class must be exported from the entrypoint (`src/server/exports.ts:1-11`), re-exported by `src/server.ts:67-85`.
- 14 DO bindings (`wrangler.jsonc:125-170`):

| Binding | Class | Migration (SQLite) |
|---|---|---|
| `ORCHESTRATOR_AGENT` | `OrchestratorAgent` | v9, tombstoned v14, renamed onto it v15 (`wrangler.jsonc:205-230`) |
| `OPTIONS_SCANNER_MCP` | `OptionsScannerMCP` | v2 (`wrangler.jsonc:191`) |
| `PAYMENTS_AGENT` | `PaymentsAgent` | v3 (`wrangler.jsonc:193`) |
| `SCHEDULED_AGENT` | `ScheduledAgent` | v3 |
| `SCREENER_AGENT` | `ScreenerAgent` | v4 (`wrangler.jsonc:195`) |
| `RESEARCH_AGENT` | `ResearchAgent` | v5 (`wrangler.jsonc:197`) |
| `SESSION_STORE` | `SessionStore` | v6 (`wrangler.jsonc:199`) |
| `REPORT_ASSET_AGENT` | `ReportAssetAgent` | v7 (`wrangler.jsonc:201`) |
| `TRADING_AGENT` | `TradingAgent` | v8 (`wrangler.jsonc:203`) |
| `BROWSER_AGENT` | `BrowserAgent` | v10 (`wrangler.jsonc:207`) |
| `SLACK_AGENT` | `SlackAgent` | v10 |
| `TICKER_AGENT` | `TickerAgent` | v11 (`wrangler.jsonc:209`) |
| `AI_SEARCH_AGENT` | `AiSearchAgent` | v12 (`wrangler.jsonc:212`) |
| `SANDBOX_AGENT` | `SandboxAgent` | v13 (`wrangler.jsonc:214`) |

- Migrations v1–v15 (`wrangler.jsonc:190-230`); v1 was `SearchAgent` (renamed to `OrchestratorAgent` in v15). No `new_sqlite_classes` after v13.
- 5 Cloudflare Workflows bound (`wrangler.jsonc:40-54`), each `concurrency.limit: 1`: `TRADE_WORKFLOW`/`TradingTradeWorkflow`, `SCREENER_WORKFLOW`/`ScreenerScreenWorkflow`, `PAYMENT_WORKFLOW`/`PaymentWorkflow`, `SAGA_WORKFLOW`/`CrossDomainSagaWorkflow`, `JOB_PIPELINE_WORKFLOW`/`JobPipelineWorkflow`. Exported from `src/server/exports.ts:74-83`.
- Other storage bindings: R2 `REPORTS_BUCKET` (bucket `screener`, `wrangler.jsonc:58`); D1 `AGENT_DB` (database `agentdb`, `wrangler.jsonc:61`); Vectorize `VECTOR_MEMORY` (`wrangler.jsonc:261-266`); AI Search namespace `AI_SEARCH` (`wrangler.jsonc:184-186`); Analytics Engine `OBSERVABILITY` (`wrangler.jsonc:75-77`); **no KV binding is declared** (`wrangler.jsonc:236-240` — sessions/credentials live in the SessionStore DO, report PDFs in R2; two account-side KV namespaces `AGENT_SESSIONS`/`SESSIONS` exist unbound and unused).
- Only one cron trigger is live, the hourly heartbeat watchdog (`wrangler.jsonc:269-272`); all duty crons are commented out (`wrangler.jsonc:262-268`).

### 1.2 Instance addressing (per-user vs shared)

- **Per-login `OrchestratorAgent`**: `server.ts` resolves `ORCHESTRATOR_AGENT.idFromName(userLogin)`; unattended work acts under `getServiceUserLogin`, fail-closed when unconfigured (`src/agents/registry.ts:390-392`). The instance name IS the session login (`src/agents/registry.ts:572`).
- **Shared/singleton instances**: `ScreenerAgent`/`ScheduledAgent` pipeline doors use `idFromName("default")` (`src/agents/orchestrator/asyncJobs.ts:787`, `src/agents/routes/dataProviders.ts:529`); `TickerAgent` single instance `"ticker"` (`src/agents/ticker-agent.ts:157`, exported `TICKER_INSTANCE_NAME`); `AiSearchAgent` service instance `"aisearch"` (`src/agents/routes/searchHub.ts:76,175,279`); `SessionStore` shared instance `idFromName("kv")` (`src/agents/routes/kvWipe.ts:6`, `src/agents/social/briefStore.ts:106`).
- **`ReportAssetAgent` per-login**: addressed via `reportAssetAgentName(userLogin, serviceUser)` (`src/agents/report-asset-agent.ts:224,251,271`).
- A2A addressing goes through namespaces generically (`src/a2a/index.ts:96`, `src/agents/orchestrator/meshDoors.ts:398`).

### 1.3 What data each DO owns (SQLite unless noted)

- **`OrchestratorAgent`** (`src/agents/orchestrator.ts:266`, `extends PortThink`). Owns the shared `mas_*` tables via `ensureOrchestratorTables` (`src/agents/orchestrator/tableSchema.ts:25-80`): `mas_messages`, `mas_events`, `mas_memory`, `mas_async_jobs` (via `ensureAsyncJobTables`, `src/agents/orchestrator/asyncJobs.ts:241-263`), `mas_referrals`, `mas_ads`, plus orchestrator-owned families via `createOrchestratorTablePorts` (`tableSchema.ts:45-76`): autopilot state, report confirmations (HITL payloads), screener presets, policy verdicts, and `mas_settings` via `createOrmPorts(sql).settings`. Builds `DatabaseORM(this.ctx.storage.sql)` (`src/agents/orchestrator.ts:994`), delivery-suppression store over `ensureTables()` (`src/agents/orchestrator.ts:748`), and `createStockCopilotActivityPort(this.ctx.storage.sql)` (`src/agents/orchestrator.ts:437`). Also the D1 run-ledger projection source: `reconcileRunLedgerProjection` / `projectQueuedRunLedger` project this instance's `mas_reports` and `mas_async_jobs` rows into D1 (`src/agents/orchestrator.ts:1029-1075`).
- **`ScreenerAgent`** (`src/agents/screener-agent.ts:631`). `DatabaseORM(this.ctx.storage.sql)` (`screener-agent.ts:724-732`); `ScreenerTaskLedger` (`screener-agent.ts:828`); provider configs via `bootstrapDataProviders` / `getProviderConfig` / `listProviderConfigs` over `ctx.storage.sql` (`screener-agent.ts:671-706`); owner login in KV-style `ctx.storage.put(OWNER_STORAGE_KEY, …)` (`screener-agent.ts:764-776`). Durable task record for a run: `screener-agent.ts:863`.
- **`ResearchAgent`** (`src/agents/research-agent.ts:173`). Ports via `createResearchStorePorts(this.ctx.storage.sql)` (`research-agent.ts:268`); `ResearchConfigService` + `ResearchTaskLedger` (`research-agent.ts:284-294`); latest report in KV `ctx.storage.get(LATEST_KEY)` (`research-agent.ts:684`); report PDFs via `putReportPdf(env, ctx.storage, …)` (`research-agent.ts:703-704`) — R2-backed through `src/services/reportBlobStore.ts`.
- **`ScheduledAgent`** (`src/agents/scheduled-agent.ts:477`). SQL schedules via `SqlUnifiedScheduleStore` (`scheduled-agent.ts:494-498`, adapter `src/data/doSqliteUnifiedScheduleAdapter.ts`); but goals/ticks/runs also live as KV arrays: `"goals"` (`scheduled-agent.ts:546-619`), `"tickHistory"` capped at 50 (`scheduled-agent.ts:653-660`), `"jobRunRecords"` capped (`scheduled-agent.ts:674-705`); goal-firing markers in `ctx.storage` (`scheduled-agent.ts:1864-1865`); stage events via `createScheduledAgentStageEventStore` (`scheduled-agent.ts:1130,1204`).
- **`TradingAgent`** (`src/agents/trading-agent.ts:912`). `DatabaseORM(this.ctx.storage.sql)` (`trading-agent.ts:1048`); tools built with `{ orm, storage: ctx.storage }` (`trading-agent.ts:960`); A2A dispatch with same pair (`trading-agent.ts:1402`).
- **`ReportAssetAgent`** (`src/agents/report-asset-agent.ts:80`). KV-only: `ctx.storage.put/get/list` (`report-asset-agent.ts:103-105,130-153`). No SQL handle use found in this file.
- **`PaymentsAgent`** (`src/agents/payments-agent.ts:73`). KV arrays: `payments` (`PAYMENTS_STORAGE_KEY`) + budget-guard state (`payments-agent.ts:344-346`); legacy arrays deleted after migration (`payments-agent.ts:375-376`). File header calls it a "SECOND payment ledger" (`payments-agent.ts:5`).
- **`SessionStore`** (`src/security/sessionStore.ts:135`, plain `DurableObject`, not an `Agent`). Single `kv_store` table via `DoSessionStoreAdapter(() => ctx.storage.sql, …)` (`sessionStore.ts:165-166`); constructor runs `ensureSchema()` (`sessionStore.ts:150`). Namespaces include sessions + E*TRADE tokens; the DO performs no authorization — reachable only via internal stub fetch (`sessionStore.ts:200-210` approx., list-restriction comment).
- **`SlackAgent`** (`src/agents/slackAgent.ts:85`): `DatabaseORM(this.ctx.storage.sql)` (`slackAgent.ts:135`) and `getStorageSql: () => this.ctx.storage.sql` (`slackAgent.ts:197`).
- **`OptionsScannerMCP`** (`src/mcps/scanner/cloudflareWalletsScanner.ts:49`, `extends McpAgent`). ORM over its own storage; header notes this DO "never ran" its own storage through the ORM and the constructor expects `ctx.storage.sql` (`cloudflareWalletsScanner.ts:261-262`) — read the comment before trusting its persistence.
- **`BrowserAgent`, `TickerAgent`, `AiSearchAgent`, `SandboxAgent`** (`src/agents/browserAgent.ts:83`, `src/agents/ticker-agent.ts:159`, `src/agents/aiSearchAgent.ts:74`, `src/agents/sandbox-agent.ts:119`): all `extends PortThink`; no SQL tables / durable stores verified in their class files in this survey — **UNVERIFIED** whether any of them persists state beyond the SDK's own storage.
- **D1 `AGENT_DB` catalogue**: ~100+ `agent_*` / `job_*` tables defined in `src/data/schemaComponent/d1Catalogue.ts` (e.g. `agent_reports` `:221`, `agent_async_jobs`, `job_pipeline_definitions`, `job_run_records`, `agent_audit_chain`, `agent_native_ledger_rows` — full list `d1Catalogue.ts:62-1018`). D1 is a shared cross-agent query projection; "DO storage stays authoritative for execution state" (`wrangler.jsonc:60-61`).

---

## 2. Agents (`src/agents/`)

All agent classes extend `PortThink` (Think → Agent SDK) unless noted. A2A surface registry: `src/agents/registry.ts:332-348` (orchestrator, search, tasks, memory, nlq on `OrchestratorAgent`; payments, trading, aisearch, screener, scheduled, research, report-asset, browser, slack, sandbox each on their own class).

| Agent class | File:line | DO host | Routes / tools | Stores read/written |
|---|---|---|---|---|
| `OrchestratorAgent` | `src/agents/orchestrator.ts:266` | `ORCHESTRATOR_AGENT` (per-login) | Chat turns, all `src/agents/routes/*` handlers via `routeRequest.ts` (§3), `/mcp` + `/api/chat` (`src/agents/routes/mcpChatNlq.ts:168`), mesh doors to all other agents (`src/agents/orchestrator/meshDoors.ts`) | Own SQLite: `mas_*` tables + ORM (§1.3); D1 projection source; R2 report blobs via `reportBlobStore` |
| `ScreenerAgent` | `src/agents/screener-agent.ts:631` | `SCREENER_AGENT` | `runScreen` + heartbeat (`screener-agent.ts:863,972`); E*TRADE service via ORM (`screener-agent.ts:2304,2981`) | Own SQLite ORM + task ledger + provider configs (§1.3) |
| `ResearchAgent` | `src/agents/research-agent.ts:173` | `RESEARCH_AGENT` | Research surface, report publish | Research ports, config/task ledger, KV latest report, R2 PDFs (§1.3) |
| `ReportAssetAgent` | `src/agents/report-asset-agent.ts:80` | `REPORT_ASSET_AGENT` (per-login) | `generateAsset` / `getAsset` (`report-asset-agent.ts:77-78`); `get_report_asset` / `list_report_assets` MCP tools | KV-only `ctx.storage` (§1.3) |
| `ScheduledAgent` | `src/agents/scheduled-agent.ts:477` | `SCHEDULED_AGENT` | Scheduled goals, cron firer, pipeline-door host for feed/enrich/analyze/generate/deliver/chain jobs (`src/agents/registry.ts:950`, batches G–L) | Unified schedule SQL store + KV goals/ticks/runs (§1.3) |
| `TradingAgent` | `src/agents/trading-agent.ts:912` | `TRADING_AGENT` | Trading tools (`buildTradingTools`, `trading-agent.ts:960`); approval workflow via `TradingTradeWorkflow` | Own SQLite ORM (§1.3) |
| `PaymentsAgent` | `src/agents/payments-agent.ts:73` | `PAYMENTS_AGENT` | Payment tools, budget guards | KV payments array (§1.3) |
| `OptionsScannerMCP` | `src/mcps/scanner/cloudflareWalletsScanner.ts:49` | `OPTIONS_SCANNER_MCP` | MCP scanner tools (McpAgent, not PortThink) | Own storage via ORM (§1.3) |
| `BrowserAgent` | `src/agents/browserAgent.ts:83` | `BROWSER_AGENT` | Browser tools (`browser_inspect_page`, `browser_screenshot`, `browser_capture_page`, …) via mesh door | UNVERIFIED durable store |
| `SlackAgent` | `src/agents/slackAgent.ts:85` | `SLACK_AGENT` | Slack dispatch tools | Own SQLite ORM (`slackAgent.ts:135`) |
| `TickerAgent` | `src/agents/ticker-agent.ts:159` | `TICKER_AGENT` (instance `"ticker"`) | Market-quotes WebSocket | UNVERIFIED durable store |
| `AiSearchAgent` | `src/agents/aiSearchAgent.ts:74` | `AI_SEARCH_AGENT` (instance `"aisearch"`) | `ai_search_agent_search`, `ai_search_financial_docs` MCP tools; AI Search namespace `screener-search` | AI Search index via `AI_SEARCH` namespace binding; UNVERIFIED local store |
| `SandboxAgent` | `src/agents/sandbox-agent.ts:119` | `SANDBOX_AGENT` | Sandbox commands, delegates to `ETradeSandboxService` | UNVERIFIED durable store |
| `SessionStore` | `src/security/sessionStore.ts:135` | `SESSION_STORE` (shared `"kv"`) | Internal KV fetch protocol only (not an Agent) | `kv_store` table (§1.3) |

- **No dedicated `OptionsCopilot` agent class exists.** Options-copilot control is the `options_copilot_stage_control` MCP tool over the mesh options stage-control door (`src/agents/orchestrator/meshOptionsStageControlDoor.ts`, `src/agents/registry.ts:950` batch M) and the `OptionsScannerMCP` DO above. Stock Copilot likewise has no agent class; it is a service + tools on the orchestrator (`src/services/stockCopilot*.ts`, `stock_copilot_*` tools, §4).
- `src/agents/socialAgent.ts` contains no agent class (no `export class` found) — **UNVERIFIED** whether a social agent is registered anywhere.
- Chat-turn reachability: the turn reaches `ScheduledAgent`, `PaymentsAgent`, `TradingAgent`, `ReportAssetAgent`, `BrowserAgent`, `SlackAgent` through typed mesh doors; `AiSearchAgent` is deliberately not in that family (`src/agents/registry.ts:950`).

---

## 3. HTTP APIs

### 3.1 Dispatch shape

- Worker entry `src/server.ts:89-277` (`handleFetch`) chains `src/server/routes/{core,auth,privacy,trading,messaging,scheduleWebhook,platform,queue}.ts` handlers (`src/server.ts:48-55`), then falls through to `handleCoreLateRoutes` (`src/server.ts:274-277`), which dispatches into the orchestrator's `routeRequest.ts`.
- `src/agents/orchestrator/routeRequest.ts:29-84` imports ~40 `handle*Routes` functions from `src/agents/routes/*` and dispatches by path; handlers receive a context carrying `getStorageSql()` / `getStorage()` (e.g. `src/agents/routes/mcpChatNlq.ts:220,408,416` builds ports from `ctx.getStorageSql()`).
- 81 files under `src/agents/routes/`; 62 `handle*Routes` exports found across them. Several files are helpers with no route handler (`brokerCodedError.ts`, `etradeBrokerBundle.ts`, `etradeBrokerModes.ts`, `etradeBrokerOrders.ts`, `etradeBrokerPortfolioRisk.ts`, `etradeBrokerPublish.ts`, `etradeBrokerScreen.ts`, `etradeOptionsScreen.ts`, `optionsRegenerate.ts`, `orderExecutionTerms.ts`, `orderPayloadHash.ts`, `paidStockScreenSeam.ts`, `copilotChannelProjection.ts`, `restToolBridge.ts`, `routeIdentity.ts`).

### 3.2 Route groups (handler → paths → store touched)

| Group (file) | Handler | Paths (examples) | Store / port |
|---|---|---|---|
| Chat/MCP/NLQ | `mcpChatNlq.ts:168` `handleMcpChatNlqRoutes` | `/api/chat`, `/api/mcp`, `/mcp` | Orchestrator SQL via `getStorageSql()`; MCP handler `src/mcps/openaimp/handler.ts:50` |
| Reports | `reports.ts:335` `handleReportsRoutes` | `/api/reports`, `/reports`, `/reports/replay`, `/reports/research/browse`, `/reports/semantic-search`, `/api/reports/list`, `/api/reports/seed-canonical` | `mas_reports` (canonical report ports, `src/services/scheduledReports.ts:118,158`); R2 blobs |
| Schedules | `schedules.ts:373` `handleSchedulesRoutes` | `/api/schedules`, `/schedules/*`, `/schedules/create`, `/schedules/callbacks`, `/schedules/feed-snapshot`, `/api/schedule/*` | Unified schedule store; `mas_reports` (raw SQL, §7) |
| Jobs | `jobStatus.ts:74`, `jobDefinitions.ts:94` | `/api/jobs/*`, `/api/jobs/history`, `/api/jobs/reconcile`, job definitions | `mas_async_jobs` via async-job ports; `job_pipeline_definitions` |
| Workflow runs | `workflowRuns.ts:615` | `/api/workflow-runs`, `/workflow-runs` | `job_run_records` / workflow-run ports (`src/supra/supraflo/core/workflowRuns.ts`) |
| Screener presets/research | `screenerPresets.ts:90`, `screenerResearch.ts:160`, `marketDataResearch.ts:131,260` | `/api/market-data/*`, `/api/market/quotes`, `/api/market-data/quotes`, screener preset + research paths | Orchestrator presets tables; `mas_promotions` (raw SQL, §7); market-data providers |
| Broker: E*TRADE | `etradeBroker.ts:173,811`, `etradeOptions.ts:167,257`, `etradeOptionsRuns.ts:33-157`, `etradeOptionsProfiles.ts:24-118` | `/etrade/*`, `/etrade/orders`, `/etrade/order/preview|execute`, `/etrade/options/*`, `/etrade/options/scans`, `/etrade/watchlists` | Orchestrator ORM (orders ledger `orm.trades`); options discovery ports (`createOptionsDiscoveryPorts`) |
| Broker: Alpaca | `alpaca.ts:98,208` | Alpaca trading + market-data paths | Alpaca API (external); no local order table verified |
| Broker: generic | `brokerOrders.ts:223`, `brokerReads.ts:126`, `brokerOptions.ts:56`, `brokerRisk.ts:96`, `brokerScreen.ts:48`, `brokerConnect.ts:119`, `brokerGate.ts:44`, `brokerLimits.ts:28` | Broker-neutral trading paths | Broker registry (`src/trading/brokerCatalog.ts`); Orchestrator ORM |
| Trading integrations | `tradingIntegrations.ts:204`, `autopilot.ts:77`, `stockCopilot.ts:223` | `/api/trading/*`, voice/slack/email approval paths, autopilot, copilot | Autopilot tables (orchestrator-table ports); copilot activity port |
| Payments / premium | `payments.ts:351`, `agenticPayments.ts:473`, `paymentAssuranceLive.ts:448`, `premium.ts:321` | `/api/payments/*`, `/api/assurance/payment-workflow/*`, `/api/premium/*` | `AGENT_DB` directly in places (§7); cfpay/native ledger ports |
| Audit / DLQ / telemetry | `audit.ts:153`, `sagaStatus.ts:320`, `dlq.ts:89`, `meter.ts:88` | `/api/audit`, `/api/traces`, `/api/telemetry/*`, DLQ paths | Audit ports; `agent_audit_chain` (D1); DLQ stores |
| Platform admin | `platformUsers.ts:239`, `platformTenants.ts:219`, `platformAccounts.ts:267`, `platformChannels.ts:149`, `adminTenantQueues.ts:233`, `serviceUser.ts:576`, `delegations.ts:264` | `/api/iaaa/*` (memberships, role-grants, delegations, policy-proposals), platform tenant/account paths | `agent_tenant_settings`, audit-policy ports; SessionStore via membership store |
| Knowledge / corpus / search | `knowledgeCorpus.ts:302`, `searchHub.ts:126`, `dataProviders.ts:785`, `enrichment.ts:149` | Corpus, AI Search hub, data-provider paths | Corpus ports; AI Search namespace; feed/enrich dataset ports |
| Saga | `sagaEntry.ts:276`, `sagaJourney.ts:49` | `/api/saga/start`, `/api/saga/journey-gates`, `/api/saga/journey-decision` | Saga workflow + journal ports |
| Misc | `maintenance.ts:267`, `memoryReset.ts:88`, `kvWipe.ts:294`, `schema.ts:40`, `orchestratorMigration.ts:460`, `dataLifecycle.ts:2442`, `cronDispatchRecord.ts:42`, `scheduledJobOutcome.ts:122`, `workspace.ts:30`, `copilotChannels.ts:251`, `brokerEnvironment.ts:128,144` | Maintenance, memory reset, KV wipe, schema dump, migration dump, lifecycle, workspace | Direct SQL in several (§7); SessionStore `"kv"` instance for wipe |
| Server-level | `src/server/routes/{core,auth,privacy,trading,messaging,scheduleWebhook,platform,queue}.ts` | `/`, `/index.html`, auth/me, privacy, trading webhooks, queue consumers, platform MCP/payments/browser | Per-module; queue batch → job-pipeline events handler → ScheduledAgent host (`wrangler.jsonc:142-144` comment) |

---

## 4. MCP

### 4.1 Registry

- Tool commands live in `src/mcps/openaimp/*.ts` (24 files: `commands.ts`, `meshDoorCommands.ts`, `feedJobCommands.ts`, `enrichJobCommands.ts`, `analyzeJobCommands.ts`, `generateJobCommands.ts`, `deliverJobCommands.ts`, `chainJobCommands.ts`, `goalChainCommands.ts`, `agentDbReadCommands.ts`, `etradeCommands.ts`, `publicCommands.ts`, `marketDataCommands.ts`, `agenticPaymentCommands.ts`, `jobStatusCommands.ts`, `jobStageControlCommands.ts`, `jobExecutionModeCommands.ts`, `cancelOrderCommands.ts`, `tradingLimitCommands.ts`, `webFetchCommands.ts`, `webSearchCommands.ts`, `cloudflareAgentCommands.ts`, `handler.ts`, `index.ts`).
- `src/mcps/openaimp/commands.ts:1749-1774` (and siblings) register ~142 command classes; 133 distinct `readonly name` values found across `src/mcps/`.
- HTTP serving: `/mcp` via `handleMcpChatNlqRoutes` (`src/agents/routes/mcpChatNlq.ts:168-220`; the #3635 fix threads the owning instance's SQL storage into the handler context, `mcpChatNlq.ts:215-220`) and `src/mcps/openaimp/handler.ts`.
- **Queueing rule**: a tool NOT in `SYNCHRONOUS_MCP_TOOLS` is wrapped into an async job (receipt `{ jobId, status: "queued", statusUrl: "/api/jobs/<id>" }`, `src/agents/orchestrator/asyncJobs.ts:440,560`) when a `submitJob` context exists — `src/agents/mcpAdapter.ts:71` and `src/mcps/openaimp/handler.ts:230`. The synchronous set is `src/supra/supraflo/core/asyncJobModes.ts:301-414` (`isSynchronousMcpTool`, `:416-418`); legacy `et*`/`ra*`/`de_*` broker prefixes are also treated sync. GET/HEAD are never queued (`asyncJobModes.ts:280-293`).

### 4.2 Tools by domain (data read/write)

**Screening (engine vs direct)**
- `run_stock_screen` — chat turn → mesh screen door → `ScreenerScreenWorkflow` run (`src/agents/orchestrator/meshScreenDoor.ts:525-608,736-748`; `src/workflows/screenerWorkflow.ts:392`). Engine path; writes workflow run + report. (NLQ port still has a direct-`ScreenerAgent` fallback for non-chat surfaces, `src/agents/registry.ts:1558`.)
- `run_options_strategy_screen` — mesh options-strategy door → `runOptionsStrategyAction`, an awaited inline scan; "the door carries no workflow/job" (`src/agents/registry.ts:1558`). Direct execution, no durable run record on this path.
- `paid_options_screener` (`src/mcps/openaimp/agenticPaymentCommands.ts:97`), `paid_market_research` (`:322`) — paid gates; **UNVERIFIED** whether either is queued (neither name appears in `SYNCHRONOUS_MCP_TOOLS`).
- `options_copilot_stage_control`, `stock_copilot_stage_control` — stage control, synchronous (`asyncJobModes.ts:301-414`).

**Jobs / pipeline (through the job pipeline engine)**
- `run_feed_job`, `run_enrich_job`, `run_analyze_job`, `run_generate_job`, `run_deliver_job`, `run_pipeline_chain` + `manage_*` / `get_*_status` / `list_*` / `set_*_schedule` families — all synchronous-listed, served over the ScheduledAgent pipeline door (`src/agents/registry.ts:950`, batches G–L); engine is `JobPipelineControl` (`src/services/jobPipelineEngine.ts:714`) hosted by `JobPipelineWorkflow` (`src/workflows/jobPipelineWorkflow.ts:357`); stage datasets persisted via `job_feed/enriched/analyzed/generated/delivery_datasets` ports (D1 catalogue names; linkage to the engine verified only via `readStagesFromPipelineStores`, `jobPipelineEngine.ts:701`).
- `get_async_job`, `list_async_jobs`, `get_job_status`, `get_job_stage_status`, `set_job_execution_mode`, `run_pipeline_chain`, `resume_pipeline_chain`, `manage_pipeline_chain`, `get_pipeline_chain_status`, `list_pipeline_chains`, `chain.run` — async-job ledger reads/writes (`mas_async_jobs`).
- `execute_nlq` — **not** in the synchronous set, so it is queued when `submitJob` is present (`src/agents/mcpAdapter.ts:71`); `goal.compile`, `goal.schedule`, `trigger_scheduled_goal`, `list_scheduled_goals` — goal/schedule writes.

**Trading (direct/inline, synchronous by design)**
- Alpaca: `alpaca_get_quote`, `alpaca_preview_order`, `alpaca_place_order`, `alpaca_execute_order`, `alpaca_orders`, `alpaca_positions`, `alpaca_account`, `alpaca_snapshot`, `alpaca_place/cancel_bracket_ladder`, `alpaca_cancel_order`, `alpaca_cancel_all`, `alpaca_cancel_ticker`, `alpaca_replace_order`, `alpaca_get_option_chain`, `execute_durable_twap`.
- E*TRADE: `etrade_get_quote`, `etrade_preview_order`, `etrade_execute_order`, `etrade_orders`, `etrade_get_positions`, `etrade_cancel_order`, `etrade_market_scan`, `etrade_account_discovery`, `etrade_auth_status`.
- Public.com: `public_get_quote`, `public_preview_order`, `public_place_order`, `public_orders`, `public_cancel_order`, `public_account`.
- Generic/approval: `propose_stock_trade`, `propose_options_trade`, `start_trade_approval`, `decide_trade_approval`, `get_trade_approval_status`, `get_trading_accounts`, `get_trading_positions`, `get_trading_quote`, `trading_limits`.
- All of the above are in `SYNCHRONOUS_MCP_TOOLS` (`asyncJobModes.ts:301-414`) — money paths execute inline, never queued (rationale comments `#3839`, `#4102` at `:383-410`). Order placement writes the draft ledger (`orm.trades`) + broker; validation via `get_async_job` / audit events, not via the tool result alone.

**Reports / knowledge**
- `get_report_asset`, `list_report_assets` (ReportAssetAgent KV); `knowledge_search`, `query_platform_knowledge`, `ai_search_agent_search`, `ai_search_financial_docs`; `list_database_tables`, `query_table_data` (direct table reads — see §7/§8); `get_audit_events`; `agentdb.{trace.get, chain.status, jobs.history, audit.history, reports.list}` (D1 reads, synchronous).
- `market_data_get_quote`, `market_data_company_fundamentals`, `market_data_historical_bars`, `market_data_research` (synchronous reads; Yahoo/NASDAQ feeds).

**Payments / misc**
- `draft_payment`, `confirm_payment_draft`, `get_payment_gateways`, `get_transactions`, `get_payments_overview`, `get_payment_budget`, `check_payment_budget`, `agentic_wallet_status`; `manage_categories`, `manage_referrals`, `manage_external_ads`, `get_revenue_summary`, `manage_session_memory`; `browser_*` (5), `web_fetch`, `web_search`, `run_sandbox_command`, `run_quant_backtest`, `think_trade_validation`, `dispatch_trading_webhook`, `slack_dispatch_transaction_snap`, `slack_send_pre_trade_approval` — all synchronous-listed (`asyncJobModes.ts:389-413`).

---

## 5. Services (`src/services/`, 294 files)

Selected major services; each row names what it reads/writes where verified.

| Service | File | Stores |
|---|---|---|
| `ScheduledTasksService` | `src/services/scheduledTasks.ts:693` (+ firer dispatch `:530-631`) | `platformDeps.sql` async-job ports (`:1334`); `AGENT_DB` workflow create (`:550`); messaging ports (`:1071`) |
| Chain pipeline jobs | `src/services/chainPipelineJobs.ts:100-442` (catalog, definitions, stage status) | Job-pipeline definition/instance ports; exact table **UNVERIFIED** (D1 `job_pipeline_definitions` exists in catalogue) |
| Scheduled reports | `src/services/scheduledReports.ts:118-175` | `mas_reports` table (`SCHEDULED_REPORTS_TABLE`, `:118`); canonical report ports (`:158`); R2 blobs via `reportBlobStore.ts` |
| Feed jobs | `src/services/feedJobs.ts:204` (`FeedJobRegistry`); Yahoo NASDAQ-100 jobs `:265-268` | Feed dataset ports; market-data providers |
| Job pipeline engine | `src/services/jobPipelineEngine.ts:714` (`JobPipelineControl`), `:3422` factory | Pipeline stores (`readStagesFromPipelineStores`, `:701`); step journal (`identityJobStepJournal`, `:216`); `job_run_records` |
| Stock Copilot | `src/services/stockCopilotStore.ts:32` (`StockCopilotPositionStore`); `stockCopilot*.ts` (activity, cadence, sessions, RSI mode, execution mode) | Copilot activity port over orchestrator SQL (`src/agents/orchestrator.ts:437`); position store (**UNVERIFIED** backing) |
| Market data | `src/services/feedSnapshotStore.ts`, `feedSnapshotProducer.ts`, `quoteCache.ts`, `publicData.ts`, `quoteSourceSetting.ts`, `feedProviderWiring.ts` | Feed snapshot store; quote cache; `quote_source_setting` (D1 catalogue) |
| Trading | `src/trading/brokerCatalog.ts`; `src/services/etrade*.ts`, `publicTrading.ts`, `bracketLadder.ts`, `tradingRunOutcome.ts`, `tradingWebhooks.ts` | Broker APIs; orchestrator ORM draft ledger; execution gates |
| Delivery | `src/services/screenerDeliveryConfig.ts`, `screeningDelivery.ts`, `screenerSlackDelivery.ts`, `deliveryIdentity.ts`, `screenDeliverySuppression.ts` | Delivery-suppression claims table (`createSqlDeliverySuppressionStore`, `src/agents/orchestrator.ts:748`); screener delivery config |
| Audit / ledger / projection | `src/services/auditGate.ts`, `unifiedLedger.ts`, `runLedgerProjectionHooks.ts`, `runLedgerProjectionPosting.ts`, `runLedgerReads.ts`, `runLedgerWorkflowRuns.ts`, `jobRunRecords.ts`, `jobRunRecordReads.ts`, `runDetails.ts`, `runSummaries.ts` | DO `mas_*` (authoritative) → D1 `agent_*` projection; `job_run_records` |
| Schedules | `src/services/scheduledReports.ts`, `scheduledTasks.ts`, `unifiedScheduleManagement.ts`, `scheduleSystems.ts`, `scheduleDedupe.ts`, `scheduleWatchdog.ts`, `consolidatedScheduling.ts`, `scheduleKinds.ts` | Unified schedule store + ScheduledAgent KV (§1.3) |
| Research | `src/services/researchPipeline.ts`, `researchTaskLedger.ts`, `researchTrackRecord.ts`, `researchConfig.ts`, `researchDiscovery.ts`, `researchGates.ts`, `researchEvaluationDatasets.ts` | Research ports (ResearchAgent SQL); track-record stores |
| Billing / payments | `src/services/cfpayLedger.ts`, `nativeMonetization.ts`, `billingService.ts`, `stripeBillingAdapter.ts`, `stripeCheckoutAdapter.ts`, `x402CheckoutAdapter.ts`, `agenticPayments.ts` | D1 native ledger (`agent_native_ledger_rows`); `AGENT_DB` in places (§7); Stripe/X402 externals |
| Data layer (ports) | `src/data/create*Ports.ts` (100+ factories) + `src/data/schemaComponent/d1Catalogue.ts` + `src/data/migrationRunner.ts:1466` (`_migrations`) | The governed path: one port family per table family over a `SqlStorage` or D1 handle |
| Messaging / queues | `src/messaging/createJobPipelineMessaging.ts`, `src/services/deliverJobs.ts`, `enrichJobs.ts`, `feedPipelineJobs.ts`, `generateJobs.ts`, `analyzeJobs.ts`, `shardJobs.ts`, `jobOutcomes.ts` | Queues `job-pipeline-events`, `screener-events`, `screener-events-delivery` (`wrangler.jsonc:120-144`); DLQs wired |

---

## 6. Products — NextGenTP surfaces (brief)

Single-page app (`src/client/`, 134 `.tsx` files); hub tabs observed as `?tab=` literals in client code: `screeners`, `equity-hub`, `options`, `chat`, `nlq`, `schedules`, `workflow-runs`, `workflow-catalog`, `data-hub`, `product-hub`, `billing`, `audit` / `audit-vault`, `security-hub`, `platform-admin`, `order`, `autopilot`, `payment-assurance`, `checkout`, `marketing-hub`.

- **Screeners / stock hub** (`MarketDataResearchHub` subtabs incl. screener, report, quoting, fundamentals, bars, snapshot, compare): displays screens + reports from `mas_reports`/R2; creates presets (`screenerPresets` routes), runs (workflow runs), patterns/presets catalogs.
- **Options hub**: options chains, scans, discovery runs, profiles, IV history — reads/writes options discovery ports + `etradeOptions*` routes.
- **Reports**: report list/replay/semantic search — `mas_reports` + R2 blobs; replay reads persisted data, no live re-fetch (per programme notes; **UNVERIFIED** in this survey).
- **Schedules / goals**: goal screens, scheduled firer, goal-chain — unified schedule store + ScheduledAgent KV (§1.3, §5).
- **Workflow runs / catalog**: `job_run_records` + stage vocabulary; `WorkflowCatalogPanel` at `?tab=workflow-catalog`.
- **Chat / Copilot**: chat turns via OrchestratorAgent; Stock Copilot status/control surfaces.
- **Data hub / platform admin / audit vault / billing**: D1 projections, audit chain, memberships/tenants, payments — admin surfaces over the §3 groups.
- Data flow matters more than UI here: every panel above reads through the §3 HTTP routes (or the §4 MCP tools in chat), none verified to touch storage directly from the client.

---

## 7. Bypasses — direct storage access outside ports/adapters

"Passing `ctx.storage.sql` into a `create*Ports` factory" is the governed path, not a bypass. These are the direct ones found (inline SQL / raw handle use / direct D1 `.prepare`):

1. **Migration/dump route reads whole tables**: `src/agents/routes/orchestratorMigration.ts:220` (`ctx.storage.sql.exec("SELECT name FROM sqlite_master …")`), `:227` (`SELECT * FROM ${name}` — dynamic table name), `:291` (further raw `exec`). A dump/migration surface, not a port.
2. **Schedule route dumps tables**: `src/agents/routes/schedules.ts:1762` (`sql.exec("SELECT body_r2_key FROM mas_reports …")`), `:1830` (`SELECT name FROM sqlite_master …`), `:1835` (`SELECT * FROM "${t.name}" LIMIT 5001` — whole-table dump).
3. **Maintenance route raw exec**: `src/agents/routes/maintenance.ts:111` (`(sql as { exec }).exec(…)`).
4. **Screener research raw SQL**: `src/agents/routes/screenerResearch.ts:1178` (`sql.exec(…)`) and `:1186` (`SELECT stage, COUNT(*) … FROM mas_promotions GROUP BY stage`).
5. **Options screen route — engine runs DDL directly**: `src/agents/routes/etradeOptionsScreen.ts:480` (comment: "the engine's SQL stores run DDL (sql.exec)").
6. **Direct D1 `.prepare` outside the catalogue/port layer**: `src/aspects/transactionAspect.ts:350` (`this.d1.prepare(query).bind(…)`); `src/data/schemaComponent/recreateRunner.ts:945` (`d1.prepare(sql).bind()`).
7. **Payments routes build stores straight from `AGENT_DB`**: `src/agents/routes/agenticPayments.ts:5087` ("the handler builds the store adapters straight from ctx.env.AGENT_DB"); same file `:831` notes an unbound `AGENT_DB` fails closed on money. `src/data/nativeLedgerPorts.ts:17` likewise notes the ledger is built "straight from env.AGENT_DB".
8. **KV-style direct storage instead of a SQL table** (durable but unqueryable / not in the catalogue): ScheduledAgent `"goals"` / `"tickHistory"` / `"jobRunRecords"` (`src/agents/scheduled-agent.ts:546-705`); PaymentsAgent `payments` array (`src/agents/payments-agent.ts:344-376`); ReportAssetAgent all state (`src/agents/report-asset-agent.ts:103-153`); ScreenerAgent owner key (`src/agents/screener-agent.ts:764-776`); ResearchAgent latest report (`src/agents/research-agent.ts:684`).
9. **Raw-SQL handle passing (borderline, noted not judged)**: `src/agents/routes/{etradeOptions,knowledgeCorpus,premium,tradingIntegrations}.ts` reference `ctx.storage.sql` directly (45 `storage.sql` occurrences across `src/agents/routes/` + `src/server/routes/`); most hand the handle to a port factory — each call site needs individual confirmation, **UNVERIFIED** per-site.
10. **Generic table-read MCP tools**: `list_database_tables` / `query_table_data` (`src/mcps/openaimp/commands.ts:1142,1165`) expose arbitrary table reads to MCP callers — a governed tool, but a bypass around per-entity ports by design.

---

## 8. Gaps noticed (evidence only; nothing filed)

1. **Two screen paths, one durable, one not.** `run_stock_screen` gets a `ScreenerScreenWorkflow` run; `run_options_strategy_screen` is an awaited inline scan with "no workflow/job" (`src/agents/registry.ts:1558`). Options strategy screens therefore have no run record, no stage control, no replay surface — while the options stage-control tool (`options_copilot_stage_control`) assumes a runId/stageId exists.
2. **NLQ still has a direct-`ScreenerAgent` fallback** while chat uses the mesh door with "NO direct-ScreenerAgent fallback" (`src/agents/registry.ts:1558`). Two entries to the same capability with different durability/governance.
3. **Reports have (at least) three read paths**: ORM/canonical ports (`src/services/scheduledReports.ts:158`), D1 `agent_reports` projection (`src/agents/orchestrator.ts:1029-1075`), and raw SQL in the schedules route (`src/agents/routes/schedules.ts:1762,1835`). No single read path verified.
4. **Schedules live in two stores**: SQL unified schedule store (`src/agents/scheduled-agent.ts:494-498`) AND KV `"goals"` array (`scheduled-agent.ts:546-619`). Which one a given surface reads was not traced per surface — **UNVERIFIED** per-surface.
5. **Two payment ledgers**: PaymentsAgent KV `payments` array, explicitly a "SECOND payment ledger" (`src/agents/payments-agent.ts:5`), vs the D1 native ledger `agent_native_ledger_rows` (`src/data/schemaComponent/d1Catalogue.ts:585`, `src/services/nativeMonetization.ts:157`). Reconciliation between them not verified.
6. **ReportAssetAgent has no queryable store**: KV-only (`src/agents/report-asset-agent.ts:103-153`); listing is `ctx.storage.list()` with no SQL, no D1 projection, no run-ledger entry found.
7. **Shared `"kv"` SessionStore instance is a multi-tenant blast radius**: one instance holds all sessions/tokens (`src/agents/routes/kvWipe.ts:6` — "wiping one affects all"); the DO itself does no authorization (`src/security/sessionStore.ts:197-198`).
8. **"KV" naming vs DO backing**: `createKvMembershipStore(sessionStore(…))` (`src/agents/orchestrator.ts:658`, `src/agents/scheduled-agent.ts:1719`) — the membership store is called KV but is backed by the SessionStore DO; no KV binding exists (`wrangler.jsonc:236-240`). Naming gap only, but it misdirects anyone tracing the data path.
9. **Queueing is an allowlist that must be maintained by hand.** Anything not in `SYNCHRONOUS_MCP_TOOLS` is queued (`src/agents/mcpAdapter.ts:71`, `src/mcps/openaimp/handler.ts:230`). Precedent: the five Public tools were missing and "a quote answered with a job receipt" until #4102 added them (`src/supra/supraflo/core/asyncJobModes.ts:404-410`); `paid_options_screener` / `paid_market_research` are not in the set — **UNVERIFIED** whether they queue today.
10. **AI Search MCP path is deliberately unconfigured**: `AI_SEARCH_MCP_ENDPOINT` is not set by owner decision (`wrangler.jsonc:299-303`) — the MCP surface for search exists in code but has no public endpoint.
11. **No duty crons**: all scheduled work depends on the ScheduledAgent + queue consumers, with only the hourly heartbeat cron live (`wrangler.jsonc:269-272`). If the queue consumer stalls, there is no cron backstop — **UNVERIFIED** whether a watchdog covers that (see `src/services/scheduleWatchdog.ts`, not read).
12. **D1 is a second authority with best-effort sync**: projection is a one-off reconcile (`POST /api/ops/run-ledger-reconcile`, `src/agents/orchestrator.ts:1029-1050`, "never auto-run") plus queue-carried claims; a missed queue message leaves D1 stale with no verified alert — **UNVERIFIED** whether DLQ/retry covers the projection path.
13. **Four agents with no verified durable store**: `BrowserAgent`, `TickerAgent`, `AiSearchAgent`, `SandboxAgent` (§2) — either they are genuinely stateless (plausible) or their state lives somewhere not found in this pass; **UNVERIFIED**.
14. **`OptionsScannerMCP` persistence is doubtful by its own comment** (`src/mcps/scanner/cloudflareWalletsScanner.ts:261-262` — "this DO never ran [its] own storage through the ORM"); its scan results' durability is **UNVERIFIED**.
15. **Direct table-read MCP tools** (`list_database_tables`, `query_table_data`, §7.10) bypass per-entity authorization/governance — whether they are permission-gated was not verified in this pass (**UNVERIFIED**).

## Counts (for scale)

- DO bindings: 14; workflow bindings: 5; `src/agents/routes/` files: 81; `src/services/` files: 294; `src/data/` files: 415; client `.tsx` files: 134; MCP command registrations: ~142 classes / 133 distinct tool names; D1 catalogue tables: 100+ (`src/data/schemaComponent/d1Catalogue.ts`).
