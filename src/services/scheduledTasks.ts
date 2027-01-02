/**
 * Cloudflare Agents Task Scheduling Service
 *
 * Implements:
 * - Automated E*TRADE OAuth 1.0a access token proactive renewal (daily before midnight ET).
 * - Autonomous periodic market screening & technical opportunity detection.
 * - HITL Order Draft Expiration timer (auto-expiring stale unconfirmed orders after 15m).
 * - Persistent scheduled task reminders with SQLite auditing.
 */

import {
  ETradeWebhookService,
  deliverGatedSlack,
  getStoredEmailDestination,
  resolveEmailDestination,
} from "@supra/pub";
import { outboundWebhookUrl, paymentWorkflowBinding, slackBotToken } from "../config/envBindings";
import type { TradingMode } from "../config/modeSwitch";
import type {
  Env,
  ScheduledTaskResult,
  StageChainConfig,
  TradeRecord,
  ScreenedStockItem,
} from "../types";
import type { DatabaseORM } from "../orm";
import { buildDataProviderPorts } from "../data/buildDataProviderPorts";
import type { JobRunTrigger } from "../data/jobRunRecordPorts";
import { createJobRunRecordAdapter } from "../data/createJobRunRecordPorts";
import { BusinessError, codedMessage } from "../outcomes/outcomeAspects";
import {
  resolveRunBrokerContext,
  type RunBrokerContext,
  type RunBrokerSelection,
} from "./runBrokerContext";
import {
  optionsFailureAlertText,
  ensureCodedOutcome,
  claimNoticeDelivery,
  checkScreenerDeliveryConfig,
  type ScreenerDeliveryConfigStatus,
  scheduledDeliveryIdentity,
  screenerOutcomeFromEvent,
  resolveScreenerFollowupConfig,
  optionsCoverageBelowBroadcastFloor,
  formatDegradedCoverageNotice,
  type ScreenerOutcomeOpportunity,
  type ScreenerRunOutcome,
  createFollowupDeliveryPort,
  deliverDiscoveryDirect,
} from "@supra/pub/delivery";
import { registerScreenerPublishers } from "@supra/pub/delivery";
import {
  renewETradeAccessToken,
  getStoredTokens,
  etradeIdentityFromLogin,
} from "@supra/sec/identity/etradeOAuth";
import { resolvePlatformId } from "@supra/sec/audit/attributionEnvelope";
import { createMessagingPorts } from "../messaging/createMessagingPorts";
import { toScreenerEnvelope } from "../messaging/screenerEventEnvelope";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import { createStructuredLogger } from "../observability/structuredLogger";
import { writeEnvelopeToSink } from "../observability/observabilityPorts";
import { guardScheduledETradeAuth, type AuthEpisodeStore } from "./etradeAuthPreflight";
import { guardScheduledBrokerAuth } from "./scheduledBrokerGuard";
import { resolveScheduledEffectiveMode, type EffectiveModeSource } from "./scheduledEffectiveMode";
import { resolveTenantProviders } from "./tenantProviders";
import type { ScreenerTrace } from "./screenerTrace";
import { withRetry } from "./resilience";
import { resolvePipelinePolicy } from "@supra/set";
import { planScheduledScreen } from "../supra/supraflo/workflows/stockScreenPlanner";
import {
  runStockScreenViaEngine,
  submitStockScreenViaEngine,
  type RunStockScreenViaEngine,
  type SubmitStockScreenViaEngine,
} from "../supra/supraflo/workflows/runStockScreenViaEngine";
import { classifyScreenFailure, logScreenRunEvent } from "../supra/supraflo/workflows/screenRunAspects";
import { DynamicMarketScreener } from "../trading";
import { defaultUniverseId } from "../config/defaultUniverse";
import { TradingPlatformRegistry, platformChainSource } from "../trading";
import { type ScannedStock, type OpportunityStock, type StockScreenProvider } from "../trading";
import { ETradeService } from "./etrade";
import { generationId, newRunId } from "./executionTreeIds";
import { hasActiveChain } from "../supra/supraflo/core/asyncJobGate";
import { createAsyncJobPorts } from "../data/createAsyncJobPorts";
import { auditEventPort } from "@supra/aud";
import { isPortfolioContextEnabled, settingReadFromEnv } from "./screeningFlags";
import {
  UnifiedOptionsService,
  type PanelAgents,
  validateStrategyRequest,
  validateNoViewRequest,
  NO_VIEW_EXPECTED_IV_DIRECTION,
  deriveDiscoveryRequest,
  toProfileRef,
  MAX_SAVED_REQUESTS_PER_RUN,
  type NoViewStrategyRequest,
  type OptionThesis,
  type OptionStrategyType,
  type StrategyRequest,
  // Issue #2583: the report scope (theses, strategies, chains, formats,
  // channels) is data â€” config/options-reports.json, env
  // OPTIONS_REPORT_CONFIG / OPTIONS_REPORT_PRESET â€” not a hardcoded default.
  describeReportScope,
  resolveOptionsReportScope,
  strategyModeFromReportScope,
  DEFAULT_MAX_DTE,
  deriveFetchBands,
  filterDefinitionsByMode,
  resolveAllowedStrategyIds,
  resolveStrategyMode,
  defaultRegistry,
} from "../trading";
import { DEFAULT_SUBREQUEST_BUDGET, getOpportunityScannerConfig } from "../config/etapiConfig";
import { tagOpportunitiesWithDirection } from "../trading";
import { resolveTenantBroker } from "./tenantProviders";
import {
  buildOpportunityScanSummary,
  type OpportunityScanResult,
  type UnifiedOptionsRequest,
} from "../trading";
import {
  createScannerScreenPorts,
  type ScannerPipelineRequest,
} from "../supra/supraflo/workflows/strategyScreenPorts";
import { memoryStageClaims, memoryStageStorage } from "../supra/supraflo/workflows/optionsScreenWorkflow";
import {
  optionsEngineStoresFromEnv,
  runOptionsPanelViaEngineWithAgents,
  runStrategyScreenViaEngine,
} from "../supra/supraflo/workflows/optionsScreenEngine";
import type { BrokerStageInput } from "../supra/supraflo/workflows/optionsStepPorts";
import {
  awaitOptionsWorkflowRun,
  optionsWorkflowRunDepsFromEnv,
  startOptionsChainWorkflow as startOptionsChainWorkflowSeam,
  startStrategyScreenWorkflow,
  type AwaitOptionsWorkflowRunOpts,
  type StartOptionsScreenWorkflowOpts,
} from "../supra/supraflo/adapters/optionsWorkflowHost";
import { panelResultToPipelineResult } from "../supra/supraflo/workflows/strategyScreenPorts";
import type { JobPipelineStores } from "../data/jobPipelinePorts";
import { JobRunRecorder } from "../supra/supraflo/ports/jobRunRecorder";
import type { PanelDiscoveryResult } from "./recommendationKernel";
import type { PipelineResult } from "../trading";
import { discoveryBrokerStageInput } from "./discoveryService";
import { optionsArtifactKey } from "../supra/supraflo/workflows/optionsScreenPorts";
// Issue #1291: the scheduled path's unified scan result is an
// OpportunityScanResult, not the OptionScreenResult the workbook
// generator reads â€” adapt at this seam (XLSX; #1569 applies the
// same adapter at the CSV seam below).
import { adaptOpportunityScanToOptionScreenResult } from "@supra/doc";
import type { ScanRunStore } from "../trading";
import type { ETradeCaptureDeps } from "../trading";
import type {
  DiscoveryConstraintSet,
  DiscoveryRunStatus,
  DiscoveryRunStore,
  DiscoverySymbolOutcome,
  StrategyProfileStore,
} from "../trading";
import { buildDiscoveryCanonicalBody, generateAndStoreDiscoveryReport } from "@supra/doc/publish";
import type { DiscoveryReportInput } from "../trading";
import {
  resolveFeedSnapshotForSymbol,
  pickFeedLoadParams,
  type FeedSnapshotInput,
  type FeedSnapshotReader,
} from "./feedSnapshotStore";
import { resolvePresetFilter } from "./screenerPresetResolution";
import { DynamicOptionsScreener } from "../trading";
import {
  OptionsDataAgent,
  StrategyRiskAgent,
  RecommendationAgent,
  type OptionsDataSnapshot,
} from "../trading";
import { collectIvHistory, flattenWatchlistSymbols, type IvCollectionReport } from "../trading";
import type { IvHistoryStore } from "../trading";
// Issue #278: durable scheduled-run reports for the AI Search agent.
import { getCuratedStockUniverse } from "../config/curatedStockUniverse";
import { getCfpayConfig, cfpaySendEmail, cfpaySendEmailWithAttachments } from "./cfpayA2A";
import { ETradeEmailTradingService } from "../trading";
import { ScreenerEventBus } from "../events/screenerEvents";
import { storeReportAtGeneration } from "./scheduledReports";
import { storeOptionsCanonicalReport } from "./optionsServeRecord";
import { getEventCalendarCoverage, getSymbolEventCalendar } from "./eventCalendar";
import { createD1DeliveryClaims } from "@supra/pub";
import { getReportPdf, putReportPdf } from "@supra/doc/storage";
import { generateOptionsXlsx, optionsXlsxFileName } from "@supra/doc";
import { generateOptionsCsv, optionsCsvFileName } from "@supra/doc";
import { OPTIONS_CSV_KEY_PREFIX } from "@supra/doc";
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";

const OPTIONS_XLSX_KEY_PREFIX = "options:xlsx:";

/** Issue #3515 S3 â€” module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/scheduledTasks",
});

export interface AutonomousOptionsAnalysisOptions {
  /**
   * Issue #5189 — the schedule's own broker selection. Absent keeps today's
   * behaviour (the tenant's broker, resolved through resolveRunBrokerContext);
   * when set it wins over the tenant selection for this run only, and the
   * broker must declare `optionChains` or the run is refused by name.
   */
  brokerId?: string;
  /** Issue #5189 — paper/live for this schedule; absent = the resolved mode. */
  mode?: "paper" | "live";
  /** Issue #5189 — broker account scope, when the broker exposes several. */
  accountId?: string;
  /** Issue #5100 (F3 of #5094): the asset class of the stamped
   *  binding tuple (options for this callback); re-validated at fire
   *  time with the accountId above. */
  accountType?: string;
  symbols?: string[];
  /** Universe to scan (resolves to symbols via listings; overrides symbols). */
  universe?: string;
  /** Maximum number of live universe listings to analyze; zero means all. */
  maxItems?: number;
  thesis?: OptionThesis;
  targetDate?: string;
  allowedStrategies?: OptionStrategyType[];
  /**
   * Issue #2600: the four strategy-choice controls as stored on the
   * schedule. strategyMode, when set, wins; when absent the stored
   * #2583 scope is honoured (resolver "all" -> mode "all",
   * "explicit" -> mode "thesis") and never silently re-defaulted.
   * farDated rides into the scan template (absent = legacy bands).
   * candidateLimit caps the headline per_name_best list ("all" =
   * uncapped); it is distinct from best-trade alternatives, which
   * scheduled scans do not produce.
   */
  strategyMode?: "thesis" | "all" | "no-view";
  farDated?: boolean;
  candidateLimit?: number | "all";
  riskProfile?: "conservative" | "balanced" | "aggressive";
  pushToSlack?: boolean;
  slackChannel?: string;
  emailTo?: string;
  webhookUrl?: string;
  environment?: TradingMode;
  trigger?: JobRunTrigger;
  userLogin?: string;
  /** Issue #2216: the arming schedule's id, when the caller knows it
   *  (recorded as run provenance; the SDK callback path supplies none
   *  â€” the schedules routes stamp it at arm/trigger time when known). */
  scheduleId?: string;
  /** Consolidation C4 (#1329): per-record stage-chain config â€” in
   *  chain mode the run bridges fully (bridge deliver jobs carry the
   *  adopted PDF; direct Slack/email delivery is suppressed so the
   *  artifact is delivered exactly once). Absent â‡’ direct path. */
  stageChain?: StageChainConfig;
  /** Execute each underlying as a paced durable shard, then collate once. */
  sharded?: boolean;
}

export interface AutonomousStrategyDiscoveryOptions {
  /** Complete saved StrategyRequests, captured from the discovery
   *  panel and re-run verbatim (issue #126 decision â€” the system
   *  never derives a target or invents a view for a schedule). */
  requests?: StrategyRequest[];
  /** Input model discriminator (issue #533). Absent or "saved-request"
   *  is the #126 model above; "profile-derived" arms the fields
   *  below instead; "no-view" (issue #534) arms constraintSets â€”
   *  the service branches on it. The three shapes are mutually
   *  exclusive: a payload mixing them fails pre-execution. */
  inputModel?: "saved-request" | "profile-derived" | "no-view";
  /** Profile-derived model: the explicit symbol set (exactly one of
   *  symbols / watchlistName). */
  symbols?: string[];
  /** Profile-derived model: a watchlist name resolved at fire time
   *  against the schedule owner's stored watchlists. */
  watchlistName?: string;
  /** Profile-derived model: the Strategy Profile id, resolved at
   *  fire time under the schedule owner's identity. */
  profileId?: string;
  /** No-view model (issue #534): constraint sets â€” one symbol each,
   *  constraints only. No thesis, target, or IV direction exists on
   *  the type; validateNoViewRequest rejects smuggled view fields. */
  constraintSets?: NoViewStrategyRequest[];
  environment?: TradingMode;
  trigger?: JobRunTrigger;
  userLogin?: string;
  /** Issue #5100 (F3 of #5094): the binding tuple stamped at
   *  creation; the fire-time guard re-validates it. Absent on
   *  payloads built before this field existed (refused at fire time
   *  with FAILURE_ACCOUNT_BINDING_MISSING). */
  brokerId?: string;
  mode?: "live" | "paper";
  accountType?: string;
  accountId?: string;
  /** The arming schedule's id, when the caller knows it (recorded as
   *  run provenance; the SDK callback path supplies none). */
  scheduleId?: string;
  /** Consolidation #1236 (discovery notifications): per-task delivery
   *  recipients. Carried to the bridge in chain mode and to the direct
   *  delivery in non-chain mode. A task naming no channels plans no
   *  notification â€” env-configured channels are never added to a
   *  discovery run that did not name them. */
  emailTo?: string;
  slackChannel?: string;
  webhookUrl?: string;
  /** Consolidation #1236 (feed seam): per-task feed input. When
   *  present, generate reads stored snapshot artifacts instead of
   *  live-loading â€” per symbol, through the panel's snapshot
   *  override. Absent â‡’ the fused live path, unchanged. The no-view
   *  model never calls runDiscoveryRequest, so it ignores this
   *  field â€” recorded as remainder. */
  snapshotInput?: FeedSnapshotInput;
  /** Consolidation C4 (#1329): per-record stage-chain config â€” a
   *  completed discovery run bridges generate + serve (canonical
   *  report adoption). Consolidation #1236 notifications: chain mode
   *  ALSO carries delivery â€” the bridge flips deliverViaChain to
   *  true with the task's own channel fields + a deliveryChannels
   *  allowlist derived from them, and direct delivery is suppressed
   *  in chain mode (goal-pattern exactly-once). A task naming no
   *  channels plans no delivery even in chain mode (empty allowlist).
   *  Failed runs do not bridge: their existing failure-notice path
   *  is channel-divergent from the bridge's, and suppressing it
   *  would risk a lost notice. */
  stageChain?: StageChainConfig;
}

/**
 * Failure contract for scheduled jobs (issue #112 â€” deliberate; do not
 * "fix" by throwing):
 *
 * These methods NEVER throw to their scheduler caller. A failure is
 * returned as a terminal `{ success: false, error }` result and is
 * surfaced by the service itself â€” an audit event plus, for user-facing
 * jobs, a session message â€” and by the OrchestratorAgent callback's
 * broadcast. The Cloudflare Agents SDK retries a THROWING callback by
 * default ({ maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 3000 }), but
 * that platform retry is deliberately NOT used here: a broker/data
 * failure will not heal within 100msâ€“3s, and a blind retry could
 * duplicate notifications after a partial success. The async-job
 * plumbing makes the same choice explicitly, passing
 * `retry: { maxAttempts: 1 }` on its schedule() calls. A failed
 * scheduled run stays failed â€” visible in the audit log, the session,
 * and the broadcast â€” until its next scheduled fire or a manual
 * trigger.
 */
/**
 * Consolidation #1236 (discovery notifications): map a discovery
 * run's per-symbol outcomes to the delivery surface's opportunity
 * shape â€” the same top-10 shape stock screens render. Per completed
 * outcome the best trade wins, else the top ranked strategy; the
 * no-view path reads bestNoViewTrade/rankedNoView. Failed outcomes
 * and abstentions (status "abstained", or completed + abstained
 * true on the no-view path) contribute nothing. Only label +
 * underlying price exist on candidates â€” no company name or change
 * percent is fabricated. Capped at 10 here; the formatter slices to
 * 10 again, so the cap is belt-and-braces.
 */
export function discoveryDeliveryOpportunities(
  outcomes: DiscoverySymbolOutcome[],
): ScreenerOutcomeOpportunity[] {
  const opportunities: ScreenerOutcomeOpportunity[] = [];
  for (const outcome of outcomes) {
    if (outcome.status !== "completed" || outcome.abstained) continue;
    const candidate =
      outcome.bestTrade?.best?.candidate ??
      outcome.ranked?.[0]?.candidate ??
      outcome.bestNoViewTrade?.best?.candidate ??
      outcome.rankedNoView?.[0]?.candidate;
    if (!candidate) continue;
    opportunities.push({
      symbol: outcome.symbol,
      signal: candidate.label,
      lastPrice: candidate.underlyingPrice,
    });
    if (opportunities.length >= 10) break;
  }
  return opportunities;
}

export interface DiscoveryDeliveryOutcomeInput {
  runId: string;
  status: DiscoveryRunStatus;
  inputModel: string;
  symbols: string[];
  summary: string;
  trigger: JobRunTrigger;
  matchedCount: number;
  totalScanned: number;
  outcomes: DiscoverySymbolOutcome[];
  reportId?: string;
  /** True when the run carries stageChain (bridge path); false for
   *  the direct path. The direct outcome is never fed to the
   *  planner, but deliverViaChain: false documents that it stays
   *  off the chain. */
  chainMode: boolean;
  stageChain?: ScreenerRunOutcome["stageChain"];
  /**
   * Issue #3313: the originating schedule / workflow run, when the
   * caller knows it â€” stamped onto the delivery outcome so the
   * bridge record joins the run to its schedule/workflow.
   */
  scheduleId?: string;
  workflowId?: string;
  emailTo?: string;
  slackChannel?: string;
  webhookUrl?: string;
}

/**
 * Consolidation #1236 (discovery notifications): build the one
 * delivery outcome for a discovery run, shared by both phases â€”
 * chain mode (bridge carries it to the planner) and direct mode
 * (delivered through the port inside the run). Chain mode derives
 * the deliveryChannels allowlist from the task's own fields in
 * CHANNEL_ORDER; a task naming no channels gets an empty allowlist
 * and plans nothing. reportUrl wires to the run's real detail
 * address (GET /api/etrade/options/discovery-runs/:id) â€” no UI
 * deep-link exists for a run, so none is invented.
 */
export function buildDiscoveryDeliveryOutcome(
  input: DiscoveryDeliveryOutcomeInput,
): ScreenerRunOutcome {
  const channels: NonNullable<ScreenerRunOutcome["deliveryChannels"]> = [];
  if (input.slackChannel) channels.push("slack");
  if (input.emailTo) channels.push("email");
  if (input.webhookUrl) channels.push("webhook");
  const outcome: ScreenerRunOutcome = {
    kind: "discovery",
    trigger: input.trigger,
    success: input.status !== "failed",
    thesis: `Strategy discovery (${input.inputModel}) â€” ${input.symbols.join(", ")}`,
    summary: input.summary,
    pdfKeys: [],
    canonicalReportId: input.reportId,
    matchedCount: input.matchedCount,
    totalScanned: input.totalScanned,
    opportunities: discoveryDeliveryOpportunities(input.outcomes),
    reportUrl: `/api/etrade/options/discovery-runs/${input.runId}`,
    emailTo: input.emailTo,
    slackChannel: input.slackChannel,
    webhookUrl: input.webhookUrl,
    deliverViaChain: input.chainMode,
    // Issue #3313: the originating ids ride the outcome so the
    // bridge record joins the discovery run to its schedule.
    scheduleId: input.scheduleId,
    workflowId: input.workflowId,
  };
  if (input.chainMode) {
    outcome.deliveryChannels = channels;
    outcome.stageChain = input.stageChain;
  }
  return outcome;
}

/**
 * Issue #1770 (slice C): write one screener-loop outcome to the
 * EXISTING Analytics Engine sink. foldEnvelopeToEvent already maps
 * screener.completed/failed envelopes to screener.delivery telemetry
 * events, but no screener-loop caller invoked it before â€” the loop
 * emitted nothing. Returns true when a point was written, false
 * when the envelope folds to nothing (e.g. options.* events) or
 * the sink could not be written. Best-effort by construction: the
 * sink is Safe-wrapped (unbound env degrades to the console sink),
 * and any residual error is warned, never thrown â€” telemetry must
 * never fail the run or its deliveries.
 */
