import type { TradingMode } from "../config/modeSwitch";
import type { AgentContext, Schedule } from "agents";
import type {
  ChatResponseResult,
  TurnConfig,
  TurnContext,
  UiChatMessage,
} from "../actors/actorPorts";
import { createCfActorSession } from "../actors/cfAgentsAdapter";
import { PortThink, createThinkActorTurn, type SkillSource, type ThinkScheduledTaskContext, type ThinkScheduledTasks } from "../actors/thinkAdapter";
import type { ActorSessionPort, ActorTurnHooks, ActorTurnPort, ActorEmailEvent, ActorWebhookEvent } from "../actors/actorPorts";
import type { ToolSet } from "ai";
import { getWorkersAIModel } from "./model";
import { resolveScreenerAgentName } from "./screenerAgentName";
import { actorGateway } from "../services/cloudflareActorGateway";
import { copilotRegistrationForSourceTab } from "../services/copilotChannels";
import { runBizCopilotTenantBranch } from "../services/bizCopilotTenants";
import { runBizCopilotAccountBranch } from "../services/bizCopilotAccounts";
import { runBizCopilotChannelBranch } from "../services/bizCopilotChannels";
import type { JobOutcomeInput } from "../data/jobOutcomePorts";
import type { JobRunTrigger } from "../data/jobRunRecordPorts";
import {
  buildOrchestratorSystemPrompt, FINAL_REPLY_CONTRACT, withFinalReplyContract, resolveShadowMaxSteps,
  type StockCopilotPromptCapability,
} from "./chatPrompt";
import { resolveCopilotTradingSelection } from "./copilotTradingMode";
import { LLMJudge } from "./judge";
import { recordTurnEvaluation } from "../services/judgeScoreFeedback";
import { rememberTurnOutcome } from "../services/vectorTurnMemory";
import { runDailyMemoryConsolidation } from "../services/memoryConsolidation";
import { planNLQ, executeNLQQuery, executeNLQQueryAsync, type NLQSchedulingPort, type NLQSocialBriefPort, type NLQStockScreenPort } from "./nlq";
import { resolveErrorAspect, AgentErrorCode } from "../aspects/errorCodes";
import { logAspectEvent } from "../aspects/loggingAspect";
import { DatabaseORM } from "../orm";

import { PaymentGatewayService, normalizeGateway, isWebhookGateway, isSupportedGateway, SUPPORTED_GATEWAYS, type SupportedGateway } from "../services/payments";
import { computePortfolioRisk, aggregatePortfolioRisk, resolvePositionsSnapshot, evaluatePostTradeTotals, type CandidateGreekContribution } from "../services/portfolioRisk";
import { ETradeThinkHarness } from "../services/thinkHarness";
import {
  type OrderIntent,
  type PolicyVerdict,
  type PolicyVerdictAttestation,
} from "../services/riskPolicyEngine";
import { assessPortfolioConcentration } from "../services/portfolioConcentration";
import { sizeCandidateAgainstPortfolio, type SizingCandidate } from "../services/positionSizing";
import { generateHedgeProposals } from "../services/hedgeProposals";
import { ensureFrameworkQueueIndexes } from "../services/frameworkQueueIndexes";
import { createResourceUsagePort } from "../telemetry/createResourceUsagePorts";

import { sharedCorrelationService } from "../services/correlationService";
import type { ScreenerAgent } from "./screener-agent";
import { createScreenerAgentDoor } from "./scheduledTasksPipelineDoors";
import type { ResearchAgent } from "./research-agent";
import { evaluateResearchOutcome, type ResearchExecutionPath } from "../services/researchTaskLedger";
import { getEtapiConfig, setRuntimeEtapiConfigOverrides } from "../config/etapiConfig";
import { isDemoCalibratedChainsEnabled } from "../config/demoMode";
import {
  HTTP_DELIVERY_MODE_SWITCH,
  JOB_LIST_ENVELOPE_SWITCH,
  applyJobListEnvelope,
  jobsConfigErrorEvent,
  levelsForHttpDelivery,
  levelsForJobListEnvelope,
  resolveHttpDeliveryMode,
  resolveJobListEnvelope,
  shouldQueueApiRequest,
  type HttpDeliveryScopedModes,
  type JobListScopedModes,
} from "../config/asyncJobModes";
import type { PaymentsFlowScopedModes } from "../config/paymentsFlowModes";
import { BROKER_CATALOG, brokerCopilotCapability, isCopilotBroker, type AccountBindingTuple } from "../trading";
import { maskAccountId } from "../config/accountBindings";
import { accountBindingAuditFields, resolveValidatedExecutionAccountContext, type ExecutionAccountContext } from "../services/accountBindings";
import { buildOptionsDiscoveryPorts, createOptionsDiscoveryPorts } from "../data/createOptionsDiscoveryPorts";
import { createReportConfirmationAdapter } from "../data/createReportConfirmationPorts";
import { createD1UnifiedSchedulePorts } from "../data/createUnifiedSchedulePorts";

import { createOrmPorts } from "../data/createOrmPorts";
import { SqlLegacyChatStore } from "../data/doSqliteLegacyChatAdapter";
import { createDidAttestation, resolveAgentDidDocument } from "./did";
import { createMAS } from "./mas";
import { dispatchOrchestratorA2A, orchestratorA2AOutcome, type OrchestratorA2AOutcome } from "./orchestrator/a2aDispatch";
import {
  createAgentScheduleExecutorDepsForDo,
  executeAgentScheduleAction,
  nlqPortToAgentSdkAdapter,
  nlqPortToScheduleAlarms,
  type AgentScheduleActionRequest,
  type AgentScheduleExecutorDeps,
} from "../services/agentScheduleCapability";
import {
  AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
  type AgentScheduleLoopSettingsResolution,
} from "../services/agentScheduleLoopSettings";
import { resolveAgentConfigAsync } from "../services/agentConfigResolver";
import { createD1AgentScheduleLoopSettingsAdapter } from "../data/d1AgentScheduleLoopSettingsAdapter";
import { createOrchestratorAgentScheduleExecutorDeps } from "./orchestrator/agentScheduleExecutor";
import { resolveEffectiveScheduleFloor, resolveEffectiveSchedulePausedTriggerEnabled, resolveEffectiveScheduleStartPaused } from "../services/scheduleControls";
import {
  definePipelineJobFromSpecViaDoor,
  jobStatusRouteContext,
  getPipelineJobStatusViaDoor,
} from "./orchestrator/meshDoors";
import { handleJobStatusRoutes } from "../server/routes/handlers/jobStatus";
import { handleJobDefinitionsRoutes } from "../server/routes/handlers/jobDefinitions";
import { makeRunScheduleCallback, makeScheduleAlarmsPort } from "../server/routes/handlers/schedules";
import { buildChatErrorFallback, type ChatErrorFallbackDeps } from "./chatErrorFallback";
import { getScreenerExecutionContext, migrateLegacyScreenSchedules, removeUnownedBaselineSchedules, ensureIvHistoryCollectionRecord, ensureStrategyScanSchedule, resolveScheduledLogin, SCREENER_EXECUTION_CONTEXT_KEY, LEGACY_SCHEDULE_MIGRATION_KEY, STRATEGY_SCAN_CRON, type ScheduleMaintenanceDeps, type ScheduledAgentMaintenanceStub, type ScreenerExecutionContext } from "./orchestrator/scheduleMaintenance";
import { handleSettingsWebhook } from "./orchestrator/settingsWebhook";
import { createStockCopilotActivityPort } from "../data/createStockCopilotStorePorts";
import { STOCK_COPILOT_SCHEDULE, recordCopilotCycleFiringAttempt, runStockCopilotCycleCore, type CopilotCycleExecutionArgs, type CopilotProbeStorage, type ScheduledTasksCopilotDeps } from "./orchestrator/scheduledTasksCopilot";
import { buildOrchestratorSkillSources } from "./orchestrator/skillPacks";
import { autoRenewETradeTokens, autonomousGoalScreen, autonomousMarketScreen, autonomousStrategyDiscovery, collectIvHistory, expireStaleOrderDraft, runWorkflowStage, sendScheduledReminder, type ScheduledAgentScheduleCallbackStub, type ScheduledAgentWatchdogStub, type ScheduleCallbackExecutionResult, type ScheduledCallbackBroker, type ScheduledCallbackOutcome, type ScheduledCallbacksDeps } from "./orchestrator/scheduledCallbacks";
import {
  enforceScheduleBinding as enforceScheduleBindingGuard,
  outcomeWithBinding as outcomeWithBindingGuard,
} from "./orchestrator/scheduleBindingGuard";
import {
  staleLedgerSweepOutcome,
  staleAsyncJobSweepOutcome,
} from "../services/sweepWatchdogSchedule";
import {
  retireSystemScheduleAlarms,
  supersededDeclaredTaskAlarmIds,
} from "../services/unifiedScheduleManagement";
import { runScheduledScreeningSteps } from "../services/scheduledScreeningSteps";
import { nlqSchedulingPort, nlqSocialBriefPort, nlqStockScreenPort, type NlqPortsDeps, type ScheduledAgentScheduleStub } from "./orchestrator/nlqPorts";
import { formatTraceparent, newTraceContext, parseTraceparent } from "../observability/observabilityPorts";
import { observeDoRouteDispatch } from "../observability/scheduledJobOutcomes";
import { createAlertingPort } from "../observability/otelAlerting";
import { OBS_ALERTING_STUCK_RUN } from "../observability/otelMessages";
import { recordTraceHopBestEffort } from "../data/createMeshTracePorts";
import { createSocialBriefStoreFromNamespace } from "./social/briefStore";
import { fetchSlackPost } from "./social/delivery";
import { postSlackText } from "./resourceGoals";
import { renderChannelText } from "../outcomes/outcomeAspects";
import type { DoNamespaceLike } from "../data/durableKv";
import { readResearchConfigD1, writeResearchConfigD1 } from "../supra/supraset/core/researchConfig/researchConfigDoor";
import { resolveSupraSet } from "../supra/supraset/index";
import { isLoginShaped } from "../security/serviceIdentity";
import { sessionStore, wiredMembershipStore } from "../security/session";
import { establishDoRoutePlatformContext } from "../security/doRoutePlatformContext";
import {
  resolveAttributionEnvelope,
  resolvePlatformId,
  type AttributionEnvelopeOverride,
} from "../security/attributionEnvelope";
import { submitAsyncJob, recoverQueuedAsyncJobs, recoverStaleRunningAsyncJobs, getAsyncJob, listAsyncJobs, executeAsyncJob, sweepStaleAsyncJobs, scheduleScreenerFollowups, retryAsyncJob, retryFailedChainJobs, ASYNC_CAPABILITY_HANDLERS, type AsyncJobsDeps } from "../supra/supraflo/index";
import { type ScheduleWatchdogSweepResult } from "./orchestrator/scheduleWatchdog";
import { ensureOrchestratorTables } from "./orchestrator/tableSchema";
import { REPORT_CONFIRMATION_TTL_MS } from "./orchestrator/reportConfirmationTtl";
import { routeRequest, type RouteRequestDeps } from "../supra/supravia/index";
import { submitChatTurn, awaitChatTurnSubmission, type DurableTurnDeps, type SubmittedTurnHandle } from "./orchestrator/durableTurnSubmission";
import type { ScreenerRunOutcome } from "../services/screenerFollowups";
import { marketDateKey, readAutopilotStateRaw, getAutopilotState, writeAutopilotState, incrementAutopilotOrdersToday, fetchBrokerBalanceSnapshot, openNotionalForSymbol, evaluateAndRecordAutopilotVerdict, type AutopilotDeps } from "./orchestrator/autopilot";
import { readSettingRaw, writeSetting, getReportDispatchHitl, setReportDispatchHitl, createReportConfirmation, getReportConfirmation, decideReportConfirmation, storeResearchReportCanonicalAsync, confirmationDeliveryMeta, deliverStoredReportEmail, deliverStoredReportWebhook, persistScreenerReportCanonical, persistParentScreenReportCanonical, persistPipelineGenerateReportCanonical, persistOptionsServeReport, refreshCanonicalPdfFields, sendReportEmail, sendReportWebhook, type ReportDispatchDeps } from "./orchestrator/reportDispatch";
import { auditReplyCompleteness } from "./orchestrator/replyCompleteness";
import { extractMessageText, createTurnTools, deriveTurn, assembleGrounding, type ChatTurnHelpersDeps } from "./orchestrator/chatTurnHelpers";
import { chatNlqTurnGate, computeStockCopilotMcpActivation, STOCK_COPILOT_SOURCE_TAB, type ChatNlqTurnGateResult } from "../services/platformTurnTools";
import { logChatActivity, enqueueHttpRequest, type HttpEntryDeps } from "../supra/supravia/index";
import { runResearchAndPublish, createScheduledResearchExecute, deliverResearchReport, sendResearchSummaryEmail, type ResearchPublishDeps } from "./orchestrator/researchPublish";
import { dispatchResearchEngineRun } from "../workflows/researchScreenEngine";
import {
  runWithResearchRunId,
  storedResearchLimitsFor,
  storedStageModesFor,
  triggerScheduledResearch,
} from "../services/researchTriggers";
import { createAgentResearchStepDeps } from "../services/researchPipelineJobs";
import type { ResearchFeedStageOutput } from "../services/researchFeedHandoff";
import type { ResearchReportArtifactOutcome } from "../trading";
import type { ResearchEnrichStageOutput } from "../services/researchEnrichHandoff";
import type { ResearchReport } from "../services/researchPipeline";
import { ETradeEmailTradingService } from "../trading";
import { BrowserService } from "../services/browserAgent";
import { runGovernanceSeed } from "./orchestrator/governanceSeed";
import {
  runGetIdpProfileConfig,
  runSetIdpProfileConfig,
} from "./orchestrator/idpProfileConfig";
import type { IdpProfileConfigShape } from "../config/idpProfile";
import { runShardJobReconcile, type ReconcileShardJobsReport } from "./orchestrator/shardJobReconcile";
import { countUsageEvents, eraseUsageEvents, pruneUsageEvents, pruneUsageEventsMaintenance, reconcileUsageEvents, type UsageEventsDoorsDeps } from "./orchestrator/usageEventsDoors";
import {
  deliverWorkflowGoalScreenOutcome as deliverGoalScreenOutcome,
  persistWorkflowGoalScreenReport,
  type WorkflowGoalScreenEnvelope,
} from "./orchestrator/goalScreenDispatch";
import type { ScreeningChannel } from "../services/screeningDelivery";
import type { GovernedHaltState } from "../data/governedHalt";
import { ETradeWebhookService } from "../services/tradingWebhooks";
import { createFollowupDeliveryPort } from "../services/screenerFollowupDelivery";
import { createSqlDeliverySuppressionStore } from "../data/deliveryClaimsStore";
import { createDeliverySuppressor } from "../workflows/screenDeliverySuppression";
import {
  createDeliveryClaimsDoor,
  type DeliveryClaimInput,
  type DeliveryClaimResult,
  type DeliveryClaimsDoor,
} from "../services/deliveryClaimsDoor";
import { ScheduledTasksService, type AutonomousOptionsAnalysisOptions, type AutonomousStrategyDiscoveryOptions } from "../services/scheduledTasks";
// Issue #278: durable scheduled-run reports for the NextGenTP agent.
// Issue #308: the single generate→store seam + canonical report bodies.
import {
  canonicalResearchEmailBody,
  canonicalResearchWebhookBody,
  type CanonicalStoreResult,
  type ScheduledReportInput,
} from "../services/scheduledReports";
import { createJobPipelineStoresFromD1 } from "../data/createJobPipelinePorts";
import { createJobPipelineControl } from "../services/jobPipelineControlFactory";
import {
  type JobPipelineControl,
} from "../services/jobPipelineEngine";
import { createAsyncCapabilityStepRegistry } from "../services/asyncCapabilitySteps";
import { createJobRunRecordAdapter } from "../data/createJobRunRecordPorts";
import { jobRunRecorderFromEnv } from "../data/createJobRunRecordPorts";
import { resolveIaaaTenant } from "../security/iaaaGithubEndToEnd";
// Issue #359-01: reports + HITL routes live in src/server/routes/handlers/reports.ts;
// routeRequest delegates to handleReportsRoutes at the original position.
import { handleReportsRoutes } from "../server/routes/handlers/reports";








import { buildDataProviderPorts } from "../data/buildDataProviderPorts";
import { createEnsuredAuditPolicyAdapter } from "../data/createAuditPolicyPorts";
import { auditEventPort } from "../data/createAuditEventPorts";
import type { AuditPolicyPort } from "../data/auditPolicyPorts";
import type { D1ProviderConfigAdapter } from "../data/d1ProviderConfigAdapter";
import type { D1ProviderCaptureAdapter } from "../data/d1ProviderCaptureAdapter";











// Issue #359-08: premium routes live in src/server/routes/handlers/premium.ts;
// routeRequest delegates to handlePremiumRoutes at the original position.
import { handlePremiumRoutes } from "../server/routes/handlers/premium";










import { handleScheduledJobOutcomeRoute } from "../server/routes/handlers/scheduledJobOutcome";
import type {
  Env,
  AgentName,
  AuditEvent,
  MessageRecord,
  TransactionRecord,
  CategoryRecord,
  ExternalAdRecord,
  RevenueSummary,
  ETradeOptionChain,
  ETradeOptionExpireDate,
  AsyncJobPayload,
  AsyncJobRecord,
  AsyncJobSubmission,
  TransactionSnapData,
  RouteDecision,
} from "../types";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator",
});

/**
 * Issue #686: message normalization for the model call now lives
 * in the actor turn runner (toModelMessages, text-only mapping);
 * the AIChatAgent-era normalizeMessagesForSDK helper was removed
 * with the cutover. Issue #1738: Think's session assembly is gone;
 * the runner performs the same normalization over the actor's own
 * transcript store.
 */

export { CREATABLE_SCHEDULE_CALLBACKS, type CreatableScheduleCallback } from "./orchestrator/scheduleCallbacks";
// Issue #3121 (SupraTik phase 1, item 1) — the strategy-scan cron lives
// in scheduleMaintenance.ts with the other maintenance keys now; the
// re-export keeps existing importers (incl. tests) working.
export { STRATEGY_SCAN_CRON } from "./orchestrator/scheduleMaintenance";

type ETradeEnvironment = TradingMode;
/**
 * Issue #624: research task heartbeat interval while a run is in flight (2 minutes). */
const RESEARCH_TASK_HEARTBEAT_MS = 120_000;

export class OrchestratorAgent extends PortThink {
  constructor(ctx: AgentContext, env: Env) {
    super(ctx, env);
    // Issue #686 (R8): the sanitized step clamp is the production
    // bound — a non-numeric MAS_MAX_STEPS falls back to the default
    // instead of propagating NaN into the turn's stop condition.
    this.maxSteps = resolveShadowMaxSteps(env);
    // Issue #1952: the port hooks for Think's direct-turn path
    // (native transports that bypass the turn facet below). The
    // adapter path builds its own hooks object per turn, so a
    // test instance built without a constructor still drives
    // HTTP turns; only direct turns need this assignment.
    this.portHooks = this.actorTurnHooks();
  }

  private scheduledOptionsSlots = new Set<string>();
  private scheduledDiscoverySlots = new Set<string>();

  /**
   * #2303 (#1976 step 1): the data-provider platform ports, built lazily
   * from env (AGENT_DB), schema-ensured once per instance. Null adapters
   * (binding absent) leave callers on the legacy DO-store path. Memoized
   * as a promise so concurrent first uses share one build.
   */
  private dataProviderPortsPromise?: Promise<{
    config: D1ProviderConfigAdapter | null;
    captures: D1ProviderCaptureAdapter | null;
  }>;

  private dataProviderPorts(): Promise<{
    config: D1ProviderConfigAdapter | null;
    captures: D1ProviderCaptureAdapter | null;
  }> {
    if (!this.dataProviderPortsPromise) {
      this.dataProviderPortsPromise = buildDataProviderPorts(this.env);
    }
    return this.dataProviderPortsPromise;
  }

  /**
   * #3156 (Q7): the audit-policy port for the money-path gate,
   * built lazily from env (AGENT_DB), schema-ensured once per
   * instance. Null when unbound — the gate helper then fails
   * closed on its own. Memoized as a promise so concurrent first
   * uses share one build (same shape as dataProviderPorts).
   */
  private auditPolicyPortPromise?: Promise<AuditPolicyPort | null>;

  private auditPolicyPort(): Promise<AuditPolicyPort | null> {
    if (!this.auditPolicyPortPromise) {
      this.auditPolicyPortPromise = createEnsuredAuditPolicyAdapter(this.env);
    }
    return this.auditPolicyPortPromise;
  }

  /**
   * #1724: optional HTTP_DELIVERY_MODE / JOB_LIST_ENVELOPE
   * session/user carriers for the DO entry decision in onRequest
   * (delivery run = the `x-delivery-mode` header, envelope run = the
   * `?envelope=` query param, global env = this.env). Populated by
   * the execution-context owner; unset carriers fall through to env.
   * In production today only run + env are settable — the same
   * boundary as #1721/#1722/#1723. See src/config/asyncJobModes.ts.
   */
  scopedHttpDeliveryModes?: HttpDeliveryScopedModes;
  scopedJobListModes?: JobListScopedModes;

  /**
   * #1735: optional PAYMENTS_FLOW_MODE session/user carriers for the
   * payments routes (run is per-call on the route context, global
   * env = this.env). Populated by the execution-context owner;
   * unset carriers fall through to env. In production today only
   * env is settable — the same boundary as #1721/#1722/#1723/#1724.
   * See src/config/paymentsFlowModes.ts.
   */
  scopedPaymentsFlowModes?: PaymentsFlowScopedModes;

  /** Step bound for chat turns (sanitized clamp; see resolveShadowMaxSteps). */
  maxSteps: number;

  // ---------------------------------------------------------------------
  // Issue #1952 (think-fleet): the actor session + Think turn facet.
  // The turn runs through the foundation adapter (PortThink's
  // one-shot override + hook-order protocol, lifecycle boot inside
  // the adapter) over this DO's port session. The domain hooks keep
  // their port signatures but live under port* names: PortThink
  // owns the Think-signature beforeTurn/onChatResponse/onChatError
  // methods, and a same-named class method would shadow that
  // protocol and fire the domain logic twice per turn. Lazily
  // built session (Object.create test instances run without a
  // constructor) and memoized per instance.
  // ---------------------------------------------------------------------
  private actorSession?: ActorSessionPort;

  private getActorSession(): ActorSessionPort {
    return (this.actorSession ??= createCfActorSession({
      get: (key) => this.ctx.storage.get(key) as Promise<unknown>,
      put: (key, value) => this.ctx.storage.put(key, value),
      delete: async (key) => {
        await this.ctx.storage.delete(key);
      },
    }));
  }

  /**
   * Issue #1738: reset epoch for in-flight turns. abortAllRequests
   * bumps it; the facet wrapper below gates onChatResponse on it
   * and removes a stale turn's appended message, so a memory reset
   * cannot land a stale turn's side effects after the clear.
   */
  private turnEpoch = 0;

