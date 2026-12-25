---
type: survey
status: snapshot
domains: [scheduling, application, business]
capabilities: [SupraExe, SupraPay, SupraTap, SupraTik]
issue: null
adr: []
---

# Leg C survey — trading / payment / saga / scheduled job-dispatch seams and broker/mode resolution

- **Tree surveyed:** `~/workspace/platform-default/cfagent-main` (fresh main tarball, tree `f7b55d2`), read-only.
- **Date:** Mon 2026-11-23.
- **Scope:** for every entry point that can dispatch a trading (`tradrun`), payment (`payrun`), saga (`sagarun`) or scheduled job, what broker/mode the job runs with when NONE is specified.
- **Method:** `rg` + targeted file reads. Every verdict below carries a `file:line` citation. Lines are from this tree.

## 0. The one home (reference)

`config/vocabulary.json:3-9` — `defaults: { provider: "alpaca", broker: "alpaca", mode: "paper", asset: "equity", universe: "nasdaq100" }`.

Readers (all read the JSON on every call, no snapshot):

| Reader | Location | Notes |
|---|---|---|
| `vocabularyDefaults()` / `defaultFor(axis)` | `src/config/vocabulary.ts:336`, `src/config/vocabulary.ts:353` | Canonical ids out of `config/vocabulary.json`. |
| `defaultBrokerId()` / `defaultTradingMode()` | `src/trading/brokerCatalog.ts:539`, `src/trading/brokerCatalog.ts:560` | Read `vocabularyDefaults()` each call; **fail closed** (throw) if the configured value is not a catalogued broker / `paper\|live`. |
| `DEFAULT_TENANT_PROVIDERS` | `src/data/commercialPorts.ts:209-217` | Getters delegating to `vocabularyDefaults().provider` / `.broker`. |
| `resolveTenantBroker(env)` | `src/services/tenantProviders.ts:169-176` | Stored selection wins; else `DEFAULT_TENANT_PROVIDERS.brokerId`. **Latent own-literal:** line 175 falls back to the literal `"alpaca"` if the configured default is not a known broker id (unreachable while the vocabulary validates — see §7 item 1). |
| `resolveTenantBrokerSelection(env)` | `src/services/tenantProviders.ts:132-150` | Presence-aware: stored selection, env override, else **`null`** (never a default). The distinction between this and `resolveTenantBroker` is the source of several seams below. |
| `resolveTenantProviders(env)` | `src/services/tenantProviders.ts:115-121` | Absent store row → `{...DEFAULT_TENANT_PROVIDERS}`. |
| `resolveScreenSelection(readers)` | `src/services/providerConnections.ts:299-340` | `unconfigured` → `defaultBrokerId()` + `defaultTradingMode()` + `environmentForTradingType()`; store failure still refuses by name. |
| `resolveJobSubset(declared)` | `src/config/vocabulary.ts:395-446` | Absent defaulted axis → vocabulary default; unsupported broker/mode pair refuses. (Job-definition binder; call-site wiring not re-traced in this pass — see §5.) |
| `resolveRunBrokerContext(input)` | `src/services/runBrokerContext.ts:89-115` | Explicit broker ?? `resolveTenantBroker(env)` — broker side is one-home; **mode side is not** (see §5 item). |

Verdict vocabulary used in the tables: **ONE-HOME** = resolves through one of the readers above (value `alpaca`/`paper` from `config/vocabulary.json`); **OWN-LITERAL** = a hardcoded `"alpaca"` / `"etrade"` / `"paper"` / `"TEST"` string in the seam's own file; **OWN-DEFAULT** = the seam's own defaulting chain (env pin / stored setting / inference) that happens to land on `paper` but never reads the vocabulary; **REFUSES** = fails/skips instead of defaulting; **UNKNOWN** = could not be determined from the code read in this pass; **N/A** = the seam carries no broker/mode at all.

---

## 1. Trading (`tradrun`)

### 1a. Broker/mode resolution core

| Entry point | Dispatch (file:line) | Broker/mode when unspecified | Verdict |
|---|---|---|---|
| Any TradingAgent call naming no provider | `resolveTradingPlatform` — `src/agents/trading-agent.ts:441-452` (`provider = (providerId ?? config.defaultProvider).toLowerCase()`, line 452) | Broker = `config.defaultProvider` | **OWN-LITERAL** — `defaultProvider: "alpaca"` is a literal baseline in `src/config/tradingAgentConfig.ts:44` (env-overridable via `TRADING_AGENT_DEFAULT_PROVIDER`, lines 73-77). Value coincides with the one home; source does not. `userLogin` is required, never defaulted (`trading-agent.ts:460-467` — REFUSES without one). |
| TradingAgent config itself | `getTradingAgentConfig` — `src/config/tradingAgentConfig.ts:65-88` | `defaultProvider` baseline `"alpaca"`; empty env override falls back to baseline | **OWN-LITERAL** (`tradingAgentConfig.ts:44`) |
| Stock Copilot cycle (scheduled + status route) | `resolveCopilotTradingSelection` — `src/agents/copilotTradingMode.ts:90-107` | Broker = stored selection ?? `COPILOT_BROKER_ID`; mode = stored trade env else `TEST`→paper (via `resolveTradeEnvironmentFromSettings`) | **OWN-LITERAL** broker (`COPILOT_BROKER_ID = "alpaca"`, `copilotTradingMode.ts:52`, applied line 107); **OWN-DEFAULT** mode (stored env / `TEST` literal, `src/agents/routes/brokerEnvironment.ts:91-102`). The file's own comment (lines 14-22) admits the default is "restated HERE". |
| Alpaca platform construction (any Alpaca call, no `overrideEnv`) | `AlpacaTradingPlatform` ctor → `withAlpacaCredentials` / `alpacaTradingSide` — `src/trading/alpaca/platform.ts:296-306`, `src/trading/alpaca/credentials.ts:45-59` | `ALPACA_TRADING_TYPE` pin wins; else `overrideEnv` `TEST`→paper / `PROD`→live; else `ALPACA_BASE_URL` inference (non-`paper-api` host → **live**); else literal `"paper"` | **OWN-DEFAULT** — a chain of env pin → selection → URL inference → literal `"paper"` (`credentials.ts:57-58`). Never reads `vocabularyDefaults().mode`. **Hazard:** with no pin and a live base URL, an unspecified-mode Alpaca call runs **live**. Same chain in `resolveAlpacaTradingBase`, `src/trading/alpaca/optionsData.ts:127-152` (explicit `PAPER` selection downshift first, lines 132-141). |
| Alpaca order outcome / notification stamping | `alpacaModeFromEnv` — `src/services/tradingRunOutcome.ts:76-91` | `ALPACA_TRADING_TYPE`, then `STOCK_COPILOT_MODE`, else `"paper"` | **OWN-LITERAL** (`"paper"` fallback, line 90). Record/notification only, not placement. |
| Order-execution notification (all brokers) | `src/services/orderExecutionNotifier.ts:117` | `input.mode \|\| vocabularyDefaults().mode` | **ONE-HOME** (notification only). |
| Trading-run outcome record defaults | `src/services/tradingRunOutcome.ts:114-115` | `input.broker ?? vocabularyDefaults().broker`, `input.mode ?? vocabularyDefaults().mode` | **ONE-HOME** (record only). |
| Order cancellation record | `src/services/orderCancellation.ts:911,941` | Broker = `ledger?.broker ?? defaultBrokerId()`; mode = `ledger?.mode ?? alpacaModeFromEnv(env)` | **ONE-HOME** broker; **OWN-LITERAL** mode (paper tail of `alpacaModeFromEnv`). |
| Goal-leg host dispatch (options leg) | `src/services/goalLegHostDispatch.ts:150-165` | Stored selection ok → that broker; `unconfigured` → `{ broker: defaultBrokerId(), mode: defaultTradingMode() }` (line 162); store failure → no pair, sync decision | **ONE-HOME** (unconfigured leg). |

