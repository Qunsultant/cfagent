---
type: survey
status: snapshot
domains: [platform]
capabilities: [SupraSet]
issue: null
adr: []
---

# Phase 5 survey synthesis — verified on main 34956a8 (2026-12-01)

**Status as of promotion (2026-12-11):** historical pre-build survey
(2026-12-01). Phase 5 landed: PR #7032 merged 2026-12-02 — all 83 DI bags
retired, mode vocabulary unified (17 families, `level` retired), census 211
→ 128, exactly the delta predicted in the Census section below; the stale
`CanonicalReportSeedContext` pin row was removed in the same landing. #6983
remains open only for live proof and the close decision. The out-of-scope
items below (B1/B2/B4/B7/B8, resolver dedup, identity) were not folded into
Phase 5 and remain owned by #6983's follow-up record / their own sub-issues;
resolver dedup (587 → 106) is the separate later issue sequenced after Phase
5. Inventory lines below describe the pre-Phase-5 tree, not current main.

Worktree: ~/workspace/universal-context-phase5, branch feat/6983-retire-di-bags-unify-mode-vocabulary, base main 34956a8.
Issue: #6983 (filed 2026-12-01T10:02:46Z). Issue body: ~/workspace/config-phase5-issue-body.md.
Survey docs: ~/workspace/your_files/*.md (esp. target-state-counts.md §1.2-§1.4, §1.6; per-domain-end-state.md D1, D6).

## DI bags: 83 total = 25 ports + 57 shapes + 1 alias

### 25 orchestrator DI ports (name, file, line)
1. AsyncJobsContext — src/agents/orchestrator/asyncJobs.ts:175
2. AutopilotContext — src/agents/orchestrator/autopilot.ts:43
3. ChatErrorFallbackContext — src/agents/chatErrorFallback.ts:28
4. ChatTurnHelpersContext — src/agents/orchestrator/chatTurnHelpers.ts:43
5. DurableTurnContext — src/agents/orchestrator/durableTurnSubmission.ts:42
6. GoalScreenDispatchContext — src/agents/orchestrator/goalScreenDispatch.ts:36
7. GovernanceSeedContext — src/agents/orchestrator/governanceSeed.ts:23
8. HttpEntryContext — src/agents/orchestrator/httpEntry.ts:17
9. IdpProfileConfigContext — src/agents/orchestrator/idpProfileConfig.ts:29
10. MeshOptionsStrategyDoorContext — src/agents/orchestrator/meshOptionsStrategyDoor.ts:202
11. MeshScreenDoorContext — src/agents/orchestrator/meshScreenDoor.ts:345
12. NlqPortsContext — src/agents/orchestrator/nlqPorts.ts:100
13. OptionsStageControlDoorContext — src/agents/orchestrator/meshOptionsStageControlDoor.ts:49
14. ReportDispatchContext — src/agents/orchestrator/reportDispatch.ts:51
15. ResearchPublishContext — src/agents/orchestrator/researchPublish.ts:53
16. ScheduleMaintenanceContext — src/agents/orchestrator/scheduleMaintenance.ts:65
17. ScheduleWatchdogContext — src/agents/orchestrator/scheduleWatchdog.ts:80
18. ScheduledCallbacksContext — src/agents/orchestrator/scheduledCallbacks.ts:271
19. ScheduledTasksCopilotContext — src/agents/orchestrator/scheduledTasksCopilot.ts:266
20. ScheduledTasksObserveContext — src/agents/orchestrator/scheduledTasksObserve.ts:71
21. ScheduledTasksPipelineContext — src/agents/scheduledTasksPipeline.ts:248 (consumers: ScheduledAgent/pipelineDispatcher, not OrchestratorAgent directly — kept per survey classification)
22. SettingsWebhookContext — src/agents/orchestrator/settingsWebhook.ts:75
23. ShardJobReconcileContext — src/agents/orchestrator/shardJobReconcile.ts:44
24. StockCopilotDoorContext — src/agents/orchestrator/meshStockCopilotDoor.ts:104
25. UsageEventsDoorsContext — src/agents/orchestrator/usageEventsDoors.ts:39

NOT ports: ScreenerExecutionContext (Tier A canonical, scheduleMaintenance.ts:36), ExecutionAccountContext (Tier A, accountBindings.ts:386), ResolvedRunContext (Tier A, #6762, scheduledReports.ts:212), ThinkScheduledTaskContext (platform re-export from @cloudflare/think via thinkAdapter.ts:165-170). CanonicalReportSeedContext is GONE (retired by #6101, 2026-11-27); the census pin test still expects it at tests/universal_context_census_6528.test.ts:205 — that row is stale and must be removed in Phase 5.

### 57 route shapes + 1 alias (src/agents/routes/, 58 definitions across 58 files)
Full itemized list (name, file, line) is in the route-shape survey handoff; re-derive with: grep for `export (interface|type) *Context` in src/agents/routes/. The 57 shapes are the 56 survey shapes (all still present) + CatalogRouteContext (catalog.ts:62, added by #6604). The alias is BrokerOrderRouteContext = EtradeBrokerRouteContext (brokerOrders.ts:92). The 5 oddly-named (non-*RouteContext) bags: AdminTenantQueueContext, BrokerEnvironmentSwitchContext, DataProviderRoutesContext, OrchestratorMigrationContext, PaymentAssuranceLiveContext. 27 route files define no context (unchanged from survey).

Distinctive-seam notes per shape are in the route-shape survey handoff. Key staleness vs survey §1.4: EtradeOptionsRouteContext has no audit/readSettingRaw/scopedEtradeModes/autopilot/persist seams (small bag); MaintenanceRouteContext has more than "agentCtx + audit"; ReportsRouteContext/WorkspaceRouteContext accessors now use the named ScreenerExecutionContext type; IdResolve/ScreenerPresets carry a `db?: D1Database` seam; AuditRouteContext has scopedAuditModes?; KnowledgeCorpusRouteContext is a bare-userLogin carrier.

### Seam map (target-state-counts.md §1.3) — where each bag's seams go
- env / Partial<Env> / unknown → UniversalEnvContext (resolved); raw Env only at Worker/DO boundary
- agentCtx: AgentContext → platform Agents-SDK AgentContext, passed separately (not an app context)
- audit(...) / recordAudit → explicit audit function parameter
- getOrm() / ensureTables() / sql / storage / getStorageSql() → explicit data seam parameter (Deps, not Context)
- readSettingRaw(key) → gone as live lookup; handlers read Universal fields
- writeSetting? / notifySettingsChanged? → explicit settings-write seam parameter
- getScreenerExecutionContext() → ExecutionContext itself (resolved once, passed in); accessor dies
- scoped*Modes? carriers → UniversalEnvContext.<domain> sections (one cascade)
- sessionKey / sessionId → ExecutionContext.sessionId
- traceId? / traceparent? → ExecutionContext.traceId / correlationId
- userLogin / turnUserLogin? → ExecutionContext.principalId
- tenantId → ExecutionContext.tenantId
- schedule / listSchedules / cancelSchedule / scheduleEvery → explicit scheduler seam parameter
- submitAsyncJob / getAsyncJob / listAsyncJobs / routeRequest → explicit job seam parameters
- commercial? / payment / checkout → explicit commercial/payment ports (incl. retained PriceCatalogue seam)
- *Store? / *Port? test seams → explicit parameters on the handler (Deps, not Context)
- getScreenerAgent / getResearchAgent / runAgentTool → explicit agent-access seam parameters
- serviceMembershipStore? / membershipStore? / aliasKv? → explicit membership seam parameter
- waitUntilStable / waitUntil → platform ExecutionContext.waitUntil / AgentContext.waitUntil, passed through

## Mode vocabulary: 25 *Modes.ts files in src/config/ (7,451 lines)
- 17 TRUE mode-switch families: adsRevenueModes, agenticPaymentsModes, apiIngressModes, asyncJobModes, chatNlqModes, etradeModes, goalChainModes, knowledgeMemoryModes, marketDataModes, nlqModes, otelModes, paymentsFlowModes, privacyModes, quoteModes, restTwinsModes, schemaMigrationModes, screenerModes.
- 4 PIN TABLES (no change, #1729 precedent): cloudflareBrowserMiscModes, discoveryRankingModes, portfolioRepairModes, reportGeneratorModes.
- 4 FILTER/COLUMN vocabularies (not modes; keep as filter config, exclude from unification): runLedgerModes, scheduleListModes, scheduleRowModes, scheduleSourceModes.
- Totals: 36 scope-carrier interfaces, 30 Resolved* interfaces, 82 resolve* functions (incl. RestSwitch overloads).
- Target cascade (already exists as a type): OtelResolutionSource (otelModes.ts:406) — "run" | "session" | "user" | "runtime" | "env" | "file" | "builtin". Already imported by environment.ts:6 (the only *Modes import in the universal-context module).
- UniversalEnvContext (environment.ts:955) currently carries NO mode sections; each domain's resolved values become a section of it.
- Unification scope (from the survey):
  - Retire the 36 scope-carrier interfaces → one generic ScopeLevels ({run?, session?, user?, runtime?, env?, file?}) + one generic ScopedModes<TValues> ({session?: TValues; user?: TValues}).
  - Retire the 30 Resolved* interfaces → one generic ResolvedSwitch<T> {mode: T; invalid: boolean; raw?: string; source: OtelResolutionSource} (retires `level`, standardizes on `source`).
  - Retire ~20 private normalizeSwitchValue/resolveSwitch copies → one normalizer + one ordered walk.
  - The 82 resolve* functions → one resolver plus thin per-switch entries (agentConfigResolver registry shape is the closest existing convergence target, but it must gain runtime/file layers and rename its source "default" → "builtin").
  - Mode words: "mcp"|"rest" as the one surface pair (retire adsRevenue's "route"|"mcp" variant or map route→rest explicitly; merge the ≥4 separate "mcp"|"rest" types into one); "on"|"off" as the one boolean pair (merge chatNlq + screener types); paper|live as the one trading-mode pair (retire TEST/PROD and sandbox/live as values; keep environment.ts:434-445 mapping only as a display/compat shim at the E*TRADE boundary). Domain-specific pairs stay as values ("hitl"|"immediate", "managed"|"legacy", "auto"|"fresh", etc.) but all resolve through the one mechanism with their builtin default declared once per switch, not passed as a per-call-site `legacy` argument.
  - Per-family: 15 standard families gain runtime+file levels, switch to generic types, delete private normalizer; OTEL gains a *ScopedModes carrier (cascade already correct; fix the doc comment omitting runtime); chatNlq + screener (already on agentConfigResolver) gain runtime/file layers there; apiIngress gains a *ScopedModes carrier; quote/nlq/knowledgeMemory/asyncJob get unknown carriers typed; schemaMigration + screener lose env-only twin entry points; marketData loses the 6 FOSS_* legacy aliases.
  - agentConfigResolver gains runtime/file layers and renames source "default" → "builtin".
- Key divergences (file+line in the mode survey handoff): cascade length (4 vs 7 vs 2 vs 1); three resolver mechanisms; result shape differs; OTEL doc/code mismatch (doc omits runtime); built-in defaults per-call-site (screener incoherent: builtin "off" but file default "on" in production); carrier typing differs; naming differs; "legacy" means different things per domain; FOSS_* aliases in marketData; non-mode content in *Modes.ts files (adsRevenue CRUD builders, resolveSnapIdentity in restTwins); stored/pin exist only via agentConfigResolver.
- No *ScopedModes/*ScopeLevels definitions outside src/config/ (all outside hits are consumers importing the src/config/ types).

## Census
- Current: 211 (after Phase 4). Expected after Phase 5: 211 → 128 (83 DI bags retired). The mode unification adds no *Context types (generic ScopeLevels/ScopedModes/ResolvedSwitch are not Contexts; Deps objects are not contexts), so the census delta is exactly the 83 bags. Verify the exact count during the build — the pin is the authority.
- Stale row: tests/universal_context_census_6528.test.ts:205 still expects CanonicalReportSeedContext present — remove that row (the type is already gone from the code).

## Out-of-scope (each gets its own sub-issue under #6983 — NOT folded into Phase 5)
- B1. Payments-flow switch resolved twice (dead env-only copy in src/agents/routes/payments.ts:250, zero callers).
- B2. Agent-access mode third one-off env-only resolver (src/security/agentAccess.ts:1183-1208).
- B3. Env-only twin entry points — recorded (the twins are removed as part of mode unification, but the pattern is recorded).
- B4. A job's schedule defaults live in two catalogs (config/job-catalogue.json vs JobDefinitionSpec.schedule in src/supra/supraflo/core/jobDefinitionCatalog.ts:155).
- B7. Two job registries keyed by job id (config/job-catalogue.json via jobCatalogue.ts vs JOB_DEFINITION_SPECS in jobDefinitionCatalog.ts:160).
- B8. Three value-resolution mechanisms (*Modes cascade, agentConfigResolver, vocabulary.ts resolveValue, plus mode-less resolveUniversalContext) — convergence is a design decision, not a Phase 5 given.
- Resolver dedup (587 → 106) — separate later issue, NOT filed until Phase 5 lands.
- Identity unification — NOT in Phase 5 (#6717 ruled NO data migration).