  /**
   * Issue #1952: the port hooks object. The epoch gate mirrors the
   * retired runner's isAborted: onChatResponse is suppressed for a
   * turn aborted mid-flight (its pendingTurn was already consumed
   * by the reset, so firing would steal a newer turn's stash);
   * onChatError stays ungated (the retired runner reported model
   * failures even when aborted). Ungated when no epoch is passed
   * (the direct-turn portHooks assignment in the constructor).
   */
  private actorTurnHooks(epoch?: number): ActorTurnHooks {
    return {
      getModel: () => this.getModel(),
      getSystemPrompt: () => this.getSystemPrompt(),
      getTools: () => this.getTools(),
      beforeTurn: (ctx) => this.portBeforeTurn(ctx),
      onChatResponse: (result) =>
        epoch === undefined || this.turnEpoch === epoch
          ? this.portOnChatResponse(result)
          : Promise.resolve(),
      onChatError: (error) => this.portOnChatError(error),
      // Issue #3471: the settings-change webhook (the port verifies
      // and dispatches it, #3474) — the Stock Copilot push leg.
      onWebhook: (event) => this.portOnSettingsWebhook(event),
      // Issue #3490: the email channel's first consumer is the
      // orchestrator's hook stub (no behavior) — the port accepts
      // and logs the mail, and real per-copilot email behavior is
      // each copilot's own follow-on.
      onEmail: (event) => this.portOnEmail(event),
      maxSteps: this.maxSteps,
    };
  }

  /**
   * Issue #3471: a verified settings-change delivery (broker/mode
   * selection writes notify this instance through the built-in
   * webhook channel). The handler re-resolves the selection,
   * records a real change in the copilot activity feed, and
   * setStates the held selection — the base Agent broadcast,
   * unwrapped, is what pushes it to connected clients (#3472).
   * Extracted to ./orchestrator/settingsWebhook.ts (#992 pattern);
   * this method only binds the class's own members.
   */
  private async portOnSettingsWebhook(event: ActorWebhookEvent): Promise<void> {
    await handleSettingsWebhook(undefined, undefined, 
      {
        env: this.env,
        activity: createStockCopilotActivityPort(this.ctx.storage.sql),
        readSettingRaw: (key) => this.readSettingRaw(key),
        getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
        getState: () => this.state,
        setState: (next) => {
          const self = this as { setState?: (s: unknown) => void };
          self.setState?.(next);
        },
        audit: (type, agent, payload) => this.audit(type, agent, payload),
      },
      event,
    );
  }

  /**
   * Issue #3490: the email channel's first consumer — a stub with
   * NO behavior, by design. The port has already accepted, parsed,
   * and logged the mail; this hook exists so the orchestrator's
   * instances are addressable on the channel
   * (`orchestrator-agent+<login>@<domain>`) and so the no-hook
   * no-op is a deliberate opt-in point, not an accident. Real
   * per-copilot email behavior is each copilot's own follow-on
   * and lands on this hook, not beside it.
   */
  private async portOnEmail(_event: ActorEmailEvent): Promise<void> {
    return;
  }

  private createActorTurnRunner(): ActorTurnPort {
    const epoch = this.turnEpoch;
    const session = this.getActorSession();
    const inner = createThinkActorTurn(this, this.actorTurnHooks(epoch), session);
    return {
      runTurn: async (input) => {
        const result = await inner.runTurn(input);
        if (this.turnEpoch !== epoch) {
          // Aborted mid-flight: the facet already appended the
          // assistant message, so remove it, and report the same
          // aborted shape the retired runner returned (no message,
          // no onChatResponse — already gated above).
          if (result.message) await session.deleteMessages([result.message.id]);
          return { status: "error", error: "aborted", requestId: result.requestId, continuation: false };
        }
        return result;
      },
    };
  }

  /**
   * Issue #1952: port* names — Think owns the getMessages /
   * addMessages / runTurn names with its own session-backed
   * signatures, so the class's port-transcript accessors cannot
   * keep those names (their signatures are incompatible). The
   * route context bags keep the getMessages/addMessages property
   * names; only the class methods are renamed.
   */
  /** Actor session transcript (replaces Think's session store). */
  private getPortMessages(): Promise<UiChatMessage[]> {
    return this.getActorSession().getMessages();
  }

  /** Upsert-by-id transcript append (Think saveMessages semantics). */
  private addPortMessages(messages: UiChatMessage[]): Promise<void> {
    return this.getActorSession().appendMessages(messages);
  }

  /**
   * Think chat turn, driven through the port's turn facet.
   * Issue #2566: the chat-turn driver no longer drives the facet —
   * it submits through Think's durable submission queue (the facet
   * cannot persist a turn across an instance restart). The facet
   * is retained deliberately: it is the actor port's turn surface
   * (the conformance suite in tests/actor-ports-conformance runs
   * against it), and it remains the only path that carries a
   * configOverride turn, which the submission queue has no
   * equivalent for.
   */
  private runFacetTurn(input: Parameters<ActorTurnPort["runTurn"]>[0]): Promise<ChatResponseResult> {
    return this.createActorTurnRunner().runTurn(input);
  }

  /**
   * Issue #1738: Agent-native abort for the memory-reset route.
   * Bumps the turn epoch; in-flight turns check it before landing
   * side effects (see createActorTurnRunner). The route calls
   * resetTurnState + clearConversationMessages separately, so each
   * method keeps its own scope.
   */
  // Protected, not private: Think declares abortAllRequests /
  // resetTurnState protected, and the class's versions must keep
  // at least that visibility (see the clearMessages note).
  protected abortAllRequests(_reason?: unknown): void {
    this.turnEpoch++;
    // Issue #2566: cancel the driver's in-flight submission too, so
    // a memory reset signals the SDK queue (best-effort: a reset
    // must never fail because the queue could not be reached, and
    // the epoch gate in the wait half still lands the aborted shape
    // if the cancellation arrives too late to matter).
    const active = this.activeSubmittedTurn;
    if (active) {
      this.activeSubmittedTurn = undefined;
      try {
        void this.cancelSubmission(active.submissionId).catch(() => {});
      } catch {
        // Engine without the submission surface (test stubs): the
        // epoch bump above is the whole contract there.
      }
    }
  }

  /** Reset the in-flight turn stash. */
  protected resetTurnState(): void {
    this.pendingTurn = undefined;
  }