### 1b. MCP trade tools

| Tool (entry point) | Dispatch (file:line) | Broker/mode when unspecified | Verdict |
|---|---|---|---|
| `alpaca_place_order` | `AlpacaPlaceOrderCommand` — `src/mcps/openaimp/marketDataCommands.ts:457` (schema), `execute` ~line 590+; placement via `TradingPlatformRegistry.getPlatform("alpaca", context.env, context.orm, context.sessionId)` (no `overrideEnv`) | Broker fixed `alpaca` by tool name (no broker param — N/A as a choice). The tool's `mode` param is **not** trading mode: it is `ALPACA_ORDER_MODE` (`mcp\|market-data\|trading`), default `"mcp"` via `resolveAlpacaOrderMode(..., "mcp")`. Trading paper/live comes from the Alpaca platform env chain (§1a). `orderId` branch executes the stored draft through the same platform. | **OWN-DEFAULT** (trading mode via Alpaca env chain, §1a); operation-mode default `"mcp"` is an own-default on a different axis. |
| `alpaca_preview_order` | `src/mcps/openaimp/marketDataCommands.ts:1557` | Same as above (broker fixed alpaca; mode via platform env) | **OWN-DEFAULT** |
| `etrade_preview_order` / `etrade_execute_order` | `src/mcps/openaimp/etradeCommands.ts:207`, `~381` | Broker fixed `etrade`. `mode` params are per-tool operation modes (`local\|broker`, `mcp\|rest`) with own defaults `"local"` / `"mcp"` (`etradeCommands.ts:117,161,245,521,565,594`). Execute takes **no** mode input and no switch can weaken its HITL gate (comment lines 381-383). Notification env: `(context.env.ETRADE_ENVIRONMENT \|\| "sandbox").toLowerCase()` (line 485). Placement env goes through `ETradeTradingPlatform` → `resolveEnvironmentConfig(env, overrideEnv)` (`src/trading/etrade/platform.ts:181`) — default not traced in this pass. | **OWN-LITERAL** (`"sandbox"`, line 485, notification path); placement-env default **UNKNOWN**. |
| `public_preview_order` / `public_place_order` | `src/mcps/openaimp/publicCommands.ts:205`, `392`; `publicPlatform` lines 53-68 | Broker fixed `public`. Mode = `publicModeFromEnvironment(resolveTradeEnvironmentFromSettings(...))` (lines 49-50, 60-68): stored env else `TEST` → paper. `TEST` placement is refused (`FAILURE_PUBLIC_NO_PAPER_MODE`, tool description). | **OWN-DEFAULT** (mode via stored-env/`TEST`-literal resolver, `brokerEnvironment.ts:91-102`). |
| `propose_stock_trade` / `propose_options_trade` (mesh door) | `ProposeStockTradeCommand.execute` — `src/mcps/openaimp/meshDoorCommands.ts:475-530` (options twin follows) | `provider` param optional; `provider = input.provider \|\| tenantBroker(resolveTenantBrokerSelection) \|\| undefined` (line ~518), then `proposeStockTradeViaDoor` → TradingAgent preview → `resolveTradingPlatform` → config default. No provider + no stored selection → `"alpaca"` via the config literal. No mode param; mode via platform env chain. | **OWN-LITERAL** (terminal default is `tradingAgentConfig.ts:44`, reached through `trading-agent.ts:452`). Presence-aware selection is used, but the fallback is not the one home. |
| `broker_order_create` (neutral) | `src/mcps/openaimp/brokerOrderCommands.ts:256-327`; service `src/services/brokerOrderCreate.ts:89-95` | `provider` param optional; service: `input.provider ?? resolveTenantBrokerSelection(env) ?? undefined`, then door → TradingAgent config default. No provider + no stored selection → `"alpaca"` literal. Returns proposal + approval run; places nothing. | **OWN-LITERAL** (same terminal default). |
| `broker_order_preview` (neutral) | `src/mcps/openaimp/brokerOrderCommands.ts:181-236`; service `src/services/brokerOrderPreview.ts:143-158` | `broker` param optional; omitted → `resolveTenantBroker(input.env)` (line 148) | **ONE-HOME** (broker). No mode param; mode rides `input.requestedEnv` into `getPlatform` — its default was not traced to a line in this pass (**UNKNOWN** for the preview mode default). |
| `broker_order_cancel` / `broker_order_cancel_ticker` / `broker_order_cancel_all` | `src/mcps/openaimp/brokerOrderCommands.ts:36,383,454`; service `src/services/brokerOrderCancel.ts:103,249,357,444` | No broker param ("chosen by the platform's broker selection — never by the caller"); service resolves `resolveTenantBroker(input.env)` at each site | **ONE-HOME** |
| `broker_order_replace` | `src/mcps/openaimp/brokerOrderCommands.ts:89-144`; service `src/services/brokerOrderReplace.ts:143` | No broker param; `resolveTenantBroker(input.env)` | **ONE-HOME** |
| `broker_orders_list` | `src/mcps/openaimp/brokerOrderCommands.ts:328-362`; service `src/services/brokerOrderCancel.ts:233-249` (`listOrdersViaSelectedBroker`) | No broker param; selected broker via `resolveTenantBroker` (line 249, inside the list function) | **ONE-HOME** |
| `start_trade_approval` / `decide_trade_approval` / `get_trade_approval_status` | `src/mcps/openaimp/meshDoorCommands.ts:717,770,812` | No broker/mode params; only `orderId` / `workflowId`. Broker rides the stored proposal. | **N/A** (inherits from proposal) |
| `manage_tenants` / `bizCopilotTenantCommands` broker setter | `src/mcps/openaimp/bizCopilotTenantCommands.ts:141-169,221` | `brokerId` param validated against the vocabulary broker axis (`axisIds("broker")`); no default applied here (a setter, not a dispatch) | **N/A** (setter; validation is vocabulary-based) |

