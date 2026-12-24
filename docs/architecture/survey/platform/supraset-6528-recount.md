---
type: survey
status: snapshot
domains: [platform]
capabilities: [SupraSet]
issue: "#6528"
adr: []
---

# #6528 Phase 1 recount — contexts, resolvers, vars, read sites

**Status as of promotion (2026-12-11):** historical snapshot on `e5541ff`
(2026-11-25), completed as a record. The pins this recount seeded have
landed (`tests/worker_var_count_6528.test.ts`,
`tests/universal_context_census_6528.test.ts`,
`tests/universal_resolver_census_6528.test.ts`, all in `test:pins`); the
landed pin headers and `docs/architecture/survey/6528-census-seed.md` are
the authority for the seeded numbers, which supersede this recount where
they differ (context seed 211, not 209; resolver seed 596, not 594 — the pin
scan found a fourth interface declaration this recount missed). The §5
recommendations were decided at seed time in those headers (server
`OfferContext` excluded; 51 live vars / 53 keys; secrets count recorded, not
pinned from code). Later phases moved the totals (Phase 5, #6983: contexts
211 → 128). #6528 remains open; any remaining census work is owned there.
Counts below are the 2026-11-25 measurement, not current state.

- **Worktree:** `~/workspace/universal-context-docs`, HEAD `e5541ff` (`test(6509): align Public chat wiring with the neutral tools`, 2026-11-25 18:23 UTC)
- **Baseline:** surveys written against main `3e516f1c` (docs in `docs/architecture/survey/`: `context-survey-rca-plan.md`, `resolvers-and-issues-survey.md`, `copies-and-overlaps.md`, plus `domain-attribution.md` / `target-state-counts.md`)
- **Task:** read-only recount for Qunsultant/cfagent issue #6528 (Phase 1 Config: census + pins). No repo files modified, no branches/PRs/issues, no `git push`.
- **Method caveat (important):** `3e516f1c` was absent from this shallow clone, a fetch-by-SHA failed (`couldn't find remote ref`), and a deepen-fetch brought the object in but a security notice barred running `git diff`/`log`/`checkout` on the fetched content. **No git diff against `3e516f1c` was performed and the baseline commit was never checked out.** Deltas below were therefore derived by verifying every baseline inventory entry (the survey docs itemize them with file:line) against the `e5541ff` working tree, plus exhaustive greps for definitions not in the baseline inventory. The working tree was not touched; only `/tmp` scratch files and this deliverable were written.

## Headline numbers