export async function writeScreenerEventTelemetry(
  env: unknown,
  userLogin: string,
  event: import("../events/screenerEvents").ScreenerEvent,
): Promise<boolean> {
  try {
    return await writeEnvelopeToSink(
      createObservabilitySink(env as { OBSERVABILITY?: unknown }),
      toScreenerEnvelope(event, userLogin),
    );
  } catch (err) {
    structuredLog.warn("scheduledTasks.screener_telemetry_emit_failed", {
      message: "[ScheduledTasksService] screener telemetry emit failed (run outcome unaffected)",
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Issue #3655 (F6): resolve a scheduled stock run's effective data
 * provider. Precedence: an explicit payload provider wins (a schedule
 * that names its provider keeps it); otherwise the tenant's
 * dataProviderId at RUN time â€” a later change of the tenant selection
 * applies to future runs without re-arming. A "public" selection
 * resolves to the Public adapter (#3990) â€” it is a stock-screen
 * provider, not a fallback case. When neither source names a
 * stock-screen provider (StockScreenProvider), the run is REFUSED
 * with a typed BusinessError (FAILURE_NO_SCREENING_PROVIDER):
 * the legacy silent default is removed, never replaced by another
 * silent default â€” a missing/unavailable provider fails loud and
 * coded, so the run record and surfaces show the refusal instead
 * of another provider's data.
 */
export function resolveScheduledStockProvider(
  payloadProvider: StockScreenProvider | undefined,
  tenantDataProviderId: string | null | undefined,
): StockScreenProvider {
  if (
    payloadProvider === "etrade" ||
    payloadProvider === "yahoo" ||
    payloadProvider === "alpaca" ||
    payloadProvider === "public"
  ) {
    return payloadProvider;
  }
  if (
    tenantDataProviderId === "etrade" ||
    tenantDataProviderId === "yahoo" ||
    tenantDataProviderId === "alpaca" ||
    tenantDataProviderId === "public"
  ) {
    return tenantDataProviderId;
  }
  throw new BusinessError("FAILURE_NO_SCREENING_PROVIDER", {
    payloadProvider: payloadProvider ?? null,
    tenantDataProviderId: tenantDataProviderId ?? null,
  });
}

/**
 * Issue #3655: effective live/paper mode for a discovery run, from
 * (broker, environment) via the effective-mode resolver â€” an Alpaca
 * deployment pin beats the schedule's environment, so the record
 * carries the mode the run actually executed under plus its resolver
 * source. Undefined when no mode can be resolved â€” mode is never
 * guessed from a missing environment.
 */
async function resolveDiscoveryRunMode(
  env: import("../types").Env,
  environment: TradingMode | undefined,
): Promise<{ mode: "live" | "paper"; modeSource: EffectiveModeSource } | undefined> {
  const brokerId = await resolveTenantBroker(env);
  const effective = await resolveScheduledEffectiveMode({ env, brokerId, environment });
  return effective ? { mode: effective.mode, modeSource: effective.modeSource } : undefined;
}

/** The scheduled firer's dispatch decision: the host, or the unchanged sync dispatch. */
export interface ScheduledFirerDispatchDecision {
  route: "host" | "sync";
  reason: string;
}

/**
 * Issue #4854 â€” the scheduled firer's dispatch gate (the #4848
 * manual-route gate's shape, as the #4853 panel gate mirrors it).
 * The host only when the leg's (broker, mode) pair derived from
 * the platform the run executes on and the residency bindings are
 * configured, and the run carries no stored snapshot input; anything
 * else stays on the unchanged sync dispatch. A snapshot-input run
 * stays on sync because the stored snapshot would have to ride the
 * D1 job definition â€” the #1236 feed seam's contract is a
 * stored-snapshot run, not a live-chain run.
 * Issue #6798 (D7): that "sync" verdict is the gate's answer only --
 * the discovery consumer (runDiscoveryRequest) fails a non-snapshot run
 * CLOSED with FAILURE_DISCOVERY_HOST_UNAVAILABLE instead of running the
 * engine fallback, so the gate's sync verdict never runs a scheduled
 * non-snapshot discovery on the DO. No symbol gate: every
 * discovery expression is symbol-scoped. No gate decision is
 * logged; the run's job record shows which dispatch served it.
 */
export function scheduledFirerDispatchRoute(input: {
  broker: BrokerStageInput | null;
  env: Env;
  snapshotInput?: FeedSnapshotInput;
}): ScheduledFirerDispatchDecision {
  if (!input.broker) {
    return {
      route: "sync",
      reason:
        "no broker stage input derives from the firer platform, so the residency could not resolve the run's own chain source",
    };
  }
  if (input.snapshotInput !== undefined) {
    return {
      route: "sync",
      reason:
        "a snapshot input rides along, so the run executes on its stored snapshot â€” the snapshot does not travel on the job definition",
    };
  }
  const workflow = input.env.JOB_PIPELINE_WORKFLOW;
  if (!input.env.AGENT_DB || !workflow || typeof workflow.create !== "function") {
    return {
      route: "sync",
      reason: "the workflow residency bindings are not configured in this deployment",
    };
  }
  return {
    route: "host",
    reason: "broker pair derived, residency bindings configured, no snapshot input",
  };
}

/** The per-run host dispatch: the decision plus the derived pair, taken once per run. */
export interface ScheduledFirerHostDispatch {
  decision: ScheduledFirerDispatchDecision;
  broker: BrokerStageInput | null;
  /** Issue #5188 â€” the run's resolved broker context (broker, mode, account). */
  context: RunBrokerContext;
}

/**
 * Issue #4854 â€” resolve the firer's host dispatch once per run:
 * the (broker, mode) pair derives from the firer platform with
 * the schedule's environment, through the #4853 derivation â€”
 * the same environment resolution the platform was constructed
 * with, so the residency fetches the same environment's chains the
 * sync dispatch would â€” and the gate decides from it. The
 * platform, environment, and snapshot input are fixed for the run,
 * so a run never mixes dispatches mid-flight.
 *
 * Issue #5184 â€” the run carries the broker: the stage input derives from the
 * tenant's resolved broker (`resolveTenantBroker`, the one default), never a
 * literal id. A broker whose catalogue entry does not declare
 * `supports.optionChains` is refused here, by name, before any workflow
 * starts â€” the alternative is a schedule that authenticates a broker the
 * tenant does not use and fails every cron (incident #5181).
 */
export async function resolveScheduledFirerHostDispatch(
  env: Env,
  environment: TradingMode | undefined,
  snapshotInput?: FeedSnapshotInput,
  // Issue #5189: the schedule's own broker/mode/account selection, when stored.
  selection?: RunBrokerSelection,
): Promise<ScheduledFirerHostDispatch> {
  // Issue #5188: one resolution for the whole run â€” broker, mode, modeSource,
  // account â€” with the option-chain capability gate inside it.
  const context = await resolveRunBrokerContext({
    env,
    environment,
    ...(selection ? { selection } : {}),
    requireCapability: "optionChains",
  });
  const broker = discoveryBrokerStageInput(context.brokerId, env, environment);
  return {
    decision: scheduledFirerDispatchRoute({ broker, env, snapshotInput }),
    broker,
    context,
  };
}

/**
 * Issue #4854 â€” the host dispatch's injectable seams (the
 * #4291/#4848/#4853 idiom): the workflow create call, the residency
 * stores, and the await options. Tests inject fakes; production
 * passes nothing and the dispatch derives from env.
 */
export interface ScheduledFirerHostSeams {
  startWorkflow?: StartOptionsScreenWorkflowOpts["startWorkflow"];
  stores?: JobPipelineStores;
  runRecorder?: JobRunRecorder;
  awaitOptions?: AwaitOptionsWorkflowRunOpts;
}

/**
 * Issue #4854 â€” one scheduled firer panel screen through the
 * strategy workflow host: define the strategy job with the leg's
 * broker pair and the universe descriptor stamped on the stored
 * request, create the workflow instance, await settlement, and map
 * the shapeReport back to the PipelineResult the firer consumes.
 * The envelope is the sync dispatch's envelope
 * (runOptionsPanelViaEngineWithAgents) with trigger "scheduled"
 * and the firer's run-id template, so a host run and a sync run
 * are the same job shape in Workflow Runs. The universe descriptor
 * is tenant-less: the residency rebuild defaults the tenant exactly
 * as the firer's call-site bundle build does
 * (scheduledUniverseDeps passes no tenant). The await bound is the
 * manual route's (300s, #4848): a panel screen over live chains is
 * the same shape of work. A failed run throws the sync path's
 * failure shape; a run that completes without a report refuses to
 * answer from nothing, as the sync path does.
 *
 * The caller's engine stores do not thread here: the host run
 * records over the residency's durable stores, not the caller's
 * stores, so a host-path screen is not addressable by per-stage
 * control from the copilot turn until control moves to the durable
 * stores (#4859). The sync fallback keeps the #4275 threading for
 * gated-out runs. The stage queue is not threaded either: the
 * residency binds it from env (#4851 â€” the same binding the
 * service's stageQueue threads from), so a host-path screen
 * publishes through the same queue as today.
 */
export async function runScheduledFirerPanelViaHost(args: {
  env: Env;
  request: StrategyRequest;
  runId: string;
  userLogin?: string;
  broker: BrokerStageInput;
  seams?: ScheduledFirerHostSeams;
}): Promise<PipelineResult> {
  const deps =
    args.seams?.stores && args.seams?.runRecorder
      ? { stores: args.seams.stores, runRecorder: args.seams.runRecorder }
      : optionsWorkflowRunDepsFromEnv(args.env);
  const started = await startStrategyScreenWorkflow(
    args.env,
    {
      runId: args.runId,
      request: {
        assetClass: "options",
        runIdentity: { runId: args.runId },
        trigger: "scheduled",
        classInput: {
          strategyRequest: args.request,
          strategyFilter: undefined,
          riskProfile: undefined,
          alternatives: undefined,
          snapshotOverride: undefined,
        },
      },
      ...(args.userLogin ? { userLogin: args.userLogin } : {}),
      trigger: "scheduled",
      universe: { provider: "nasdaq" },
      broker: args.broker,
    },
    {
      ...deps,
      ...(args.seams?.startWorkflow ? { startWorkflow: args.seams.startWorkflow } : {}),
    },
  );
  const view = await awaitOptionsWorkflowRun(deps, started.jobId, {
    timeoutMs: 300_000,
    ...(args.seams?.awaitOptions ?? {}),
  });
  if (view.state === "failed") {
    const failed = view.stages.find((stage) => stage.status === "failed");
    throw new Error(
      `Options strategy screen failed at ${failed?.stageId ?? "unknown"}: ${failed?.error ?? "unknown reason"}`,
    );
  }
  if (view.state !== "completed") {
    throw new Error(
      `Options strategy screen run ${args.runId} ended ${view.state} without a result`,
    );
  }
  const panelResult = view.shapeReport as PanelDiscoveryResult | undefined;
  if (!panelResult) {
    throw new Error(
      "Options strategy screen completed without a report artifact; refusing to answer from nothing.",
    );
  }
  return panelResultToPipelineResult(panelResult);
}

export class ScheduledTasksService {
  constructor(
    private env: Env,
    private orm: DatabaseORM | undefined,
    // Issue #1185: the service runs under its owner's explicit login.
    private userLogin: string,
    private scanRunStore?: ScanRunStore,
    private ivHistoryStore?: IvHistoryStore,
    private discoveryRunStore?: DiscoveryRunStore,
    private strategyProfileStore?: StrategyProfileStore,
    /** Issue #1123 S5b: the follow-up bridge. When the host wires it,
     *  screener events join the tracked job pipeline instead of the
     *  private event bus (stock chains fully; options bridge fully in
     *  chain mode â€” C4 #1329 â€” and record-only otherwise, because
     *  unchained options delivery stays on the #223 direct path). */
    private followupScheduler?: (
      outcome: import("@supra/pub/delivery").ScreenerRunOutcome,
      userLogin: string,
      chainReport: boolean,
    ) => Promise<void>,
    /** Issue #1157 (E2): data-provider platform deps for the
     *  scheduled options path, supplied by the orchestrator-side
     *  constructors that own a Durable Object storage handle (the
     *  same storage the injected scanRunStore is built over).
     *  Forwarded to UnifiedOptionsService; absent, scheduled scans
     *  run exactly as before (raw client, no capture). */
    private platformDeps?: ETradeCaptureDeps,
    /** Consolidation #1236 (feed seam): the feed artifact reader
     *  for snapshot-input mode. Wired by the orchestrator-side
     *  constructors that own a Durable Object storage handle.
     *  Absent, a run naming snapshotInput fails its symbols
     *  honestly ("feed snapshot store not configured") instead of
     *  silently live-loading. */
    private feedSnapshotStore?: FeedSnapshotReader,
    /** Issue #3186 (battery fix): the stage-message queue the
     *  scheduled options pipeline publishes to. Threaded in from
     *  the hosts that own `env` (they pass their queue binding, or
     *  null when unbound) â€” the service itself must never name the
     *  binding (messaging_ports pin). Absent, the pipeline runs
     *  unpublished, exactly as before. */
    private stageQueue?:
      import("../supra/supraflo/adapters/stageQueueTransport").StageQueueSend | null,
    /**
     * Issue #4278: the one engine seam (runStockScreenViaEngine)
     * the monolithic scheduled screen runs through. Optional:
     * absent, the service calls the real seam; tests inject a
     * fake. The field exists only so a test can substitute the
     * seam â€” it never selects a different engine.
     */
    private runStockScreenViaEngine?: RunStockScreenViaEngine,
    /**
     * Issue #4280: the one engine seam's submit-only entry
     * (submitStockScreenViaEngine) the scheduled sharded screen
     * submits through. Same injectable rule as its await sibling
     * above â€” tests substitute a fake; production omits it.
     */
    private submitStockScreenViaEngine?: SubmitStockScreenViaEngine,
    /**
     * Issue #4780: the one engine seam's start entry
     * (startOptionsChainWorkflow) the scheduled sharded options
     * chain submits through. Same injectable rule as the stock
     * chain's submit seam above â€” tests substitute a fake;
     * production omits it and the dispatch derives from env.
     */
    private startOptionsChainWorkflow?: typeof startOptionsChainWorkflowSeam,
    /**
     * Issue #4854: the host dispatch's injectable seams for the
     * scheduled firer's panel runs. Same injectable rule as the
     * engine seams above â€” tests substitute fakes; production
     * omits it and the dispatch derives from env.
     */
    private firerHostSeams?: ScheduledFirerHostSeams,
  ) {}

  /**
   * Issue #781: build the E*TRADE service for the scheduled options
   * flows (discovery variants, IV collection). The injected ORM is
   * forwarded as-is; these flows use the service's REST client, and
   * the ORM reaches only its trading platform, whose contract is
   * explicitly optional with every access guarded â€” so without an
   * ORM, platform persistence is honestly absent. The former stub
   * fallback (an ORM whose exec returns an empty array for every
   * query) made the platform believe persistence existed while
   * discarding every write. When no ORM is present, construct
   * env-first: ETradeService's orm-first overload would otherwise
   * drop the env argument.
   */
  private createETradeService(userLogin: string, environment?: TradingMode): ETradeService {
    return this.orm
      ? new ETradeService(this.orm, this.env, userLogin, environment)
      : new ETradeService(this.env, undefined, userLogin, environment);
  }

  /**
   * Issue #1378: the route-bound universe deps for scheduled
   * options discovery (full capture via platformDeps when its blob
   * handle is present, outcome-only otherwise â€” the same split as
   * the options_analysis site). Undefined when no platform store
   * is configured or the bundle cannot be built; discovery then
   * throws naming the seam rather than fetching directly. The run
   * id is minted per call (decision D2 recorded exception: these
   * discovery sites have no caller run id).
   */
  private async scheduledUniverseDeps(
    userLogin: string,
  ): Promise<import("../trading").NasdaqUniverseDeps | undefined> {
    if (!this.platformDeps) return undefined;
    try {
      const { nasdaqUniverseRouteBundle, nasdaqUniverseProviderFromRoute, bindNasdaqUniverseDeps } =
        await import("../trading");
      const ports = await buildDataProviderPorts(this.env);
      const bundle = await nasdaqUniverseRouteBundle({
        ...(this.platformDeps.blobStorage
          ? { storage: this.platformDeps.blobStorage as never }
          : {}),
        env: this.platformDeps.env as never,
        userLogin,
        runId: newRunId(),
        configPort: ports.config,
        capturePort: this.platformDeps.capturePort ?? ports.captures,
      });
      const provider = nasdaqUniverseProviderFromRoute(
        bundle.registry,
        bundle.configs,
        bundle.routes,
      );
      return bindNasdaqUniverseDeps(provider, bundle.runContext);
    } catch (err) {
      structuredLog.warn("scheduledTasks.universe_deps_unavailable", {
        message: `[scheduled] universe deps unavailable, options discovery degrades to the missing-seam throw: ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
      });
      return undefined;
    }
  }

  /**
   * Issue #1333: discovery outcomes fold directly onto the D1 run
   * ledger (#6101). Never throwing: a fold failure must not fail
   * the discovery run.
   */
  private async recordDiscoveryOutcome(input: {
    id: string;
    trigger: JobRunTrigger;
    status: "completed" | "failed" | "partial";
    scanned?: number;
    matched?: number;
    codedError?: string;
    createdAt?: string;
  }): Promise<void> {
    try {
      // Issue #6101 — the outcome folds directly onto D1 (no DO
      // row, no projection); an unbound ledger is the named error,
      // logged by the catch below.
      const ledgerStore = createJobRunRecordAdapter(this.env);
      if (!ledgerStore) {
        throw new Error("[run-ledger] D1 run-ledger binding unbound (AGENT_DB) (#6101).");
      }
      // Issue #3179 — the tenant resolves owner-row-first (stored
      // account tenant wins; env default only as the documented
      // fallback inside resolveTickTenant), never via the env-default
      // resolver directly.
      const { createCommercialAdapter } = await import("../data/createCommercialPorts");
      const { resolveTickTenant } = await import("./paidScreenSubmission");
      const commercial = createCommercialAdapter(this.env as { AGENT_DB?: unknown });
      const tickTenant = await resolveTickTenant(commercial, {
        userId: this.userLogin,
        env: this.env,
      });
      await ledgerStore.foldJobOutcome(
        {
          kind: "discovery",
          origin: "discovery",
          ...input,
        },
        tickTenant.tenantId,
        resolvePlatformId(this.env.PLATFORM_ID),
        Date.now(),
      );
    } catch (err) {
      structuredLog.warn("scheduledTasks.discovery_outcome_record_failed", {
        message: "[ScheduledTasksService] discovery outcome record failed",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Helper to append an audit event into mas_events if ORM is available.
   * #6102: the row writes to D1 now. The helper stays sync (50 call
   * sites, best-effort by contract) — the D1 write fire-and-forgets
   * and a failed write warns exactly as before, never failing the run.
   */
  private audit(type: string, payload: Record<string, unknown>): void {
    void (async () => {
      try {
        const port = await auditEventPort(this.env as unknown as { AGENT_DB?: unknown });
        if (!port) return;
        // Issue #1999 (D7): this service runs system-path executions
        // only (cron/bridge/scheduled), so every row it writes is a
        // system-principal row for the run owner — never a session
        // row, never a defaulted identity. G-AUD-3, applied.
        await port.create({
          id: crypto.randomUUID(),
          sessionId: this.userLogin,
          type,
          agent: "orchestrator",
          payload: { ...payload, principalKind: "system" },
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        // Issue #1999: an audit insertion failure is fail-visible,
        // never silent — the warn carries type + login on the
        // worker-log channel. The run's outcome is unchanged: the
        // audit store is the record, not the run.
        structuredLog.warn("scheduledTasks.audit_insertion_failed", {
          message: `[ScheduledTasksService] Audit insertion failed (type=${type}, login=${this.userLogin}): ${err instanceof Error ? err.message : String(err)}`,
          type,
          userLogin: this.userLogin,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
  }

  /**
   * Issue #1174 (#1173 S1): the scheduled-run auth guard. Delegates
   * the policy to etradeAuthPreflight (verify â†’ renew â†’ block) with
   * this host's seams: the episode dedup store rides platformDeps'
   * blob storage (the host DO storage, when the host supplied it) and
   * the alert/record path is the follow-up bridge plus a direct Slack
   * alert inside the guard. Never throws.
   *
   * Issue #3655: the guard is broker-aware. The tenant broker is
   * resolved FIRST (guardScheduledBrokerAuth, fail-closed): broker
   * etrade â€” or an unreadable/unconfigured selection, preserving
   * pre-#3655 behaviour â€” runs the E*TRADE preflight below,
   * unchanged. Any other broker verifies that broker's credentials
   * instead; a missing credential blocks loud with a coded,
   * broker-named message, and the E*TRADE preflight never runs for
   * a non-etrade broker. No episode alert fires for the broker
   * block (the E*TRADE episode-dedup machinery is E*TRADE-specific);
   * the coded failure is recorded on the run, and the options call
   * site treats alerted:false as a quiet recorded failure.
   *
   * Issue #2440: the run-as login resolves to its session identity
   * via the alias record before the guard runs, so tokens stored
   * under internal-id or alias-login keys resolve exactly as the
   * panel seam resolves them. The login is already trusted here â€”
   * it is the schedule's owner login â€” and an unresolvable login
   * yields an empty identity, keeping today's login-only lookup
   * (the helper never throws: a store blip falls back to {}).
   */
  private async guardScheduledAuth(
    userLogin: string,
    environment: TradingMode | undefined,
    kind: "stock" | "options",
    label: string,
    trace?: ScreenerTrace,
  ): Promise<{ blocked: true; error: string; alerted: boolean } | { blocked: false }> {
    const brokerGuard = await guardScheduledBrokerAuth({
      env: this.env,
      userLogin,
      orm: this.orm,
    });
    if (brokerGuard.blocked) {
      this.audit("broker.auth_blocked", {
        userLogin,
        kind,
        brokerId: brokerGuard.brokerId,
        code: brokerGuard.code,
        ...(trace
          ? {
              runId: trace.runId,
              scheduleId: trace.scheduleId,
              workflow: trace.workflow,
              stage: trace.stage,
            }
          : {}),
      });
      return { blocked: true, error: brokerGuard.error, alerted: false };
    }
    if (!brokerGuard.legacy) {
      return { blocked: false };
    }
    const blob = this.platformDeps?.blobStorage as unknown as AuthEpisodeStore | undefined;
    const store =
      blob && typeof blob.get === "function" && typeof blob.put === "function" ? blob : undefined;
    const identity = await etradeIdentityFromLogin(this.env, userLogin);
    const res = await guardScheduledETradeAuth({
      env: this.env,
      userLogin,
      environment,
      identity,
      store,
      bridge: this.followupScheduler,
      kind,
      label,
      trace,
    });
    if (res.blocked) {
      // Issue #2216: the audit event carries the trace fields, so the
      // run is attributable from the audit side too (the guard alert
      // and the failure legs carry the same trace from the message side).
      this.audit("etrade.auth_blocked", {
        userLogin,
        kind,
        alerted: res.alerted,
        ...(trace
          ? {
              runId: trace.runId,
              scheduleId: trace.scheduleId,
              workflow: trace.workflow,
              stage: trace.stage,
            }
          : {}),
      });
      return { blocked: true, error: res.error, alerted: res.alerted };
    }
    return { blocked: false };
  }

  /**
   * Issue #210: publish a screener event to the bus, registering the
   * Slack/email/webhook subscribers on first use. Never throws.
   */
  private screenerBus?: ScreenerEventBus;
  private async publishScreenerEvent(
    event: import("../events/screenerEvents").ScreenerEvent,
  ): Promise<ScreenerDeliveryConfigStatus | undefined> {
    try {
      // Issue #1123 S5b: the tracked pipeline is the preferred sink â€”
      // the run is recorded as a main job and chained (report â†’
      // deliveries â†’ notifications) exactly like an interactive
      // screen. The bus remains for hosts that don't wire the bridge.
      if (this.followupScheduler) {
        // Consolidation C4 (#1329): a chained event bridges fully â€”
        // options in chain mode, and any screener event carrying a
        // stage-chain config. Unchained options events stay
        // record-only (chainReport=false); their delivery stays on
        // the #223 direct path.
        await this.followupScheduler(
          screenerOutcomeFromEvent(event, this.env.APP_BASE_URL),
          this.userLogin,
          Boolean((event as { stageChain?: unknown }).stageChain) ||
            event.type.startsWith("screener."),
        );
        // Chained delivery owns its own errors â€” no bus-path config
        // status applies here.
        return undefined;
      }
      // Issue #1770 (slice B): the bus-path email config status for
      // the run's task result â€” only when this run requested email
      // (event recipient or the deployment default). The status
      // describes the deployment's transports, which the queue
      // consumer shares, so it holds for the queue path too.
      const emailTo =
        (event as { emailTo?: string }).emailTo ??
        (this.env as unknown as Record<string, unknown>).SCREENER_EMAIL_TO;
      const deliveryConfig = emailTo ? checkScreenerDeliveryConfig(this.env) : undefined;
      // Issue #1739: the durable queue is primary for the two
      // bus-subscribed event types (screener.completed / screener.failed
      // â€” screener.md Â§8.1). options.* events keep the legacy bus path:
      // they have no bus subscribers today, and their delivery stays on
      // the #223 direct path. The bus fallback below runs only when no
      // subscriber stream received the event, so an event is never
      // delivered twice and never lost in-process.
      if (event.type.startsWith("screener.")) {
        try {
          const ports = createMessagingPorts(this.env);
          if (ports) {
            const report = await ports.publisher.publish(toScreenerEnvelope(event, this.userLogin));
            if (report.deliveredTo.length > 0) {
              // Issue #1770 (slice C): the run outcome reaches the
              // observability sink on the queue leg too, exactly once.
              await writeScreenerEventTelemetry(this.env, this.userLogin, event);
              return deliveryConfig;
            }
            structuredLog.warn("scheduledTasks.queue_publish_no_subscriber", {
              message:
                "[ScheduledTasksService] queue publish reached no subscriber stream â€” falling back to the in-process bus.",
            });
          }
        } catch (err) {
          structuredLog.warn("scheduledTasks.queue_publish_failed", {
            message:
              "[ScheduledTasksService] queue publish failed, falling back to the in-process bus",
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      if (!this.screenerBus) {
        this.screenerBus = new ScreenerEventBus();
        registerScreenerPublishers(this.screenerBus, {
          env: this.env,
          orm: this.orm,
          userLogin: this.userLogin,
        });
      }
      await this.screenerBus.publish(event);
      // Issue #1770 (slice C): bus leg emits the same single
      // telemetry point; options.* events fold to nothing, so this
      // call is a no-op for them. The chained path above returns
      // before this point and never emits here â€” chained delivery
      // owns its own outcome reporting.
      if (event.type.startsWith("screener.")) {
        await writeScreenerEventTelemetry(this.env, this.userLogin, event);
      }
      return deliveryConfig;
    } catch (err) {
      structuredLog.warn("scheduledTasks.screener_event_publish_failed", {
        message: "[ScheduledTasksService] screener event publish failed",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Proactively renews E*TRADE OAuth 1.0a access tokens before midnight ET expiry
   */
  async autoRenewETradeTokens(
    targetUser?: string,
    targetEnv?: string,
  ): Promise<
    ScheduledTaskResult<{
      renewed: boolean;
      userLogin: string;
      expiresAt?: string;
      message?: string;
    }>
  > {
    const timestamp = new Date().toISOString();
    const user = targetUser || this.userLogin;

    try {
      // Issue #2442 S3: the run-as login resolves to its session identity
      // via the alias record before the token read, so tokens stored
      // under internal-id or alias-login keys resolve exactly as the
      // panel seam resolves them. The login is already trusted here â€”
      // it is the schedule's owner login â€” and an unresolvable login
      // yields an empty identity, keeping today's login-only lookup
      // (the helper never throws: a store blip falls back to {}).
      const identity = await etradeIdentityFromLogin(this.env, user);
      const storedTokens = await getStoredTokens(this.env, user, targetEnv, identity);
      if (!storedTokens) {
        return {
          success: true,
          taskType: "etrade_token_renewal",
          data: {
            renewed: false,
            userLogin: user,
            message: `No active E*TRADE tokens found in storage for user [${user}].`,
          },
          timestamp,
        };
      }

      const renewed = await renewETradeAccessToken(this.env, user, targetEnv, identity);
      if (!renewed) {
        this.audit("etrade.token_auto_renew_failed", {
          userLogin: user,
          environment: targetEnv || "default",
          reason: "Upstream renewal rejected or token already expired past midnight ET",
        });

        return {
          success: false,
          taskType: "etrade_token_renewal",
          error: `E*TRADE access token renewal rejected or expired for user [${user}].`,
          timestamp,
        };
      }

      this.audit("etrade.token_auto_renewed", {
        userLogin: user,
        environment: renewed.environment,
        storedAt: renewed.storedAt,
      });

      return {
        success: true,
        taskType: "etrade_token_renewal",
        data: {
          renewed: true,
          userLogin: user,
          expiresAt: renewed.storedAt,
          message: `E*TRADE access token renewed successfully for [${user}].`,
        },
        timestamp,
      };
    } catch (err: any) {
      this.audit("etrade.token_auto_renew_error", {
        userLogin: user,
        error: err.message,
      });

      return {
        success: false,
        taskType: "etrade_token_renewal",
        error: err.message || "Failed to renew E*TRADE access token",
        timestamp,
      };
    }
  }

  /**
   * Runs an autonomous market screen via ScreenerDoors (#261).
   * One agent owns all screening; E*TRADE-only data with honest failure.
   */
  /**
   * Issue #1355: scheduled stock screen as sharded jobs. This
   * branch does NOT run the screen â€” it submits the chain's first
   * shard (feed.nasdaq) through the orchestrator's async-job
   * submission port, and the executor's completion hooks advance
   * the chain (nasdaq â†’ etrade â†’ yahoo â†’ assemble â†’ pdf/xlsx/csv
   * â†’ store â†’ serve â†’ deliver). The monolithic path below is
   * untouched when the flag is absent; off runs keep today's
   * behaviour exactly.
   *
   * Composition supersedes the single-provider option here: the
   * feed shards fetch nasdaq (universe) + etrade (quotes) + yahoo
   * (gap-fill quotes for symbols etrade missed + history
   * technicals), and assemble merges them â€” the same dataset the
   * monolithic path screens, with per-element provenance.
   *
   * No screener.completed event is published at submission: the
   * run has no outcome yet, and publishing one would make the
   * follow-up bridge record a second main job + a second report
   * chain (double delivery). The engine job IS the record â€” its
   * completion announces via the tracked pipeline's delivered
   * notifications, and its store stage writes the mas_reports
   * rows. The caller (scheduledCallbacks) records last_runs with
   * the chain id (= the engine job id) and skips the canonical-row
   * write, which the store stage owns.
   *
   * Issue #4280 ([One engine] #3550 S5): submits through the one
   * engine seam (submit-only â€” the chain's submit-and-return
   * contract). The seam fails honestly with a coded WorkflowError
   * when the workflow port is unavailable; the run never executes
   * unsharded under a sharded label.
   */
  private async autonomousMarketScreenSharded(
    options: {
      sector?: string;
      universe?: string;
      maxItems?: number;
      userLogin?: string;
      environment?: TradingMode;
      trigger?: JobRunTrigger;
      emailTo?: string;
      slackChannel?: string;
      webhookUrl?: string;
      pushToSlack?: boolean;
      filters?: import("../types").StockScreenerFilter;
      stageChain?: import("../types").StageChainConfig;
      /** Issue #3655: the run's effective provider, recorded on the chain at submission. */
      provider?: import("../trading").StockScreenProvider;
      /** Issue #3655: tenant broker, recorded on the chain at submission. */
      brokerId?: import("../trading").BrokerId;
      /** Issue #3655: tenant data provider, recorded on the chain at submission. */
      dataProviderId?: string;
      /** Issue #3655: live/paper mode, recorded on the chain at submission. */
      mode?: "live" | "paper";
      /** Issue #3655 (effective mode): which resolver leg produced the mode â€” pin/selection/inference. */
      modeSource?: EffectiveModeSource;
    },
    userLogin: string,
    timestamp: string,
  ): Promise<ReturnType<ScheduledTasksService["autonomousMarketScreen"]>> {
    // Issue #2866: the sharded scheduled run is planned through
    // the one planner, like the monolithic path (Slice 5) â€” same
    // values (universe default from the externalized block, #5516,
    // sector precedence request >
    // filters > ALL), derived once instead of by hand. Issue
    // #4280 ([One engine] #3550 S5): the submission below is the
    // engine seam's submit-only entry (submitStockScreenViaEngine)
    // â€” the broker's chain start is retired; the engine job id
    // IS the chain id.
    const shardedPlan = planScheduledScreen(
      {
        sector: options.sector,
        filters: options.filters,
        universe: (options.universe as any) || undefined,
        provider: options.provider,
        trigger: options.trigger || "scheduled",
      },
      timestamp,
    );
    const universe = shardedPlan.universe;
    const sector = shardedPlan.sector;
    // Issue #4280 ([One engine] #3550 S5): the shard-submit port
    // guard is gone with the chain â€” the seam owns the unavailable
    // failure now (coded WorkflowError when the workflow port cannot
    // be built), and the try/catch below audits + rethrows it on the
    // same failure path. The run still never executes unsharded
    // under a sharded label.
    // Issue #1993: sharded chains bypass runScreen, so they never
    // acquire the run lock. Refuse submission while a monolithic run
    // holds it (probed on the same per-owner ScreenerDoors stub) or
    // while another chain for the same user + universe is still
    // active in this instance's mas_async_jobs rows (platformDeps.sql
    // is that same storage; absent, only the lock probe applies). A
    // refused submission returns the skipped shape the caller already
    // honors â€” no new run, no duplicate Slack partial.
    // Issue #2860 (Factor 8): both probes are
    // FAIL-CLOSED. A probe that cannot answer refuses the submission
    // (skippedReason "gate-unavailable", audited so the refusal is
    // visible) instead of proceeding ungated â€” the pre-#2860
    // availability choice is gone; the risk-accepted alternative
    // was not taken (user decision 2026-11-06).
    // Issue #4280: the probes still run first, unchanged — the
    // active-chain probe additionally guards the deploy-transition
    // window (a pre-migration chain still in flight). Issue #7131:
    // the seam's own in-flight probe (gate 2) is REMOVED with the DO
    // lock, so this chain lock probe is now the only in-flight guard
    // for scheduled submissions; the seam charges quota per run id
    // and starts each run under its own job id.
    // #5828: isScreenRunning DO probe deleted; admission is the D1 slot claim + engine idempotent start. Active-chain probe below remains fail-closed.
    if ((this.env as { AGENT_DB?: unknown })?.AGENT_DB) {
      let activeChain = false;
      try {
        // #2358 (#1976 step 4a): the gate's payload scan serves
        // through the async-job read port (activeJobPayloads in
        // src/data/asyncJobPorts.ts executes the same statement).
        const rows = (await createAsyncJobPorts(
          this.env,
        ).read.activeJobPayloads()) as unknown as Array<Record<string, unknown>>;
        activeChain = hasActiveChain(rows, userLogin, universe);
      } catch (err) {
        // Fail-closed (#2860 Factor 8): a gate read failure
        // refuses the submission â€” it must not wedge open a
        // second chain for the same user + universe.
        this.audit("screener.sharded_chain_gate_unavailable", {
          sector: sector || "ALL",
          universe,
          probe: "active-chain",
          error: err instanceof Error ? err.message : String(err),
        });
        structuredLog.warn("scheduledTasks.active_chain_probe_unavailable", {
          message:
            "[ScheduledTasksService] Active-chain probe unavailable; refusing sharded submission (fail-closed, #2860).",
          probe: "active-chain",
        });
        return {
          success: true,
          taskType: "market_screen",
          skipped: true,
          skippedReason: "gate-unavailable",
          sharded: true,
          timestamp,
        } as any;
      }
      if (activeChain) {
        return {
          success: true,
          taskType: "market_screen",
          skipped: true,
          skippedReason: "already-running",
          sharded: true,
          timestamp,
        } as any;
      }
    }
    // Issue #2860: the chainId is the submission attempt's
    // correlation id â€” generated before the try so the
    // catch's failed event can carry it too (a UUID
    // generation has no side effects, so this moves
    // nothing else). Issue #4280: the chain id IS the engine
    // job id (commandOverrides.jobId below), so the run reads
    // as one run in Workflow Runs.
    const chainId = crypto.randomUUID();
    try {
      // Issue #4280 ([One engine] #3550 S5): the sharded run
      // submits through the one engine seam (submit-only â€” the
      // chain's submit-and-return contract; the tick never
      // awaits the run). The delivery envelope + stageChain ride
      // the command to the deliver stage, where the follow-up
      // bridge serves + delivers with the chain's delays. The
      // overrides carry the fields the spec cannot express: the
      // effective provider, the sector, the maxItems cap, and
      // the broker/mode provenance the chain stamped on
      // submission. The dup, failure, audit, and
      // screen.started handling below is unchanged.
      const submitted = await (this.submitStockScreenViaEngine ?? submitStockScreenViaEngine)({
        env: this.env,
        spec: {
          source: "scheduled",
          trigger: "scheduled",
          deliver: true,
          // Issue #4278: StockScreenRunSpec.filters is required â€”
          // an absent filter set is the empty filter, same semantics.
          filters: options.filters ?? {},
          universe,
          jobId: chainId,
          asyncRequested: false,
          delivery: {
            ...(options.emailTo ? { emailTo: options.emailTo } : {}),
            ...(options.slackChannel ? { slackChannel: options.slackChannel } : {}),
            ...(options.webhookUrl ? { webhookUrl: options.webhookUrl } : {}),
            // The chain's default-on: scheduled runs push to Slack
            // unless the schedule says not to.
            pushToSlack: options.pushToSlack !== false,
          },
          ...(options.stageChain ? { stageChain: options.stageChain } : {}),
          userLogin,
        },
        userLogin,
        environment: options.environment,
        commandOverrides: {
          jobId: chainId,
          sector,
          ...(shardedPlan.provider ? { provider: shardedPlan.provider } : {}),
          ...(options.maxItems !== undefined ? { maxItems: options.maxItems } : {}),
          ...(options.brokerId ? { broker: options.brokerId } : {}),
          ...(options.mode ? { mode: options.mode } : {}),
          ...(options.modeSource ? { modeSource: options.modeSource } : {}),
        },
      });
      this.audit("screener.sharded_chain_submitted", {
        sector,
        universe,
        chainId,
        jobId: submitted.jobId,
        ...(options.brokerId ? { brokerId: options.brokerId } : {}),
        ...(options.dataProviderId ? { dataProviderId: options.dataProviderId } : {}),
        ...(options.mode ? { mode: options.mode } : {}),
        ...(options.modeSource ? { modeSource: options.modeSource } : {}),
        ...(options.provider ? { provider: options.provider } : {}),
      });
      // Issue #2860: the chain's submission IS its
      // screen.started â€” trace_id is the chainId, the
      // correlation id the whole chain's rows + logs
      // share. Completion is async (serve/deliver jobs),
      // so no screen.completed is emitted here; the
      // chain's completion surfaces via the job rows +
      // collation, not a second log line.
      logScreenRunEvent({
        event: "screen.started",
        trigger: options.trigger || "scheduled",
        universe,
        userLogin,
        traceId: chainId,
      });
      return {
        success: true,
        taskType: "market_screen",
        data: {
          totalScanned: 0,
          matchedCount: 0,
          opportunities: [],
          allStocks: [],
          sector,
          universe,
          provider: "sharded",
          sharded: true,
          chainId,
          // Issue #3655 (effective mode): the submission record
          // carries the same provenance as the chain itself, so the
          // callback run record reads the effective mode from the
          // result, never from the stored payload alone.
          ...(options.brokerId ? { brokerId: options.brokerId } : {}),
          ...(options.dataProviderId ? { dataProviderId: options.dataProviderId } : {}),
          ...(options.mode ? { mode: options.mode } : {}),
          ...(options.modeSource ? { modeSource: options.modeSource } : {}),
          notifications: {
            slack: options.pushToSlack !== false,
            email: Boolean(options.emailTo),
            webhook: Boolean(options.webhookUrl),
          },
        },
        timestamp,
      } as any;
    } catch (err: any) {
      // Issue #1851 (mirrors #1412): audit the submission attempt, then
      // RETHROW so the caller catch runs the full failure path (audit +
      // session message + screener.failed event) instead of returning a
      // silent {success:false}. The inner audit stays: it carries the
      // sharded flag (submission-attempt record), distinct from the caller
      // run-failure record.
      this.audit("screener.screen_failed", {
        sector: sector || "ALL",
        error: err.message,
        sharded: true,
        classification: classifyScreenFailure(err),
      });
      logScreenRunEvent({
        event: "screen.failed",
        trigger: options.trigger || "scheduled",
        universe,
        userLogin,
        traceId: chainId,
        classification: classifyScreenFailure(err),
        error: err.message,
      });
      throw err;
    }
  }

  /**
   * Issue #4624 â€” the tenant a delivery belongs to, resolved for the delivery
   * IDENTITY only (never for authorization). Best effort by design: an
   * unavailable commercial store, a missing account row, or a tenant mismatch
   * yields null, is audited, and leaves the identity `unscoped` â€” the run
   * itself never fails on this read.
   */
  private async resolveDeliveryTenant(userLogin: string): Promise<string | null> {
    try {
      const { createCommercialAdapter, ensureCommercialSchema } =
        await import("../data/createCommercialPorts");
      const { resolveTickTenant } = await import("./paidScreenSubmission");
      const commercial = createCommercialAdapter(this.env as { AGENT_DB?: unknown });
      if (!commercial) return null;
      await ensureCommercialSchema(commercial.db);
      const tenant = await resolveTickTenant(commercial, {
        userId: userLogin,
        env: this.env,
      });
      return tenant.tenantId ?? null;
    } catch (err) {
      this.audit("delivery.tenant_unresolved", {
        userLogin,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  async autonomousMarketScreen(
    options: {
      sector?: string;
      universe?: string;
      maxItems?: number;
      userLogin?: string;
      environment?: TradingMode;
      trigger?: JobRunTrigger;
      emailTo?: string;
      slackChannel?: string;
      webhookUrl?: string;
      pushToSlack?: boolean;
      /** Issue #2216: the arming schedule's id, when the caller knows it. */
      scheduleId?: string;
      filters?: import("../types").StockScreenerFilter;
      /** Issue #1499 (#940-E): id of a stored screener preset whose
       *  criteria filter this run. Resolved at RUN time (below), so
       *  preset edits apply to future runs without re-arming the
       *  schedule. When set, the preset's criteria REPLACE options.filters
       *  â€” a run never merges two filter sources. */
      presetId?: string;
      /** Issue #1007: data provider for the run, resolved at run time
       *  through resolveScheduledStockProvider â€” an unresolvable
       *  selection refuses the run with FAILURE_NO_SCREENING_PROVIDER
       *  (#3655 F6), never a default. "yahoo" runs the same pipeline
       *  over the Yahoo data-source adapter. */
      provider?: import("../trading").StockScreenProvider;
      /** Consolidation C3 (#1277): stage-chain config from the schedule
       *  payload â€” carried onto the run's events so the follow-up
       *  bridge stamps the run's stage jobs. */
      stageChain?: import("../types").StageChainConfig;
      /** Issue #1355: run this scheduled screen as sharded jobs
       *  (feed â†’ generate â†’ store â†’ serve â†’ deliver) instead of the
       *  monolithic runScreen path. Absent/false keeps today's
       *  behaviour exactly. */
      sharded?: boolean;
      /** Issue #2373 (slice C): schedule kind for paid routing â€”
       *  absent fails closed to recurring (coverage-only), exactly
       *  like the goal tick. Carried on the schedule payload by the
       *  schedule-creation guard in src/supra/supratik/doors/schedulesHandler.ts;
       *  legacy payloads without it are treated as recurring. */
      scheduleKind?: "one_off" | "recurring";
      /** Issue #2373 (slice C): human authorization at submission
       *  for a one-off run. Stock ticks never start a checkout (see
       *  the payment-decision block below), so an authorized one-off
       *  without coverage still skips â€” honestly, not charged. */
      authorizedAtSubmission?: boolean;
    } = {},
  ): Promise<
    ScheduledTaskResult<{
      totalScanned: number;
      matchedCount: number;
      opportunities: OpportunityStock[];
      allStocks: ScannedStock[];
      sector?: string;
      universe?: string;
      /** Issue #1007: provider that produced the run. */
      provider?: string;
      /** Issue #3655: tenant broker that produced the run. */
      brokerId?: string;
      /** Issue #3655: tenant data provider that produced the run. */
      dataProviderId?: string;
      /** Issue #3655: live/paper mode the run executed under. */
      mode?: "live" | "paper";
      /** Issue #3655 (effective mode): which resolver leg produced the mode â€” pin | selection | inference. */
      modeSource?: EffectiveModeSource;
      expectedCount?: number;
      pdfKey?: string;
      pdfStatus?: "generated" | "failed" | "skipped";
      pdfError?: string;
      xlsxKey?: string;
      xlsxStatus?: "generated" | "failed" | "skipped";
      xlsxError?: string;
      csvKey?: string;
      csvStatus?: "generated" | "failed" | "skipped";
      csvError?: string;
      /** Issue #1355: true when this result came from the sharded path. */
      sharded?: boolean;
      /** Issue #1355: the submitted chain's id (sharded runs only). */
      chainId?: string;
      notifications?: {
        slack?: boolean;
        email?: boolean;
        webhook?: boolean;
      };
    }>
  > {
    const timestamp = new Date().toISOString();
    // Issue #3655: the #1527 silent Yahoo fallback is REMOVED on this
    // path â€” a blocked provider fails loud and coded (below), never
    // screens another provider's data. Broker/provider/mode provenance
    // for the run is resolved inside the try, from the tenant
    // selections at RUN time. Declared here so the catch below can
    // name them on a failure even when resolution itself failed
    // (then they stay undefined â€” never a guessed value).
    let tenantProviders: import("../data/commercialPorts").TenantProviders | undefined;
    let effectiveProvider: import("../trading").StockScreenProvider | undefined;
    let runBrokerId: string | undefined;
    let runMode: "live" | "paper" | undefined;
    let runModeSource: EffectiveModeSource | undefined;
    // Issue #4624: the delivery tenant. A scheduled run delivers under
    // `<trigger>:<tenant>:<universe>:<minute>`; without the tenant, two
    // tenants of one login firing the same trigger + universe in the same
    // minute shared an identity, so the second delivery was suppressed as a
    // duplicate in mas_delivery_claims. Declared here because the FAILED
    // path delivers too (see the catch below).
    let deliveryTenantId: string | null = null;

    try {
      const userLogin = options.userLogin || this.userLogin;
      if (!userLogin) {
        throw new Error(
          "No authenticated account is associated with this scheduled screen. Open the schedules panel while signed in and run it again.",
        );
      }
      // Issue #4624: resolve the delivery tenant BEFORE the screen runs, so
      // both the completed and the failed delivery carry it. Best effort:
      // an unresolvable tenant yields null and the identity says `unscoped`
      // (audited), never a guessed tenant and never a failed run.
      deliveryTenantId = await this.resolveDeliveryTenant(userLogin);
      // Issue #2373 (slice C): monetization ON gates scheduled
      // stock screens at the tick, mirroring the goal tick's
      // admission stage â€” but as a payment DECISION, not a
      // workflow start. Scheduled stock runs execute through the
      // one-engine seam (#4278/#4280): the monolithic path starts
      // the stock screen workflow via runStockScreenViaEngine and
      // awaits its collation, and the sharded path submits the
      // engine job via submitStockScreenViaEngine, whose id is
      // the chain id â€” neither path is a direct
      // ScreenerDoors.runScreen call any more. No payment
      // workflow is ever started here and no one-off checkout is
      // available for stock schedules. Covered runs consume FIRST (subscription
      // included run, else credits) through the workflow's own
      // consume ports, then run exactly as today. Uncovered runs
      // skip, audited and explained â€” never charged unattended,
      // never run uncovered. A consume error skips too: unlike
      // the workflow's best-effort consume (the run is already
      // paid there), nothing is paid yet at this tick, so a failed
      // consume must not yield an uncovered run. A missing,
      // invalid, or UNAPPROVED stock price THROWS into the
      // run_failed path below (getApprovedPrice returns null for
      // #2547-proposed prices, exactly like a missing price â€” never
      // a code-constant fallback). No checkout contact is needed
      // on this path and none is invented: no checkout is ever
      // started, so the goal tick's skipped_no_checkout_contact
      // check (which guards its workflow start) has no stock
      // equivalent; the account read passes emailTo ?? "" only
      // as an identity field. Manual triggers (trigger "manual")
      // bypass this block entirely and keep today's behaviour.
      // Flag OFF â†’ this block is skipped and the run is exactly
      // as today.
      const effectiveTrigger = options.trigger || "scheduled";
      if (effectiveTrigger === "scheduled") {
        const monetizationOn = await (
          await import("../features/createFeatureFlagPort")
        )
          .createFeatureFlagPort(this.env)
          .isEnabled("monetization");
        if (monetizationOn) {
          const { createPriceCatalogueAdapter, ensurePriceCatalogueSchema } =
            await import("../data/createPriceCataloguePorts");
          const { createCommercialAdapter, ensureCommercialSchema } =
            await import("../data/createCommercialPorts");
          const { createSubscriptionAdapter, ensureSubscriptionSchema } =
            await import("../data/createSubscriptionPorts");
          const { submitPaidScreen } = await import("./paidScreenSubmission");
          const skipStock = (status: string, reason: string, priceUSD: number) => {
            this.audit("stock_screen.skipped_uncovered", {
              universe: options.universe || defaultUniverseId(),
              sector: options.sector || "ALL",
              sharded: Boolean(options.sharded),
              trigger: effectiveTrigger,
              status,
              reason,
              priceUSD,
            });
            return {
              success: true,
              taskType: "market_screen",
              skipped: true,
              skippedReason: status,
              timestamp,
              data: { status, reason, priceUSD, universe: options.universe || defaultUniverseId() },
            } as any;
          };
          // The ONE submitPaidScreen door owns price → stores →
          // tick tenant → account → coverage/action → direct
          // consume; this adapter supplies composition, audit, and
          // the consume itself. Covered runs proceed below exactly
          // as today; skips return audited; refusals throw into
          // run_failed (coverage unknown is not a skip).
          let commercialForConsume: ReturnType<typeof createCommercialAdapter> = null;
          const outcome = await submitPaidScreen({
            family: "stock",
            trigger: "scheduled",
            userId: userLogin,
            tenant: {
              kind: "account",
              env: this.env,
              onEnvDefaultFallback: (tenantId) =>
                this.audit("schedule.tick_tenant_env_fallback", {
                  family: "stock",
                  userLogin,
                  tenantId,
                  reason: "no stored account row for schedule owner",
                }),
            },
            pricing: {
              kind: "catalogue",
              resolve: async () => {
                const priceCatalogue = createPriceCatalogueAdapter(
                  this.env as { AGENT_DB?: unknown },
                );
                if (!priceCatalogue) {
                  throw new BusinessError(
                    "Price catalogue is unavailable; refusing to route a paid scheduled screen without operator price data.",
                  );
                }
                await ensurePriceCatalogueSchema(priceCatalogue.db);
                return priceCatalogue.getApprovedPrice("stock");
              },
              invalidCode: "price_unavailable",
              invalidMessage:
                "No valid approved stored price for family stock: refusing to route a paid scheduled screen (fail-closed).",
            },
            budgetCheck: { kind: "none" },
            // No checkout contact is needed on this path and none
            // is invented: emailTo rides account resolution only
            // as an identity field.
            emailPolicy: { kind: "identity_only", email: options.emailTo ?? "" },
            routing: {
              kind: "scheduled",
              scheduleKind: options.scheduleKind ?? "recurring",
              authorizedAtSubmission: options.authorizedAtSubmission,
              consume: {
                kind: "direct",
                consume: async (coverage, priceUSD) => {
                  if (!commercialForConsume) {
                    throw new BusinessError(
                      "Commercial account store is unavailable; refusing to route a paid scheduled screen without verified coverage.",
                    );
                  }
                  if (coverage === "subscription_included") {
                    await commercialForConsume.consumeIncludedRun(userLogin);
                  } else if (coverage === "credits") {
                    await commercialForConsume.consumeCredits(userLogin, priceUSD);
                  }
                },
                oneOffUnavailableSkip: {
                  status: "skipped_one_off_unavailable",
                  reason:
                    "One-off checkout is unavailable for scheduled stock screens: the chain/monolithic run cannot ride the payment workflow, so an uncovered one-off scheduled stock run is skipped rather than charged unattended. Run it manually via the paid screen seam or use a covered recurring schedule.",
                },
                consumeFailedSkip: (err) => ({
                  status: "skipped_consume_failed",
                  reason: `Scheduled stock run coverage could not be consumed (${err instanceof Error ? err.message : String(err)}); skipped rather than running uncovered.`,
                }),
              },
            },
            stores: async () => {
              const commercial = createCommercialAdapter(this.env as { AGENT_DB?: unknown });
              const subscriptions = createSubscriptionAdapter(this.env as { AGENT_DB?: unknown });
              if (!commercial || !subscriptions) return null;
              await ensureCommercialSchema(commercial.db);
              await ensureSubscriptionSchema(subscriptions.db);
              commercialForConsume = commercial;
              return { commercial, subscriptions };
            },
            storesUnavailable: () => ({
              code: "commercial_store_unavailable",
              message:
                "Commercial account store is unavailable; refusing to route a paid scheduled screen without verified coverage.",
            }),
            buildCommand: () => {
              throw new BusinessError(
                "submitPaidScreen: scheduled stock consume starts no workflow command.",
              );
            },
            awaitOutcome: { kind: "none" },
          });
          if (outcome.kind === "refused") throw new BusinessError(outcome.message);
          if (outcome.kind === "skipped") {
            return skipStock(outcome.status, outcome.reason, outcome.priceUSD);
          }
          // Covered (consumed, or grant): proceed with the run below.
        }
      }
      // Issue #1499 (#940-E): a schedule's presetId resolves at RUN time
      // against the caller's own presets, before any broker work â€” so a
      // missing, foreign, unreadable, or wrong-asset-class preset fails
      // this run loudly through the catch below (audit + session
      // message + failure broadcast), never as a silent unfiltered run.
      // The resolved criteria replace options.filters for both the
      // sharded and the monolithic dispatch below.
      let screenFilters = options.filters;
      if (options.presetId !== undefined) {
        const resolved = await resolvePresetFilter(this.env as never, userLogin, options.presetId); // #7893 D1
        if (!resolved.ok) {
          throw new Error(resolved.error);
        }
        if (resolved.assetClass !== "stocks") {
          throw new Error(
            `Preset "${options.presetId}" is an options preset and cannot filter a stock screen.`,
          );
        }
        screenFilters = resolved.criteria as import("../types").StockScreenerFilter;
      }
      // Issue #17: the portfolio-context flag is read at run time
      // (settings live in the orchestrator's storage, which this
      // service's platformDeps.sql points at). No sql host means no
      // settings read, which the flag contract reads as OFF â€” never
      // as an error. The sharded chain below does not carry this
      // flag yet (its ShardChainContext has no field for it), so a
      // sharded scheduled run simply runs unmodified; the
      // monolithic path â€” the default â€” carries it.
      const portfolioContext = resolveAgentDbBinding(this.env)
        ? await isPortfolioContextEnabled(settingReadFromEnv(this.env))
        : false;
      // Issue #3655: the effective provider resolves from the tenant's
      // dataProviderId at RUN time (explicit payload provider wins;
      // see resolveScheduledStockProvider), so a later change of the
      // tenant selection applies to future runs without re-arming.
      // The guard runs only for etrade-provider runs â€” Yahoo/Alpaca
      // runs never touch the broker (#1007 pattern). A blocked run
      // FAILS LOUD with the guard's coded error: the #1527 silent
      // whole-run Yahoo fallback is gone on this path.
      const tenantProvidersResolved = await resolveTenantProviders(this.env);
      tenantProviders = tenantProvidersResolved;
      const effectiveProviderResolved = resolveScheduledStockProvider(
        options.provider,
        tenantProvidersResolved.dataProviderId,
      );
      effectiveProvider = effectiveProviderResolved;
      // Issue #3655 (F6): the broker resolves through the platform
      // resolver (resolveTenantBroker) â€” one default, never an
      // inline legacy default.
      const runBrokerIdResolved = await resolveTenantBroker(this.env);
      runBrokerId = runBrokerIdResolved;
      const runModeResolved = await resolveScheduledEffectiveMode({
        env: this.env,
        brokerId: runBrokerIdResolved,
        environment: options.environment,
      });
      // Issue #3655: the run records the EFFECTIVE mode, not the
      // schedule's stated environment â€” an Alpaca deployment pin
      // (ALPACA_TRADING_TYPE=live) beats a TEST schedule, so the
      // record must say live with source "pin", never "paper".
      runMode = runModeResolved?.mode;
      runModeSource = runModeResolved?.modeSource;
      if (effectiveProviderResolved === "etrade") {
        const guard = await this.guardScheduledAuth(
          userLogin,
          options.environment,
          "stock",
          `${options.universe || defaultUniverseId()} stock screen`,
          {
            scheduleId: options.scheduleId,
            // Issue #5175 slice 3: the auth-guard trace run id mints
            // through the one leaf minter. It is an audit-payload
            // correlation label (fresh per fire), not an idempotency
            // key — the universe + timestamp payload rides the
            // sibling fields, unchanged.
            runId: newRunId(),
            workflow: "autonomousMarketScreen",
            trigger: options.trigger ?? "scheduled",
            stage: "auth guard",
            firedAt: timestamp,
            runAs: userLogin,
            universe: options.universe || defaultUniverseId(),
          },
        );
        if (guard.blocked) {
          throw new Error(guard.error);
        }
      }
      // Issue #1355: sharded execution. The monolithic path below is
      // untouched when the flag is absent â€” off runs keep today's
      // behaviour exactly.
      // Issue #3655: the sharded chain carries the run's effective
      // provider + broker + mode (recorded at submission, see
      // autonomousMarketScreenSharded). The sharded STOCK feed itself
      // (planNextFeedShard nasdaq â†’ etrade â†’ yahoo) cannot yet follow
      // the provider without redesign â€” named limitation in the #3655
      // PR body, never silently left as E*TRADE.
      if (options.sharded) {
        // Issue #1412: await (do not bare-return) so a rejection from
        // the sharded path â€” e.g. the missing-port throw above â€” is
        // caught by this function's catch instead of escaping to the
        // caller. A bare `return` of a rejected promise bypasses the
        // enclosing try/catch in an async function.
        return await this.autonomousMarketScreenSharded(
          {
            ...options,
            provider: effectiveProviderResolved,
            brokerId: runBrokerIdResolved,
            dataProviderId: tenantProvidersResolved.dataProviderId,
            mode: runModeResolved?.mode,
            modeSource: runModeResolved?.modeSource,
            filters: screenFilters,
          },
          userLogin,
          timestamp,
        );
      }
      // Issue #2865: the monolithic scheduled run is the broker's
      // sync branch (asyncRequested false â†’ broker null â†’ sync) and
      // is planned through the one planner â€” sector, universe,
      // provider, and fallback marker resolve here, not by hand.
      // Values are identical to the hand-derived ones above:
      // the planner's sector/universe/provider/fallback resolution
      // is the same derivation runScreenInner used, with the provider
      // now required (#4431) â€” the scheduled path resolves it first
      // (#3655 F6), so the planner never meets a missing one here.
      // The fallbackâ†’yahoo rule is the planner's verbatim copy.
      const scheduledPlan = planScheduledScreen(
        {
          sector: options.sector,
          filters: screenFilters,
          universe: (options.universe as any) || undefined,
          provider: effectiveProviderResolved,
          trigger: options.trigger || "scheduled",
          // Issue #4415: the dispatching schedule rides the chain, so every
          // shard can stamp it as provenance.
          ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
        },
        timestamp,
      );
      // Issue #4278: the monolithic scheduled run goes through
      // the one engine seam (was getScreenerDoors(userLogin)
      // .runScreen). Spec: source scheduled, trigger scheduled,
      // deliver false â€” delivery stays the service's
      // publishScreenerEvent bus path below, exactly as before.
      // The overrides carry the fields the spec cannot express:
      // the effective provider, the sector, the
      // maxSymbols cap, and the broker/mode provenance the direct
      // call stamped on the request. The dup, failure, audit, and
      // bus-publication handling below is unchanged.
      const {
        results: [result],
      } = await (this.runStockScreenViaEngine ?? runStockScreenViaEngine)({
        env: this.env,
        spec: {
          source: "scheduled",
          trigger: "scheduled",
          deliver: false,
          // Issue #4278: StockScreenRunSpec.filters is required
          // (the direct runScreen call accepted undefined) â€” an
          // absent filter set is the empty filter, same semantics.
          filters: screenFilters ?? {},
          universe: scheduledPlan.universe,
          // Issue #5175 slice 3: the scheduled screen's job id mints
          // through the one leaf minter. It is minted once per fire
          // (the timestamp was fresh per fire) and flows to the
          // engine job definition + `workflow:<jobId>` delivery id,
          // both opaque — nothing parses the legacy
          // `screener:scheduled:<universe>:<timestamp>` shape.
          jobId: newRunId(),
          asyncRequested: false,
          delivery: {},
          userLogin,
        },
        userLogin,
        environment: options.environment,
        portfolioContext,
        commandOverrides: {
          ...(scheduledPlan.provider ? { provider: scheduledPlan.provider } : {}),
          sector: scheduledPlan.sector,
          ...(options.maxItems !== undefined ? { maxSymbols: options.maxItems } : {}),
          ...(runBrokerIdResolved ? { broker: runBrokerIdResolved } : {}),
          ...(runModeResolved
            ? { mode: runModeResolved.mode, modeSource: runModeResolved.modeSource }
            : {}),
        },
      });

      if (result.skippedDuplicate) {
        return { success: true, taskType: "market_screen", skipped: true, timestamp } as any;
      }

      if (!result.success) {
        throw new Error(result.error || "Stock screen unavailable");
      }

      // Audit every run (not just ones with hits) so "Recent autonomous
      // actions" shows the full history, including quiet runs.
      // Issue #1527: the audit names the run's provider and, for a
      // fallback run, the marker â€” the fallback is visible in history.
      this.audit("screener.run_completed", {
        runId: `screener:${result.timestamp || timestamp}`,
        screenType: "stock",
        runType: result.trigger || options.trigger || "scheduled",
        sector: result.sector,
        universe: result.universe,
        provider: result.provider,
        brokerId: runBrokerIdResolved,
        dataProviderId: tenantProvidersResolved.dataProviderId,
        ...(runModeResolved
          ? { mode: runModeResolved.mode, modeSource: runModeResolved.modeSource }
          : {}),
        totalScanned: result.totalScanned,
        matchedCount: result.matchedCount,
        opportunityCount: result.opportunities.length,
        symbols: result.opportunities.map((s) => s.symbol),
      });
      if (result.opportunities.length > 0) {
        this.audit("screener.opportunities_detected", {
          sector: result.sector,
          universe: result.universe,
          count: result.opportunities.length,
          symbols: result.opportunities.map((s) => s.symbol),
        });
      }

      // Issue #210: publish to the event bus so Slack/email/webhook
      // subscribers can harvest the results.
      // Issue #1770 (slice B): the bus-path delivery-config status
      // rides the run result so a missing email transport is visible
      // on the run, not a silent skip.
      const deliveryConfig = await this.publishScreenerEvent({
        type: "screener.completed",
        timestamp,
        universe: result.universe,
        trigger: options.trigger || "scheduled",
        expectedCount: result.expectedCount,
        pdfKey: result.pdfKey,
        pdfStatus: result.pdfStatus,
        pdfError: result.pdfError,
        xlsxKey: result.xlsxKey,
        xlsxStatus: result.xlsxStatus,
        xlsxError: result.xlsxError,
        csvKey: result.csvKey,
        csvStatus: result.csvStatus,
        csvError: result.csvError,
        deliveryId: scheduledDeliveryIdentity({
          tenantId: deliveryTenantId,
          trigger: options.trigger || "scheduled",
          universe: result.universe,
          timestamp,
        }),
        sector: result.sector || options.sector || "ALL",
        totalScanned: result.totalScanned,
        matchedCount: result.matchedCount,
        opportunities: result.opportunities,
        filterSummary: result.filterSummary,
        stageChain: options.stageChain,
        // Issue #3313: the arming schedule rides the event so the
        // outcome joins the bridge record to its schedule.
        scheduleId: options.scheduleId,
        emailTo: options.emailTo,
        slackChannel: options.slackChannel,
        webhookUrl: options.webhookUrl,
        rejections: result.rejections,
        ...(result.partial
          ? {
              partial: {
                quotedCount: result.partial.quotedCount,
                requestedCount: result.partial.requestedCount,
                failedSymbols: result.partial.failedSymbols,
                failureReasons: result.partial.failureReasons,
              },
            }
          : {}),
      });

      return {
        success: true,
        taskType: "market_screen",
        data: {
          totalScanned: result.totalScanned,
          matchedCount: result.matchedCount,
          opportunities: result.opportunities,
          allStocks: result.allStocks,
          sector: result.sector,
          universe: result.universe,
          provider: result.provider,
          brokerId: runBrokerIdResolved,
          dataProviderId: tenantProvidersResolved.dataProviderId,
          ...(runModeResolved
            ? { mode: runModeResolved.mode, modeSource: runModeResolved.modeSource }
            : {}),
          expectedCount: result.expectedCount,
          pdfKey: result.pdfKey,
          pdfStatus: result.pdfStatus,
          pdfError: result.pdfError,
          xlsxKey: result.xlsxKey,
          xlsxStatus: result.xlsxStatus,
          xlsxError: result.xlsxError,
          csvKey: result.csvKey,
          csvStatus: result.csvStatus,
          csvError: result.csvError,
          notifications: {
            slack: options.pushToSlack !== false,
            email: Boolean(options.emailTo),
            webhook: Boolean(options.webhookUrl),
          },
          ...(deliveryConfig ? { deliveryConfig } : {}),
        },
        timestamp,
      };
    } catch (err: any) {
      // Failure surfacing (issue #112): screen failures used to vanish â€”
      // no audit event, no session message â€” unlike options analysis.
      // Audit and surface them symmetrically.
      // Issue #1527: a fallback run that itself fails takes this same
      // path; the audit names the fallback so the failure record
      // shows it was a fallback attempt, not an E*TRADE-live failure.
      this.audit("screener.screen_failed", {
        runId: `screener:${timestamp}`,
        screenType: "stock",
        runType: options.trigger || "scheduled",
        sector: options.sector || "ALL",
        error: err.message,
        // Issue #3655 (F6): the typed failure code rides the audit
        // (mirror of #2065 on the goal-screen catch), so a refused
        // run is diagnosable without log access.
        ...(typeof err?.code === "string" ? { errorCode: err.code } : {}),
        ...(effectiveProvider ? { provider: effectiveProvider } : {}),
        ...(runBrokerId ? { brokerId: runBrokerId } : {}),
        ...(tenantProviders?.dataProviderId
          ? { dataProviderId: tenantProviders.dataProviderId }
          : {}),
        ...(runMode
          ? { mode: runMode, ...(runModeSource ? { modeSource: runModeSource } : {}) }
          : {}),
      });

      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content: `âš ï¸ Scheduled Market Screen failed for sector ${options.sector || "ALL"}: ${err.message || "Market screener execution error"}`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }

      // Issue #210: publish the failure so subscribers can notify.
      // Issue #1770 (slice B): same delivery-config status as the
      // success path, so a failed run that also lost its email
      // notice names the missing transport.
      const deliveryConfig = await this.publishScreenerEvent({
        type: "screener.failed",
        timestamp,
        universe: options.universe || defaultUniverseId(),
        trigger: options.trigger || "scheduled",
        deliveryId: scheduledDeliveryIdentity({
          tenantId: deliveryTenantId,
          trigger: options.trigger || "scheduled",
          universe: options.universe || defaultUniverseId(),
          timestamp,
        }),
        sector: options.sector || "ALL",
        error: err.message || "Market screener execution error",
        stageChain: options.stageChain,
        // Issue #3313: as on the completed event â€” a failed run
        // joins its schedule too.
        scheduleId: options.scheduleId,
        emailTo: options.emailTo,
        slackChannel: options.slackChannel,
        webhookUrl: options.webhookUrl,
      });

      return {
        success: false,
        taskType: "market_screen",
        error: err.message || "Market screener execution error",
        ...(deliveryConfig ? { deliveryConfig } : {}),
        timestamp,
      };
    }
  }

  /**
   * Consolidation C1 (issue #1201, epic #1151 R1): runs a goal-driven
   * screen (Phase 1 scenario + Phase 3 semantics through the Phase 0
   * registry) via the goal workflow â€” the same one-agent-owns-screening
   * delegation as autonomousMarketScreen. Issue #4280 ([One engine]
   * #3550 S5): the workflow is THE path (chain mode included) â€”
   * canonical recording (mas_reports + screening activity log) and
   * optional Phase 6 channel delivery happen inside the workflow's
   * store + deliver stages; the direct registry-leg path is
   * retired. The run is ledger-idempotent on its minute slot, so a
   * duplicate scheduled delivery reports skipped, exactly like the
   * market screen. Failure contract mirrors autonomousMarketScreen
   * (issue #112): audit + session message + a failure result,
   * never a silent vanish.
   */
  async autonomousGoalScreen(
    options: {
      goalKind?: string;
      direction?: string;
      scenarioId?: string;
      symbols?: string[];
      assetClasses?: ("stocks" | "options")[];
      userLogin?: string;
      environment?: TradingMode;
      trigger?: "manual" | "scheduled";
      emailTo?: string;
      /** Issue #2216: the arming schedule's id, when the caller knows it. */
      scheduleId?: string;
      /** Issue #2186: schedule kind for paid routing â€” absent fails
       *  closed to recurring (coverage-only). No caller sets this yet. */
      scheduleKind?: "one_off" | "recurring";
      /** Issue #2186: human authorization at submission for a one-off
       *  run. No caller sets this yet. */
      authorizedAtSubmission?: boolean;
      slackChannel?: string;
      pushToSlack?: boolean;
      /** Consolidation C4 (#1329): per-record stage-chain config â€” a
       *  completed goal screen bridges generate + serve (canonical
       *  report adoption). Consolidation #1236 chains delivery too:
       *  in chain mode the direct Phase 6 delivery is suppressed and
       *  the bridge carries deliverViaChain=true, so the artifact is
       *  delivered exactly once, by the chain. Absent â‡’ unbridged. */
      stageChain?: StageChainConfig;
    } = {},
  ): Promise<
    ScheduledTaskResult<{
      taskId: string;
      status?: string;
      hits?: number;
      goalKind?: string;
      /** Issue #4436: the run's explicit data mode, when the
       *  stock leg runs under one (replaces the #1571/#1527
       *  E*TRADE-named fallback marker — the mode is named on the
       *  run, never a fallback from a named broker). */
      yahooDataMode?: import("../supra/supraflo/workflows/stockScreenPlanner").YahooDataMode;
      /** Issue #1996: workflow run id when the run was submitted to
       *  the unified run-request path instead of executing direct. */
      workflowId?: string;
    }>
  > {
    const timestamp = new Date().toISOString();
    // Issue #4436 (replaces the #1571 whole-run fallback marker):
    // the explicit data mode for this run, set when the
    // E*TRADE guard blocks a stocks-requesting goal run. The run
    // then runs its stock leg entirely on the delayed-quote
    // provider under the full-dataset testing mode — delayed
    // quotes, stocks only — named on the run, never an implicit
    // substitution from a named broker. Declared here so the catch
    // below can name it on a mode-run failure.
    let yahooDataMode: import("../supra/supraflo/workflows/stockScreenPlanner").YahooDataMode | undefined;
    try {
      const userLogin = options.userLogin || this.userLogin;
      if (!userLogin) {
        throw new Error(
          "No authenticated account is associated with this scheduled goal screen. Open the schedules panel while signed in and run it again.",
        );
      }
      if (!this.orm) {
        throw new Error("Goal-screen schedules require the ORM-backed schedule service.");
      }
      const { GOAL_KINDS, buildScenario } = await import("./goalScenarioEngine");
      const runtime = await import("./screeningRuntime");
      let scenario: ReturnType<typeof buildScenario>;
      let scenarioSource: "built" | "stored";
      if (options.scenarioId) {
        const store = await import("./goalScenarioStore");
        await store.ensureGoalScenarioTables(undefined, this.env);
        const record = await store.getScenario(undefined, userLogin, options.scenarioId, this.env);
        if (!record) {
          throw new Error(
            `Stored scenario '${options.scenarioId}' was not found for this account.`,
          );
        }
        const goal = await store.getGoal(undefined, userLogin, record.goalId, this.env);
        if (!goal) {
          throw new Error(
            `The goal owning scenario '${options.scenarioId}' was not found for this account.`,
          );
        }
        scenario = runtime.scenarioFromStoredRecord(goal, record);
        scenarioSource = "stored";
      } else {
        if (!options.goalKind || !(GOAL_KINDS as readonly string[]).includes(options.goalKind)) {
          throw new Error(`goalKind must be one of: ${GOAL_KINDS.join(", ")}.`);
        }
        const outlooks = ["bullish", "bearish", "volatile", "range_bound", "unknown"];
        if (options.direction !== undefined && !outlooks.includes(options.direction)) {
          throw new Error(`direction must be one of: ${outlooks.join(", ")}.`);
        }
        scenario = buildScenario({
          goalKind: options.goalKind as (typeof GOAL_KINDS)[number],
          portfolioRef: { kind: "hypothetical" },
          ...(options.direction
            ? { direction: options.direction as ReturnType<typeof buildScenario>["direction"] }
            : {}),
        });
        scenarioSource = "built";
      }
      const trigger = options.trigger || "scheduled";
      const idempotencyKey =
        trigger === "scheduled"
          ? `goal-screen:scheduled:${userLogin}:${scenario.goalKind}:${timestamp.slice(0, 16)}`
          : `goal-screen:manual:${userLogin}:${scenario.goalKind}:${timestamp}`;
      // Consolidation #1236: in chain mode the direct Phase 6 delivery
      // is suppressed â€” the bridge below carries deliverViaChain=true
      // so the chain delivers exactly once to the same recipients.
      // Direct delivery (immediate text, draft-marked, no hold) and
      // chain delivery (followup.deliver, immediate post-#1347) share
      // the immediate-send posture, so chaining changes timing
      // (deliverDelaySeconds) and text format (generic followup text,
      // no hit list), not the hold semantics. Unchained runs keep the
      // direct path byte-identical.
      const directChannels: ("email" | "slack")[] = [
        ...(options.emailTo ? ["email" as const] : []),
        ...(options.pushToSlack || options.slackChannel ? ["slack" as const] : []),
      ];
      // Issue #4280 ([One engine] #3550 S5): chain mode no longer
      // takes a direct path â€” the workflow's deliver stage bridges
      // with the stage chain (deliverViaChain=true) so the chain
      // delivers exactly once to the same recipients. Direct
      // delivery (immediate text, draft-marked, no hold) and
      // chain delivery (followup.deliver, immediate post-#1347)
      // share the immediate-send posture, so chaining changes
      // timing (deliverDelaySeconds) and text format (generic
      // followup text, no hit list), not the hold semantics.
      // Issue #4436 (replaces the #1571 E*TRADE-to-Yahoo fallback):
      // the goal path never went through the scheduled auth guard
      // - unlike the market and options screens, which both
      // pre-flight it. A stocks-requesting goal run now guards
      // too: when E*TRADE auth is dead it runs its stock leg
      // entirely on the delayed-quote provider under the explicit
      // full-dataset testing mode (delayed quotes, stocks only),
      // with the mode named on the run. The guard's deduped
      // episode alert already fired inside the guard; a mode-run
      // success emits no failure notice. Options-only runs never
      // consult the guard - there is no stock leg to run on the
      // delayed-quote provider, and the options path is unchanged
      // (stocks only, per the 2026-10-25 ruling). A mode run that
      // itself fails takes the normal failure path in the catch
      // below.
      const stocksRequested = !options.assetClasses || options.assetClasses.includes("stocks");
      if (stocksRequested) {
        const guard = await this.guardScheduledAuth(
          userLogin,
          options.environment,
          "stock",
          "goal screen",
          {
            scheduleId: options.scheduleId,
            // Issue #5175 slice 3: same leaf mint as the stock-screen
            // auth-guard trace above — an audit-payload correlation
            // label, fresh per fire.
            runId: newRunId(),
            workflow: "autonomousGoalScreen",
            trigger: options.trigger ?? "scheduled",
            stage: "auth guard",
            firedAt: timestamp,
            runAs: userLogin,
          },
        );
        if (guard.blocked) {
          yahooDataMode = "full-dataset";
          this.audit("goal_screen.run_fallback", {
            kind: "stock",
            goalKind: scenario.goalKind,
            yahooDataMode,
            reason: "etrade-auth-dead",
            error: guard.error,
          });
        }
      }
      // Issue #1996 (#1972 slice 1): workflow submission for
      // scheduled goal screens. Only when NOT in chain mode:
      // the chain bridge below needs the completed result (its
      // canonicalReportId + counts) to bridge generate + serve,
      // and a queued run has no result to bridge â€” chain mode
      // keeps direct behavior byte-identical. A null start
      // (no workflow binding, no projection store, start
      // error) falls through to the direct path unchanged.
      // Issue #1997: the workflow-first path above is
      // flag-gated. Flag OFF â†’ the block is skipped and the
      // run goes direct (scheduled runs return to direct by
      // default until the flag is enabled). Flag ON â†’ the
      // workflow is REQUIRED: a failed start throws, so the
      // tick records a failure (run_failed audit) instead of
      // silently running direct.
      // Issue #2186 (slice 10): monetization ON gates scheduled goal
      // screens before any workflow or direct start. Covered runs go
      // through PaymentWorkflow (re-check + consume + start); uncovered
      // recurring/unstated runs are skipped, audited, and explained â€”
      // never an unattended charge, never a free run. Chain mode has
      // no paid path (a queued run has no result to bridge), so it
      // skips the same way. An account/store failure THROWS into the
      // tick's run_failed path below â€” coverage unknown is not a skip.
      // CROSS-LANE (CTO review): this block sits ahead of the
      // CTO-owned workflow-first block (#1997) and returns/throws
      // before it; it does not change the free-path workflow start,
      // audit, or direct fall-through below.
      const monetizationOn = await (
        await import("../features/createFeatureFlagPort")
      )
        .createFeatureFlagPort(this.env)
        .isEnabled("monetization");
      if (monetizationOn) {
        const { createCommercialAdapter, ensureCommercialSchema } =
          await import("../data/createCommercialPorts");
        const { createSubscriptionAdapter, ensureSubscriptionSchema } =
          await import("../data/createSubscriptionPorts");
        const { submitPaidScreen } = await import("./paidScreenSubmission");
        const { buildGoalScreenCommand } = await import("./goalScreenWorkflowSubmission");
        const { createPriceCatalogueAdapter, ensurePriceCatalogueSchema } =
          await import("../data/createPriceCataloguePorts");
        const skipPaid = (status: string, reason: string, priceUSD: number) => {
          this.audit("goal_screen.skipped_uncovered", {
            goalKind: scenario.goalKind,
            jobId: idempotencyKey,
            trigger,
            status,
            reason,
            priceUSD,
          });
          return {
            success: true,
            taskType: "goal_screen",
            skipped: true,
            timestamp,
            data: { taskId: idempotencyKey, status, reason, priceUSD, goalKind: scenario.goalKind },
          } as any;
        };
        // The ONE submitPaidScreen door owns price → stores →
        // tick tenant → account → coverage/action → checkout
        // contact → command → payment-workflow start; this adapter
        // supplies composition, audit, and skip shaping. Refusals
        // throw into run_failed (coverage unknown is not a skip).
        // Issue #2185/#2373: the goal price is the operator
        // catalogue's APPROVED price (#2547), never a code constant.
        const outcome = await submitPaidScreen({
          family: "goal",
          trigger: "scheduled",
          userId: userLogin,
          tenant: {
            kind: "account",
            env: this.env,
            onEnvDefaultFallback: (tenantId) =>
              this.audit("schedule.tick_tenant_env_fallback", {
                family: "goal",
                userLogin,
                tenantId,
                reason: "no stored account row for schedule owner",
              }),
          },
          pricing: {
            kind: "catalogue",
            resolve: async () => {
              const priceCatalogue = createPriceCatalogueAdapter(
                this.env as { AGENT_DB?: unknown },
              );
              if (!priceCatalogue) {
                throw new BusinessError(
                  "Price catalogue is unavailable; refusing to route a paid scheduled screen without operator price data.",
                );
              }
              await ensurePriceCatalogueSchema(priceCatalogue.db);
              return priceCatalogue.getApprovedPrice("goal");
            },
            invalidCode: "price_unavailable",
            invalidMessage:
              "No valid approved stored price for family goal: refusing to route a paid scheduled screen (fail-closed).",
          },
          budgetCheck: { kind: "none" },
          emailPolicy: {
            kind: "scheduled_contact",
            email: options.emailTo,
            missingSkip: {
              status: "skipped_no_checkout_contact",
              reason:
                "Scheduled goal run has no checkout contact (emailTo); refusing to start a payment workflow with an invented address.",
            },
          },
          routing: {
            kind: "scheduled",
            scheduleKind: options.scheduleKind,
            authorizedAtSubmission: options.authorizedAtSubmission,
            consume: { kind: "workflow" },
          },
          stores: async () => {
            const commercial = createCommercialAdapter(this.env as { AGENT_DB?: unknown });
            const subscriptions = createSubscriptionAdapter(this.env as { AGENT_DB?: unknown });
            if (!commercial || !subscriptions) return null;
            await ensureCommercialSchema(commercial.db);
            await ensureSubscriptionSchema(subscriptions.db);
            return { commercial, subscriptions };
          },
          storesUnavailable: () => ({
            code: "commercial_store_unavailable",
            message:
              "Commercial account store is unavailable; refusing to route a paid scheduled screen without verified coverage.",
          }),
          buildCommand: ({ tenantId }) =>
            buildGoalScreenCommand({
              jobId: idempotencyKey,
              source: "scheduled-tasks",
              trigger,
              userLogin,
              tenantId,
              scenario,
              scenarioSource,
              ...(options.assetClasses ? { assetClasses: options.assetClasses } : {}),
              ...(options.symbols ? { symbols: options.symbols } : {}),
              ...(directChannels.length > 0 ? { deliverChannels: directChannels } : {}),
              ...(options.emailTo ? { emailTo: options.emailTo } : {}),
              ...(options.environment ? { environment: options.environment } : {}),
              ...(yahooDataMode ? { provider: "yahoo" as const, yahooDataMode } : {}),
            }),
          paymentBinding: paymentWorkflowBinding(this.env) as
            import("../supra/supraflo/ports/paymentWorkflowSubmission").PaymentWorkflowBinding | undefined,
          awaitOutcome: { kind: "none" },
        });
        if (outcome.kind === "refused") throw new BusinessError(outcome.message);
        if (outcome.kind === "skipped") {
          return skipPaid(outcome.status, outcome.reason, outcome.priceUSD);
        }
        if (outcome.kind !== "started") {
          throw new BusinessError(
            `Scheduled goal paid screen ended in unexpected outcome "${outcome.kind}".`,
          );
        }
        this.audit("goal_screen.payment_started", {
          goalKind: scenario.goalKind,
          jobId: idempotencyKey,
          workflowId: outcome.workflowId,
          trigger,
        });
        return {
          success: true,
          taskType: "goal_screen",
          timestamp,
          data: {
            taskId: idempotencyKey,
            status: "payment_started",
            workflowId: outcome.workflowId,
            goalKind: scenario.goalKind,
            ...(yahooDataMode ? { yahooDataMode } : {}),
          },
        };
      }
      // Issue #4280 ([One engine] #3550 S5): the workflow path is
      // now THE path for ALL scheduled goal screens â€” chain mode
      // rides the payment workflow too (the paid command carries
      // stageChain + slackChannel; the payment path passes the
      // command through unreconstructed), and the direct path +
      // the chain bridge below it are gone (the workflow's
      // deliver stage bridges with the stage chain instead). A
      // failed start throws (never a silent direct fallback).
      const { buildGoalScreenCommand, startGoalScreenWorkflow } =
        await import("./goalScreenWorkflowSubmission");
      const { createObservabilitySink } = await import("../observability/createObservabilityPorts");
      // Issue #3179: the free-path command carries the owner's
      // stored account tenant too â€” the tenant a schedule runs
      // under must not depend on the monetization flag. No owner
      // row (or an unreadable store) takes the explicit, audited
      // env-default fallback; the free path never fails on it,
      // and no schema write happens here (the read is best-effort
      // against whatever the store holds).
      const { resolveTickTenant } = await import("./paidScreenSubmission");
      let tickTenant: { tenantId: string; usedEnvDefaultFallback: boolean };
      let tickTenantStoreError: string | null = null;
      try {
        const { createCommercialAdapter } = await import("../data/createCommercialPorts");
        tickTenant = await resolveTickTenant(
          createCommercialAdapter(this.env as { AGENT_DB?: unknown }),
          { userId: userLogin, env: this.env },
        );
      } catch (err) {
        tickTenantStoreError = err instanceof Error ? err.message : String(err);
        tickTenant = await resolveTickTenant(null, { userId: userLogin, env: this.env });
      }
      if (tickTenant.usedEnvDefaultFallback) {
        this.audit("schedule.tick_tenant_env_fallback", {
          family: "goal",
          userLogin,
          tenantId: tickTenant.tenantId,
          reason: tickTenantStoreError
            ? "commercial account read failed"
            : "no stored account row for schedule owner",
          ...(tickTenantStoreError ? { error: tickTenantStoreError } : {}),
        });
      }
      const handle = await startGoalScreenWorkflow(
        this.env,
        buildGoalScreenCommand({
          jobId: idempotencyKey,
          source: "scheduled-tasks",
          trigger,
          userLogin,
          tenantId: tickTenant.tenantId,
          scenario,
          scenarioSource,
          ...(options.assetClasses ? { assetClasses: options.assetClasses } : {}),
          ...(options.symbols ? { symbols: options.symbols } : {}),
          ...(directChannels.length > 0 ? { deliverChannels: directChannels } : {}),
          ...(options.emailTo ? { emailTo: options.emailTo } : {}),
          ...(options.slackChannel ? { slackChannel: options.slackChannel } : {}),
          ...(options.stageChain ? { stageChain: options.stageChain } : {}),
          ...(options.environment ? { environment: options.environment } : {}),
          ...(yahooDataMode ? { provider: "yahoo" as const, yahooDataMode } : {}),
        }),
        createObservabilitySink(this.env),
      );
      if (!handle) {
        throw new Error(
          `Goal screen workflow start returned no handle for job ${idempotencyKey}; refusing to fall back to the direct path.`,
        );
      }
      this.audit("goal_screen.workflow_submitted", {
        goalKind: scenario.goalKind,
        jobId: idempotencyKey,
        workflowId: handle.workflowId,
        trigger,
      });
      return {
        success: true,
        taskType: "goal_screen",
        timestamp,
        data: {
          taskId: idempotencyKey,
          status: "queued",
          workflowId: handle.workflowId,
          goalKind: scenario.goalKind,
          ...(yahooDataMode ? { yahooDataMode } : {}),
        },
      };
      // Issue #4280 ([One engine] #3550 S5): the direct path is
      // gone â€” the workflow submission above returns the queued
      // shape, and the workflow's deliver stage bridges with the
      // stage chain. (The direct run + bridge block that used to
      // follow here is deleted by this slice; the scheduleId
      // linkage the bridge carried is the #3313 out-of-scope
      // sub-issue's, not this slice's.)
    } catch (err: any) {
      // Issue #1571: a fallback run that itself fails takes this same
      // path; the audit names the fallback so the failure record
      // shows it was a fallback attempt, not an E*TRADE-live failure.
      this.audit("goal_screen.run_failed", {
        goalKind: options.goalKind,
        scenarioId: options.scenarioId,
        error: err.message,
        // Issue #2065 (remainder): the typed failure code rides the
        // audit, so a failed start is diagnosable without log access.
        ...(typeof err?.code === "string" ? { errorCode: err.code } : {}),
        ...(yahooDataMode ? { yahooDataMode } : {}),
      });
      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content: `âš ï¸ Scheduled Goal Screen failed: ${err.message || "Goal screen execution error"}${yahooDataMode ? " (Yahoo full-dataset testing mode - delayed quotes, stocks only)" : ""}`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }
      return {
        success: false,
        taskType: "goal_screen",
        error: err.message || "Goal screen execution error",
        timestamp,
      };
    }
  }

  /**
   * Automatically expires a previewed order draft after timeout (15-minute HITL window)
   */
  async expireStaleOrderDraft(orderId: string): Promise<
    ScheduledTaskResult<{
      orderId: string;
      expired: boolean;
      previousStatus: string;
      trade?: TradeRecord;
    }>
  > {
    const timestamp = new Date().toISOString();

    if (!this.orm?.trades) {
      return {
        success: false,
        taskType: "order_expiration",
        error: "Database ORM not initialized",
        timestamp,
      };
    }

    const trade = await this.orm.trades.findById(orderId);
    if (!trade) {
      return {
        success: false,
        taskType: "order_expiration",
        error: `Order draft '${orderId}' not found.`,
        timestamp,
      };
    }

    // Only expire if still in 'previewed' status (not executed, rejected, or cancelled)
    if (trade.status === "previewed") {
      const notes =
        `${trade.previewNotes || ""} [Auto-expired: 15-minute HITL window elapsed without human authorization]`.trim();
      await this.orm.trades.update(orderId, {
        status: "expired",
        updatedAt: timestamp,
        previewNotes: notes,
      });

      this.audit("order.auto_expired", {
        orderId,
        symbol: trade.symbol,
        quantity: trade.quantity,
        totalValue: trade.totalValue,
        previousStatus: "previewed",
        expiredAt: timestamp,
      });

      return {
        success: true,
        taskType: "order_expiration",
        data: {
          orderId,
          expired: true,
          previousStatus: "previewed",
          trade: { ...trade, status: "expired", previewNotes: notes, updatedAt: timestamp },
        },
        timestamp,
      };
    }

    // Order was already resolved (approved, rejected, cancelled, etc.)
    return {
      success: true,
      taskType: "order_expiration",
      data: {
        orderId,
        expired: false,
        previousStatus: trade.status,
        trade,
      },
      timestamp,
    };
  }

  /**
   * Dispatches a scheduled user reminder: records it in the user's chat
   * history (the delivery channel) and audits the outcome.
   *
   * Issue #123 (F19): the result reflects what actually happened per
   * channel. The chat-message insert IS the delivery â€” if it fails (or
   * no message store is available), the dispatch FAILED: the failure is
   * audited as `reminder.dispatch_failed` (the #112 failure contract)
   * and returned as `{ success: false, error }`, never swallowed into a
   * success claim. `reminder.dispatched` is audited only when the
   * reminder was actually recorded.
   */
  async dispatchReminder(
    reminderId: string,
    message: string,
  ): Promise<
    ScheduledTaskResult<{
      reminderId: string;
      message: string;
      dispatchedAt: string;
      channels: { audit: boolean; chatMessage: boolean };
      messageError?: string;
    }>
  > {
    const timestamp = new Date().toISOString();

    let chatMessageRecorded = false;
    let messageError: string | undefined;
    if (this.orm?.messages) {
      try {
        await this.orm.messages.create({
          id: crypto.randomUUID(),
          sessionId: this.userLogin,
          role: "assistant",
          content: `â° Scheduled Reminder [${reminderId}]: ${message}`,
          agent: "orchestrator",
          createdAt: timestamp,
        });
        chatMessageRecorded = true;
      } catch (err: any) {
        messageError = err?.message || "Failed to record reminder message";
      }
    } else {
      messageError = "No message store available to record the reminder";
    }

    // The audit channel claim reflects whether an audit store is actually
    // attached (this.audit no-ops without one, as everywhere in this service).
    const auditAvailable = Boolean(this.orm?.events);

    if (!chatMessageRecorded) {
      this.audit("reminder.dispatch_failed", {
        reminderId,
        message,
        userLogin: this.userLogin,
        error: messageError,
        attemptedAt: timestamp,
      });
      return {
        success: false,
        taskType: "reminder",
        error: `Reminder could not be delivered to chat history: ${messageError}`,
        data: {
          reminderId,
          message,
          dispatchedAt: timestamp,
          channels: { audit: auditAvailable, chatMessage: false },
          messageError,
        },
        timestamp,
      };
    }

    this.audit("reminder.dispatched", {
      reminderId,
      message,
      userLogin: this.userLogin,
      dispatchedAt: timestamp,
      channels: { audit: auditAvailable, chatMessage: true },
    });

    return {
      success: true,
      taskType: "reminder",
      data: {
        reminderId,
        message,
        dispatchedAt: timestamp,
        channels: { audit: auditAvailable, chatMessage: true },
      },
      timestamp,
    };
  }

  /**
   * Autonomous Options Intelligence & Cross-Symbol Opportunity Analysis
   * Can be triggered on-demand or executed on a Cloudflare Agents schedule (cron or interval)
   * Dispatches push notifications to Slack, Email, and Webhook upon completion
   */
  async autonomousOptionsAnalysis(options: AutonomousOptionsAnalysisOptions = {}): Promise<
    ScheduledTaskResult<{
      totalScanned: number;
      withTrades: number;
      symbols: string[];
      summary: string;
      notifications: {
        slack?: boolean;
        email?: boolean;
        webhook?: boolean;
      };
      opportunities?: any[];
      reportUrl?: string;
      sharded?: boolean;
      chainId?: string;
      /** Issue #3655: the tenant broker/data provider that produced the run (sharded branch) or its effective mode (all branches). */
      brokerId?: string;
      dataProviderId?: string;
      /** Issue #3655 (effective mode): the mode the run actually executed under, plus which resolver leg produced it. */
      mode?: "live" | "paper";
      modeSource?: EffectiveModeSource;
      /** Issue #2091: the service's artifact keys + canonical row id. */
      pdfKey?: string;
      xlsxKey?: string;
      csvKey?: string;
      canonicalReportId?: string | null;
    }>
  > {
    const timestamp = new Date().toISOString();
    let symbols: string[] = [];
    // Issue #2577: resolve the report scope once per run. The thesis still
    // orients scoring, but it no longer decides which strategies exist in
    // the report: the wanted set does. `allowedStrategies` from the
    // schedule is a request-level narrowing (a schedule naming three
    // strategies gets three); omitting it resolves to the full registry.
    const reportScope = (() => {
      try {
        const resolved = resolveOptionsReportScope({
          ...(options.thesis ? { thesis: options.thesis as string } : {}),
          ...(options.allowedStrategies?.length
            ? { strategies: options.allowedStrategies.map(String) }
            : {}),
          ...(options.symbols?.length ? { symbols: options.symbols } : {}),
          env: this.env as { OPTIONS_REPORT_CONFIG?: string; OPTIONS_REPORT_PRESET?: string },
        });
        // Issue #2604 (#2764 preset rule): a stored scope that cannot be
        // honoured fails the run LOUDLY. Running the built-in defaults, or
        // widening a dead strategy list to every strategy, would silently
        // produce a different report than the schedule stored.
        const invalid =
          resolved.invalidPreset !== null
            ? { axis: "preset", value: resolved.invalidPreset, known: resolved.preset }
            : resolved.invalidStrategyList !== null
              ? { axis: "strategies", value: resolved.invalidStrategyList.join(", "), known: "" }
              : null;
        if (invalid) {
          this.audit("options.report_scope_invalid", { ...invalid });
          throw new Error(
            `Options schedule refused: the stored scope cannot be honoured (${invalid.axis} ${JSON.stringify(invalid.value)}). Fix the schedule's scope; the run is not defaulted or widened.`,
          );
        }
        return resolved;
      } catch (err) {
        // Issue #2604: a stored scope that cannot be honoured fails the run
        // loudly (never a silent default run), with the axis on the audit.
        this.audit("options.report_scope_invalid", {
          error: err instanceof Error ? err.message : String(err),
          ...(err instanceof Error && "axis" in err
            ? { axis: String((err as { axis: unknown }).axis) }
            : {}),
        });
        throw err;
      }
    })();
    // One execution per thesis per run today; a multi-thesis scope names
    // its remaining theses in the audit stamp so the gap is visible.
    const targetThesis = (reportScope.theses[0] ?? "bullish") as OptionThesis;
    const scopeStrategies = (
      reportScope.strategyScope === "all" ? ["all"] : reportScope.strategyIds
    ) as OptionStrategyType[];
    const scopeDte = {
      ...(reportScope.chains.dte.minDte !== null ? { minDte: reportScope.chains.dte.minDte } : {}),
      ...(reportScope.chains.dte.maxDte !== null ? { maxDte: reportScope.chains.dte.maxDte } : {}),
    };
    // Issue #5175 slice 3: the scheduled options analysis run's id
    // mints through the one leaf minter. It is minted once, here,
    // and threaded everywhere the run's identity is needed — the
    // engine dispatch, the artifact keys, the audit events, the
    // delivery claim — so the once-per-run threading is unchanged.
    // The thesis payload rides the audit stamp + the report title.
    // The report row's generation is derived from it at the store
    // call below (gen:<run body>), not reused as the run id.
    const reportRunId = newRunId();
    // Issue #2600: the schedule's strategy mode â€” an explicitly
    // stored strategyMode wins; otherwise the #2583 scope maps
    // (resolver "all" -> mode "all", "explicit" -> mode "thesis").
    // This replaces the old forced evaluateAllStrategies: true on
    // both fire paths: a schedule that wants the old always-all
    // behaviour stores strategyMode "all" explicitly. No-view is
    // refused here â€” this is a viewed scan; no-view schedules use
    // the autonomousStrategyDiscovery no-view model.
    if (options.strategyMode === "no-view") {
      throw new Error(
        'strategyMode "no-view" cannot run a viewed options analysis; use a strategy-discovery schedule with the no-view input model.',
      );
    }
    const scheduledMode =
      options.strategyMode ?? strategyModeFromReportScope(reportScope.strategyScope);
    let auditRunId = reportRunId;
    const shouldNotifySlack =
      options.pushToSlack === true ||
      (options.pushToSlack === undefined &&
        Boolean(slackBotToken(this.env) || getCfpayConfig(this.env)));
    // Issue #3655 (effective mode): the monolithic run's effective mode,
    // resolved once up front so the success audit, the bus event, the
    // return data, AND the failure audit all name the same mode â€” the
    // mode the run actually executed under, never the schedule's stated
    // environment alone. Declared here so the catch below can name it
    // even when resolution itself failed (then it stays undefined).
    // Issue #5183: the failure alert names the schedule, dispatch, workflow,
    // mode, broker and run. The broker is hoisted beside the mode so the
    // catch can print the same pair the run resolved; both stay undefined
    // when resolution itself failed, and the formatter renders `unknown`.
    let optionsRunBrokerId: string | undefined;
    let optionsEffectiveMode: Awaited<ReturnType<typeof resolveScheduledEffectiveMode>> | undefined;

    try {
      const userLogin = options.userLogin || this.userLogin;
      if (!userLogin) {
        throw new Error(
          "No authenticated E*TRADE account is associated with this options screen. Sign in and run it again.",
        );
      }
      // Issue #3655 (effective mode): resolved before the guard, from
      // the tenant selections at RUN time â€” an Alpaca deployment pin
      // (ALPACA_TRADING_TYPE=live) beats a TEST schedule.
      // Issue #3655 (F6): the broker resolves through the platform
      // resolver (resolveTenantBroker) â€” one default, never an
      // inline legacy default.
      {
        // Issue #5189: the schedule's stored broker/mode/account wins for this
        // run; absent, the tenant's context applies (unchanged). One resolution
        // feeds the alert, the audit and the scan.
        const runContext = await resolveRunBrokerContext({
          env: this.env,
          environment: options.environment,
          ...(options.brokerId || options.mode || options.accountId
            ? {
                selection: {
                  brokerId: options.brokerId,
                  mode: options.mode,
                  accountId: options.accountId,
                  source: "schedule" as const,
                },
              }
            : {}),
          requireCapability: "optionChains",
        });
        optionsRunBrokerId = runContext.brokerId;
        optionsEffectiveMode = {
          mode: runContext.mode,
          isLive: runContext.mode === "live",
          modeSource: runContext.modeSource,
        };
      }
      // Issue #1174 (#1173 S1): same auth pre-flight as the stock
      // screen â€” options scans die on the same midnight-ET token
      // cliff; block up front with one alert per episode instead.
      // Issue #1583: when an alert was already sent for this episode
      // (!guard.alerted), honor the contract ("further runs today stay quiet")
      // and return quietly without repeat notification spam.
      {
        const guard = await this.guardScheduledAuth(
          userLogin,
          options.environment,
          "options",
          "options screen",
          {
            scheduleId: options.scheduleId,
            runId: reportRunId,
            workflow: "autonomousOptionsAnalysis",
            trigger: options.trigger ?? "scheduled",
            stage: "auth guard",
            firedAt: timestamp,
            runAs: userLogin,
            universe: options.universe,
            thesis: targetThesis,
          },
        );
        if (guard.blocked) {
          if (!guard.alerted) {
            this.audit("options.scheduled_analysis_blocked_quiet", {
              userLogin,
              thesis: targetThesis,
              error: guard.error,
            });
            return {
              success: false,
              taskType: "options_analysis" as any,
              error: guard.error,
              timestamp,
            };
          }
          throw new Error(guard.error);
        }
      }
      if (options.trigger === "scheduled") {
        const jobKey = `options:${options.universe || (options.symbols || []).join(",")}:${targetThesis}:${options.maxItems ?? "all"}`;
        const d1 = (this.env as { AGENT_DB?: D1Database }).AGENT_DB;
        if (!d1) {
          return {
            success: false,
            taskType: "options_analysis",
            skipped: true,
            timestamp,
            error: "AGENT_DB is not bound",
          } as any;
        }
        const slot = new Date().toISOString().slice(0, 16);
        const key = `${jobKey}:scheduled:last-slot:${userLogin}:${options.environment || "PROD"}:${slot}`;
        const claimed = await createD1DeliveryClaims(d1).claim(
          key,
          "scheduled-slot",
          new Date().toISOString(),
        );
        if (!claimed)
          return { success: true, taskType: "options_analysis", skipped: true, timestamp } as any;
      }
      // Resolve universe to symbols inside the failure boundary so listings
      // and E*TRADE errors reach the scheduled failure notification path.
      const effectiveUniverse =
        options.universe || (options.symbols && options.symbols.length > 0 ? null : "NASDAQ100");
      if (effectiveUniverse) {
        // Issue #1378: the universe resolves through the route
        // table (bundle â†’ reader â†’ binder), never by direct
        // listings-module call. Without a platform store there is
        // no bundle to build: the named throw below reaches the
        // scheduled failure notification path (this block is inside
        // the failure boundary), never a silent empty run.
        // Decision D2 recorded exception: no run id exists at
        // universe-resolution time (the sharded chain id is minted
        // only after symbols resolve, below), so the universe
        // capture is recorded under a minted id.
        if (!this.platformDeps) {
          throw new Error(
            "options_analysis universe resolution requires platformDeps — no platform store is configured (#1378)",
          );
        }
        const {
          nasdaqUniverseRouteBundle,
          nasdaqUniverseProviderFromRoute,
          bindNasdaqUniverseDeps,
          resolveUniverse,
          UNIVERSES,
        } = await import("../trading");
        const providerPorts = await buildDataProviderPorts(this.env);
        const bundle = await nasdaqUniverseRouteBundle({
          ...(this.platformDeps.blobStorage
            ? { storage: this.platformDeps.blobStorage as never }
            : {}),
          env: this.platformDeps.env as never,
          userLogin,
          runId: newRunId(),
          configPort: providerPorts.config,
          capturePort: this.platformDeps.capturePort ?? providerPorts.captures,
        });
        const provider = nasdaqUniverseProviderFromRoute(
          bundle.registry,
          bundle.configs,
          bundle.routes,
        );
        const listings = await bindNasdaqUniverseDeps(provider, bundle.runContext).fetchListings();
        const universeDef = UNIVERSES[effectiveUniverse as keyof typeof UNIVERSES];
        const resolved = resolveUniverse(effectiveUniverse as any, listings);
        const maxSymbols = options.maxItems ?? universeDef?.defaultMaxSymbols ?? 50;
        symbols = (maxSymbols > 0 ? resolved.slice(0, maxSymbols) : resolved).map((l) => l.symbol);
      } else {
        const requested = options.symbols || [];
        symbols =
          options.maxItems && options.maxItems > 0
            ? requested.slice(0, options.maxItems)
            : requested;
      }
      if (symbols.length === 0) {
        throw new Error(
          `No live symbols resolved for the options universe${effectiveUniverse ? ` ${effectiveUniverse}` : ""}; no static list was substituted.`,
        );
      }

      const unifiedService = new UnifiedOptionsService(
        this.env,
        userLogin,
        options.environment,
        this.orm,
        this.scanRunStore,
        undefined,
        this.platformDeps,
      );

      // Issue #16: fetch the event calendar for the scan's names so
      // the run judges event risk per name and reports coverage. The
      // service never throws; uncovered names stay unverified.
      //
      // Issue #1785: a scheduled run over more symbols than one
      // invocation's subrequest budget can cover takes the existing
      // sharded branch below (one paced per-symbol job, each invocation
      // with its own budget) instead of running monolithically and
      // deferring most of the universe. Measured per-symbol cost of
      // the snapshot path is 1 expire-dates fetch + ~11 chain fetches
      // (pinned by tests/options_scan_subrequest_budget.test.ts, which
      // reproduces prod's exactly-3-of-100); floor(35 / 12) = 2 symbols
      // fit one budget. Explicit sharded: true still shards regardless
      // of size; manual runs and small scheduled runs keep the
      // monolithic path. Caveat: the limit is a typical-cost heuristic
      // â€” a symbol with unusually many expirations in its window can
      // still partial even below it, and then the #1718 degraded
      // notice (not silence) is what the run reports.
      const SCHEDULED_OPTIONS_MONOLITHIC_SYMBOL_LIMIT = Math.max(
        1,
        Math.floor(DEFAULT_SUBREQUEST_BUDGET / 12),
      );
      // Issue #2599 (F3): the budget is a property of the
      // invocation, not of the trigger label â€” an on-demand
      // ("manual") invocation of this same scan over the same
      // universe previously ran monolithically and silently
      // deferred most symbols past the budget, while the
      // scheduled invocation auto-sharded. Auto-shard whenever
      // the symbol count exceeds the monolithic limit, whatever
      // the trigger; the sharded branch's queued contract
      // (success + sharded + chainId, results collated after
      // completion) is the same contract explicit sharded: true
      // already offers manual callers.
      const autoShard = symbols.length > SCHEDULED_OPTIONS_MONOLITHIC_SYMBOL_LIMIT;
      // Issue #6798 (D8): a scheduled run always takes the sharded
      // chain-workflow branch — the monolithic path runs the scan in
      // the firing DO, which is the move this slice removes. An
      // absent trigger counts as scheduled, matching the existing
      // `options.trigger || "scheduled"` pattern below. Manual runs
      // keep the size-based auto-shard above.
      const scheduledShard = (options.trigger ?? "scheduled") !== "manual";
      if (options.sharded || autoShard || scheduledShard) {
        // Issue #4780: the chain START is the one engine job
        // `options-chain:<chainId>` â€” the chain is built exactly as
        // before (same broker/mode provenance, same schedule
        // attribution, same per-symbol screen inputs) and dispatched
        // through startOptionsChainWorkflow. The bespoke submission
        // path (per-symbol specs + the async-job submit port + the
        // pacing helper) is gone: the feed node's sharded shape
        // with sequential units is the pacing now â€” each unit is its
        // own journaled workflow step, its own Worker invocation,
        // its own subrequest budget â€” so the 1s stagger / `runAt`
        // is retired, not dropped (the step boundary replaces it
        // structurally). The per-symbol event-calendar fan-out is
        // still avoided here: each feed unit fetches its own
        // symbol's calendar inside its step.
        // Issue Qunsultant/cfagent#488: the chain's email channel follows the
        // same resolution as direct delivery â€” run > stored user > env.
        const resolvedEmailTo = resolveEmailDestination({
          eventEmailTo: options.emailTo,
          storedEmailTo: await getStoredEmailDestination(
            this.env,
            options.userLogin || this.userLogin,
          ),
          env: this.env as unknown as Record<string, unknown>,
        });
        const chainId = crypto.randomUUID();
        // Issue #3655: broker + data provider + mode recorded at chain
        // submission, so the shard chain-source resolver executes
        // under the broker this chain was submitted with.
        const chainTenantProviders = await resolveTenantProviders(this.env);
        // Issue #3655 (F6): the broker resolves through the platform
        // resolver (resolveTenantBroker) â€” one default, never an
        // inline legacy default.
        const chainBrokerId = await resolveTenantBroker(this.env);
        // Issue #3655 (effective mode): the chain records the mode the
        // run actually executes under â€” an Alpaca deployment pin beats
        // the schedule's environment, so the chain's mode comes from
        // the effective-mode resolver, never tradingTypeFor alone.
        const chainEffectiveMode = await resolveScheduledEffectiveMode({
          env: this.env,
          brokerId: chainBrokerId,
          environment: options.environment,
        });
        const chain: import("../types").ShardChainContext = {
          chainId,
          screenType: "options",
          universe: effectiveUniverse || "symbols",
          userLogin,
          environment: options.environment as TradingMode | undefined,
          brokerId: chainBrokerId,
          dataProviderId: chainTenantProviders.dataProviderId,
          ...(chainEffectiveMode
            ? { mode: chainEffectiveMode.mode, modeSource: chainEffectiveMode.modeSource }
            : {}),
          trigger: options.trigger || "scheduled",
          // Issue #4415: the dispatching schedule rides the chain, so every
          // shard can stamp it as provenance.
          ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
          maxItems: symbols.length,
          timestamp,
          channels: [
            ...(resolvedEmailTo ? ["email" as const] : []),
            ...(shouldNotifySlack ? ["slack" as const] : []),
            ...(options.webhookUrl || outboundWebhookUrl(this.env) ? ["webhook" as const] : []),
          ],
          emailTo: resolvedEmailTo,
          slackChannel:
            options.slackChannel ||
            (this.env as any).SCREENER_SLACK_CHANNEL ||
            (this.env as any).SLACK_CHANNEL,
          webhookUrl: options.webhookUrl || this.env.OUTBOUND_WEBHOOK_URL,
          reportBaseUrl: this.env.APP_BASE_URL || "https://agent.openaimp.com",
          stageChain: options.stageChain,
          options: {
            symbols,
            thesis: targetThesis,
            targetDate:
              options.targetDate ||
              new Date(Date.parse(timestamp) + 30 * 86400000).toISOString().slice(0, 10),
            riskProfile: options.riskProfile || "balanced",
            allowedStrategies: scopeStrategies,
            ...scopeDte,
            maxPlannedLoss: reportScope.gates.maxPlannedLoss,
            minRewardRisk: reportScope.gates.minRewardRisk,
            // Issue #2600: the schedule's mode rides the chain (the
            // shard executor forwards it into each per-symbol
            // template); the alias is kept alongside for snapshot
            // readers that still stamp it. Issue #2091's always-all
            // is superseded by the stored/scope-derived mode above.
            strategyMode: scheduledMode,
            ...(scheduledMode === "all" ? { evaluateAllStrategies: true } : {}),
            ...(options.farDated !== undefined ? { farDated: options.farDated } : {}),
            ...(options.candidateLimit !== undefined
              ? { candidateLimit: options.candidateLimit }
              : {}),
          },
        };
        // The per-symbol job owns its event-calendar request too; do not
        // fan out 100 calendar lookups in this scheduling invocation.
        const started = await (this.startOptionsChainWorkflow ?? startOptionsChainWorkflowSeam)(
          this.env,
          { chain, userLogin, trigger: options.trigger || "scheduled" },
        );
        this.audit("options.sharded_chain_submitted", {
          chainId,
          jobId: started.jobId,
          workflowId: started.instanceId,
          universe: chain.universe,
          symbols: symbols.length,
          scope: describeReportScope(reportScope),
          theses: reportScope.theses,
          strategies: reportScope.strategyScope === "all" ? "all" : scopeStrategies,
          warnings: reportScope.warnings,
          brokerId: chainBrokerId,
          dataProviderId: chainTenantProviders.dataProviderId,
          ...(chain.mode ? { mode: chain.mode } : {}),
          ...(chain.modeSource ? { modeSource: chain.modeSource } : {}),
        });
        return {
          success: true,
          taskType: "options_analysis" as any,
          data: {
            totalScanned: 0,
            withTrades: 0,
            symbols,
            summary: `Options scan dispatched as one engine chain job ${started.jobId}; results will be collated after completion.`,
            notifications: {},
            opportunities: [],
            sharded: true,
            chainId,
            jobId: started.jobId,
            workflowId: started.instanceId,
            brokerId: chainBrokerId,
            dataProviderId: chainTenantProviders.dataProviderId,
            ...(chain.mode ? { mode: chain.mode } : {}),
            ...(chain.modeSource ? { modeSource: chain.modeSource } : {}),
          },
          timestamp,
        } as any;
      }

      const scanCalendarCoverage = await getEventCalendarCoverage(symbols);

      // Issue #3186 step 3e - the scheduled monolithic scan goes
      // through the one scanner pipeline instead of
      // UnifiedOptionsService.execute() (same engine, staged). The
      // request below mirrors execute()'s opportunities case field
      // for field - template, scan options, request record, and the
      // platform run id - and the response is assembled with the
      // service's own formatResponse, so the downstream coverage
      // gates, report pipeline and delivery formatters see the exact
      // response shape execute() used to return. Deliberate
      // differences from execute(), all named here: MEMORY_CACHE is
      // bypassed (60s chain TTL; the 30-minute cadence never hits
      // it, and a rapid re-trigger re-scans instead of re-serving -
      // the honest behavior for a trigger-now); stage storage and
      // claims are in-memory (this service holds no DO storage
      // handle - the durable record is the persist stage's
      // scanRunStore save plus the downstream canonical report);
      // the engine client comes from resolveEngineClient(), so the
      // platform-routed client (captures + platform run id) is
      // preserved exactly as execute() built it - the pipeline must
      // never silently fall back to the raw client.
      const { engineClient, platformRunId } = await unifiedService.resolveEngineClient();
      // The targetDate execute() resolves inside the opportunities
      // case (req.targetDate || +30d); the template and the request
      // record both carry the RESOLVED value, while the formatted
      // request below keeps the caller's original (possibly
      // undefined) field, exactly as execute() received it.
      const scanTargetDate =
        options.targetDate || new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0];
      const scanRequest: UnifiedOptionsRequest = {
        action: "opportunities",
        symbols,
        thesis: targetThesis,
        targetDate: options.targetDate,
        riskProfile: options.riskProfile || "balanced",
        allowedStrategies: scopeStrategies,
        ...scopeDte,
        maxPlannedLoss: reportScope.gates.maxPlannedLoss,
        minRewardRisk: reportScope.gates.minRewardRisk,
        // Issue #2600: the schedule's four controls ride the call
        // (mode, far-dated toggle, ranked cap). The alias is kept
        // for the unified snapshot's legacy stamp; the mode is
        // canonical. Issue #2091's always-all is superseded by the
        // stored/scope-derived mode above.
        strategyMode: scheduledMode,
        ...(scheduledMode === "all" ? { evaluateAllStrategies: true } : {}),
        ...(options.farDated !== undefined ? { farDated: options.farDated } : {}),
        ...(options.candidateLimit !== undefined ? { candidateLimit: options.candidateLimit } : {}),
        channel: "ui",
        userLogin,
        // Issue #3264: the run's trigger rides into the scan-store
        // save (the history row's trigger) via the request â€” the
        // service never forwards it to the scan template or cache.
        trigger: options.trigger ?? "scheduled",
        overrideEnv: options.environment,
        // Issue #738: pass the symbol count so the scanner doesn't truncate to 20.
        maxSymbols: symbols.length,
        eventCalendarBySymbol: Object.fromEntries(scanCalendarCoverage.bySymbol),
      };
      const scanStorage = memoryStageStorage();
      // Issue #4271: the scheduled scan is a strategy screen â€” it
      // defines the strategy job (strategy-screen:<runId>), not the
      // options job.
      const scanOutcome = await runStrategyScreenViaEngine(
        {
          runId: reportRunId,
          userLogin,
          trigger: options.trigger === "manual" ? "manual" : "scheduled",
          request: {
            assetClass: "options",
            runIdentity: { runId: reportRunId },
            trigger: options.trigger === "manual" ? "manual" : "scheduled",
            classInput: {
              scan: {
                symbols,
                template: {
                  thesis: targetThesis,
                  targetDate: scanTargetDate,
                  expectedIvDirection: "unchanged",
                  maxPlannedLoss: reportScope.gates.maxPlannedLoss,
                  minRewardRisk: reportScope.gates.minRewardRisk,
                  allowedStrategies: scopeStrategies,
                  ...scopeDte,
                  strategyMode: scheduledMode,
                  ...(scheduledMode === "all" ? { evaluateAllStrategies: true } : {}),
                  ...(options.farDated !== undefined ? { farDated: options.farDated } : {}),
                },
                options: {
                  riskProfile: options.riskProfile || "balanced",
                  ...(options.candidateLimit !== undefined
                    ? { candidateLimit: options.candidateLimit }
                    : {}),
                  maxSymbols: symbols.length,
                  eventCalendarBySymbol: Object.fromEntries(scanCalendarCoverage.bySymbol),
                },
              },
              // Issue #103: the caller's original request, recorded
              // BEFORE the save - only fields the caller sent, with
              // symbols/targetDate the resolved values the scan ran
              // under - exactly as execute() built it.
              requestRecord: {
                symbols,
                targetDate: scanTargetDate,
                thesis: targetThesis,
                riskProfile: options.riskProfile || "balanced",
                allowedStrategies: scopeStrategies,
                ...scopeDte,
                maxPlannedLoss: reportScope.gates.maxPlannedLoss,
                minRewardRisk: reportScope.gates.minRewardRisk,
                strategyMode: scheduledMode,
                ...(options.farDated !== undefined ? { farDated: options.farDated } : {}),
                ...(options.candidateLimit !== undefined
                  ? { candidateLimit: options.candidateLimit }
                  : {}),
              },
              ...(platformRunId ? { platformRunId } : {}),
            },
          } as ScannerPipelineRequest,
        },
        {
          stages: createScannerScreenPorts({
            agents: {
              data: new OptionsDataAgent(new DynamicOptionsScreener(engineClient)),
              risk: new StrategyRiskAgent(),
              recommender: new RecommendationAgent(),
            },
            storage: scanStorage,
            scanRunStore: this.scanRunStore,
          }),
          claims: memoryStageClaims(),
          queue: this.stageQueue ?? null,
        },
      );
      if (scanOutcome.outcome !== "completed") {
        throw new Error(
          `Scheduled options scan failed at ${scanOutcome.failedStage}: ${scanOutcome.reason}`,
        );
      }
      const shaped = await scanStorage.get<
        OpportunityScanResult & { scanRunId?: string; persisted?: boolean }
      >(optionsArtifactKey(reportRunId, "shapeReport"));
      if (!shaped) {
        throw new Error(
          "Scheduled options scan completed without a report artifact; refusing to publish from nothing.",
        );
      }
      // The shaped result already carries its save receipt
      // (scanRunId / persisted) from the persist stage; the summary
      // is the shared opportunities-case summary, so every surface
      // renders the same words execute() rendered.
      const response = unifiedService.formatResponse(
        scanRequest,
        shaped,
        buildOpportunityScanSummary(shaped),
        false,
      );
      const scanData = response.data as any;
      auditRunId = scanData?.scanRunId || reportRunId;
      // Issue #3314: stamp the arming schedule's §4 linkage onto the
      // scan-store row once the run id is known — the persist stage
      // inside the workflow cannot know it (the workflow command
      // carries no scheduleId; threading it through is #4198's
      // scope), so the stamp happens here, after the workflow
      // returns, where both the scan id and the schedule id are
      // known. Failures warn only — a row without its linkage is
      // still a recorded run. A run with no arming schedule records
      // the absence explicitly: the save already stamped nulls, so
      // no backfill runs for it.
      // Issue #4259 (FOLD): the backfill takes the arming scheduleId
      // but PRESERVES the run-scoped ids the persist stage already
      // stamped (workflowId = the producing run's id) — the old
      // literal `{scheduleId, asyncJobId: null, workflowId: null}`
      // would clobber them through updateLedgerLinkage's overwrite,
      // erasing the exact join key the one-ledger fold reads on.
      // The stored row is read first (same visibility discipline);
      // an unreadable row resolves as no linkage, i.e. today's
      // behaviour, never a thrown stamp.
      if (
        options.scheduleId &&
        typeof scanData?.scanRunId === "string" &&
        scanData.scanRunId &&
        this.scanRunStore
      ) {
        try {
          const { resolveScanBackfillLinkage } = await import("../data/scanRunPorts");
          const stored = await this.scanRunStore
            .get(scanData.scanRunId, { userLogin })
            .catch(() => null);
          await this.scanRunStore.updateLedgerLinkage(
            scanData.scanRunId,
            resolveScanBackfillLinkage(
              stored
                ? {
                    scheduleId: stored.scheduleId ?? null,
                    asyncJobId: stored.asyncJobId ?? null,
                    workflowId: stored.workflowId ?? null,
                  }
                : null,
              options.scheduleId,
            ),
            { userLogin },
          );
        } catch (stampErr) {
          structuredLog.warn("scheduledTasks.options_scan_row_linkage_stamp_failed", {
            message: "[ScheduledTasksService] Options scan-row linkage stamp failed",
            error: stampErr instanceof Error ? stampErr.message : String(stampErr),
          });
        }
      }
      if (!response.success) throw new Error(response.summary || "Scheduled options scan failed");
      const scannedCount = Number(scanData?.scanned ?? 0);
      const coverageErrors = Number(scanData?.coverage?.errors ?? 0);
      const truncatedCount = Number(
        scanData?.truncatedSymbols ?? scanData?.coverage?.truncated ?? 0,
      );
      // Issue #916: Don't fail the entire run on partial chain failures.
      // Log the coverage gaps but continue with what we have. Only throw
      // if we have coverage data AND nothing was evaluated (total failure).
      // If coverage is missing (e.g. test mocks), don't throw â€” the old
      // code only threw on coverageErrors > 0.
      const hasCoverage = scanData?.coverage != null;
      const evaluatedCount = Number(scanData?.coverage?.evaluated ?? 0);
      // Issue #2599 (F5): the publish-nothing gate's missing-
      // coverage hole. The scanner always stamps coverage, so a
      // missing coverage object means the result cannot prove
      // anything was evaluated; when every other signal is also
      // empty (nothing scanned, no trades, no opportunities) the
      // run is a total failure exactly like evaluatedCount === 0
      // and takes the same coded gate instead of publishing an
      // empty report. A result with any non-empty signal still
      // proceeds â€” absence of coverage alone never discards a
      // run that produced evidence.
      if (!hasCoverage) {
        const withTradesCount = Number(scanData?.withTrades ?? 0);
        const opportunityRows = Array.isArray(scanData?.opportunities)
          ? scanData.opportunities
          : [];
        if (scannedCount === 0 && withTradesCount === 0 && opportunityRows.length === 0) {
          throw new Error(
            codedMessage(
              "FAILURE_SCREEN_NO_CONTRACTS_EVALUATED",
              `Incomplete options universe: ${scannedCount} of ${symbols.length} underlyings scanned, ` +
                `${coverageErrors} quote/chain failures, ${truncatedCount} truncated. No coverage was recorded and no opportunity was produced. No partial report published.`,
            ),
          );
        }
      }
      if (hasCoverage && evaluatedCount === 0) {
        // Issue #915 (Mubasher): name the dominant skip reason alongside
        // the counts â€” counts alone left failing runs undiagnosable.
        // Issue #1290: the scanner now stamps that ranking on the
        // result (partial.topSkipReason); consume the stamp when
        // present and keep the local ranking only as the fallback for
        // hand-built results (e.g. test mocks) that carry no stamp.
        const skippedList: Array<{ reason?: unknown }> = Array.isArray(scanData?.skipped)
          ? scanData.skipped
          : [];
        const stampedReason =
          typeof scanData?.partial?.topSkipReason === "string" &&
          scanData.partial.topSkipReason &&
          typeof scanData?.partial?.topSkipCount === "number" &&
          scanData.partial.topSkipCount > 0
            ? (scanData.partial.topSkipReason as string)
            : null;
        let topReason: string | null = stampedReason;
        let topCount = stampedReason ? Number(scanData.partial.topSkipCount) : 0;
        if (!topReason) {
          const reasonCounts = new Map<string, number>();
          for (const entry of skippedList) {
            const reason =
              typeof entry?.reason === "string" && entry.reason ? entry.reason : "Unknown";
            reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
          }
          for (const [reason, count] of reasonCounts) {
            if (count > topCount) {
              topReason = reason;
              topCount = count;
            }
          }
        }
        const reasonSuffix = topReason
          ? ` Top skip reason: "${topReason}" (${topCount} of ${skippedList.length} failed symbols).`
          : "";
        throw new Error(
          codedMessage(
            "FAILURE_SCREEN_NO_CONTRACTS_EVALUATED",
            `Incomplete options universe: ${scannedCount} of ${symbols.length} underlyings scanned, ` +
              `${coverageErrors} quote/chain failures, ${truncatedCount} truncated.${reasonSuffix} No partial report published.`,
          ),
        );
      }
      if (coverageErrors > 0 || truncatedCount > 0) {
        structuredLog.warn("scheduledTasks.partial_options_coverage", {
          message:
            `[ScheduledTasks] [FAILURE_SCREEN_PARTIAL_COVERAGE] Partial options coverage: ${scannedCount} of ${symbols.length} scanned, ` +
            `${coverageErrors} quote/chain failures, ${truncatedCount} truncated. Publishing partial report.`,
          scannedCount,
          symbolCount: symbols.length,
          coverageErrors,
          truncatedCount,
        });
      }

      // Issue #275: tag each opportunity with its strategy's direction
      // tags (the catalog theses) before the PDF, the canonical report
      // and the channel payloads are built from this data â€” every
      // published copy carries the tags.
      if (Array.isArray(scanData?.opportunities)) {
        scanData.opportunities = tagOpportunitiesWithDirection(scanData.opportunities);
      }

      const notifications: { slack?: boolean; email?: boolean; webhook?: boolean } = {};
      let optionsPdfKey: string | undefined;
      let optionsPdf: Uint8Array | undefined;
      let optionsPdfFile: string | undefined;
      // Issue #1195 (#1173 R3b): options XLSX, twin of the PDF vars.
      let optionsXlsxKey: string | undefined;
      let optionsXlsx: Uint8Array | undefined;
      let optionsXlsxFile: string | undefined;
      let optionsCsvKey: string | undefined;
      let optionsCsv: Uint8Array | undefined;
      let optionsCsvFile: string | undefined;
      // Issue #914: Use the unified report pipeline (delegates to
      // ReportAssetAgent per #680, single owner for PDF generation).
      try {
        const { runReportPipeline } = await import("@supra/doc");
        const pipelineResult = await runReportPipeline(this.env as any, {
          type: "options",
          trigger: "scheduled",
          result: response.data,
          userLogin,
          title: `Options scanner â€” ${targetThesis} (${timestamp.slice(0, 10)})`,
          summary: response.summary,
          timestamp,
        });
        if (pipelineResult.pdfStatus === "generated") {
          optionsPdfKey = pipelineResult.pdfKey;
          const pdfData = await getReportPdf(this.env, optionsPdfKey);
          if (pdfData) {
            optionsPdf = pdfData.bytes;
            optionsPdfFile = pdfData.fileName;
          }
        } else {
          // Issue #1023 (S4): NO direct-generator fallback â€” the unified
          // pipeline is the only PDF path (#914/#680). The run publishes
          // without a PDF: optionsPdfKey stays undefined, so no reportUrl
          // is fabricated, and the failure is visible here in the log.
          structuredLog.warn("scheduledTasks.options_pdf_pipeline_failed", {
            message: "[ScheduledTasksService] Options PDF generation via pipeline failed",
            error: pipelineResult.pdfError,
          });
        }
      } catch (pdfErr) {
        structuredLog.warn("scheduledTasks.options_pdf_generation_failed", {
          message: "[ScheduledTasksService] Options PDF generation/storage failed",
          error: pdfErr instanceof Error ? pdfErr.message : String(pdfErr),
        });
      }
      // Issue #1195 (#1173 R3b): generate + store the options XLSX
      // (own failure domain; recorded, never fatal).
      try {
        const result = adaptOpportunityScanToOptionScreenResult(response.data);
        const bytes = generateOptionsXlsx(result);
        const fileName = optionsXlsxFileName(result);
        const key = `${OPTIONS_XLSX_KEY_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
        await putReportPdf(
          this.env,
          key,
          fileName,
          bytes,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        optionsXlsxKey = key;
        optionsXlsxFile = fileName;
        const data = await getReportPdf(this.env, key);
        if (data) optionsXlsx = data.bytes;
      } catch (xlsxErr) {
        structuredLog.warn("scheduledTasks.options_xlsx_generation_failed", {
          message: "[ScheduledTasksService] Options XLSX generation/storage failed",
          error: xlsxErr instanceof Error ? xlsxErr.message : String(xlsxErr),
        });
      }
      // Issue #1346: generate + store the options CSV (own failure
      // domain; recorded, never fatal). Issue #1569: the scheduled
      // path's unified scan result is an OpportunityScanResult, not
      // the OptionScreenResult the CSV generator reads â€” adapt at
      // this seam with the same #1291 adapter as the XLSX call above.
      try {
        const result = adaptOpportunityScanToOptionScreenResult(response.data);
        const bytes = new TextEncoder().encode(generateOptionsCsv(result));
        const fileName = optionsCsvFileName(result);
        const key = `${OPTIONS_CSV_KEY_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
        await putReportPdf(this.env, key, fileName, bytes, "text/csv");
        optionsCsvKey = key;
        optionsCsvFile = fileName;
        const data = await getReportPdf(this.env, key);
        if (data) optionsCsv = data.bytes;
      } catch (csvErr) {
        structuredLog.warn("scheduledTasks.options_csv_generation_failed", {
          message: "[ScheduledTasksService] Options CSV generation/storage failed",
          error: csvErr instanceof Error ? csvErr.message : String(csvErr),
        });
      }
      // Issue #3264: stamp the generated keys onto the scan-store
      // row (the manual route already does this) so the run's scan
      // record carries its artifacts even when the canonical twin
      // is missing. Failures warn only â€” the canonical row above
      // is the primary record.
      if (typeof scanData?.scanRunId === "string" && scanData.scanRunId && this.scanRunStore) {
        try {
          if (optionsPdfKey)
            await this.scanRunStore.updatePdfKey(scanData.scanRunId, optionsPdfKey, { userLogin });
          if (optionsXlsxKey)
            await this.scanRunStore.updateXlsxKey(scanData.scanRunId, optionsXlsxKey, {
              userLogin,
            });
          if (optionsCsvKey)
            await this.scanRunStore.updateCsvKey(scanData.scanRunId, optionsCsvKey, { userLogin });
        } catch (stampErr) {
          structuredLog.warn("scheduledTasks.options_scan_row_key_stamp_failed", {
            message: "[ScheduledTasksService] Options scan-row key stamp failed",
            error: stampErr instanceof Error ? stampErr.message : String(stampErr),
          });
        }
      }
      const reportUrl = optionsPdfKey
        ? `${this.env.APP_BASE_URL || "https://agent.openaimp.com"}/api/options/report.pdf?key=${encodeURIComponent(optionsPdfKey)}`
        : undefined;

      // Store the searchable report once before any channel delivery. The
      // PDF remains in ScreenerDoors storage; mas_reports keeps its key/URL
      // and the complete structured scan payload for AI Search.
      // Issue #5175 slice 3: the run id is canonical now, so the
      // generation is DERIVED from it (gen:<run body>) — the row
      // keeps one run↔generation link, and the dedupe key stays
      // stable for the run's single store.
      const reportGenerationId = generationId(reportRunId);
      const canonical = await storeOptionsCanonicalReport(
        this.orm,
        {
          runId: reportRunId,
          generationId: reportGenerationId,
          title: `Options scanner â€” ${targetThesis} (${timestamp.slice(0, 10)})`,
          source: "options_scanner",
          summary: response.summary,
          body: {
            generatedAt: timestamp,
            thesis: targetThesis,
            symbols,
            totalScanned: response.data?.scanned ?? symbols.length,
            withTrades: response.data?.withTrades ?? 0,
            opportunities: response.data?.opportunities ?? [],
            pdfKey: optionsPdfKey,
            pdfStatus: optionsPdfKey ? "generated" : "failed",
            xlsxKey: optionsXlsxKey,
            xlsxStatus: optionsXlsxKey ? "generated" : "failed",
            xlsxUrl: optionsXlsxKey
              ? `/api/options/report.xlsx?key=${encodeURIComponent(optionsXlsxKey)}`
              : undefined,
            csvKey: optionsCsvKey,
            csvStatus: optionsCsvKey ? "generated" : "failed",
            csvUrl: optionsCsvKey
              ? `/api/options/report.csv?key=${encodeURIComponent(optionsCsvKey)}`
              : undefined,
            reportUrl,
            report: typeof response.toWebhook === "function" ? response.toWebhook() : response.data,
          },
          createdAt: timestamp,
          // Options run-record fix: owner-scope the canonical row. Without it the
          // report is stored under `default` and the owner-scoped Reports
          // read cannot see the run it just produced.
          userLogin,
        },
        // Issue #1169 S4-1: thread this.env so the seam indexes this
        // options_scanner row at write time.
        this.env,
      );

      // Consolidation C4 (#1329): chain mode suppresses the direct
      // Slack/email/webhook delivery below â€” the bridge's deliver jobs
      // carry the adopted PDF instead, so the artifact is delivered
      // exactly once. Audit + session message stay (they are the run's
      // record, not delivery channels).
      const chainMode = Boolean(options.stageChain);

      // One A2A file operation creates one Slack notification with the
      // summary attached, avoiding the old text-plus-file duplicate pair.
      if (shouldNotifySlack && !chainMode) {
        // Issue #1718: a below-floor partial is NOT broadcast as a
        // success â€” degraded notice only, no PDF/files, no report link.
        // Persistence above (run record, canonical report, PDF) is
        // untouched: the run stays stored as evidence.
        if (optionsCoverageBelowBroadcastFloor(scanData?.partial)) {
          const degraded = formatDegradedCoverageNotice(
            scanData.partial,
            "Options screen",
            targetThesis,
          );
          try {
            const delivery = await deliverGatedSlack(this.env, {
              userLogin,
              text: degraded,
              channel: options.slackChannel,
            });
            notifications.slack = delivery.ok;
            if (!delivery.ok)
              structuredLog.warn("scheduledTasks.slack_degraded_coverage_notice_failed", {
                message: "[ScheduledTasksService] Slack degraded-coverage notice failed",
                error: delivery.error,
              });
          } catch (noticeErr) {
            structuredLog.warn("scheduledTasks.options_slack_degraded_coverage_notice_failed", {
              message: "[ScheduledTasksService] Options Slack degraded-coverage notice failed",
              error: noticeErr instanceof Error ? noticeErr.message : String(noticeErr),
            });
            notifications.slack = false;
          }
        } else {
          const slackPayload = response.toSlack();
          const text =
            typeof slackPayload === "string"
              ? slackPayload
              : slackPayload.text || JSON.stringify(slackPayload);
          const matchCount =
            response.data?.matchedCount || response.data?.opportunities?.length || 0;
          try {
            const delivery = await deliverGatedSlack(this.env, {
              userLogin,
              text,
              channel: options.slackChannel,
              ...(optionsPdf && optionsPdfFile
                ? {
                    pdf: {
                      bytes: optionsPdf,
                      fileName: optionsPdfFile,
                      title: `Options Scanner Report â€” ${targetThesis} ${timestamp.slice(0, 10)}`,
                      comment: `ðŸ“„ Options scan PDF â€” ${matchCount} matches${reportUrl ? `\n${reportUrl}` : ""}\n\n${text}`,
                    },
                  }
                : {}),
              ...(optionsXlsx && optionsXlsxFile
                ? {
                    files: [
                      {
                        bytes: optionsXlsx,
                        fileName: optionsXlsxFile,
                        title: optionsXlsxFile,
                      },
                    ],
                  }
                : {}),
              ...(optionsCsv && optionsCsvFile
                ? {
                    files: [
                      {
                        bytes: optionsCsv,
                        fileName: optionsCsvFile,
                        title: optionsCsvFile,
                      },
                    ],
                  }
                : {}),
            });
            notifications.slack = delivery.ok;
            if (!delivery.ok)
              structuredLog.warn("scheduledTasks.slack_pdf_delivery_failed", {
                message: "[ScheduledTasksService] Slack PDF delivery failed",
                error: delivery.error,
              });
          } catch (pdfErr) {
            structuredLog.warn("scheduledTasks.options_slack_delivery_failed", {
              message: "[ScheduledTasksService] Options Slack delivery failed",
              error: pdfErr instanceof Error ? pdfErr.message : String(pdfErr),
            });
            const delivery = await deliverGatedSlack(this.env, {
              userLogin,
              text,
              channel: options.slackChannel,
            });
            notifications.slack = delivery.ok;
            if (!delivery.ok)
              structuredLog.warn("scheduledTasks.slack_notification_failed", {
                message: "[ScheduledTasksService] Slack notification failed",
                error: delivery.error,
              });
          }
        } // end else: at-or-above-floor success delivery (#1718)
      }

      // 2. Push Email if recipient is specified or environment configured
      // Issue #303: Try cfpay via A2A first, fall back to local.
      // Issue Qunsultant/cfagent#488: per-user stored destination outranks env.
      const targetEmail = resolveEmailDestination({
        eventEmailTo: options.emailTo,
        storedEmailTo: await getStoredEmailDestination(
          this.env,
          options.userLogin || this.userLogin,
        ),
        env: this.env as unknown as Record<string, unknown>,
      });
      if (targetEmail && !chainMode) {
        const cfpay = getCfpayConfig(this.env);
        let emailOk = false;
        if (cfpay) {
          try {
            const subject = `ðŸ“Š E*TRADE Scheduled Options Intelligence [${targetThesis.toUpperCase()}] - ${symbols.join(", ")}`;
            const body = `${response.toEmailText()}${reportUrl ? `\n\nPDF report: ${reportUrl}` : ""}`;
            // Issue #1195: attach PDF + XLSX when the run produced them.
            const toB64 = (bytes: Uint8Array) => {
              let binary = "";
              for (let i = 0; i < bytes.length; i += 8192)
                binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
              return btoa(binary);
            };
            const cfpayAttachments = [
              ...(optionsPdf && optionsPdfFile
                ? [
                    {
                      filename: optionsPdfFile,
                      contentB64: toB64(optionsPdf),
                      contentType: "application/pdf",
                    },
                  ]
                : []),
              ...(optionsXlsx && optionsXlsxFile
                ? [
                    {
                      filename: optionsXlsxFile,
                      contentB64: toB64(optionsXlsx),
                      contentType:
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    },
                  ]
                : []),
            ];
            let r;
            if (cfpayAttachments.length > 0) {
              r = await cfpaySendEmailWithAttachments(cfpay, {
                to: targetEmail,
                subject,
                body,
                attachments: cfpayAttachments,
              });
            } else {
              r = await cfpaySendEmail(cfpay, targetEmail, subject, body);
            }
            emailOk = r.ok;
            if (!r.ok) {
              structuredLog.warn("scheduledTasks.cfpay_email_failed", {
                message: "[ScheduledTasksService] cfpay Email failed, falling back to local",
                error: r.error,
              });
            }
          } catch (err) {
            structuredLog.warn("scheduledTasks.cfpay_email_error", {
              message: "[ScheduledTasksService] cfpay Email error",
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
        if (!emailOk) {
          try {
            const emailService = new ETradeEmailTradingService(this.env, this.orm, this.userLogin);
            notifications.email = await emailService.sendOutboundEmail(
              targetEmail,
              `ðŸ“Š E*TRADE Scheduled Options Intelligence [${targetThesis.toUpperCase()}] - ${symbols.join(", ")}`,
              response.toEmailHtml(),
              `${response.toEmailText()}${reportUrl ? `\n\nPDF report: ${reportUrl}` : ""}`,
              // Issue #1195: PDF + XLSX attachments (array form, #1191).
              (() => {
                const toB64 = (bytes: Uint8Array) => {
                  let b = "";
                  for (let i = 0; i < bytes.length; i += 8192)
                    b += String.fromCharCode(...bytes.subarray(i, i + 8192));
                  return btoa(b);
                };
                const list = [
                  ...(optionsPdf && optionsPdfFile
                    ? [
                        {
                          fileName: optionsPdfFile,
                          contentType: "application/pdf",
                          contentBase64: toB64(optionsPdf),
                        },
                      ]
                    : []),
                  ...(optionsXlsx && optionsXlsxFile
                    ? [
                        {
                          fileName: optionsXlsxFile,
                          contentType:
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                          contentBase64: toB64(optionsXlsx),
                        },
                      ]
                    : []),
                ];
                return list.length > 0 ? list : undefined;
              })(),
            );
          } catch (emailErr) {
            structuredLog.warn("scheduledTasks.email_notification_error", {
              message: "[ScheduledTasksService] Email notification error",
              error: emailErr instanceof Error ? emailErr.message : String(emailErr),
            });
            notifications.email = false;
          }
        } else {
          notifications.email = true;
        }
      }

      // 3. Push Webhook if target URL is specified or default configured
      const targetWebhookUrl = options.webhookUrl || this.env.OUTBOUND_WEBHOOK_URL;
      if (targetWebhookUrl && !chainMode) {
        try {
          const webhookService = new ETradeWebhookService(this.orm, this.env, this.userLogin);
          const webhookPayload = { ...response.toWebhook(), reportUrl };
          const whResult = await webhookService.dispatchOutboundWebhook(
            "options.scheduled_analysis",
            webhookPayload,
            targetWebhookUrl,
          );
          notifications.webhook = whResult.success;
          if (!whResult.success) {
            // e.g. no OUTBOUND_WEBHOOK_SECRET configured (issue #123/F20):
            // the flag above already reports false; log the reason too.
            structuredLog.warn("scheduledTasks.webhook_notification_not_sent", {
              message: `[ScheduledTasksService] Webhook notification not sent: ${whResult.error || `HTTP ${whResult.status}`}`,
              error: whResult.error,
              status: whResult.status,
            });
          }
        } catch (webhookErr) {
          structuredLog.warn("scheduledTasks.webhook_notification_error", {
            message: "[ScheduledTasksService] Webhook notification error",
            error: webhookErr instanceof Error ? webhookErr.message : String(webhookErr),
          });
          notifications.webhook = false;
        }
      }

      this.audit("options.scheduled_analysis_completed", {
        runId: auditRunId,
        screenType: "options",
        runType: options.trigger || "scheduled",
        symbols,
        thesis: targetThesis,
        scanned: response.data?.scanned ?? symbols.length,
        withTrades: response.data?.withTrades ?? 0,
        notifications,
        reportId: canonical?.reportId,
        // Issue #3655 (effective mode): the audit names the mode the
        // run actually executed under, with its resolver source.
        ...(optionsEffectiveMode
          ? { mode: optionsEffectiveMode.mode, modeSource: optionsEffectiveMode.modeSource }
          : {}),
      });

      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content: `ðŸŽ¯ Scheduled Options Intelligence: ${response.summary}`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }

      // Issue #223: put the run on the screener event bus, mirroring the
      // stock screen (#210). In chain mode (#1329) the event carries
      // the PDF key + stage-chain config so the bridge can plan the
      // serve/deliver stages; unchained, delivery stays on the direct
      // A2A path and the event is the lifecycle record subscribers
      // consume.
      await this.publishScreenerEvent({
        type: "options.completed",
        timestamp,
        trigger: options.trigger || "scheduled",
        universe: options.universe,
        thesis: targetThesis,
        totalScanned: response.data?.scanned ?? symbols.length,
        withTrades: response.data?.withTrades ?? 0,
        symbols,
        summary: response.summary,
        reportUrl,
        pdfKey: optionsPdfKey,
        pdfStatus: optionsPdfKey ? "generated" : undefined,
        // Options run-record fix: the bus event is what the bridge records the run
        // from; without these the run's workbook + CSV never reach the
        // outcome, so Workflow Runs lists a PDF-only run.
        xlsxKey: optionsXlsxKey,
        xlsxStatus: optionsXlsxKey ? "generated" : undefined,
        csvKey: optionsCsvKey,
        csvStatus: optionsCsvKey ? "generated" : undefined,
        stageChain: options.stageChain,
        // Issue #3313: the arming schedule rides the event (see the
        // stock completed event).
        scheduleId: options.scheduleId,
        // Issue #1718: the qualification rides the event so the
        // lifecycle completed notice can apply the broadcast floor.
        partial: scanData?.partial,
        // Issue #3655 (effective mode): the bus event is what the
        // bridge records the run from â€” it carries the effective
        // mode, never just the schedule's stated environment.
        ...(optionsEffectiveMode
          ? { mode: optionsEffectiveMode.mode, modeSource: optionsEffectiveMode.modeSource }
          : {}),
        opportunities: (response.data?.opportunities || []).slice(0, 10).map((row: any) => ({
          symbol: row.symbol,
          strategy: row.pick?.best?.candidate?.type,
          directionTags: row.directionTags,
        })),
      });

      return {
        success: true,
        taskType: "options_analysis" as any,
        data: {
          totalScanned: response.data?.scanned ?? symbols.length,
          withTrades: response.data?.withTrades ?? 0,
          symbols,
          summary: response.summary,
          notifications,
          opportunities: response.data?.opportunities,
          reportUrl,
          // Issue #2091: the service's own artifact keys + canonical
          // row, so the orchestrator writer can carry them instead of
          // writing a second keyless row.
          pdfKey: optionsPdfKey,
          xlsxKey: optionsXlsxKey,
          csvKey: optionsCsvKey,
          canonicalReportId: canonical?.reportId ?? null,
          // Issue #3655 (effective mode).
          ...(optionsEffectiveMode
            ? { mode: optionsEffectiveMode.mode, modeSource: optionsEffectiveMode.modeSource }
            : {}),
        },
        timestamp,
      };
    } catch (err: any) {
      this.audit("options.scheduled_analysis_failed", {
        runId: auditRunId,
        screenType: "options",
        runType: options.trigger || "scheduled",
        symbols,
        thesis: targetThesis,
        error: err.message,
        // Issue #3655 (effective mode): the failure record names the
        // same effective mode as the success path would have.
        ...(optionsEffectiveMode
          ? { mode: optionsEffectiveMode.mode, modeSource: optionsEffectiveMode.modeSource }
          : {}),
      });

      // Failure surfacing (issue #112): mirror the success path's
      // session message so a failed run is visible in the conversation,
      // not only in the audit log.
      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content: `âš ï¸ Scheduled Options Intelligence failed for ${symbols.join(", ") || options.universe || defaultUniverseId()}: ${err.message || "Scheduled options analysis failed"}`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }

      // Consolidation C4 (#1329): in chain mode the bridge's failure
      // notifications cover the failure, so the direct notice is
      // suppressed (same exactly-once rule as the success path).
      if (shouldNotifySlack && !options.stageChain) {
        const failureText = optionsFailureAlertText({
          universe: options.universe || symbols.join(", ") || defaultUniverseId(),
          thesis: targetThesis,
          context: {
            trigger: options.trigger,
            // Issue #5232: whose run this is, and which schedule fired.
            owner: options.userLogin || this.userLogin,
            scheduleId: options.scheduleId,
            mode: optionsEffectiveMode?.mode,
            modeSource: optionsEffectiveMode?.modeSource,
            broker: optionsRunBrokerId,
            runId: auditRunId,
          },
          errorMessage: ensureCodedOutcome(err.message, optionsRunBrokerId),
          timestamp,
        });
        // Issue #5182: one notice per run and rendered text. The observed
        // duplicate carried one timestamp - the same payload delivered twice -
        // so the key is the run that executed, never a time bucket.
        const failure = claimNoticeDelivery(`${auditRunId}|${failureText}`)
          ? await deliverGatedSlack(this.env, {
              userLogin: options.userLogin || this.userLogin,
              channel: options.slackChannel,
              text: failureText,
            })
          : { ok: true as const };
        if (!failure.ok)
          structuredLog.warn("scheduledTasks.slack_failure_notification_failed", {
            message: "[ScheduledTasksService] Slack failure notification failed",
            error: failure.error,
          });
      }

      // Issue #223: the failure joins the bus too, mirroring screener.failed.
      await this.publishScreenerEvent({
        type: "options.failed",
        timestamp,
        trigger: options.trigger || "scheduled",
        universe: options.universe,
        thesis: targetThesis,
        error: err.message || "Scheduled options analysis failed",
        stageChain: options.stageChain,
        // Issue #3313: as on the completed event â€” a failed run
        // joins its schedule too.
        scheduleId: options.scheduleId,
      });

      return {
        success: false,
        taskType: "options_analysis" as any,
        error: err.message || "Scheduled options analysis failed",
        timestamp,
      };
    }
  }

  /**
   * Scheduled strategy discovery (issue #126, PR-E): re-runs SAVED
   * StrategyRequests â€” captured whole from the discovery panel â€” against
   * live chains through the same panel pipeline function the interactive
   * route uses, and persists one run record per execution
   * (SqlDiscoveryRunStore) with per-symbol outcomes.
   *
   * The input model is deliberate (user decision on #126): the payload
   * carries complete requests and this task re-runs them verbatim. It
   * never derives a target price, a thesis, or any other part of a view
   * the user did not configure.
   *
   * Honesty contract (mirrors the scanner's, per #112): a failure to
   * resolve the owner/environment, a missing store, or an invalid
   * payload fails the task with audit + session message and persists
   * NOTHING. Once execution starts, exactly one run record is
   * persisted: "completed" when every request produced a result,
   * "partial" when some did and some failed (the failures are named on
   * the record), and "failed" when none did â€” an all-failed run takes
   * the failure path (audit + session message + { success: false })
   * and its record exists for diagnosis, never as a success.
   */

  /**
   * Issue #424: strategy-discovery failures were audit + session-message
   * only â€” silent in Slack/webhook terms, unlike every sibling scheduled
   * job (market screen failures fan out via the bus publishers; options
   * analysis failures send a Slack A2A notice). Mirror that fan-out here:
   * Slack (cfpay A2A when configured, else the bot-token service) plus the
   * outbound webhook, each best-effort. When no channel is configured at
   * all, audit the skip so the silence is at least on the record.
   */
  private async notifyStrategyDiscoveryFailure(args: {
    error: string;
    symbols: string[];
    trigger?: string;
    inputModel?: string;
  }): Promise<void> {
    const text =
      `âš ï¸ Scheduled Strategy Discovery FAILED â€” ${args.symbols.join(", ") || "no symbols"}\n` +
      `Error: ${args.error}\n_Time: ${new Date().toISOString()}_`;
    let attempted = false;
    try {
      // #3177: one gated dispatch replaces the A2A-only branch and the
      // ETradeSlackTradingService fallback (same equivalence as
      // screenerPublishers publishFailed: same channel, text, and auth
      // sources; master adds the A2A->direct fallback and never
      // double-posts). `attempted` keeps its #424 meaning.
      const slackConfigured = Boolean(
        getCfpayConfig(this.env) || this.env.SLACK_BOT_TOKEN || this.env.SLACK_WEBHOOK_URL,
      );
      const result = await deliverGatedSlack(this.env, { userLogin: this.userLogin, text });
      attempted = attempted || slackConfigured;
      if (!result.ok) {
        structuredLog.warn("scheduledTasks.discovery_failure_slack_failed", {
          message: "[ScheduledTasksService] Discovery failure Slack failed",
          error: result.error,
        });
      }
    } catch (err) {
      structuredLog.warn("scheduledTasks.discovery_failure_slack_notify_failed", {
        message: "[ScheduledTasksService] Discovery failure Slack notify failed",
        error: err instanceof Error ? err.message : String(err),
      });
    }
    const webhookUrl = this.env.OUTBOUND_WEBHOOK_URL;
    if (webhookUrl) {
      attempted = true;
      try {
        const webhook = new ETradeWebhookService(this.orm, this.env, this.userLogin);
        await webhook.dispatchOutboundWebhook(
          "options.strategy_discovery_failed",
          {
            error: args.error,
            symbols: args.symbols,
            trigger: args.trigger || "scheduled",
            ...(args.inputModel ? { inputModel: args.inputModel } : {}),
          },
          webhookUrl,
        );
      } catch (err) {
        structuredLog.warn("scheduledTasks.discovery_failure_webhook_notify_failed", {
          message: "[ScheduledTasksService] Discovery failure webhook notify failed",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (!attempted) {
      this.audit("options.strategy_discovery_notify_skipped", {
        error: args.error,
        symbols: args.symbols,
        ...(args.inputModel ? { inputModel: args.inputModel } : {}),
        reason: "no notification channel configured",
      });
    }
  }

  async autonomousStrategyDiscovery(options: AutonomousStrategyDiscoveryOptions = {}): Promise<
    ScheduledTaskResult<{
      runId: string;
      status: DiscoveryRunStatus;
      requestCount: number;
      completedCount: number;
      failedCount: number;
      symbols: string[];
      failures: Array<{ symbol: string; error: string }>;
      abstained?: Array<{ symbol: string; reason: string }>;
    }>
  > {
    const timestamp = new Date().toISOString();
    // Issue #534: the no-view input model has its own validation +
    // ranking flow. A payload carrying constraintSets under any other
    // (or no) discriminator routes here too, so the shape is judged
    // â€” and rejected as mixed â€” instead of being silently ignored by
    // a sibling model.
    if (options.inputModel === "no-view" || options.constraintSets !== undefined) {
      return this.autonomousStrategyDiscoveryNoView(options, timestamp);
    }
    // Issue #533: the profile-derived input model has its own
    // resolution + derivation flow; the saved-request path below is
    // untouched for every other payload.
    if (options.inputModel === "profile-derived") {
      return this.autonomousStrategyDiscoveryDerived(options, timestamp);
    }
    const requests = options.requests ?? [];
    const symbols = requests.map((r) =>
      typeof r?.symbol === "string" ? r.symbol.toUpperCase().trim() : "?",
    );

    const fail = async (
      error: string,
      runId?: string,
      status?: DiscoveryRunStatus,
      failures: Array<{ symbol: string; error: string }> = [],
    ) => {
      this.audit("options.strategy_discovery_failed", {
        symbols,
        trigger: options.trigger || "scheduled",
        ...(runId ? { runId } : {}),
        error,
      });
      // Issue #1333: discovery outcomes into the job-outcome sink.
      await this.recordDiscoveryOutcome({
        // Issue #5175 slice 3: the outcome-sink row id mints through
        // the one leaf minter. The fallback was fresh per invocation
        // (the timestamp is minted per call) and the sink upserts
        // (INSERT OR REPLACE), so a fresh canonical id is
        // behavior-identical. A caller-supplied runId still wins.
        id: runId ?? newRunId(),
        trigger: options.trigger || "scheduled",
        status: "failed",
        scanned: requests.length,
        matched: 0,
        codedError: error,
        createdAt: timestamp,
      });
      await this.notifyStrategyDiscoveryFailure({ error, symbols, trigger: options.trigger });
      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content: `âš ï¸ Scheduled Strategy Discovery failed for ${symbols.join(", ") || "no saved requests"}: ${error}`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }
      return {
        success: false,
        taskType: "strategy_discovery" as any,
        error,
        ...(runId
          ? {
              data: {
                runId,
                status: status as DiscoveryRunStatus,
                requestCount: requests.length,
                completedCount: requests.length - failures.length,
                failedCount: failures.length,
                symbols,
                failures,
              },
            }
          : {}),
        timestamp,
      } as ScheduledTaskResult<{
        runId: string;
        status: DiscoveryRunStatus;
        requestCount: number;
        completedCount: number;
        failedCount: number;
        symbols: string[];
        failures: Array<{ symbol: string; error: string }>;
        abstained?: Array<{ symbol: string; reason: string }>;
      }>;
    };

    try {
      const userLogin = options.userLogin || this.userLogin;
      if (!userLogin) {
        return await fail(
          "No authenticated E*TRADE account is associated with this scheduled discovery. Open the schedules panel while signed in and run it again.",
        );
      }
      if (!this.discoveryRunStore) {
        return await fail("Discovery run store not configured for this service instance");
      }
      if (!Array.isArray(requests) || requests.length === 0) {
        return await fail(
          "Scheduled discovery requires at least one saved strategy request; none was supplied. Capture a view in the discovery panel and schedule it â€” no view is invented for a schedule.",
        );
      }
      if (requests.length > MAX_SAVED_REQUESTS_PER_RUN) {
        return await fail(
          `Scheduled discovery is capped at ${MAX_SAVED_REQUESTS_PER_RUN} saved requests per run; ${requests.length} were supplied.`,
        );
      }
      for (let i = 0; i < requests.length; i++) {
        const validationError = validateStrategyRequest(requests[i]);
        if (validationError) {
          return await fail(
            `Saved discovery request ${i + 1} of ${requests.length} (${symbols[i]}) is invalid: ${validationError}`,
          );
        }
      }

      // One client/agent set for the whole execution â€” the same
      // construction the interactive strategies route uses, under the
      // schedule owner's identity and environment (#447/#461).
      const etrade = this.createETradeService(userLogin, options.environment);
      const agents: PanelAgents = {
        data: new OptionsDataAgent(
          new DynamicOptionsScreener(
            etrade.client,
            undefined,
            await this.scheduledUniverseDeps(userLogin),
          ),
        ),
        risk: new StrategyRiskAgent(),
        recommender: new RecommendationAgent(),
      };

      // Issue #4854: the firer's host dispatch is decided once per
      // run â€” the platform, environment, and snapshot input are
      // fixed for the run â€” and threaded into each symbol's screen,
      // so a run never mixes dispatches mid-flight.
      const firerHost = await resolveScheduledFirerHostDispatch(
        this.env,
        options.environment,
        options.snapshotInput,
      );

      const outcomes: DiscoverySymbolOutcome[] = [];
      for (const request of requests) {
        outcomes.push(
          await this.runDiscoveryRequest(
            agents,
            etrade,
            request,
            options.snapshotInput,
            userLogin,
            firerHost,
          ),
        );
      }

      const failures = outcomes
        .filter((o) => o.status === "failed")
        .map((o) => ({ symbol: o.symbol, error: o.error || "unknown failure" }));
      const status: DiscoveryRunStatus =
        failures.length === 0
          ? "completed"
          : failures.length === outcomes.length
            ? "failed"
            : "partial";

      const discoveryMode = await resolveDiscoveryRunMode(this.env, options.environment);
      const run = await this.discoveryRunStore.save({
        createdAt: timestamp,
        trigger: options.trigger === "scheduled" ? "scheduled" : "manual-trigger",
        ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
        userLogin,
        // Issue #3388: the run records the broker whose chains produced it.
        broker: await resolveTenantBroker(this.env),
        // Issue #3655: live/paper mode provenance.
        ...(discoveryMode
          ? { mode: discoveryMode.mode, modeSource: discoveryMode.modeSource }
          : {}),
        inputModel: "saved-request",
        requests,
        outcomes,
        status,
      });

      await this.persistDiscoveryCanonicalAndBridge({
        run,
        summary: `Strategy discovery (saved-request) ${status}: ${requests.length - failures.length} of ${requests.length} requests produced results.`,
        symbols,
        options,
        timestamp,
        outcomes,
        matchedCount: requests.length - failures.length,
        totalScanned: requests.length,
      });

      if (status === "failed") {
        return await fail(
          `Every saved discovery request failed (${failures.map((f) => `${f.symbol}: ${f.error}`).join("; ")})`,
          run.id,
          status,
          failures,
        );
      }

      this.audit("options.strategy_discovery_completed", {
        runId: run.id,
        status,
        symbols,
        requestCount: requests.length,
        completedCount: requests.length - failures.length,
        failedCount: failures.length,
        trigger: options.trigger || "scheduled",
        ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
      });
      // Issue #1333: discovery outcomes into the job-outcome sink.
      await this.recordDiscoveryOutcome({
        id: run.id,
        trigger: options.trigger || "scheduled",
        status: status === "completed" ? "completed" : "partial",
        scanned: requests.length,
        matched: requests.length - failures.length,
        codedError:
          failures.length > 0
            ? failures.map((f) => `${f.symbol}: ${f.error}`).join("; ")
            : undefined,
        createdAt: timestamp,
      });

      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content:
              status === "completed"
                ? `ðŸ”­ Scheduled Strategy Discovery completed for ${symbols.join(", ")}: all ${requests.length} saved requests produced results.`
                : `ðŸ”­ Scheduled Strategy Discovery partially completed for ${symbols.join(", ")}: ${requests.length - failures.length} of ${requests.length} requests produced results; failed: ${failures.map((f) => `${f.symbol} (${f.error})`).join("; ")}.`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }

      return {
        success: true,
        taskType: "strategy_discovery" as any,
        data: {
          runId: run.id,
          status,
          requestCount: requests.length,
          completedCount: requests.length - failures.length,
          failedCount: failures.length,
          symbols,
          failures,
        },
        timestamp,
      };
    } catch (err: any) {
      return await fail(err?.message || "Scheduled strategy discovery failed");
    }
  }

  /**
   * Consolidation C4 (#1329): persist the canonical mas_reports row
   * for a discovery run and, when the run carries stageChain, bridge
   * it (generate + serve stages, then deliver when the task named
   * channels â€” #1236 notifications). Called right after the detail
   * save, before the status is judged â€” so even a failed run gains
   * its canonical row (the detail prune can never erase it from
   * GET /api/runs). Failed runs do NOT bridge and do NOT deliver:
   * their failure-notice path is channel-divergent from the
   * bridge's, and suppressing it would risk a lost notice. A bridge
   * failure never fails the run itself â€” it is logged, and the
   * canonical row is the record. Non-chain runs deliver directly
   * (Phase 1) when the task named channels; chain mode suppresses
   * direct delivery so the notification is sent exactly once.
   */
  private async persistDiscoveryCanonicalAndBridge(args: {
    run: { id: string; status: DiscoveryRunStatus; inputModel: string };
    summary: string;
    symbols: string[];
    options: AutonomousStrategyDiscoveryOptions;
    timestamp: string;
    outcomes: DiscoverySymbolOutcome[];
    matchedCount: number;
    totalScanned: number;
  }): Promise<string | undefined> {
    let reportId: string | undefined;
    if (this.orm) {
      // Issue #2180: the run report's document set, generated BEFORE the
      // canonical write so the row carries the keys â€” the store is
      // insert-only per generation id, so a later write could never attach
      // them.
      const reportInput: DiscoveryReportInput = {
        runId: args.run.id,
        createdAt: args.timestamp,
        trigger: args.options.trigger || "scheduled",
        inputModel: args.run.inputModel,
        status: args.run.status,
        summary: args.summary,
        symbols: args.symbols,
        matchedCount: args.matchedCount,
        totalScanned: args.totalScanned,
        outcomes: args.outcomes,
      };
      const artifacts = await generateAndStoreDiscoveryReport({
        env: this.env,
        input: reportInput,
      });
      // SupraDoc (#7152): the discovery row writes through the one
      // writer directly (storeReportAtGeneration in D1) instead of
      // the retired storeReportStage seam — the seam was a thin
      // wrapper over this same writer through the ORM facade, so
      // the store is unchanged. The writer never throws (null on
      // bad input / unbound AGENT_DB / store error), the row is
      // idempotent on the generation id, and the env still threads
      // the AI/Vectorize bindings so the seam indexes this
      // discovery row at write time. The `if (this.orm)` guard
      // above is kept: without an ORM the old seam returned null
      // without attempting the write, and this call preserves that.
      const stored = await storeReportAtGeneration(
        {
          // Issue #5175 slice 3: the discovery run's id is canonical
          // now (the run store mints through the leaf minter), so the
          // report row uses it directly as its run id, with the
          // generation derived from it — the run and its generation
          // migrate together, and the shared run body keeps the
          // run↔generation link.
          runId: args.run.id,
          generationId: generationId(args.run.id),
          title: `Strategy discovery â€” ${args.run.inputModel}`,
          source: "discovery",
          summary: args.summary,
          body: buildDiscoveryCanonicalBody(
            {
              discoveryRunId: args.run.id,
              status: args.run.status,
              inputModel: args.run.inputModel,
              symbols: args.symbols,
              trigger: args.options.trigger || "scheduled",
              // Consolidation #1236 (feed seam): surface the feed inputs
              // through serve â€” which artifact fed each symbol, its
              // asOf, and whether it was stale. Only in snapshot mode.
              ...(args.outcomes.some((o) => o.snapshotInput)
                ? {
                    snapshotInputs: args.outcomes
                      .filter((o) => o.snapshotInput)
                      .map((o) => ({ symbol: o.symbol, ...o.snapshotInput })),
                  }
                : {}),
            },
            artifacts,
          ),
          createdAt: args.timestamp,
          userLogin: this.userLogin,
        },
        // Issue #1169 S4-1: thread this.env so the seam indexes this
        // discovery row at write time.
        this.env,
      );
      reportId = stored?.reportId;
    }
    if (args.run.status !== "failed") {
      const outcome = buildDiscoveryDeliveryOutcome({
        runId: args.run.id,
        status: args.run.status,
        inputModel: args.run.inputModel,
        symbols: args.symbols,
        summary: args.summary,
        trigger: args.options.trigger || "scheduled",
        matchedCount: args.matchedCount,
        totalScanned: args.totalScanned,
        outcomes: args.outcomes,
        reportId,
        chainMode: Boolean(args.options.stageChain),
        stageChain: args.options.stageChain,
        // Issue #3313: the arming schedule rides the outcome (see
        // the builder).
        scheduleId: args.options.scheduleId,
        emailTo: args.options.emailTo,
        slackChannel: args.options.slackChannel,
        webhookUrl: args.options.webhookUrl,
      });
      if (args.options.stageChain && this.followupScheduler) {
        const scheduler = this.followupScheduler;
        try {
          // Issue #1999: serve submission retries under the report
          // policy; a final failure is audited, never silent.
          await withRetry(
            () => scheduler(outcome, this.userLogin, true),
            resolvePipelinePolicy(this.env as unknown as Record<string, unknown>).retry.report,
            { label: "followup-bridge" },
          );
        } catch (bridgeErr) {
          structuredLog.warn("scheduledTasks.discovery_bridge_failed", {
            message: "[ScheduledTasksService] Discovery bridge failed (canonical row kept)",
            error: bridgeErr instanceof Error ? bridgeErr.message : String(bridgeErr),
          });
          this.audit("followup.schedule_failed", {
            bridge: "discovery",
            error: bridgeErr instanceof Error ? bridgeErr.message : String(bridgeErr),
          });
        }
      } else if (!args.options.stageChain) {
        await this.sendDiscoveryDirect(outcome);
      }
    }
    return reportId;
  }

  /**
   * Consolidation #1236 Phase 1: deliver a non-chain discovery
   * notification directly through the delivery port â€” the same
   * transports, footer, allowlist, and per-channel isolation as the
   * chain path, so direct and chain texts are identical for the
   * same outcome. Best-effort by design: a failure is audited via
   * warn and never fails the run. Without an ORM there is no
   * canonical row to link, so delivery is skipped (the content
   * spec requires the canonical link).
   */
  private async sendDiscoveryDirect(outcome: ScreenerRunOutcome): Promise<void> {
    if (!this.orm) {
      structuredLog.warn("scheduledTasks.discovery_direct_delivery_skipped", {
        message:
          "[ScheduledTasksService] Discovery direct delivery skipped: no ORM (no canonical row to link).",
      });
      return;
    }
    try {
      const port = createFollowupDeliveryPort({
        env: this.env,
        getOrm: () => this.orm as DatabaseORM,
        getScreenerDoors: () =>
          ({
            getPdfByKey: (key: string) => getReportPdf(this.env, key),
            getOptionsPdfByKey: (key: string) => getReportPdf(this.env, key),
            getOptionsXlsxByKey: (key: string) => getReportPdf(this.env, key),
            getOptionsCsvByKey: (key: string) => getReportPdf(this.env, key),
          }) as never,
      });
      const results = await deliverDiscoveryDirect({
        port,
        outcome,
        config: resolveScreenerFollowupConfig(this.env as unknown as Record<string, unknown>),
        userLogin: this.userLogin,
      });
      for (const result of results) {
        if (!result.ok) {
          structuredLog.warn("scheduledTasks.discovery_direct_delivery_failed", {
            message: `[ScheduledTasksService] Discovery direct delivery failed (${result.channel})`,
            channel: result.channel,
            error: result.error ?? "unknown error",
          });
        }
      }
    } catch (err) {
      structuredLog.warn("scheduledTasks.discovery_direct_delivery_failed", {
        message: "[ScheduledTasksService] Discovery direct delivery failed",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Runs ONE constructed discovery request through the pipeline and
   * shapes its outcome. Shared verbatim by the saved-request path
   * (issue #126) and the profile-derived path (issue #533) â€” the two
   * input models differ in where requests come from, never in how a
   * request is executed or judged.
   */
  private async runDiscoveryRequest(
    agents: PanelAgents,
    etrade: ETradeService,
    request: StrategyRequest,
    snapshotInput?: FeedSnapshotInput,
    userLogin?: string,
    hostDispatch?: ScheduledFirerHostDispatch,
  ): Promise<DiscoverySymbolOutcome> {
    const symbol = request.symbol.toUpperCase().trim();
    try {
      // Consolidation #1236 (feed seam): snapshot-input mode. The
      // stored snapshot replaces the live load (panel shim
      // override); the pipeline downstream is unchanged. A missing
      // artifact or filter mismatch fails this symbol explicitly â€”
      // never a silent live fallback, which would hide the missing
      // feed and run on different data than the schedule named.
      let snapshotOverride: OptionsDataSnapshot | undefined;
      let snapshotProvenance: DiscoverySymbolOutcome["snapshotInput"];
      if (snapshotInput) {
        if (!this.feedSnapshotStore) {
          return {
            symbol,
            status: "failed",
            request,
            error: "feed snapshot store not configured for this service instance",
          };
        }
        const resolved = resolveFeedSnapshotForSymbol({
          store: this.feedSnapshotStore,
          userLogin: userLogin ?? this.userLogin,
          symbol,
          input: snapshotInput,
          requestFilters: pickFeedLoadParams(request),
          nowMs: Date.now(),
        });
        if (resolved.status === "missing") {
          return { symbol, status: "failed", request, error: resolved.reason };
        }
        snapshotOverride = resolved.artifact.snapshot;
        snapshotProvenance = {
          artifactId: resolved.artifact.id,
          asOf: resolved.artifact.asOf,
          stale: resolved.stale,
        };
        if (resolved.stale) {
          this.audit("options.strategy_discovery_snapshot_stale", {
            symbol,
            artifactId: resolved.artifact.id,
            asOf: resolved.artifact.asOf,
            maxAgeSeconds: snapshotInput.maxAgeSeconds,
          });
        }
      }
      // Issue #2600: fire-time fetch bands for saved requests. A
      // captured request that carries farDated true but no bands
      // (captured before bands were computed) gets its bands derived
      // here from its own mode-resolved selection â€” the same rule as
      // the panel route â€” so a far-horizon saved schedule actually
      // fetches its horizons. A no-view mode on a saved (viewed)
      // request fails this symbol honestly instead of throwing
      // inside the engine's viewed filter.
      let fireRequest = request;
      if (resolveStrategyMode(request) === "no-view") {
        return {
          symbol,
          status: "failed",
          request,
          error:
            'strategyMode "no-view" cannot run a saved viewed request; use the no-view schedule model.',
        };
      }
      if (request.farDated === true && !request.expirationDteBands) {
        const wanted = new Set(resolveAllowedStrategyIds(request.allowedStrategies).ids);
        const selected = filterDefinitionsByMode(
          defaultRegistry.list(),
          wanted,
          resolveStrategyMode(request),
          request.thesis,
        );
        const { bands } = deriveFetchBands({
          selected,
          nearMinDte: request.minDte ?? 0,
          nearMaxDte: request.maxDte ?? DEFAULT_MAX_DTE,
          farDated: true,
        });
        fireRequest = { ...request, expirationDteBands: bands };
      }
      // Issue #4854: the firer's panel screen dispatches through
      // the strategy workflow host when the per-run dispatch says
      // so â€” the same stages, the same envelope, the same run id â€”
      // and through the unchanged engine-routed panel otherwise.
      // The run id mints once, here, so a host run and a sync run
      // carry the same job identity for the same symbol.
      // Issue #5175 slice 3: the mint goes through the one leaf
      // minter; the once-per-fire threading is unchanged.
      // Issue #6798 (D7): the "otherwise" is the snapshot contract
      // only. A non-snapshot run whose host dispatch did not resolve
      // (no broker pair, or the residency bindings unbound) FAILS
      // CLOSED with a named error instead of silently falling back
      // to the in-process engine path: the engine path would run
      // the scheduled discovery on the DO, which is the move this
      // slice removes. A snapshot-input run keeps the engine path
      // (the snapshot does not travel on the job definition), and
      // a caller with no host dispatch at all keeps today's sync
      // dispatch. (The no-view model never calls this method, so
      // it is unaffected by construction; the saved-request and
      // profile-derived models both thread firerHost.)
      if (hostDispatch && !snapshotInput && hostDispatch.decision.route !== "host") {
        return {
          symbol,
          status: "failed",
          request,
          error: `FAILURE_DISCOVERY_HOST_UNAVAILABLE: the scheduled discovery host dispatch did not resolve (${hostDispatch.decision.reason}); the run was not executed on the engine fallback.`,
        };
      }
      const runId = newRunId();
      const result =
        hostDispatch?.decision.route === "host" && hostDispatch.broker
          ? await runScheduledFirerPanelViaHost({
              env: this.env,
              request: fireRequest,
              runId,
              userLogin: userLogin ?? this.userLogin,
              broker: hostDispatch.broker,
              ...(this.firerHostSeams ? { seams: this.firerHostSeams } : {}),
            })
          : await runOptionsPanelViaEngineWithAgents(agents, fireRequest, {
              ...(snapshotOverride ? { snapshotOverride } : {}),
              userLogin: userLogin ?? this.userLogin,
              trigger: "scheduled",
              runId,
              engineStores: resolveAgentDbBinding(this.env)
                ? optionsEngineStoresFromEnv(this.env)
                : null,
              queue: this.stageQueue ?? null,
            });
      const snapshot = result.snapshot;
      // A snapshot that never loaded its chain is a failure, not
      // an empty success: the screen records why (validation
      // error, per-symbol fetch errors, or the client's recorded
      // upstream cause). Zero contracts with NO failure signal is
      // a genuine no-candidates outcome and completes honestly.
      const fetchReasons = (snapshot.screen.fetchErrors ?? [])
        .filter((e) => e.symbol === symbol)
        .map((e) => e.reason);
      let failure: string | undefined;
      if (snapshot.validationError) {
        failure = snapshot.validationError;
      } else if (snapshot.contracts.length === 0 && fetchReasons.length > 0) {
        failure = fetchReasons.join("; ");
      } else if (snapshot.contracts.length === 0) {
        failure = etrade.getLastError() || undefined;
      }
      if (failure) {
        return { symbol, status: "failed", request, error: failure };
      }
      return {
        symbol,
        status: "completed",
        request: fireRequest,
        ranked: result.ranked,
        riskReports: result.riskReports,
        screenedOut: result.screenedOut.slice(0, 50),
        excluded: result.strategies.excluded,
        bestTrade: result.bestTrade,
        snapshot: {
          dataSource: snapshot.dataSource,
          screen: snapshot.screen,
          ...(snapshot.validationError ? { validationError: snapshot.validationError } : {}),
        },
        ...(snapshotProvenance ? { snapshotInput: snapshotProvenance } : {}),
      };
    } catch (err: any) {
      return {
        symbol,
        status: "failed",
        request,
        error: err?.message || "Strategy discovery pipeline failed",
      };
    }
  }

  /**
   * Issue #533 (D4): resolves a watchlist NAME to its symbols from
   * the owner's stored watchlists â€” no E*TRADE round-trip, so
   * watchlist edits between arming and firing are honoured. The name
   * match is trimmed and case-insensitive. Returns null when no
   * stored watchlist matches (or the ORM is unavailable); the caller
   * fails honestly and persists nothing.
   */
  private async resolveWatchlistSymbols(name: string, userLogin: string): Promise<string[] | null> {
    if (!this.orm?.watchlists) return null;
    try {
      const rows = (await this.orm.watchlists.findMany({ where: { userLogin } })) as Array<{
        name?: string;
        symbolsJson?: string | null;
      }>;
      const key = name.trim().toLowerCase();
      const match = rows.find(
        (row) => typeof row?.name === "string" && row.name.trim().toLowerCase() === key,
      );
      if (!match) return null;
      const seen = new Set<string>();
      const symbols: string[] = [];
      for (const raw of flattenWatchlistSymbols([match])) {
        const symbol = typeof raw === "string" ? raw.toUpperCase().trim() : "";
        if (symbol && !seen.has(symbol)) {
          seen.add(symbol);
          symbols.push(symbol);
        }
      }
      return symbols;
    } catch {
      return null;
    }
  }

  /**
   * The profile-derived discovery fire (issue #533). The schedule
   * armed a symbol set (explicit, or a watchlist name resolved at
   * fire time) plus a Strategy Profile id; the profile is resolved
   * NOW, so edits and deletions since arming are honoured as honest
   * outcomes. Each symbol's target is derived from its own live
   * chain under the profile (see derivation module), the constructed
   * request runs through the unchanged pipeline, and the run persists
   * stamped "profile-derived" with the profile reference and the full
   * derivation per symbol. A symbol that cannot be derived honestly
   * ABSTAINS â€” reason on the record, no request, no target â€” and an
   * all-abstained fire persists as a FAILED run on the #112 failure
   * path. Resolution failures before execution (identity, stores,
   * profile, symbol set) persist NOTHING, the saved-path precedent.
   */
  private async autonomousStrategyDiscoveryDerived(
    options: AutonomousStrategyDiscoveryOptions,
    timestamp: string,
  ): Promise<
    ScheduledTaskResult<{
      runId: string;
      status: DiscoveryRunStatus;
      requestCount: number;
      completedCount: number;
      failedCount: number;
      symbols: string[];
      failures: Array<{ symbol: string; error: string }>;
      abstained?: Array<{ symbol: string; reason: string }>;
    }>
  > {
    let attemptedSymbols: string[] = Array.isArray(options.symbols)
      ? options.symbols
          .map((s) => (typeof s === "string" ? s.toUpperCase().trim() : ""))
          .filter((s) => s.length > 0)
      : [];

    const fail = async (
      error: string,
      runId?: string,
      status?: DiscoveryRunStatus,
      failures: Array<{ symbol: string; error: string }> = [],
      abstentions: Array<{ symbol: string; reason: string }> = [],
      constructedCount = 0,
    ) => {
      this.audit("options.strategy_discovery_failed", {
        symbols: attemptedSymbols,
        inputModel: "profile-derived",
        trigger: options.trigger || "scheduled",
        ...(runId ? { runId } : {}),
        ...(abstentions.length > 0 ? { abstained: abstentions } : {}),
        error,
      });
      // Issue #1333: profile-derived discovery outcomes into the sink.
      await this.recordDiscoveryOutcome({
        // Issue #5175 slice 3: same leaf mint as the saved-request
        // fallback above — fresh per invocation, sink upserts.
        id: runId ?? newRunId(),
        trigger: options.trigger || "scheduled",
        status: "failed",
        scanned: constructedCount,
        matched: 0,
        codedError: error,
      });
      await this.notifyStrategyDiscoveryFailure({
        error,
        symbols: attemptedSymbols,
        trigger: options.trigger,
        inputModel: "profile-derived",
      });
      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content: `âš ï¸ Scheduled Strategy Discovery failed for ${attemptedSymbols.join(", ") || "no symbols"}: ${error}`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }
      return {
        success: false,
        taskType: "strategy_discovery" as any,
        error,
        ...(runId
          ? {
              data: {
                runId,
                status: status ?? "failed",
                requestCount: constructedCount,
                completedCount: constructedCount - failures.length,
                failedCount: failures.length,
                symbols: attemptedSymbols,
                failures,
                abstained: abstentions,
              },
            }
          : {}),
        timestamp,
      } as ScheduledTaskResult<{
        runId: string;
        status: DiscoveryRunStatus;
        requestCount: number;
        completedCount: number;
        failedCount: number;
        symbols: string[];
        failures: Array<{ symbol: string; error: string }>;
        abstained?: Array<{ symbol: string; reason: string }>;
      }>;
    };

    try {
      const userLogin = options.userLogin || this.userLogin;
      if (!userLogin) {
        return await fail(
          "No authenticated E*TRADE account is associated with this scheduled discovery. Open the schedules panel while signed in and run it again.",
        );
      }
      if (!this.discoveryRunStore) {
        return await fail("Discovery run store not configured for this service instance");
      }
      if (!this.strategyProfileStore) {
        return await fail("Strategy profile store not configured for this service instance");
      }
      const profileId = typeof options.profileId === "string" ? options.profileId.trim() : "";
      if (!profileId) {
        return await fail(
          "Profile-derived discovery requires a profileId; none was supplied. The schedule must name the Strategy Profile its targets are derived under.",
        );
      }
      const profile = await this.strategyProfileStore.get(userLogin, profileId);
      if (!profile) {
        // Deleted (or never existed) since arming: an honest failure
        // naming the profile â€” never a silently substituted view.
        return await fail(
          `Strategy profile ${profileId} was not found for this account. It may have been deleted after the schedule was armed; no run was recorded.`,
        );
      }

      const hasSymbols = options.symbols !== undefined;
      const hasWatchlist = options.watchlistName !== undefined;
      if (hasSymbols === hasWatchlist) {
        return await fail(
          "Profile-derived discovery requires exactly one symbol source: payload.symbols or payload.watchlistName.",
        );
      }
      let symbols: string[];
      if (hasSymbols) {
        if (!Array.isArray(options.symbols)) {
          return await fail(
            "Profile-derived discovery requires exactly one symbol source: payload.symbols or payload.watchlistName.",
          );
        }
        const seen = new Set<string>();
        symbols = [];
        for (const raw of options.symbols) {
          const symbol = typeof raw === "string" ? raw.toUpperCase().trim() : "";
          if (symbol && !seen.has(symbol)) {
            seen.add(symbol);
            symbols.push(symbol);
          }
        }
      } else {
        const name = typeof options.watchlistName === "string" ? options.watchlistName : "";
        const resolved = name.trim() ? await this.resolveWatchlistSymbols(name, userLogin) : null;
        if (!resolved) {
          return await fail(
            `Watchlist "${options.watchlistName}" was not found among this account's stored watchlists; no run was recorded.`,
          );
        }
        symbols = resolved;
      }
      attemptedSymbols = symbols;
      if (symbols.length === 0) {
        return await fail(
          "Profile-derived discovery resolved to no symbols; there is nothing to derive. No run was recorded.",
        );
      }
      if (symbols.length > MAX_SAVED_REQUESTS_PER_RUN) {
        return await fail(
          `Scheduled discovery is capped at ${MAX_SAVED_REQUESTS_PER_RUN} symbols per run; ${symbols.length} were resolved.`,
        );
      }

      // One client/agent set for the whole execution â€” the saved
      // path's construction, under the schedule owner's identity and
      // environment (#447/#461, #672).
      const etrade = this.createETradeService(userLogin, options.environment);
      const agents: PanelAgents = {
        data: new OptionsDataAgent(
          new DynamicOptionsScreener(
            etrade.client,
            undefined,
            await this.scheduledUniverseDeps(userLogin),
          ),
        ),
        risk: new StrategyRiskAgent(),
        recommender: new RecommendationAgent(),
      };
      const emMultiples = getOpportunityScannerConfig().targetEmMultiples;

      // Issue #4854: the firer's host dispatch is decided once per
      // run â€” the platform, environment, and snapshot input are
      // fixed for the run â€” and threaded into each symbol's screen,
      // so a run never mixes dispatches mid-flight.
      const firerHost = await resolveScheduledFirerHostDispatch(
        this.env,
        options.environment,
        options.snapshotInput,
      );

      const outcomes: DiscoverySymbolOutcome[] = [];
      const constructed: StrategyRequest[] = [];
      for (const symbol of symbols) {
        let derivationSnapshot: Awaited<ReturnType<typeof agents.data.loadSnapshot>>;
        try {
          derivationSnapshot = await agents.data.loadSnapshot({
            symbol,
            minDte: profile.minDte,
            maxDte: profile.maxDte,
          });
        } catch (err: any) {
          // The derivation input itself failed to load: an
          // abstention (the symbol was never derived), not a
          // pipeline failure.
          outcomes.push({
            symbol,
            status: "abstained",
            error: err?.message || "Chain snapshot failed to load",
          });
          continue;
        }
        const derived = deriveDiscoveryRequest({
          symbol,
          snapshot: derivationSnapshot,
          profile,
          emMultiples,
          now: new Date(timestamp),
        });
        if (!derived.derived) {
          outcomes.push({
            symbol,
            status: "abstained",
            error: derived.reason,
            ...(derived.derivation ? { derivation: derived.derivation } : {}),
          });
          continue;
        }
        constructed.push(derived.request);
        // Issue #16: attach this name's event calendar before the
        // pipeline runs â€” the persisted run record carries it on the
        // request, so the run's calendar facts stay auditable. The
        // service never throws; uncovered keeps event risk unverified.
        derived.request.eventCalendar = await getSymbolEventCalendar(symbol);
        const outcome = await this.runDiscoveryRequest(
          agents,
          etrade,
          derived.request,
          options.snapshotInput,
          userLogin,
          firerHost,
        );
        outcomes.push({ ...outcome, derivation: derived.derivation });
      }

      const failures = outcomes
        .filter((o) => o.status === "failed")
        .map((o) => ({ symbol: o.symbol, error: o.error || "unknown failure" }));
      const abstentions = outcomes
        .filter((o) => o.status === "abstained")
        .map((o) => ({ symbol: o.symbol, reason: o.error || "abstained" }));
      const completedCount = outcomes.filter((o) => o.status === "completed").length;
      const status: DiscoveryRunStatus =
        outcomes.length > 0 && completedCount === outcomes.length
          ? "completed"
          : completedCount === 0
            ? "failed"
            : "partial";

      const profileRef = toProfileRef(profile);
      // The run is persisted BEFORE the status is judged â€” an
      // all-abstained/failed fire's record is exactly what makes the
      // honesty inspectable (and the run id joins the failure data).
      const discoveryMode = await resolveDiscoveryRunMode(this.env, options.environment);
      const run = await this.discoveryRunStore.save({
        createdAt: timestamp,
        trigger: options.trigger === "scheduled" ? "scheduled" : "manual-trigger",
        ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
        userLogin,
        // Issue #3388: the run records the broker whose chains produced it.
        broker: await resolveTenantBroker(this.env),
        // Issue #3655: live/paper mode provenance.
        ...(discoveryMode
          ? { mode: discoveryMode.mode, modeSource: discoveryMode.modeSource }
          : {}),
        inputModel: "profile-derived",
        profileRef,
        requests: constructed,
        outcomes,
        status,
      });

      await this.persistDiscoveryCanonicalAndBridge({
        run,
        summary: `Strategy discovery (profile-derived) ${status}: ${completedCount} of ${constructed.length} derived requests produced results.`,
        symbols,
        options,
        timestamp,
        outcomes,
        matchedCount: completedCount,
        totalScanned: constructed.length,
      });

      if (status === "failed") {
        const parts = [
          ...failures.map((f) => `${f.symbol}: ${f.error}`),
          ...abstentions.map((a) => `${a.symbol}: abstained (${a.reason})`),
        ];
        return await fail(
          `No derived discovery request produced a result (${parts.join("; ")})`,
          run.id,
          status,
          failures,
          abstentions,
          constructed.length,
        );
      }

      this.audit("options.strategy_discovery_completed", {
        runId: run.id,
        status,
        symbols,
        inputModel: "profile-derived",
        profileRef,
        requestCount: constructed.length,
        // Issue #16: how many of the run's names carried live calendar
        // coverage (the per-name facts ride on the persisted requests).
        eventCalendarCoverage: {
          covered: constructed.filter((r) => r.eventCalendar?.covered).length,
          total: symbols.length,
        },
        completedCount,
        failedCount: failures.length,
        abstained: abstentions,
        trigger: options.trigger || "scheduled",
        ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
      });
      // Issue #1333: profile-derived discovery outcomes into the sink.
      await this.recordDiscoveryOutcome({
        id: run.id,
        trigger: options.trigger || "scheduled",
        status,
        scanned: constructed.length,
        matched: completedCount,
        codedError:
          failures.length > 0
            ? failures.map((f) => `${f.symbol}: ${f.error}`).join("; ")
            : undefined,
        createdAt: timestamp,
      });

      if (this.orm?.messages) {
        try {
          const failureNote =
            failures.length > 0
              ? `; failed: ${failures.map((f) => `${f.symbol} (${f.error})`).join("; ")}`
              : "";
          const abstainNote =
            abstentions.length > 0
              ? `; abstained: ${abstentions.map((a) => `${a.symbol} (${a.reason})`).join("; ")}`
              : "";
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content:
              status === "completed"
                ? `ðŸ”­ Scheduled Strategy Discovery (profile-derived) completed for ${symbols.join(", ")}: all ${constructed.length} derived requests produced results.`
                : `ðŸ”­ Scheduled Strategy Discovery (profile-derived) partially completed for ${symbols.join(", ")}: ${completedCount} of ${constructed.length} derived requests produced results${failureNote}${abstainNote}.`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }
      return {
        success: true,
        taskType: "strategy_discovery" as any,
        data: {
          runId: run.id,
          status,
          requestCount: constructed.length,
          completedCount,
          failedCount: failures.length,
          symbols: attemptedSymbols,
          failures,
          abstained: abstentions,
        },
        timestamp,
      };
    } catch (err: any) {
      return await fail(err?.message || "Scheduled strategy discovery failed");
    }
  }

  /**
   * The no-view discovery fire (issue #534). The schedule armed
   * constraint sets â€” a symbol plus constraints per set, with NO
   * thesis and NO target anywhere â€” and each symbol's live chain is
   * ranked once by the target-free score model (no-view-v1). Nothing
   * in this path constructs, derives, or defaults a StrategyRequest:
   * the question is "which structures does this symbol's chain
   * support best under these constraints", and where the honest
   * answer is "none" the symbol ABSTAINS â€” a completed outcome with
   * the gate reasons recorded and a no_trade pick â€” rather than
   * failing or crowning a best-of-garbage. Status semantics mirror
   * the sibling models with the plan's one deliberate difference:
   * all-failed takes the #112 failure path, an all-abstained fire is
   * a COMPLETED run (an honest "nothing qualifies"), and any other
   * mix is partial. Shape/validation failures before execution
   * (identity, store, mixed or empty payload, an invalid or
   * view-smuggling constraint set) persist NOTHING.
   */
  private async autonomousStrategyDiscoveryNoView(
    options: AutonomousStrategyDiscoveryOptions,
    timestamp: string,
  ): Promise<
    ScheduledTaskResult<{
      runId: string;
      status: DiscoveryRunStatus;
      requestCount: number;
      completedCount: number;
      failedCount: number;
      symbols: string[];
      failures: Array<{ symbol: string; error: string }>;
      abstained?: Array<{ symbol: string; reason: string }>;
    }>
  > {
    const constraintSets = Array.isArray(options.constraintSets) ? options.constraintSets : [];
    const symbols = constraintSets.map((s) =>
      typeof s?.symbol === "string" ? s.symbol.toUpperCase().trim() : "?",
    );

    const fail = async (
      error: string,
      runId?: string,
      status?: DiscoveryRunStatus,
      failures: Array<{ symbol: string; error: string }> = [],
      abstentions: Array<{ symbol: string; reason: string }> = [],
    ) => {
      this.audit("options.strategy_discovery_failed", {
        symbols,
        inputModel: "no-view",
        trigger: options.trigger || "scheduled",
        ...(runId ? { runId } : {}),
        ...(abstentions.length > 0 ? { abstained: abstentions } : {}),
        error,
      });
      // Issue #1333: no-view discovery outcomes into the sink.
      await this.recordDiscoveryOutcome({
        // Issue #5175 slice 3: same leaf mint as the saved-request
        // fallback above — fresh per invocation, sink upserts.
        id: runId ?? newRunId(),
        trigger: options.trigger || "scheduled",
        status: "failed",
        scanned: symbols.length,
        matched: 0,
        codedError: error,
      });
      await this.notifyStrategyDiscoveryFailure({
        error,
        symbols,
        trigger: options.trigger,
        inputModel: "no-view",
      });
      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content: `âš ï¸ Scheduled Strategy Discovery (no-view) failed for ${symbols.join(", ") || "no constraint sets"}: ${error}`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }
      return {
        success: false,
        taskType: "strategy_discovery" as any,
        error,
        ...(runId
          ? {
              data: {
                runId,
                status: status ?? "failed",
                requestCount: constraintSets.length,
                completedCount: constraintSets.length - failures.length - abstentions.length,
                failedCount: failures.length,
                symbols,
                failures,
                abstained: abstentions,
              },
            }
          : {}),
        timestamp,
      } as ScheduledTaskResult<{
        runId: string;
        status: DiscoveryRunStatus;
        requestCount: number;
        completedCount: number;
        failedCount: number;
        symbols: string[];
        failures: Array<{ symbol: string; error: string }>;
        abstained?: Array<{ symbol: string; reason: string }>;
      }>;
    };

    try {
      const userLogin = options.userLogin || this.userLogin;
      if (!userLogin) {
        return await fail(
          "No authenticated E*TRADE account is associated with this scheduled discovery. Open the schedules panel while signed in and run it again.",
        );
      }
      if (!this.discoveryRunStore) {
        return await fail("Discovery run store not configured for this service instance");
      }
      if (options.inputModel !== "no-view") {
        return await fail(
          `No-view constraint sets require inputModel "no-view"; this payload carries ${options.inputModel ? `"${options.inputModel}"` : "no inputModel"}. The discovery input models are mutually exclusive â€” no run was recorded.`,
        );
      }
      if (
        options.requests !== undefined ||
        options.symbols !== undefined ||
        options.watchlistName !== undefined ||
        options.profileId !== undefined
      ) {
        return await fail(
          "No-view discovery payloads carry constraintSets only â€” requests, symbols, watchlistName and profileId belong to the other discovery input models. Mixed payload shapes are rejected, never partially honoured; no run was recorded.",
        );
      }
      if (!Array.isArray(options.constraintSets) || options.constraintSets.length === 0) {
        return await fail(
          "No-view discovery requires at least one constraint set in payload.constraintSets; none was supplied. A constraint set names a symbol and its constraints only â€” no view is invented for a schedule.",
        );
      }
      if (options.constraintSets.length > MAX_SAVED_REQUESTS_PER_RUN) {
        return await fail(
          `Scheduled discovery is capped at ${MAX_SAVED_REQUESTS_PER_RUN} symbols per run; ${options.constraintSets.length} constraint sets were supplied.`,
        );
      }
      // Every set is validated BEFORE any chain loads: an invalid
      // set â€” including one smuggling a thesis/target past the type
      // (validateNoViewRequest rejects view fields outright) â€” fails
      // the whole payload pre-execution, the saved-path precedent.
      for (let i = 0; i < options.constraintSets.length; i++) {
        const validationError = validateNoViewRequest(
          options.constraintSets[i] as Parameters<typeof validateNoViewRequest>[0],
        );
        if (validationError) {
          return await fail(
            `No-view constraint set ${i + 1} of ${options.constraintSets.length} (${symbols[i]}) is invalid: ${validationError}`,
          );
        }
      }

      // One client/agent set for the whole execution â€” the saved
      // path's construction, under the schedule owner's identity and
      // environment (#447/#461).
      const etrade = this.createETradeService(userLogin, options.environment);
      const agents: PanelAgents = {
        data: new OptionsDataAgent(
          new DynamicOptionsScreener(
            etrade.client,
            undefined,
            await this.scheduledUniverseDeps(userLogin),
          ),
        ),
        risk: new StrategyRiskAgent(),
        recommender: new RecommendationAgent(),
      };

      const outcomes: DiscoverySymbolOutcome[] = [];
      for (const constraintSet of options.constraintSets) {
        outcomes.push(await this.runNoViewDiscoveryRequest(agents, etrade, constraintSet));
      }

      const failures = outcomes
        .filter((o) => o.status === "failed")
        .map((o) => ({ symbol: o.symbol, error: o.error || "unknown failure" }));
      const abstentions = outcomes
        .filter((o) => o.abstained === true)
        .map((o) => ({
          symbol: o.symbol,
          reason:
            o.excluded && o.excluded.length > 0
              ? o.excluded.map((e) => `${e.reason} (${e.count})`).join("; ")
              : "No structure cleared the stated constraints",
        }));
      const completedCount = outcomes.filter(
        (o) => o.status === "completed" && o.abstained !== true,
      ).length;
      const status: DiscoveryRunStatus =
        failures.length === outcomes.length
          ? "failed"
          : completedCount === outcomes.length
            ? "completed"
            : completedCount === 0 && failures.length === 0
              ? "completed"
              : "partial";

      // The run is persisted BEFORE the status is judged â€” an
      // all-failed fire's record is exactly what makes the failure
      // diagnosable (and the run id joins the failure data).
      const discoveryMode = await resolveDiscoveryRunMode(this.env, options.environment);
      const run = await this.discoveryRunStore.save({
        createdAt: timestamp,
        trigger: options.trigger === "scheduled" ? "scheduled" : "manual-trigger",
        ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
        userLogin,
        // Issue #3388: the run records the broker whose chains produced it.
        broker: await resolveTenantBroker(this.env),
        // Issue #3655: live/paper mode provenance.
        ...(discoveryMode
          ? { mode: discoveryMode.mode, modeSource: discoveryMode.modeSource }
          : {}),
        inputModel: "no-view",
        requests: [],
        constraintSets: outcomes.flatMap((o) => (o.constraintSet ? [o.constraintSet] : [])),
        outcomes,
        status,
      });

      await this.persistDiscoveryCanonicalAndBridge({
        run,
        summary: `Strategy discovery (no-view) ${status}: ${completedCount} of ${constraintSets.length} constraint sets produced ranked structures.`,
        symbols,
        options,
        timestamp,
        outcomes,
        matchedCount: completedCount,
        totalScanned: constraintSets.length,
      });

      if (status === "failed") {
        const parts = [
          ...failures.map((f) => `${f.symbol}: ${f.error}`),
          ...abstentions.map((a) => `${a.symbol}: abstained (${a.reason})`),
        ];
        return await fail(
          `No no-view discovery symbol produced a result (${parts.join("; ")})`,
          run.id,
          status,
          failures,
          abstentions,
        );
      }

      this.audit("options.strategy_discovery_completed", {
        runId: run.id,
        status,
        symbols,
        inputModel: "no-view",
        requestCount: constraintSets.length,
        completedCount,
        failedCount: failures.length,
        abstained: abstentions,
        trigger: options.trigger || "scheduled",
        ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
      });
      // Issue #1333: no-view discovery outcomes into the sink.
      await this.recordDiscoveryOutcome({
        id: run.id,
        trigger: options.trigger || "scheduled",
        status,
        scanned: constraintSets.length,
        matched: completedCount,
        codedError:
          failures.length > 0
            ? failures.map((f) => `${f.symbol}: ${f.error}`).join("; ")
            : undefined,
        createdAt: timestamp,
      });

      if (this.orm?.messages) {
        try {
          const failureNote =
            failures.length > 0
              ? `; failed: ${failures.map((f) => `${f.symbol} (${f.error})`).join("; ")}`
              : "";
          const abstainNote =
            abstentions.length > 0
              ? `; abstained: ${abstentions.map((a) => `${a.symbol} (${a.reason})`).join("; ")}`
              : "";
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content:
              status === "completed" && abstentions.length === 0
                ? `ðŸ”­ Scheduled Strategy Discovery (no-view) completed for ${symbols.join(", ")}: all ${constraintSets.length} constraint sets produced ranked structures under their constraints. No view was supplied, derived, or assumed.`
                : status === "completed"
                  ? `ðŸ”­ Scheduled Strategy Discovery (no-view) completed for ${symbols.join(", ")}: no structure qualified under the stated constraints â€” every symbol abstained${abstainNote}. No pick was manufactured.`
                  : `ðŸ”­ Scheduled Strategy Discovery (no-view) partially completed for ${symbols.join(", ")}: ${completedCount} of ${constraintSets.length} constraint sets produced ranked structures${failureNote}${abstainNote}.`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }
      return {
        success: true,
        taskType: "strategy_discovery" as any,
        data: {
          runId: run.id,
          status,
          requestCount: constraintSets.length,
          completedCount,
          failedCount: failures.length,
          symbols,
          failures,
          abstained: abstentions,
        },
        timestamp,
      };
    } catch (err: any) {
      return await fail(err?.message || "Scheduled strategy discovery failed");
    }
  }

  /**
   * Runs ONE no-view constraint set (issue #534) and shapes its
   * outcome: the symbol's snapshot loads through the same data agent
   * the sibling models use, chain failure is judged exactly as in
   * runDiscoveryRequest, and qualifying structures are ranked by the
   * target-free model. A loaded chain with zero qualifying
   * structures is a completed ABSTENTION â€” flagged, gate reasons in
   * `excluded`, empty ranked set, no_trade pick â€” never a failure
   * and never a manufactured pick.
   */
  private async runNoViewDiscoveryRequest(
    agents: PanelAgents,
    etrade: ETradeService,
    constraintSet: NoViewStrategyRequest,
  ): Promise<DiscoverySymbolOutcome> {
    const symbol = constraintSet.symbol.toUpperCase().trim();
    const record: DiscoveryConstraintSet = {
      source: "no-view",
      request: constraintSet,
      expectedIvDirection: NO_VIEW_EXPECTED_IV_DIRECTION,
    };
    try {
      const snapshot = await agents.data.loadSnapshot(constraintSet);
      // A snapshot that never loaded its chain is a failure, not an
      // abstention: the screen records why (validation error,
      // per-symbol fetch errors, or the client's recorded upstream
      // cause). Zero contracts with NO failure signal means the
      // chain loaded empty â€” the gates then abstain honestly below.
      const fetchReasons = (snapshot.screen.fetchErrors ?? [])
        .filter((e) => e.symbol === symbol)
        .map((e) => e.reason);
      let failure: string | undefined;
      if (snapshot.validationError) {
        failure = snapshot.validationError;
      } else if (snapshot.contracts.length === 0 && fetchReasons.length > 0) {
        failure = fetchReasons.join("; ");
      } else if (snapshot.contracts.length === 0) {
        failure = etrade.getLastError() || undefined;
      }
      if (failure) {
        return { symbol, status: "failed", constraintSet: record, error: failure };
      }
      const strategies = agents.risk.buildNoViewStrategies(snapshot.contracts, constraintSet);
      const ranked = agents.recommender.rankNoView(
        strategies.candidates,
        constraintSet,
        constraintSet.riskProfile ?? "balanced",
      );
      const limit = constraintSet.candidateLimit ?? ranked.length;
      const bestTrade = agents.recommender.pickBestNoViewTrade(
        strategies.candidates,
        constraintSet,
      );
      const snapshotBlock = {
        dataSource: snapshot.dataSource,
        screen: snapshot.screen,
        ...(snapshot.validationError ? { validationError: snapshot.validationError } : {}),
      };
      if (strategies.candidates.length === 0) {
        return {
          symbol,
          status: "completed",
          abstained: true,
          constraintSet: record,
          rankedNoView: [],
          excluded: strategies.excluded,
          bestNoViewTrade: bestTrade,
          snapshot: snapshotBlock,
        };
      }
      return {
        symbol,
        status: "completed",
        constraintSet: record,
        rankedNoView: ranked.slice(0, limit),
        excluded: strategies.excluded,
        bestNoViewTrade: bestTrade,
        snapshot: snapshotBlock,
      };
    } catch (err: any) {
      return {
        symbol,
        status: "failed",
        constraintSet: record,
        error: err?.message || "Strategy discovery pipeline failed",
      };
    }
  }

  /**
   * Issue #1999 (D2): persist one IV-collection run's report row.
   * Returns false (and audits) when the store throws â€” the caller
   * reports failure instead of success. Returns true when the row
   * is stored, or when no store is configured (nothing to fail).
   */
  private async persistIvCollectionReport(
    report: IvCollectionReport,
    timestamp: string,
  ): Promise<boolean> {
    if (!this.orm?.storeCanonicalReport) return true;
    try {
      await this.orm.storeCanonicalReport(
        {
          runId: `iv_collection:${report.date}`,
          generationId: `iv_collection:${report.date}`,
          title: `Daily IV collection â€” ${report.date}`,
          source: "iv_collection",
          summary: `ðŸ“ˆ Daily IV collection [${report.date}]: ${report.recorded} recorded, ${report.alreadyRecorded} already recorded, ${report.failed} failed across ${report.outcomes.length} tracked names.`,
          body: { ...report, trackedCount: report.outcomes.length },
          createdAt: timestamp,
          userLogin: this.userLogin,
        },
        // Issue #1169 S4-1 (preserved through the #1999 splice): thread
        // this.env so the seam indexes this iv_collection row at write time.
        this.env,
      );
      return true;
    } catch (storeErr) {
      this.audit("options.iv_collection_persist_failed", {
        date: report.date,
        error: storeErr instanceof Error ? storeErr.message : String(storeErr),
      });
      return false;
    }
  }

  /**
   * Daily ATM IV collection (issue #15): one IV-history record per
   * tracked name (curated universe âˆª all watchlist symbols), derived
   * from the live chain through the scanner's own data path
   * (OptionsDataAgent over the DynamicOptionsScreener â€” broker chains
   * only). Idempotent per (symbol, day): rerunning the task the same
   * day records nothing twice. A name whose chain fails gets NO
   * record and is named in the report's failed outcomes â€” history is
   * never fabricated to fill a gap. Runs under this service's
   * userLogin identity, like its sibling tasks.
   *
   * `options.symbols`, when given, replaces the tracked set (on-demand
   * / diagnostic runs); the daily schedule passes nothing.
   */
  async collectDailyIvHistory(
    options: { symbols?: string[]; environment?: TradingMode } = {},
  ): Promise<ScheduledTaskResult<IvCollectionReport & { trackedCount: number }>> {
    const timestamp = new Date().toISOString();

    if (!this.ivHistoryStore) {
      return {
        success: false,
        taskType: "options.iv_collection",
        error: "IV history store not configured for this service instance",
        timestamp,
      };
    }

    try {
      // Issue #3326 (programme #3292): the run reads the SELECTED broker's
      // chains and stamps every observation with it. E*TRADE keeps the exact
      // path it always had; another broker is read through its own platform's
      // options data plane, so the series cannot be another broker's rows
      // wearing this broker's name.
      const broker = await resolveTenantBroker(this.env);
      let fetchChain: (symbol: string) => Promise<{ contracts: any[]; error?: string }>;

      if (broker === "etrade") {
        // The same E*TRADE client construction the unified options
        // service uses, so collection reads chains under the same
        // identity/environment as every other options path.
        const etrade = this.createETradeService(this.userLogin, options.environment);
        const dataAgent = new OptionsDataAgent(
          new DynamicOptionsScreener(
            etrade.client,
            undefined,
            await this.scheduledUniverseDeps(this.userLogin),
          ),
        );

        fetchChain = async (symbol: string) => {
          const snapshot = await dataAgent.loadSnapshot({ symbol });
          const fetchReasons = (snapshot.screen.fetchErrors ?? [])
            .filter((e) => e.symbol === symbol)
            .map((e) => e.reason);
          const error =
            snapshot.validationError ?? (fetchReasons.length ? fetchReasons.join("; ") : undefined);
          return { contracts: snapshot.contracts, ...(error ? { error } : {}) };
        };
      } else {
        const platform = TradingPlatformRegistry.getPlatform(
          broker,
          this.env,
          this.orm,
          this.userLogin,
          options.environment,
        );
        const source = platformChainSource(platform);
        if (!source) {
          return {
            success: false,
            taskType: "options.iv_collection",
            error: `${broker} has no options chain source, so no IV observation can be recorded for it.`,
            timestamp,
          };
        }
        fetchChain = async (symbol: string) => {
          const chain = await source.getOptionChains({ symbol });
          if (!chain) return { contracts: [], error: `${broker} returned no chain for ${symbol}` };
          // Flatten the strike pairs into the contract rows the ATM derivation
          // reads. Nothing is synthesised: the chain is passed through.
          const contracts = chain.pairs
            .flatMap((pair) => [pair.call, pair.put])
            .filter((c): c is NonNullable<typeof c> => Boolean(c));
          return { contracts: contracts as unknown as any[] };
        };
      }

      const curatedSymbols = options.symbols ?? getCuratedStockUniverse().map((s) => s.symbol);
      const watchlistSymbols = options.symbols ? [] : await this.flattenWatchlistSymbols();

      const report = await collectIvHistory({
        store: this.ivHistoryStore,
        broker,
        fetchChain,
        curatedSymbols,
        watchlistSymbols,
      });

      this.audit("options.iv_collection_completed", {
        date: report.date,
        tracked: report.outcomes.length,
        recorded: report.recorded,
        alreadyRecorded: report.alreadyRecorded,
        failed: report.failed,
        failedSymbols: report.outcomes.filter((o) => o.status === "failed").map((o) => o.symbol),
      });

      if (this.orm?.messages) {
        try {
          await this.orm.messages.create({
            id: crypto.randomUUID(),
            sessionId: this.userLogin,
            role: "assistant",
            content:
              `ðŸ“ˆ Daily IV collection [${report.date}]: ${report.recorded} recorded, ` +
              `${report.alreadyRecorded} already recorded, ${report.failed} failed ` +
              `across ${report.outcomes.length} tracked names.`,
            agent: "orchestrator",
            createdAt: timestamp,
          });
        } catch {
          // Non-critical message record error
        }
      }

      // Issue #278: persist the scheduled run's report durably
      // (mas_reports) so the AI Search agent can surface it later.
      // Issue #308: through the single generateâ†’store seam â€” one
      // canonical row per generation (generationId = run id).
      // Issue #1999 (D2): the persisted row IS this run's record
      // (#278: persist so the agent can surface it later). A lost
      // store must not report success â€” the run failed its point.
      const stored = await this.persistIvCollectionReport(report, timestamp);

      return {
        success: stored,
        taskType: "options.iv_collection",
        data: { ...report, trackedCount: report.outcomes.length },
        timestamp,
      };
    } catch (err: any) {
      this.audit("options.iv_collection_failed", {
        error: err.message,
      });

      return {
        success: false,
        taskType: "options.iv_collection",
        error: err.message || "Daily IV collection failed",
        timestamp,
      };
    }
  }

  /** All symbols across all stored watchlists (symbolsJson arrays);
   *  a watchlist read failure degrades to the curated universe only. */
  private async flattenWatchlistSymbols(): Promise<string[]> {
    if (!this.orm?.watchlists) return [];
    try {
      return flattenWatchlistSymbols(await this.orm.watchlists.findMany({}));
    } catch {
      return [];
    }
  }
}