  /**
   * Clear the actor transcript (transcript only — mas_messages
   * audit rows are untouched). Dual store (#1952): the port
   * transcript is cleared authoritatively, and Think's tree session
   * is cleared best-effort behind it — a port-only clear would
   * leave pre-reset history in the next turn's model context.
   * The tree clear is best-effort (a failure warns, it never fails
   * the reset the port clear already performed); the lifecycle
   * boot covers RPC-only instances whose session is not started.
   * Public because Think's clearMessages is public; the override
   * keeps that contract and extends it to both stores.
   */
  async clearMessages(): Promise<void> {
    await this.getActorSession().clear();
    try {
      await (
        this as unknown as { lifecycle?: { start?: () => Promise<unknown> } }
      ).lifecycle?.start?.();
      await super.clearMessages();
    } catch (err) {
      structuredLog.warn("orchestrator.think_session_clear_failed", {
        message: "[OrchestratorAgent] Think session clear failed; port transcript is cleared:",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Issue #1738: Agent-native replacement for Think's
   * waitUntilStable. Polls the in-flight turn stash — the only
   * in-flight work this class tracks — until it clears or the
   * timeout elapses. Best-effort: the single caller already
   * catches and continues on timeout.
   * Issue #1952: renamed — Think owns waitUntilStable with
   * turn-queue-drain semantics; this polls the class's own stash.
   * The scheduled-callbacks context bag keeps the waitUntilStable
   * property name.
   */
  private async waitForPendingTurn(options?: { timeout?: number }): Promise<boolean> {
    const timeout = options?.timeout ?? 30_000;
    const deadline = Date.now() + timeout;
    while (this.pendingTurn !== undefined) {
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Issue #992: context builders for the modules extracted under
  // ./orchestrator/. Each builder assembles the explicit ports one
  // module's functions receive; DO storage, locks and identity stay
  // owned by this class — the builders only bind its own members.
  // ---------------------------------------------------------------------

  private scheduleMaintenanceContext(): ScheduleMaintenanceDeps {
    return {
      agentCtx: this.ctx,
      env: this.env,
      listSchedules: () => this.listSchedules(),
      cancelSchedule: (id) => this.cancelSchedule(id),
      schedule: (when, callback, payload, options) => this.schedule(when, callback as keyof this, payload, options),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    };
  }

  // Issue #3391: ports for the Stock Copilot cycle declaration
  // (./orchestrator/scheduledTasksCopilot.ts). The declaration itself
  // gates on the STOCK_COPILOT_PAPER_ENABLED flag + this instance's
  // screener execution context, so flag-off instances declare nothing.
  // Issue #3121 (SupraTik phase 1, item 4) — the declaration moved to
  // ScheduledAgent; this builder stays: the `executeCopilotCycle`
  // entry point below runs the cycle core through it.
  private scheduledTasksCopilotContext(): ScheduledTasksCopilotDeps {
    return {
      env: this.env,
      agentCtx: this.ctx,
      getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
      getOrm: () => this.getOrm(),
      // #7577: the cycle resolves its copilot keys from D1 (SupraSet).
      readSettingRaw: (key) => this.readSettingRawD1(key),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    };
  }

  private scheduledCallbacksContext(): ScheduledCallbacksDeps {
    return {
      env: this.env,
      agentCtx: this.ctx,
      self: this,
      getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
      removeUnownedBaselineSchedules: () => this.removeUnownedBaselineSchedules(),
      getOrm: () => this.getOrm(),
      sessionKey: () => this.sessionKey(),
      waitUntilStable: (options) => this.waitForPendingTurn(options),
      scheduledDiscoverySlots: (this.scheduledDiscoverySlots ??= new Set<string>()),
      scheduleScreenerFollowups: (outcome: ScreenerRunOutcome, userLogin: string, chainReport?: boolean) =>
        scheduleScreenerFollowups(undefined, undefined, this.asyncJobsContext(), outcome, userLogin, chainReport),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
      serviceMembershipStore: wiredMembershipStore(this.env),
    };
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 2) — the one non-recording
   * execution entry point for moved schedule callbacks. ScheduledAgent's
   * callback methods record the run (kill-switch, paused/deleted gate,
   * ledger row) and then RPC here, on the shared orchestrator instance,
   * for the domain execution — the delegates and inline cores below
   * write to host-DO stores (options scan/discovery runs, canonical
   * reports, mas_messages, usage events) whose readers still live on
   * this host, so the execution stays here until the goals conversion /
   * R2 dispatch relocates it (see the item-2 design note in the
   * SupraTik phase-1 build log). Deliberately NOT a recording wrapper:
   * the caller already recorded; recording here would double-record
   * every firing. `runPipelineJobSchedule` has no case — its execution
   * is a direct door call on ScheduledAgent. `retention` has no case —
   * its execution is the trigger-retention route fetch.
   */
  async executeScheduleCallback(callback: string, payload?: unknown): Promise<ScheduleCallbackExecutionResult> {
    const p = (payload ?? {}) as Record<string, unknown>;
    switch (callback) {
      case "runResearchSchedule": {
        return {
          outcome: await this.executeResearchScheduleRun(
            p as { userLogin?: string; jobId?: string; trigger?: string },
          ),
        };
      }
      case "autonomousOptionsAnalysis": {
        return {
          outcome: await this.executeOptionsAnalysisRun(
            p as unknown as AutonomousOptionsAnalysisOptions & { userLogin: string; environment?: ETradeEnvironment },
          ),
        };
      }
      case "autonomousMarketScreen": {
        return {
          outcome: await autonomousMarketScreen(undefined, undefined, 
            this.scheduledCallbacksContext(),
            payload as Parameters<typeof autonomousMarketScreen>[3],
          ),
        };
      }
      case "autonomousGoalScreen": {
        return {
          outcome: await autonomousGoalScreen(undefined, undefined, 
            this.scheduledCallbacksContext(),
            payload as Parameters<typeof autonomousGoalScreen>[3],
          ),
        };
      }
      case "autonomousStrategyDiscovery": {
        return {
          outcome: await autonomousStrategyDiscovery(undefined, undefined, 
            this.scheduledCallbacksContext(),
            payload as Parameters<typeof autonomousStrategyDiscovery>[3],
          ),
        };
      }
      case "autoRenewETradeTokens": {
        await autoRenewETradeTokens(undefined, undefined, 
          this.scheduledCallbacksContext(),
          payload as Parameters<typeof autoRenewETradeTokens>[3],
        );
        return { outcome: undefined };
      }
      case "collectIvHistory": {
        await collectIvHistory(undefined, undefined, 
          this.scheduledCallbacksContext(),
          payload as Parameters<typeof collectIvHistory>[3],
        );
        return { outcome: undefined };
      }
      case "expireStaleOrderDraft": {
        await expireStaleOrderDraft(undefined, undefined, 
          this.scheduledCallbacksContext(),
          payload as Parameters<typeof expireStaleOrderDraft>[3],
        );
        return { outcome: undefined };
      }
      case "sendScheduledReminder": {
        await sendScheduledReminder(undefined, undefined, 
          this.scheduledCallbacksContext(),
          payload as Parameters<typeof sendScheduledReminder>[3],
        );
        return { outcome: undefined };
      }
      case "runWorkflowStage": {
        // The SDK schedule id rides in the payload (the ScheduledAgent
        // method merges it into payload.scheduleId, which the delegate
        // prefers over the schedule argument) — no schedule object
        // crosses the RPC.
        return {
          outcome: await runWorkflowStage(undefined, undefined, 
            this.scheduledCallbacksContext(),
            payload as Parameters<typeof runWorkflowStage>[3],
            undefined,
          ),
        };
      }
      case "executeAsyncJob": {
        await executeAsyncJob(undefined, undefined, this.asyncJobsContext(), { jobId: (p as { jobId: string }).jobId });
        return { outcome: undefined };
      }
      case "sweepStaleLedgerTasks": {
        const result = await this.sweepStaleLedgerTasksUnrecorded(p as { userLogin?: string });
        return { outcome: staleLedgerSweepOutcome(result), result };
      }
      case "sweepStaleAsyncJobs": {
        const result = await sweepStaleAsyncJobs(undefined, undefined, this.asyncJobsContext());
        return { outcome: staleAsyncJobSweepOutcome(result), result };
      }
      default:
        throw new Error(`Schedule callback '${callback}' is not executable on the orchestrator.`);
    }
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 4) — the one non-recording
   * execution entry point for the moved copilot Think task.
   * ScheduledAgent declares the task and its handler records the
   * firing (kill-switch, paused/deleted gate, D1 ledger row), then
   * RPCs here, on the shared orchestrator instance, for the cycle —
   * the positions/activity/memory/index-list/settings the cycle reads
   * live on this host. Deliberately NOT a recording wrapper: the
   * caller already recorded; recording here would double-record
   * every firing. The firing probe is written here FIRST (boundary
   * 2 — the status route reads the probe from this host's storage);
   * a no-sql host audits `stock_copilot.no_sql_storage` and returns
   * a skip instead of throwing, so the caller's wrapper records the
   * skip rather than a failure.
   */
  async executeCopilotCycle(args: CopilotCycleExecutionArgs): Promise<ScheduledCallbackOutcome> {
    await recordCopilotCycleFiringAttempt(
      this.ctx.storage as unknown as CopilotProbeStorage | undefined,
      {
        taskId: args.taskId,
        scheduledFor: args.scheduledFor,
        occurrenceKey: args.occurrenceKey,
        receivedAt: new Date().toISOString(),
      },
    );
    const sql = (this.ctx.storage as unknown as { sql?: unknown } | undefined)?.sql;
    if (!sql) {
      this.audit("stock_copilot.no_sql_storage", "orchestrator", {
        code: "no_sql_storage",
        taskId: args.taskId,
        userLogin: args.userLogin,
      });
      return { outcome: "skipped", detail: "no_sql_storage" };
    }
    // The core only reads taskId/scheduledFor/occurrenceKey/
    // idempotencyKey; the remaining Think context fields are carried
    // for the type (the declared schedule is the copilot default —
    // the effective cadence is resolved from settings at declaration).
    const taskCtx: ThinkScheduledTaskContext = {
      taskId: args.taskId,
      scheduledFor: args.scheduledFor,
      scheduledForDate: new Date(args.scheduledFor),
      occurrenceKey: args.occurrenceKey,
      idempotencyKey: args.idempotencyKey,
      schedule: STOCK_COPILOT_SCHEDULE,
      scheduleKind: "interval",
    };
    return runStockCopilotCycleCore(undefined, undefined, 
      this.scheduledTasksCopilotContext(),
      { userLogin: args.userLogin },
      taskCtx,
    );
  }

  /**
   * Issue #6798 (slice A3) — the firing dispatches through
   * `dispatchResearchEngineRun` with this DO's env as the durable env,
   * the SAME seam the manual route uses: with the JOB_PIPELINE_WORKFLOW
   * and AGENT_DB bindings present the run executes as a
   * `research:<runId>` engine job on the workflow residency (R2, one
   * durable step per stage) and this callback awaits its settlement,
   * preserving the ordering below (the #1096 Phase 6 steps run after
   * a successful awaited run). The direct `runResearchAndPublish`
   * call survives only as the execute seam the engine's analyze stage
   * calls back into — the pre-existing Orchestrator-DO door seam for
   * research stage bodies, recorded in the #6798 design notes; a
   * deployment without the workflow bindings keeps the in-process
   * sync invocation (the engine's own fallback, not a second path
   * this slice owns). Routing through `runPipelineJobSchedule`
   * instead would land on the ScheduledAgent door, whose research
   * deps are the fail-closed defaults and would stop at
   * `FAILURE_RESEARCH_DEPS_MISSING` — a hollow run, which is the
   * outcome #6029 forbids.
   *
   * The payload carries the owner (`userLogin`, resolved by ScheduledAgent
   * from its stored screener context) and the ledger job id —
   * `nightly-research` — so a scheduled run keeps the run ledger join
   * an operator already reads. An unowned firing is skipped, never
   * run as "default": `dispatchResearchEngineRun` refuses that login anyway.
   */
  /**
   * Issue #3121 (SupraTik phase 1, item 2) — the `runResearchSchedule`
   * execution core, extracted unchanged from the method's `run` closure
   * so `executeScheduleCallback` can run it without the recording
   * wrapper. The owner login arrives resolved in the payload
   * (ScheduledAgent resolves it from its stored screener context);
   * an unowned firing is skipped here, never run as "default".
   *
   * Issue #6926 — OODA runs the ONE way: the scheduled research run
   * dispatches through the engine (`dispatchResearchEngineRun`, the
   * same entry the manual route uses), so its checkpoints + run
   * record land in D1. The direct `runResearchAndPublish` call is
   * gone: it is the engine's `execute` leg now (sync fallback) or
   * the residency's analyze leg (durable branch). D1 only — no `sql`
   * is passed, so the sync fallback builds D1 stores, never DO
   * stores; the owner's stored stage modes + limits resolve the
   * same way as the manual dispatch. A failed dispatch throws; it
   * is caught here and returned as the failure outcome (the
   * callback wrapper records it) instead of throwing out of the
   * callback. The outcome derivation covers both dispatch
   * shapes: the publish envelope carries `success` (sync fallback),
   * the durable branch carries only `state`
   * (`completed` = success; its report id is not in the outcome, so
   * the descriptor falls back to "research run published").
   */
  private async executeResearchScheduleRun(payload: {
    userLogin?: string;
    jobId?: string;
    trigger?: string;
  }): Promise<ScheduledCallbackOutcome> {
    let outcome: ScheduledCallbackOutcome = { outcome: "skipped", detail: "callback did not run" };
    const userLogin = typeof payload?.userLogin === "string" ? payload.userLogin : "";
    if (!userLogin) {
      structuredLog.warn("orchestrator.unowned_scheduled_research_skipped", {
        message: "[OrchestratorAgent] Skipping unowned scheduled research run.",
      });
      return (outcome = { outcome: "skipped", detail: "unowned scheduled research run" });
    }
    // The publish entry, bound once: the engine's execute leg and the
    // step deps both call it. The trigger contract carries
    // `publication?: unknown`; the method narrows it — the runtime
    // forwards selection verbatim, so the cast only bridges the types.
    const publish = (
      trigger: "manual" | "scheduled",
      login?: string,
      selection?: {
        brokerId?: string;
        mode?: string;
        runId?: string;
        feed?: ResearchFeedStageOutput;
        enrich?: ResearchEnrichStageOutput;
        stage?: "analyze" | "generate" | "deliver";
        report?: ResearchReport;
        publication?: unknown;
      },
    ) =>
      this.runResearchAndPublish(
        trigger,
        login,
        selection as Parameters<typeof this.runResearchAndPublish>[2],
      );
    let success = false;
    let reportId: string | null = null;
    let failureError: string | undefined;
    try {
      // Issue #5975 / #6466 — the owner's stored stage modes + limits
      // win over the deployment carriers for this dispatch, same rule
      // as the manual route. (getResearchAgent is private on this
      // class, so the source is the one-method wrapper, not `this`.)
      const researchConfigSource = {
        getResearchAgent: (login: string) => this.getResearchAgent(login),
      };
      const storedStageModes = await storedStageModesFor(researchConfigSource, userLogin);
      const storedLimits = await storedResearchLimitsFor(researchConfigSource, userLogin);
      const dispatched = await dispatchResearchEngineRun({
        userLogin,
        trigger: "scheduled",
        ...(storedStageModes ? { stageModes: storedStageModes } : {}),
        ...(storedLimits ?? {}),
        d1: this.env.AGENT_DB,
        env: this.env as unknown as Record<string, string | undefined>,
        // Issue #6035 (b) — the full env, so a deployment hosting the
        // job-pipeline workflow executes the run durably, one step per stage.
        durableEnv: this.env as unknown as Env,
        researchDeps: createAgentResearchStepDeps({
          getResearchAgent: (login) => this.getResearchAgent(login),
          runResearchAndPublish: publish,
          trigger: "scheduled",
        }),
        execute: (runCtx) =>
          runCtx
            ? runWithResearchRunId(runCtx.runId, () =>
                triggerScheduledResearch(
                  publish,
                  userLogin,
                  runCtx.feed,
                  runCtx.enrich,
                  runCtx.deferPublication,
                  runCtx.runId,
                ),
              )
            : triggerScheduledResearch(publish, userLogin),
      });
      const dispatchedOutcome = dispatched.outcome as {
        success?: unknown;
        reportId?: unknown;
        state?: unknown;
      };
      success =
        typeof dispatchedOutcome.success === "boolean"
          ? dispatchedOutcome.success
          : dispatchedOutcome.state === "completed";
      reportId =
        typeof dispatchedOutcome.reportId === "string" ? dispatchedOutcome.reportId : null;
    } catch (err) {
      failureError = err instanceof Error ? err.message : String(err);
    }
    // Issue #6503 — the #1096 Phase 6 autonomous steps rode the
    // retired scheduled-tick route; they are the nightly research
    // job's work, so they run here after a successful scheduled
    // run — the same ordering the route had (a failed run never
    // ran them). A Run-now click (payload trigger "triggered") is
    // not a scheduled firing, so it never runs them either, exactly
    // as a manual research run never did. Best-effort: the steps
    // never fail the callback run.
    if (success && payload?.trigger !== "triggered") {
      try {
        await runScheduledScreeningSteps({
          userLogin,
          agent: this.getResearchAgent(userLogin),
          orm: this.getOrm(),
          // #7577 (named exception): the screening-steps pair stays on
          // the DO settings store — it serves the screening-flags family
          // (sync reads, fail-closed) plus the strategy-bank last-run
          // marker (scheduling state, SupraTik follow-up). It moves
          // with the screening-flags slice, not with the copilot keys.
          readSetting: (key) => this.readSettingRaw(key),
          writeSetting: (key, value) => this.writeSetting(key, value),
          env: this.env as unknown as Record<string, string | undefined>,
        });
      } catch {
        // Phase 6 steps are best-effort; the research run already succeeded.
      }
    }
    return (outcome = success
      ? {
          outcome: "success",
          descriptor: reportId ?? "research run published",
        }
      : { outcome: "failure", error: failureError ?? "research run failed" });
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 2) — the
   * `autonomousOptionsAnalysis` execution core, extracted unchanged
   * from the method's `runAnalysis` closure (the service construction
   * through the outcome return) so `executeScheduleCallback` can run
   * it without the recording wrapper. The owner login and environment
   * arrive resolved in the payload (ScheduledAgent resolves them from
   * its stored screener context); the guard, the unowned check, and
   * the duplicate-slot suppression all run on ScheduledAgent before
   * this is called. The service, the orchestrator-run record, and the
   * client broadcast all stay on this host, where their stores and
   * readers live.
   */
  private async executeOptionsAnalysisRun(
    payload: AutonomousOptionsAnalysisOptions & { userLogin: string; environment?: ETradeEnvironment },
  ): Promise<ScheduledCallbackOutcome> {
    // The pending-turn wait lived in the callback method; it moves here
    // with the execution — the pending chat turn is this host's stash
    // (waitForPendingTurn polls this.pendingTurn), and the service runs
    // here. Best-effort: a timeout never fails the run.
    try {
      await this.waitForPendingTurn({ timeout: 30_000 });
    } catch {
      // Continue if timeout or unhandled
    }
    const userLogin = payload.userLogin;
    const environment = payload.environment;
    const service = new ScheduledTasksService(this.env, this.getOrm(), userLogin, (await buildOptionsDiscoveryPorts(this.env, { sql: this.ctx.storage.sql, storage: this.ctx.storage })).scanRuns, undefined, undefined, undefined, (outcome, schedulerUserLogin, chainReport) => scheduleScreenerFollowups(undefined, undefined, this.asyncJobsContext(), outcome, schedulerUserLogin, chainReport), {sql:this.ctx.storage.sql,blobStorage:this.ctx.storage,env:this.env}, undefined, this.env.SCREENER_EVENTS ?? null, undefined, undefined, undefined, undefined, { screenerAgentFor: createScreenerAgentDoor(this.env) });
    const res = await service.autonomousOptionsAnalysis({ ...payload, userLogin, environment, sharded: payload?.sharded });
    if ((res as any).skipped) {
      return { outcome: "skipped", detail: "service skipped" };
    }
    if (res.data?.sharded) {
      return { outcome: "success", descriptor: "sharded to the one engine; the chain job's stages carry the outcome" };
    }
    // Issue #223 + #910 + #2091: history row + canonical row, via
    // the shared recorder (extracted so orchestrator.ts stays
    // within the #992 size budget). Failures warn inside it and
    // never turn a completed analysis into a failed one.
    const { recordOptionsOrchestratorRun } = await import("../services/optionsServeRecord");
    await recordOptionsOrchestratorRun(
      { orm: this.getOrm() as never, storage: this.ctx.storage, env: this.env },
      {
        timestamp: res.timestamp,
        success: res.success,
        trigger: payload?.trigger,
        thesis: payload?.thesis || "bullish",
        symbols: res.data?.symbols || payload?.symbols || [],
        withTrades: res.data?.withTrades ?? 0,
        summary: res.data?.summary || "",
        opportunities: res.data?.opportunities || [],
        error: res.error,
        pdfKey: res.data?.pdfKey ?? null,
        xlsxKey: res.data?.xlsxKey ?? null,
        csvKey: res.data?.csvKey ?? null,
        reportUrl: res.data?.reportUrl ?? null,
        canonicalReportId: res.data?.canonicalReportId ?? null,
        scanRunId: (res.data as unknown as { scanRunId?: string } | undefined)?.scanRunId ?? null,
        userLogin: userLogin || undefined,
      },
    );
    if (res.success && res.data) {
      if (typeof (this as any).broadcast === "function") {
        try {
          (this as any).broadcast(
            JSON.stringify({
              type: "options_alert",
              title: "Autonomous Options Intelligence Alert",
              summary: res.data.summary,
              symbols: res.data.symbols,
              withTrades: res.data.withTrades,
              opportunities: res.data.opportunities,
              notifications: res.data.notifications,
              timestamp: res.timestamp,
            })
          );
        } catch {
          // Non-critical broadcast error
        }
      }
    } else if (!res.success) {
      // Failure surfacing (issue #112): mirror the success broadcast
      // for failures — the service audits the failure and records a
      // session message, and live clients get this broadcast.
      // Deliberately no throw: platform callback retry is not used
      // for scheduled jobs — see the failure contract on
      // ScheduledTasksService.
      if (typeof (this as any).broadcast === "function") {
        try {
          (this as any).broadcast(
            JSON.stringify({
              type: "options_alert",
              title: "Autonomous Options Intelligence Failed",
              success: false,
              symbols: payload?.symbols,
              error: res.error,
              timestamp: res.timestamp,
            })
          );
        } catch {
          // Non-critical broadcast error
        }
      }
    }
    // Issue #2964: the run's outcome for the recording wrapper.
    return res.success
      ? { outcome: "success", descriptor: res.data?.summary || "options analysis complete" }
      : { outcome: "failure", error: res.error ?? "options analysis failed" };
  }

  private nlqPortsContext(): NlqPortsDeps {
    // Issue #3121 (SupraTik phase 1, item 7) — the arming binding
    // moved to ScheduledAgent: NLQ-created schedules arm on the
    // scheduler host, where the callbacks resolve (item 2). The
    // screen execution below stays here (domain logic: workflow +
    // this host's mas_reports read-back).
    const schedule = this.scheduledAgentSchedule();
    return {
      schedule: (when, callback, payload, options) =>
        schedule.schedule(when, callback, payload, options),
      scheduleEvery: (intervalSeconds, callback, payload) =>
        schedule.scheduleEvery(intervalSeconds, callback, payload),
      cancelSchedule: (id) => schedule.cancelSchedule(id),
      listSchedules: () => schedule.listSchedules(),
      getScreenerAgent: (userLogin?: string) => this.getScreenerAgent(userLogin),
      getSocialBriefStore: () =>
        createSocialBriefStoreFromNamespace(
          this.env.SESSION_STORE as unknown as DoNamespaceLike | undefined,
        ),
      // Issue #2369: env + this instance's SQL for the chat
      // screen's workflow start and mas_reports read-back.
      env: this.env,
      ensureTables: () => this.ensureTables(),
      // Issue #2428 (Agent Mesh S17): the chat screen's workflow
      // command is stamped with the in-flight turn's traceparent
      // (the same lazy mint the turn tools read), so the run
      // joins the turn's trace.
      traceparent: () => this.turnTraceparent(),
    };
  }

  /**
   * Issue #2428 (Agent Mesh S17): the in-flight turn's mesh
   * traceparent. Minted lazily on first read (one trace per
   * turn, shared by the turn tools, the door calls, the queued
   * jobs, and the NLQ screen port) and the turn hop is recorded
   * once, best-effort, at mint time. No in-flight turn → no
   * trace (undefined): consumers outside a turn record nothing
   * rather than fabricating an ingress.
   */
  private turnTraceparent(): string | undefined {
    const turn = this.pendingTurn;
    if (!turn) return undefined;
    if (!turn.traceparent) {
      const trace = newTraceContext();
      turn.traceparent = formatTraceparent(trace);
      if (!turn.traceHopRecorded) {
        turn.traceHopRecorded = true;
        void recordTraceHopBestEffort(this.env, {
          traceId: trace.traceId,
          spanId: trace.spanId,
          kind: "turn",
          operation: "chat.turn",
          timestampMs: Date.now(),
          caller: turn.userLogin,
          agent: "OrchestratorAgent",
        });
      }
    }
    return turn.traceparent;
  }

  /**
   * Issue #6554 (F1) — the orchestrator's async-capability engine:
   * one control per instance: its stores and run recorder live in
   * D1 (#6101),
   * built through the one factory so the OTel run-settled observers
   * wire exactly once (#6250). Construction does no I/O — the stores
   * ensure their schema on first use.
   */
  private asyncCapabilityEngineControl?: JobPipelineControl;

  private asyncCapabilityEngine(): JobPipelineControl {
    if (this.asyncCapabilityEngineControl) return this.asyncCapabilityEngineControl;
    const d1 = this.env.AGENT_DB;
    if (!d1) {
      throw new Error(
        "Orchestrator async-capability engine requires the AGENT_DB D1 binding",
      );
    }
    const control = createJobPipelineControl(
      {
        stores: createJobPipelineStoresFromD1(d1),
        runRecorder: jobRunRecorderFromEnv(this.env),
        publisher: null,
        steps: createAsyncCapabilityStepRegistry(ASYNC_CAPABILITY_HANDLERS),
      },
      { env: this.env },
    );
    this.asyncCapabilityEngineControl = control;
    return control;
  }

  private asyncJobsContext(): AsyncJobsDeps {
    return {
      env: this.env,
      agentCtx: this.ctx,
      // Issue #6554 (F1) — the engine the async capability executes
      // through (D1 run recorder; see asyncCapabilityEngine above).
      engine: this.asyncCapabilityEngine(),
      // Issue #3922: the instance's settings reader, forwarded
      // into mcp.tool executions (the ND gate's stored layer).
      // #7577 (named exception): the ND gate reads screener_nd_mode,
      // a sync-read family outside the copilot scope — it stays on
      // the DO store until its own slice converts the gate.
      readSettingRaw: (key) => this.readSettingRaw(key),
      ensureTables: () => this.ensureTables(),
      sessionKey: () => this.sessionKey(),
      schedule: (when, callback, payload, options) => this.schedule(when, callback as keyof this, payload, options),
      // Issue #6100: forward the caller's resolved envelope.
      audit: (type, agent, payload, envelope) => this.audit(type, agent, payload, envelope),
      getOrm: () => this.getOrm(),
      routeRequest: (request) => this.routeRequest(request),
      nlqSchedulingPort: () => this.nlqSchedulingPort(),
      nlqStockScreenPort: () => this.nlqStockScreenPort(),
      followupReportPort: () => ({
        getStockPdf: async (userLogin: string, key: string) => {
          const pdf = await this.getScreenerAgent(userLogin).getPdfByKey(key);
          return pdf ? { fileName: pdf.fileName } : null;
        },
        getOptionsPdf: async (userLogin: string, key: string) => {
          const pdf = await this.getScreenerAgent(userLogin).getOptionsPdfByKey(key);
          return pdf ? { fileName: pdf.fileName } : null;
        },
      }),
      followupDeliveryPort: () => createFollowupDeliveryPort({
        env: this.env,
        getOrm: () => this.getOrm(),
        getScreenerAgent: (userLogin) => this.getScreenerAgent(userLogin),
      }),
      deliverySuppressor: createDeliverySuppressor(createSqlDeliverySuppressionStore(() => this.ensureTables())), // Issue #2913 (G6): durable suppression — one claims table shared by every context built here (lazy store).
      serviceMembershipStore: wiredMembershipStore(this.env),
      notifyStuckRun: async (info) => {
        // Issue #5083 (S4) — the stuck-running alert routes
        // through the one alerting port (Slack + email). Text
        // renders from the outcome catalog (#2975); detection +
        // the exactly-once claim live in
        // asyncJobs.maybeAlertStuckRunning.
        const text = renderChannelText("stuck_run_alert", "slack", {
          jobId: info.jobId, label: info.label, ageMin: Math.round(info.ageMs / 60000),
          thresholdMin: Math.round(info.thresholdMs / 60000), capability: info.capability,
          ownerLogin: info.ownerLogin, startedAt: info.startedAt,
          // Issue #3811: the stall evidence rides the alert text.
          lastActivityAt: info.lastActivityAt ?? info.startedAt,
          lastActivityMin: Math.round((info.heartbeatAgeMs ?? info.ageMs) / 60000),
        }, "legacy_stuck_run_alert");
        const result = await createAlertingPort({ env: this.env }).reportAlert({
          source: "sweep", code: OBS_ALERTING_STUCK_RUN,
          // S7 (#5086): real catalog rule; severity resolves from the catalog.
          ruleId: "rule:stuck-run",
          title: `Stuck run: ${info.jobId}`, text, runId: info.jobId,
        });
        this.audit(result.delivered ? "async_job.stuck_alert" : "async_job.stuck_alert_failed", "orchestrator", {
          jobId: info.jobId, capability: info.capability,
          ownerLogin: info.ownerLogin, ageMs: info.ageMs,
          ...(result.delivered
            ? { slack: result.slack.ok ? "ok" : "failed", email: result.email.ok ? "ok" : "failed" }
            : { error: result.slack.error ?? result.email.error ?? result.code }),
        });
      },
    };
  }

  private autopilotContext(): AutopilotDeps {
    return {
      env: this.env,
      ensureTables: () => this.ensureTables(),
      getOrm: () => this.getOrm(),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    };
  }

  reportDispatchContext(): ReportDispatchDeps {
    return {
      env: this.env,
      ensureTables: () => this.ensureTables(),
      getOrm: () => this.getOrm(),
      storage: this.ctx.storage,
      // Issue #7146 (Gap 4b) — new confirmation holds write to
      // D1 from cutover forward (migration 0110); null when
      // AGENT_DB is unbound, in which case the DO port is the
      // fallback inside createReportConfirmation.
      reportConfirmationStore: createReportConfirmationAdapter(this.env),
      sendReportEmail: (recipient, title, fileName, attachmentBase64, userLogin) =>
        this.sendReportEmail(recipient, title, fileName, attachmentBase64, userLogin),
      sendReportWebhook: (title, query, sheets, userLogin) =>
        this.sendReportWebhook(title, query, sheets, userLogin),
    };
  }

  private chatTurnHelpersContext(): ChatTurnHelpersDeps {
    return {
      env: this.env,
      // Issue #3922: the instance's settings reader, forwarded
      // into the turn's tool context (the ND gate's stored layer).
      // #7577 (named exception): same screener_nd_mode reason as
      // asyncJobsContext — the tool context stays on the DO store.
      readSettingRaw: (key) => this.readSettingRaw(key),
      ensureTables: () => this.ensureTables(),
      getOrm: () => this.getOrm(),
      // Issue #1686: the DO blob handle, so chat-turn tool screens
      // (etrade_market_scan) capture fully instead of outcome-only.
      storage: this.ctx.storage,
      sessionKey: () => this.sessionKey(),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
      submitAsyncJob: (job) => this.submitAsyncJob(job),
      getAsyncJob: (jobId) => this.getAsyncJob(jobId),
      listAsyncJobs: (limit) => this.listAsyncJobs(limit),
      getMessages: () => this.getPortMessages(),
      // Issue #2341: the mesh doors' acting identity — the in-flight
      // turn's userLogin from the turn stash (filled by the HTTP
      // driver before runTurn, or by portBeforeTurn for WS turns).
      turnUserLogin: () => this.pendingTurn?.userLogin,
      agentScheduleExecute: (request: AgentScheduleActionRequest) =>
        executeAgentScheduleAction(this.agentScheduleExecutorDeps(), request),
      // Issue #2428 (Agent Mesh S17): the mesh doors' and jobs'
      // trace carrier — the in-flight turn's traceparent, minted
      // lazily on the turn stash (see turnTraceparent()).
      turnTraceparent: () => this.turnTraceparent(),
    };
  }

  private httpEntryContext(): HttpEntryDeps {
    return {
      sessionKey: () => this.sessionKey(),
      recordMessage: (role, content, agent) => this.recordMessage(role, content, agent),
      addMessages: (messages) => this.addPortMessages(messages),
      submitAsyncJob: (job) => this.submitAsyncJob(job),
    };
  }

  private researchPublishContext(): ResearchPublishDeps {
    return {
      env: this.env,
      // #7577: publish resolves its broker/mode selection from D1 (SupraSet).
      readSettingRaw: (key) => this.readSettingRawD1(key),
      agentCtx: this.ctx,
      ensureTables: () => this.ensureTables(),
      getOrm: () => this.getOrm(),
      getResearchAgent: (userLogin?: string) => this.getResearchAgent(userLogin),
      runAgentTool: (cls, options) => this.runAgentTool(cls as any, options),
      getReportDispatchHitl: () => this.getReportDispatchHitl(),
      createReportConfirmation: (kind, payloadJson, reportId, createdBy) =>
        this.createReportConfirmation(kind, payloadJson, reportId, createdBy),
    };
  }

  /**
   * ScreenerAgent stub (issue #261) — one agent owns all screening.
   * E*TRADE-only market data; honest failure when unavailable.
   */
  private getScreenerAgent(userLogin?: string): ScreenerAgent {
    // Issue #1185: per-owner instances; naming/owner resolution lives
    // in ./screenerAgentName (fail closed without an identity).
    // Addressing rides the ActorGateway (#1779); the stub type is unchanged.
    return actorGateway.stub<ScreenerAgent>(
      this.env.SCREENER_AGENT,
      resolveScreenerAgentName(this.env, userLogin),
    );
  }

  // Issue #992: extracted to ./orchestrator/scheduleMaintenance.ts (getScreenerExecutionContext);
  private async getScreenerExecutionContext(): Promise<ScreenerExecutionContext | undefined> {
    return getScreenerExecutionContext(undefined, undefined, this.scheduleMaintenanceContext(), SCREENER_EXECUTION_CONTEXT_KEY);
  }

  // Issue #992: extracted to ./orchestrator/scheduleMaintenance.ts (migrateLegacyScreenSchedules);
  private async migrateLegacyScreenSchedules(context: ScreenerExecutionContext): Promise<void> {
    return migrateLegacyScreenSchedules(undefined, undefined, this.scheduleMaintenanceContext(), LEGACY_SCHEDULE_MIGRATION_KEY, context);
  }

  // Issue #992: extracted to ./orchestrator/scheduleMaintenance.ts (removeUnownedBaselineSchedules);
  private async removeUnownedBaselineSchedules(): Promise<void> {
    return removeUnownedBaselineSchedules(undefined, undefined, this.scheduleMaintenanceContext());
  }

  /**
   * ResearchAgent stub (issue #319) — one agent owns options research.
   * Per-tenant instance id: research:<userLogin>.
   */
  /**
   * Issue #5976 — the chat/MCP config door. #7577 (Thin
   * Orchestrator slice 3): config reads/writes D1 through the
   * SupraSet door — no ResearchAgent RPC anymore. The config is
   * global (not per-login), so the login is no longer needed to
   * resolve an agent instance; it is kept in the signature for
   * the MCP callers.
   */
  async researchConfigForMcp(userLogin: string | undefined, patch?: Record<string, unknown>) {
    void userLogin;
    if (patch === undefined) return readResearchConfigD1(this.env);
    const result = await writeResearchConfigD1(this.env, patch as Partial<import("../services/researchConfig").ResearchConfig>);
    return { config: result.config as unknown as Record<string, unknown>, errors: result.errors };
  }

  private getResearchAgent(userLogin?: string): ResearchAgent | null {
    const ns = this.env.RESEARCH_AGENT;
    if (!ns) return null;
    // Issue #2327 (Agent Mesh S3): no identity, no instance. A
    // missing, blank, or retired-literal login resolves NO stub —
    // callers fail closed on the null — instead of silently landing
    // on the shared research:default instance, which attributed
    // work to a login that is no user.
    const trimmed = typeof userLogin === "string" ? userLogin.trim() : "";
    if (!trimmed || trimmed === "default") return null;
    const login = userLogin as string;
    // Resolve this user's actor gateway stub.
    return actorGateway.stub<ResearchAgent>(ns, `research:${login}`);
  }

  async runResearchAndPublish(
    trigger: "manual" | "scheduled",
    userLogin?: string,
    selection?: {
      brokerId?: string;
      mode?: string;
      runId?: string;
      /** Issue #6926 — the engine dispatch threads the persisted feed/enrich outputs through here; the method forwards selection verbatim to the standalone publish entry, which already accepts them. */
      feed?: ResearchFeedStageOutput;
      enrich?: ResearchEnrichStageOutput;
      stage?: "analyze" | "generate" | "deliver";
      report?: ResearchReport;
      publication?: { reportId: string | null; created: boolean; artifacts: ResearchReportArtifactOutcome };
    }
  ): Promise<{
    success: boolean;
    error?: string;
    reportId?: string | null;
    created?: boolean;
    emailed?: boolean;
    report?: unknown;
    taskId?: string | null;
    executionPath?: ResearchExecutionPath;
  }> {
    return runResearchAndPublish(undefined, undefined, this.researchPublishContext(), RESEARCH_TASK_HEARTBEAT_MS, trigger, userLogin, selection);
  }

  /**
   * Issue #6092 - the workflow residency's stage door: feed/enrich run on the
   * owning ResearchAgent (its history/universe/account deps are bound there),
   * not rebuilt in the workflow host.
   */
  async runResearchStage(input: {
    stage: "feed" | "enrich";
    runId: string;
    userLogin?: string;
    trigger?: "manual" | "scheduled";
    feed?: ResearchFeedStageOutput;
    brokerId?: string;
    mode?: string;
  }): Promise<ResearchFeedStageOutput | ResearchEnrichStageOutput> {
    const agent = this.getResearchAgent(input.userLogin);
    if (!agent) {
      throw new Error("research_stage_unavailable: ResearchAgent binding not configured.");
    }
    const req = {
      trigger: input.trigger ?? "manual",
      userLogin: input.userLogin,
      runId: input.runId,
      ...(input.brokerId ? { brokerId: input.brokerId } : {}),
      ...(input.mode ? { mode: input.mode } : {}),
    };
    if (input.stage === "feed") return agent.runFeedStage(req);
    if (!input.feed) {
      throw new Error("research_stage_input_missing: enrich requires the feed output.");
    }
    return agent.runEnrichStage(input.feed, req);
  }

  /** Issue #6092 - the evaluate stage through the owning ResearchAgent. */
  async runResearchEvaluate(input: {
    runId: string;
    userLogin?: string;
  }): Promise<unknown> {
    const agent = this.getResearchAgent(input.userLogin);
    if (!agent) {
      throw new Error("research_stage_unavailable: ResearchAgent binding not configured.");
    }
    return agent.evaluateRun(input.runId, input.userLogin ?? "");
  }
  // Issue #992: extracted to ./orchestrator/researchPublish.ts (deliverResearchReport);
  private async deliverResearchReport(
    agent: { getResearchPdfByKey(k: string): Promise<{ bytes: Uint8Array; fileName: string } | null>; refreshIdeaQuotes(r: unknown, u?: string): Promise<Array<{ symbol: string; status: string; detail: string }>>; getResearchConfig(): Promise<{ autoEmail?: boolean; emailTo?: string }> },
    report: {
      runId: string;
      trigger: string;
      createdAt: string;
      summary: string;
      ideas: Array<{ rank: number; symbol: string; outlook: string; structure: string; score: number; thesis: string }>;
      watchlist: Array<{ symbol: string }>;
      rejected: Array<unknown>;
      userLogin?: string;
    },
    opts: { reportId: string | null; pdfKey: string | null; trigger: string; userLogin: string }
  ): Promise<{ emailed: boolean; slack: boolean; webhook: boolean; held: boolean }> {
    return deliverResearchReport(undefined, undefined, this.researchPublishContext(), agent, report, opts);
  }

  // Issue #992: extracted to ./orchestrator/researchPublish.ts (sendResearchSummaryEmail);
  private async sendResearchSummaryEmail(
    recipient: string,
    summary: string,
    ideaCount: number,
    reportId: string | null,
    userLogin: string
  ): Promise<boolean> {
    return sendResearchSummaryEmail(undefined, undefined, this.researchPublishContext(), recipient, summary, ideaCount, reportId, userLogin);
  }

  /** Issue #1559 — thin wrapper for the operator route's one-time halt seed (execution in ./orchestrator/governanceSeed.ts). */
  async seedGovernanceHalt(setBy: string, tenantId: string): Promise<{ seeded: boolean; state: GovernedHaltState }> {
    return runGovernanceSeed(undefined, undefined, { doSql: this.ctx.storage.sql, env: this.env }, setBy, tenantId);
  }

  /** Issue #5160 — thin wrappers for the IAAA Admin "Identity profile" config surface (execution in ./orchestrator/idpProfileConfig.ts). The runtime values live in this instance's mas_settings; the worker-side routes reach them through these RPC methods. */
  async getIdpProfileConfig(): Promise<IdpProfileConfigShape> {
    return runGetIdpProfileConfig(undefined, undefined, { sql: this.ctx.storage.sql });
  }

  async setIdpProfileConfig(value: IdpProfileConfigShape): Promise<IdpProfileConfigShape> {
    return runSetIdpProfileConfig(undefined, undefined, { sql: this.ctx.storage.sql }, value);
  }

  /** Issue #1676 — thin wrapper; execution in ./orchestrator/shardJobReconcile.ts. */
  async reconcileShardJobProjection(tenantId: string): Promise<ReconcileShardJobsReport> {
    return runShardJobReconcile(undefined, undefined, { env: this.env, listRailsJobs: () => this.listAsyncJobs(100) }, tenantId, Date.now());
  }

  private usageEventsCtx(): UsageEventsDoorsDeps { return { env: this.env, sql: this.ctx.storage.sql, sessionKey: () => this.sessionKey(), getResearchAgent: (login) => this.getResearchAgent(login), ensureTables: () => this.ensureTables() }; }
  async reconcileUsageEventsProjection(args?: { limit?: number }) { return reconcileUsageEvents(undefined, undefined, this.usageEventsCtx(), args); }
  async pruneUsageEvents(args?: { nowMs?: number }) { return pruneUsageEvents(undefined, undefined, this.usageEventsCtx(), args); }
  async eraseUsageEventsData(userLogin: string) { return eraseUsageEvents(undefined, undefined, this.usageEventsCtx(), userLogin); }
  async countUsageEventsData(userLogin: string) { return countUsageEvents(undefined, undefined, this.usageEventsCtx(), userLogin); }
  /**
   * Issue #2223 (slice 1): A2A door, cfpay signature — the edge
   * dispatcher (src/a2a) resolves the orchestrator-family names to
   * this class on the SHARED_ORCHESTRATOR_INSTANCE instance and
   * calls this with the parsed body + origin (a Request cannot
   * cross the DO RPC boundary). Thin delegation to the dispatch
   * module (./orchestrator/a2aDispatch), which serves the MAS tools;
   * the NLQ executor is injected here because its ports are
   * class-bound. Returns the collected { text, data } outcome.
   *
   * Issue #2421 (Agent Mesh S15): RESTORED. #2178 (eff48958)
   * removed this method as collateral of the mas_events
   * audit-chain rework, leaving the five surfaces resolving at the
   * edge to a class with no handleA2A (every POST 500'd) and the
   * dispatch module with no production caller. The wiring below is
   * the #2223 original; tests/mesh_every_door_s15_2421.test.ts
   * pins its presence so a future refactor cannot unwire it
   * silently again.
   */
  /**
   * Issue #4366 — a schedule's dispatch of one engine job
   * (`runPipelineJobSchedule` is the schedule callback name). The job was
   * defined from an externalized spec; this method only runs it, through
   * the ScheduledAgent door, with the schedule's owner as the acting
   * login. A payload without a job id throws: a dispatch never guesses.
   */
  /**
   * Issue #3121 (SupraTik phase 1, item 7) — the ScheduledAgent door,
   * resolved lazily. actorGateway.stub throws when the binding is not
   * configured, and the orchestrator builds its schedule capability
   * eagerly (handleA2A, chat-turn helpers) for operations that never
   * touch scheduling — an eager resolve would break every A2A call
   * on an env without the binding. Resolving on first use keeps a
   * missing binding from breaking unrelated dispatches; a schedule
   * operation still fails closed at first use, with the same named
   * ActorGateway error. The proxy is transparent (own-keys and
   * descriptors forward too), so method calls, property reads, and
   * the alarms-port / run-callback wrappers see the real stub.
   */
  private lazyScheduledAgentStub<T>(): T {
    let resolved: T | undefined;
    const resolve = (): T =>
      (resolved ??= actorGateway.stub<T>(this.env.SCHEDULED_AGENT, "default"));
    return new Proxy({} as Record<string | symbol, unknown>, {
      get(_target, prop) {
        const stub = resolve();
        const value = (stub as Record<string | symbol, unknown>)[prop];
        return typeof value === "function"
          ? (value as (...args: unknown[]) => unknown).bind(stub)
          : value;
      },
      has(_target, prop) {
        return prop in (resolve() as Record<string | symbol, unknown>);
      },
      ownKeys() {
        return Reflect.ownKeys(resolve() as object);
      },
      getOwnPropertyDescriptor(_target, prop) {
        return Reflect.getOwnPropertyDescriptor(resolve() as object, prop);
      },
    }) as unknown as T;
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 2) — the moved schedule-callback
   * methods, as a typed stub to ScheduledAgent "default". The shims
   * below forward through it; the run is recorded once, on
   * ScheduledAgent. Lazily resolved (see lazyScheduledAgentStub):
   * the capability is built eagerly for operations that never call
   * a schedule callback.
   */
  private scheduledAgentCallbacks(): ScheduledAgentScheduleCallbackStub {
    return this.lazyScheduledAgentStub<ScheduledAgentScheduleCallbackStub>();
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 7) — the SDK scheduler
   * surface on ScheduledAgent "default", as a typed stub. The NLQ
   * scheduling port arms through it, and the capability's alarms
   * port lists/gets/cancels through it. The alarms land on the
   * scheduler host, where the callbacks resolve (item 2). Lazily
   * resolved (see lazyScheduledAgentStub).
   */
  private scheduledAgentSchedule(): ScheduledAgentScheduleStub {
    return this.lazyScheduledAgentStub<ScheduledAgentScheduleStub>();
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 6) — the moved maintenance
   * methods, as a typed stub to ScheduledAgent "default". The shim
   * below forwards through it; the arm is recorded once, on
   * ScheduledAgent. Lazily resolved (see lazyScheduledAgentStub).
   */
  private scheduledAgentMaintenance(): ScheduledAgentMaintenanceStub {
    return this.lazyScheduledAgentStub<ScheduledAgentMaintenanceStub>();
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
   * moved to ScheduledAgent (`runPipelineJobSchedule` there records the
   * run and calls `runPipelineJob` directly), superseded by ScheduledAgent.runPipelineJobSchedule. This method is a thin
   * forwarding shim so an alarm armed on this host keeps firing; the
   * run is recorded once, on ScheduledAgent. See the #6482 note on the
   * ScheduledAgent method for why the firing is recorded.
   */
  async runPipelineJobSchedule(payload: unknown, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().runPipelineJobSchedule(payload, schedule);
  }

  /**
   * Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
   * moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
   * an alarm armed on this host keeps firing; the run is recorded once,
   * on ScheduledAgent. The #6298 OODA note lives on the ScheduledAgent
   * method now.
   */
  async runResearchSchedule(
    payload?: { userLogin?: string; jobId?: string; trigger?: string },
    schedule?: { id?: unknown },
  ): Promise<void> {
    await this.scheduledAgentCallbacks().runResearchSchedule(payload, schedule);
  }

  async handleA2A(body: unknown, origin: string): Promise<OrchestratorA2AOutcome> {
    void origin; // reserved for per-origin policy (cfpay parity); unused in v1
    this.ensureTables();
    const sessionId = this.sessionKey();
    // A2A and direct Think tools share the same adapters and executor.
    // A2A still refuses when its envelope has no trusted principal.
    const agentScheduleCapability = this.agentScheduleExecutorDeps();
    const data = await dispatchOrchestratorA2A(this.env, body, {
      sessionId,
      sql: this.ctx.storage.sql,
      audit: (type, agent, payload) => this.audit(type, agent, payload),
      agentScheduleExecute: (request) => executeAgentScheduleAction(agentScheduleCapability, request),
      nlqExecute: async (query: string) => {
        const plan = await planNLQ(this.env, query);
        return executeNLQQueryAsync(this.getOrm(), sessionId, plan, this.env, undefined, undefined, {
          schedulingPort: this.nlqSchedulingPort(),
          // Issue #3122 — NLQ schedule actions route through the agent
          // schedule capability (PDP, classification, approval, ledger).
          agentScheduleCapability,
          stockScreenPort: this.nlqStockScreenPort(),
          socialBriefPort: this.nlqSocialBriefPort() ?? undefined,
        });
      },
    });
    return orchestratorA2AOutcome(data);
  }

  private agentScheduleExecutorDeps(): AgentScheduleExecutorDeps {
    // Issue #3121 (SupraTik phase 1, item 7) — the capability's
    // arming inputs are remote now: the sdk adapter arms through
    // the NLQ scheduling port (remote, see nlqPortsContext), the
    // alarms port lists/cancels on ScheduledAgent, and the
    // runCallback resolves the callback methods on ScheduledAgent.
    // Goal CRUD rides the D1 goal service now (issue #7320 slice 2);
    // only trigger still rides the door (firing). The stage
    // registry rides the pipeline dispatcher. The floor +
    // pending approvals still read this host's sql (known
    // limitation — see the build log); the ledger is D1 either way.
    const alarms = makeScheduleAlarmsPort(this.scheduledAgentSchedule(), {
      resolveFloor: () =>
        resolveEffectiveScheduleFloor(this.ctx.storage.sql, this.env).seconds,
    });
    return createOrchestratorAgentScheduleExecutorDeps({
      env: this.env,
      sql: this.ctx.storage.sql,
      storage: this.ctx.storage,
      audit: (type, payload) => this.audit(type, "orchestrator", payload),
      schedulingPort: this.nlqSchedulingPort(),
      alarms,
      runCallback: makeRunScheduleCallback(this.scheduledAgentCallbacks()),
      resolveAgentScheduleLoopSettings: async (login) =>
        (await this.getAgentScheduleLoopSettings(login)).settings,
    });
  }

  /**
   * Issue #7481 (#6861) — per-login settings read from D1
   * (`agent_schedule_loop_settings`, one row per login), not from
   * this instance's DO `mas_settings`. The DO read is deprecated
   * in place: the key `agent_schedule_loop_settings` in the
   * instance's settings is never read anymore, and pre-cutover DO
   * rows do not carry over (NO-COPY — owners re-enter via the
   * `/api/copilot-channels/config` door). An unbound AGENT_DB fails
   * closed with the D1-unavailable issue, never a DO read.
   */
  async getAgentScheduleLoopSettings(
    login: string,
  ): Promise<AgentScheduleLoopSettingsResolution> {
    try {
      const adapter = createD1AgentScheduleLoopSettingsAdapter({
        d1: this.env.AGENT_DB,
      });
      const resolution = await resolveAgentConfigAsync(
        AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
        { className: "ScheduledAgent" },
        {
          readSettingRawAsync: () => adapter.getRaw(login),
          env: this.env,
        },
      );
      return {
        settings: resolution.value as AgentScheduleLoopSettingsResolution["settings"],
        issues: resolution.issues,
      };
    } catch (error) {
      return {
        settings: null,
        issues: [
          `Unable to read owner-managed agentic-loop settings: ${
            error instanceof Error ? error.message : String(error)
          }`,
        ],
      };
    }
  }

  // Issue #2496 (Mesh Improvement S1): the in-flight openaimp MCP
  /** Cloudflare Agents lifecycle: initialize SQLite and recover durable work. */
  async onStart(props?: Record<string, unknown>): Promise<void> {
    this.ensureTables();

    try {
      await this.recoverQueuedAsyncJobs();
    } catch (error) {
      structuredLog.error("orchestrator.on_start_queued_async_jobs_reschedule_failed", {
        message: "[OrchestratorAgent][onStart] Could not reschedule queued async jobs:",
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // Issue #3907: fail fast the orphaned `running` rows whose
    // executor died with the DO — same seam as the queued
    // recovery above, its own try/catch so a bad row never fails
    // startup.
    try {
      await this.recoverStaleRunningAsyncJobs();
    } catch (error) {
      structuredLog.error("orchestrator.on_start_stale_running_async_jobs_recovery_failed", {
        message: "[OrchestratorAgent][onStart] Could not recover stale running async jobs:",
        error: error instanceof Error ? error.message : String(error),
      });
    }

    try {
      // A newly initialized Agent has only an opaque DO id, not its account
      // owner. Never use that id as an E*TRADE login. Authenticated requests
      // perform the one-time migration away from app-created baseline jobs.
      const context = await this.getScreenerExecutionContext();
      if (context?.userLogin) {
        await this.migrateLegacyScreenSchedules(context);
        // Issue #3121 #4238: the armed IV history collection alarm
        // rides the same path as a record-only adoption (never armed
        // or cancelled here) so the home can list it.
        // (SupraTik phase 1, item 6: ensureStrategyScanSchedule
        // moved to ScheduledAgent's onStart with the dispatch; the
        // legacy migration and the IV adoption stay here — both are
        // host-bound to this host's alarms.)
        await this.ensureIvHistoryCollectionRecord(context);
      } else await this.removeUnownedBaselineSchedules();
    } catch (schedErr) {
      structuredLog.warn("orchestrator.on_start_legacy_schedule_reconciliation_failed", {
        message: "[OrchestratorAgent][onStart] Legacy maintenance schedule reconciliation failed:",
        error: schedErr instanceof Error ? schedErr.message : String(schedErr),
      });
    }

    try {
      // Issue #3784: run the stale-async-job sweep once, on the same
      // maintenance path as the #618 ledger sweep. Session-scoped
      // (this instance's mas_async_jobs rows), so no screener context
      // is needed. Best-effort: a sweep problem never blocks startup.
      // The recurring sweep itself is a stored schedule now (issue
      // #6503): the reconcile on ScheduledAgent's onStart seeds it,
      // it does not arm here.
      // (SupraTik phase 1, item 6: the #618 ledger-sweep one-shot
      // that used to run here moved to ScheduledAgent's onStart with
      // the job's home — the ledger sweep targets shared tables, so
      // a second one-shot here would be pure duplication.)
      await this.sweepStaleAsyncJobs();
    } catch (sweepErr) {
      structuredLog.warn("orchestrator.on_start_stale_async_job_sweep_failed", {
        message: "[OrchestratorAgent][onStart] Stale async-job sweep setup failed:",
        error: sweepErr instanceof Error ? sweepErr.message : String(sweepErr),
      });
    }

    try {
      // Issue #3121 (SupraTik phase 1, item 3) — retire this
      // instance's old system-schedule alarms (token-renewal,
      // retention, nightly-research, the two sweeps, the watchdog).
      // The reconcile that seeds + re-arms those six now runs on
      // ScheduledAgent's onStart; it only sees its own host's
      // alarms, so without this leg the old alarms here would keep
      // firing through the item-2/3 shims alongside the new arms.
      // Best-effort: a retirement failure cancels nothing, and the
      // next start retries. (The missed-schedule watchdog one-shot
      // that used to run here moved to ScheduledAgent's onStart
      // with the watchdog itself.)
      const retired = await retireSystemScheduleAlarms({
        store: createD1UnifiedSchedulePorts({
          d1: this.env.AGENT_DB,
        }).unifiedSchedules,
        alarms: makeScheduleAlarmsPort(
          {
            listSchedules: () => this.listSchedules(),
            getScheduleById: (id) => this.getScheduleById(id),
            cancelSchedule: (id) => this.cancelSchedule(id),
            schedule: (when, callback, payload, options) =>
              this.schedule(when, callback as keyof this, payload, options),
            scheduleEvery: (intervalSeconds, callback, payload) =>
              this.scheduleEvery(intervalSeconds, callback as keyof this, payload),
          },
          { resolveFloor: () => resolveEffectiveScheduleFloor(this.ctx.storage.sql, this.env).seconds },
        ),
      });
      structuredLog.info("orchestrator.on_start_system_schedule_alarms_retired", {
        message: "[OrchestratorAgent][onStart] System schedule alarms retired.",
        cancelled: retired.cancelled,
      });
    } catch (retireErr) {
      structuredLog.warn("orchestrator.on_start_system_schedule_alarms_retire_failed", {
        message: "[OrchestratorAgent][onStart] System schedule alarm retirement failed:",
        error: retireErr instanceof Error ? retireErr.message : String(retireErr),
      });
    }

    try {
      // Issue #686: residual legacy-session lift (see
      // liftLegacyChatMessages). Best-effort: never blocks startup.
      await this.liftLegacyChatMessages();
    } catch (liftErr) {
      structuredLog.warn("orchestrator.on_start_legacy_session_lift_failed", {
        message: "[OrchestratorAgent][onStart] Legacy session lift failed:",
        error: liftErr instanceof Error ? liftErr.message : String(liftErr),
      });
    }

    try {
      // Issue #2280: the framework alarm queue (cf_agents_jobs) has no index
      // on time, so every alarm scans it. Create the seek indexes last: the
      // schedule reconciliation above has forced the framework table to
      // exist by touching the queue, and the framework creates it lazily.
      // Best-effort: a failure never blocks startup; the next start retries.
      ensureFrameworkQueueIndexes(this.ctx.storage.sql);
    } catch (idxErr) {
      structuredLog.warn("orchestrator.on_start_framework_queue_index_failed", {
        message: "[OrchestratorAgent][onStart] Framework queue index setup failed:",
        error: idxErr instanceof Error ? idxErr.message : String(idxErr),
      });
    }

    // Issue #3899 (RC1): a cold start that lands AFTER the execution
    // context exists (a redeploy, an eviction) must re-evaluate the
    // declaration against it — the onStart reconcile is the
    // best-effort arm for that path. Best-effort: a failure never
    // blocks startup.
    await this.reconcileCopilotScheduledTasks();

    try {
      // Issue #5890 — cancel superseded declared-task occurrence
      // alarms (the same occurrence armed twice by racing reconciles).
      // Think's wake reconcile runs after onStart and re-arms anything
      // the prune wrongly cancels, so this can only converge, never
      // strand a task. Best-effort: a failure never blocks startup.
      await this.pruneSupersededDeclaredTaskAlarms();
    } catch (pruneErr) {
      structuredLog.warn("orchestrator.on_start_declared_task_prune_failed", {
        message: "[OrchestratorAgent][onStart] Superseded declared-task alarm prune failed:",
        error: pruneErr instanceof Error ? pruneErr.message : String(pruneErr),
      });
    }
  }

  /**
   * Issue #686 (R6): one-time transform-migration for any residual
   * pre-SDK `cf_ai_chat_agent_messages` rows. The AIChatAgent base
   * lifted this table into the agents-SDK session store at every
   * wake and dropped it on a clean lift, so production instances
   * are already migrated; Think does not perform the lift, so this
   * covers an instance whose earlier lift was left incomplete.
   * Semantics mirror the incumbent migration: existence check,
   * idempotent import by message id (addMessages upserts by id),
   * drop the table only on a fully clean lift — otherwise leave it
   * in place and log, so the rows remain recoverable.
   */
  private async liftLegacyChatMessages(): Promise<void> {
    // Issue #1776 (#1717 Adapter S2): the lift's SQL lives in
    // SqlLegacyChatStore (src/data/doSqliteLegacyChatAdapter.ts)
    // behind the existing SqlStorage injection; this method keeps
    // only the validation / import / drop-on-clean-lift logic.
    const store = new SqlLegacyChatStore(this.ctx.storage.sql);
    if (!store.tableExists()) return;
    const rows = store.listLegacyRows();
    const valid: any[] = [];
    let skipped = 0;
    for (const row of rows) {
      try {
        const message = JSON.parse(row.message);
        if (
          !message ||
          typeof message.id !== "string" ||
          typeof message.role !== "string" ||
          !Array.isArray(message.parts)
        ) {
          skipped++;
          continue;
        }
        valid.push(message);
      } catch {
        skipped++;
      }
    }
    if (valid.length > 0) await this.addPortMessages(valid as any);
    if (skipped === 0) {
      store.dropTable();
      return;
    }
    structuredLog.error("orchestrator.legacy_lift_partial_import", {
      message: `[OrchestratorAgent] Legacy lift imported ${valid.length} of ${rows.length} rows (${skipped} skipped); leaving cf_ai_chat_agent_messages in place so they remain recoverable.`,
      imported: valid.length,
      total: rows.length,
      skipped,
    });
  }

  /**
   * Issue #3121 #4242: the sweep records its own run (recordScheduleCallbackRun, the #3394 wrapper, mirroring the internal-only callbacks) — before this slice, SDK firings of the sweep left no per-run ledger record, so the home could not show its last run. The sweep-result object maps to an outcome through staleLedgerSweepOutcome (counts in detail); the wrapper's schedule is the normalized record id, never the SDK alarm id (a substrate id that changes on re-arm). The execution stays in sweepStaleLedgerTasksUnrecorded below.
   */
  /**
   * Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
   * moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
   * an alarm armed on this host keeps firing; the run is recorded once,
   * on ScheduledAgent. The unrecorded sweep stays below — the execute
   * entry point runs it on this host, where its stores live.
   */
  async sweepStaleLedgerTasks(payload?: { userLogin?: string }): Promise<{ userLogin: string | null; researchSwept: number; screenerSwept: number; researchPruned: number; screenerPruned: number }> {
    return this.scheduledAgentCallbacks().sweepStaleLedgerTasks(payload);
  }

  /**
   * Issue #618 (R4 follow-up): Cloudflare Agents Scheduled Callback
   * that closes stale research and screener task records (#615) for
   * this instance's user. Each ledger is swept in isolation so one
   * failure cannot block the other; swept tasks end escalated, never
   * auto-rerun.
   */
  private async sweepStaleLedgerTasksUnrecorded(payload?: { userLogin?: string }): Promise<{ userLogin: string | null; researchSwept: number; screenerSwept: number; researchPruned: number; screenerPruned: number }> {
    const context = await this.getScreenerExecutionContext();
    const userLogin = context?.userLogin || payload?.userLogin;
    if (!userLogin) {
      structuredLog.warn("orchestrator.stale_task_sweep_skipped_no_owner", {
        message: "[OrchestratorAgent] Skipping stale-task sweep without an authenticated account owner.",
      });
      return { userLogin: null, researchSwept: 0, screenerSwept: 0, researchPruned: 0, screenerPruned: 0 };
    }
    let researchSwept = 0;
    try {
      const research = this.getResearchAgent(userLogin);
      if (research) researchSwept = (await research.sweepStaleResearchTasks()).length;
    } catch (error) {
      structuredLog.warn("orchestrator.stale_research_sweep_failed", {
        message: `[OrchestratorAgent] Stale research sweep failed for ${userLogin}:`,
        userLogin,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    let screenerSwept = 0;
    try {
      screenerSwept = (await this.getScreenerAgent(userLogin).sweepStaleScreenerTasks()).length;
    } catch (error) {
      structuredLog.warn("orchestrator.stale_screener_sweep_failed", {
        message: `[OrchestratorAgent] Stale screener sweep failed for ${userLogin}:`,
        userLogin,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    // Issue #635: retention pruning rides the same maintenance path,
    // in its own isolated legs — a prune failure never affects sweeps.
    let researchPruned = 0;
    try {
      const research = this.getResearchAgent(userLogin);
      if (research) researchPruned = (await research.pruneExpiredResearchTasks()).length;
    } catch (error) {
      structuredLog.warn("orchestrator.research_retention_prune_failed", {
        message: `[OrchestratorAgent] Research retention prune failed for ${userLogin}:`,
        userLogin,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    let screenerPruned = 0;
    try {
      screenerPruned = (await this.getScreenerAgent(userLogin).pruneExpiredScreenerTasks()).length;
    } catch (error) {
      structuredLog.warn("orchestrator.screener_retention_prune_failed", {
        message: `[OrchestratorAgent] Screener retention prune failed for ${userLogin}:`,
        userLogin,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    const [usageEventsPrunedDo, usageEventsPrunedMirror, usageEventsPrunedResearch] = await pruneUsageEventsMaintenance(undefined, undefined, this.usageEventsCtx(), userLogin);
    if (researchSwept > 0 || screenerSwept > 0 || researchPruned > 0 || screenerPruned > 0 || usageEventsPrunedDo > 0 || usageEventsPrunedResearch > 0) {
      structuredLog.info("orchestrator.task_maintenance_summary", {
        message: `[OrchestratorAgent] Task maintenance for ${userLogin}: research swept=${researchSwept} pruned=${researchPruned}; screener swept=${screenerSwept} pruned=${screenerPruned}; usage-events pruned do=${usageEventsPrunedDo} research=${usageEventsPrunedResearch} mirror=${usageEventsPrunedMirror}.`,
        userLogin,
        researchSwept,
        researchPruned,
        screenerSwept,
        screenerPruned,
        usageEventsPrunedDo,
        usageEventsPrunedResearch,
        usageEventsPrunedMirror,
      });
    }
    return { userLogin, researchSwept, screenerSwept, researchPruned, screenerPruned };
  }

  // Issue #3121 (SupraTik phase 1, item 6) — DEPRECATED: the
  // strategy-scan arm moved to ScheduledAgent with the dispatch (superseded by ScheduledAgent.ensureStrategyScanSchedule).
  // This method is a thin forwarding shim so an existing caller keeps
  // working; the arm is recorded once, on ScheduledAgent. The
  // onStart leg that called it moved with it.
  async ensureStrategyScanSchedule(context: ScreenerExecutionContext): Promise<void> {
    return this.scheduledAgentMaintenance().ensureStrategyScanSchedule(context);
  }

  // Issue #3121 #4238 — record-only adoption of the armed IV history
  // collection alarm into the unified store (never arms or cancels).
  async ensureIvHistoryCollectionRecord(context: ScreenerExecutionContext): Promise<void> {
    return ensureIvHistoryCollectionRecord(undefined, undefined, this.scheduleMaintenanceContext(), context);
  }

  /**
   * Issue #3899 (RC1): re-reconcile the Think scheduled-task
   * declaration after app-owned data it reads changed. The SDK's
   * own hook for this exact case — `internal_reconcileScheduledTasks`
   * ("call this after changing app-owned data that
   * `getScheduledTasks()` reads"). Best-effort by design: a
   * reconcile failure is logged, never thrown — a request must
   * never fail, and startup must never block, because the scheduler
   * could not be re-armed.
   */
  private async reconcileCopilotScheduledTasks(): Promise<void> {
    try {
      await this.internal_reconcileScheduledTasks();
    } catch (reconcileError) {
      structuredLog.warn("orchestrator.copilot_schedule_reconcile_failed", {
        message: "[OrchestratorAgent] Could not reconcile the Stock Copilot scheduled task:",
        error: reconcileError instanceof Error ? reconcileError.message : String(reconcileError),
      });
    }
  }

  /**
   * Issue #4351 — re-reconcile the declared scheduled tasks after a user's
   * pause/resume/delete changed the state the declaration reads. The schedules
   * route calls this on resume, so a declared task the owner paused is armed
   * again the moment they resume it. Best-effort by the same rule as every
   * reconcile: a failure is logged, never thrown — a resume must not fail
   * because the scheduler could not re-arm.
   */
  async reconcileScheduledTasks(): Promise<void> {
    try {
      await this.internal_reconcileScheduledTasks();
    } catch (reconcileError) {
      structuredLog.warn("orchestrator.declared_schedule_reconcile_failed", {
        message: "[OrchestratorAgent] Could not reconcile the declared scheduled tasks:",
        error: reconcileError instanceof Error ? reconcileError.message : String(reconcileError),
      });
    }
    // Issue #5890 — the reconcile just ran, so the tracked alarm for
    // each task exists again: now cancel any superseded twin the
    // racing reconciles left behind.
    await this.pruneSupersededDeclaredTaskAlarms();
  }

  /**
   * Issue #5890 — cancel superseded declared-task occurrence alarms:
   * the same (taskId, scheduledFor) armed twice by racing reconciles
   * leaves two SDK ids for one occurrence. Best-effort by the same
   * rule as every reconcile: a list or cancel failure never throws —
   * the list collapse hides any transient duplicate, and the next
   * reconcile retries the prune.
   */
  private async pruneSupersededDeclaredTaskAlarms(): Promise<void> {
    let existing: Schedule<unknown>[];
    try {
      existing = await this.listSchedules();
    } catch {
      return;
    }
    const ids = supersededDeclaredTaskAlarmIds(
      existing as unknown as Array<{
        id: string;
        callback?: unknown;
        payload?: unknown;
        time?: unknown;
      }>,
    );
    for (const id of ids) {
      try {
        await this.cancelSchedule(id);
      } catch {
        // Best-effort: the next reconcile retries.
      }
    }
  }

  // Issue #2693 (#2494 Think adoption, screener slice 1) + #3391:
  // the observe + copilot Think declarations lived here.
  // Issue #3121 (SupraTik phase 1, item 4) — DEPRECATED: the
  // declarations moved to ScheduledAgent's getScheduledTasks (superseded by ScheduledAgent.getScheduledTasks). This
  // host declares nothing now: Think cancels the schedule of a task
  // it no longer sees, so the old per-user copilot/observe tasks
  // retire when each orchestrator instance reconciles (the onStart
  // `reconcileCopilotScheduledTasks` leg below drives that). The
  // cycle/observe execution never moved — it runs through the
  // orchestrator's `executeCopilotCycle` entry point (copilot) and
  // the observe handler on ScheduledAgent.
  override async getScheduledTasks(): Promise<ThinkScheduledTasks> {
    return {};
  }

  // Issue #2705 (Agents SDK Skills enablement, slice 1):
  // extracted to ./orchestrator/skillPacks.ts
  // (buildOrchestratorSkillSources). The class serves ONE
  // in-repo code-manifest source — the chat-screening door
  // playbook pack; Think re-lists sources before every turn
  // and, with a non-empty catalog, adds activate_skill /
  // read_skill_resource to the turn's tool set. No other fleet
  // class overrides this hook in this slice.
  override getSkills(): SkillSource[] {
    return buildOrchestratorSkillSources();
  }

  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent. The #3788 recording note lives on the
  // ScheduledAgent method now.
  async autoRenewETradeTokens(payload?: { userLogin?: string; env?: string }, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().autoRenewETradeTokens(payload, schedule);
  }

  // Issue #6503 — the retention firing callback: a stored
  // `retention` schedule fires through the SDK alarm plane like
  // every other stored schedule. The retention pass's single
  // implementation is the trigger-retention route; this method
  // dispatches through it exactly like runRetentionEntryPoint
  // does (same URL, same background headers) — no second pass
  // implementation. The run is recorded once, by the
  // recordScheduleCallbackRun wrapper keyed by schedule id, so
  // the method never calls the entry point (which would record
  // a second dispatch row for the same firing).
  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent. The #6503 note (the pass's single implementation
  // is the trigger-retention route) lives on the ScheduledAgent method
  // now.
  async retention(payload?: { userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().retention(payload, schedule);
  }

  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent. The #3310 recording note lives on the
  // ScheduledAgent method now.
  async runWorkflowStage(payload?: {
    jobId?: string;
    nodePath?: string;
    stageId?: string;
    scheduleId?: string;
    trigger?: "manual" | "scheduled";
    userLogin?: string;
  }, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().runWorkflowStage(payload, schedule);
  }

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (autonomousMarketScreen);
  /**
   * Issue #5100 (F3 of #5094): fire-time binding enforcement — the one
   * enforcement point for the four account-scoped schedule callbacks.
   * The stamped tuple on the firing payload is re-validated against
   * the broker's current account list before the service runs:
   *
   * - no stamped tuple (a pre-F3 schedule) → refused, skipped with
   *   FAILURE_ACCOUNT_BINDING_MISSING as the detail reason;
   * - a stamped account that no longer resolves (closed, re-bound,
   *   wrong asset class, another broker) → refused, skipped with the
   *   mapped failure code as the detail reason;
   * - the broker's account list cannot be enumerated → the guard
   *   THROWS, so the run records a failure (not a skip) and the SDK
   *   retry policy applies — an unverifiable run is not a refusal.
   *
   * Callers return `{ outcome: "skipped", detail: code }` on a
   * refusal and never call the service. `runPipelineJobSchedule` is
   * deliberately NOT guarded here: pipeline jobs carry no broker
   * targeting (see the note at CREATABLE_SCHEDULE_CALLBACKS).
   */
  /** Issue #6301 — stamp the guard's resolved binding onto a callback
   *  outcome so the runs ledger records the run's broker/mode. */
  /**
   * Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the guard now
   * lives in ./orchestrator/scheduleBindingGuard.ts as the one
   * implementation both schedule hosts use (superseded by outcomeWithBinding in ./orchestrator/scheduleBindingGuard.ts). This wrapper stays so the
   * method keeps working; ScheduledAgent's callback methods call the
   * module directly.
   */
  private outcomeWithBinding(
    outcome: ScheduledCallbackOutcome,
    binding: ScheduledCallbackBroker,
  ): ScheduledCallbackOutcome {
    return outcomeWithBindingGuard(outcome, binding);
  }

  /** Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: see outcomeWithBinding above. */
  private async enforceScheduleBinding(
    payload: {
      brokerId?: unknown;
      mode?: unknown;
      accountType?: unknown;
      accountId?: unknown;
      userLogin?: unknown;
      environment?: unknown;
    } | undefined,
    /** The firing callback — selects the callback's asset-class default for a blank accountType. */
    callback?: string,
  ): Promise<
    | { ok: true; tuple: AccountBindingTuple; modeSource?: ScheduledCallbackBroker["modeSource"] }
    | {
        ok: false;
        code: string;
        error: string;
        /** The broker/mode resolved before the failure, when known — so a refused run still records which broker it tried. */
        resolved?: ScheduledCallbackBroker;
      }
  > {
    return enforceScheduleBindingGuard(
      {
        env: this.env,
        getOrm: () => this.getOrm(),
        getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
      },
      payload,
      callback,
    );
  }

  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent. The #2964 firing-shape note and the #5100/#6301
  // guard notes live on the ScheduledAgent method and the guard module
  // now.
  async autonomousMarketScreen(payload?: {
    sector?: string;
    universe?: string;
    maxItems?: number;
    broadcast?: boolean;
    trigger?: JobRunTrigger;
    userLogin?: string;
    environment?: ETradeEnvironment;
    emailTo?: string;
    slackChannel?: string;
    webhookUrl?: string;
    pushToSlack?: boolean;
    filters?: import("../types").StockScreenerFilter;
    provider?: import("../trading").StockScreenProvider;
    stageChain?: import("../types").StageChainConfig;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, forwarded to the scheduled callback. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
    /** Issue #5100 (F3 of #5094): the binding tuple stamped at
     *  creation; the fire-time guard re-validates it. */
    brokerId?: string;
    mode?: "live" | "paper";
    accountType?: string;
    accountId?: string;
  }, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().autonomousMarketScreen(payload, schedule);
  }

  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent. The #2964 recording note lives on the
  // ScheduledAgent method now.
  async autonomousGoalScreen(payload?: {
    goalKind?: string;
    direction?: string;
    scenarioId?: string;
    symbols?: string[];
    assetClasses?: ("stocks" | "options")[];
    trigger?: "manual" | "scheduled";
    userLogin?: string;
    environment?: ETradeEnvironment;
    emailTo?: string;
    slackChannel?: string;
    pushToSlack?: boolean;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, forwarded to the scheduled callback. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
    /** Issue #5100 (F3 of #5094): the binding tuple stamped at
     *  creation; the fire-time guard re-validates it. */
    brokerId?: string;
    mode?: "live" | "paper";
    accountType?: string;
    accountId?: string;
  }, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().autonomousGoalScreen(payload, schedule);
  }

  /**
   * Cloudflare Agents Scheduled Callback: Autonomous Options Intelligence
   * Runs cross-symbol options discovery and dispatches omnichannel push alerts
   *
   * Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
   * moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
   * an alarm armed on this host keeps firing; the run is recorded once,
   * on ScheduledAgent. The inline execution (service + orchestrator-run
   * record + broadcast) now runs through `executeScheduleCallback`.
   */
  async autonomousOptionsAnalysis(payload?: AutonomousOptionsAnalysisOptions, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().autonomousOptionsAnalysis(payload, schedule);
  }

  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent.
  async autonomousStrategyDiscovery(payload?: AutonomousStrategyDiscoveryOptions, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().autonomousStrategyDiscovery(payload, schedule);
  }

  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent.
  async collectIvHistory(payload?: { symbols?: string[]; environment?: TradingMode; userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().collectIvHistory(payload, schedule);
  }

  // Issue #686: the AIChatAgent-era submitMessages wrapper — an
  // emulation of the documented autonomous-admission API over
  // saveMessages — is removed. Think provides submitMessages
  // natively as the durable submissions queue (its own signature
  // and acceptance result). Issue #2566: the chat-turn driver
  // (runAgenticChatTurn) now submits through that native queue —
  // see ./orchestrator/durableTurnSubmission.ts — and channel
  // admissions reach the same driver through the route context, so
  // this is now the one submission path for programmatic turns.

  // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
  // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
  // an alarm armed on this host keeps firing; the run is recorded once,
  // on ScheduledAgent.
  async expireStaleOrderDraft(payload: { orderId: string; userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    await this.scheduledAgentCallbacks().expireStaleOrderDraft(payload, schedule);
  }

  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (sendScheduledReminder);
  // Issue #4186: records its own run — see the token-renewal wrapper above
  // (the #3394 carried gap — the NLQ-armed reminder callback).
  // The SDK fires this as method.call(this, payload, schedule), so the
  // schedule object arrives as the second argument and the wrapper records
  // the run against schedule.id (manual triggers resolve via the payload's
  // stamped scheduleId instead). The delegate reports no outcome, so a
  // completed invocation records success; a throw records failure and rethrows.
  async sendScheduledReminder(payload: { reminderId: string; message: string; userLogin?: string }, schedule?: { id?: unknown }): Promise<void> {
    // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
    // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
    // an alarm armed on this host keeps firing; the run is recorded once,
    // on ScheduledAgent.
    await this.scheduledAgentCallbacks().sendScheduledReminder(payload, schedule);
  }

  // Issue #992: extracted to ./orchestrator/nlqPorts.ts (nlqSchedulingPort);
  private nlqSchedulingPort(): NLQSchedulingPort {
    return nlqSchedulingPort(undefined, undefined, this.nlqPortsContext());
  }

  // Issue #992: extracted to ./orchestrator/nlqPorts.ts (nlqStockScreenPort);
  private nlqStockScreenPort(): NLQStockScreenPort {
    return nlqStockScreenPort(undefined, undefined, this.nlqPortsContext());
  }

  // #1077 Phase 5b slice 2: extracted to ./orchestrator/nlqPorts.ts
  // (nlqSocialBriefPort); null when SESSION_STORE is unavailable, so
  // NLQ brief writes fail honestly instead of writing to nowhere.
  private nlqSocialBriefPort(): NLQSocialBriefPort | null {
    return nlqSocialBriefPort(undefined, undefined, this.nlqPortsContext());
  }

  private ensureTables() {
    return ensureOrchestratorTables(this.ctx.storage.sql);
  }

  /**
   * Issue #3530 slice B: the feed-outcome door. The ScheduledAgent
   * host's settled feed runs fold directly onto the D1 run ledger
   * (#6101) — the store the Autopilot Control Center's job feed
   * reads (GET /autopilot/jobs) — keys + outcome codes only. Never
   * throws: a sink failure is logged, and the feed run stands on
   * its own records (run record + dataset artifact).
   */
  async recordFeedJobOutcome(input: JobOutcomeInput): Promise<void> {
    try {
      // Issue #6101 — the outcome folds directly onto D1 (no DO
      // row, no projection); an unbound ledger is the named error,
      // logged by the catch below.
      const ledgerStore = createJobRunRecordAdapter(this.env);
      if (!ledgerStore) {
        throw new Error("[run-ledger] D1 run-ledger binding unbound (AGENT_DB) (#6101).");
      }
      await ledgerStore.foldJobOutcome(input, resolveIaaaTenant(this.env), resolvePlatformId(this.env.PLATFORM_ID), Date.now());
    } catch (err) {
      structuredLog.warn("orchestrator.feed_job_outcome_record_failed", {
        message:
          "Feed job outcome record failed; the feed run stands on its own records.",
        runId: input.id,
        kind: input.kind,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }


  // Issue #992: extracted to ../supra/supraflo/asyncJobs.ts (submitAsyncJob);
  private async submitAsyncJob(
    job: AsyncJobSubmission,
  ): Promise<{ jobId: string; status: "queued"; statusUrl: string }> {
    return submitAsyncJob(undefined, undefined, this.asyncJobsContext(), job);
  }

  // Issue #992: extracted to ../supra/supraflo/asyncJobs.ts (recoverQueuedAsyncJobs);
  private async recoverQueuedAsyncJobs(): Promise<void> {
    return recoverQueuedAsyncJobs(undefined, undefined, this.asyncJobsContext());
  }

  // Issue #3907: extracted to ../supra/supraflo/asyncJobs.ts (recoverStaleRunningAsyncJobs);
  private async recoverStaleRunningAsyncJobs(): Promise<{ examined: number; failed: number }> {
    return recoverStaleRunningAsyncJobs(undefined, undefined, this.asyncJobsContext());
  }

  // Issue #992: extracted to ../supra/supraflo/asyncJobs.ts (getAsyncJob);
  private getAsyncJob(jobId: string): Promise<AsyncJobRecord | undefined> {
    return getAsyncJob(undefined, undefined, this.asyncJobsContext(), jobId);
  }

  // Issue #992: extracted to ../supra/supraflo/asyncJobs.ts (listAsyncJobs);
  private listAsyncJobs(limit = 50): Promise<AsyncJobRecord[]> {
    return listAsyncJobs(undefined, undefined, this.asyncJobsContext(), limit);
  }

  // Issue #992: extracted to ../supra/supraflo/asyncJobs.ts (executeAsyncJob);
  // Issue #3788: records its own run — see the token-renewal wrapper above
  // (the #2964 carried gap for internal-only callbacks). Every
  // invocation of this method is a firing (SDK schedule or manual
  // trigger route), so recording here cannot double-record: the
  // trigger route treats recorded callbacks as self-recording.
  async executeAsyncJob(payload: AsyncJobPayload, schedule?: { id?: unknown }): Promise<void> {
    // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
    // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
    // an alarm armed on this host keeps firing; the run is recorded once,
    // on ScheduledAgent.
    await this.scheduledAgentCallbacks().executeAsyncJob(payload, schedule);
  }

  // Issue #3784: extracted to ../supra/supraflo/asyncJobs.ts
  // (sweepStaleAsyncJobs) — the scheduled callback that applies the
  // read path's reap + stuck alert to stale `running` rows without
  // a read. Armed from onStart beside the #618 ledger sweep.
  // Issue #3121 #4242: the method records its own run
  // (recordScheduleCallbackRun, the #3394 wrapper, mirroring the
  // ledger sweep) — before this slice, SDK firings of the sweep left
  // no per-run ledger record, so the home could not show its last
  // run. The sweep-result object maps to an outcome through
  // staleAsyncJobSweepOutcome (counts in detail); the wrapper's
  // schedule is the normalized record id, never the SDK alarm id.
  async sweepStaleAsyncJobs(payload?: unknown): Promise<{ examined: number; alerted: number; reaped: number }> {
    // Issue #3121 (SupraTik phase 1, item 2) — DEPRECATED: the dispatch
    // moved to ScheduledAgent (superseded by ScheduledAgent's dispatch). This method is a thin forwarding shim so
    // an alarm armed on this host keeps firing; the run is recorded once,
    // on ScheduledAgent. The arming moves in item 5.
    return this.scheduledAgentCallbacks().sweepStaleAsyncJobs(payload);
  }

  // Issue #3788: extracted to ./orchestrator/scheduleWatchdog.ts
  // (watchdogMissedSchedules) — the scheduled callback that flags
  // durable schedules whose last callback run is older than their
  // expected tick + grace. Armed from onStart on the same 15-minute
  // tick as the #3784 sweep: one tick implementation, two consumers.
  /**
   * Issue #3121 (SupraTik phase 1, item 3) — DEPRECATED: the
   * missed-schedule watchdog moved to ScheduledAgent (same method
   * there, with its own watchdog context; superseded by ScheduledAgent.watchdogMissedSchedules). This method is a thin
   * shim forwarding to ScheduledAgent "default", so an old watchdog
   * alarm armed on a per-user orchestrator instance keeps sweeping
   * until item 3's retirement cancels it — a missed sweep is worse
   * than a duplicate (the #992 thin-wrapper pattern). NOT a
   * recorded callback: it returns its sweep result directly.
   */
  async watchdogMissedSchedules(): Promise<ScheduleWatchdogSweepResult> {
    const stub = actorGateway.stub<ScheduledAgentWatchdogStub>(this.env.SCHEDULED_AGENT, "default");
    return stub.watchdogMissedSchedules();
  }

  // Consolidation C3 (#1277): extracted to ../supra/supraflo/asyncJobs.ts (retryAsyncJob);
  private async retryAsyncJob(jobId: string): Promise<{ jobId: string; status: "queued"; statusUrl: string }> {
    return retryAsyncJob(undefined, undefined, this.asyncJobsContext(), jobId);
  }

  /** Issue #4416: one action retries every failed shard of a chain. */
  private async retryChainJobs(chainId: string) {
    return retryFailedChainJobs(undefined, undefined, this.asyncJobsContext(), chainId);
  }

  private sessionKey(): string {
    return this.ctx.id.toString();
  }

  private getOrm(): DatabaseORM {
    this.ensureTables();
    // Issue #2280 (slice 5): app-SQL measurement. A null port (no
    // OBSERVABILITY/AGENT_DB bindings) means no sink, and execQuery
    // behaves exactly as before.
    const orm = new DatabaseORM(this.ctx.storage.sql, {
      resourceSink: createResourceUsagePort(this.env) ?? undefined,
    });
    orm.initializeSchema(this.sessionKey());
    return orm;
  }

  /**
   * Inserts one audit row into mas_events (D1, #6102) and returns
   * the stored record. Single owner of audit-row inserts (issue
   * #270): this.audit() and the POST /audit/event route both
   * funnel through here.
   * Issue #2178 (Q7 S1): via the chained events port, not raw SQL.
   * Issue #6100: stamps the attribution envelope here — trace id from the
   * turn's traceparent (null, never fabricated), principal from its login,
   * tenant/correlation from an explicit caller override only.
   * Issue #6102: the write goes to D1 through the async event-log
   * port. A null port (AGENT_DB unbound) throws — audit() swallows
   * it as before, POST /api/audit/event 500s as before on a write
   * failure. No DO fallback: the DO table is frozen history.
   */
  private async recordAudit(
    type: string,
    agent: string,
    payload: Record<string, unknown>,
    envelope?: AttributionEnvelopeOverride,
  ): Promise<{ id: string; type: string; agent: string; payload: Record<string, unknown>; created_at: string }> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const traceparent = this.turnTraceparent();
    const stamped = resolveAttributionEnvelope(
      {
        platformId: resolvePlatformId(this.env.PLATFORM_ID),
        sessionId: this.sessionKey(),
        action: type,
        traceId: traceparent ? (parseTraceparent(traceparent)?.traceId ?? null) : null,
        principalId: this.pendingTurn?.userLogin ?? null,
      },
      envelope,
    );
    const port = await auditEventPort(this.env);
    if (!port) {
      throw new Error("recordAudit: no audit event port (AGENT_DB unbound)");
    }
    await port.create({
      id,
      // Issue #6100: the session is this boundary's own key.
      sessionId: this.sessionKey(),
      type,
      agent: agent as AuditEvent["agent"],
      payload,
      createdAt: now,
      platformId: stamped.platformId,
      tenantId: stamped.tenantId,
      principalId: stamped.principalId,
      correlationId: stamped.correlationId,
      traceId: stamped.traceId,
    });
    return { id, type, agent, payload, created_at: now };
  }

  private audit(
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
    envelope?: AttributionEnvelopeOverride,
  ) {
    // #6102: recordAudit is async (D1); audit stays sync and
    // fire-and-forgets. The settled promise is registered on the
    // agent context's waitUntil so the write is not lost when the
    // turn ends — and a failed write is swallowed exactly as
    // before: audit never fails execution.
    const settled = this.recordAudit(type, agent, payload, envelope).catch(
      () => undefined,
    );
    this.ctx.waitUntil?.(settled);
  }

  // ---------------------------------------------------------------------------
  // Autopilot policy envelope (autopilot Phase 1)
  //
  // The Durable Object owns run state, limits, and the kill switch so that one
  // envelope governs every client and channel, and so the kill switch survives
  // a page reload. Policy decisions are recorded with a server-side signature.
  // ---------------------------------------------------------------------------

  private static readonly AUTOPILOT_STATE_KEY = "autopilot_state_v1";

  // Issue #992: extracted to ./orchestrator/autopilot.ts (marketDateKey);
  private marketDateKey(now: Date = new Date()): string {
    return marketDateKey(now);
  }

  // Issue #992: extracted to ./orchestrator/autopilot.ts (readAutopilotStateRaw);
  private async readAutopilotStateRaw(): Promise<Record<string, any>> {
    return readAutopilotStateRaw(undefined, undefined, this.autopilotContext(), OrchestratorAgent.AUTOPILOT_STATE_KEY);
  }

  // Issue #992: extracted to ./orchestrator/autopilot.ts (getAutopilotState);
  private async getAutopilotState() {
    return getAutopilotState(undefined, undefined, this.autopilotContext(), OrchestratorAgent.AUTOPILOT_STATE_KEY);
  }

  // Issue #992: extracted to ./orchestrator/autopilot.ts (writeAutopilotState);
  private async writeAutopilotState(patch: Record<string, unknown>) {
    return writeAutopilotState(undefined, undefined, this.autopilotContext(), OrchestratorAgent.AUTOPILOT_STATE_KEY, patch);
  }

  /** Issue #277: setting key for optional HITL confirmation on report dispatch. */
  private static readonly REPORT_DISPATCH_HITL_KEY = "report_dispatch_hitl";
  /** Pending report confirmations expire unconfirmed after this long. */

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (readSettingRaw);
  private readSettingRaw(key: string): string | null {
    return readSettingRaw(undefined, undefined, this.reportDispatchContext(), key);
  }

  /**
   * #7577 — the D1 settings reader for the stock-copilot keys. Reads the
   * login-scoped key from D1 mas_settings through the SupraSet service;
   * the login defaults to this instance's screener execution context
   * (the acting identity). Fail-soft null when the store is unbound or
   * no login resolves — the resolvers fall through to env/defaults
   * exactly as for an absent key.
   */
  private async readSettingRawD1(key: string, login?: string): Promise<string | null> {
    const services = resolveSupraSet(this.env);
    if (!services) return null;
    const owner =
      login ??
      (await this.getScreenerExecutionContext().catch(() => undefined))?.userLogin;
    if (!owner) return null;
    return services.readLoginSetting(owner, key);
  }

  /**
   * #7577 — the D1 settings writer for the stock-copilot keys. Throws
   * when the store is unbound or no login resolves: a settings write
   * that silently drops is worse than a 500 (the #2482 switch
   * discipline). The kill-switch key is refused by the service.
   */
  private async writeSettingD1(key: string, value: string, login?: string): Promise<void> {
    const services = resolveSupraSet(this.env);
    if (!services) {
      throw new Error(
        `settings_store_unavailable: AGENT_DB is unbound; cannot write setting ${key}`,
      );
    }
    const owner =
      login ??
      (await this.getScreenerExecutionContext().catch(() => undefined))?.userLogin;
    if (!owner) {
      throw new Error(
        `settings_login_unresolved: no acting login; cannot write setting ${key}`,
      );
    }
    await services.writeLoginSetting(owner, key, value);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (writeSetting);
  private writeSetting(key: string, value: string): void {
    return writeSetting(undefined, undefined, this.reportDispatchContext(), key, value);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (getReportDispatchHitl);
  private getReportDispatchHitl(): boolean {
    return getReportDispatchHitl(undefined, undefined, this.reportDispatchContext(), OrchestratorAgent.REPORT_DISPATCH_HITL_KEY);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (setReportDispatchHitl);
  private setReportDispatchHitl(enabled: boolean): void {
    return setReportDispatchHitl(undefined, undefined, this.reportDispatchContext(), OrchestratorAgent.REPORT_DISPATCH_HITL_KEY, enabled);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (createReportConfirmation);
  // Issue #7146 (Gap 4b): async — the D1 store write awaits.
  private createReportConfirmation(
    kind: "email" | "webhook" | "screener",
    payloadJson: string,
    reportId?: string | null,
    createdBy?: string | null
  ): Promise<string> {
    return createReportConfirmation(undefined, undefined, this.reportDispatchContext(), REPORT_CONFIRMATION_TTL_MS, kind, payloadJson, reportId, createdBy);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (getReportConfirmation);
  private getReportConfirmation(id: string): any | null {
    return getReportConfirmation(undefined, undefined, this.reportDispatchContext(), id);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (decideReportConfirmation);
  private decideReportConfirmation(id: string, status: "approved" | "rejected" | "expired", decidedBy: string | null): void {
    return decideReportConfirmation(undefined, undefined, this.reportDispatchContext(), id, status, decidedBy);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (storeResearchReportCanonicalAsync);
  private async storeResearchReportCanonicalAsync(
    bodyJson: string,
    meta: { title: string; summary: string; userLogin?: string }
  ): Promise<{ reportId: string; generationId: string } | null> {
    return storeResearchReportCanonicalAsync(undefined, undefined, this.reportDispatchContext(), bodyJson, meta);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (confirmationDeliveryMeta);
  private confirmationDeliveryMeta(row: any): { recipient?: string } {
    return confirmationDeliveryMeta(row);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (deliverStoredReportEmail);
  private async deliverStoredReportEmail(
    reportId: string,
    recipient: string,
    userLogin: string
  ): Promise<"sent" | "missing" | "failed"> {
    return deliverStoredReportEmail(undefined, undefined, this.reportDispatchContext(), reportId, recipient, userLogin);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (deliverStoredReportWebhook);
  private async deliverStoredReportWebhook(
    reportId: string,
    userLogin: string
  ): Promise<{ outcome: "sent" | "missing" | "failed"; result?: { success: boolean; status?: number; error?: string; notConfigured?: boolean } }> {
    return deliverStoredReportWebhook(undefined, undefined, this.reportDispatchContext(), reportId, userLogin);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (persistScreenerReportCanonical);
  private persistScreenerReportCanonical(result: {
    timestamp: string;
    universe?: unknown;
    sector?: unknown;
    provider?: unknown;
    success: boolean;
    totalScanned: number;
    matchedCount: number;
    opportunities: unknown[];
    allStocks: unknown[];
    pdfKey?: string;
    xlsxKey?: string;
    xlsxStatus?: unknown;
    csvKey?: string;
    csvStatus?: unknown;
    runSource?: unknown;
    error?: string;
    trigger?: unknown;
    userLogin?: string;
    /** Issue #2863: replay criteria/refs (additive). */
    criteria?: unknown;
    patternRef?: unknown;
    presetRef?: unknown;
    /** Issue #2773: Pareto evaluation (additive). */
    pareto?: unknown;
  }): Promise<void> {
    return persistScreenerReportCanonical(undefined, undefined, this.reportDispatchContext(), result);
  }

  /**
   * Issue #1737: workflow doors. Thin PUBLIC wrappers over the
   * same two functions the synchronous routes use, so the
   * async path stores and delivers through identical code —
   * no new delivery path, no duplicated logic. Called by
   * JobPipelineWorkflow via the shared orchestrator stub.
   */
  async recordWorkflowScreenReport(result: {
    timestamp: string;
    universe?: unknown;
    sector?: unknown;
    provider?: unknown;
    success: boolean;
    totalScanned: number;
    matchedCount: number;
    opportunities: unknown[];
    allStocks: unknown[];
    pdfKey?: string;
    xlsxKey?: string;
    xlsxStatus?: unknown;
    csvKey?: string;
    csvStatus?: unknown;
    runSource?: unknown;
    error?: string;
    trigger?: unknown;
    userLogin?: string;
    /** Issue #2863 (S3): replay criteria — stamped by the store stage, recorded in the body by the writer. Additive. */
    criteria?: unknown;
  }): Promise<void> {
    return this.persistScreenerReportCanonical(result);
  }

  /** #2869: door over the one recorder's PDF refresh (update-only, monotonic, owner re-checked). */
  async refreshCanonicalPdfFields(input: Parameters<typeof refreshCanonicalPdfFields>[3]) { return refreshCanonicalPdfFields(undefined, undefined, this.reportDispatchContext(), input); }

  /** #2910 (G3): door — owner rides on the input; id or null, never delivers. */
  async recordWorkflowParentScreenReport(input: Parameters<typeof persistParentScreenReportCanonical>[3]): Promise<{ reportId: string } | null> { return persistParentScreenReportCanonical(undefined, undefined, this.reportDispatchContext(), input); }

  /** #3940 (#3550 precondition (a)): door — the J generate
   *  stage's tenant-aware canonical leg stores its canonical
   *  copy through this door, so the row lands in this (the
   *  report-owning tenant's) Orchestrator DO's mas_reports in
   *  both pipeline residencies. Thin wrapper over the one
   *  seam, like the screener doors above. */
  async recordPipelineGenerateReport(
    input: ScheduledReportInput,
  ): Promise<CanonicalStoreResult | null> {
    return persistPipelineGenerateReportCanonical(undefined, undefined, this.reportDispatchContext(), input);
  }

  /** #5170: door — write the serve-record summary row for the engine options chain. */
  async recordOptionsServeSummary(
    outcome: Parameters<typeof persistOptionsServeReport>[3],
  ): Promise<boolean> {
    return persistOptionsServeReport(undefined, undefined, this.reportDispatchContext(), outcome);
  }

  /**
   * Issue #4438 (audit item E-3 from #3943's §15): door —
   * the durable delivery-suppression claims door. The
   * workflow residency has no DO SQLite of its own, so its
   * deliver stage claims through this door, into this (the
   * shared) Orchestrator instance's mas_delivery_claims —
   * the SAME table the screener executor claims into — so a
   * delivery suppressed once stays suppressed across a
   * restart/retry in every residency. Thin wrappers over
   * the one seam, like the generate door above: the claim
   * lands in the DO's SQL store before the caller sends.
   */
  async tryClaimDelivery(
    input: DeliveryClaimInput,
  ): Promise<DeliveryClaimResult> {
    return this.deliveryClaimsDoor().tryClaimDelivery(input);
  }

  async wasClaimedDelivery(
    input: DeliveryClaimInput,
  ): Promise<DeliveryClaimResult> {
    return this.deliveryClaimsDoor().wasClaimedDelivery(input);
  }

  async releaseDeliveryClaim(input: DeliveryClaimInput): Promise<void> {
    await this.deliveryClaimsDoor().releaseDeliveryClaim(input);
  }

  /** The claims door over this instance's durable claims store (#4438). */
  private deliveryClaimsDoor(): DeliveryClaimsDoor {
    return createDeliveryClaimsDoor(
      createDeliverySuppressor(
        createSqlDeliverySuppressionStore(() => this.ensureTables()),
      ),
    );
  }

  async deliverWorkflowScreenOutcome(
    outcome: ScreenerRunOutcome,
    userLogin: string,
    deliveryId?: string,
    /**
     * Issue #4280 ([One engine] #3550 S5): the engine job id for a
     * chained run — the bridge uses it as the run's chain id instead
     * of minting a fresh one, so the follow-up chain groups under
     * the engine job in Workflow Runs. Absent = the bridge mints
     * one, as before.
     */
    chainId?: string,
  ): Promise<void> {
    // A caller-supplied deterministic deliveryId lets a
    // retried deliver step converge in the outcome sink
    // instead of forking a second tracked record.
    await scheduleScreenerFollowups(undefined, undefined, 
      this.asyncJobsContext(),
      deliveryId ? { ...outcome, deliveryId } : outcome,
      userLogin,
      undefined,
      chainId,
    );
  }

  /**
   * Issue #1996 (#1972 slice 1): workflow doors for goal
   * screens. Thin PUBLIC wrappers over the goal dispatch
   * module — the same canonical seams the synchronous goal
   * path uses, so a workflow run and a direct run are
   * indistinguishable downstream. Called by
   * JobPipelineWorkflow via the shared orchestrator stub.
   */
  async recordWorkflowGoalScreenReport(
    envelope: WorkflowGoalScreenEnvelope,
    userLogin: string,
  ): Promise<string> {
    return persistWorkflowGoalScreenReport(
      undefined,
      undefined,
      { env: this.env, getOrm: () => this.getOrm() },
      envelope,
      userLogin,
    );
  }

  async deliverWorkflowGoalScreenOutcome(
    envelope: WorkflowGoalScreenEnvelope,
    userLogin: string,
    channels: ScreeningChannel[],
    emailTo?: string,
  ): Promise<void> {
    return deliverGoalScreenOutcome(
      undefined,
      undefined,
      { env: this.env, getOrm: () => this.getOrm() },
      envelope,
      userLogin,
      channels,
      emailTo,
    );
  }

  /**
   * Issue #2530: the non-deterministic mode's interpretation
   * audit door. Called by the screen dispatch seam (#6836,
   * via the shared orchestrator stub) from the ND head's
   * audit step: the prompt (the run's screenIntent), the raw
   * artifact the interpreter produced, and the deterministic
   * validator's verdict land in mas_events. Deliberately
   * built on recordAudit, NOT the swallowing audit() helper:
   * the workflow's contract is no-audit-no-execution, so a
   * failed insert must throw back into the audit step (which
   * retries, then fails the run before any shard executes).
   * The insert still funnels through the #270 single owner.
   */
  async recordWorkflowScreenInterpretationAudit(record: {
    jobId: string;
    userLogin: string;
    intent: string;
    artifact: unknown;
    validation: { ok: boolean; reasons?: string[] };
    effectiveFilters?: Record<string, unknown>;
  }): Promise<void> {
    await this.recordAudit("screener.interpretation", "orchestrator", {
      jobId: record.jobId,
      userLogin: record.userLogin,
      mode: "non-deterministic",
      intent: record.intent,
      artifact: record.artifact ?? null,
      validation: record.validation,
      ...(record.effectiveFilters ? { effectiveFilters: record.effectiveFilters } : {}),
    });
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (sendReportEmail);
  private async sendReportEmail(
    recipient: string,
    title: string,
    fileName: string,
    attachmentBase64: string,
    userLogin: string
  ): Promise<boolean> {
    return sendReportEmail(undefined, undefined, this.reportDispatchContext(), recipient, title, fileName, attachmentBase64, userLogin);
  }

  // Issue #992: extracted to ./orchestrator/reportDispatch.ts (sendReportWebhook);
  private async sendReportWebhook(
    title: string,
    query: string,
    sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>,
    userLogin: string
  ): Promise<{ success: boolean; status?: number; error?: string; notConfigured?: boolean }> {
    return sendReportWebhook(undefined, undefined, this.reportDispatchContext(), title, query, sheets, userLogin);
  }

  // Issue #992: extracted to ./orchestrator/autopilot.ts (incrementAutopilotOrdersToday);
  private async incrementAutopilotOrdersToday(): Promise<void> {
    return incrementAutopilotOrdersToday(undefined, undefined, this.autopilotContext(), OrchestratorAgent.AUTOPILOT_STATE_KEY);
  }

  // Issue #992: extracted to ./orchestrator/autopilot.ts (fetchBrokerBalanceSnapshot);
  private async fetchBrokerBalanceSnapshot(userLogin: string, requestedEnv: unknown): Promise<unknown | null> {
    return fetchBrokerBalanceSnapshot(undefined, undefined, this.autopilotContext(), userLogin, requestedEnv);
  }

  // Issue #992: extracted to ./orchestrator/autopilot.ts (openNotionalForSymbol);
  // async since #7221 — the notional reads the D1 trades home
  // through the port, scoped by the caller's session key + login.
  private async openNotionalForSymbol(symbol: string, sessionId: string, userLogin: string): Promise<number | null> {
    return openNotionalForSymbol(undefined, undefined, this.autopilotContext(), symbol, sessionId, userLogin);
  }

  // Issue #992: extracted to ./orchestrator/autopilot.ts (evaluateAndRecordAutopilotVerdict);
  private async evaluateAndRecordAutopilotVerdict(params: {
    userLogin: string;
    requestedEnv: unknown;
    sessionId: string;
    intent: OrderIntent;
    draftId?: string | null;
    dryRun?: boolean;
    /** Issue #5100 (F3 of #5094): the validated binding resolution,
     *  recorded on the verdict. (The resolved context, not just the
     *  tuple — the verdict also carries the binding scope + source.) */
    binding?: ExecutionAccountContext;
  }): Promise<{ verdict: PolicyVerdict; attestation: PolicyVerdictAttestation }> {
    return evaluateAndRecordAutopilotVerdict(undefined, undefined, this.autopilotContext(), OrchestratorAgent.AUTOPILOT_STATE_KEY, params);
  }

  private recordMessage(role: "user" | "assistant" | "system", content: string, agent: AgentName | "orchestrator") {
    try {
      const sql = this.ensureTables();
      // Issue #2359 (#1976 step 4d): the write serves through
      // the step-3a message port (the table's port home)
      // instead of the raw INSERT it replaces — same row,
      // same insert-or-throw conflict policy, same swallow.
      createOrmPorts(sql).messages.create({
        id: crypto.randomUUID(),
        sessionId: this.sessionKey(),
        role,
        content: content.slice(0, 30000),
        agent,
        createdAt: new Date().toISOString(),
      });
    } catch {
      // Don't fail execution if record insertion fails
    }
  }

  // Issue #992: extracted to ./orchestrator/chatTurnHelpers.ts (extractMessageText);
  private extractMessageText(message: unknown): string {
    return extractMessageText(message);
  }

  /**
   * Issue #686 (Think migration step 4 — CUTOVER): the turn stash.
   * portBeforeTurn creates it for every turn — for facet turns from
   * the port hooks' context, for direct and submitted turns by
   * deriving it from the session (deriveTurn). portOnChatResponse
   * consumes it. One in-flight chat turn per DO instance is the
   * live semantic — the AIChatAgent base serialized turns the same
   * way. Issue #1738: the stash is in-memory only; there is no
   * durable turn sealing on eviction (see ADR 0005). Issue #2566:
   * the SUBMISSION is now durable even though the stash is not —
   * a persisted submission that outlives the instance re-executes
   * on a fresh one and re-derives the stash then (ADR 0024).
   */
  private pendingTurn?: {
    userText: string;
    userLogin: string;
    sourceTab?: string;
    isAutoOptionsResearchRequest: boolean;
    recentTurns: Array<{ role?: string; content: string }>;
    /** HTTP re-send of the history tail: the user mas_messages
     * record already exists, so beforeTurn must not write it again. */
    suppressUserRecord?: boolean;
    route?: RouteDecision;
    requestId: string;
    /**
     * Issue #2428 (Agent Mesh S17): the turn's mesh traceparent,
     * minted lazily by turnTraceparent() on first read so every
     * consumer of the turn (tools, doors, the NLQ screen port)
     * shares ONE trace. Absent until first read — a turn nobody
     * traces mints nothing.
     */
    traceparent?: string;
    /** Issue #2428: the turn hop for this trace has been recorded. */
    traceHopRecorded?: boolean;
  };

  /**
   * Issue #2566: route outcomes of driver-submitted turns, keyed by
   * the turn request id the driver stamps into the user message's
   * metadata (portBeforeTurn adopts the id and records the route
   * here when the submitted turn executes; the wait half of the
   * driver reads it back once the submission settles). Bounded by
   * the capture site (FIFO at 64 — submissions are user-paced and
   * each entry is one small route record).
   */
  private submittedTurnRoutes = new Map<string, RouteDecision>();

  /** Issue #2566: the driver's in-flight submission, so a memory
   *  reset (abortAllRequests) can cancel it in the SDK queue the
   *  same way the epoch gates the facet drive. */
  private activeSubmittedTurn?: { submissionId: string; epoch: number };

  /** Actor configuration: the constructed model arm (step-2 decision). */
  getModel() {
    return getWorkersAIModel(this.env);
  }

  /**
   * Actor configuration: the fallback system prompt for turns that
   * reach inference without beforeTurn instructions — the shared
   * builder with a neutral route, mirroring the live prompt's shape.
   */
  getSystemPrompt(): string {
    return withFinalReplyContract(buildOrchestratorSystemPrompt({
      route: { agent: "orchestrator", confidence: 1, reason: "Direct chat turn" },
      memoryContext: "",
      vectorContext: "",
      optionsResearchContext: "",
      isAutoOptionsResearchRequest: false,
    }));
  }

  /** Actor configuration: the live per-turn tool factory (#312 single owner). */
  getTools(): ToolSet {
    return this.createTurnTools(crypto.randomUUID());
  }

  // Issue #992: extracted to ./orchestrator/chatTurnHelpers.ts (createTurnTools);
  private createTurnTools(requestId: string): ToolSet {
    return createTurnTools(undefined, undefined, this.chatTurnHelpersContext(), requestId);
  }

  /**
   * Actor configuration: the session-memory context block (top-8
   * mas_memory facts). Under the actor turn runner (#1738) nothing
   * merged it; under PortThink (#1952) Think resolves it into
   * every turn again — the same facts assembleGrounding already
   * inlines into the prompt, so the block is live but redundant,
   * not new content. The method stays as the block's resolver
   * (pinned by the actor-cutover suite).
   */
  configureContext() {
    return [
      {
        label: "session-memory",
        description: "Persistent session facts recorded by earlier turns (mas_memory).",
        resolve: async () => {
          const sql = this.ensureTables();
          // Issue #2359 (#1976 step 4d): the read serves through
          // the step-3a memory port's listRecent (the identical
          // newest-first, limit-8 projection) instead of raw SQL.
          const rows = createOrmPorts(sql).memory.listRecent(8);
          if (rows.length === 0) return null;
          return rows.map((m) => `- ${m.key}: "${m.value}"`).join("\n");
        },
      },
      { label: "final-reply-contract", description: "Standing final-reply completeness contract (#5899).", resolve: async () => FINAL_REPLY_CONTRACT },
    ];
  }

  // Issue #992: extracted to ./orchestrator/chatTurnHelpers.ts (deriveTurn);
  private async deriveTurn(ctx: TurnContext): Promise<{
    userText: string;
    userLogin: string;
    sourceTab?: string;
    isAutoOptionsResearchRequest: boolean;
    recentTurns: Array<{ role?: string; content: string }>;
  }> {
    return deriveTurn(undefined, undefined, this.chatTurnHelpersContext(), undefined, ctx);
  }

  // Issue #992: extracted to ./orchestrator/chatTurnHelpers.ts (assembleGrounding);
  private async assembleGrounding(userText: string): Promise<{ memoryContext: string; vectorContext: string }> {
    return assembleGrounding(undefined, undefined, this.chatTurnHelpersContext(), userText);
  }

  /**
   * Issue #686: actor turn lifecycle — runs before every chat turn,
   * whatever entry point drove it. Carries the duties the
   * AIChatAgent-era onChatMessage + runAgenticChatTurn split between
   * them: Judge routing (+ route.decided audit), the session-hygiene
   * purge of empty assistant messages, the user mas_messages record
   * (single writer for both entry points; suppressed only for an
   * HTTP re-send whose record already exists), the auto-research
   * NLQ pre-dispatch, grounding, and the per-turn TurnConfig (shared
   * prompt builder; tools suppressed on auto-research turns via
   * activeTools: [] — TurnConfig.tools is additive-only).
   * Issue #1952: port* name — PortThink owns the Think-signature
   * beforeTurn; this domain method is what the port hooks call.
   */
  async portBeforeTurn(ctx: TurnContext): Promise<TurnConfig | void> {
    this.ensureTables();
    // Issue #2566: a driver-submitted turn arrives with no stash —
    // the stash is derived from the session, and the correlation
    // the driver stamped into the user message's metadata (its
    // turnRequestId, and the re-send record suppression) is adopted
    // so the driver can collect this turn's route outcome after
    // the submission settles.
    const derivedHere = !this.pendingTurn;
    const turn: NonNullable<typeof this.pendingTurn> = this.pendingTurn ?? {
      ...(await this.deriveTurn(ctx)),
      requestId: crypto.randomUUID(),
    };
    this.pendingTurn = turn;
    let submittedTurn = false;
    if (derivedHere) {
      try {
        const session = await this.getPortMessages();
        const lastUser = [...session].reverse().find((m: any) => m?.role === "user");
        const meta = ((lastUser as any)?.metadata ?? {}) as {
          turnRequestId?: unknown;
          suppressUserRecord?: unknown;
          recentTurns?: unknown;
          autoOptionsResearch?: unknown;
        };
        if (typeof meta.turnRequestId === "string" && meta.turnRequestId) {
          turn.requestId = meta.turnRequestId;
          submittedTurn = true;
          if (meta.suppressUserRecord === true) turn.suppressUserRecord = true;
          // Caller-carried turn inputs the facet drive received
          // directly (issue #2566): the Judge's recent-turns
          // context and the caller's auto-research determination,
          // adopted over the session derivation when present.
          if (Array.isArray(meta.recentTurns)) {
            turn.recentTurns = meta.recentTurns as Array<{ role?: string; content: string }>;
          }
          if (meta.autoOptionsResearch === true) turn.isAutoOptionsResearchRequest = true;
        }
      } catch {
        // Best-effort correlation only; the turn proceeds unadopted.
      }
    }
    const { userText, userLogin, isAutoOptionsResearchRequest, sourceTab } = turn;

    // Session hygiene: delete empty assistant messages left behind
    // by interrupted turns (the messages the live turn used to
    // filter out of its model input); activity entries are kept.
    try {
      const uiMessages = await this.getPortMessages();
      const staleIds = uiMessages
        .filter((m: any) => {
          if (!m || m.role !== "assistant" || m.metadata?.activity) return false;
          const parts = Array.isArray(m.parts) ? m.parts : [];
          const hasText = parts.some((p: any) => p && p.type === "text" && typeof p.text === "string" && p.text.trim());
          const hasTool = parts.some((p: any) => p && p.type !== "text");
          return !hasText && !hasTool;
        })
        .map((m: any) => m.id as string);
      if (staleIds.length > 0) await this.getActorSession().deleteMessages(staleIds);
    } catch {
      // Best-effort hygiene; never break the turn.
    }

    const judge = new LLMJudge(this.env);
    const route = isAutoOptionsResearchRequest
      ? {
        agent: "trading" as const,
        confidence: 1,
        reason: "Source-tagged Auto Options Research request; executing its options NLQ workflow directly",
        needsConfirmation: false,
      }
      : await judge.route(userText, turn.recentTurns);
    turn.route = route;
    this.audit("route.decided", "judge", {
      route: route.agent,
      confidence: route.confidence,
      reason: route.reason,
      needsConfirmation: route.needsConfirmation,
    });
    if (submittedTurn) {
      // Issue #2566: record the route for the waiting driver (the
      // submission settles independently of this hook). FIFO-bound
      // at 64: a driver that never collects (instance replaced
      // mid-wait) must not grow the map without limit.
      this.submittedTurnRoutes.set(turn.requestId, route);
      while (this.submittedTurnRoutes.size > 64) {
        const oldest = this.submittedTurnRoutes.keys().next().value;
        if (oldest === undefined) break;
        this.submittedTurnRoutes.delete(oldest);
      }
    }

    if (userText && !turn.suppressUserRecord) {
      this.recordMessage("user", userText, "orchestrator");
    }

    let optionsResearchContext = "";
    if (isAutoOptionsResearchRequest) {
      try {
        const job = await this.submitAsyncJob({
          capability: "nlq.execute",
          payload: { query: userText, userLogin },
        });
        optionsResearchContext = [
          "AUTO_OPTIONS_RESEARCH_JOB_SUBMITTED:",
          JSON.stringify({
            query: userText,
            ...job,
          }),
        ].join("\n");
        this.audit("options_research.chat_query_executed", "nlq", {
          query: userText,
          sourceTab: sourceTab,
          jobId: job.jobId,
          status: job.status,
        });
      } catch (error) {
        optionsResearchContext = [
          "AUTO_OPTIONS_RESEARCH_EXECUTION_ERROR:",
          error instanceof Error ? error.message : "The Auto Options Research workflow failed.",
        ].join("\n");
        this.audit("options_research.chat_query_failed", "nlq", {
          query: userText,
          sourceTab: sourceTab,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Issue #4515 (BizCopilot slice 1): the BizCopilot tenant
    // branch — the auto-options-research branch's shape. The
    // branch lives in src/services/bizCopilotTenants.ts (the
    // orchestrator stays within its #992 size budget); the
    // deterministic outcome below is narrated by the model.
    const bizCopilotTenantContext = await runBizCopilotTenantBranch({ sourceTab, userText, env: this.env, userLogin,
      audit: (type, payload) => this.audit(type, "orchestrator", payload) });

    // Issue #4516 (BizCopilot slice 2): the account branch, same shape as the tenant branch above (see src/services/bizCopilotAccounts.ts).
    const bizCopilotAccountContext = await runBizCopilotAccountBranch({ sourceTab, userText, env: this.env, userLogin,
      getOrm: () => this.getOrm(), audit: (type, payload) => this.audit(type, "orchestrator", payload) });

    // Issue #4517 (BizCopilot slice 3): the channel branch, same shape as the branches above (see src/services/bizCopilotChannels.ts).
    const bizCopilotChannelContext = await runBizCopilotChannelBranch({ sourceTab, userText, env: this.env, userLogin,
      audit: (type, payload) => this.audit(type, "orchestrator", payload) });

    const { memoryContext, vectorContext } = await this.assembleGrounding(userText);
    // #2488/#2496: the CHAT_NLQ_MODE gate at the Think layer. The
    // discovered catalog arrives through Think's auto-merge and
    // TurnConfig.tools is additive-only, so while the switch
    // resolves off the gate restricts the turn via activeTools
    // (every merged tool except tool_openaimp_execute_nlq). The
    // auto-research suppression below still wins outright.
    const nlqGate: Partial<ChatNlqTurnGateResult> = isAutoOptionsResearchRequest
      ? {}
      : chatNlqTurnGate({
          toolNames: Object.keys(ctx.tools ?? {}),
          context: {
            env: this.env,
            // Issue #3741: the turn's identity + this instance's
            // settings reader, so the chat/NLQ choice resolves
            // per agent class and copilot registration through
            // the one resolver (stored layer included). With
            // nothing stored — production today — the resolution
            // is the pre-#3741 env chain exactly.
            // #7577 (named exception): the NLQ gate reads
            // chat_nlq_mode, a family outside the copilot scope —
            // it stays on the DO store until its own slice.
            className: "OrchestratorAgent",
            registrationId: copilotRegistrationForSourceTab(sourceTab),
            readSettingRaw: (key) => this.readSettingRaw(key),
          },
          audit: (type, payload) => this.audit(type, "orchestrator", payload),
        });
    // Issue #3721 (Capability S4): the Stock Copilot's mcp-client
    // activation. The discovered set is in the turn by #2496's
    // merge (nothing to include or exclude here); the activation —
    // the stock registration's declaration, read through the #3489
    // class manifest against this deployment's env — is what
    // steers a stock turn to the copilot's own discovered
    // commands. A stock turn whose activation is withdrawn (the
    // manifest's externalized override) is audited, never
    // silently unsteered.
    const stockMcpActivation = computeStockCopilotMcpActivation({
      sourceTab,
      env: this.env as unknown as Record<string, unknown>,
    });
    if (sourceTab === STOCK_COPILOT_SOURCE_TAB && !stockMcpActivation.active) {
      this.audit("stock_copilot.mcp_client_inactive", "orchestrator", {
        state: stockMcpActivation.state,
      });
    }
    // #7577: the chat-execution mode resolves from D1 (SupraSet), scoped
    // to the turn's login.
    const chatExecSetting = await this.readSettingRawD1(
      "stock_copilot:chat_execution_mode",
      userLogin,
    );
    const apState = await this.getAutopilotState();
    const copilotExecutionMode: "autonomous" | "hitl" =
      chatExecSetting === "autonomous" || (chatExecSetting !== "hitl" && apState.running && !apState.killSwitch)
        ? "autonomous"
        : "hitl";
    // Issue #3839: the copilot's steering follows the ACTIVE broker/mode
    // from the tenant selection, not a hardcoded broker. An unresolved or
    // unsupported selection leaves the capability absent; the default
    // Alpaca steering and the cycle's own refusal handle it.
    // Issue #5100 (F3 of #5094): the turn's bound account, resolved for
    // the stock AND options copilot registrations — this hook is the
    // single turn entry, whatever drove the turn. The selection resolves
    // once here and feeds both the stock capability (stock turns only)
    // and the prompt's activeBinding (both paths — the stock builder
    // and the generic builder render the same binding line from the
    // one input field). General and BizCopilot turns carry no binding:
    // activeBinding stays undefined and the prompt is byte-identical.
    // The resolution is audited once per turn (copilot.turn_binding_
    // resolved); a coded refusal audits the minimal unset context +
    // the code, so the turn still answers read-only but never issues
    // an order tool call. A store failure leaves activeBinding null
    // (the order guards in §5.2 refuse independently) and audits
    // nothing — the turn itself must never break on a binding read.
    const copilotRegistration = copilotRegistrationForSourceTab(sourceTab);
    let stockCopilotCapability: StockCopilotPromptCapability | undefined;
    let activeBinding: AccountBindingTuple | null | undefined;
    if (copilotRegistration === "stock" || copilotRegistration === "options") {
      const copilotSelection = await resolveCopilotTradingSelection({
        env: this.env,
        readSettingRaw: (key) => this.readSettingRawD1(key, userLogin),
      });
      if (
        stockMcpActivation.active &&
        copilotSelection.resolved &&
        isCopilotBroker(copilotSelection.selection.brokerId)
      ) {
        const capability = brokerCopilotCapability(copilotSelection.selection.brokerId);
        stockCopilotCapability = {
          brokerId: copilotSelection.selection.brokerId,
          brokerLabel: BROKER_CATALOG[copilotSelection.selection.brokerId].label,
          mode: copilotSelection.selection.mode,
          environment: copilotSelection.selection.environment,
          tools: capability.tools,
          bracketOrders: capability.bracketOrders,
          percentBrackets: capability.percentBrackets,
        };
      }
      if (copilotSelection.resolved) {
        const accountType = copilotRegistration === "options" ? "options" : "stock";
        try {
          const bindingRes = await resolveValidatedExecutionAccountContext(this.env, userLogin, {
            broker: copilotSelection.selection.brokerId,
            mode: copilotSelection.selection.mode,
            accountType,
            scope: "copilot",
          });
          if (bindingRes.ok) {
            activeBinding = bindingRes.context.tuple;
            this.audit("copilot.turn_binding_resolved", "orchestrator", {
              ...accountBindingAuditFields(bindingRes.context),
              accountId: bindingRes.context.accountId ? maskAccountId(bindingRes.context.accountId) : null,
            });
          } else {
            activeBinding = null;
            this.audit("copilot.turn_binding_resolved", "orchestrator", {
              ...accountBindingAuditFields({
                broker: copilotSelection.selection.brokerId,
                mode: copilotSelection.selection.mode,
                accountType,
                scope: "copilot",
                resolvedFromScope: null,
                source: "unset",
                tuple: {
                  broker: copilotSelection.selection.brokerId,
                  mode: copilotSelection.selection.mode,
                  accountType,
                  accountId: "",
                },
              }),
              code: bindingRes.code,
            });
          }
        } catch {
          activeBinding = null;
        }
      } else {
        activeBinding = null;
      }
    }
    return {
      instructions: buildOrchestratorSystemPrompt({
        route,
        memoryContext,
        vectorContext,
        optionsResearchContext,
        isAutoOptionsResearchRequest,
        stockCopilotMcpActive: stockMcpActivation.active,
        stockCopilotCapability,
        // Issue #5100 (F3 of #5094): the turn's bound account (stock
        // and options registrations; undefined elsewhere).
        activeBinding,
        // #3727: the steering follows the SAME value the gate
        // resolved for this turn (nlqGate.mode) — no second read
        // of CHAT_NLQ_MODE. The auto-research branch never runs
        // the gate; its steering stays the flagged-off default.
        chatNlqEnabled: nlqGate.mode === "on",
        copilotExecutionMode,
        // Issue #4515: the BizCopilot tenant outcome, when the
        // branch executed — the model narrates it, nothing else.
        bizCopilotTenantContext,
        // Issue #4516: the BizCopilot account outcome — the model narrates it, nothing else.
        bizCopilotAccountContext,
        // Issue #4517: the BizCopilot channel outcome — the model narrates it, nothing else.
        bizCopilotChannelContext,
      }),
      maxSteps: this.maxSteps,
      ...(isAutoOptionsResearchRequest || bizCopilotTenantContext || bizCopilotAccountContext || bizCopilotChannelContext
        ? { activeTools: [] as string[] }
        : nlqGate.activeTools
          ? { activeTools: nlqGate.activeTools }
          : {}),
    };
  }

  /**
   * Issue #686: actor turn lifecycle — fires after a chat turn completes
   * (any entry point) once the assistant message is persisted.
   * Applies the live streamText onFinish side-effects: the assistant
   * mas_messages record (route.agent attribution), judge.evaluate →
   * response.evaluated audit, and best-effort VectorMemory remember.
   * Consumes the turn stash.
   * Issue #1952: port* name — PortThink owns the Think-signature
   * onChatResponse (record-only during facet turns); this domain
   * method is what the port hooks call after the append.
   */
  async portOnChatResponse(result: ChatResponseResult): Promise<void> {
    const turn = this.pendingTurn;
    this.pendingTurn = undefined;
    if (!turn || result.status === "error" || !result.message) return;
    auditReplyCompleteness(result.message, turn, (t, a, p) => this.audit(t, a, p));
    const text = this.extractMessageText(result.message);
    if (!text || !turn.route) return;
    const route = turn.route;
    this.recordMessage("assistant", text, route.agent);
    const judge = new LLMJudge(this.env);
    const quality = await judge.evaluate({ question: turn.userText, answer: text, agent: route.agent });
    // #5058: the evaluation record + a low score's `judge` learning, one call.
    recordTurnEvaluation({
      env: this.env,
      sql: this.ctx.storage.sql,
      quality,
      agent: route.agent,
      requestId: turn.requestId,
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    });
    await rememberTurnOutcome(this.env, {
      requestId: turn.requestId,
      operation: `chat:${route.agent}`,
      summary: `Q: ${turn.userText.slice(0, 300)}\nA: ${text.slice(0, 500)}`,
      success: quality.safe !== false && quality.grounded !== false,
    });

    // #5060: the daily memory bridge (durable fact → learning → vector recall).
    await runDailyMemoryConsolidation({ env: this.env, sql: this.ctx.storage.sql, memory: createOrmPorts(this.ctx.storage.sql).memory });
  }

  /**
   * Issue #686: actor turn lifecycle — a chat turn that fails terminally
   * surfaces the aspect format the AIChatAgent-era UI stream's
   * onError produced ([code] title: message + remediation steps),
   * after logging the same aspect event that handler recorded.
   * Issue #1952: port* name and synchronous by design — Think calls
   * its error hook without awaiting it, so only a sync hook controls
   * the error text; PortThink owns the Think-signature name.
   */
  portOnChatError(error: unknown): string {
    const aspect = resolveErrorAspect(error);
    logAspectEvent({
      aspect: "ChatStream",
      operationName: "uiStreamError",
      code: aspect.code,
      level: "error",
      error: aspect.message,
      audit: (e, _c, p) => this.audit(e, "orchestrator", p),
    });
    return `[${aspect.code}] ${aspect.title}: ${aspect.message}\n\nRemediation:\n${aspect.resolutionSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
  }

  /**
   * Issue #312: the single-owner agentic chat turn. Judge routing, sub-agent
   * tools, memory/vector grounding, and the model call live here and only here.
   * POST /api/chat awaits the final text via this driver. Never duplicate
   * this pipeline. Issue #1952: the HTTP driver is the supported chat
   * entry (no in-repo client uses Think's native WebSocket transport).
   * Issue #686: the driver runs the turn through the Think turn facet
   * and returns the adapter shape the routes expect, {result,
   * route}. The user message enters the session through the factory
   * input (delta-by-id), so an HTTP re-send of the history tail does
   * not duplicate it.
   * Issue #2566: the driver now SUBMITS the turn through Think's
   * durable submission queue instead of driving the facet in wait
   * mode (see ./orchestrator/durableTurnSubmission.ts and ADR
   * 0024); the {result, route} shape is unchanged. The executed
   * turn derives its inputs from the session (deriveTurn — the
   * direct-turn derivation), and the inputs the facet drive
   * received directly from the caller — identity, source tab, the
   * Judge's recent-turns context, the auto-research flag — ride
   * the submitted message's metadata and are adopted by
   * portBeforeTurn, so no caller input is lost in the move.
   */
  private async runAgenticChatTurn(opts: {
    userText: string;
    recentTurns: Array<{ role?: string; content: string }>;
    userLogin: string;
    isAutoOptionsResearchRequest: boolean;
    /** WS chat only: the originating UI tab, for options-research audit context. */
    sourceTab?: string;
    /** Issue #2566: explicit idempotency key for the submission —
     *  a re-submission with the same key collects the original
     *  submission's outcome instead of executing a second turn. */
    submissionKey?: string;
  }) {
    const handle = await this.submitChatTurn(opts);
    return this.awaitChatTurnSubmission(handle);
  }

  // Issue #2566: extracted to ./orchestrator/durableTurnSubmission.ts
  // (submitChatTurn) — the submit half of the driver above: the user
  // message lands in the canonical port transcript and the turn in
  // Think's durable submission queue, so a submitted turn survives
  // an instance restart and completes afterwards (ADR 0024).
  private async submitChatTurn(opts: {
    userText: string;
    recentTurns?: Array<{ role?: string; content: string }>;
    userLogin: string;
    isAutoOptionsResearchRequest?: boolean;
    sourceTab?: string;
    submissionKey?: string;
  }): Promise<SubmittedTurnHandle> {
    return submitChatTurn(undefined, undefined, this.durableTurnContext(), opts);
  }

  // Issue #2566: extracted to ./orchestrator/durableTurnSubmission.ts
  // (awaitChatTurnSubmission) — the wait half: block on the durable
  // submission until it settles, then shape the {result, route} the
  // routes have always returned from this driver.
  private async awaitChatTurnSubmission(handle: SubmittedTurnHandle) {
    return awaitChatTurnSubmission(undefined, undefined, this.durableTurnContext(), handle);
  }

  /** Issue #2566: the this-bound context for the durable-turn
   *  submission helpers (src/agents/orchestrator/
   *  durableTurnSubmission.ts). Session/identity ownership stays
   *  with the class; the builder only binds its own members — note
   *  getMessages binds Think's own session (where a submitted turn
   *  persists its reply), while the port transcript stays canonical
   *  for reads through getPortMessages. */
  private durableTurnContext(): DurableTurnDeps {
    return {
      getPortMessages: () => this.getPortMessages(),
      addPortMessages: (messages) => this.addPortMessages(messages),
      extractMessageText: (message) => this.extractMessageText(message),
      submitMessages: (messages, options) =>
        this.submitMessages(messages as any, options as any),
      waitForSubmission: (submissionId) => this.waitForSubmission(submissionId),
      inspectSubmission: (submissionId) => this.inspectSubmission(submissionId),
      getThinkMessages: async () => (await this.getMessages()) as unknown[],
      turnEpoch: () => this.turnEpoch,
      submittedTurnRoutes: this.submittedTurnRoutes,
      markSubmittedTurnActive: (active) => {
        this.activeSubmittedTurn = active;
      },
      markSubmittedTurnSettled: (submissionId) => {
        if (this.activeSubmittedTurn?.submissionId === submissionId) {
          this.activeSubmittedTurn = undefined;
        }
      },
    };
  }

  /** Issue #669: the this-bound context for the shared fallback
   * (src/agents/chatErrorFallback.ts), so the Think shadow builds the
   * identical degraded answer from the same implementation.
   * Issue #686: the shadow is gone; the context now serves the
   * production class alone. */
  private async chatErrorFallbackContext(): Promise<ChatErrorFallbackDeps> {
    return {
      env: this.env,
      orm: this.getOrm(),
      audit: (type, payload) => this.audit(type, "orchestrator", payload),
      scanRunStore: (await buildOptionsDiscoveryPorts(this.env, { sql: this.ctx.storage.sql, storage: this.ctx.storage })).scanRuns,
      profileStore: (await buildOptionsDiscoveryPorts(this.env, { sql: this.ctx.storage.sql, storage: this.ctx.storage })).strategyProfiles,
      schedulingPort: this.nlqSchedulingPort(),
      // Issue #3122 — NLQ schedule actions in the chat fallback route
      // through the agent schedule capability.
      agentScheduleCapability: createAgentScheduleExecutorDepsForDo(
        this.env,
        this.ctx.storage.sql,
        (type, payload) => this.audit(type, "orchestrator", payload),
        {
          sdk: nlqPortToAgentSdkAdapter(
            this.nlqSchedulingPort(),
            // Issue #3122 (store integration, #3123): the armed alarm is
            // adopted into the unified store (record id = alarm id).
            createD1UnifiedSchedulePorts({ d1: this.env.AGENT_DB }).unifiedSchedules,
            {
              // Issue #6503 — the start-paused control, resolved here so
              // a schedule created through chat/NLQ starts active when
              // the control is off (resume arms it through the NLQ
              // port's alarms).
              startPaused: resolveEffectiveScheduleStartPaused(this.ctx.storage.sql, this.env).paused,
              // Issue #6722 — the paused-trigger switch, resolved here
              // so a paused record can be triggered through chat/NLQ
              // when the switch is on (default OFF keeps the 409).
              allowPausedTrigger:
                resolveEffectiveSchedulePausedTriggerEnabled(this.ctx.storage.sql, this.env).enabled,
              alarms: nlqPortToScheduleAlarms(this.nlqSchedulingPort(), () =>
                resolveEffectiveScheduleFloor(this.ctx.storage.sql, this.env).seconds,
              ),
            },
          ),
        },
      ),
      stockScreenPort: this.nlqStockScreenPort(),
    };
  }

  /**
   * Issue #312: shared degraded-answer builder for chat turns. Runs the
   * deterministic NLQ fallback and returns the same diagnostic text the
   * WebSocket chat streams; POST /api/chat returns it as JSON instead.
   * Issue #669: the implementation lives in ./chatErrorFallback,
   * shared with the Think shadow; this method only binds the context.
   */
  private async buildChatErrorFallback(
    streamErr: unknown,
    userText: string,
    userLogin: string
  ): Promise<string> {
    return buildChatErrorFallback(undefined, undefined, await this.chatErrorFallbackContext(), this.sessionKey(), streamErr, userText, userLogin);
  }

  async onRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    this.ensureTables();

    // Scheduled callbacks have no request headers. Remember the authenticated
    // owner/environment on every authenticated app request, not only the
    // schedules panel, so all existing cron records gain the right context.
    const userLogin = request.headers.get("x-user-login") || "";
    const rawEnvironment = (request.headers.get("x-environment") || "").toLowerCase();
    const storage = this.ctx?.storage;
    if (isLoginShaped(userLogin) && storage && typeof storage.put === "function") {
      const previous = await this.getScreenerExecutionContext();
      const context: ScreenerExecutionContext = {
        userLogin,
        environment: rawEnvironment === "paper" || rawEnvironment === "live"
          ? rawEnvironment
          : previous?.environment,
      };
      await storage.put(SCREENER_EXECUTION_CONTEXT_KEY, context);
      try {
        await this.migrateLegacyScreenSchedules(context);
      } catch (scheduleError) {
        // Authentication-context persistence must not make unrelated API
        // routes fail if Durable Object schedule registration is unavailable.
        structuredLog.warn("orchestrator.authenticated_baseline_schedule_reconcile_failed", {
          message: "[OrchestratorAgent] Could not reconcile authenticated baseline schedules:",
          error: scheduleError instanceof Error ? scheduleError.message : String(scheduleError),
        });
      }
      // Issue #3899 (RC1): the Think task declaration reads this
      // stored context, and its first evaluation (cold start) always
      // predates it — re-reconcile exactly when the stored context
      // changed, so the first authenticated request arms the
      // `stock-copilot-paper-cycle` task instead of waiting for a
      // cold start that may never come. Best-effort (see
      // reconcileCopilotScheduledTasks): the reconcile never fails
      // the request.
      const contextChanged =
        previous?.userLogin !== context.userLogin ||
        previous?.environment !== context.environment;
      if (contextChanged) {
        await this.reconcileCopilotScheduledTasks();
      }
    }

    // Phase 4 (#6714) — the DO route shell resolves the composed pair
    // (ExecutionContext + UniversalEnvContext) once per request, in
    // observe mode: a resolved pair is carried on the request for the
    // route handlers; an absent/denied pair leaves the request
    // exactly as today (the routes keep working off the
    // ScreenerExecutionContext). Best-effort — the establishment
    // never fails the request. In enforce mode a denial refuses
    // before routing, the same staging as the API/MCP boundaries.
    try {
      const { refusal } = await establishDoRoutePlatformContext(request, this.env, {
        sessionKey: () => this.sessionKey(),
      });
      if (refusal) return refusal;
    } catch (establishError) {
      // The establishment is best-effort at this shell: a store or
      // resolver outage must not make unrelated DO routes fail.
      structuredLog.warn("orchestrator.do_route_platform_context_failed", {
        message: "[OrchestratorAgent] Could not resolve the DO route platform context:",
        error: establishError instanceof Error ? establishError.message : String(establishError),
      });
    }

    if (/(?:^|\/api)\/jobs$/.test(path) && request.method === "GET") {
      const jobs = (await this.listAsyncJobs(Number(url.searchParams.get("limit")) || 50)).map((job) => {
        const { result: _result, ...summary } = job;
        return summary;
      });
      // #1724: JOB_LIST_ENVELOPE over the list envelope only (run =
      // `?envelope=`, session/user = scoped carriers, env = Worker
      // var, builtin = REST legacy "nocount"). List rows stay
      // result-stripped in both modes; the single-job full record is
      // untouched. An invalid winning value fails closed to nocount,
      // logged + audited as jobs.config_error.
      const resolvedEnvelope = resolveJobListEnvelope(
        levelsForJobListEnvelope(
          this.scopedJobListModes,
          url.searchParams.get("envelope"),
          (this.env as unknown as Record<string, unknown> | undefined)?.[JOB_LIST_ENVELOPE_SWITCH]
        ),
        "nocount"
      );
      if (resolvedEnvelope.invalid) {
        structuredLog.error("orchestrator.jobs_list_envelope_invalid", {
          message: `[jobs] invalid ${JOB_LIST_ENVELOPE_SWITCH} value ${JSON.stringify(resolvedEnvelope.raw)} — failing closed to "nocount"`,
          setting: JOB_LIST_ENVELOPE_SWITCH,
          rawValue: resolvedEnvelope.raw,
        });
        this.audit(jobsConfigErrorEvent(), "orchestrator", {
          setting: JOB_LIST_ENVELOPE_SWITCH,
          value: resolvedEnvelope.raw ?? "",
          resolved: "nocount",
        });
      }
      return Response.json(applyJobListEnvelope(jobs, resolvedEnvelope.mode));
    }

    // Issue #4361 — the stage read: the whole-job roll-up and one sub-job.
    // Both read the engine's own status view through the ScheduledAgent
    // door (one stage source); a missing job refuses by name, a door
    // outage is a 503 rather than a pretend 404.
    // Issue #4366 — the definition catalogue and the define half of the
    // UX flow. The schedule half is the existing POST /api/schedules with
    // the runPipelineJobSchedule callback.
    const definitionsRoute = await handleJobDefinitionsRoutes(undefined, undefined, {
      defineJobFromSpec: (specId, jobId, params, overrides) =>
        definePipelineJobFromSpecViaDoor(
          this.env,
          request.headers.get("x-user-login"),
          specId,
          jobId,
          params,
          overrides,
        ),
    }, request, url, path);
    if (definitionsRoute) return definitionsRoute;

    const statusRoute = await handleJobStatusRoutes(undefined, undefined, jobStatusRouteContext(this.env, request), request, url, path);
    if (statusRoute) return statusRoute;

    const jobMatch = path.match(/(?:^|\/api)\/jobs\/((?:job(?::|%3A))?[0-9a-f-]{36})$/i);
    if (jobMatch && request.method === "GET") {
      const job = await this.getAsyncJob(decodeURIComponent(jobMatch[1]));
      return job
        ? Response.json(job)
        : Response.json({ error: "Async job not found." }, { status: 404 });
    }

    // Consolidation C3 (#1277): per-stage retry — resubmit a failed
    // job (e.g. a chain's failed deliver stage) from its recorded
    // payload; upstream stages are never re-executed.
    // Issue #4416: chain-level bulk retry — every failed shard of the chain in
    // one action, the retried rows keeping the chain identity for the advance
    // hook. Completed shards are counted, never re-executed.
    const jobChainRetryMatch = path.match(/(?:^|\/api)\/job-chains\/([^/]+)\/retry$/i);
    if (jobChainRetryMatch && request.method === "POST") {
      try {
        const result = await this.retryChainJobs(decodeURIComponent(jobChainRetryMatch[1]));
        return Response.json({ success: true, ...result });
      } catch (err: any) {
        return Response.json(
          { success: false, error: err?.message || "Chain retry failed." },
          { status: 500 },
        );
      }
    }

    const jobRetryMatch = path.match(/(?:^|\/api)\/jobs\/((?:job(?::|%3A))?[0-9a-f-]{36})\/retry$/i);
    if (jobRetryMatch && request.method === "POST") {
      try {
        const retried = await this.retryAsyncJob(decodeURIComponent(jobRetryMatch[1]));
        return Response.json({ success: true, ...retried });
      } catch (err: any) {
        const message = err?.message || "Retry failed.";
        const status = /not found/i.test(message) ? 404 : /already retried|Only a failed/i.test(message) ? 409 : 500;
        return Response.json({ success: false, error: message }, { status });
      }
    }

    if (/(?:^|\/api)\/chat-activity$/.test(path) && request.method === "POST") {
      return this.logChatActivity(request);
    }

    if (path.endsWith("/scheduled-job-outcome") && request.method === "POST") // #2037: dispatch-failure records land here (background-gated in handler).
      return handleScheduledJobOutcomeRoute(undefined, undefined, { audit: (type, agent, payload) => this.audit(type, agent as "orchestrator", payload), getOrm: () => this.getOrm(), env: this.env as unknown as Record<string, unknown> }, request);

    // Issue #2457: cross-tenant admin queue actions run synchronously
    // through routeRequest, before the queue decision below. The
    // generic /api/ forwarder marks these queue-eligible and "admin"
    // is not an immediate prefix, so without this branch a
    // preview-confirm-verify admin call would queue as an async job
    // and return 202 instead of its result. Same early-branch pattern
    // as chat-activity above; no shared queue semantics change.
    if (/(?:^|\/api)\/admin\/tenants(?:\/|$)/.test(path)) {
      return this.routeRequest(request);
    }

    // Issue #2489: same trap for the KV wipe route — "maintenance"
    // is not an immediate prefix, so without this branch a
    // preview-confirm KV wipe would queue as an async job and return
    // 202 instead of its per-row result. Same pattern as above.
    if (/(?:^|\/api)\/maintenance\/kv-wipe(?:\/|$)/.test(path)) {
      return this.routeRequest(request);
    }

    // Issue #2501: same trap for the service-user provision route:
    // "admin" is not an immediate prefix, so a provision POST would
    // queue as an async job and return 202. Same pattern as above.
    if (/(?:^|\/api)\/admin\/service-user\/provision(?:\/|$)/.test(path) && request.method === "POST") {
      return this.routeRequest(request);
    }

    // Issue #2681: same trap for the service-token admin routes and
    // the orchestrator-migration routes: "admin" is not an immediate
    // prefix, so without this branch a token mint/rotate/revoke or a
    // migration POST would queue as an async job and return 202
    // instead of its per-request result (a 202 mint would strand the
    // shown-once secret in a job payload). Method-agnostic, like the
    // tenants branch above: reads on these paths are sync either way.
    if (/(?:^|\/api)\/admin\/service-user\/tokens(?:\/|$)/.test(path)) {
      return this.routeRequest(request);
    }
    if (/(?:^|\/api)\/admin\/orchestrator-migration(?:\/|$)/.test(path)) {
      return this.routeRequest(request);
    }

    // Issue #6224: same trap for the manual goal-screen submission:
    // "screening" is not an immediate prefix, so without this branch
    // a manual goal screen queues as an http.request async job and
    // the workflow start dies stillborn in the replay (the executor
    // dies before the first heartbeat) instead of returning the 202
    // workflow acceptance. The route handler already completes
    // binding.create synchronously; only the entry decision changes.
    // POST only — reads on these paths never queue anyway (#2456).
    // Same pattern as #2457/#2489/#2501/#2681 above.
    if (path.endsWith("/screening/goal-screen") && request.method === "POST") {
      return this.routeRequest(request);
    }

    // The Worker strips the /api prefix when forwarding and marks queue-eligible requests.
    const isMcpEndpoint = false;
    const isScheduleEndpoint = /(?:^|\/)(?:api\/)?schedules(?:\/|$)/i.test(path);
    // Issue #6293 — the Opportunity Hunt run seam is a seconds-long pure
    // computation over persisted bars (the route runs it synchronously
    // and returns the full result), so it is immediate like the other
    // fast seams. Without this prefix the DO entry queued every panel
    // Run as an `http.request` async job behind a 10-minute poll, and
    // an orphaned or slow job left the hunt with no result at all.
    // Issue #6604 — the catalog seams are the same shape: seconds-fast
    // D1 writes the routes run synchronously. Without this prefix the
    // DO entry queued every panel Load / create / PUT as an
    // `http.request` async job behind a 10-minute poll, and the load
    // hung with no result at all (live 2026-11-29).
    const isImmediateEndpoint = /(?:^|\/)(?:api\/)?(?:clear|reset|memory|audit|chat|chat-activity|screener|etrade\/options\/strategy|etrade|broker|trading|options|opportunity-hunt|catalog|research|workflow-runs|external-ads|categories|referrals|revenue|ads|platform|environment)(?:\/|$)/i.test(path);
    const isJobsEndpoint = /(?:^|\/api)\/jobs(?:\/|$)/.test(path);
    const isApiRequest = path.startsWith("/api/") || request.headers.get("x-async-eligible") === "1";
    // #1724: HTTP_DELIVERY_MODE over the queue decision (run =
    // `x-delivery-mode` header, session/user = scoped carriers, env =
    // Worker var, builtin = the per-prefix legacy: immediate → sync,
    // otherwise queued). An explicitly set level overrides the prefix
    // rule in both directions. An invalid winning value fails closed
    // to legacy, logged + audited as jobs.config_error. The jobs /
    // MCP / schedules exclusions stand in every mode (see
    // shouldQueueApiRequest); the /jobs branches above already
    // returned, so isJobsEndpoint here is belt-and-braces.
    const deliveryLegacy = isImmediateEndpoint ? "sync" : "queued";
    const resolvedDelivery = resolveHttpDeliveryMode(
      levelsForHttpDelivery(
        this.scopedHttpDeliveryModes,
        request.headers.get("x-delivery-mode"),
        (this.env as unknown as Record<string, unknown> | undefined)?.[HTTP_DELIVERY_MODE_SWITCH]
      ),
      deliveryLegacy
    );
    if (resolvedDelivery.invalid) {
      structuredLog.error("orchestrator.http_delivery_mode_invalid", {
        message: `[jobs] invalid ${HTTP_DELIVERY_MODE_SWITCH} value ${JSON.stringify(resolvedDelivery.raw)} — failing closed to "${deliveryLegacy}"`,
        setting: HTTP_DELIVERY_MODE_SWITCH,
        rawValue: resolvedDelivery.raw,
      });
      this.audit(jobsConfigErrorEvent(), "orchestrator", {
        setting: HTTP_DELIVERY_MODE_SWITCH,
        value: resolvedDelivery.raw ?? "",
        resolved: deliveryLegacy,
      });
    }
    const queueDecision = shouldQueueApiRequest({
      isApiRequest,
      isJobsEndpoint,
      isMcpEndpoint,
      isScheduleEndpoint,
      deliveryMode: resolvedDelivery.mode,
      method: request.method,
    });
    // Issue #6715 — queued delivery keeps the async job as the
    // durable outcome wrapper, but a feed dispatch start must
    // not wait for that wrapper's executor to survive claim.
    // The selection remains the existing HTTP_DELIVERY_MODE
    // resolution above: sync delivery falls through to the
    // direct route path; queued delivery starts the dispatch
    // in its configured residency first and stamps the
    // dispatch id + residency into the wrapper.
    if (queueDecision && this.isFeedDispatchRequest(path, request.method)) {
      return this.startFeedDispatchBeforeEnqueue(request, url);
    }
    if (queueDecision) {
      return this.enqueueHttpRequest(request, url);
    }

    const directRequest = this.isFeedDispatchRequest(path, request.method)
      ? await this.stripFeedDispatchInternalHeaders(request)
      : request;
    // #2037: the three job paths get the DO dispatch wrap; the rest keep today's path.
    return observeDoRouteDispatch(path, request.method, request.headers, this.env, () => this.routeRequest(directRequest));
  }

  // Issue #992: extracted to ./orchestrator/httpEntry.ts (logChatActivity);
  private async logChatActivity(request: Request): Promise<Response> {
    return logChatActivity(undefined, undefined, this.httpEntryContext(), request);
  }

  // Issue #992: extracted to ./orchestrator/httpEntry.ts (enqueueHttpRequest);
  private async enqueueHttpRequest(
    request: Request,
    url: URL,
    extraPayload: Record<string, unknown> = {},
  ): Promise<Response> {
    return enqueueHttpRequest(undefined, undefined, this.httpEntryContext(), request, url, extraPayload);
  }

  private isFeedDispatchRequest(path: string, method: string): boolean {
    if (method !== "POST") return false;
    return (
      /(?:^|\/api)\/data-providers\/[^/]+\/feed-run$/.test(path) ||
      /(?:^|\/api)\/data-providers\/[^/]+\/feed-jobs\/[^/]+\/(run|resume|retry)$/.test(path)
    );
  }

  private async stripFeedDispatchInternalHeaders(request: Request): Promise<Request> {
    if (
      !request.headers.has("x-feed-dispatch-start-only") &&
      !request.headers.has("x-feed-dispatch-id") &&
      !request.headers.has("x-feed-residency") &&
      !request.headers.has("x-feed-workflow-instance-id")
    ) {
      return request;
    }
    const bodyText = await request.clone().text().catch(() => "");
    const headers = new Headers(request.headers);
    headers.delete("x-feed-dispatch-start-only");
    headers.delete("x-feed-dispatch-id");
    headers.delete("x-feed-residency");
    headers.delete("x-feed-workflow-instance-id");
    return new Request(request.url, {
      method: request.method,
      headers,
      body: bodyText ? bodyText : undefined,
    });
  }

  private async startFeedDispatchBeforeEnqueue(request: Request, url: URL): Promise<Response> {
    const bodyText = await request.clone().text().catch(() => "");
    const headers = new Headers(request.headers);
    headers.delete("x-feed-dispatch-id");
    headers.delete("x-feed-residency");
    headers.delete("x-feed-workflow-instance-id");
    headers.set("x-feed-dispatch-start-only", "1");
    const startRequest = new Request(request.url, {
      method: request.method,
      headers,
      body: bodyText ? bodyText : undefined,
    });
    const started = await this.routeRequest(startRequest);
    if (started.status !== 202) return started;
    const body = (await started.clone().json().catch(() => null)) as {
      dispatchId?: unknown;
      residency?: unknown;
    } | null;
    const dispatchId =
      typeof body?.dispatchId === "string" ? body.dispatchId.trim() : "";
    const residency =
      typeof body?.residency === "string" ? body.residency.trim() : "";
    if (!dispatchId) return started;
    return this.enqueueHttpRequest(request, url, {
      feedDispatchId: dispatchId,
      ...(residency ? { feedResidency: residency } : {}),
    });
  }

  private routeRequest(request: Request): Promise<Response> {
    return routeRequest(this as unknown as RouteRequestDeps, request);
  }
}
