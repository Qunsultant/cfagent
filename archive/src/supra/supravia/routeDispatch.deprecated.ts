// superseded-by: src/supra/supravia/routeDispatch.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7469 (Thin Orchestrator slice 1, #7456) — the HTTP route dispatch,
 * moved out of the Orchestrator agent folder into its SupraVia
 * capability home (SW-43 singular responsibility/implementation;
 * SW-45 consume way, proposed: barrel + @supra/via alias + SupraReg
 * entry, no deep imports). Behaviour unchanged: dispatch order is
 * load-bearing, first non-null handler wins. The agent shell supplies
 * RouteRequestDeps until later slices move those dep estates.
 *
 * The dispatch order below is load-bearing: handlers are tried in this
 * exact sequence and the first non-null response wins, ending in the
 * Not-found fallthrough. Do not reorder blocks without updating the
 * per-route extraction characterization tests.
 *
 * The agent surface the dispatch needs is declared as RouteRequestDeps:
 * the class passes itself (cast — the members are the class's methods,
 * mostly private, which only the class may name; at runtime they are the
 * same functions the inline body called). Nothing here reaches the class
 * itself, so there is no import cycle back to orchestrator.ts.
 */
import type { AgentContext } from "agents";
import { z } from "zod";
import type { Env, AgentName, AsyncJobRecord } from "../../types";
import { parseTraceparent } from "../../observability/observabilityPorts";
import { doRoutePlatformContext, type DoRoutePlatformContextOutcome } from "@supra/sec/gateway/doRoutePlatformContext";
import type { UiChatMessage } from "../../actors/actorPorts";
import type { ResearchAgent } from "../../agents/research-agent";
import type { D1ProviderConfigAdapter } from "../../data/d1ProviderConfigAdapter";
import type { D1ProviderCaptureAdapter } from "../../data/d1ProviderCaptureAdapter";
import type { AsyncJobsDeps } from "../supraflo/index";
import { type ScreenerRunOutcome } from "@supra/pub/delivery";
import { type ReportDispatchDeps } from "@supra/pub/research";
import type { ResearchExecutionPath } from "../../services/researchTaskLedger";
import type { ReportsRouteDeps } from "../../server/routes/handlers/reports";
import type { McpChatNlqRouteDeps } from "../../server/routes/handlers/mcpChatNlq";
import type { SchedulesRouteDeps } from "../../server/routes/handlers/schedules";
import type { EtradeBrokerRouteDeps } from "../../server/routes/handlers/etradeBroker";
import { handleReportsRoutes, makeSubmitFollowupDelivery } from "../../server/routes/handlers/reports";
import { createReportConfirmationAdapter } from "../../data/createReportConfirmationPorts";
import { createDirectSettingsChangeNotifier } from "../supraset/service/settingsService";
import type { SettingsChangeNotifier } from "@supra/pub";
import { createScreenerService } from "../suprares/core/screenerService";
import {
  handleMarketDataScreenServiceRoutes,
  handleScreenerPresetServiceRoutes,
  handleScreenerReportServiceRoutes,
} from "../suprares/gateway/legacyScreenerDispatch";
import { getScreenerConfig } from "../../trading";
import { handleMcpChatNlqRoutes } from "../../server/routes/handlers/mcpChatNlq";
import { handleSchemaRoutes } from "../../server/routes/handlers/schema";
import { handleAdsRevenueReferralsRoutes, handleReferralsAdsRoutes } from "../../server/routes/handlers/adsRevenueReferrals";
import { handleAuditRoutes } from "../../server/routes/handlers/audit";
import { handleIdResolveRoutes } from "../../server/routes/handlers/idResolve";
import { handleMeterRoutes } from "../../server/routes/handlers/meter";
import { handleDlqRoutes } from "../../server/routes/handlers/dlq";
import { handleDataProviderRoutes } from "../../server/routes/handlers/dataProviders";
import { handleEnrichmentRoutes } from "../../server/routes/handlers/enrichment";
import { handleWorkflowRunsRoutes } from "../../server/routes/handlers/workflowRuns";
import { handleKnowledgeCorpusRoutes } from "../../server/routes/handlers/knowledgeCorpus";
import { handleSearchHubRoutes } from "../../server/routes/handlers/searchHub";
import { handleAutopilotRoutes } from "../../server/routes/handlers/autopilot";
import { AUTOPILOT_STATE_KEY, evaluateAndRecordAutopilotVerdict as evaluateAutopilotVerdictService, getAutopilotState as getAutopilotStateService, incrementAutopilotOrdersToday as incrementAutopilotOrdersService, writeAutopilotState as writeAutopilotStateService } from "../../services/autopilotPolicy";
import { handleMemoryResetRoutes } from "../../server/routes/handlers/memoryReset";
import { handlePaymentsRoutes } from "../../server/routes/handlers/payments";
import { handlePaymentAssuranceLiveRoutes } from "../../server/routes/handlers/paymentAssuranceLive";
import { handleAgenticPaymentsRoutes } from "../../server/routes/handlers/agenticPayments";
import { handlePlatformUsersRoutes } from "@supra/sec/gateway/platformUsers";
import { handlePlatformAccountRoutes } from "../../server/routes/handlers/platformAccounts";
import { handlePremiumRoutes, makePremiumRouteContext } from "../../server/routes/handlers/premium";
import { handleTradingIntegrationsRoutes } from "../../server/routes/handlers/tradingIntegrations";
import { handleEtradeBrokerRoutes, handleEtradeBrokerActivityRoutes } from "../../server/routes/handlers/etradeBroker";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  readBrokerEnvironmentStored,
} from "../../server/routes/handlers/brokerEnvironment";
import { handleBrokerOrderRoutes } from "../../server/routes/handlers/brokerOrders";
import { handleBrokerOptionsRoutes } from "../../server/routes/handlers/brokerOptions";
import { handleBrokerReadsRoutes } from "../../server/routes/handlers/brokerReads";
import { handleBrokerConnectRoutes } from "../../server/routes/handlers/brokerConnect";
import { handleAccountBindingRoutes } from "../../server/routes/handlers/accountBindings";
import { handleBrokerRiskRoutes } from "../../server/routes/handlers/brokerRisk";
import { handleBrokerScreenRoutes } from "../../server/routes/handlers/brokerScreen";
import { handleEtradeOptionsRoutes } from "../../server/routes/handlers/etradeOptions";
import { handleOptionsProviderGateRoutes } from "../../server/routes/handlers/optionsProviderGate";
import { resolveBrokerEnvironmentFromSettings } from "../../server/routes/handlers/brokerEnvironment";
import { handleWatchlistsRoutes } from "../../server/routes/handlers/watchlists";
import { handleBrokerGateRoutes } from "../../server/routes/handlers/brokerGate";
import { handleAlpacaMarketDataRoutes, handleAlpacaTradingRoutes } from "../../server/routes/handlers/alpaca";
import { handleMarketDataQuoteResearchRoutes, handleMarketDataCompareScreenRoutes } from "../../server/routes/handlers/marketDataResearch";
import { handleScreenerResearchRoutes } from "../../server/routes/handlers/screenerResearch";
import { handleOpportunityHuntRoutes } from "../../server/routes/handlers/opportunityHunt";
import { handleSchedulesRoutes, makeRunScheduleCallback } from "../../server/routes/handlers/schedules";
import { handleStockCopilotRoutes } from "../../server/routes/handlers/stockCopilot";
import { handleCopilotChannelsRoutes } from "../../server/routes/handlers/copilotChannels";
import { handleMaintenanceRoutes } from "../../server/routes/handlers/maintenance";
import { handleServiceUserRoutes } from "@supra/sec/gateway/serviceUser";
import { handleDelegationRoutes } from "@supra/sec/gateway/delegations";
import { handleOrchestratorMigrationRoutes } from "../../server/routes/handlers/orchestratorMigration";
import { ACCOUNT_SCOPED_SCHEDULE_CALLBACKS, CREATABLE_SCHEDULE_CALLBACKS } from "../../agents/orchestrator/scheduleCallbacks";
import { resolveSettingsD1 } from "../../data/d1RetentionAdapters";
import { getReportConfirmationTtlMsD1 } from "../supraset/core/settings/confirmationTtl";
import { getReportDispatchHitlD1, setReportDispatchHitlD1 } from "../supraset/core/settings/hitl";
import { handleAdminTenantQueueRoutes } from "../../server/routes/handlers/adminTenantQueues";
import { handlePlatformTenantRoutes } from "../../server/routes/handlers/platformTenants";
import { handlePlatformChannelRoutes } from "../../server/routes/handlers/platformChannels";
import { handleKvWipeRoutes } from "../../server/routes/handlers/kvWipe";
import { handleDataLifecycleRoutes } from "../../server/routes/handlers/dataLifecycle";
import { scheduleScreenerFollowups } from "../supraflo/index";
import type { TradingMode } from "../../config/modeSwitch";