### 1c. TradingTradeWorkflow host + orchestrator trade path + queued MCP

| Entry point | Dispatch (file:line) | Broker/mode when unspecified | Verdict |
|---|---|---|---|
| `TradingTradeWorkflow` (durable approval wrapper) | `src/agents/trading-trade-workflow.ts:206` (class), `run` ~221-243; `settleThroughApprovalDoor` ~lines 100-125 | `TradeApprovalParams.provider?` (`src/agents/trading-agent.ts:784-786`) is carried through unchanged to `executeApprovedOrder` → `settleTradingOrder` (`trading-agent.ts:840-886`) → `resolveTradingPlatform`. **No broker/mode defaulting exists in the workflow.** Provider absent → config-default `"alpaca"` literal; mode via the platform env chain. `userLogin` absent → workflow throws (fail closed, `trading-trade-workflow.ts` run). | **OWN-LITERAL** (broker, via `tradingAgentConfig.ts:44` → `trading-agent.ts:452`); mode **OWN-DEFAULT** (platform env chain). |
| Orchestrator chat trade path (mesh doors) | `proposeStockTradeViaDoor` / `startTradeApprovalViaDoor` via `src/agents/orchestrator/meshDoors.ts` (door family described `src/agents/registry.ts:973`); TradingAgent door methods `trading-agent.ts:1102-1110` (`readPlatform`) | Same as `propose_stock_trade` above: provider optional → stored selection → config literal `"alpaca"`; mode via platform env. | **OWN-LITERAL** |
| Queued MCP jobs (async dispatch) | `SYNCHRONOUS_MCP_TOOLS` — `src/supra/supraflo/core/asyncJobModes.ts:301-437`; `isSynchronousMcpTool` lines 435-437 | **Every named trade tool is in the synchronous set and is never queued:** `alpaca_place_order`, `alpaca_preview_order`, `alpaca_execute_order`, `public_place_order`, `public_preview_order`, `etrade_execute_order`, `etrade_preview_order`, `propose_stock_trade`, `propose_options_trade`, `start_trade_approval`, `decide_trade_approval`, `broker_order_cancel*`, `broker_order_replace`, `broker_order_preview`, `broker_order_create`, `broker_orders_list`. There is **no queued-MCP trade path for these tools on this tree** — the #3661-era "queued job places the order" shape cannot arise from a listed tool. A future trade tool omitted from the set would queue with whatever broker/mode its own params carry. | **N/A** (synchronous by set; no broker/mode resolution happens in the queue path for trade tools) |

### 1d. HTTP trade routes

