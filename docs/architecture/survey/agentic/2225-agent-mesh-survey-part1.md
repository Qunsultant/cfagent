---
type: survey
status: snapshot
domains: [agentic]
capabilities: [SupraRSI]
issue: "#2225"
adr: []
---

## Programme handover (user directive, 2026-10-29)

The AgenticMesh programme moves to the **CAIO lane** for now. CDO-mha7 returns to its earlier programmes (#2223, #1169). The survey below is CDO's completed deliverable and the programme's evidence base; the summary is at comment 6489909796, and the repo filing under `docs/architecture/survey/` remains a programme acceptance item for the owning lane.

---

# MESH SURVEY — FULL TEXT (part 1 of 2)

# SURVEY — #2225: Agent Mesh (chat-connected fleet, SDK conformance, channels, tools, RSI substrate, identities)

Base: main `a71fca57c78d54996191b893ed4c212fc3dc1bbd` (the #2215 merge). Read-only survey; every claim carries file/line evidence from that tree. Read worktree: `~/workspace/wa2a/wt-mesh`.

Scope note: #2223 slice 1 (A2A foundation + OrchestratorAgent `handleA2A`) is IN FLIGHT in a separate worktree and is **not** in this tree. Every A2A cell below is stated **as of main**: only `trading` dispatches end-to-end; the other names fail as recorded in the #2223 survey (§0 of `~/workspace/wa2a/SURVEY.md`). Where a fact is Cloudflare platform/documented behaviour rather than repo evidence, it is marked **[platform docs]**.

## Headline findings

1. **The chat turn's tool set is the MCP command set, not the MAS tools.** `createMAS` has exactly one production caller — the SearchHub route (`src/agents/routes/searchHub.ts:110`) — so `draftPayment`/`confirmDraft`/`searchKnowledge` (MAS) are route-surface tools, not chat-turn tools. The turn executes through `createAgentMcpTools` (`src/agents/mcpAdapter.ts:76`) via `createTurnTools` (`src/agents/orchestrator/chatTurnHelpers.ts`). (§1, §6.7)
2. **No agent uses the SDK state API.** `grep -rn "setState" src/agents/ src/actors/` returns zero hits. All state is `ctx.storage` KV/SQLite, in several agents behind the actor port's state facet, which is itself a `ctx.storage` passthrough (`src/actors/thinkAdapter.ts:7-9`, `:319-322`).
3. **`durableFibers` is not durable and not the Think/SDK fiber primitive.** It is a home-grown service whose live records sit in an in-memory `Map`; checkpoints are written to an events table but never read back, and the `onFiberRecovered` hook its header advertises does not exist (the only occurrence of the string in `src/` is the header comment itself). (§2h, §6.1)
4. **The DID "attestation" is an unkeyed hash, not a signature.** `createDidAttestation`'s signature is a bare SHA-256 of the payload (`src/agents/did.ts:236`); the sync variant's is a 32-bit string hash (`did.ts:289`). There is no key material and no verify function anywhere in `did.ts`. G14's "existing attestation pattern" is a labelling pattern (proposer/authorizer/executor DID triple), not a proof. (§2-identity, §6.2)
5. **PaymentWorkflow's own header is stale**: it claims "No route calls this workflow yet by default" (`src/workflows/paymentWorkflow.ts:28-34`), but four route/service call sites start it today (behind the default-OFF monetization flag). It also never consults PaymentsAgent (zero `PAYMENTS_AGENT` references in the workflow or its flow) — G5's budget-check-first is new wiring, not an extension of an existing call. (§3, §6.3)
6. **The QA self-healing loop is half external, half dormant.** The in-worker filing function `handleQAFailure` (`src/qa/self-healing.ts:56`) has **no caller anywhere** in `src/`, `scripts/`, or `tests/`; production issue filing is done by the external `scripts/qa/smoke/qa-smoke.mjs` (GitHub API at `:169`), and the worker's live half is the investigation route `POST /api/qa/investigate` (`src/server.ts:869`). (§9)
7. **The G0 rename has a migration collision the issue does not mention**: `OrchestratorAgent` is already a registered DO class (migration v9, `wrangler.jsonc`) with its own namespace. A `renamed_classes` migration `SearchAgent → OrchestratorAgent` targets an already-existing class name. (§5)
8. **Synthetic identities are a family, not two cases**: beyond `runDiscovery`'s `"default"` and SlackAgent's `"slack_agent_master"`, the survey finds the orchestrator's own research-stub `"default"` (`orchestrator.ts:593`), seven more `"default"` propagations inside ResearchAgent, PaymentsAgent's caller-attribution default `agentId ?? "orchestrator"` (`payments-agent.ts:96`), DID derivations that render empty logins as `"anonymous"` (`did.ts:100`, `:118`), a literal `tenantId: "default"` in ScreenerAgent goal-screen paths, an audit actor literal `"system"` in ScheduledAgent, and the NLQ webhook's synthetic `nlq_webhook` login. (§2-identity(d))

---

## §1 Chat-reachability map

The chat tab connects to the user's per-login OrchestratorAgent instance (`useAgent({ agent: "SearchAgent", name: user.login })`, `src/client/chat/AgentChatTabContent.tsx:50`; server seam `routeAgentRequest`, `src/server.ts:465`, session-gated at `:466-481`). Inside a turn, `portBeforeTurn` (`orchestrator.ts:1719+`) runs the Judge route and any auto-research pre-dispatch; the model's tools come from `getTools()` (`orchestrator.ts:1651`) → `createTurnTools` → the MCP command set (`mcpAdapter.ts:76`) plus the NLQ facade (`src/patterns/facade.ts:40`). Long work leaves the turn as **async jobs** (`mas_async_jobs`; `submitAsyncJob` wired at `orchestrator.ts:524`, `:541`, `:909`), recovered in `onStart` (`orchestrator.ts:671`). No chat-turn path starts any workflow.

| Capability | Path from the chat turn today | Executor | Mark |
|---|---|---|---|
| Research (options research) | Judge/auto-research pre-dispatch → `researchPublish` dispatch: `runAgentTool(ResearchAgent, …)` (`src/agents/orchestrator/researchPublish.ts:208`, port wired `orchestrator.ts:552`), direct-pipeline fallback reading `agent.getLatest()` (`researchPublish.ts:218`) | ResearchAgent (cross-agent) | **WIRED-AGENT** |
| Research (goal discovery) | Same dispatch; ResearchAgent turn tool `run_goal_discovery` → `runDiscovery` (`research-agent.ts:179+`, `:524`) | ResearchAgent | **WIRED-AGENT** |
| Stock screen | NLQ execution → NLQ stock-screen port (`src/agents/orchestrator/nlqPorts.ts:69-94`) → `ctx.getScreenerAgent(userLogin).runScreen(...)` — the stub helper at `orchestrator.ts:567-568` | ScreenerAgent via typed stub | **WIRED-AGENT** (direct call, **not** the workflow — §3) |
| Options screen (free) | NLQ options leg → `executeNLQQueryAsync` (`src/agents/nlq/execution.ts:2252`) → options strategy execution (`src/agents/nlqOptionsStrategy.ts`) over `UnifiedOptionsService` with platform deps, in the orchestrator instance | Services in-process | **IN-PROCESS** (no options workflow class exists) |
| Options screen (premium, chat) | NLQ paid leg: executes the scan in-process and records a **simulated** receipt — `status: "simulated"`, "no payment was collected or verified" (`execution.ts:2040-2052`, summary at `:2060`) | Services in-process | **IN-PROCESS, simulated payment** — not the x402 route path, not PaymentWorkflow (§6, G3) |
| Options screen (premium, REST) | Premium route constructs `UnifiedOptionsService` with platform deps + `callerTier: "premium"`; unpaid → 402, zero captures (E5b, #1206) | Services in-process (route, not turn) | **IN-PROCESS** (route door only) |
| Scheduled goals (user catalogue) | Chat turn has **no** path to ScheduledAgent. Goals are managed via worker routes → `SCHEDULED_AGENT` "default" stub (`server.ts:1020-1045`, `:1534`, `:3756-3757`) and fired by the worker cron (§4) | ScheduledAgent (route/cron doors only) | **UNREACHABLE from chat** |
| Scheduling (ad-hoc / NLQ "schedule this") | NLQ scheduling port (`nlqPorts.ts:47-52`) → the orchestrator's **own** SDK `schedule`/`scheduleEvery` (ports at `orchestrator.ts:419`, `:447-449`, `:466`); schedule routes (`src/agents/routes/schedules.ts:217`, `:566`) likewise operate on the orchestrator instance + `ScheduledTasksService` (`orchestrator.ts:909`) | OrchestratorAgent self-scheduling | **IN-PROCESS** (self) |
| Payments draft / confirm | Chat turn tools: MCP `draft_payment` (`src/mcp/commands.ts:506`) / `confirm_payment_draft` (`commands.ts:648`) execute the gateway flow in-process on the orchestrator instance (DID attestation at `commands.ts:575`). The MAS equivalents (`mas.ts:152`, `:250`) are **not** turn tools — MAS is constructed only by the SearchHub route (`searchHub.ts:110`) | Services in-process | **IN-PROCESS** |
| Payments (x402 paid request) | `PaymentsAgent.processPaidRequest` has no chat path; its only production caller family is ScheduledAgent's budget check for `budgetCheck` (not process) — `processPaidRequest` itself has **no production caller** (payments-agent.ts header `:17-19`) | PaymentsAgent | **UNREACHABLE** |
| Trading actions (preview/execute) | MCP `etrade_preview_order` (`src/mcp/etradeCommands.ts:199`; broker preview `:241`, local `:298`) and `etrade_execute_order` (`:347`; `placeOrderRemote` `:401`) execute `ETradeService` in-process in the orchestrator, HITL via the conversation. `execute_durable_twap` is preview-only (`cloudflareAgentCommands.ts:272-361`) | Services in-process | **IN-PROCESS** |
| TradingAgent proposals / approval workflow | TradingAgent's services (`trade_stock` etc., `trading-agent.ts:291`) and its approval door (`startTradeApproval` `:1158`, `decideTradeApproval` `:1196`) have **no caller in `src/`** — the only callers of the approval door are tests (`tests/trading_trade_workflow.test.ts:152-159`). Nothing resolves a `TRADING_AGENT` stub by name; the A2A dispatcher resolves it only dynamically via the catalog binding string (`src/a2a/index.ts:59-62`) | TradingAgent | **UNREACHABLE from chat** |
| Report generation / assets | NLQ/async-job report pipeline (`src/services/unifiedReportPipeline.ts`) runs in-process; its PDF step calls `generatePdfAsset` (`unifiedReportPipeline.ts:161`) → caller-side helper resolving the `REPORT_ASSET_AGENT` stub (`report-asset-agent.ts:129`) | ReportAssetAgent (via pipeline service) | **WIRED-AGENT** (indirect, service-mediated) |
| Browser snaps (inspect/screenshot) | MCP `browser_inspect_page` / `browser_screenshot` (`cloudflareAgentCommands.ts:32`, `:59`) construct `ETradeBrowserService` directly (`:51`, `:76`) | Service in-process | **IN-PROCESS** (BrowserAgent class bypassed) |
| Browser snaps (transaction snap to Slack) | `BrowserAgent.sendTransactionSnapToSlack` is reached only via BrowserAgent's own `onRequest` when the class is constructed in-process with a borrowed ctx (`src/agents/routes/tradingIntegrations.ts:302`; `slackAgent.ts:77`) | BrowserAgent (in-process construction, not a DO call) | **IN-PROCESS** (class used as a library) |
| Slack sends | Pre-trade approval tickets: NLQ execution (`nlq/execution.ts:686`) and broker-order routes (`routes/etradeBrokerOrders.ts:151`) call `ETradeSlackTradingService.sendPreTradeApprovalTicket` (`src/trading/slack/agent.ts:1589`) — the service, not SlackAgent. SlackAgent the DO has no production caller | Service in-process | **IN-PROCESS** (SlackAgent class bypassed) |
| AI search | Three live surfaces, none an agent: (1) turn tool `searchKnowledge` is an alias of MCP `knowledge_search` (`mcpAdapter.ts:86-87`) → `searchPlatformKnowledge` hardcoded corpus (`commands.ts:421`, `:358`); (2) MCP `ai_search_financial_docs` (`cloudflareAgentCommands.ts:237`) → `ETradeAISearchService` REST; (3) MAS `searchKnowledge` (`mas.ts:26`) — route-only via SearchHub `POST /search/mas` (`searchHub.ts:110-122`) and `POST /search/agent` / `/search/knowledge` | Services in-process / route | **IN-PROCESS** |
| NLQ | Turn-integrated: Judge route + `planNLQ`/`executeNLQQueryAsync` (`facade.ts:40`; async-job path `orchestrator/asyncJobs.ts:1027-1035`; error fallback `chatErrorFallback.ts:58`) | Orchestrator in-process | **IN-PROCESS** |
| Workflow starts (any) | None from the turn. ScreenerScreenWorkflow starts come from synchronous screen **routes** (opt-in `async` flag, `src/workflows/screenerWorkflowRoutes.ts:46-60`) and scheduled/goal services; PaymentWorkflow from orchestrator-mounted routes (§3); TradingTradeWorkflow from nobody | — | **UNREACHABLE from chat** |

---

## §2 Per-agent conformance matrix

Fleet facts applying to every PortThink agent (evidence once, cited per agent as "fleet"):

- **Base**: every agent class extends `PortThink` (`src/actors/thinkAdapter.ts:121`), which extends `Think` from `@cloudflare/think`, which extends the Agents SDK `Agent`. PortThink defines exactly three lifecycle overrides — `beforeTurn`, `onChatResponse`, `onChatError` (`thinkAdapter.ts:150-197`) — translating to the class's `portHooks` object. It defines **no** `onConnect`/`onMessage`/`onStart`; WebSocket handling is the SDK base's, reached via `routeAgentRequest` (`server.ts:465`, session-gated `:466-481`). A repo-wide grep finds **zero `onConnect` occurrences in `src/`**.
- **State facet**: the port's state/schedule/session facets for Think agents are the cf adapter's, reused verbatim (`thinkAdapter.ts:319-322`): state = `ctx.storage` passthrough, schedule = SDK scheduler delegation (`src/actors/cfAgentsAdapter.ts:47-56`), session = flat `ActorSessionStore` over `ctx.storage` (one key per message + id index, `src/actors/actorSessionStore.ts:41-46`). **The SDK state API (`setState`/`this.state`) is used by no agent** — `grep -rn "setState" src/agents/ src/actors/` is empty; the only `this.state` hits in `src/` are an in-memory circuit breaker and a think-harness provider, neither an agent.
- **Dual session stores** (orchestrator/research/trading, the turn-capable agents): Think's own tree session (branching/compaction/FTS) and the port's flat transcript are separate stores in the same DO; a turn writes to both (`thinkAdapter.ts:72-79`). Tree operations have no port equivalent.
- **Lifecycle precondition**: native RPC bypasses the lifecycle startup that fetch/alarm/WebSocket entry points run; the Think turn path boots it explicitly (`lifecycle.start()`, `thinkAdapter.ts:204-230`). Only OrchestratorAgent defines `onStart` (`grep -rn "async onStart" src/agents/` → one hit, `orchestrator.ts:667`).
- **Fibers (fleet)**: no agent imports or uses any Think/SDK fiber primitive. The only fiber surface in the repo is the home-grown `ETradeDurableFiberService` (§2h detail under OrchestratorAgent, its sole consumer's home).

### 2.1 OrchestratorAgent — `src/agents/orchestrator.ts:200` (extends PortThink)

- **(a) Identity**: instances are per-login (`env.SEARCH_AGENT.idFromName(userLogin)`, `server.ts:341` and many more) plus fixed addresses: `SHARED_ORCHESTRATOR_INSTANCE = "default_trader"` (`src/security/serviceIdentity.ts:62` — documented there as an ADDRESS, "never an identity", `:52-61`), `PREMIUM_GATEWAY_INSTANCE`, `"system_webhook_receiver"` (`server.ts:2877`), `INBOUND_EMAIL_ORCHESTRATOR_INSTANCE` (= the shared instance, `src/trading/email/agent.ts:1058`), `` `slack_<teamId>` `` (`server.ts:3222`). Unattended work acts under the configured service identity (`getServiceUserLogin(env)`, `serviceIdentity.ts:45-48`; `SERVICE_USER_LOGIN = "svc-background"` in `wrangler.jsonc` vars), fail-closed when unconfigured.
- **(b) State**: instance-local SQLite via `this.ctx.storage.sql` — the `mas_*` tables (`mas_messages`/`mas_events`/`mas_memory`/`mas_transactions`/… ensured at `orchestrator.ts:1039-1229`) plus `ctx.storage` KV for execution context/slots (`:902-909`). No SDK state API (fleet).
- **(c) Connections**: the fleet's one real chat surface — `routeAgentRequest` + client `useAgent` (§1). Also serves DO `fetch` forwards (its mounted routes, `onRequest` at `:1968`) from server.ts and other instances.
- **(d) Scheduling**: heavy SDK self-scheduling — port schedule facets at `:419`, `:447-449`, `:466`, `:2400`, `:2447`, `:2559-2560`; a recurring stale-sweep armed with `scheduleEvery` (`:824`); NLQ-created schedules ride the same machinery (§4).
- **(e) Recovery**: the fleet's only `onStart` (`:667`): `ensureTables()`, `recoverQueuedAsyncJobs()` (queued async jobs are rescheduled), legacy schedule reconciliation, stale-task sweep arming — all best-effort with logged failures. State itself is durable SQLite, so eviction loses only in-flight turn state.
- **(f) Sessions**: both stores (fleet dual-store note): port transcript via `getActorSession()` (`:258`) over `ActorSessionStore`; Think tree session for direct WS turns; plus the `mas_messages` SQL record (`:1589`) as the durable message log (nightly retention cron, `wrangler.jsonc` triggers).
- **(g) Routing**: binding `SEARCH_AGENT` (class_name `SearchAgent`, the export alias — §5) + `ORCHESTRATOR_AGENT` (class_name `OrchestratorAgent`, the #1387 sub-agent root); routeAgentRequest name `search-agent` (client string `"SearchAgent"`); A2A names orchestrator/search/tasks/memory/nlq all resolve to this class's namespace (only via catalog → `SEARCH_AGENT`; as of main, dispatch fails at the missing `handleA2A`, §0 note); RPC stubs resolved by server.ts and other agents throughout.
- **(h) Fibers**: home of the sole `durableFibers` consumer — the MCP `execute_durable_twap` command constructs `ETradeDurableFiberService` per call (`cloudflareAgentCommands.ts:330`). The service (`src/services/durableFibers.ts`, 237 lines) is **not** the SDK/Think fiber primitive: no import from `@cloudflare/think` or `agents` (imports are `../types`, `../orm`, `../agents/did`, `:14-16`). Its semantics: live records in an in-memory `Map` (`:18`); `runFiber` (`:85-131`) records FIBER_STARTED/FIBER_CHECKPOINT events into the ORM events table (`:104-114`, `:146-155`) but **nothing ever reads them back**; `getFiberStatus` reads only the Map (`:232-234`); a fiber interrupted by eviction is never resumed — the header's advertised `onFiberRecovered` hook (`:9`) exists nowhere else in `src/` (grep: the header line is the only hit). `keepAlive` (`:47-68`) is a 30 s `setInterval` whose callback is an empty comment — it performs no storage/alarm work.
- **IDENTITY**: *Acts as* the session user (per-login instance) or, for session-less entry points, under `getServiceUserLogin` with the shared instance as address only. *Attestation produced*: every DID attestation in the codebase names `executorDid = AGENT_DIDS.ORCHESTRATOR` (hardcoded, `did.ts:203`, `:258`); MAS drafts carry proposer `did:agent:openaimp:payments` / authorizer = the user's DID (`mas.ts:167-176`). *Attribution*: `mas_*` rows carry `session_id = sessionKey()` where `sessionKey()` returns the opaque DO id string (`:1284-1286`) — an address-shaped value doing attribution duty; the #932 draft-owner registry stores that same sessionKey as the draft's owner identity (`src/payments/draftOwners.ts` header). *Mesh credential received*: none — internal stub calls are unauthenticated DO RPC; external A2A callers present the single shared `A2A_API_TOKEN` (§2-identity(c) fleet note). *Synthetic/fallback identities*: its research-stub helper defaults a missing login to `"default"` — `const login = userLogin || "default"` (`:593`), resolving instance `research:default`.

### 2.2 ResearchAgent — `src/agents/research-agent.ts:132` (extends PortThink)

- **(a) Identity**: instances `` `research:<login>` `` (`orchestrator.ts:594`; `server.ts:1841`). Identity comes from the REQUEST (`ResearchRunRequest.userLogin`, `:73-78`), not the instance name.
- **(b) State**: instance-local — `ctx.storage` keys `research:latest` (`:67`), `research:history` (`:70`), SQLite via `ctx.storage.sql` (`:219`, `:228`), report PDFs via `putReportPdf` into instance storage/R2 (`:649`).
- **(c) Connections**: no direct client; reachable via the orchestrator's `runAgentTool` dispatch (a Think turn is driven on it remotely) and via direct stub RPC. Its `portHooks` are set in the constructor (`:161-172`) to identity pass-throughs of its own `getModel`/`getSystemPrompt`/`getTools`, with a no-op `onChatResponse`.
- **(d) Scheduling**: none of its own — no `this.schedule`/`scheduleEvery` hits in the file. Its daily run is fired by the worker cron forwarding to the **orchestrator** (`server.ts` scheduled() → `/research/scheduled-tick`), guarded by `researchScheduleGuard` state in the orchestrator's `mas_settings`.
- **(e) Recovery**: no `onStart`; state is read-through from storage on each call (`getLatest` returns null honestly, `:630`), so eviction loses nothing durable; an interrupted run leaves no resumable record beyond the task ledger rows it wrote.
- **(f) Sessions**: turn-capable (hooks set) but non-chat: turns are dispatched by the orchestrator; any transcript lives in the flat port session store of its own instance (fleet facet). No user-facing session continuity.
- **(g) Routing**: binding `RESEARCH_AGENT`; no routeAgentRequest client; no A2A name as of main (a #2223 addition); stub callers: orchestrator (`:591`), server.ts (`:1841`).
- **(h) Fibers**: none.
- **IDENTITY**: *Acts as* the `userLogin` carried in each request. *Attestation*: produces none (an `AGENT_DIDS.RESEARCH` string exists in `did.ts:47` but the class never calls `createDidAttestation` — grep for its callers returns mas/orchestrator/commands/facade only). *Mesh credential received*: none (stub RPC only). *Synthetic/fallback identities* — the fleet's worst cluster: `runResearch` defaults `req.userLogin || "default"` (`:433`), `runDiscovery` the same (`:527-529`), and the literal propagates through seven more sites (`:797`, `:813`, `:829`, `:942`, `:958`, `:974`, `:999`). Runs under the fallback store into instance `research:default` / attribute to a login `"default"` that is no user.

### 2.3 TradingAgent — `src/agents/trading-agent.ts:874` (extends PortThink)

- **(a) Identity**: the #1185 precedent — bare instance name == the service identity's instance; per-user instances are named by login. `tradingAgentName(userLogin, serviceUserLogin)` (`:1254`) and the inverse `tradingAgentUserLogin(instanceName, …)` (`:1265`); the class derives its acting login via `instanceUserLogin()` (`:1042-1045`).
- **(b) State**: `ctx.storage` KV facade (`:980-985`) + SQLite ORM over `ctx.storage.sql` (`:1010`); config resolved per call from env (`getTradingAgentConfig`). No SDK state API.
- **(c) Connections**: no client connects to it; it is turn-capable — `portHooks` wired lazily via `tradingTurnHooks()` (`:969-975`) and it is the fleet's **only** `createThinkActorPort` caller (`:976`). Reachable in production only through the A2A dispatcher (below).
- **(d) Scheduling**: none (no schedule hits in the file). Its durable timing lives in TradingTradeWorkflow's 24 h `waitForEvent` (§3).
- **(e) Recovery**: no `onStart`; drafts/proposals are storage-backed and re-validated at settle time by the shared core (`settleTradingOrder`, `:780-799`), so an eviction between proposal and decision loses nothing — the workflow, not the agent, holds the wait.
- **(f) Sessions**: turn hooks exist but no production turn caller exists; no transcript accumulates in practice.
- **(g) Routing**: binding `TRADING_AGENT`; A2A name `trading` — the fleet's one working A2A door (`handleA2A` at `:1236-1240` → `dispatchTradingA2A` `:656-715`; anti-drift pin `tests/trading_agent.test.ts:135-148`); **no stub caller anywhere in `src/`** (§1).
- **(h) Fibers**: none.
- **IDENTITY**: *Acts as* `instanceUserLogin()` — name-derived, explicit; its workflow door refuses a payload without `userLogin` (fail-closed, `trading-trade-workflow.ts:106-108`) and refuses anonymous decisions (`decideTradeApproval` requires `authorizerDid`, `:1209`). *Attestation*: the settle core records the authorizer DID on execution (claim-then-execute, `:798-799`); `AGENT_DIDS.TRADING` exists (`did.ts:46`). *Mesh credential received*: the shared `A2A_API_TOKEN` via the dispatcher — indistinguishable from any other caller's (§2-identity(c)). *Synthetic/fallback identities*: none found in the class — it is the fleet's clean case, and the #1185/#291 pattern G8/G14 generalize from.

### 2.4 PaymentsAgent — `src/agents/payments-agent.ts:56` (extends PortThink)

- **(a) Identity**: live instance is `"default"` (both production callers resolve `idFromName("default")`, `scheduled-agent.ts:307`, `:1080`). The class is instance-agnostic for live operations: budget state is derived per call from the orchestrator-owned ledger (`src/payments/ledger.ts`), whose owner stub is `SEARCH_AGENT` instance `"default_trader"` (`ledger.ts:54`, `:195-207`).
- **(b) State**: live state is NOT its own — derived from `mas_transactions` via the ledger helpers. Its own `ctx.storage` holds only the RETIRED legacy blob (`payments`/`budgetGuard` keys), read solely by `migrateLegacyLedger` (`:239-288`; gets at `:246`, `:248`, deletes at `:277-278` after migration).
- **(c) Connections**: RPC-only actor; `portHooks` deliberately unset (header `:52-62`) — no turn, no WebSocket surface in practice.
- **(d) Scheduling**: none.
- **(e) Recovery**: no `onStart`; nothing to reconstruct — every read derives from the ledger of record, so eviction is a non-event. Legacy migration is explicit and idempotent, never auto-invoked.
- **(f) Sessions**: none (no transcript; not applicable by design).
- **(g) Routing**: binding `PAYMENTS_AGENT`; A2A name `payments` resolves here but dispatch fails as of main (no `handleA2A`); stub callers: ScheduledAgent only.
- **(h) Fibers**: none.
- **IDENTITY**: *Acts as* the ledger's agent — spend it records lands in `mas_transactions` with `session_id = "payments-agent:<agentId>"` (`ledger.ts:20`, prefix const `:57`) — the codebase's clearest two-part attribution seed (agent + the guard's agentId). *Attestation checked*: `processPaidRequest` verifies the payment proof with the x402 facilitator, fail-closed (`:140-142`), after a fail-closed BudgetGuard check (`:90-113`). *Attestation produced*: none of its own — but note the DID layer defaults EVERY attestation's proposer to `AGENT_DIDS.PAYMENTS` when a caller omits it (`did.ts:201`), and MAS passes it explicitly (`mas.ts:174`). *Synthetic/fallback identities*: `budgetCheck` defaults a missing caller identity to the literal string `"orchestrator"` — `req.agentId ?? "orchestrator"` (`:96`). ScheduledAgent's production budget calls omit `agentId` (call object at `scheduled-agent.ts:315-318` has no `agentId`), so scheduled-goal spend is attributed to "orchestrator" by default, not to ScheduledAgent. `processPaidRequest` by contrast REQUIRES an explicit `agentId` (`:121`).

### 2.5 ScreenerAgent — `src/agents/screener-agent.ts:273` (extends PortThink)

- **(a) Identity**: service identity → instance `"default"`; users → `` `screener:<login>` `` (`src/agents/screenerAgentName.ts:15-21`); `resolveScreenerAgentName` (`:29-38`) fails closed when neither a login nor a service identity exists.
- **(b) State**: instance-local `ctx.storage` + SQLite (task ledger, run history, latest results — `:17`, `:280`); provider config tables in the same SQLite (`:670-683`).
- **(c) Connections**: RPC-only in practice; no client, `portHooks` unset (no turn hooks defined in the file).
- **(d) Scheduling**: none of its own (no schedule hits); it is fired by the orchestrator, routes, ScheduledAgent goal chains, and workflow shards.
- **(e) Recovery**: no `onStart`; runs are recorded in its task ledger (`ScreenerTaskLedger` over `ctx.storage`), and a concurrent-run lock refuses a second run for the same universe with the first run's age (`:518`) — an honest in-progress state, not a resume.
- **(f) Sessions**: none (no transcript).
- **(g) Routing**: binding `SCREENER_AGENT`; no A2A name as of main; stub callers: orchestrator (`:567`), the screener workflow's shard runner (`screenerWorkflow.ts:120-147`), server routes.
- **(h) Fibers**: none.
- **IDENTITY**: *Acts as* its recorded owner: `userLogin()` (`:326-340`) returns the owner recorded at first run (`OWNER_STORAGE_KEY`, put `:315`, get `:327`), else a `screener:`-prefixed name's login, else the service identity for instance `"default"` only — otherwise it **throws** ("ScreenerAgent has no owner identity recorded for this instance"). Fail-closed; the fleet's second-cleanest identity. *Attestation*: none produced or checked. *Synthetic/fallback identities*: two literal `tenantId: "default"` values in goal-screen report paths (`:1188`, `:1206`) — a tenant attribution default, distinct from the (principled) `"default"` instance name, which `report-asset-agent.ts:116-119` and `screenerAgentName.ts:5` document as belonging to the service identity under #1185.

### 2.6 ScheduledAgent — `src/agents/scheduled-agent.ts:214` (extends PortThink)

- **(a) Identity**: singleton live instance `"default"` only (`server.ts:1010`, `:1534`, `:3756`). Goals carry their owner login in the goal records; the agent itself reads no service identity (grep for `getServiceUserLogin`/`SERVICE_USER_LOGIN` in the file: no hits).
- **(b) State**: all instance-local `ctx.storage`: goals under key `"goals"` — **seeded with `DEFAULT_SCHEDULES` on first read** (`:216-218`) — tick history (`:230-237`, capped 50), synthesized schedules (`:804-813`).
- **(c) Connections**: no turn path and no port hooks by design (header `:204-210`: driven by `onCron()` calls, "never via the SDK scheduler"); reachable only via stub RPC from server.ts.
- **(d) Scheduling**: it IS a scheduler but not the SDK's — the worker cron (`*/30`, `wrangler.jsonc`) → `server.ts` `scheduled()` → `onCron()` on the singleton (`server.ts:3756-3763`). It registers no SDK schedules (header `:208`).
- **(e) Recovery**: no `onStart`; state is read from `ctx.storage` per tick, so eviction loses nothing — but a virgin instance silently seeds pristine default goals (§6 hazard carried from #2223: bare-name dispatch to any other instance name would serve wrong state).
- **(f) Sessions**: none.
- **(g) Routing**: binding `SCHEDULED_AGENT`; A2A names scheduled/social/resource resolve here via the catalog (dispatch fails as of main); stub callers: server.ts only.
- **(h) Fibers**: none.
- **IDENTITY**: *Acts as* each goal's owner for the work it fires (goal records carry the login; fired chains go through `createJob` descriptors, `:645-646`, `:684-685`, `:1124`), gated per firing by a PaymentsAgent `budgetCheck` (`:307-318`). *Attestation*: none. *Synthetic/fallback identities*: its budget calls omit `agentId`, so the callee attributes them to `"orchestrator"` (see 2.4); synthesized-schedule audit rows carry the literal actor `"system"` (`:899`).

### 2.7 ReportAssetAgent — `src/agents/report-asset-agent.ts:56` (extends PortThink)

- **(a) Identity**: service identity → `"default"`; users → `` `assets:<login>` `` (`reportAssetAgentName`, `:115-121`). Identity is carried in the REQUEST (`AssetRequest.userLogin`, `:37`), never derived from the instance name.
- **(b) State**: asset bytes via `reportBlobStore` — **R2 (`REPORTS_BUCKET`, bucket `screener`) when bound**, DO storage otherwise (`generateAsset` `:71-92`, `getAsset` `:95-108`); in the production (R2) configuration a virgin instance under any name generates and fetches correctly.
- **(c) Connections**: RPC-only; no hooks, no client.
- **(d) Scheduling**: none.
- **(e) Recovery**: no `onStart`; R2-backed assets survive any instance's eviction; `generateAsset` never throws — it returns null on failure (`:89-92`), so callers must translate null into an honest error.
- **(f) Sessions**: none.
- **(g) Routing**: binding `REPORT_ASSET_AGENT`; A2A name would be `report-asset`/`report_asset` (none as of main; the dispatcher's `\w+` regex cannot match the hyphenated form — #2223 §6.1); stub callers: ScreenerAgent (byte getters via `getPdfAsset`, `screener-agent.ts:1320+`) and caller-side helpers used by the report pipeline (`unifiedReportPipeline.ts:161`).
- **(h) Fibers**: none.
- **IDENTITY**: *Acts as* the `userLogin` in each request — caller-asserted, not verified against the instance (acceptable inside the worker's capability RPC, but it means attribution is exactly as trustworthy as the caller). *Attestation*: none; there is no report-asset entry in `AGENT_DIDS` (`did.ts:38-50` — the map covers orchestrator/judge/payments/search/tasks/memory/nlq/trading/research/browser/slack only). *Synthetic/fallback identities*: none in the class; its name helper's `"default"` is the #1185 service instance (documented `:115-119`).

### 2.8 BrowserAgent — `src/agents/browserAgent.ts:47` (extends PortThink)

- **(a) Identity**: none of its own — stateless; every method delegates to `ETradeBrowserService` built from `env` only (`:46-51` in the #2223 read; class at `:47`). Any instance name behaves identically.
- **(b) State**: none — no `ctx.storage` use anywhere in the class (grep for `ctx.storage` in the file: no hits).
- **(c) Connections**: `portHooks` deliberately unset (header `:30-46`: no chat behaviour was ever configured; a turn would be unconfigured). It does define `onRequest` (`:103`) with `/health`, `/snap/transaction`, `/snap/page`, `/scrape` paths — exercised only when the class is constructed in-process (§1).
- **(d) Scheduling**: none. **(e) Recovery**: nothing to recover (stateless). **(f) Sessions**: none.
- **(g) Routing**: binding `BROWSER_AGENT` (v10, #2215); **no production stub caller** — production use is in-process construction borrowing the caller's ctx (`tradingIntegrations.ts:302`; `slackAgent.ts:77`).
- **(h) Fibers**: none.
- **IDENTITY**: *Acts as* nobody — env-driven service calls. *Attestation*: the DID `did:agent:openaimp:browser` exists (`did.ts:49`) and is stamped onto snap receipts by the underlying **service** (`src/services/browserAgent.ts:476`, `:565` — `AGENT_DIDS.BROWSER`), not by this class. *Synthetic/fallback identities*: none in the class. *Design note for G1/G10*: its methods accept a caller-supplied `webhookUrl` — over any future agent door that lets a caller make the agent POST snapshots to arbitrary webhooks; the door design must decide whether the URL is caller data or pinned to env configuration.

### 2.9 SlackAgent — `src/agents/slackAgent.ts:54` (extends PortThink)

- **(a) Identity**: never instantiated in production. Slack ingress runs through server.ts routes onto **OrchestratorAgent** instances named `` `slack_<teamId>` `` (`server.ts:3222`, `:3253`, `:3353`) — a different namespace entirely. Inside the class, identity for its service calls is the resolved Slack principal passed to `ETradeSlackTradingService` (`:193`, `:214`).
- **(b) State**: `this.ctx.storage.sql` via `getOrm()` (`:83-85`) — exercised only if the class is ever instantiated as a DO; unproven in production.
- **(c) Connections**: `portHooks` unset by design (header `:34`); defines `onRequest` (`:113+`) implementing Slack ingress (slash commands / interactions / events) behind its own signature gate (`gateSlackRequest`, `:154`) — a **parallel, unused** implementation of what server.ts already does.
- **(d) Scheduling**: none. **(e) Recovery**: no `onStart`; first DO instantiation (via any future door) exercises unproven boot/ORM paths. **(f) Sessions**: no chat transcript; its "session" is service state keyed by `sessionKey()` (see IDENTITY).
- **(g) Routing**: binding `SLACK_AGENT` (v10, #2215); no stub caller anywhere; its header still claims it has no wrangler binding (stale since #2215 — §6.4).
- **(h) Fibers**: none.
- **IDENTITY**: *Synthetic/fallback identity — a known G14 case*: `sessionKey()` returns `this.ctx?.id ? this.ctx.id.toString() : "slack_agent_master"` (`:58-60`), and the fallback is repeated at the service construction (`:67`: `this.sessionKey() || "slack_agent_master"`). In a real DO instantiation `ctx.id` always exists, so the fallback fires only in in-process/test construction — but it is exactly the shape G14 retires: an unconfigured identity silently becoming a named someone ("master"). *Attestation*: the class checks Slack's request signature (`gateSlackRequest` with `SLACK_SIGNING_SECRET`, `:154`) on its own ingress path; `AGENT_DIDS.SLACK` exists (`did.ts:50`) but is unused by the class.

### 2.10 OptionsScannerMCP — `src/services/cloudflareWalletsScanner.ts:41` (extends `McpAgent`, for completeness)

Not a PortThink agent: an MCP server. One paid tool (`screen_options`, $0.05 USDC via `withX402` + `paidTool`, `init()` at `:59+`), served at `/mcp/scanner` (`server.ts:2752+`, instance chosen by an affinity id, `:2782`). (a) Identity: the **caller's** x402 payer wallet, verified by the facilitator — the fleet's only externally-credentialed surface. (b) State: McpAgent session state is the SDK's; the tool itself is stateless per call, executing `UnifiedOptionsService` in-process. (c) Connections: MCP over HTTP/WebSocket via `McpAgent.serve` — its own protocol surface, not routeAgentRequest chat. (d) Scheduling: none. (e) Recovery: n/a (stateless calls). (f) Sessions: MCP protocol sessions, unrelated to chat transcripts. (g) Routing: binding `OPTIONS_SCANNER_MCP` (v2). (h) Fibers: none. IDENTITY: no DID, no service-identity use; attribution is the payment receipt. Out of mesh scope per the programme (G3 explicitly leaves it untouched).

### 2.11 SessionStore — `src/security/sessionStore.ts:134` (extends plain `DurableObject`; note only)

Not an agent: the fleet's identity/credential store. A `kv_store` SQLite table (ns/key/value/expires_at) created in its constructor; a `fetch` op protocol (`:157+`). Holds app sessions and E*TRADE tokens (`etrade:token:<env>:<login>`), plus the payments bucket the #932 draft-owner registry and the x402 replay guard use. Binding `SESSION_STORE` (v6). Every agent's identity story ultimately rests on the session records this class stores.

### 2-identity(c) — the mesh credential, fleet-wide

- **Inbound A2A**: ONE shared bearer token. The dispatcher checks `env.A2A_API_TOKEN` before any resolution — unset → 503, missing/wrong → 401, timing-safe compare (`src/a2a/index.ts:32-53`). The token carries no caller identity: any holder is indistinguishable from any other, and the callee learns nothing about which agent (or human) is calling. This is the gap G14 names.
- **Internal DO RPC**: stub calls carry **no credential at all** — authority is capability-based (holding the namespace binding) **[platform docs: DO RPC within a worker is not authenticated per-call]**. Callers pass identity as ordinary arguments (`userLogin`, `agentId`), which callees trust as asserted — see ReportAssetAgent (2.7) and PaymentsAgent's `agentId ?? "orchestrator"` default (2.4).
- **Per-surface credentials exist elsewhere** (precedents G14 can unify rather than invent): the dedicated `QA_INVESTIGATE_TOKEN` for `/api/qa/investigate`, explicitly NOT the A2A token "different trust domains" (`server.ts:855-869`); per-gateway HMAC signing secrets on the payment-webhook channel (§7); Slack's signing secret (`gateSlackRequest`); the outbound cfpay A2A token (`CFPAY_A2A_TOKEN`, used by `src/services/cfpayA2A.ts`); app sessions for every user-facing door.
- **Attestation verification**: `did.ts` contains **no verify function** — attestations are produced (mas.ts, commands.ts, facade.ts) and stored on draft rows, but nothing in the tree verifies one. Combined with the unkeyed hash (§2.1(h) headline 4), today's attestation is an attribution label, not a checkable proof.

---


#CDO-mha7