/** The orchestrator surface the route dispatch needs (see header note). */
export interface RouteRequestDeps {
  env: Env;
  ctx: AgentContext;
  sessionKey(): string;
  ensureTables: NonNullable<ReportsRouteDeps["ensureTables"]>;
  getOrm: NonNullable<McpChatNlqRouteDeps["getOrm"]>;
  getStorageSql: McpChatNlqRouteDeps["getStorageSql"];
  getStorage: McpChatNlqRouteDeps["getStorage"];
  audit(type: string, agent: AgentName | "judge" | "nlq" | "orchestrator", payload: Record<string, unknown>): void;
  recordAudit: import("../../server/routes/handlers/audit").AuditRouteDeps["recordAudit"];
  getScreenerGateways: NonNullable<ReportsRouteDeps["getScreenerGateways"]>;
  getScreenerExecutionContext: NonNullable<ReportsRouteDeps["getScreenerExecutionContext"]>;
  getReportDispatchHitl: NonNullable<ReportsRouteDeps["getReportDispatchHitl"]>;
  setReportDispatchHitl: NonNullable<ReportsRouteDeps["setReportDispatchHitl"]>;
  // The report-dispatch context accessor (settings/confirmations
  // read/write through it; the pipeline-policy settings route moved
  // to the Worker in #6914).
  reportDispatchContext(): ReportDispatchDeps;
  getReportConfirmation: NonNullable<ReportsRouteDeps["getReportConfirmation"]>;
  decideReportConfirmation: NonNullable<ReportsRouteDeps["decideReportConfirmation"]>;
  createReportConfirmation: NonNullable<ReportsRouteDeps["createReportConfirmation"]>;
  confirmationDeliveryMeta: NonNullable<ReportsRouteDeps["confirmationDeliveryMeta"]>;
  deliverStoredReportEmail: NonNullable<ReportsRouteDeps["deliverStoredReportEmail"]>;
  deliverStoredReportWebhook: NonNullable<ReportsRouteDeps["deliverStoredReportWebhook"]>;
  sendReportEmail: NonNullable<ReportsRouteDeps["sendReportEmail"]>;
  sendReportWebhook: NonNullable<ReportsRouteDeps["sendReportWebhook"]>;
  storeResearchReportCanonicalAsync: NonNullable<ReportsRouteDeps["storeResearchReportCanonicalAsync"]>;
  submitAsyncJob: NonNullable<SchedulesRouteDeps["submitAsyncJob"]>;
  getAsyncJob: McpChatNlqRouteDeps["getAsyncJob"];
  listAsyncJobs(limit?: number): Promise<AsyncJobRecord[]>;
  extractMessageText: McpChatNlqRouteDeps["extractMessageText"];
  getPortMessages(): Promise<UiChatMessage[]>;
  recordMessage: McpChatNlqRouteDeps["recordMessage"];
  runAgenticChatTurn: McpChatNlqRouteDeps["runAgenticChatTurn"];
  buildChatErrorFallback: McpChatNlqRouteDeps["buildChatErrorFallback"];
  /** #3156 (Q7): audit-policy port for the money-path gate (null when unbound). */
  auditPolicyPort(): Promise<import("../../data/auditPolicyPorts").AuditPolicyPort | null>;
  nlqSchedulingPort: NonNullable<McpChatNlqRouteDeps["nlqSchedulingPort"]>;
  nlqSocialBriefPort: NonNullable<McpChatNlqRouteDeps["nlqSocialBriefPort"]>;
  getResearchAgent(userLogin?: string): ResearchAgent | null;
  runResearchAndPublish(
    trigger: "manual" | "scheduled",
    userLogin?: string,
    selection?: { brokerId?: string; mode?: string; runId?: string },
  ): Promise<{
    success: boolean;
    error?: string;
    reportId?: string | null;
    created?: boolean;
    emailed?: boolean;
    report?: unknown;
    taskId?: string | null;
    executionPath?: ResearchExecutionPath;
  }>;
  readSettingRaw(key: string): string | null;
  writeSetting(key: string, value: string): void;
  /**
   * #7577 — the D1 settings reader/writer for the stock-copilot keys
   * (SupraSet, login-scoped). Supplied by the orchestrator. The
   * stock-copilot handler is re-pointed at them wholesale, and the
   * broker handlers read the broker-environment key through them
   * (see brokerEnvironment.ts `readBrokerEnvironmentStored`) — every
   * other key keeps the DO reader/writer until its own family's slice
   * (screening flags, screener ND mode, chat NLQ mode).
   */
  readSettingRawD1(key: string, login?: string): Promise<string | null>;
  writeSettingD1(key: string, value: string, login?: string): Promise<void>;
  /** Issue #3471: settings-change notifier for the selection write
   *  routes (test seam). When omitted, routeRequest builds the
   *  production notifier from env, deferred through the DO
   *  context's waitUntil (see below). */
  notifySettingsChanged?: SettingsChangeNotifier;
  autonomousMarketScreen: SchedulesRouteDeps["autonomousMarketScreen"];
  autoRenewETradeTokens: SchedulesRouteDeps["autoRenewETradeTokens"];
  persistScreenerReportCanonical: EtradeBrokerRouteDeps["persistScreenerReportCanonical"];
  asyncJobsContext(): AsyncJobsDeps;
  dataProviderPorts(): Promise<{
    config: D1ProviderConfigAdapter | null;
    captures: D1ProviderCaptureAdapter | null;
  }>;
  listSchedules: SchedulesRouteDeps["listSchedules"];
  cancelSchedule: SchedulesRouteDeps["cancelSchedule"];
  getScheduleById: SchedulesRouteDeps["getScheduleById"];
  schedule: SchedulesRouteDeps["schedule"];
  scheduleEvery: SchedulesRouteDeps["scheduleEvery"];
  resetTurnState(): void;
  abortAllRequests(reason?: unknown): void;
  clearMessages(): Promise<void>;
}

/**
 * #7953 — the ONE SupraVia routeRequest execution table.
 * Dispatch order is load-bearing: routeRequest tries entries in
 * this exact sequence, first non-null response wins, ending in
 * the Not-found fallthrough. The handler list and gateway catalogue
 * below DERIVE from this table — there is no second hand-listed
 * order to drift. Each entry carries its handler reference plus
 * the bespoke context construction that handler needs.
 */
/**
 * Dispatch-table entry input — NOT a context definition (#6528):
 * it carries the already-resolved PlatformContext execution/env
 * plus per-request dispatch deps; it defines no execution
 * identity of its own.
 */
export interface RouteDispatchInput {
  deps: RouteRequestDeps;
  request: Request;
  url: URL;
  path: string;
  sql: ReturnType<RouteRequestDeps["ensureTables"]>;
  sessionId: string;
  execution: Extract<DoRoutePlatformContextOutcome, { outcome: "resolved" }>["context"] | undefined;
  universal: Extract<DoRoutePlatformContextOutcome, { outcome: "resolved" }>["env"] | undefined;
  notifySettingsChanged: SettingsChangeNotifier;
  supraSetSettings: ReturnType<typeof resolveSettingsD1>;
  /** Broker environment, resolved once at its historical position. */
  requestedEnv(): Promise<TradingMode | undefined>;
  /** #7838 SupraRes screener service + resolved identity for the
   * legacy screener dispatch entries (presets/screen/reports). */
  screenerService: ReturnType<typeof createScreenerService>;
  screenerIdentity: string;
  screenerHistoryLimit: number;
  screenUserLogin: string;
}
/** Qunsultant/cfagent#7979: autopilot is a service, not agent
 * surface — route dispatch calls it with env + audit only. */