| # | Recount on `e5541ff` | Baseline (`3e516f1c`) | Delta |
|---|---|---|---|
| 1 | **Contexts: 209 app-created, 3 platform-provided, 0 test-only** | 209 / 3 / 0 | **0 / 0 / 0** |
| 2 | **Resolvers: 594 total** = 564 standalone + 18 class methods + 9 Resolver types + 3 interface declarations | 587 (= 557 + 18 + 9 + 3) | **+7** (all standalone; all #6482) |
| 3 | **Read sites (baseline method): 32** direct `env.<VAR>` line-hits in 16 files + **0** literal string-keyed reads. **Complete accounting: 66 read lines** (65 code + 1 comment), 50 of 51 vars read, **WORKSPACE_ROOT only with zero reads of any kind** | 32 direct; 37 of 52 zero direct reads | **0** on the baseline method; see §3 for the corrected accounting (23 `env?.VAR` + dynamic reads the baseline grep missed) |
| 4 | **Wrangler text vars: 51 live** (53 keys = 51 real + 2 `_comment_*`, excluded). **Secrets: not in the repo — no count asserted from code** | 52 text vars; 40 secrets | **−1** vs the stated "52" — see §4: the survey's own §1.5 inventory says 51; the "52" does not reproduce |

## 1. Contexts — 209 / 3 / 0, delta 0

Counting rule applied: `context-survey-rca-plan.md` §0, **as the survey applied it** (see the boundary note below — the literal §0 wording would count more; the survey's itemized practice is what the 209 rests on).

### 1.1 Category recount (all inventory items verified present on `e5541ff`)

| Category | Baseline | Recount | How verified |
|---|---:|---:|---|
| Tier A execution/identity | 17 (15 named + 2 unitemized) | **17** | All 15 named (name,file) pairs found, incl. all 6 `ScreenerExecutionContext` mirrors (`scheduleMaintenance.ts:35`, `orchestrator.ts:286`, `screenerResearch.ts:90`, `schedules.ts:267`, `copilotChannels.ts:131`, `stockCopilot.ts:124`) plus `ExecutionContext`, `ExecutionAccountContext`, `RunBrokerContext`, `ChainExecutionContext`, `ShardChainContext`, `JobStepContext`, `RunContext`, `PipelineStageContext`, `TradingServiceContext`. The 2 unitemized shapes are still unitemized — caveat inherited, not resolved. |
| Tier B orchestrator DI ports | 26 | **26** | All 26 (name,file) pairs found. |
| Route contexts | 56 shapes (+1 alias = 57 names) | **56** | All 57 names found in `src/agents/routes/`; `BrokerOrderRouteContext` (`brokerOrders.ts:91`) is still the `= EtradeBrokerRouteContext` alias, i.e. not a new shape. Route files total 84 (57 defining + 27 not), same as baseline; no new `*RouteContext`/`*Context` definition in any route file. |
| Security (beyond `ExecutionContext`) | 21 | **21** | 20 named items verified present (incl. `TenantProviderContext`, `PlatformIdentity` — the latter is not a `*Context` name, verified separately at `src/services/platformIdentity.ts:194`). The 21st is unitemized in the baseline (same ±1 the baseline docs themselves flag — `domain-attribution.md` names `PlatformContextFacts` / `EvaluateExecutionContextResult` as gap candidates; **both still exist** on `e5541ff`, so the 21 holds whichever one it is). |
| MCP | 2 | **2** | `McpToolContext` (`src/patterns/interfaces.ts:23`), `OpenaimpMcpHandlerContext` (`src/mcps/openaimp/handler.ts:94`). |
| Services inputs/results | 2 | **2** | `ResolveRunBrokerContextInput` (`src/services/runBrokerContext.ts:65`), `ValidatedExecutionAccountContext` (`src/services/accountBindings.ts:591`). |
| Config / env objects | 77 | **77** | Every named component verified present (see §1.2). No new counted config object added; no named one removed. |
| Client React contexts | 3 | **3** | `createContext` consts verified: `PageChromeContext` (`PageShell.tsx:22`), `ToastContext` (`Toast.tsx:59`), `ChainContext` (`OptionsResearchPanel.tsx:503`). |
| Client data shapes | 5 | **5** | `ScanRunContext`, `OfferContext` (client, `commercialApi.ts:572`), `PlatformContext`, `ScheduleRowContext`, `TradeOrderContext` — all present. See the server-`OfferContext` judgment call in §1.3. |
| **Total app-created** | **209** | **209** | 127 inventoried (name,file) pairs, **0 missing**; +2 unitemized Tier A +1 unitemized security = 209. |
| Platform-provided | 3 types / 5 sites | **3 / 5** | Workers `ExecutionContext` at `scheduled` (`server.ts:384`), `queue` (`:389`), `email` (`:370`); `DurableObjectState` constructors (`sessionStore.ts:181`, `aiSearchAgent.ts:86`, `research-agent.ts:223`); Agents-SDK `AgentContext` imported from `"agents"` (`orchestrator.ts:1`). No `fetch`-handler `ctx`, no `alarm()` handler — unchanged. |
| Test-only | 0 | **0** | Statement-position grep for `(interface|type) *Context` definitions under `tests/` returns nothing (all hits are `import type {...}` of production types). |

Line shifts observed (definitions present, line moved): `orchestrator.ts` mirror 285→286; `schedules.ts` mirror 252→267 and `SchedulesRouteContext` 255→270. No definition was removed or added in the counted categories.

### 1.2 Config subtotal (77) — components verified, decomposition caveat

Verified present on `e5541ff`: `Env` (`src/types.ts:3`); `ResolvedEnvironment` (`src/config/environment.ts:21`, with `EnvironmentETradeConfig` `:4` and `EnvironmentPaymentsConfig` `:14` as sub-interfaces); `EtapiConfig` + **16** sub-interfaces (`src/config/etapiConfig.ts:15–308`, counted); `OtelFileConfig` (`otelModes.ts:176`) + `OtelConfigPort` (`otelConfigPort.ts:232`); `FeatureFlagPort` + `FeatureEvaluationContext` (`featureFlagPorts.ts:221` / `:196`); `PriceCatalogue` + `PriceEntry` (`priceCataloguePorts.ts:217` / `:173`); **25** `*Modes` files in `src/config/`; **18** `config/*.json` files; `environment.config.json`; `wrangler.jsonc` vars+bindings; all 24 misc `*Config` objects named in §1.5 (`SessionStoreConfig`, `PlatformContextCacheLimits`, `CommercialDefaults`, `JobCatalogueFile/Entry/Agent`, `TradingAgentConfig`, `ResearchJobConfig`, `BrokerRegistryEntry`, `BrokerAssetAccountRegistry`, `HeartbeatWatchdogConfig`, `HeartbeatDueCheckConfig`, `LifecycleDefaults`, `ProfileLimits`, `SessionLimits`, `Vocabulary`, `ChannelBrokersConfig`, `IdpProfileConfigShape`, `OrderCapabilities`, `ShardPacing`, `SloThresholds`, `AnalyticsLakeConfig`, `OpportunityHuntLevelConfig`, `ResearchRules`).

**Decomposition caveat (pin author must resolve explicitly):** the survey's own arithmetic does not pin down which misc objects are inside the 77. The §0 enumeration sums to 70 before misc (1 Env + 1 ResolvedEnvironment + 17 Etapi + 2 OTEL + 2 flags + 2 price + 25 Modes + 18 JSON + 2 file/wrangler), implying **7** misc — but §1.5 says the 2 reader-less JSON files (`auto-merge.json`, `options-reports.json`) are excluded, which would make it 68 + **9** misc. The total is 77 either way and nothing in it changed (all named items present, no new counted item), but a pin that recomputes the 77 from parts must state which JSON/misc reading it uses. New files since baseline: `src/config/` grew 72 → 75 files (`scheduleFiringKillSwitch.ts`, `scheduleFiringRateAlert.ts`, `scheduleFrequencyFloor.ts`, all #6482) — **none defines a counted `*Config`/`*Context` type** (only consts + a `*Source` union), so no count effect.

### 1.3 Boundary items — excluded under the survey's applied practice (named so the pin can be written to the same practice)

A repo-wide grep for `(interface|type) *Context*` in `src/` returns 250 lines; after removing 26 import-line false positives, 224 true declarations. Of those, 127 are the inventoried pairs above and the rest are either multi-line-import continuations or the following **excluded** items. They existed at baseline as boundary items (several are named as such in `domain-attribution.md`: "`ResolvedRunContext`, `ExpandGraphContextOptions` / `ExpandGraphContextResult` / `GraphContextRow` are real `*Context*` interfaces the context survey excludes under its inputs/results rule. Counting any of them would push the context total past 209") and none sits in a file touched by the 7 post-baseline commits (verified: no file defining these references post-baseline issues #6482/#6506–#6509; the options-related ones reference only older issues, e.g. `StrategyContext` cites #534/#1654, `DataRunContext` the #3990-era provider contract).

- **Inputs/results/deps/outcomes/deny-codes (excluded by §0: "counted only where listed in the services/security rows"):** `ResolveScreenExecutionContextInput` (`providerConnections.ts:472`), `ContextLimitedRawOptionsIdeasInput` (`llmIdeas.ts:67`), `RecordCfpayLedgerRowContextDeps` (`cfpayLedger.ts:269`), `ContextDenyCode` (`executionContext.ts:198`), `PlatformContextDenyCode` (`platformContext.ts:174`), `ApiRequestContextDenyCode` (`apiRequestContext.ts:74`), `McpToolContextDenyCode` (`mcpToolContext.ts:110`), `ResolveExecutionContextResult` (`executionContext.ts:229`), `NarrowExecutionContextResult` (`:523`), `LedgerWriteContextHeaderResult` (`commercialExecutionContext.ts:173`), `ObserveLedgerWriteContextOutcome` (`:288`), `PlatformContextReResolutionEvent` (`platformContext.ts:112`), `PlatformContextFacts` (`:199`, non-exported), `EvaluateExecutionContextResult` (`executionContext.ts:842`), `ExecutionContextMode` (`:829`).
- **Domain-internal parameter objects (same kinds as the documented boundary items — aspects, observability, messaging, retrieval, recommendation, portfolio, data-provider runs):** `TurnContext` (`actorPorts.ts:89`), `AspectContext` + `AgentAspectContext` (`loggingAspect.ts:21` / `:215`), `TransactionContext` (`transactionAspect.ts:89`), `TraceContext` (`observabilityPorts.ts:46`), `ObservabilityAspectContext` (`observability/aspects.ts:44`), `StructuredLogContext` (`structuredLogger.ts:39`), `JobContext` (`messagingPorts.ts:212`), `ParamDerivationContext` (`jobDefinitionParamRegistry.ts:13`), `ResolvedRunContext` (`providerCapturePorts.ts:197`), `ExpandGraphContextOptions` / `ExpandGraphContextResult` (`hybridRetrieval.ts:107` / `:112`), `GraphContextRow` (`retrievalPorts.ts:85`), `GateContext` (`researchGates.ts:85`), `RankingContext` + `KernelGateContext` (`recommendationKernel.ts:799` / `:668`), `StageChainPlanContext` (`screenerFollowups.ts:385`), `OptionsRunAlertContext` (`optionsRunAlertFormat.ts:17`), `PortfolioContextMarker` / `PortfolioContextSnapshot` / `PortfolioContextFlag` (+ `PortfolioContextFlagKind`) (`portfolioContextRanking.ts:135` / `:143` / `:33` / `:29`), `DataRunContext` (`dataProviders/contract.ts:224`), `StrategyContext` (`strategies/types.ts:24`), `OmnichannelContext` (`unifiedOptionsService.ts:96` — a channel string union, not an object), `ContractScreenContext` (`optionsScreener.ts:947`).
- **Shapes of counted items, not separate definitions:** `ChainContextValue` (`OptionsResearchPanel.tsx:493`, the shape of counted `ChainContext`), `PlatformContextResponse` (`platformContextStore.ts:27`, underlying type of counted `PlatformContext`), `ContextStripProps` / `ContextStripChangeTone` (`ContextStrip.tsx:7` / `:5`, UI component props).
- **⚠️ One judgment call that moves the headline — server `OfferContext` (`src/services/upgradeOffers.ts:758`):** a second, distinct `OfferContext` definition (`{ trigger, shownAtMs? }`, the audit-only payload the client passes to the mint routes; the counted client one is `commercialApi.ts:572`). It predates the baseline (file references only #3241/#3246/#3247/#3289) — i.e. the baseline survey missed it, it is not new. Under §0 it is an *input* not listed in the services/security rows, so the survey's practice excludes it and the total stays **209**. **If the pin author counts it, the total is 210.** This must be decided explicitly when the pin is written; it is the only found item where the choice changes the headline.

## 2. Resolvers — 594 total, delta +7

| Component | Baseline | Recount | Delta |
|---|---:|---:|---:|
| Standalone `resolve*` functions / const arrows (+ 5 `create*Resolver` factories), overload-collapsed | 557 | **564** | **+7** |
| `resolve*` class methods | 18 | **18** | 0 |
| `*Resolver` type/interface definitions | 9 | **9** | 0 |
| `resolve*` interface method declarations | 3 | **3** | 0 |
| **Total** | **587** | **594** | **+7** |

Verification: the 557 baseline rows (extracted from `resolvers-and-issues-survey.md` §3) were checked by (name,file) against `src/` — **0 missing**, including all 5 `create*Resolver` factories (`createPortThinkEmailResolver` `agentEmailRouting.ts:189`, `createMeterTierResolver` `routes/meter.ts:82`, `createPayPerRunPaymentResolver` / `createBundlePaymentResolver` `refundPaymentIntent.ts:91` / `:145`, `createSubscriptionPaymentResolver` `refundService.ts:126`). Overload signatures collapsed (13 overload lines excluded: `resolveEtradeRestSwitch`, `resolveMarketDataRestSwitch` et al.). All 18 class methods verified at their sites (one line shift: `resolveMany` `strategies/registry.ts:46`→`:51`); all 9 Resolver types and all 3 interface declarations (`resolveId` `runRegistryPorts.ts:139`, `resolveSymbols` `retrievalPorts.ts:107`, `resolveStage` `agentScheduleCapability.ts:593`→`:599`) verified; no new Resolver type exists (remaining hits are imports).

### 2.1 The 7 new standalone resolvers (all #6482, runaway-alarm-loop configuration)

Each was body-read: all apply a priority cascade / env-parse-with-validation / defaulting, i.e. they meet the survey §1 definition.

| # | Name | Definition | What it resolves |
|---|---|---|---|
| 1 | `resolveScheduleFiringEnabled` | `src/config/scheduleFiringKillSwitch.ts:52` | firing-enabled from already-read sources: managed > env > default ON |
| 2 | `resolveScheduleFiringRateAlertThreshold` | `src/config/scheduleFiringRateAlert.ts:35` | alert threshold from env (count, 0 = disabled), validated, default 120 |
| 3 | `resolveScheduleFiringRateAlertWindowMinutes` | `src/config/scheduleFiringRateAlert.ts:45` | alert window from env (minutes), validated, default 60 |
| 4 | `resolveScheduleMinIntervalSeconds` | `src/config/scheduleFrequencyFloor.ts:50` | floor from already-read sources: managed > env > default (monthly, 2,592,000 s) |
| 5 | `resolveEffectiveScheduleFloor` | `src/services/scheduleControls.ts:102` | effective floor: managed > env carrier > default, with source + per-source values |
| 6 | `resolveEffectiveScheduleFiringEnabled` | `src/services/scheduleControls.ts:141` | effective kill-switch: managed > env carrier > default ON, with source + per-source values |
| 7 | `resolveScheduleControlsView` | `src/services/scheduleControls.ts:402` | controls view from store + env + list items (composes 5, 6 and the rate-alert resolvers; same kind as counted `resolveScheduleChannelFlagsView` / `resolveJobListEnvelope`) |

No other new standalone resolver exists in `src/`: the other post-baseline files (`researchDiscovery.ts`, `researchPipeline.ts`, `strategyEngine.ts`, `strategies/registry.ts`, `optionsEconomics.ts`, `optionsStrategyVocabulary.ts`, `brokerToolNames.ts`, `agentScheduleCapability.ts`, `unifiedScheduleManagement.ts`, `orchestrator.ts`, `schedules.ts`, `chatPrompt.ts`, etc.) contain only baseline resolvers or calls. (`resolveScoreWeights` / `resolveNoViewScoreWeights` in `strategyEngine.ts:354` / `:381` are baseline rows, line-shifted +1.)

### 2.2 Leftovers examined and NOT counted (baseline practice preserved)

- **Aliases (0 definitions, survey §4):** `resolveTradeEnvironmentFromSettings` (`brokerEnvironment.ts:105`, `= resolveSharedTradingEnvironment`), `resolveCanonicalWorkspacePath` (`routes/workspace.ts:28`, `= resolveThinkWorkspacePath`).
- **DI-fallback bindings (survey §1 borderline — 4 same-shaped bindings NOT counted, while 3 in `otelAlerting.ts` ARE counted):** `resolveIdentity` (`platformContext.ts:233`), `resolvePlatform` (`brokerChainSourceResidency.ts:104`), `resolveSymbols` (`meshOptionsStrategyDoor.ts:302`), `resolveUserLogin` (`screenerQueueConsumer.ts:44`). **Sensitivity preserved: re-adjudicating the boundary uniformly moves the standalone total by −3 (all out: 561) or +4 (all in: 568); the pin must state the boundary.**
- **Not functions:** `resolveInput` (`mcpToolContext.ts:309`, a `const` holding the built input object), `resolveRoles` (`mcpToolContext.ts:330`, a `const` holding the result of a `rolesForMcpContext(...)` call).
- Generic `resolve()` methods (8, survey §4) and Resolver-typed object-field implementations remain excluded, as in the baseline.
- Other line shifts noted: `resolveScheduleUpdate` `unifiedScheduleManagement.ts:2512`→`:2664`.

## 3. Read-site inventory — the 51 vars

### 3.1 Baseline-method accounting (what the survey counted)

- **Direct `env.<VAR>` reads: 32 line-hits in 16 files — verified exactly** (same files, same per-var counts as the baseline: `APP_NAME` 5, `IAAA_GRANT_DEFAULT_EXPIRY_DAYS` 5, `IAAA_BOOTSTRAP_ADMINS` 4, `AI_MODEL` 3, `SOCIAL_POSTING_ENABLED` 3). Full list in §3.3.
  - Precision note: the 32 lines contain **35 occurrences** (3 lines read the var twice: `createStoreOperatorsPorts.ts:33`, `social/publisher.ts:323`, `:327`), and **1 line is a doc comment, not a read** (`chatPrompt.ts:356`, `* Math.max(1, Math.min(10, Number(env.MAS_MAX_STEPS || 6))).` — the real read is `:361`). True runtime reads: **34 occurrences across 31 code lines**.
- **Literal string-keyed reads: 0.** `env["NAME"]` 0; `readSettingRaw("KEY")` 0 for all 52 names (only 3 literal `readSettingRaw("...")` call sites exist in `src/`, keys `stock_copilot:pause_until`, `stock_copilot:chat_execution_mode`, `stock_copilot:around_the_clock` — setting keys, never var names); `process.env.VAR` 0; `process.env["VAR"]` 0. No `process.env` read of any of the 51 vars exists anywhere in the repo (the only `process.env.*` hits are tests touching `CFAGENT_NEWS_SENTIMENT` / `CFAGENT_DEMO_CALIBRATED_CHAINS`, different vars).
- **Baseline-method total: 32 + 0 = 32. Zero-direct-read vars: 37 — matches the baseline exactly.**
- Outside `src/`: no production reads; `tests/paid_screen_stock_routes_2373.test.ts:818` / `:843` only *assign* `env.SCREENER_ND_MODE = "on"` as test setup.

### 3.2 Complete accounting (all read forms in `src/` — what Phase 3 must actually migrate)

The baseline's plain-`env.VAR` grep misses two further direct forms and the dynamic forms. Including them:

| Form | Code lines | Notes |
|---|---:|---|
| Direct `env.VAR` (code lines only) | 31 | §3.3 list minus the 1 comment line |
| Optional-chain `env?.VAR` | 23 | §3.4 list |
| Optional-chain via alias (`record?.VAR`, `e?.VAR` where the receiver is `env as Record<…>`) | 3 | `asyncJobs.ts:653` (`record?.CF_DEPLOY_VERSION`), `aiSearchCache.ts:38` / `:39` (`e?.AI_SEARCH_CACHE_TTL_MS` / `e?.AI_SEARCH_CACHE_MAX_ENTRIES`) |
| Dynamic string-keyed (constant / template / map / engine) | 8 | §3.5 list |
| **Total distinct code lines reading ≥1 var** | **65** | (+1 comment line = 66 lines mentioning a read) |
| Per-var line attributions (shared lines counted once per var they read) | 79 | |
| Vars read by ≥1 form | **50 of 51** | |
| **Vars with zero reads of any kind in `src/`** | **1: `WORKSPACE_ROOT`** | No occurrence of the bare name anywhere in `src/` (only `THINK_WORKSPACE_ROOT`, a different code constant); only occurrence repo-wide besides `wrangler.jsonc:570` is none. |

### 3.3 The 32 direct `env.<VAR>` hits (var, file:line)

| Var | File:line |
|---|---|
| `AI_SEARCH_INSTANCE` | `src/agents/aiSearchPaths.ts:447` |
| `APP_NAME` | `src/security/githubOAuth.ts:228`, `:401`, `:414`, `:425`; `src/server/routes/core.ts:372` |
| `MAS_MAX_STEPS` | `src/agents/chatPrompt.ts:356` *(doc comment, not a read)*, `:361` |
| `AI_MODEL` | `src/agents/routes/etradeOptions.ts:473`; `src/agents/routes/etradeOptionsEvaluate.ts:442`, `:583` |
| `CF_WALLET_FACILITATOR` | `src/agents/payments-agent.ts:260` |
| `IAAA_WIRED_FRESHNESS_MS` | `src/server/auth.ts:120` |
| `IAAA_GRANT_DEFAULT_EXPIRY_DAYS` | `src/agents/routes/serviceUser.ts:289`; `src/server/routes/auth.ts:929`, `:1736`, `:3656`, `:3906` |
| `IAAA_BOOTSTRAP_ADMINS` | `src/security/iaaaLogin.ts:754`, `:935`; `src/security/storeOperatorGate.ts:135`; `src/server/routes/auth.ts:3005` |
| `IAAA_STALE_CLEANUP_MODE` | `src/security/iaaaLogin.ts:774`; `src/server/routes/auth.ts:3295` |
| `IAAA_MEMBERSHIP_INDEX_REPAIR_MODE` | `src/server/routes/auth.ts:3253` |
| `COMMERCIAL_STORE_OPERATORS` | `src/data/createStoreOperatorsPorts.ts:33` *(var occurs twice on this line)* |
| `SOCIAL_POSTING_ENABLED` | `src/agents/social/publisher.ts:327` *(twice on this line)*; `src/agents/socialAgent.ts:162`; `src/features/envFeatureFlagAdapter.ts:103` |
| `SOCIAL_LIVE_PUBLISHING` | `src/agents/social/publisher.ts:323` *(twice on this line)*; `src/agents/socialAgent.ts:163` |
| `FEATURE_SCREENER` | `src/features/envFeatureFlagAdapter.ts:191` |

16 files: `src/agents/aiSearchPaths.ts`, `src/agents/chatPrompt.ts`, `src/agents/payments-agent.ts`, `src/agents/routes/etradeOptions.ts`, `src/agents/routes/etradeOptionsEvaluate.ts`, `src/agents/routes/serviceUser.ts`, `src/agents/social/publisher.ts`, `src/agents/socialAgent.ts`, `src/data/createStoreOperatorsPorts.ts`, `src/features/envFeatureFlagAdapter.ts`, `src/security/githubOAuth.ts`, `src/security/iaaaLogin.ts`, `src/security/storeOperatorGate.ts`, `src/server/auth.ts`, `src/server/routes/auth.ts`, `src/server/routes/core.ts`.

### 3.4 The 26 optional-chain reads (`env?.VAR` + aliased `?.VAR`)

| Var | File:line |
|---|---|
| `AI_SEARCH_INSTANCE` | `src/agents/aiSearchPaths.ts:574`, `:826` |
| `AI_SEARCH_CACHE_TTL_MS` | `src/services/aiSearchCache.ts:38` (`e?.…`, `e = env as Record<…>`) |
| `AI_SEARCH_CACHE_MAX_ENTRIES` | `src/services/aiSearchCache.ts:39` (`e?.…`) |
| `KNOWLEDGE_SERVING_ENABLED` | `src/services/knowledgeCorpus.ts:217` |
| `AI_SEARCH_REPORT_INDEXING_ENABLED` | `src/agents/aiSearchPaths.ts:695` |
| `AI_SEARCH_CORPUS_INDEXING_ENABLED` | `src/agents/aiSearchPaths.ts:717` |
| `STOCK_COPILOT_PAPER_ENABLED` | `src/services/stockCopilot.ts:159` |
| `STOCK_COPILOT_AROUND_THE_CLOCK` | `src/services/stockCopilotSessions.ts:153`, `:185` |
| `TICKER_PUSH_INTERVAL_S` | `src/agents/ticker-agent.ts:148` |
| `TICKER_PUSH_STALE_AFTER_INTERVALS` | `src/agents/ticker-agent.ts:133` |
| `AI_MODEL` | `src/agents/model.ts:32`, `:34` |
| `CF_WALLET_NETWORK` | `src/mcps/scanner/cloudflareWalletsScanner.ts:52`, `:147`, `:181` |
| `CF_WALLET_FACILITATOR` | `src/mcps/scanner/cloudflareWalletsScanner.ts:56` |
| `IAAA_WIRING_ENABLED` | `src/security/providers.ts:278` |
| `IAAA_ENABLED_PROVIDERS` | `src/security/providers.ts:291` |
| `IAAA_PDP_ENABLED` | `src/security/iaaaGithubEndToEnd.ts:176` |
| `SOCIAL_POSTING_ENABLED` | `src/agents/social/config.ts:74` |
| `SOCIAL_AUTONOMOUS_CHANNELS` | `src/agents/social/config.ts:77` |
| `SERVICE_USER_LOGIN` | `src/agents/routes/reports.ts:342`; `src/config/environment.ts:218` |
| `CF_DEPLOY_VERSION` | `src/agents/orchestrator/asyncJobs.ts:653` (`record?.…`, `record = env as Record<…>`) |

No destructured reads (`{ VAR } = env`) exist for any of the 51 vars.

### 3.5 Dynamic string-keyed reads (constant / template / map / engine)

| Site (file:line) | Form | Vars read |
|---|---|---|
| `src/actors/capabilityManifest.ts:563` | `env[AGENT_CAPABILITIES_DISABLED_ENV]`, const `= "AGENT_CAPABILITIES_DISABLED"` (`:201`) | `AGENT_CAPABILITIES_DISABLED` |
| `src/services/agentConfigResolver.ts:319` | `envRawValue(env, AGENT_CONFIG_PINS_ENV)` → `(env as Record<string, unknown>)[varName]` (`:305–312`); const `= "AGENT_CONFIG_PINS"` (`:264`) | `AGENT_CONFIG_PINS` |
| `src/config/screenerModes.ts:127` | Modes-engine binding `envVar: SCREENER_ND_MODE_SWITCH` (const `= "SCREENER_ND_MODE"`, `:59`); the generic switch engine reads `env[envVar]` | `SCREENER_ND_MODE` |
| `src/config/chatNlqModes.ts:192` | Modes-engine binding `envVar: CHAT_NLQ_MODE_SWITCH` (const `= "CHAT_NLQ_MODE"`, `:71`) | `CHAT_NLQ_MODE` |
| `src/services/copilotChannels.ts:268` | Modes-engine binding `envVar: COPILOT_CHANNELS_ENV` (const `= "COPILOT_CHANNELS"`, `:109`) | `COPILOT_CHANNELS` |
| `src/services/copilotVoiceBackend.ts:246` | Modes-engine binding `envVar: COPILOT_VOICE_BACKEND_ENV` (const `= "COPILOT_VOICE_BACKEND"`, `:81`) | `COPILOT_VOICE_BACKEND` |
| `src/client/pollingConfig.ts:168` | `raw[key] = env[envKey]` over `ENV_KEYS` map (`:76–94`) | `QUOTES_REST_FALLBACK_MS`, `QUOTES_WS_RECONNECT_BASE_MS`, `QUOTES_WS_RECONNECT_CAP_MS`, `OPTIONS_FLOWS_POLL_MS`, `OPTIONS_LATEST_POLL_MS`, `CHAT_AUTO_REFRESH_FLOOR_S`, `GOAL_TRACK_POLL_MS`, `GOAL_TRACK_DEADLINE_MS` (8 vars, 1 line) |
| `src/features/envFeatureFlagAdapter.ts:92` | `this.env[envKey]` with `` envKey = `FEATURE_${flag.toUpperCase()}` `` (`:91`) | all 7 `FEATURE_*` vars (1 line) |

Other `env[…]` lines in `src/` (57 total) read different vars via named constants (`ASYNC_JOB_MAX_RUNTIME_MINUTES`, `DLQ_DEPTH_ALERT_THRESHOLD`, `HEARTBEAT_*`, `RUN_LEDGER_*`, `SCHEDULE_LIST_*`, `SCHEDULE_*_SECTIONS`, `SCHEDULED_JOB_ALERT_*`, `SCREENER_DEFAULT_EXECUTION_MODE`, `WORKFLOW_RUNS_STAGE_READ_LIMIT`), generic `env[name]`/`env[key]`/`env[knob]` (job knobs, credentials, OTEL names), or bindings (`env["SAGA_WORKFLOW"]`, `env["EMAIL"]`) — none is one of the 51.

### 3.6 Per-var read table (all 51 vars)

Columns: D = direct `env.VAR` line-hits (the 32); O = optional-chain line-hits (the 26); Y = dynamic (constant/template/map/engine) line attributions; Tot = D+O+Y (per-var line attributions; shared dynamic lines count once per var).

| Var | D | O | Y | Tot |
|---|---:|---:|---:|---:|
| `AI_SEARCH_INSTANCE` | 1 | 2 | 0 | 3 |
| `AI_SEARCH_CACHE_TTL_MS` | 0 | 1 | 0 | 1 |
| `AI_SEARCH_CACHE_MAX_ENTRIES` | 0 | 1 | 0 | 1 |
| `KNOWLEDGE_SERVING_ENABLED` | 0 | 1 | 0 | 1 |
| `AI_SEARCH_REPORT_INDEXING_ENABLED` | 0 | 1 | 0 | 1 |
| `AI_SEARCH_CORPUS_INDEXING_ENABLED` | 0 | 1 | 0 | 1 |
| `STOCK_COPILOT_PAPER_ENABLED` | 0 | 1 | 0 | 1 |
| `STOCK_COPILOT_AROUND_THE_CLOCK` | 0 | 2 | 0 | 2 |
| `AGENT_CAPABILITIES_DISABLED` | 0 | 0 | 1 | 1 |
| `AGENT_CONFIG_PINS` | 0 | 0 | 1 | 1 |
| `CHAT_NLQ_MODE` | 0 | 0 | 1 | 1 |
| `SCREENER_ND_MODE` | 0 | 0 | 1 | 1 |
| `COPILOT_CHANNELS` | 0 | 0 | 1 | 1 |
| `COPILOT_VOICE_BACKEND` | 0 | 0 | 1 | 1 |
| `APP_NAME` | 5 | 0 | 0 | 5 |
| `QUOTES_REST_FALLBACK_MS` | 0 | 0 | 1 | 1 |
| `QUOTES_WS_RECONNECT_BASE_MS` | 0 | 0 | 1 | 1 |
| `QUOTES_WS_RECONNECT_CAP_MS` | 0 | 0 | 1 | 1 |
| `OPTIONS_FLOWS_POLL_MS` | 0 | 0 | 1 | 1 |
| `OPTIONS_LATEST_POLL_MS` | 0 | 0 | 1 | 1 |
| `CHAT_AUTO_REFRESH_FLOOR_S` | 0 | 0 | 1 | 1 |
| `GOAL_TRACK_POLL_MS` | 0 | 0 | 1 | 1 |
| `GOAL_TRACK_DEADLINE_MS` | 0 | 0 | 1 | 1 |
| `TICKER_PUSH_INTERVAL_S` | 0 | 1 | 0 | 1 |
| `TICKER_PUSH_STALE_AFTER_INTERVALS` | 0 | 1 | 0 | 1 |
| `MAS_MAX_STEPS` | 2 | 0 | 0 | 2 |
| `AI_MODEL` | 3 | 2 | 0 | 5 |
| `CF_WALLET_NETWORK` | 0 | 3 | 0 | 3 |
| `CF_WALLET_FACILITATOR` | 1 | 1 | 0 | 2 |
| `IAAA_WIRING_ENABLED` | 0 | 1 | 0 | 1 |
| `IAAA_WIRED_FRESHNESS_MS` | 1 | 0 | 0 | 1 |
| `IAAA_GRANT_DEFAULT_EXPIRY_DAYS` | 5 | 0 | 0 | 5 |
| `IAAA_ENABLED_PROVIDERS` | 0 | 1 | 0 | 1 |
| `IAAA_BOOTSTRAP_ADMINS` | 4 | 0 | 0 | 4 |
| `IAAA_STALE_CLEANUP_MODE` | 2 | 0 | 0 | 2 |
| `IAAA_MEMBERSHIP_INDEX_REPAIR_MODE` | 1 | 0 | 0 | 1 |
| `IAAA_PDP_ENABLED` | 0 | 1 | 0 | 1 |
| `COMMERCIAL_STORE_OPERATORS` | 1 | 0 | 0 | 1 |
| `SOCIAL_POSTING_ENABLED` | 3 | 1 | 0 | 4 |
| `SOCIAL_LIVE_PUBLISHING` | 2 | 0 | 0 | 2 |
| `SOCIAL_AUTONOMOUS_CHANNELS` | 0 | 1 | 0 | 1 |
| `SERVICE_USER_LOGIN` | 0 | 2 | 0 | 2 |
| `FEATURE_SCREENER` | 1 | 0 | 1 | 2 |
| `FEATURE_GOAL_WORKFLOW` | 0 | 0 | 1 | 1 |
| `FEATURE_PAYMENT_ASSURANCE` | 0 | 0 | 1 | 1 |
| `FEATURE_OPTIONS_SCREENER` | 0 | 0 | 1 | 1 |
| `FEATURE_MONETIZATION` | 0 | 0 | 1 | 1 |
| `FEATURE_SANDBOX` | 0 | 0 | 1 | 1 |
| `FEATURE_WORKSPACE` | 0 | 0 | 1 | 1 |
| `WORKSPACE_ROOT` | 0 | 0 | 0 | **0** |
| `CF_DEPLOY_VERSION` | 0 | 1 | 0 | 1 |

Column sums: D = 32, O = 26, Y = 21, Tot = 79 attributions over 65 code lines (+1 comment line).

**Zero-read vars:** baseline method (direct only): 37 (list in the survey, reproduced exactly). Complete accounting (all forms): **1 — `WORKSPACE_ROOT` only**. The other 36 "zero-direct" vars are all read via optional-chain or dynamic forms (16 gain optional-chain reads — 13 via `env?.` plus 3 via aliased receivers `e?.`/`record?.` — and 20 gain dynamic reads).

## 4. Wrangler text vars — 51 live, not 52

`wrangler.jsonc` is 587 lines on `e5541ff` (same line count as the baseline survey records). The `vars` block runs lines 297–586.

- **Total keys in `vars`: 53.**
- **Real (live) vars: 51** (list below, with `wrangler.jsonc` line numbers).
- **`_comment_*` entries: 2 — confirmed, excluded, not vars:** `_comment_wallet` (`:442`, notes `CF_WALLET_RECIPIENT` is set via `wrangler secret put`, deliberately absent) and `_comment_stripe` (`:447`, notes Stripe secrets come via CI `sync-secrets`, never here).
- **Commented-out var, not counted as live:** `"STOCK_COPILOT_CADENCE"` at `:391` (`// "STOCK_COPILOT_CADENCE": "every 30 minutes",`).

**Why the baseline says 52:** the survey's own §1.5 inventory is "53 keys total = 51 real vars + 2 comment-only" with a grouped sum of 51 — i.e. the survey contradicts itself (§1.5: 51; §3: "52 text vars"). The most likely source of the "52" is a naive key grep catching the commented-out `STOCK_COPILOT_CADENCE` line (53 keys − 2 `_comment` + 1 commented-out = 52). On `e5541ff` the verifiable live count is **51**; the grouped inventory below sums to 51 and matches §1.5 exactly, so no var was added or removed — the delta of −1 is a baseline inconsistency, not a code change. **Pin recommendation: assert 51 live vars** (or assert 52 only if the pin explicitly defines the count as including the commented-out `STOCK_COPILOT_CADENCE` line — that choice must be written into the pin).

### 4.1 The 51 live vars (wrangler.jsonc line : name)

| Line | Var | Line | Var |
|---:|---|---|---:|
| 308 | `AI_SEARCH_INSTANCE` | 439 | `AI_MODEL` |
| 311 | `AI_SEARCH_CACHE_TTL_MS` | 440 | `CF_WALLET_NETWORK` |
| 312 | `AI_SEARCH_CACHE_MAX_ENTRIES` | 441 | `CF_WALLET_FACILITATOR` |
| 322 | `KNOWLEDGE_SERVING_ENABLED` | 455 | `IAAA_WIRING_ENABLED` |
| 323 | `AI_SEARCH_REPORT_INDEXING_ENABLED` | 471 | `IAAA_WIRED_FRESHNESS_MS` |
| 330 | `AI_SEARCH_CORPUS_INDEXING_ENABLED` | 476 | `IAAA_GRANT_DEFAULT_EXPIRY_DAYS` |
| 339 | `STOCK_COPILOT_PAPER_ENABLED` | 477 | `IAAA_ENABLED_PROVIDERS` |
| 342 | `STOCK_COPILOT_AROUND_THE_CLOCK` | 492 | `IAAA_BOOTSTRAP_ADMINS` |
| 361 | `AGENT_CAPABILITIES_DISABLED` | 498 | `IAAA_STALE_CLEANUP_MODE` |
| 367 | `AGENT_CONFIG_PINS` | 505 | `IAAA_MEMBERSHIP_INDEX_REPAIR_MODE` |
| 368 | `CHAT_NLQ_MODE` | 506 | `IAAA_PDP_ENABLED` |
| 369 | `SCREENER_ND_MODE` | 517 | `COMMERCIAL_STORE_OPERATORS` |
| 379 | `COPILOT_CHANNELS` | 525 | `SOCIAL_POSTING_ENABLED` |
| 388 | `COPILOT_VOICE_BACKEND` | 527 | `SOCIAL_LIVE_PUBLISHING` |
| 392 | `APP_NAME` | 531 | `SOCIAL_AUTONOMOUS_CHANNELS` |
| 397 | `QUOTES_REST_FALLBACK_MS` | 540 | `SERVICE_USER_LOGIN` |
| 398 | `QUOTES_WS_RECONNECT_BASE_MS` | 545 | `FEATURE_SCREENER` |
| 399 | `QUOTES_WS_RECONNECT_CAP_MS` | 549 | `FEATURE_GOAL_WORKFLOW` |
| 406 | `OPTIONS_FLOWS_POLL_MS` | 556 | `FEATURE_PAYMENT_ASSURANCE` |
| 411 | `OPTIONS_LATEST_POLL_MS` | 560 | `FEATURE_OPTIONS_SCREENER` |
| 412 | `CHAT_AUTO_REFRESH_FLOOR_S` | 564 | `FEATURE_MONETIZATION` |
| 417 | `GOAL_TRACK_POLL_MS` | 568 | `FEATURE_SANDBOX` |
| 418 | `GOAL_TRACK_DEADLINE_MS` | 569 | `FEATURE_WORKSPACE` |
| 427 | `TICKER_PUSH_INTERVAL_S` | 570 | `WORKSPACE_ROOT` |
| 432 | `TICKER_PUSH_STALE_AFTER_INTERVALS` | 585 | `CF_DEPLOY_VERSION` *(deploy-injected placeholder `<DEPLOY_VERSION>`, replaced at deploy time with the git SHA)* |
| 438 | `MAS_MAX_STEPS` | | |

Grouped check (survey §1.5 groups, reproduced): AI Search 6; Stock Copilot 2; agent/copilot config 6; `APP_NAME` 1; polling/cadence 10; `MAS_MAX_STEPS` 1; `AI_MODEL` 1; wallet 2; IAAA 8; Commercial 1; social 3; service identity 1; feature flags 7; `WORKSPACE_ROOT` 1; `CF_DEPLOY_VERSION` 1 = **51**.

### 4.2 Secrets — explicitly not counted from code

**Secrets (40) are NOT in the repo and no secrets count is asserted here.** The "40" is #6491's deployed count as recorded in the survey; it cannot be verified from the clone (the 74 credential-named `Env` fields are declared names, not deployed secrets, and which secrets are actually set via dashboard/CI sync is not visible from the repo). Do not invent a secrets count from code. Any pin on the 40 must source it from #6491/deployment records, not from this recount.

## 5. What the pins should assert (recommendations)

1. **Contexts: 209 / 3 / 0** — pin by enumerating the inventory (or by the survey's applied practice), NOT by a naive `*Context` grep: a naive grep finds 224 true declarations in `src/` and would fail the pin. Decide explicitly: server `OfferContext` (`upgradeOffers.ts:758`) excluded (total 209) vs counted (total 210). Decide the config-77 decomposition (18 vs 16 JSON files; which misc objects) if the pin recomputes it from parts.
2. **Resolvers: 594** = 564 standalone + 18 + 9 + 3. The 7 new ones are named in §2.1 with file:line. State the DI-fallback boundary in the pin (3 `otelAlerting` bindings in, 4 same-shaped bindings out); a uniform re-adjudication moves the standalone total to 561 or 568.
3. **Vars: 51 live text vars** in `wrangler.jsonc` `vars` (excluding the 2 `_comment_*` entries and the commented-out `STOCK_COPILOT_CADENCE`). If the pin counts the commented-out line, it must say so (that gives 52).
4. **Read sites, baseline method: 32 direct `env.<VAR>` line-hits in 16 files + 0 literal string-keyed reads.** If the pin is meant to bound the Phase 3 migration scope, it should use the complete accounting instead: **65 code lines** (31 direct + 26 optional-chain + 8 dynamic) covering 50 of 51 vars, with **`WORKSPACE_ROOT` the only zero-read var**. Note the 1 comment line inside the 32 (`chatPrompt.ts:356`) if the pin counts occurrences (34 runtime occurrences, not 35).
5. **Secrets: do not pin a count from this recount** — 40 is #6491's deployed figure, unverifiable from the repo.

## 6. Method and caveats

- **Counts were derived by verification against the survey inventory + exhaustive grep, not by git diff** (see the method caveat at the top: no `git diff`/`checkout` of `3e516f1c` was performed).
- **Contexts:** grep `(export )?(interface|type) [A-Za-z0-9_]*Context[A-Za-z0-9_]*` over `src/` (250 lines → 26 import false positives → 224 true declarations), classified against the 127-pair inventory extracted from `context-survey-rca-plan.md` §1.1–§1.6; `createContext` consts checked separately (React contexts are consts, not types); `tests/` checked with a statement-position pattern (0 definitions); `PlatformIdentity` checked separately (no `Context` in the name); config components checked by name (Etapi 16 sub-interfaces counted individually at `etapiConfig.ts:15–295`; 25 `*Modes` files; 18 JSON files).
- **Resolvers:** the 557 baseline rows extracted from `resolvers-and-issues-survey.md` §3 and checked by (name,file); definition lines extracted by grep for `function resolve*` / `const resolve*` / `export function create*Resolver` (801 lines → 13 overload-signature lines excluded → 572 rows, of which 557 baseline + 15 leftovers, 7 genuine new + 8 excluded per §2.2); class methods/types/interface declarations verified individually by (name,file); new-class-method check via targeted grep of all post-baseline-issue files.
- **Vars / read sites:** `wrangler.jsonc` `vars` block parsed by key (53 keys); per-var reads counted by five regexes over all 2,068 `src/` files (direct `env.VAR`, `env?.VAR` + aliased `?.VAR`, `env["VAR"]`, `readSettingRaw("VAR")`, `process.env` forms) plus a full `env[` inventory (57 lines) and constant/template/map/engine resolution for the dynamic forms; `readSettingRaw` literal keys inventoried (3 distinct keys, none a var name); `tests/`/`scripts/` checked for production reads (only test assignments found).
- **Known residual uncertainties (inherited, not introduced by this recount):** Tier A "17 reported / 15 itemized" (±2 unitemized shapes, never named); security "21" has 1 unitemized member (2 candidates, both present); config-77 decomposition (18 vs 16 JSON files; which 7/9 misc objects); the resolver DI-fallback boundary (±4–6); the distinct-questions estimate (~306) was not recounted (out of scope for this task — only definitions were recounted).
- **Post-baseline commits in range** (from the log output received before the fetch notice; not re-verified by diff): 7 commits — #6482 (alarm-loop configuration; the source of all 7 new resolvers + 3 new `src/config/` files) and #6506–#6509 (options vocabulary/economics, broker-neutral research-provider names, broker-neutral MCP tools; no new counted definitions).

## Outcome (promotion, 2026-12-11)

- Found: the recount above (209 contexts by the survey's applied practice,
  594 resolvers, 51 live vars, complete read-site accounting).
- Decided/landed: the three census pins landed and are in `test:pins`;
  seed reconciliations are recorded in the pin headers and
  `6528-census-seed.md` (211 contexts seeded; 596 resolvers seeded).
  Phase 3 moved the text vars into the config file (var pin now asserts
  the hard cap); Phase 5 (#6983) retired the 83 DI bags (211 → 128).
- Remains open: #6528 (open at promotion) owns any further census work;
  the resolver-dedup programme that follows Phase 5 is a separate issue,
  not this recount. The residual uncertainties in §6 are historical:
  the pins, not this document, are the current measurement.