| Route | Dispatch (file:line) | Broker/mode when unspecified | Verdict |
|---|---|---|---|
| `POST /broker/order/preview` | `handleBrokerOrderRoutes` — `src/agents/routes/brokerOrders.ts:227-260` | `body.broker` is **required**: missing/unknown → `400 "Unsupported broker: …"` (lines ~238-242). No default. Mode = `modeFromEnvironment(resolveTradeEnvironmentFromSettings(...))` (lines 104-105, 227-228): stored env else `TEST` → paper. Draft stamped with broker + mode (`ensureDraftStored`, lines 135-145, 360). | **REFUSES** (broker); **OWN-DEFAULT** (mode via `TEST` literal). |
| `POST /broker/order/execute` | `src/agents/routes/brokerOrders.ts:213-233,305-337` | Broker derived **from the stored draft**; legacy rows without a broker default to `"etrade"` (line 231). Caller-supplied broker disagreeing with the draft → 409. | **OWN-LITERAL** (`"etrade"` legacy default, line 231). |
| `GET /broker/accounts|positions|status|quote|orders/history|activities|watchlists|alerts` | `src/agents/routes/brokerReads.ts` (selected-broker reads; header comment lines 18-21: "the SELECTED broker serves") | Broker resolution not traced to a `resolveTenantBroker` call line in this pass (file imports `TradingPlatformRegistry, brokerSupports`, line 30; no `resolveTenantBroker` line found in the sampled region). | **UNKNOWN** (not line-verified in this pass). |
| Legacy `/api/etrade/*` order routes | `src/agents/routes/etradeBrokerOrders.ts:213-233` (draft's broker decides backend; comment lines 225-231) | Broker fixed `etrade` by route; env default for placement not re-verified here. | **N/A** broker (fixed); placement env **UNKNOWN**. |

---

## 2. Payment (`payrun`)

Payment is a money rail, not a broker-scoped job: **no payment seam below accepts or defaults a broker/mode.** The gaps are (a) the paid tools' `mode` param is a different axis, and (b) Stripe test/live selection was not verified.

| Entry point | Dispatch (file:line) | Broker/mode when unspecified | Verdict |
|---|---|---|---|
| `PaymentWorkflow` host | `src/workflows/paymentWorkflow.ts:250` (class); `run` validates `userId`/`tenantId` (fail closed, no default identity) and requires native checkout config for non-scheduled triggers (throws "native checkout is not configured" when `checkoutPorts` is null and `trigger !== "scheduled"`) | `PaymentWorkflowParams` (`src/workflows/paymentWorkflowFlow.ts:110-164`) carries **no broker/mode field**: `runRequestId, family, trigger, scheduleKind?, authorizedAtSubmission?, tenantId, userId, email, account, screenerCommand?, meterContext?, traceparent?`. Broker/mode, if any, ride inside the caller-built `screenerCommand`, untouched by this workflow. | **N/A** (no broker/mode on the seam). Unconfigured checkout → **REFUSES**. |
| Payment submission builder | `buildPaymentWorkflowParams` — `src/services/paymentWorkflowSubmission.ts:81-...`; `buildPaidScreenSubmission` — `src/services/paidScreenSubmission.ts:324-340` | Throws unless `userId` + `tenantId` verified and `screenerCommand.jobId` present; tenant mismatch throws. No broker/mode invented. Start via the one seam `startPaymentWorkflowViaBinding` (throws if `PAYMENT_WORKFLOW` unbound — "refusing to start a screener for free"). | **N/A** (identity-only; no broker/mode). |
| Paid-screen HTTP seams | `submitPaidStockScreenOrNull` — `src/agents/routes/paidStockScreenSeam.ts:122`; callers in `src/agents/routes/screenerResearch.ts`, `src/agents/routes/sagaEntry.ts` | Same params as above; broker/mode (if any) are inside the caller-built screener command, not the payment seam. | **N/A** (inherited-from-caller; command's broker not traced in this pass). |
| `paid_options_screener` (MCP) | `src/mcps/openaimp/agenticPaymentCommands.ts:98` (`execute` ~line 180) | **No broker param.** Its `mode` param is `PREMIUM_SCREENER_MODE` (`mcp\|rest`) — the response-envelope switch only, default `"mcp"` via `resolveAgenticPaymentsCommandMode(context, "screener", input.mode, "mcp")`. Price is the approved catalogue price (`getApprovedPremiumPrice`, "options-scan"); no approved price → 503 refuse. The service is `ETradeAgenticPaymentService` (x402 challenge/verify); which broker's chains the screen itself reads was not traced in this pass. | **OWN-DEFAULT** (`mode` = envelope switch, default `"mcp"` — a different axis from trading mode); data broker **UNKNOWN**. |
| `paid_market_research` (MCP) | `src/mcps/openaimp/agenticPaymentCommands.ts:334` (`execute` ~line 360) | Same shape: no broker param; `mode` = `PREMIUM_RESEARCH_MODE` (`mcp\|rest`), default `"mcp"`; symbol defaults to `"NVDA"` (zod `.default("NVDA")`, line ~355). Price "market-research", unapproved → 503. | **OWN-DEFAULT** (envelope `mode`); data broker **UNKNOWN**. |
| Scheduled payment ticks | `PaymentWorkflow` run + `src/services/paidScreenSubmission.ts:280-300` (`resolveTickTenant`) | `trigger: "scheduled"`; recurring scheduled runs are **coverage-only** (no checkout). One-off stock schedules cannot checkout at all: creation refuses `one_off` under monetization (`src/agents/routes/schedules.ts`, #2373 guard — 400 with or without `authorizedAtSubmission`). Tick tenant: stored account row, else env-default IAAA tenant fallback (explicit, documented). | **N/A** broker/mode; one-off stock → **REFUSES** at creation. |
| Payment ledger | `paymentWorkflow.ts` header + `src/workflows/paymentWorkflowFlow.ts` (recordEvent) | Confirmed payments write deduped `mas_transactions` rows (cfpay ledger service) + best-effort native D1 row. Ledger rows carry price/checkout/proof, **no broker/mode fields**. | **N/A** (ledger is broker-blind). |
| Stripe test/live selection | `createCheckoutPorts` — `src/services/createCheckoutPorts.ts:90` (`new StripePaymentStrategy().resolveApiKey(env)`) | Which key (`STRIPE_TEST_SECRET_KEY` vs `STRIPE_LIVE_SECRET_KEY` vs `STRIPE_SECRET_KEY`) is selected, and by what rule, was **not read in this pass** (function body lives in the Stripe strategy, not in this file). | **UNKNOWN** (test/live mode selection rule unverified). |
| x402 network | `src/services/createCheckoutPorts.ts:24-27` | Requires `X402_RECIPIENT_ADDRESS`; no fallback, hardcoded recipient never read. | **N/A** (refuses without config rather than defaulting). |

---

## 3. Saga (`sagarun`)

| Entry point | Dispatch (file:line) | Broker/mode when unspecified | Verdict |
|---|---|---|---|
| `CrossDomainSagaWorkflow` host | `src/workflows/sagaWorkflow.ts:231` (class); params `SagaParams` — `src/workflows/sagaWorkflowFlow.ts:233-261` | **No broker/mode field on the saga params.** Fields: `sagaId, runRequestId, userLogin, userId, email, tenantId, family: "goal", trigger, scheduleKind?, authorizedAtSubmission?, account, screenerCommand, rail?: "stripe"\|"x402", pollIntervalMs?, paymentPollDeadlineMs?, screenPollDeadlineMs?, journeyWaitMs?, tradeIntent?, tradePollDeadlineMs?`. Leg 0 (payment) inherits `rail` only; Leg 1 (screen) inherits the caller-built `screenerCommand` unchanged ("The saga never invents a screener command or an account", `sagaWorkflow.ts` header). | **N/A** (saga carries no broker/mode of its own). |
| Saga entry route | `src/agents/routes/sagaEntry.ts:70,130-205,241` | `tradeIntent` is **required** (`tradeIntent is required`, line 131); `kind` must be `stock\|options`, `symbol`/`action`/`quantity` validated. **No broker/mode field is accepted, defaulted, or stamped** on the route. Missing/invalid intent → 400 refuse. | **REFUSES** (missing intent); broker/mode simply absent — **N/A**. |
| Saga trade leg (Leg 3) | `src/workflows/sagaTradeLeg.ts:62` (`SagaTradeIntent.provider?: string`), `~363`: `deps.legPort.startLeg("trade", { orderId: proposed.orderId, provider: args.tradeIntent?.provider, userLogin: args.userLogin })` | Provider comes **only** from caller-supplied `tradeIntent.provider`. Absent → `TradingTradeWorkflow` receives `provider: undefined` → `settleTradingOrder` → `resolveTradingPlatform` → config-default `"alpaca"` literal (`trading-agent.ts:452`, `tradingAgentConfig.ts:44`). **No inheritance from the originating (payment/screen) job's broker/mode was found anywhere**: the screen leg's broker stage input is not threaded to the trade leg, and the payment leg carries no broker. Mode via the platform env chain (§1a). | **OWN-LITERAL** (broker, terminal config default); **inheritance gap** — see §7 item 20. |
| Saga payment leg (Leg 0) | `sagaWorkflowFlow.ts` Leg 0 → `buildPaymentWorkflowParams` with `meterContext: { category: "saga", ... }` | `meterContext.category` is the literal `"saga"` (paymentWorkflowFlow.ts meterContext comment) — a metering label, not a broker/mode. | **N/A**. |

---

## 4. Scheduled jobs (all families)

### 4a. `#6301` status on this tree — confirmed

`rg "resolveScheduleBindingDefaults|repairBlankBrokerSchedules"` over `src/`, `tests/`, `docs/` returns **zero hits**: the #6301 fix is **not** on this tree (replacement PR in flight, per the brief). Every "covered-by-#6301-pending" note below means: the seam is one #6301 is described as touching (creation-time defaults / onStart repair of blank stored schedules), so it should be re-checked after the replacement PR lands; it is **not** conforming on this tree today.

### 4b. Schedule store + alarm dispatch

| Entry point | Dispatch (file:line) | Broker/mode when unspecified | Verdict |
|---|---|---|---|
| Schedule creation route `POST /api/schedules/create` (account-scoped callbacks) | `src/agents/routes/schedules.ts:2050-2092` | Server-resolved at creation, caller values stripped (`_untrustedBrokerId/_untrustedMode/...`, lines ~2139-2145): stored selection wins; **`unconfigured` → `defaultBrokerId()` + `defaultTradingMode()`** (lines 2078-2084); **unreadable store → `LEGACY_UNREADABLE_BROKER = "etrade"`** (line 85, applied line ~2080) with mode `tradingTypeFor("etrade", env)`; `etrade` broker additionally requires stored tokens (409 otherwise, lines ~2094-2110); other brokers require `resolveScreenSelection` to resolve (409 otherwise). Binding tuple resolved via `resolveValidatedExecutionAccountContext` (lines ~2249-2290); unbound creation refused with the coded failure. | **ONE-HOME** (unconfigured leg); **OWN-LITERAL** `"etrade"` (unreadable-store leg, line 85) — **not** covered by #6301's onStart repair (it stamps `etrade` at creation, never blank, so a blank-repair pass would not touch it). |
| `buildSchedulePayload` (shared builder) | `src/trading/screeningSchemas.ts:1136-1290`; identity stamping lines 1260-1280 | Identity-wins: `identity.brokerId ?? validated.brokerId`, same for `dataProviderId`/`mode`/`accountType`/`accountId`. **The builder itself applies no default**: no identity + no stored value → the field is simply absent from the payload. Caller-supplied values are never trusted (create route strips them first). | **N/A** (no defaulting in the builder; defaults live at the call sites). Blank survives to fire time unless a call site stamped it. |
| Run-now trigger routes | `src/agents/routes/schedules.ts:2428,2468,2897` | `buildSchedulePayload(..., { applyCreationDefaults: false })` — replays the **stored, already-stamped** payload; no re-resolution of broker/mode. | Inherits stored values; blank stays blank → **covered-by-#6301-pending** (repair of the stored record) only. |
| NLQ scheduling executor | (per `buildSchedulePayload` doc comment, `screeningSchemas.ts:31-44`) builds through the same shared builder | Same as creation route (identity-stamped). | Same as creation route. |
| `enforceScheduleBinding` (fire-time guard) | `src/agents/orchestrator.ts:1872-1905`; called by `autonomousMarketScreen` (line 1984), `autonomousGoalScreen` (2023), `autonomousOptionsAnalysis` (~2060), `autonomousStrategyDiscovery` (2197) | **No defaulting: any missing piece of the stamped tuple (brokerId/mode/accountType/accountId) → `{ ok:false, code: FAILURE_ACCOUNT_BINDING_MISSING }`, run recorded `skipped`** ("Schedule payload carries no stamped binding tuple; re-create the schedule to bind it to an account"). Unknown broker → same refusal. Unenumerable account list → **throws** (run records failure, SDK retry applies). | **REFUSES** (blank → skip, never a default). This is the backstop #6301's repair is meant to make unreachable — **covered-by-#6301-pending**. |
| `guardScheduledBrokerAuth` | `src/services/scheduledBrokerGuard.ts:79-...` | Reads presence-aware `readTenantBrokerSelection`: `etrade` → `legacy: true` (caller runs the E*TRADE preflight); **unconfigured / store-unreadable / reader throw → `brokerId: null, blocked: false, legacy: true`** (lines ~105-115) — i.e. a blank broker falls through to the **E*TRADE preflight**, not to alpaca/paper. Non-etrade broker → `resolveScreenSelection` verifies that broker's credentials; missing credential → blocked loud (`FAILURE_AUTH_TOKEN_MISSING`, broker-named). | **OWN-LITERAL (legacy etrade)** for the unconfigured/unreadable leg — the blank-broker case is treated as E*TRADE, contradicting the alpaca/paper one-home default. **#6301 does NOT cover this seam** (guard module untouched by the described fix). |
| `guardScheduledAuth` (service wrapper) | `src/services/scheduledTasks.ts:980-1006` | Delegates to `guardScheduledBrokerAuth` first; `blocked` → audit + block; `legacy: false` → pass; `legacy: true` → runs the E*TRADE preflight (`guardScheduledETradeAuth`) unchanged. | Inherits §4b `guardScheduledBrokerAuth` verdict. |
| `ensureStrategyScanSchedule` (hourly strategy-scan baseline) | `src/agents/orchestrator/scheduleMaintenance.ts:343-...` (selection/binding block ~lines 385-440) | Resolves via `resolveScreenSelection` (one-home when unconfigured) + `resolveTenantProviders` + `resolveValidatedExecutionAccountContext` (accountType `"options"`); **either failing → structured warn + NO arm** (best-effort, no schedule created). Existing alarm is adopted, not re-armed; user-paused schedules never re-armed. | **ONE-HOME** (arm path); unresolved → **REFUSES to arm**. Stored blank baselines it would adopt are **covered-by-#6301-pending** (onStart repair). |
| `runPipelineJobSchedule` (job-definition schedules) | `src/agents/orchestrator.ts:1230-1244` | Payload carries **no broker/mode** — only `jobId` (+ optional `userLogin`); missing `jobId` → throws ("no job is guessed or invented"). Delegates to `getScheduledAgentDoor(env).runPipelineJob(jobId, { userLogin })`. Broker/mode then come from the **job definition's own spec** — that resolution (`resolveJobSubset` / definition binder) was not traced to a call site in this pass. Deliberately **not** guarded by `enforceScheduleBinding` (comment at `orchestrator.ts:1868`: "pipeline jobs carry no broker targeting"). | **UNKNOWN** (downstream job-spec resolution not traced). **#6301 does not cover** (job specs, not schedule payloads). |
| `recordScheduleCallbackRun` (run recorder) | `src/agents/orchestrator/scheduleCallbackRunRecords.ts:251` | Recording only (outcome stash + audit mirror, #2964). Carries no broker/mode and applies no default. | **N/A**. |
| `collectIvHistory` / `autoRenewETradeTokens` / `expireStaleOrderDraft` / `runWorkflowStage` callbacks | `src/agents/orchestrator.ts` (wrappers ~1800-1860, 2197+, 2260+) | Payloads carry no broker/mode and **no `enforceScheduleBinding` call** (unlike the four account-scoped callbacks). `autoRenewETradeTokens` is E*TRADE-specific by callback name/design. | **N/A** (no broker/mode involved; no guard to cover). |
| Unified schedule store | `src/services/unifiedScheduleManagement.ts` (e.g. provenance/job mapping lines 360-420) | Record/provenance layer only (`screenScheduleToRecord` lifts payload fields); no broker/mode resolution in this module. Creation/update go through `routes/schedules.ts` + `buildSchedulePayload`. | **N/A**. |
| Scheduled-run effective mode (service layer) | `resolveDiscoveryRunMode` — `src/services/scheduledTasks.ts:533-538`; `resolveScheduledEffectiveMode` — `src/services/scheduledEffectiveMode.ts:63-90`; `resolveRunBrokerContext` — `src/services/runBrokerContext.ts:89-115` | Broker = `resolveTenantBroker(env)` (**ONE-HOME**). Mode: alpaca → `resolveAlpacaTradingBase` (pin / URL inference — see §1a, can yield **live** from a live base URL); non-alpaca → `tradingTypeFor(broker, TEST|PROD)` else `undefined`; `resolveRunBrokerContext` **throws `FAILURE_BROKER_UNAVAILABLE`** when mode is unresolvable ("the trading mode … could not be resolved … the run was not started"). Mode is never guessed and never read from `vocabularyDefaults().mode`. Capability gate: broker must declare `optionChains` or the run is refused by name (`runBrokerContext.ts`, `requireCapability`). | **ONE-HOME** broker; mode **OWN-DEFAULT** (effective-mode resolver chain) with a **REFUSES** tail. |
| Scheduled firer host dispatch | `resolveScheduledFirerHostDispatch` — `src/services/scheduledTasks.ts:622-...` | Same `resolveRunBrokerContext` (one-home broker, effective-mode resolver); host route only when the pair derives + residency bindings configured, else unchanged sync dispatch. | Same as above. |

### 4c. Which schedule seams #6301 does / does not cover (on this tree)

- **Covered-by-#6301-pending (verify after the replacement PR lands):** blank broker/mode on stored schedules reaching fire time (`enforceScheduleBinding` refusal, `orchestrator.ts:1872`); blank stored baselines adopted/armed on start (`ensureStrategyScanSchedule`, `scheduleMaintenance.ts:343`); trigger routes replaying stored blank payloads (`schedules.ts:2428,2468,2897`); creation-time defaulting centralisation (`schedules.ts:2078-2084`, already one-home in outcome).
- **NOT covered by #6301 (flagged gaps):**
  1. `guardScheduledBrokerAuth` legacy leg — blank/unreadable broker → E*TRADE preflight (`scheduledBrokerGuard.ts:79-~115`).
  2. Creation-time unreadable-store leg — stamps literal `"etrade"` (`schedules.ts:85`).
  3. `runPipelineJobSchedule` — no broker/mode in the schedule payload at all; job-spec resolution untraced (`orchestrator.ts:1230`).
  4. Scheduled-run mode resolution never consults `vocabularyDefaults().mode` (`scheduledEffectiveMode.ts:63-90`, `runBrokerContext.ts:89-115`); Alpaca mode can resolve to **live** from a live base URL with no pin.

---

## 5. MCP tools inventory — broker/mode parameters

Only the tools below accept a broker/mode(-like) parameter. All other MCP tools take neither (per-broker tools hardcode their broker in the tool name; screen/research tools take `broker`/`mode` only where noted).

| Tool | Broker/mode params | When omitted |
|---|---|---|
| `broker_order_preview` | `broker?` (string) | `resolveTenantBroker(env)` — **ONE-HOME**. No mode param. |
| `broker_order_create` | `provider?` (string) | `resolveTenantBrokerSelection` ?? undefined → door → TradingAgent config literal `"alpaca"` — **OWN-LITERAL**. No mode param. |
| `propose_stock_trade` / `propose_options_trade` | `provider?` (string) | `input.provider \|\| resolveTenantBrokerSelection \|\| undefined` → config literal `"alpaca"` — **OWN-LITERAL**. No mode param. |
| `broker_order_cancel*` / `broker_order_replace` / `broker_orders_list` | none (broker never caller-supplied) | `resolveTenantBroker(env)` — **ONE-HOME**. |
| `alpaca_place_order` / `alpaca_preview_order` | `mode?` = operation mode (`mcp\|market-data\|trading`), **not** trading mode | Operation mode defaults `"mcp"`; trading paper/live from Alpaca env chain — **OWN-DEFAULT**. No broker param (fixed `alpaca`). |
| `etrade_*` tools | `mode?` = per-tool operation mode (`local\|broker`, `mcp\|rest`, `listings\|screened`) | Own defaults per tool (`"local"`, `"mcp"`, `"listings"`); trading env `ETRADE_ENVIRONMENT \|\| "sandbox"` — **OWN-LITERAL**. No broker param (fixed `etrade`). |
| `public_*` tools | none for broker/mode | Broker fixed `public`; mode via stored-env/`TEST` resolver — **OWN-DEFAULT**. |
| `paid_options_screener` / `paid_market_research` | `mode?` = envelope switch (`mcp\|rest`) | Defaults `"mcp"` — **OWN-DEFAULT** on a different axis; no broker param. |
| `run_options_strategy_screen` (mesh door) | `broker?` enum `etrade\|alpaca\|public`, `mode?` enum `paper\|live` (`src/mcps/openaimp/meshDoorCommands.ts:1420-1435`) | "default: the tenant's broker" / "default: resolved for the broker" (descriptions only) — the execute-path defaulting for these two params was **not traced to a line in this pass** | **UNKNOWN** (descriptions promise tenant-broker/mode resolution; code path not verified). |
| `manage_tenants` (tenant broker setter) | `brokerId` (setter) | Validated against vocabulary broker axis; no dispatch default — **N/A**. |

---

## 6. HTTP API routes — broker/mode parameters

| Route | Broker/mode params | When omitted |
|---|---|---|
| `POST /broker/order/preview` | `body.broker` (required), no mode param | Broker missing → **400 REFUSES**; mode via stored-env/`TEST` → paper — **OWN-DEFAULT**. |
| `POST /broker/order/execute` | `body.broker` (must match draft) | Broker from stored draft; legacy draft rows → `"etrade"` literal — **OWN-LITERAL**. |
| `POST /broker/order/cancel*`, `GET /broker/orders` | No broker param (selected broker) | Via `resolveTenantBroker` in the cancel/list services — **ONE-HOME** (service layer, §1b). |
| `GET /broker/accounts\|positions\|status\|quote\|orders/history\|activities\|watchlists\|alerts` | No broker/mode params (selected broker) | Resolution not line-verified — **UNKNOWN**. |
| `POST /api/schedules/create` (+ trigger routes) | Caller-supplied `brokerId/mode/...` **stripped** as untrusted (`schedules.ts:~2139`) | Server-resolved; unconfigured → one-home; unreadable store → `"etrade"` literal — see §4b. |
| `POST /api/research/run` (OODA) | Per the coordinator's 2026-11-23 survey note (not re-traced here): page posts explicit selection, ledger posts `{}` and inherits tenant default | **Not re-verified in this pass** — cite only as second-hand; needs its own read-back. |
| `GET/POST /api/tenant/settings/providers` | `brokerId` / `dataProviderId` (setters) | GET absent row → `DEFAULT_TENANT_PROVIDERS` (**ONE-HOME**, `tenantProviders.ts:115-121` + `commercialPorts.ts:209`). |
| `POST /broker/order/preview` legacy E*TRADE routes (`/api/etrade/order/*`) | Broker fixed `etrade` | Env default not re-verified — **UNKNOWN** (placement env). |

---

## 7. Consolidated list of NON-CONFORMING seams (anything not ONE-HOME)

Each item: file:line + what happens instead of the one home.

1. `src/services/tenantProviders.ts:174-175` — `resolveTenantBroker` falls back to literal `"alpaca"` if the configured default is not a known broker (latent; unreachable while vocabulary validates).
2. `src/config/tradingAgentConfig.ts:44` — `defaultProvider: "alpaca"` literal baseline (env-overridable, never reads `vocabularyDefaults()`).
3. `src/agents/trading-agent.ts:452` — `resolveTradingPlatform`: `providerId ?? config.defaultProvider` (terminal default for every TradingAgent call, incl. `TradingTradeWorkflow` settle and the orchestrator trade path).
4. `src/agents/copilotTradingMode.ts:52,107` — `COPILOT_BROKER_ID = "alpaca"` literal; stored selection ?? literal (Stock Copilot cycle).
5. `src/trading/alpaca/credentials.ts:45-59` — `alpacaTradingSide`: pin → `TEST`/`PROD` → base-URL inference → literal `"paper"`; inference can yield **live** from a live base URL with no pin.
6. `src/trading/alpaca/optionsData.ts:127-152` — `resolveAlpacaTradingBase`: same pin/inference chain (drives scheduled-run effective mode).
7. `src/services/tradingRunOutcome.ts:76-91` — `alpacaModeFromEnv`: `ALPACA_TRADING_TYPE` → `STOCK_COPILOT_MODE` → literal `"paper"`.
8. `src/agents/routes/brokerEnvironment.ts:91-102` — `resolveSharedTradingEnvironment`: stored env else literal `"TEST"` (→ paper); used by the copilot, Public tools, broker-order routes, and goal-leg dispatch.
9. `src/mcps/openaimp/marketDataCommands.ts:457` (+ `~638`) — `alpaca_place_order`: `mode` param is the operation-mode switch (default `"mcp"`); trading paper/live comes from the Alpaca env chain (items 5–6), never the vocabulary.
10. `src/mcps/openaimp/etradeCommands.ts:485` — notification env `(ETRADE_ENVIRONMENT || "sandbox")` literal; placement-env default untraced (**UNKNOWN**, `src/trading/etrade/platform.ts:181` `resolveEnvironmentConfig`).
11. `src/mcps/openaimp/publicCommands.ts:53-68` — `publicPlatform` mode via stored-env/`TEST` resolver (item 8); `TEST` placement refused.
12. `src/agents/routes/brokerOrders.ts:231` — order execute: legacy draft rows without a broker default to literal `"etrade"`.
13. `src/agents/routes/brokerOrders.ts:104-105,227-228` — order preview/execute mode via `resolveTradeEnvironmentFromSettings` + `modeFromEnvironment` (`TEST` literal → paper).
14. `src/agents/routes/brokerOrders.ts:236-242` — `POST /broker/order/preview` **REFUSES** (400) when `body.broker` is missing instead of resolving the tenant broker.
15. `src/agents/routes/schedules.ts:85` — `LEGACY_UNREADABLE_BROKER = "etrade"`; creation with an unreadable broker store stamps `etrade` (+ mode via `tradingTypeFor("etrade", env)`). **Not covered by #6301** (creation-time stamp, never blank).
16. `src/services/scheduledBrokerGuard.ts:79-~115` — `guardScheduledBrokerAuth`: unconfigured / unreadable broker → `legacy: true`, i.e. the **E*TRADE preflight** runs for a tenant with no broker selection. **Not covered by #6301.**
17. `src/agents/orchestrator.ts:1872-1905` — `enforceScheduleBinding` **REFUSES** (skip, `FAILURE_ACCOUNT_BINDING_MISSING`) on any blank tuple field instead of defaulting. Covered-by-#6301-pending (repair should make it unreachable).
18. `src/services/scheduledEffectiveMode.ts:63-90` — `resolveScheduledEffectiveMode`: mode never from `vocabularyDefaults().mode`; alpaca via base resolver (item 6), non-alpaca requires `TEST`/`PROD` env else `undefined`.
19. `src/services/runBrokerContext.ts:89-115` — `resolveRunBrokerContext`: unresolvable mode **throws** `FAILURE_BROKER_UNAVAILABLE` instead of defaulting to one-home paper.
20. `src/workflows/sagaTradeLeg.ts:62,363` + `src/agents/routes/sagaEntry.ts:130-205` — saga trade leg takes provider **only** from caller-supplied `tradeIntent.provider`; no inheritance from the originating job's broker/mode; absent → config literal `"alpaca"` (item 3). **Inheritance gap.**
21. `src/services/brokerOrderCreate.ts:89-95` — neutral create resolves selection ?? `undefined`, leaving the terminal default to the config literal (item 3).
22. `src/mcps/openaimp/meshDoorCommands.ts:475-530` — `propose_stock_trade` / `propose_options_trade`: same presence-aware-then-literal chain as item 21.
23. `src/services/orderCancellation.ts:912,941` — cancel-record mode falls back to `alpacaModeFromEnv` (item 7, literal `"paper"` tail).
24. `src/agents/orchestrator.ts:1230-1244` — `runPipelineJobSchedule`: schedule payload carries no broker/mode; downstream job-spec resolution **UNKNOWN** (not traced). **Not covered by #6301.**
25. `src/mcps/openaimp/agenticPaymentCommands.ts:98,334` — paid tools: `mode` is the `mcp|rest` envelope switch (default `"mcp"`), a different axis; which broker's chains the paid screen reads is **UNKNOWN**.
26. `src/services/createCheckoutPorts.ts:90` — Stripe test/live key selection (`StripePaymentStrategy.resolveApiKey`) **UNKNOWN** (rule not read in this pass).
27. `src/agents/routes/brokerReads.ts` — `/broker/*` read routes' broker resolution **UNKNOWN** (not line-verified in this pass).
28. `src/mcps/openaimp/meshDoorCommands.ts:1420-1435` — `run_options_strategy_screen` `broker?`/`mode?` defaults ("tenant's broker" / "resolved for the broker") stated in descriptions only; execute-path defaulting **UNKNOWN** (not traced).
29. `src/agents/routes/schedules.ts:2428,2468,2897` — trigger routes replay stored payloads verbatim; a blank stored broker/mode reaches the fire-time guard unchanged. Covered-by-#6301-pending (stored-record repair) only.
30. `src/services/scheduledTasks.ts:533-538` + `src/services/scheduledTasks.ts:2903+` (`autonomousOptionsAnalysis`) — scheduled-run mode is the *effective* mode (items 18–19), so a scheduled Alpaca run with a live base URL and no pin can execute **live** while its schedule says paper; the run record carries `modeSource` (`pin|selection|inference`) as the audit trail.

## 8. What IS conforming (for balance)

- Neutral broker-order services (`brokerOrderPreview/Cancel/Replace`, `brokerOrderCancel.ts:103,249,357,444`, `brokerOrderReplace.ts:143`, `brokerOrderPreview.ts:148`) — `resolveTenantBroker` → one home.
- Schedule creation, unconfigured leg (`schedules.ts:2078-2084`) — `defaultBrokerId()` / `defaultTradingMode()`.
- `resolveScreenSelection` unconfigured leg (`providerConnections.ts:321-322`) and goal-leg dispatch unconfigured leg (`goalLegHostDispatch.ts:162`) — vocabulary defaults.
- Scheduled-run *broker* resolution (`runBrokerContext.ts:89`, `scheduledTasks.ts:533-538`) — `resolveTenantBroker`.
- Notification/record-only fallbacks (`orderExecutionNotifier.ts:117`, `tradingRunOutcome.ts:114-115`) — `vocabularyDefaults()`.
- `DEFAULT_TENANT_PROVIDERS` / tenant settings GET absent-row (`commercialPorts.ts:209`, `tenantProviders.ts:115-121`) — vocabulary getters.
- PaymentWorkflow / saga params carry no broker/mode to get wrong (N/A by construction), and all named MCP trade tools are synchronous, never queued (`asyncJobModes.ts:301-437`).

## 9. Caveats / what was not verified in this pass

- `POST /api/research/run` (OODA entry points) — not re-traced; the coordinator's 2026-11-23 note (both entries → one handler → tenant default) is second-hand here.
- Job-definition binder call site for `resolveJobSubset` (job-spec broker/mode defaults) — function verified, wiring not traced.
- E*TRADE platform placement-env default (`resolveEnvironmentConfig`, `src/trading/etrade/platform.ts:181`) and Stripe test/live key rule — function names located, bodies not read.
- `/broker/*` read routes' broker resolution call site — not line-verified.
- `run_options_strategy_screen` execute-path broker/mode defaulting — descriptions only.
- Baseline schedules other than the strategy scan (`ensureStaleSweepSchedule`, IV-history baseline) were not traced for broker/mode stamping.