const autopilotDepsFor = (deps: RouteRequestDeps) => ({
  env: deps.env,
  audit: (type: Parameters<RouteRequestDeps["audit"]>[0], agent: Parameters<RouteRequestDeps["audit"]>[1], payload: Record<string, unknown>) => deps.audit(type, agent, payload),
});
export interface RouteDispatchEntry {
  handler: (...args: never[]) => Promise<Response | null>;
  run(ctx: RouteDispatchInput): Promise<Response | null>;
}
export const SUPRAVIA_DISPATCH_TABLE: readonly RouteDispatchEntry[] = [
  {
    handler: handleReportsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-01: reports + HITL routes are handled by
    // src/server/routes/handlers/reports.ts. Invoked at this exact position in the
    // sequential path.endsWith matching sequence; a non-null return matched.
    const reportsResponse = await handleReportsRoutes(execution, universal, {
      env: deps.env,
      notifySettingsChanged,
      ensureTables: () => deps.ensureTables(),
      // Issue #3527 S5: the sweep's outcome recording reads the ORM
      // events port through this accessor (the #2037 idiom).
      getOrm: () => deps.getOrm(),
      getScreenerGateways: (userLogin?: string) => deps.getScreenerGateways(userLogin),
      getScreenerExecutionContext: () => deps.getScreenerExecutionContext(),
      getReportDispatchHitl: supraSetSettings
        ? () => getReportDispatchHitlD1(supraSetSettings)
        : undefined,
      setReportDispatchHitl: supraSetSettings
        ? (enabled) => setReportDispatchHitlD1(supraSetSettings, enabled)
        : undefined,
      getReportConfirmation: (id) => deps.getReportConfirmation(id),
      decideReportConfirmation: (id, status, decidedBy) =>
        deps.decideReportConfirmation(id, status, decidedBy),
      // Issue #7146 (Gap 4b) — the D1 confirmation store (migration
      // 0110) is the single store: creation (reportDispatchContext)
      // is D1-first, so the read/confirm routes must use the same
      // store or the row is "not found". Null when AGENT_DB is
      // unbound; the DO ports above are then the fallback.
      reportConfirmationStore: createReportConfirmationAdapter(deps.env),
      createReportConfirmation: (kind, payloadJson, reportId, createdBy) =>
        deps.createReportConfirmation(kind, payloadJson, reportId, createdBy),
      submitFollowupDelivery: makeSubmitFollowupDelivery((job) => deps.submitAsyncJob(job)),
      confirmationDeliveryMeta: (row) => deps.confirmationDeliveryMeta(row),
      deliverStoredReportEmail: (reportId, recipient, userLogin) =>
        deps.deliverStoredReportEmail(reportId, recipient, userLogin),
      deliverStoredReportWebhook: (reportId, userLogin) =>
        deps.deliverStoredReportWebhook(reportId, userLogin),
      sendReportEmail: (recipient, title, fileName, attachmentBase64, userLogin) =>
        deps.sendReportEmail(recipient, title, fileName, attachmentBase64, userLogin),
      sendReportWebhook: (title, query, sheets, userLogin) =>
        deps.sendReportWebhook(title, query, sheets, userLogin),
      storeResearchReportCanonicalAsync: (bodyJson, meta) =>
        deps.storeResearchReportCanonicalAsync(bodyJson, meta),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      reportConfirmationTtlMs: supraSetSettings
        ? () => getReportConfirmationTtlMsD1(supraSetSettings)
        : undefined,
    }, request, url, path, sessionId);
      return reportsResponse ?? null;
    },
  },
  {
    handler: handleScreenerPresetServiceRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #1495 (#940-A) / #7838: screener presets via the SupraRes
    // service (D1 only), invoked at this exact position in the
    // sequential matching sequence.
    const presetsResponse = await handleScreenerPresetServiceRoutes(execution, universal, { service: ctx.screenerService, identity: ctx.screenerIdentity, historyLimit: ctx.screenerHistoryLimit }, request, url, path, sessionId);
      return presetsResponse ?? null;
    },
  },
  {
    handler: handleMcpChatNlqRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-02: MCP + chat + NLQ routes are handled by
    // src/server/routes/handlers/mcpChatNlq.ts. Invoked at this exact position in the
    // sequential path.endsWith matching sequence; a non-null return matched.
    const mcpChatNlqResponse = await handleMcpChatNlqRoutes(execution, universal, {
      getOrm: () => deps.getOrm(),
      // Issue #3922: the instance's settings reader, forwarded
      // into the MCP tool context (the ND gate's stored layer).
      readSettingRaw: (key) => deps.readSettingRaw(key),
      getStorageSql: () => deps.ctx.storage.sql,
      // Issue #1661: DO blob handle for full capture on NLQ legs.
      getStorage: () => deps.ctx.storage,
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      submitAsyncJob: (job) => deps.submitAsyncJob(job),
      getAsyncJob: (jobId) => deps.getAsyncJob(jobId),
      listAsyncJobs: async () => (await deps.listAsyncJobs()).map(({ result: _result, ...job }) => job),
      extractMessageText: (message) => deps.extractMessageText(message),
      getMessages: () => deps.getPortMessages(),
      recordMessage: (role, content, agent) => deps.recordMessage(role, content, agent),
      runAgenticChatTurn: (opts) => deps.runAgenticChatTurn(opts),
      buildChatErrorFallback: (err, userText, userLogin) => deps.buildChatErrorFallback(err, userText, userLogin),
      nlqSchedulingPort: () => deps.nlqSchedulingPort(),
      nlqSocialBriefPort: () => deps.nlqSocialBriefPort(),
    }, request, url, path, sessionId);
      return mcpChatNlqResponse ?? null;
    },
  },
  {
    handler: handleSchemaRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-17: schema introspection routes (GET /schema/tables,
    // POST /schema/query) are handled by src/server/routes/handlers/schema.ts.
    // Invoked at this exact position in the sequential path.endsWith
    // matching sequence (between the MCP/chat/NLQ handler and the
    // ads/revenue/referrals handler); a non-null return matched.
    const schemaResponse = await handleSchemaRoutes(execution, universal, {
      getOrm: () => deps.getOrm(),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return schemaResponse ?? null;
    },
  },
  {
    handler: handleAdsRevenueReferralsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-03: ads / revenue / referrals (inventory group: categories,
    // revenue, external ads) are handled by
    // src/server/routes/handlers/adsRevenueReferrals.ts. Invoked at this exact
    // position in the sequential path.endsWith matching sequence (between
    // /schema/query and /audit); a non-null return matched.
    const adsRevenueReferralsResponse = await handleAdsRevenueReferralsRoutes(execution, universal, {
      getOrm: () => deps.getOrm(),
      ensureTables: () => deps.ensureTables(),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      env: deps.env, // #1721: global-env fallback for the ads/revenue switches.
    }, request, url, path, sessionId);
      return adsRevenueReferralsResponse ?? null;
    },
  },
  {
    handler: handleAuditRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-04: audit routes (GET/POST /audit, POST /audit/event) are
    // handled by src/server/routes/handlers/audit.ts. Invoked at this exact position
    // in the sequential path.endsWith matching sequence (between the
    // ads/revenue/referrals handler and the autopilot block); a non-null
    // return matched.
    const auditResponse = await handleAuditRoutes(execution, universal, {
      ensureTables: () => deps.ensureTables(),
      getOrm: () => deps.getOrm(),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      recordAudit: (type, agent, payload) => deps.recordAudit(type, agent, payload),
      env: deps.env, // #6983: raw-env seam for the AGENT_DB binding; modes come from the section.
    }, request, url, path, sessionId);
      return auditResponse ?? null;
    },
  },
  {
    handler: handleIdResolveRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #5175 slice 5: id-resolve route (GET /api/ids/resolve) is
    // handled by src/server/routes/handlers/idResolve.ts. Invoked at this exact
    // position in the sequential path.endsWith matching sequence (after
    // the audit handler, before the meter handler); a non-null return
    // matched.
    const idResolveResponse = await handleIdResolveRoutes(execution, universal, {
      ensureTables: () => deps.ensureTables(),
    }, request, url, path, sessionId);
      return idResolveResponse ?? null;
    },
  },
  {
    handler: handleMeterRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    const meter = await handleMeterRoutes(execution, universal, { sql: deps.ctx.storage.sql, env: deps.env }, request, url, path, sessionId);
      return meter ?? null;
    },
  },
  {
    handler: handleDlqRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    const dlq = await handleDlqRoutes(execution, universal, { env: deps.env }, request, url, path, sessionId);
      return dlq ?? null;
    },
  },
  {
    handler: handleDataProviderRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #1170 (E3): data-provider lifecycle routes are handled
    // by src/server/routes/handlers/dataProviders.ts. Invoked here (after the
    // audit handler); a non-null return matched. The verified login
    // (set by src/server.ts from the session, #1156) gates mutations
    // and is the audit actor.
    const dataProviderPorts = await deps.dataProviderPorts();
    const dataProvidersResponse = await handleDataProviderRoutes(execution, universal, {
      env: deps.env,
      sql: deps.ctx.storage.sql,
      configPort: dataProviderPorts.config,
      capturePort: dataProviderPorts.captures,
      // #3530 S1 / #3578: feed surfaces read through the routes
      // module's own env-built stores; feed RUNS dispatch through
      // the pipeline host gateway (the ScheduledAgent), whose residency
      // owns the capture-wired provider wiring — this DO wires none.
      userLogin: request.headers.get("x-user-login") || "",
      recordAudit: (type, agent, payload) => deps.recordAudit(type, agent, payload),
    }, request, url, path, sessionId);
      return dataProvidersResponse ?? null;
    },
  },
  {
    handler: handleEnrichmentRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #1888: enrichment routes (routes/enrichment.ts), after data-providers; non-null return matched.
    const enrichmentResponse = await handleEnrichmentRoutes(execution, universal, {
      env: deps.env,
      sql: deps.ctx.storage.sql,
      userLogin: request.headers.get("x-user-login") || "",
      recordAudit: (type, agent, payload) => deps.recordAudit(type, agent, payload),
    }, request, url, path, sessionId);
      return enrichmentResponse ?? null;
    },
  },
  {
    handler: handleWorkflowRunsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Workflow Runs ledger (routes/workflowRuns.ts), after enrichment.
    const workflowRunsResponse = await handleWorkflowRunsRoutes(execution, universal, {
      ensureTables: () => deps.ensureTables(),
      userLogin: request.headers.get("x-user-login") || "", env: deps.env,
    }, request, url, path, sessionId);
      return workflowRunsResponse ?? null;
    },
  },
  {
    handler: handleKnowledgeCorpusRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #1169 (S1): knowledge-corpus admin upload routes (POST
    // /knowledge/corpus) are handled by
    // src/server/routes/handlers/knowledgeCorpus.ts. Invoked at this exact
    // position in the sequential matching sequence (after the
    // data-provider handler, before autopilot); a non-null return
    // matched. The verified login (set by src/server.ts from the
    // session) gates ingestion; the corpus itself is not partitioned
    // by login (see knowledgeCorpus.ts header).
    // Issue #1169 (S4-4): the mount additionally passes the report
    // store (sql) so the weekly corpus-sync branch can read/write
    // its mas_settings marker and run the index backfill.
    const knowledgeCorpusResponse = await handleKnowledgeCorpusRoutes(execution, universal, {
      env: deps.env,
      storage: deps.ctx.storage,
      userLogin: request.headers.get("x-user-login") || "",
      sql: deps.ctx.storage.sql,
      // Issue #3527 S5: the sync's outcome recording reads the ORM
      // events port through this accessor (the #2037 idiom).
      getOrm: () => deps.getOrm(),
    }, request, url, path, sessionId);
      return knowledgeCorpusResponse ?? null;
    },
  },
  {
    handler: handleSearchHubRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2120 (slice 1): Search hub routes (POST /search/agent,
    // POST /search/knowledge). Mounted adjacent to the knowledgeCorpus
    // mount; the new paths collide with no existing suffix.
    // Issue #1169 (S4-2): POST /search/mas rides the same mount; it
    // additionally receives the report store (the MAS tool's sql) and
    // the orchestrator audit (its type accepts the MAS "search"
    // agent value), mirroring the autopilot mount's audit pattern.
    // Issue #3323: POST /search/ai-agent rides the same mount; it
    // dispatches over deps.env's AI_SEARCH_AGENT Durable Object
    // binding and threads this mount's session login as callerLogin.
    const searchHubResponse = await handleSearchHubRoutes(execution, universal, {
      env: deps.env,
      userLogin: request.headers.get("x-user-login") || "",
      sql: deps.ctx.storage.sql,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return searchHubResponse ?? null;
    },
  },
  {
    handler: handleAutopilotRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-05: autopilot control center routes (GET /autopilot,
    // POST /autopilot/state, POST /autopilot/kill-switch,
    // POST|PUT /autopilot/limits, POST /autopilot/evaluate) are handled
    // by src/server/routes/handlers/autopilot.ts. Invoked at this exact position
    // in the sequential matching sequence (between the audit handler and
    // the Persistent Memory endpoint); a non-null return matched.
    const autopilotResponse = await handleAutopilotRoutes(execution, universal, {
      // #5061: verdict-trend thresholds come from the deployment env.
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      getAutopilotState: () => getAutopilotStateService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY),
      writeAutopilotState: (patch) => writeAutopilotStateService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY, patch),
      evaluateAndRecordAutopilotVerdict: (params) => evaluateAutopilotVerdictService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY, params),
    }, request, url, path, sessionId);
      return autopilotResponse ?? null;
    },
  },
  {
    handler: handleMemoryResetRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-06: memory + reset routes (GET/POST/DELETE /memory,
    // POST|DELETE|GET /clear|/reset) are handled by
    // src/server/routes/handlers/memoryReset.ts. Invoked at this exact position
    // in the sequential path.endsWith matching sequence (between the
    // autopilot handler and the referrals+ads handler); a non-null
    // return matched.
    const memoryResetResponse = await handleMemoryResetRoutes(execution, universal, {
      ensureTables: () => deps.ensureTables(),
      getOrm: () => deps.getOrm(),
      // #1723: env for the MEMORY_READ_MODE env level on GET /memory.
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      abortAllRequests: (_reason) => deps.abortAllRequests(),
      resetTurnState: () => deps.resetTurnState(),
      clearConversationMessages: async () => {
        await deps.clearMessages();
      },
    }, request, url, path, sessionId);
      return memoryResetResponse ?? null;
    },
  },
  {
    handler: handleReferralsAdsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-03: referrals + sponsored ads (community group) are
    // handled by src/server/routes/handlers/adsRevenueReferrals.ts. Invoked at this
    // exact position in the sequential path.endsWith matching sequence
    // (between /memory and the payments block); a non-null return matched.
    const referralsAdsResponse = await handleReferralsAdsRoutes(execution, universal, {
      getOrm: () => deps.getOrm(),
      ensureTables: () => deps.ensureTables(),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      env: deps.env, // #1721: global-env fallback for the ads/revenue switches.
    }, request, url, path, sessionId);
      return referralsAdsResponse ?? null;
    },
  },
  {
    handler: handlePaymentsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-07: payments routes (Multi-Gateway Payments & DID
    // Management API) are handled by src/server/routes/handlers/payments.ts.
    // Invoked at this exact position in the sequential path.endsWith
    // matching sequence (between the referrals+ads handler and the
    // Cloudflare Agentic Payments block); a non-null return matched.
    const paymentsResponse = await handlePaymentsRoutes(execution, universal, {
      env: deps.env,
      ensureTables: () => deps.ensureTables(),
      getOrm: () => deps.getOrm(),
      getAuditPolicyPort: () => deps.auditPolicyPort(),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return paymentsResponse ?? null;
    },
  },
  {
    handler: handlePaymentAssuranceLiveRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2059: live PaymentWorkflow assurance routes (test the
    // live deployed workflow end-to-end with test inputs; no fake
    // seams). Invoked at this exact position in the sequential
    // path.endsWith matching sequence (between the payments
    // handler and the Cloudflare Agentic Payments block); a
    // non-null return matched. The handler itself enforces the
    // payment_assurance flag, caller identity, and the
    // PAYMENT_ASSURANCE_LIVE_LOGINS allowlist.
    const paymentAssuranceLiveResponse = await handlePaymentAssuranceLiveRoutes(execution, universal, {
      env: deps.env,
    }, request, url, path, sessionId);
      return paymentAssuranceLiveResponse ?? null;
    },
  },
  {
    handler: handleAgenticPaymentsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-17: Cloudflare Agentic Payments routes (x402 & MPP:
    // GET /payments/agentic/wallet, GET|POST
    // /payments/agentic/auto-approve-limit) are handled by
    // src/server/routes/handlers/agenticPayments.ts. Invoked at this exact
    // position in the sequential path.endsWith matching sequence
    // (between the payments handler and the premium handler);
    // a non-null return matched.
    const agenticPaymentsResponse = await handleAgenticPaymentsRoutes(execution, universal, {
      env: deps.env,
      // Issue #3922: the instance's settings reader (the ND
      // backstop gate's stored layer on the redemption start).
      readSettingRaw: (key) => deps.readSettingRaw(key),
      getOrm: () => deps.getOrm(),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return agenticPaymentsResponse ?? null;
    },
  },
  {
    handler: handlePlatformUsersRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2220 (program #2218 slice 2): user administration
    // routes live in src/supra/suprasec/gateway/platformUsers.ts. Invoked
    // immediately after the agentic-payments handler, before
    // premium; a non-null return matched.
    const platformUsersResponse = await handlePlatformUsersRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return platformUsersResponse ?? null;
    },
  },
  {
    handler: handlePlatformTenantRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2221 + #4605: tenant admin routes, after agentic-payments,
    // with the orchestrator audit funnel supplied.
    const platformTenantResponse = await handlePlatformTenantRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return platformTenantResponse ?? null;
    },
  },
  {
    handler: handlePlatformAccountRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2222 (program #2218, slice 4): platform account
    // administration routes (routes/platformAccounts.ts), after
    // the agentic-payments handler; a non-null return matched.
    // The verified login (set by src/server.ts from the session)
    // is the identity and the audit actor.
    const platformAccountResponse = await handlePlatformAccountRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return platformAccountResponse ?? null;
    },
  },
  {
    handler: handlePlatformChannelRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3169 (program #2218): platform channel
    // administration routes (routes/platformChannels.ts), after
    // the account-admin handler and before premium; a non-null
    // return matched. Tenant-level delivery-channel enablement
    // flags, operator-gated like the tenant slice.
    const platformChannelResponse = await handlePlatformChannelRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return platformChannelResponse ?? null;
    },
  },
  {
    handler: handlePremiumRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-08: premium paid-trading routes (Paid Trading Service:
    // Institutional Options Screener, Equity Research, Anomaly Signals)
    // are handled by src/server/routes/handlers/premium.ts. Invoked at this exact
    // position in the sequential matching sequence (between the Cloudflare
    // Agentic Payments block and the Environment & E*TRADE Trading APIs
    // block); a non-null return matched.
    const premiumResponse = await handlePremiumRoutes(execution, universal, makePremiumRouteContext(deps), request, url, path, sessionId);
      return premiumResponse ?? null;
    },
  },
  {
    handler: handleBrokerOptionsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3233 (program #3216): broker-neutral options reads. The selected
    // broker serves /broker/options/*; a capability it does not implement is a
    // coded 501 naming that broker. The legacy /etrade/options/* block below is
    // untouched (its route inventory is byte-pinned by #995).
    const brokerOptionsResponse = await handleBrokerOptionsRoutes(execution, universal, {
      env: deps.env,
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
    }, request, url, path, sessionId);
      return brokerOptionsResponse ?? null;
    },
  },
  {
    handler: handleBrokerReadsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2853 (gap G2): the account/position reads the neutral broker
    // panels render. Gated by the broker_panel_contract flag; a broker that
    // cannot serve the read answers a coded 501 naming that broker.
    const brokerReadsResponse = await handleBrokerReadsRoutes(execution, universal, {
      env: deps.env,
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
    }, request, url, path, sessionId);
      return brokerReadsResponse ?? null;
    },
  },
  {
    handler: handleBrokerRiskRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3324: portfolio risk for the selected broker. The model is the
    // platform's; the book, Greeks, and spot price come from the broker that
    // holds them. Declared per broker in the catalogue.
    const brokerRiskResponse = await handleBrokerRiskRoutes(execution, universal, {
      env: deps.env,
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
    }, request, url, path, sessionId);
      return brokerRiskResponse ?? null;
    },
  },
  {
    handler: handleBrokerScreenRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3272 S2: stock screening for the selected broker. The platform
    // does the math; only the quotes come from the broker, so a broker with
    // no screener API can still screen its own universe.
    const brokerScreenResponse = await handleBrokerScreenRoutes(execution, universal, {
      env: deps.env,
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
      // Issue #4433: the agent the engine seam gates + reads back through.
      getScreenerGateways: (userLogin) => deps.getScreenerGateways(userLogin),
    }, request, url, path, sessionId);
      return brokerScreenResponse ?? null;
    },
  },
  {
    handler: handleBrokerConnectRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3351: Alpaca sign-in. A credential surface, not a panel read: it is
    // the one place a pair is verified and stored, so it sits with the broker
    // routes rather than inside a broker-specific handler.
    const brokerConnectResponse = await handleBrokerConnectRoutes(execution, universal, {
      env: deps.env,
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
    }, request, url, path, sessionId);
      return brokerConnectResponse ?? null;
    },
  },
  {
    handler: handleAccountBindingRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #6257 — the binding route must key by the verified login, not the
    // DO instance id: every login-keyed reader (schedules, orders, autopilot,
    // copilot, NLQ, research) looks bindings up by login. Fall back to the DO
    // id only when the Worker attached no verified login (no session).
    // Issue #6874 — bindings live in D1 now, keyed by that same login; the
    // #6257 DO instance-id migration is gone with the DO seam (clean
    // cutover, no data migration).
    const bindingUserLogin = request.headers.get("x-user-login")?.trim() || sessionId;
    const accountBindingResponse = await handleAccountBindingRoutes(request, url, path, bindingUserLogin, {
      env: deps.env,
    });
      return accountBindingResponse ?? null;
    },
  },
  {
    handler: handleBrokerGateRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Provider/broker slice 1: the broker gate delegation
    // (src/server/routes/handlers/brokerGate.ts). Invoked at this exact
    // position in the sequential matching sequence (after the
    // premium delegation, before the E*TRADE broker delegation);
    // a non-null return matched. It returns the coded
    // FAILURE_BROKER_UNAVAILABLE response for /etrade/ broker and
    // watchlist paths when the tenant broker is not etrade, and
    // null otherwise (including /etrade/options/* data paths).
    const brokerGateResponse = await handleBrokerGateRoutes(execution, universal, {
      env: deps.env,
    }, request, url, path, sessionId);
      return brokerGateResponse ?? null;
    },
  },
  {
    handler: handleEtradeBrokerRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-09: E*TRADE broker routes (Environment & E*TRADE Trading
    // APIs block) are handled by src/server/routes/handlers/etradeBroker.ts
    // (handleEtradeBrokerRoutes). Invoked at this exact position in the
    // sequential matching sequence (after the premium delegation);
    // a non-null return matched.
    const etradeBrokerResponse = await handleEtradeBrokerRoutes(execution, universal, {
      env: deps.env,
      notifySettingsChanged,
      traceId: parseTraceparent(request.headers.get("traceparent"))?.traceId ?? null,
      asyncJobId: request.headers.get("x-async-job-id") || undefined,
      scheduleScreenerFollowups: (outcome: ScreenerRunOutcome, userLogin: string) =>
        scheduleScreenerFollowups(undefined, undefined, deps.asyncJobsContext(), outcome, userLogin),
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader/writer for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
      writeSetting: (key, value) => deps.writeSetting(key, value),
      writeSettingD1: (key, value) => deps.writeSettingD1(key, value),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      getScreenerGateways: (userLogin) => deps.getScreenerGateways(userLogin),
      persistScreenerReportCanonical: (result) => deps.persistScreenerReportCanonical(result),
      evaluateAndRecordAutopilotVerdict: (params) => evaluateAutopilotVerdictService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY, params),
      getAutopilotState: () => getAutopilotStateService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY),
      incrementAutopilotOrdersToday: () => incrementAutopilotOrdersService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY),
      schedule: ((when, callback, payload) => deps.schedule(when, callback as string, payload)) as EtradeBrokerRouteDeps["schedule"],
      cancelSchedule: (id) => deps.cancelSchedule(id),
    }, request, url, path, sessionId);
      return etradeBrokerResponse ?? null;
    },
  },
  {
    handler: handleBrokerOrderRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3089: broker-routed order endpoints (preview/execute/
    // orders resolve the platform from the registry and bind the
    // draft to its broker). Invoked right after the E*TRADE block;
    // the legacy /etrade/* order routes above are untouched.
    const brokerOrderResponse = await handleBrokerOrderRoutes(request, url, path, sessionId, {
      env: deps.env,
      traceId: parseTraceparent(request.headers.get("traceparent"))?.traceId ?? null,
      asyncJobId: request.headers.get("x-async-job-id") || undefined,
      scheduleScreenerFollowups: (outcome: ScreenerRunOutcome, userLogin: string) =>
        scheduleScreenerFollowups(undefined, undefined, deps.asyncJobsContext(), outcome, userLogin),
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
      writeSetting: (key, value) => deps.writeSetting(key, value),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      getScreenerGateways: (userLogin) => deps.getScreenerGateways(userLogin),
      persistScreenerReportCanonical: (result) => deps.persistScreenerReportCanonical(result),
      evaluateAndRecordAutopilotVerdict: (params) => evaluateAutopilotVerdictService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY, params),
      getAutopilotState: () => getAutopilotStateService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY),
      incrementAutopilotOrdersToday: () => incrementAutopilotOrdersService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY),
      schedule: ((when, callback, payload) => deps.schedule(when, callback as string, payload)) as EtradeBrokerRouteDeps["schedule"],
      cancelSchedule: (id) => deps.cancelSchedule(id),
    });
      return brokerOrderResponse ?? null;
    },
  },
  {
    handler: handleTradingIntegrationsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // The requestedEnv binding stays inline in the dispatcher: it is
    // computed once here and passed through the context to the E*TRADE
    // options and watchlists delegations below. The broker handlers
    // recompute their own copy inside the module.
    // Issue #2482: the binding is the persisted per-login environment
    // selection, never the request header — options and watchlist data
    // must agree with every other broker surface.
    // #7577 (f): the stored env comes from D1 when the orchestrator
    // supplies the D1 reader; the sync resolver is fed the awaited value.
    await ctx.requestedEnv(); // resolved once, at this exact position (#7953 table)

    // Issue #359-10: omnichannel trading channel routes (email / slack /
    // browser / voice trading integrations) are handled by
    // src/server/routes/handlers/tradingIntegrations.ts
    // (handleTradingIntegrationsRoutes). Invoked at this exact position in
    // the sequential path.endsWith matching sequence (after the E*TRADE
    // broker routes block, before the broker activity delegation); a
    // non-null return matched.
    const tradingIntegrationsResponse = await handleTradingIntegrationsRoutes(execution, universal, {
      env: deps.env,
      getOrm: () => deps.getOrm(),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      agentCtx: deps.ctx,
      nlqSchedulingPort: () => deps.nlqSchedulingPort(),
      // Issue #1262 Phase 4: channel NLQ deps need DO storage SQL
      // for the scan/profile stores and discovery runners.
      getStorageSql: () => deps.ctx.storage.sql,
      // #7577: channel switches are D1-backed (SupraSet).
      readSettingRaw: (key) => deps.readSettingRawD1(key),
    }, request, url, path, sessionId);
      return tradingIntegrationsResponse ?? null;
    },
  },
  {
    handler: handleEtradeBrokerActivityRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-09: E*TRADE broker account-activity routes (transactions,
    // alerts, product lookup) are handled by
    // src/server/routes/handlers/etradeBroker.ts (handleEtradeBrokerActivityRoutes).
    // Invoked at this exact position in the sequential matching sequence
    // (after the trading channels block, before the options block);
    // a non-null return matched.
    const etradeBrokerActivityResponse = await handleEtradeBrokerActivityRoutes(execution, universal, {
      env: deps.env,
      traceId: parseTraceparent(request.headers.get("traceparent"))?.traceId ?? null,
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      writeSetting: (key, value) => deps.writeSetting(key, value),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      getScreenerGateways: (userLogin) => deps.getScreenerGateways(userLogin),
      persistScreenerReportCanonical: (result) => deps.persistScreenerReportCanonical(result),
      evaluateAndRecordAutopilotVerdict: (params) => evaluateAutopilotVerdictService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY, params),
      getAutopilotState: () => getAutopilotStateService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY),
      incrementAutopilotOrdersToday: () => incrementAutopilotOrdersService(undefined, undefined, autopilotDepsFor(deps), AUTOPILOT_STATE_KEY),
      schedule: ((when, callback, payload) => deps.schedule(when, callback as string, payload)) as EtradeBrokerRouteDeps["schedule"],
      cancelSchedule: (id) => deps.cancelSchedule(id),
    }, request, url, path, sessionId);
      return etradeBrokerActivityResponse ?? null;
    },
  },
  {
    handler: handleOptionsProviderGateRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Provider/broker slice 2 (issue #2598): the options feed gate
    // delegation (src/server/routes/handlers/optionsProviderGate.ts). Invoked at
    // this exact position in the sequential matching sequence
    // (immediately before the E*TRADE options delegation); a non-null
    // return matched. It returns the coded
    // FAILURE_DATA_PROVIDER_UNAVAILABLE response for live-chain options
    // paths when the tenant's selected data provider does not declare
    // optionsChains, and null otherwise — including every stored-run
    // read, the catalog, and config, which read no live chain.
    const optionsProviderGateResponse = await handleOptionsProviderGateRoutes(execution, universal, {
      env: deps.env,
    }, request, url, path, sessionId);
      return optionsProviderGateResponse ?? null;
    },
  },
  {
    handler: handleEtradeOptionsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-11: E*TRADE options routes (chains / expire-dates / scans /
    // iv-history / profiles / strategy) and the trading/options routes
    // (llm-ideas / compare / recommend / catalog / strategies / screen /
    // unified / config) are handled by src/server/routes/handlers/etradeOptions.ts
    // (handleEtradeOptionsRoutes). Invoked at this exact position in the
    // sequential path.endsWith matching sequence (after the E*TRADE broker
    // account-activity delegation, before the watchlists block); a non-null
    // return matched. The requestedEnv binding stays inline in the
    // dispatcher (shared with the watchlists delegation below) and is
    // passed through the context.
    const requestedEnv = await ctx.requestedEnv();
    const etradeOptionsResponse = await handleEtradeOptionsRoutes(execution, universal, {
      env: deps.env,
      asyncJobId: request.headers.get("x-async-job-id") || undefined,
      scheduleScreenerFollowups: (outcome: ScreenerRunOutcome, userLogin: string) =>
        scheduleScreenerFollowups(undefined, undefined, deps.asyncJobsContext(), outcome, userLogin),
      getOrm: () => deps.getOrm(),
      agentCtx: deps.ctx,
      ensureTables: () => deps.ensureTables(),
      requestedEnv,
      getScreenerGateways: (userLogin) => deps.getScreenerGateways(userLogin),
    }, request, url, path, sessionId);
      return etradeOptionsResponse ?? null;
    },
  },
  {
    handler: handleWatchlistsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-12: E*TRADE watchlists routes (list / details / create /
    // save-screen / delete) are handled by src/server/routes/handlers/watchlists.ts
    // (handleWatchlistsRoutes). Invoked at this exact position in the
    // sequential path.endsWith matching sequence (after the E*TRADE options
    // delegation, before the Alpaca block); a non-null return matched. The
    // requestedEnv binding stays inline and is passed through the context.
    const requestedEnv = await ctx.requestedEnv();
    const watchlistsResponse = await handleWatchlistsRoutes(execution, universal, {
      env: deps.env,
      getOrm: () => deps.getOrm(),
      requestedEnv,
    }, request, url, path, sessionId);
      return watchlistsResponse ?? null;
    },
  },
  {
    handler: handleAlpacaTradingRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    const alpacaTradingResponse = await handleAlpacaTradingRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return alpacaTradingResponse ?? null;
    },
  },
  {
    handler: handleMarketDataQuoteResearchRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // ==========================================
    // Market Data Research & Quoting APIs (yfinance & Alpaca)
    // ==========================================

    const marketDataResearchResponse = await handleMarketDataQuoteResearchRoutes(execution, universal, {
      env: deps.env,
      // Issue #3922: the instance's settings reader (the ND
      // gate's stored layer for this route's mode admission).
      readSettingRaw: (key) => deps.readSettingRaw(key),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      getScreenerGateways: (userLogin?: string) => deps.getScreenerGateways(userLogin),
      persistScreenerReportCanonical: (result) => deps.persistScreenerReportCanonical(result),
    }, request, url, path, sessionId);
      return marketDataResearchResponse ?? null;
    },
  },
  {
    handler: handleAlpacaMarketDataRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    const alpacaMarketDataResponse = await handleAlpacaMarketDataRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return alpacaMarketDataResponse ?? null;
    },
  },
  {
    handler: handleMarketDataCompareScreenRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    const marketDataScreeningResponse = await handleMarketDataCompareScreenRoutes(execution, universal, {
      env: deps.env,
      // Issue #3922: the instance's settings reader (the ND
      // gate's stored layer for this route's mode admission).
      readSettingRaw: (key) => deps.readSettingRaw(key),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      getScreenerGateways: (userLogin?: string) => deps.getScreenerGateways(userLogin),
      persistScreenerReportCanonical: (result) => deps.persistScreenerReportCanonical(result),
    }, request, url, path, sessionId);
      return marketDataScreeningResponse ?? null;
    },
  },
  {
    handler: handleMarketDataScreenServiceRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // #7838: the market-data screen runs through the SupraRes
    // service; identity is the server-set login only (no session
    // fallback — an anonymous screen refuses 401, as before).
    const screenResponse = await handleMarketDataScreenServiceRoutes(execution, universal, { service: ctx.screenerService, identity: ctx.screenerIdentity, historyLimit: ctx.screenerHistoryLimit, screenUserLogin: ctx.screenUserLogin }, request, url, path, sessionId);
      return screenResponse ?? null;
    },
  },
  {
    handler: handleScreenerReportServiceRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // #7838: /screener/latest + report downloads/regenerate via the
    // SupraRes service (the #7146 collation read), at the position
    // the handler branches occupied.
    const screenerServiceResponse = await handleScreenerReportServiceRoutes(execution, universal, { service: ctx.screenerService, identity: ctx.screenerIdentity, historyLimit: ctx.screenerHistoryLimit }, request, url, path, sessionId);
      return screenerServiceResponse ?? null;
    },
  },
  {
    handler: handleScreenerResearchRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // ==========================================
    // Cloudflare Agents Task Scheduling Management APIs
    // ==========================================

    // Issue #359-15: screener + autonomous research routes (/screener/*,
    // options PDF, /research/*) live in src/server/routes/handlers/screenerResearch.ts
    // (handleScreenerResearchRoutes), invoked at this exact position in the
    // sequential path.endsWith sequence (after the market-data compare/screen
    // delegation, before the task schedules block); a non-null return
    // matched. Orchestrator-owned helpers arrive via the context object.
    const screenerResearchResponse = await handleScreenerResearchRoutes(execution, universal, {
      getScreenerGateways: (userLogin?: string) => deps.getScreenerGateways(userLogin),
      getScreenerExecutionContext: () => deps.getScreenerExecutionContext(),
      getResearchAgent: (userLogin?: string) => deps.getResearchAgent(userLogin),
      runResearchAndPublish: (trigger, userLogin, selection) =>
        deps.runResearchAndPublish(trigger, userLogin, selection),
      getOrm: () => deps.getOrm(),
      traceId: parseTraceparent(request.headers.get("traceparent"))?.traceId ?? null,
      // Issue #1661: DO blob handle for full capture on the backtest leg.
      getStorage: () => deps.ctx.storage,
      readSettingRaw: (key) => deps.readSettingRaw(key),
      writeSetting: (key, value) => deps.writeSetting(key, value),
      env: deps.env,
    }, request, url, path, sessionId);
      return screenerResearchResponse ?? null;
    },
  },
  {
    handler: handleOpportunityHuntRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue 6273: Opportunity Hunt on-demand run (POST /opportunity-hunt/run)
    // lives in src/server/routes/handlers/opportunityHunt.ts
    // (handleOpportunityHuntRoutes), invoked at this exact position in the
    // sequential path.endsWith sequence (right after the screener + research
    // delegation, before the maintenance block); a non-null return matched.
    const opportunityHuntResponse = await handleOpportunityHuntRoutes(execution, universal, {
      env: deps.env,
      // Issue 6406 — the hunt's holdings read reuses the broker-reads blocks.
      getOrm: () => deps.getOrm(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577 (f): the D1 reader for the broker-environment key only.
      readSettingRawD1: (key) => deps.readSettingRawD1(key),
    }, request, url, path, sessionId);
      return opportunityHuntResponse ?? null;
    },
  },
  {
    handler: handleMaintenanceRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2280: maintenance routes run before the schedules routes.
    const maintenanceResponse = await handleMaintenanceRoutes(execution, universal, {
      agentCtx: deps.ctx,
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      // Issue #6503 step 8b — the clear-table gate's identity input:
      // the same accessor the schedules routes resolve the caller
      // through, so the gate sees the verified session identity.
      getScreenerExecutionContext: () => deps.getScreenerExecutionContext(),
    }, request, url, path, sessionId);
      return maintenanceResponse ?? null;
    },
  },
  {
    handler: handleServiceUserRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2331 slice 1: service-user provisioning routes run after
    // maintenance, before schedules; the route logic itself lives in
    // routes/serviceUser.ts, the class gains no logic.
    const serviceUserResponse = await handleServiceUserRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return serviceUserResponse ?? null;
    },
  },
  {
    handler: handleDelegationRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3153: delegation management routes run after
    // service-user, before admin tenant queues; the route logic
    // itself lives in routes/delegations.ts, the class gains no
    // logic.
    const delegationResponse = await handleDelegationRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return delegationResponse ?? null;
    },
  },
  {
    handler: handleAdminTenantQueueRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2457: cross-tenant queue routes run after service-user,
    // before schedules; the route logic itself lives in
    // routes/adminTenantQueues.ts, the class gains no logic.
    const adminTenantQueueResponse = await handleAdminTenantQueueRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return adminTenantQueueResponse ?? null;
    },
  },
  {
    handler: handleKvWipeRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2489: KV wipe routes run after admin tenant queues,
    // before schedules; the route logic itself lives in
    // routes/kvWipe.ts, the class gains no logic.
    const kvWipeResponse = await handleKvWipeRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return kvWipeResponse ?? null;
    },
  },
  {
    handler: handleDataLifecycleRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3250: admin data lifecycle routes (clean state,
    // platform bootstrap, tenant bootstrap) run after kvWipe in
    // the admin neighbourhood; every default is resolved inside
    // routes/dataLifecycle.ts from env, the class gains no logic.
    const dataLifecycleResponse = await handleDataLifecycleRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return dataLifecycleResponse ?? null;
    },
  },
  {
    handler: handleOrchestratorMigrationRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #2681: orchestrator-migration routes run after kvWipe,
    // before schedules; the route logic itself lives in
    // routes/orchestratorMigration.ts, the class gains no logic.
    const migrationResponse = await handleOrchestratorMigrationRoutes(execution, universal, {
      env: deps.env,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      storage: deps.ctx.storage as never,
      listSchedules: () => deps.listSchedules() as unknown as Promise<import("../../server/routes/handlers/orchestratorMigration").MigrationSchedule[]>,
      schedule: (when, callback, payload, options) => deps.schedule(when, callback as string, payload, options),
      scheduleEvery: (intervalSeconds, callback, payload) => deps.scheduleEvery(intervalSeconds, callback as string, payload),
    }, request, url, path, sessionId);
      return migrationResponse ?? null;
    },
  },
  {
    handler: handleSchedulesRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #359-16: schedules task-scheduling routes (list/create/cancel/
    // trigger-*) are handled by src/server/routes/handlers/schedules.ts
    // (handleSchedulesRoutes). Invoked at this exact position in the
    // sequential path.endsWith matching sequence (after the screener +
    // research delegation, before the Not-found fallthrough); a non-null
    // return matched. Issue #3121 (SupraTik phase 1, completion sweep):
    // this host serves ONLY the delegated execution triggers now — the
    // full family moved to ScheduledAgent in item 1, and only the four
    // trigger routes still execute here because their data has not
    // moved (options-discovery stores, retention tables). The flag makes
    // handleSchedulesRoutes return null for every other schedules path,
    // so it falls through to the Not-found terminus instead of serving
    // a split-brain management surface. Orchestrator-owned helpers (the
    // SDK scheduling port, audit, getOrm, autonomousMarketScreen/
    // autoRenewETradeTokens, getScreenerExecutionContext, the #111
    // callback allow-list constants) arrive via the context object.
    const schedulesResponse = await handleSchedulesRoutes(execution, universal, {
      env: deps.env,
      agentCtx: deps.ctx,
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      serveOnlyDelegatedExecutionPaths: true,
      listSchedules: (criteria) => deps.listSchedules(criteria),
      cancelSchedule: (id) => deps.cancelSchedule(id),
      getScheduleById: (id) => deps.getScheduleById(id),
      schedule: (when, callback, payload, options) => deps.schedule(when, callback as string, payload, options),
      scheduleEvery: (intervalSeconds, callback, payload) => deps.scheduleEvery(intervalSeconds, callback as string, payload),
      getScreenerExecutionContext: () => deps.getScreenerExecutionContext(),
      getOrm: () => deps.getOrm(),
      scheduleScreenerFollowups: (outcome: ScreenerRunOutcome, userLogin: string, chainReport?: boolean) =>
        scheduleScreenerFollowups(undefined, undefined, deps.asyncJobsContext(), outcome, userLogin, chainReport),
      submitAsyncJob: (spec) => (deps as any).submitAsyncJob(spec),
      autonomousMarketScreen: (payload) => deps.autonomousMarketScreen(payload),
      autoRenewETradeTokens: (payload) => deps.autoRenewETradeTokens(payload),
      // Issue #4351 — a resumed declared task must be declared again now, not
      // on the next host start; the agent owns the SDK's reconcile hook.
      reconcileScheduledTasks: async () => {
        await (deps as unknown as { reconcileScheduledTasks?: () => Promise<void> }).reconcileScheduledTasks?.();
      },
      creatableScheduleCallbacks: CREATABLE_SCHEDULE_CALLBACKS,
      accountScopedScheduleCallbacks: ACCOUNT_SCOPED_SCHEDULE_CALLBACKS,
      runScheduleCallback: makeRunScheduleCallback(deps),
    }, request, url, path, sessionId);
      return schedulesResponse ?? null;
    },
  },
  {
    handler: handleStockCopilotRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3422: Stock Copilot status + pause/resume control
    // routes (routes/stockCopilot.ts) run after schedules, before
    // the Not-found fallthrough; a non-null return matched. The
    // context is the instance's own storage handle + acting
    // identity, so the panel reads and controls only the signed-in
    // user's own copilot loop.
    const stockCopilotResponse = await handleStockCopilotRoutes(execution, universal, {
      env: deps.env,
      sql: deps.ctx.storage.sql,
      // Issue #4001 (follow-up): the dispatch-probe read needs the
      // instance's KV storage handle alongside the sql handle.
      storage: deps.ctx.storage,
      getScreenerExecutionContext: () => deps.getScreenerExecutionContext(),
      // #7577: the stock-copilot handler reads and writes its keys
      // from D1 (SupraSet) — the same store the cycle and the status
      // read resolve from. No DO copy: a control write that stayed on
      // the DO store would be invisible to the D1 reads.
      readSettingRaw: (key) => deps.readSettingRawD1(key),
      writeSetting: (key, value) => deps.writeSettingD1(key, value),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return stockCopilotResponse ?? null;
    },
  },
  {
    handler: handleCopilotChannelsRoutes,
    run: async (ctx) => {
      const { deps, request, url, path, sql, sessionId, execution, universal, notifySettingsChanged, supraSetSettings } = ctx;
    // Issue #3773: the chat surface's per-registration channel
    // projection read (routes/copilotChannels.ts) runs after the
    // Stock Copilot routes, before the Not-found fallthrough. It
    // resolves the requested registration's channel switches
    // through the same projection the stock status read serves,
    // so the composer mic and the panel voice control can never
    // disagree about whether voice serves.
    const copilotChannelsResponse = await handleCopilotChannelsRoutes(execution, universal, {
      env: deps.env,
      getScreenerExecutionContext: () => deps.getScreenerExecutionContext(),
      readSettingRaw: (key) => deps.readSettingRaw(key),
      // #7577: channel/voice entries are D1-backed (SupraSet).
      readSettingRawAsync: (key) => deps.readSettingRawD1(key),
      writeSettingAsync: (key, value) => deps.writeSettingD1(key, value),
      // Issue #3741: the config write gateway writes through the
      // instance's own settings machinery and audits through the
      // instance's audit history (the stock-copilot idiom).
      writeSetting: (key, value) => deps.writeSetting(key, value),
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
    }, request, url, path, sessionId);
      return copilotChannelsResponse ?? null;
    },
  },
];

/**
 * The orchestrator's HTTP route dispatch: build the context once,
 * then execute SUPRAVIA_DISPATCH_TABLE in order. First non-null
 * handler wins; Not-found fallthrough last.
 */
export async function routeRequest(deps: RouteRequestDeps, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const sql = deps.ensureTables();
  const sessionId = deps.sessionKey();
  // #7838: the SupraRes screener service — legacy screener paths
  // (presets, latest, report downloads/regenerate, market-data
  // screen) invoke it directly; identity is the resolved login
  // parameter, never a header read inside the service.
  const screenerService = createScreenerService(deps.env, {
    audit: (type, agent, payload) => deps.audit(type, agent, payload),
    readSettingRaw: (key) => deps.readSettingRaw(key),
    persistScreenerReportCanonical: (result) => deps.persistScreenerReportCanonical(result),
    // Lazy gateway: constructing the service must not require the
    // screener gateway on routes that never touch the screener.
    gateway: new Proxy({} as ReturnType<RouteRequestDeps["getScreenerGateways"]>, {
      get: (_target, prop) => {
        const gateway = deps.getScreenerGateways() as unknown as Record<string | symbol, unknown>;
        const value = gateway[prop];
        return typeof value === "function" ? value.bind(gateway) : value;
      },
    }),
  });
  const screenerIdentity = request.headers.get("x-user-login") || sessionId;
  const screenerHistoryLimit = getScreenerConfig(deps.env).acquisition.historyLimit;

  // Phase 5 (#6983) — the composed pair the DO shell resolved once per
  // request (carried on the Request). Absent/denied — or a direct
  // caller, a test, a rebuilt feed-dispatch Request — leaves the pair
  // undefined; handlers fall back to an env-only mode resolution with
  // identical answers (the shell resolves from the same env).
  const platform = doRoutePlatformContext(request);
  const execution = platform?.outcome === "resolved" ? platform.context : undefined;
  const universal = platform?.outcome === "resolved" ? platform.env : undefined;

  // Issue #3471 (moved #7577 (f)): the settings-change notifier
  // the selection write routes (environment switch, tenant
  // providers) fire after their writes commit. The production
  // notifier calls the SupraSet subscriber directly, in-process —
  // no webhook channel, no secret, no namespace, no timeout —
  // deferred through waitUntil so the subscriber runs after this
  // request completes rather than contending with it; the
  // delivery itself is best-effort and logged.
  const notifySettingsChanged =
    deps.notifySettingsChanged ??
    createDirectSettingsChangeNotifier(deps.env, {
      audit: (type, agent, payload) => deps.audit(type, agent, payload),
      waitUntil: (promise) => deps.ctx.waitUntil(promise),
    });

  // #7577 (Thin Orchestrator slice 3) — HITL + confirmation TTL
  // come from the D1 settings port (SupraSet), not the Orchestrator's
  // DO-backed wrappers. AGENT_DB unbound ⇒ the legs are omitted, so
  // the routes answer 503 with a named reason (the #7131 shape),
  // never a TypeError, never a silent DO fallback.
  const supraSetSettings = resolveSettingsD1(deps.env);

  let requestedEnvPromise: Promise<TradingMode | undefined> | undefined;
  const ctx: RouteDispatchInput = {
    deps, request, url, path, sql, sessionId, execution, universal,
    notifySettingsChanged, supraSetSettings,
    screenerService, screenerIdentity, screenerHistoryLimit,
    screenUserLogin: request.headers.get("x-user-login") ?? "",
    requestedEnv: () => (requestedEnvPromise ??= (async () => {
      const storedEnv = await readBrokerEnvironmentStored(deps);
      return resolveBrokerEnvironmentFromSettings(
        (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
        deps.env,
      );
    })()),
  };
  for (const entry of SUPRAVIA_DISPATCH_TABLE) {
    const response = await entry.run(ctx);
    if (response) return response;
  }
  return new Response("Not found", { status: 404 });
}

/**
 * #7827 item 6 / #7953 — handler estate DERIVED from the one
 * execution table above (pinned against the call sequence by
 * tests/supravia_gateway_7469.test.ts). The gateway catalogue derives
 * from these references, so it cannot drift from what runs.
 */
export const SUPRAVIA_DISPATCH_HANDLERS = SUPRAVIA_DISPATCH_TABLE.map((e) => e.handler);

/** Dispatch group names derived from the handler references. */
export const SUPRAVIA_DISPATCH_GROUPS: readonly string[] =
  SUPRAVIA_DISPATCH_HANDLERS.map((handler) => handler.name);

export const SupraViaGatewayCatalogueSchema = z.object({
  capability: z.literal("supravia"),
  alias: z.literal("@supra/via"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  dispatchGroups: z.array(z.string()),
  dispatchGroupCount: z.number(),
});
export type SupraViaGatewayCatalogue = z.infer<typeof SupraViaGatewayCatalogueSchema>;

/** Catalogue derived from the dispatch handler references. */
export function supraViaGatewayCatalogue(): SupraViaGatewayCatalogue {
  return SupraViaGatewayCatalogueSchema.parse({
    capability: "supravia",
    alias: "@supra/via",
    surfaces: ["api", "mcp"],
    dispatchGroups: [...SUPRAVIA_DISPATCH_GROUPS],
    dispatchGroupCount: SUPRAVIA_DISPATCH_GROUPS.length,
  });
}
