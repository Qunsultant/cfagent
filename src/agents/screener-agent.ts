/**
 * ScreenerAgent (issue #261) — the dedicated screening agent.
 *
 * Owns ALL stock screening: manual triggers and the scheduled tick run
 * through this agent, one backend, one frontend. Listing stocks adds no
 * value — the job is to SCREEN (filter to what matters).
 *
 * Market data is provider-scoped (issue #1007): the default provider
 * is E*TRADE; a run may instead name the Yahoo Finance data-source
 * adapter (provider "yahoo", the market-data surface). A provider changes
 * data provenance only — semantics, scoring, result shape and
 * persistence are identical. If the named provider is unavailable the
 * screen fails honestly (e.g. "E*TRADE unavailable" / "Yahoo Finance
 * unavailable") — no cross-provider fallback, no zero-filled
 * substitute rows.
 *
 * State is persisted via ctx.storage (Durable Object storage).
 */

import { PortThink } from "../actors/thinkAdapter";
import { codedMessage } from "../outcomes/outcomeAspects";
import {
  dispatchScreenerA2A,
  screenerA2AOutcome,
  type ScreenerA2AOutcome,
} from "./screenerA2aDispatch";
import { getServiceUserLogin } from "../security/serviceIdentity";
import { DatabaseORM } from "../orm";
import { ETradeService } from "../services/etrade";
import { createFeedDatasetAdapter } from "../data/createFeedDatasetPorts";
import type { JobRunTrigger } from "../data/jobRunRecordPorts";
import {
  buildFeedJobRegistry,
  readPersistedSentiment,
  readPersistedTechnicalsBars,
  type PersistedSentimentRead,
  YAHOO_NASDAQ100_SENTIMENT_JOB_ID,
  YAHOO_NASDAQ100_TECHNICALS_JOB_ID,
} from "../services/feedJobs";
import type { FeedSentimentRow } from "../data/feedDatasetPorts";
import { createScreenRunLockPort } from "../data/createScreenRunLockPorts";
import type { ScreenRunLockPort } from "../data/screenRunLockPorts";
import { createUserRequestQuotaPort } from "../data/createUserRequestQuotaPorts";
import { createD1UserRequestQuotaPort } from "../data/d1UserRequestQuotaAdapter";
import type {
  UserRequestQuotaAsyncPort,
  UserRequestQuotaPort,
} from "../data/userRequestQuotaPorts";
import {
  checkAndChargeUserRequestQuota,
  checkAndChargeUserRequestQuotaAsync,
  getUserRequestQuotaUsage,
  getUserRequestQuotaUsageAsync,
  quotaWindowEndForKey,
  resolveUserRequestQuota,
  validateQuotaOverrideInput,
  type QuotaUsageView,
} from "../security/userRequestQuota";
import { createOtelMetrics } from "../observability/otelMetricsProvider";
import {
  createOtelMetricsRecorder,
  type OtelMetricsRecorder,
} from "../observability/otelMetricsRecorder";
import { MeterProvider } from "@opentelemetry/sdk-metrics";
import {
  ScreenAlreadyRunningError,
  screenInFlightFromProbe,
} from "../services/screenInFlight";
import { defaultBreakerRegistry } from "../breakers/createBreakerPorts";
import {
  applyPortfolioContextToOpportunities,
  type PortfolioContextMarker,
  type PortfolioContextSnapshot,
} from "../services/portfolioContextRanking";
import { DynamicMarketScreener } from "../trading";
import { planStockScreenRun, type StockScreenPlan, type YahooDataMode } from "../workflows/stockScreenPlanner";
import { paretoFrontierForScreen } from "../workflows/paretoFrontier";
import {
  classifyScreenFailure,
  funnelTraceIdForRun,
  logScreenRunEvent,
} from "../workflows/screenRunAspects";
import {
  acquireUniverse,
  screenUniverse,
  selectStandouts,
  buildAllStocks,
  attachFactorGrades,
  attachPersistedSentiment,
  attachTechnicals,
  toOpportunityStock,
  type AcquiredUniverse,
  type QuoteTrace,
  type ScannedStock,
  type OpportunityStock,
  type PartialQuoteQualification,
  type ScreeningResult,
  type YahooHistoryDeps,
  type YahooScreenerDeps,
  type YahooTechnicals,
} from "../trading";
import type { StockScreenResult } from "../types";
import {
  UNIVERSES,
  shardableUniverses,
  resolveUniverse,
  type StockScreenProvider,
  type UniverseId,
} from "../trading";
import { AlpacaMarketDataProvider, YahooFinanceProvider } from "../services/marketDataResearch";
import {
  alpacaQuoteProviderFromRoute,
  bindAlpacaQuoteDeps,
  bindEtradeQuoteDeps,
  bindNasdaqUniverseDeps,
  bindPublicQuoteDeps,
  bindYahooScreenerDeps,
  bootstrapDataProviders,
  createAlpacaDataProvider,
  createETradeDataProvider,
  createNasdaqDataProvider,
  createPublicDataProviderFromEnv,
  createYahooDataProvider,
  DataProviderRegistry,
  etradeQuoteProviderFromRoute,
  fetchPlatformTechnicalsBatch,
  getProviderConfig,
  listCapabilityRoutes,
  listProviderConfigs,
  nasdaqUniverseProviderFromRoute,
  nasdaqUniverseRouteBundle,
  publicQuoteProviderFromRoute,
  resolveYahooHistoryDeps,
  transitionProvider,
  transitionProviderViaPort,
  verifyAlpacaDataProvider,
  verifyNasdaqDataProvider,
  verifyPublicDataProvider,
  verifyYahooDataProvider,
  withPersistedBarsFirst,
  yahooQuoteProviderFromRoute,
  type CapabilityRouteRecord,
  type ProviderConfigRecord,
  type ProviderLifecycleAction,
  type ProviderTransitionDeps,
} from "../trading";
import type { SqlStorage } from "../orm";
import type { Env } from "../types";
import { buildDataProviderPorts } from "../data/buildDataProviderPorts";
import type { D1ProviderConfigAdapter } from "../data/d1ProviderConfigAdapter";
import type { D1ProviderCaptureAdapter } from "../data/d1ProviderCaptureAdapter";
import type {
  CaptureBlobStorage,
  ProviderCaptureStore,
} from "../data/providerCapturePorts";
import type { NasdaqStockListing } from "../services/nasdaqListings";
import {
  DEFAULT_STALE_AFTER_MS,
  ScreenerTaskLedger,
  evaluateScreenerOutcome,
  type ScreenerTask,
  type ScreenerTaskEvaluation,
  type ScreenerTaskStore,
} from "../services/screenerTaskLedger";
import { DEFAULT_SCREENER_CONFIG } from "../trading";
import type { StockScreenerFilter } from "../types";
import {
  DynamicOptionsScreener,
  type ScreeningProviderAssetClass,
} from "../trading";
import type { OptionScreenerFilter } from "../types";
import type { ScenarioDefinition } from "../services/goalScenarioEngine";
import type { GoalScreenCommand } from "../workflows/workflowPorts";
import type { StockScreenDelivery } from "../workflows/stockScreenRunSpec";
import type { StageChainConfig } from "../types";
import type {
  GoalDrivenScreenResult,
  GoalOptionsLegInput,
  GoalStockLegInput,
  OptionsWorkflowDeps,
} from "../services/goalDrivenScreen";
import type { GoalScreenArtifactOutcome } from "../services/goalScreenReports";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/screener-agent",
});

export interface ScreenerRunRequest {
  /** Who triggered the screen. The five dispatch modes (#5028, #3214);
   *  a Run-now route stamps "triggered" (#5052). */
  trigger: JobRunTrigger;
  /** Manual: user filters (search/limit/price-range/trend). Scheduled: { sector }. */
  filters?: StockScreenerFilter;
  /** Scheduled: sector label (issue #421: "ALL" when none was selected). */
  sector?: string;
  /** Universe to screen (#5516: absent → the externalized default). "ALL" auto-shards (see runShardedRetired5828). */
  universe?: UniverseId;
  /** Scheduled: max standout opportunities (default 5). */
  maxItems?: number;
  /** Optional explicit symbol universe (overrides universe selector). */
  symbols?: NasdaqStockListing[];
  /** Cap on symbols quoted via E*TRADE (default: universe default). */
  maxSymbols?: number;
  /** User login for E*TRADE auth scoping. */
  userLogin?: string;
  /**
   * Issue #3331: the broker whose quotes this run reads, and the environment
   * it reads them in. Callers that know the selection pass it, and the run
   * records it — so the saved result and the rendered artefact name the broker
   * that produced them. Absent, the run keeps the legacy E*TRADE wording
   * rather than borrowing the currently selected broker's name.
   */
  broker?: "etrade" | "alpaca" | "public"; // Issue #3990
  /**
   * Issue #3655: live/paper mode for this run, derived from (broker,
   * environment). Recorded on the result for provenance; never
   * re-derived from ambient state at read time.
   */
  mode?: "live" | "paper";
  /** Issue #3655 (effective mode): which resolver leg produced the mode — pin | selection | inference. */
  modeSource?: "pin" | "selection" | "inference";
  /**
   * Issue #2842: tenant partition for the quota charge. When
   * absent, the run owner's login is the partition (the #2426
   * rule: captures already partition by owner login, and no
   * route today carries an IAAA tenant into a screen request).
   * A caller that later supplies a tenant must use the same
   * partition for quota-usage lookups, or the lookup misses.
   */
  tenantId?: string;
  /** E*TRADE environment selected by the signed-in user. */
  environment?: "TEST" | "PROD";
  /**
   * Issue #1007: data provider for this run (#5516: absent → the
   * externalized default). The
   * Yahoo provider quotes through the platform yahoo provider
   * (#1317); it never touches E*TRADE and never falls back to it.
   */
  provider?: StockScreenProvider;
  /**
   * Issue #2860 (Factor 14): the workflow run's W3C traceparent,
   * threaded from the WorkflowJobCommand through the shard request
   * and the adapter. runScreen derives the funnel trace_id from it
   * (funnelTraceIdForRun) so the run's log lines correlate with the
   * workflow's hops; absent, the funnel mints a fresh UUID.
   */
  traceparent?: string;
  /**
   * Issue #4436: the run's explicit data mode — set by the
   * scheduled layer when a run screens under one (full-dataset
   * testing mode, or gap-fill). Carried onto the result so every
   * provenance surface (PDF, event, outcome) can name the mode,
   * never the configured provider's live run.
   */
  yahooDataMode?: YahooDataMode;
  /**
   * Issue #1007: test seam — an injected Yahoo quote fetcher for
   * provider "yahoo" runs (mirrors the pipeline's yahooDeps). Absent
   * in production, where the platform yahoo provider is bound here.
   */
  yahooDeps?: import("../trading").YahooScreenerDeps;
  /**
   * Issue #17 (opt-in, default off — the orchestrator/scheduler set
   * this from the screening.portfolioContext flag): demote
   * concentration-flagged opportunities below unflagged ones. A
   * modifier only — it never filters, never rescores, and a run that
   * cannot load a connected book runs unmodified with a marker
   * reason instead of failing.
   */
  portfolioContext?: boolean;
}

/**
 * Issue #4190 ([One engine] #3550 S1) — the screener substrate's
 * engine-stage surface: the per-stage extractions of
 * runScreenInner's bodies as ScreenerAgent methods, one per
 * catalog stage, driven by the engine's step handlers (the
 * handlers resolve the live deps per invocation and pass them
 * in — live objects never ride a persisted hand-off). The
 * per-run setup lives in ScreenerEngineRunState, owned by the
 * agent in its DO instance fields keyed by run id, rebuilt
 * idempotently on miss; the stage outputs are JSON-only and
 * accumulate through the hand-off (each stage's output carries
 * the prior stages' outputs forward — the engine's hand-off
 * rule gives a node only its parent's output).
 *
 * Placement notes (dependency-forced, not table-literal):
 * - attachTechnicals / attachPersistedSentiment live in the
 *   ANALYSIS stage: the joins need the graded rows, which
 *   only exist after screenUniverse + factor grades. The
 *   gather stage owns the fetch + persisted reads.
 * - No stage boundaries are emitted here: the engine's stage
 *   ledger is the run's stage truth; the #2869 boundaries stay
 *   with the bespoke runScreenInner path until the S2 cutover.
 * - The task ledger + learnings are attempted best-effort
 *   exactly as runScreenInner attempts them (a ledger miss
 *   never breaks a screen); heartbeats ride the same throttle.
 */
export interface ScreenerQuoteDepsBundle {
  yahoo?: YahooScreenerDeps;
  etrade?: ReturnType<typeof bindEtradeQuoteDeps>;
  alpaca?: ReturnType<typeof bindAlpacaQuoteDeps>;
  public?: ReturnType<typeof bindPublicQuoteDeps>;
}

/** Per-run live state, keyed by run id on the agent instance. */
export interface ScreenerEngineRunState {
  runId: string;
  req: ScreenerRunRequest;
  timestamp: string;
  userLogin: string;
  plan: StockScreenPlan;
  quoteTrace: QuoteTrace;
  platformRunId: string;
  taskId: string | null;
  appliedLearnings: string[];
  lastHeartbeatMs: number;
  etrade: ETradeService | null;
  acquired?: AcquiredUniverse;
  technicalsBySymbol?: Map<string, YahooTechnicals>;
  persistedSentiment?: Awaited<ReturnType<typeof readPersistedSentiment>>;
  screenResult?: StockScreenResult;
  allStocks?: ScannedStock[];
  opportunities?: OpportunityStock[];
  result?: ScreenerRunResult;
}

export interface ScreenerFeedStageInput {
  request: ScreenerRunRequest;
  /** Bound by the step handler over the #3941 capture-wired provider (#5823); absent ⇒ the stage refuses SCREENER_QUOTE_DEPS_MISSING by name. */
  quoteDeps?: ScreenerQuoteDepsBundle;
  /** This unit's symbols (the shard's row, or the flat list under monolith). */
  symbols: NasdaqStockListing[];
  timestamp: string;
  goalScreen?: GoalScreenCommand;
}

export interface ScreenerFeedStageOutput {
  timestamp: string;
  userLogin: string;
  universe: string;
  sector: string;
  provider: StockScreenProvider;
  yahooDataMode?: ScreenerRunRequest["yahooDataMode"];
  symbols: NasdaqStockListing[];
  expectedCount: number;
  acquired: AcquiredUniverse;
  platformRunId: string;
  quoteTraceSummary: ReturnType<QuoteTrace["complete"]>;
  taskId: string | null;
  appliedLearnings: string[];
  duplicate?: boolean;
  dupResult?: ScreenerRunResult;
  goalSymbols?: string[];
}

export interface ScreenerGatherStageInput {
  request: ScreenerRunRequest;
  /** Bound by the step handler over the #3941 Yahoo provider (#5823); absent ⇒ the stage refuses SCREENER_HISTORY_DEPS_MISSING by name. */
  historyDeps?: YahooHistoryDeps;
  feedOutput: ScreenerFeedStageOutput;
  goalScreen?: GoalScreenCommand;
}

export interface ScreenerGatherStageOutput extends ScreenerFeedStageOutput {
  technicalsBySymbol: Record<string, YahooTechnicals>;
  technicalsCoverage: { symbols: number; withMacd: number; withGap: number; withAtr: number };
  /** Serialized form of the persisted-sentiment Map (hand-offs are JSON). */
  persistedSentiment: (
    & { entries: [string, FeedSentimentRow][] }
    & Omit<PersistedSentimentRead, "sentimentBySymbol">
  ) | null;
  /**
   * Issue #5874: the portfolio book for the analyze stage's
   * portfolio-context modifier, carried as a JSON snapshot on the
   * parent hand-off (positions ride the hand-off — option (i)).
   * Present whenever the run asked for the modifier
   * (portfolioContext: true) on a market run: the fetched book on
   * success, a `{ ok: false, reason }` snapshot when there is no
   * broker in scope (`no-broker`) or the fetch failed
   * (`positions-unavailable`). Absent when the flag is off or the
   * run is a goal run (the goal leg never consumes positions).
   * The modifier reads this, never the broker — see
   * `loadPortfolioBook` and `screenAnalysisStage`.
   */
  portfolioBook?: PortfolioContextSnapshot;
}

export interface ScreenerGoalRunner {
  (req: {
    scenario: ScenarioDefinition;
    trigger: JobRunTrigger;
    idempotencyKey: string;
    userLogin?: string;
    environment?: "TEST" | "PROD";
    assetClasses?: ("stocks" | "options")[];
    symbols?: string[];
    provider?: "yahoo";
    yahooDataMode?: YahooDataMode;
    /** Issue #4279: caller base filters, carried from the goal command (see GoalScreenCommand). */
    baseStockFilter?: StockScreenerFilter;
    baseOptionsFilter?: OptionScreenerFilter;
  }): Promise<{ task: unknown; executed: boolean; result?: GoalDrivenScreenResult }>;
}

export interface ScreenerAnalysisStageInput {
  request: ScreenerRunRequest;
  gatherOutput: ScreenerGatherStageOutput;
}

/** Input for the GOAL stage (catalog: analysis — the goal dispatch). The goal leg's own stage (#5873): the goal runner is the engine method (runGoalScreenOnEngine) unless a test injects a fake. */
export interface ScreenerGoalStageInput {
  request: ScreenerRunRequest;
  gatherOutput: ScreenerGatherStageOutput;
  goalScreen: GoalScreenCommand;
  goalRunner?: ScreenerGoalRunner;
}

export interface ScreenerAnalysisStageOutput extends ScreenerGatherStageOutput {
  screenResult: { totalScanned: number; matchedCount: number; filterSummary: unknown; rejections?: unknown };
  allStocks: ScannedStock[];
  opportunities: OpportunityStock[];
  sentimentCoverage: { symbols: number; withSentiment: number };
  portfolioContext?: PortfolioContextMarker;
  goalTask?: unknown;
  goalExecuted?: boolean;
  goalResult?: GoalDrivenScreenResult;
}

export interface ScreenerStoreDoor {
  (payload: unknown, userLogin: string, opts?: { goalScreen?: GoalScreenCommand }): Promise<unknown>;
}

export interface ScreenerStoreStageInput {
  request: ScreenerRunRequest;
  analysisOutput: ScreenerAnalysisStageOutput;
  goalScreen?: GoalScreenCommand;
  storeReport: ScreenerStoreDoor;
}

export interface ScreenerStoreStageOutput extends ScreenerAnalysisStageOutput {
  result?: ScreenerRunResult;
  goalEnvelope?: Record<string, unknown>;
  payload: unknown;
  stored: boolean;
  reportId?: string;
  storeError?: string;
}

export interface ScreenerServeStageInput {
  storeOutput: ScreenerStoreStageOutput;
}

export interface ScreenerServeStageOutput extends ScreenerStoreStageOutput {
  servedReport: {
    reportId?: string;
    formats: { format: "pdf" | "xlsx" | "csv"; key?: string; status?: string }[];
    servedAt: string;
  };
}

export interface ScreenerDeliverDoor {
  (
    payload: unknown,
    userLogin: string,
    opts?: {
      goalScreen?: GoalScreenCommand;
      deliveryId?: string;
      /** Issue #4280 ([One engine] #3550 S5): see ScreenerStepDeps["deliverOutcome"]. */
      delivery?: StockScreenDelivery;
      stageChain?: StageChainConfig;
      chainId?: string;
      canonicalReportId?: string;
    },
  ): Promise<void>;
}

export interface ScreenerDeliverStageInput {
  serveOutput: ScreenerServeStageOutput;
  deliver: boolean;
  /** Issue #6761: coded reason delivery is skipped, when deliver is false. */
  deliverSkipReason?: string;
  deliveryId: string;
  goalScreen?: GoalScreenCommand;
  /** Issue #4280 ([One engine] #3550 S5): carried from the command params (market) — see the deliver step. */
  delivery?: StockScreenDelivery;
  stageChain?: StageChainConfig;
  /** Issue #4280: the engine job id — the chain id for chained runs. */
  chainId?: string;
  deliverOutcome: ScreenerDeliverDoor;
}

export interface ScreenerDeliverStageOutput extends ScreenerServeStageOutput {
  delivered: boolean;
  deliverSkipped?: boolean;
  /** Issue #6761: the coded skip reason, carried into collation. */
  deliverSkipReason?: string;
  deliverError?: string;
}

/** The narrow agent surface the engine's screener steps call. */
export interface ScreenerAgentPort {
  screenFeedStage(runId: string, input: ScreenerFeedStageInput): Promise<ScreenerFeedStageOutput>;
  screenGatherStage(runId: string, input: ScreenerGatherStageInput): Promise<ScreenerGatherStageOutput>;
  screenAnalysisStage(runId: string, input: ScreenerAnalysisStageInput): Promise<ScreenerAnalysisStageOutput>;
  screenGoalStage(runId: string, input: ScreenerGoalStageInput): Promise<ScreenerAnalysisStageOutput>;
  screenStoreStage(runId: string, input: ScreenerStoreStageInput): Promise<ScreenerStoreStageOutput>;
  screenServeStage(runId: string, input: ScreenerServeStageInput): Promise<ScreenerServeStageOutput>;
  screenDeliverStage(runId: string, input: ScreenerDeliverStageInput): Promise<ScreenerDeliverStageOutput>;
  runGoalScreen(req: Parameters<ScreenerAgent["runGoalScreen"]>[0]): Promise<{ task: ScreenerTask; executed: boolean; result?: GoalDrivenScreenResult }>;
  /**
   * Issue #6072 (#4437 slice 6d-a) — the goal composition's production
   * bindings: the quota charge (the DO-SQLite quota counters live
   * here, not in D1), the two leg dispatches (their trade client /
   * universe deps / screeners are built here, from the same private
   * builders runGoalScreenOnEngine used), and the artifact tail (the
   * DO-storage blob store lives here). The composition steps call
   * these when no dep is injected; 6d-b (#6073) and 6d-c (#6074)
   * re-point the legs onto engine nodes and remove the leg bindings.
   */
  chargeGoalScreenQuota(input: { userLogin: string; runId: string }): Promise<void>;
  runGoalStockLeg(input: GoalStockLegInput): Promise<ScreeningResult>;
  runGoalOptionsLeg(input: GoalOptionsLegInput): Promise<ScreeningResult>;
  generateGoalScreenArtifacts(result: GoalDrivenScreenResult): Promise<GoalScreenArtifactOutcome>;
}

export interface ScreenerRunResult {
  timestamp: string;
  trigger: JobRunTrigger;
  /** Issue #1007: the data provider that produced this run. */
  provider: StockScreenProvider;
  /**
   * Issue #3331 (programme #3292): the broker whose quotes produced this run.
   * Absent on runs recorded before provenance existed — those were E*TRADE's,
   * the only broker wired then — and the artifact says so rather than
   * claiming whichever broker happens to be selected now.
   */
  broker?: "etrade" | "alpaca" | "public"; // Issue #3990
  /** Issue #3331: the environment the run read quotes in (TEST = paper). */
  environment?: "TEST" | "PROD";
  /**
   * Issue #3655: live/paper mode for this run. Absent on runs
   * recorded before mode provenance existed.
   */
  mode?: "live" | "paper";
  /** Issue #3655 (effective mode): which resolver leg produced the mode — pin | selection | inference. */
  modeSource?: "pin" | "selection" | "inference";
  /**
   * Issue #4436: the run's explicit data mode, carried from
   * the request when the run screened under one (see the request
   * field).
   */
  yahooDataMode?: YahooDataMode;
  /** Universe screened (issue #270). */
  universe: UniverseId;
  sector: string;
  success: boolean;
  totalScanned: number;
  /** Symbols selected for this run before E*TRADE quote failures. */
  expectedCount?: number;
  matchedCount: number;
  /** Standout opportunities (the screening result — what matters). */
  opportunities: OpportunityStock[];
  /** Full scanned set with provenance (for the results table). */
  allStocks: ScannedStock[];
  /** Issue #2773: post-screening Pareto frontier over allStocks (default objectives momentumScore + changePercent, both maximize). Additive view only — opportunities, ranking, delivery, and charging are unchanged; absent on failed runs. */
  pareto?: import("../workflows/paretoFrontier").ParetoEvaluation;
  discoveryMessage: string;
  /** Summary of criteria applied during screening. */
  filterSummary?: string;
  /**
   * Issue #2863 (S3): the validated criteria (filters) this run
   * screened on, stamped at store time so report replay reads
   * them from the persisted canonical copy. Absent when the
   * request carried no filters — replay marks that gap partial;
   * the store stage never invents criteria.
   */
  criteria?: StockScreenerFilter;
  /**
   * Issue #462: set when the screen ran on an incomplete quote set. The
   * result is a qualified partial report — never a complete screen, never
   * a failure. Zero quotes still fails honestly (success:false + error).
   */
  partial?: PartialQuoteQualification;
  /** Issue #728: per-symbol rejection reasons for the Slack breakdown. */
  rejections?: { symbol: string; reason: string }[];
  /**
   * Issue #17: portfolio-context marker — present whenever the caller
   * asked for the modifier (portfolioContext: true). `applied` means
   * the modifier ran against a connected book; otherwise `reason`
   * names why the ranking is unmodified. Consumers (PDF, event,
   * outcome) must surface this whenever they surface opportunities,
   * so a modified ranking is never presented as raw.
   */
  portfolioContext?: PortfolioContextMarker;
  /**
   * Issue #1184 (#1173 R2): technicals coverage for this run — how
   * many quoted symbols the Yahoo history leg actually produced
   * MACD / gap values for. Recorded so a technicals outage is data
   * (the 2026-10-23 run showed blank MACD/Gap on every row with no
   * signal anywhere that history coverage was zero). #3931: ATR
   * coverage rides the same record (same bars).
   */
  technicalsCoverage?: { symbols: number; withMacd: number; withGap: number; withAtr?: number };
  /**
   * #3932: sentiment coverage for this run — how many quoted
   * symbols the persisted sentiment copy actually labelled.
   * Recorded so a sentiment gap is data (a run with zero
   * coverage shows "—" on every row with the reason visible
   * in the run record, instead of a silent heuristic).
   */
  sentimentCoverage?: { symbols: number; withSentiment: number };
  /** Per-run PDF key populated by persistRun after the PDF is stored. */
  pdfKey?: string;
  /** Issue #822: explicit PDF generation status. 'failed' means generatePdfAsset
   *  threw or returned null — the publisher must NOT fall back to a stale PDF. */
  pdfStatus?: "generated" | "failed" | "skipped";
  /** When pdfStatus is 'failed', the error that caused it. */
  pdfError?: string;
  /** Per-run XLSX key populated by persistRun after the XLSX report is stored. */
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed" | "skipped";
  xlsxError?: string;
  /** Issue #1346: per-run CSV key, populated by persistRun after
   *  the CSV report is stored (same failure contract as XLSX). */
  csvKey?: string;
  csvStatus?: "generated" | "failed" | "skipped";
  csvError?: string;
  /** Issue #816: quote pipeline trace summary for the UI. */
  quoteTrace?: {
    traceId: string;
    symbolCount: number;
    batchCount: number;
    quotesReceived: number;
    quotesFailed: number;
    failuresByCategory: Record<string, number>;
    batches: Array<{
      batchIndex: number;
      symbolCount: number;
      httpStatus: number | null;
      quotesReceived: number;
      failures: Array<{ symbol: string; category: string; detail: string }>;
      durationMs: number;
    }>;
  };
  error?: string;
  /** Duplicate scheduled delivery was suppressed by the shared per-user DO. */
  skippedDuplicate?: boolean;
  /** Issue #607: durable task record id for this run (screener task ledger). */
  taskId?: string;
  /** Issue #1157 (E2): the data-provider platform run id for
   *  E*TRADE-provider runs — minted at run start, carried in every
   *  capture the run's quote fetches write, and stamped here so the
   *  result and its captures share one identity. Absent for
   *  non-E*TRADE providers (their platform cutover is a later slice). */
  runId?: string;
  /** Issue #706: learnings applied at run start. */
  appliedLearnings?: string[];
}

const LATEST_KEY = "screener:latest";
/** Issue #624: minimum interval between task heartbeat writes during a run. */
const SCREENER_HEARTBEAT_MIN_MS = 60_000;
const HISTORY_KEY = "screener:history";
// Issue #297: Per-run PDF storage (not a single shared key).
// Each run gets its own key to prevent franken-PDFs.
const PDF_KEY_PREFIX = "screener:pdf:";
const PDF_LATEST_KEY = "screener:latest.pdf";
// XLSX report storage
const XLSX_LATEST_KEY = "screener:latest.xlsx";
const CSV_LATEST_KEY = "screener:latest.csv";
// Issue #361: Options PDF storage (mirrors stock pattern). Since #1023
// (single PDF path) per-run options PDFs are generated + stored by
// ReportAssetAgent and addressed by its key; this constant remains only
// as the read key for getLatestOptionsPdf's legacy local lookup.
const OPTIONS_PDF_LATEST_KEY = "options:latest.pdf";
/** Issue #1195 (#1173 R3b): options XLSX storage keys. */
const OPTIONS_XLSX_KEY_PREFIX = "options:xlsx:";
const OPTIONS_XLSX_LATEST_KEY = "options:latest.xlsx";
const OPTIONS_CSV_LATEST_KEY = "options:latest.csv";

/**
 * Issue #5874 ([One engine] #4437 slice 3c) — the gather leg's
 * portfolio fetch: the ONE live broker leg for the portfolio
 * modifier, fetched in the gather stage so the analyze stage
 * reads the book off the hand-off instead of the broker
 * (option (i); option (ii), a live fetch inside analyze, was
 * rejected — analyze's input model is persisted/hand-off data).
 * Best-effort, exactly like the gather stage's persisted reads:
 * no broker in scope ⇒ the `no-broker` snapshot (Yahoo runs never
 * touch the broker); a failed fetch ⇒ `positions-unavailable`.
 * The caller never has to catch — the snapshot always answers.
 */
export async function loadPortfolioBook(
  provider: StockScreenProvider,
  broker: ETradeService | null,
): Promise<PortfolioContextSnapshot> {
  if (provider !== "etrade" || !broker) {
    return { ok: false, reason: "no-broker" };
  }
  try {
    const { account, positions } = await broker.fetchPortfolioRemote(
      undefined,
      true,
    );
    return {
      ok: true,
      accountId: account.accountId,
      positions: positions.map((p) => ({
        symbol: p.symbol,
        marketValue: p.marketValue,
      })),
    };
  } catch {
    return { ok: false, reason: "positions-unavailable" };
  }
}

export class ScreenerAgent extends PortThink {
  private orm: DatabaseORM | null = null;

  /**
   * Issue #4190 — per-run engine state, keyed by engine run id.
   * The live half of a run (QuoteTrace, E*TRADE service, task
   * id, heartbeat clock) cannot ride a persisted artifact, so
   * it lives here; the JSON half rides the hand-off. Rebuilt
   * idempotently on miss from the step's own inputs.
   */
  private screenerEngineStates = new Map<string, ScreenerEngineRunState>();

  /**
   * #2303 (#1976 step 1): the data-provider platform ports,
   * built lazily from env (AGENT_DB) and schema-ensured once
   * per instance. The platform* helpers below run each platform
   * store interaction through the ports when they are bound
   * (production) and through the legacy DO store otherwise —
   * reads and writes always use the SAME side within a block,
   * so route resolution never reads a store the bootstrap did
   * not write.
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
   * Issue #5082 (S2) — the lazily created OTel metrics
   * recorder for the quota counter (quota.report_runs). Cached
   * on the agent (the agent is long-lived, so the
   * MeterProvider's periodic reader keeps exporting). A
   * creation failure falls back to a disabled recorder (a
   * no-op) — metrics never fail a quota charge.
   */
  private otelMetricsRecorderCache: OtelMetricsRecorder | null = null;

  private quotaMetricsRecorder(): OtelMetricsRecorder {
    if (!this.otelMetricsRecorderCache) {
      try {
        this.otelMetricsRecorderCache = createOtelMetrics(this.env).recorder;
      } catch {
        // Fall back to a disabled recorder (a no-op).
        this.otelMetricsRecorderCache = createOtelMetricsRecorder({
          meter: new MeterProvider().getMeter("cfagent-quota-fallback"),
          settings: {
            exportIntervalMs: 300000,
            freeTierDailyWriteLimit: 100000,
            freeTierDailyReadQueryLimit: 10000,
            healthPipelineMaxFailureRate: 0.05,
            sloResourceRowsReadMaxPct: 0.7,
          },
          isEnabled: () => false,
        });
      }
    }
    return this.otelMetricsRecorderCache;
  }

  /**
   * Issue #5082 (S2) — the quota-charge metrics hook: records
   * one quota.report_runs metric per charged report run. The
   * hook is best-effort (a recorder throw never fails the
   * gate — the gate wraps the hook in try/catch too).
   */
  private quotaMetricsOnCharge(): (charge: {
    userLogin: string;
    kind: string;
    tenantId: string;
  }) => void {
    return (charge) => {
      try {
        this.quotaMetricsRecorder().recordQuotaCharge(charge);
      } catch {
        // Best-effort metrics hook.
      }
    };
  }

  private async platformBootstrap(): Promise<void> {
    const { config } = await this.dataProviderPorts();
    if (config) await config.bootstrapDataProviders();
    else bootstrapDataProviders(this.ctx.storage.sql);
  }

  private async platformConfig(
    id: "etrade" | "public" | "yahoo" | "nasdaq" | "alpaca"
  ): Promise<ProviderConfigRecord | null> {
    const { config } = await this.dataProviderPorts();
    return config
      ? config.getProviderConfig(id)
      : getProviderConfig(this.ctx.storage.sql, id);
  }

  private async platformConfigs(): Promise<ProviderConfigRecord[]> {
    const { config } = await this.dataProviderPorts();
    return config
      ? config.listProviderConfigs()
      : listProviderConfigs(this.ctx.storage.sql);
  }

  private async platformRoutes(): Promise<CapabilityRouteRecord[]> {
    const { config } = await this.dataProviderPorts();
    return config
      ? config.listCapabilityRoutes()
      : listCapabilityRoutes(this.ctx.storage.sql);
  }

  private async platformTransition(
    id: string,
    action: ProviderLifecycleAction,
    actor: string,
    deps: ProviderTransitionDeps
  ): Promise<ProviderConfigRecord> {
    const { config } = await this.dataProviderPorts();
    return config
      ? transitionProviderViaPort(config, id, action, actor, deps)
      : transitionProvider(this.ctx.storage.sql, id, action, actor, deps);
  }

  private async platformCaptureDeps(): Promise<{
    sql: SqlStorage;
    blobStorage: CaptureBlobStorage;
    env: Env;
    capturePort?: ProviderCaptureStore;
  }> {
    const { captures } = await this.dataProviderPorts();
    return {
      sql: this.ctx.storage.sql,
      blobStorage: this.ctx.storage,
      env: this.env,
      ...(captures ? { capturePort: captures } : {}),
    };
  }

  private getOrm(): DatabaseORM {
    if (!this.orm) {
      // Issue #2361 (#1976 step 4e): the standard composition —
      // DatabaseORM over the instance's own storage handle, the
      // construction every other host uses. The hand-rolled exec
      // facade that stood here (a wrapper whose only effect was
      // spreading the cursor into an array, which the ORM's
      // Array.from reads already do) is retired.
      this.orm = new DatabaseORM(this.ctx.storage.sql);
    }
    return this.orm;
  }

  async claimScheduledExecution(jobKey: string, environment?: string): Promise<boolean> {
    const slot = new Date().toISOString().slice(0, 16);
    const key = `screening:scheduled:last-slot:${environment || "PROD"}:${jobKey}`;
    const storage = this.ctx.storage as any;
    if (typeof storage.transaction === "function") {
      return storage.transaction(async (txn: any) => {
        const current = await txn.get(key) as { slot: string } | undefined;
        if (current?.slot === slot) return false;
        await txn.put(key, { environment, jobKey, slot });
        return true;
      });
    }
    const current = await storage.get(key) as { slot?: string } | undefined;
    if (current?.slot === slot) return false;
    await storage.put(key, { environment, jobKey, slot });
    return true;
  }

  private static OWNER_STORAGE_KEY = "screener:owner-login";

  /**
   * Issue #1185: record this instance's owner at entry — the login the
   * orchestrator threaded from the validated session header (or the
   * schedule's stored owner) when dispatching work to this instance.
   */
  private async recordOwner(userLogin: string): Promise<void> {
    if (userLogin) {
      await this.ctx.storage.put(ScreenerAgent.OWNER_STORAGE_KEY, userLogin);
    }
  }

  /**
   * Issue #1185: this instance's owner login — the owner recorded at
   * entry; before any entry, the instance name itself encodes it
   * (`screener:<login>`; the bare shared instance belongs to the
   * configured service identity). Fail closed when none exists: there
   * is no synthetic shared identity to attribute runs or reports to.
   */
  private async userLogin(): Promise<string> {
    const recorded = await this.ctx.storage.get<string>(ScreenerAgent.OWNER_STORAGE_KEY);
    if (recorded) return recorded;
    const name = this.name ?? "";
    if (name.startsWith("screener:")) return name.slice("screener:".length);
    if (name === "default") {
      const serviceLogin = getServiceUserLogin(this.env);
      if (serviceLogin) return serviceLogin;
    }
    throw new Error("ScreenerAgent has no owner identity recorded for this instance (issue #1185: no default identity).");
  }

  /**
   * Issue #607: task-ledger store over this agent's Durable Object storage.
   * Ledger keys live under screener:task: / screener:idem: — alongside
   * the run blobs, in the same per-account Durable Object.
   */
  private taskStore(): ScreenerTaskStore {
    const storage = this.ctx.storage as any;
    return {
      get: async (key: string): Promise<string | null> => {
        try {
          const v = await storage.get(`screener:${key}`);
          return typeof v === "string" ? v : null;
        } catch {
          return null;
        }
      },
      set: async (key: string, value: string): Promise<void> => {
        await storage.put(`screener:${key}`, value);
      },
      delete: async (key: string): Promise<void> => {
        await storage.delete(`screener:${key}`);
      },
      list: async (
        prefix: string
      ): Promise<Array<{ key: string; value: string }>> => {
        try {
          const map = (await storage.list({ prefix: `screener:${prefix}` })) as Map<
            string,
            unknown
          >;
          return [...map.entries()]
            .filter(([, v]) => typeof v === "string")
            .map(([key, value]) => ({ key, value: value as string }));
        } catch {
          return [];
        }
      },
    };
  }

  private taskLedger(): ScreenerTaskLedger {
    return new ScreenerTaskLedger(this.taskStore());
  }

  /**
   * Cloudflare Agents lifecycle: reconcile durable work left by a
   * prior incarnation (issue #2733, tracker #2708 A9). A fresh
   * incarnation has executed nothing, so every active task-ledger
   * record found at start belongs to a dead incarnation — that
   * incarnation's runs were interrupted mid-flight and their
   * records are recovered (marked interrupted) here, at first
   * touch, instead of waiting for the orchestrator's six-hourly
   * stale sweep (#618) to reach this instance. Recovery failure
   * must never break agent start — a throw out of onStart is
   * terminal for the instance — so it is logged, not propagated;
   * the #618 sweep remains the backstop for anything this pass
   * misses.
   */
  override async onStart(): Promise<void> {
    try {
      const recovered = await this.recoverInterruptedScreenerTasks();
      if (recovered.length > 0) {
        structuredLog.warn("screenerAgent.on_start_recovery_interrupted", {
          message: `[ScreenerAgent] Start-up recovery marked ${recovered.length} interrupted screener task(s) as failed → escalated.`,
          recoveredCount: recovered.length,
        });
      }
    } catch (error) {
      structuredLog.error("screenerAgent.on_start_recovery_failed", {
        message: "[ScreenerAgent][onStart] Interrupted-run recovery failed:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Issue #607 — durable task record for a screener run. runScreen
   * creates + begins a task before screening and resolves it on every
   * exit path; the record lives with the work in this DO.
   */
  async createScreenerTask(input: {
    trigger: JobRunTrigger;
    universe: string;
    sector: string;
    userLogin?: string;
    idempotencyKey: string;
  }): Promise<{ task: ScreenerTask; created: boolean }> {
    return this.taskLedger().create(input);
  }

  /** Claim + start a queued task (the run begins). */
  async beginScreenerTask(id: string): Promise<ScreenerTask> {
    const ledger = this.taskLedger();
    await ledger.claim(id);
    return ledger.start(id);
  }

  /** Issue #624: refresh a task's heartbeat during a long run. */
  async heartbeatScreenerTask(id: string): Promise<ScreenerTask> {
    return this.taskLedger().heartbeat(id);
  }

  async completeScreenerTask(
    id: string,
    outcome: {
      runTimestamp: string;
      totalScanned: number;
      matchedCount: number;
      opportunitiesCount: number;
      partial: boolean;
      evaluation: ScreenerTaskEvaluation;
    }
  ): Promise<ScreenerTask> {
    return this.taskLedger().complete(id, outcome);
  }

  /** Fail a task; escalate=true leaves it in `escalated` for a human. */
  async failScreenerTask(
    id: string,
    error: string,
    escalate: boolean
  ): Promise<ScreenerTask> {
    const ledger = this.taskLedger();
    const failed = await ledger.fail(id, error);
    return escalate
      ? ledger.escalate(id, "screener run failed; awaiting human review")
      : failed;
  }

  /** Close a task that will not run (e.g. a suppressed duplicate). */
  async cancelScreenerTask(id: string, note?: string): Promise<ScreenerTask> {
    return this.taskLedger().cancel(id, note);
  }

  async getScreenerTask(id: string): Promise<ScreenerTask | null> {
    return this.taskLedger().get(id);
  }

  async listScreenerTasks(limit = 50): Promise<ScreenerTask[]> {
    return this.taskLedger().list(limit);
  }

  /** Issue #615 (R4): active screener tasks whose heartbeat aged out. */
  async findStaleScreenerTasks(
    staleAfterMs: number = DEFAULT_STALE_AFTER_MS
  ): Promise<ScreenerTask[]> {
    return this.taskLedger().findStale(staleAfterMs);
  }

  /** Issue #615 (R4): close stale screener tasks as failed → escalated. */
  async sweepStaleScreenerTasks(
    staleAfterMs: number = DEFAULT_STALE_AFTER_MS
  ): Promise<ScreenerTask[]> {
    return this.taskLedger().sweepStale(staleAfterMs);
  }

  /**
   * Issue #2733 (tracker #2708 A9): close every active screener
   * task as interrupted (failed → escalated, the interruption
   * recorded in the task's history). Invoked by onStart, where an
   * active record is orphaned by construction (see onStart); also
   * callable directly. Never auto-reruns a screen — the run may
   * have partially happened (#615), and retry-as-new-run belongs
   * to the workflow layer above (#2409). The concurrent-run lock
   * is deliberately NOT touched: its rows expire by their own
   * stale rule (#1993), and because the recovered record is
   * terminal, a later lock takeover can neither resurrect it nor
   * double-execute it.
   */
  async recoverInterruptedScreenerTasks(): Promise<ScreenerTask[]> {
    return this.taskLedger().recoverInterrupted(
      "interrupted: agent restarted before the run completed (start-up recovery)"
    );
  }

  /** Issue #635: delete terminal task records past the retention tiers. */
  async pruneExpiredScreenerTasks(): Promise<string[]> {
    return this.taskLedger().pruneExpired();
  }

  /**
   * Issue #1993: synchronous-SQL adapter for the run lock, plus the
   * submission-gate probe the sharded path calls on this instance's
   * stub. The probe takes an explicit login: a fresh stub has no
   * recorded owner yet, and the gate knows the run's owner already.
   * These live before runScreen on purpose: the #624 heartbeat pin
   * slices runScreen's source up to the next async method, so no
   * async method may sit between runScreen and runScreenInner.
   */
  private screenRunLockCache: ScreenRunLockPort | null = null;

  /**
   * Issue #2361 (#1976 step 4e): the run lock behind its port,
   * composed over this instance's own storage. The accessor is
   * synchronous and memoized — composition executes nothing, and
   * the lock operations themselves stay synchronous (the #1993
   * atomicity the port contract requires).
   */
  private screenRunLock(): ScreenRunLockPort {
    if (!this.screenRunLockCache) {
      this.screenRunLockCache = createScreenRunLockPort(
        this.ctx.storage.sql,
        { env: this.env },
      );
    }
    return this.screenRunLockCache;
  }

  private userRequestQuotaCache: UserRequestQuotaPort | null = null;

  /**
   * Issue #2842: the per-user report-run quota counters behind
   * their port, composed over this instance's own storage —
   * the same residency as the screen lock (the instance IS the
   * user partition). The accessor is synchronous and memoized;
   * composition executes nothing.
   */
  private userRequestQuota(): UserRequestQuotaPort {
    if (!this.userRequestQuotaCache) {
      this.userRequestQuotaCache = createUserRequestQuotaPort(
        this.ctx.storage.sql,
      );
    }
    return this.userRequestQuotaCache;
  }

  private userRequestQuotaAsyncCache: UserRequestQuotaAsyncPort | null = null;

  /**
   * Issue #6699 — the quota ledger's one home is D1: every
   * residency charges the same #2842 pool through the async
   * port. An unbound AGENT_DB fails closed through the gate's
   * unavailable mapping (the port's first call throws).
   */
  private userRequestQuotaAsync(): UserRequestQuotaAsyncPort {
    if (!this.userRequestQuotaAsyncCache) {
      const d1 = (this.env as { AGENT_DB?: D1Database }).AGENT_DB;
      this.userRequestQuotaAsyncCache = d1
        ? createD1UserRequestQuotaPort(d1)
        : {
            ensureSchema: async () => {
              throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
            },
            probe: async () => {
              throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
            },
            chargeWindowIfBelowLimit: async () => {
              throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
            },
            grantOverride: async () => {
              throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
            },
            listOverrides: async () => {
              throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
            },
          };
    }
    return this.userRequestQuotaAsyncCache;
  }

  /**
   * Issue #2842: resolve the quota policy from env, logging
   * invalid keys (they fall back to defaults, never silently).
   */
  private userRequestQuotaPolicy() {
    const resolved = resolveUserRequestQuota(this.env);
    if (resolved.invalid.length > 0) {
      structuredLog.warn("screenerAgent.user_request_quota_policy_invalid", {
        message: `[ScreenerAgent] user request quota config error: ${resolved.invalid.join(", ")} — falling back to defaults`,
        invalid: resolved.invalid,
      });
    }
    return resolved;
  }

  /**
   * Issue #2842: remaining quota for a user, pre-run. The
   * tenant partition defaults to the login (the gate's default
   * when no caller supplies one); pass the same tenantId the
   * run gate saw, or the lookup misses that partition's rows.
   */
  async getUserRequestQuotaUsage(
    userLogin?: string,
    tenantId?: string,
  ): Promise<QuotaUsageView> {
    const login = userLogin ?? (await this.userLogin());
    return getUserRequestQuotaUsageAsync({
      port: this.userRequestQuotaAsync(),
      policy: this.userRequestQuotaPolicy(),
      tenantId: tenantId ?? login,
      userLogin: login,
    });
  }

  /**
   * Issue #4278: charge one screen against a user's request
   * quota — the thin wrapper the one engine seam (runStockScreenViaEngine)
   * charges through, one charge per shard, BEFORE the workflow
   * starts (the runScreen gate order: lock probe first, charge
   * second, start last). The tenant partition defaults to the
   * login, exactly as the runScreen gate charged it; pass the
   * same tenantId the probe saw, or the charge lands in the
   * wrong partition. A refusal throws (UserRequestQuotaExceededError
   * / UserRequestQuotaUnavailableError); a charge that lands
   * stands even if the start then fails, as on the direct path.
   */
  async chargeScreenQuota(input: {
    userLogin?: string;
    tenantId?: string;
    runId: string;
  }): Promise<void> {
    const login = input.userLogin ?? (await this.userLogin());
    await checkAndChargeUserRequestQuotaAsync({
      port: this.userRequestQuotaAsync(),
      policy: this.userRequestQuotaPolicy(),
      tenantId: input.tenantId ?? login,
      userLogin: login,
      kind: "screen",
      runId: input.runId,
      onCharge: this.quotaMetricsOnCharge(),
    });
  }

  /**
   * Issue #2842: all override rows for a user (newest first),
   * for the admin surface. Same partition rule as the usage view.
   */
  async listUserRequestQuotaOverrides(
    userLogin?: string,
    tenantId?: string,
  ) {
    const login = userLogin ?? (await this.userLogin());
    return this.userRequestQuotaAsync().listOverrides({
      tenantId: tenantId ?? login,
      userLogin: login,
    });
  }

  /**
   * Issue #2842: record an audited admin override grant. The
   * grant targets the CURRENT window of its kind (the route
   * passes the current window key); a null expiry fills to
   * that window's end, so a grant can never leak into the next
   * window. The row itself is the auditable record (admin,
   * user, tenant, grant, timestamp); the server route also
   * writes the IAAA audit event and reports `audited` honestly.
   */
  async grantUserRequestQuotaOverride(input: {
    tenantId?: string;
    userLogin: string;
    windowKind: "daily" | "weekly" | "monthly";
    windowKey: string;
    extraRuns: number;
    grantedBy: string;
    reason: string;
    expiresMs?: number | null;
  }) {
    const login = input.userLogin;
    const validated = validateQuotaOverrideInput({
      tenantId: input.tenantId ?? login,
      userLogin: login,
      windowKind: input.windowKind,
      windowKey: input.windowKey,
      extraRuns: input.extraRuns,
      grantedBy: input.grantedBy,
      reason: input.reason,
    });
    const expiresMs =
      input.expiresMs ?? quotaWindowEndForKey(validated.windowKind, validated.windowKey);
    return this.userRequestQuotaAsync().grantOverride({ ...validated, expiresMs });
  }

  async isScreenRunning(
    universe: string,
    userLogin?: string,
  ): Promise<{ running: boolean; startedAt: number | null; runId: string | null; status: "running" | "idle" }> {
    const login = userLogin ?? (await this.userLogin());
    const universeKey = universe || "nasdaq100";
    // #2840: the probe now also names the in-flight run (id +
    // status) so a second session can be told what it is waiting
    // on; `running`/`startedAt` are unchanged for existing gates.
    return screenInFlightFromProbe(
      this.screenRunLock().isRunning(login, universeKey),
      login,
      universeKey,
    );
  }

  /**
   * Issue #2223 (final slice): A2A door, cfpay signature — the edge
   * dispatcher (src/a2a) resolves the "screener" name to this class
   * on the service instance ("default", and only when a service
   * identity is configured) and calls this with the parsed body +
   * origin (a Request cannot cross the DO RPC boundary). Thin
   * delegation to the dispatch module (./screenerA2aDispatch),
   * which attributes runs to the service identity and fails closed
   * without one; the bound methods are injected here because they
   * are class-bound. Returns the collected { text, data } outcome.
   */
  async handleA2A(body: unknown, origin: string): Promise<ScreenerA2AOutcome> {
    void origin; // reserved for per-origin policy (cfpay parity); unused in v1
    const data = await dispatchScreenerA2A(this.env, body, {
      executor: {
        // Issue #4278: the gates the one engine seam admits
        // run_screen through (the direct runScreen binding is
        // gone with the executor's runScreen field).
        isScreenRunning: (universe, userLogin) => this.isScreenRunning(universe, userLogin),
        chargeScreenQuota: (input) => this.chargeScreenQuota(input),
        getLatest: () => this.getLatest(),
        getHistory: () => this.getHistory(),
        listScreenerTasks: (limit) => this.listScreenerTasks(limit),
      },
      // Issue #4279: the DO SQL store the one goal seam reads the
      // canonical row back from (the direct runGoalScreen binding
      // is gone with the executor's runGoalScreen field).
      getSql: () => this.ctx.storage.sql,
    });
    return screenerA2AOutcome(data);
  }

  /**
   * Run a screen through the one pipeline. Market data comes from the
   * run's provider (E*TRADE by default, or the Yahoo adapter) — a
   * provider failure surfaces honestly (no fallback substitution).
   */
  async runScreen(req: ScreenerRunRequest): Promise<ScreenerRunResult> {
    const timestamp = new Date().toISOString();
    const cfg = DEFAULT_SCREENER_CONFIG;
    // Issue #828: prevent concurrent runs for same user/universe.
    // Multiple clicks were spawning parallel runs that exhausted the
    // Cloudflare subrequest budget and spammed Slack with partials.
    // Issue #1185: the run's owner is the request's threaded login;
    // record it at entry so later reads on this instance resolve to
    // the same owner. Without one, the recorded/derived owner applies.
    // Issue #1993: the lock lives in this instance's own SQLite and is
    // acquired synchronously — the old async-KV check-then-act let two
    // truly simultaneous calls both pass. Same scope (user + universe)
    // and same 5-minute stale takeover, now atomic. The monolithic
    // scheduled / Trigger-Now path delegates here on this same
    // per-owner instance, so this one lock covers manual, scheduled,
    // Trigger-Now, and workflow runs alike.
    if (req.userLogin) await this.recordOwner(req.userLogin);
    const lockLogin = await this.userLogin();
    const lockUniverse = req.universe || "nasdaq100";
    // Issue #2860 (Factor 14): ONE trace_id for the whole run,
    // derived once from the workflow traceparent when the run
    // carries one — the lock refusal, started, completed, and
    // failed lines all share it, so the run correlates with the
    // workflow's hops by trace_id.
    const traceId = funnelTraceIdForRun(req.traceparent);
    const lock = this.screenRunLock().acquire(lockLogin, lockUniverse);
    if (!lock.acquired) {
      // #2840: the refusal now names the in-flight run (id +
      // status) for the second submitter; the historical message
      // prefix is preserved so the #832 routes still match.
      const err = new ScreenAlreadyRunningError(lockLogin, lockUniverse, lock.startedAt, Date.now());
      // Issue #2868: the lock refusal is a classified, logged
      // failure (retryable) — the throw itself is unchanged.
      logScreenRunEvent({
        event: "screen.failed",
        trigger: req.trigger,
        universe: lockUniverse,
        userLogin: lockLogin,
        traceId,
        classification: classifyScreenFailure(err),
        error: err.message,
      });
      throw err;
    }
    if (lock.tookOverStale) {
      structuredLog.warn("screenerAgent.run_screen_stale_lock_takeover", {
        message: "[ScreenerAgent] Stale lock detected, taking over.",
      });
    }
    // Issue #2842: the run-submission gate — checked BEFORE the
    // run starts, AFTER the lock (an already-running refusal
    // charges nothing, and the lock is released explicitly on
    // a quota refusal because the try/finally below has not
    // started yet). The run id is the #2840 derived id, so the
    // charge is idempotent on the accepted run.
    try {
      await checkAndChargeUserRequestQuotaAsync({
        port: this.userRequestQuotaAsync(),
        policy: this.userRequestQuotaPolicy(),
        tenantId: req.tenantId ?? lockLogin,
        userLogin: lockLogin,
        kind: "screen",
        runId: `screen:${lockLogin}:${lockUniverse}:${lock.startedAt ?? Date.now()}`,
        onCharge: this.quotaMetricsOnCharge(),
      });
    } catch (quotaErr) {
      this.screenRunLock().release(lockLogin, lockUniverse, lock.token);
      throw quotaErr;
    }
    // Issue #2868: logging + failure-classification aspects,
    // wired once at this funnel (every sync and workflow-child
    // path runs through runScreen). Logs only: results and
    // throws are identical, and the lock still releases in
    // the finally below, failure or not.
    const startedMs = Date.now();
    logScreenRunEvent({
      event: "screen.started",
      trigger: req.trigger,
      universe: lockUniverse,
      userLogin: lockLogin,
      traceId,
    });
    try {
      const result = await this.runScreenInner(req, timestamp, cfg);
      logScreenRunEvent({
        event: "screen.completed",
        trigger: req.trigger,
        universe: lockUniverse,
        userLogin: lockLogin,
        traceId,
        success: result.success,
        matchedCount: result.matchedCount,
        durationMs: Date.now() - startedMs,
      });
      return result;
    } catch (err) {
      logScreenRunEvent({
        event: "screen.failed",
        trigger: req.trigger,
        universe: lockUniverse,
        userLogin: lockLogin,
        traceId,
        classification: classifyScreenFailure(err),
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - startedMs,
      });
      throw err;
    } finally {
      // Always release the lock, even on failure.
      this.screenRunLock().release(lockLogin, lockUniverse, lock.token);
    }
  }

  private async runScreenInner(req: ScreenerRunRequest, timestamp: string, cfg: typeof DEFAULT_SCREENER_CONFIG): Promise<ScreenerRunResult> {
    // Issue #706: read active learnings at run start; log which ones applied.
    let appliedLearnings: string[] = [];
    try {
      const { getActiveLearnings } = await import("../services/learnings");
      const learnings = getActiveLearnings(this.sql, "screener");
      appliedLearnings = learnings.map((l) => `${l.id}: ${l.observation.slice(0, 80)}`);
      if (learnings.length > 0) {
        structuredLog.info("screenerAgent.run_screen_inner_learnings_applied", {
          message: `[ScreenerAgent] Applied ${learnings.length} learnings:`,
          learningsCount: learnings.length,
          appliedLearnings,
        });
      }
    } catch {}
    // Issue #2864: the run's execution plan comes from the one
    // planner (src/workflows/stockScreenPlanner.ts) — sector
    // (#421), universe default, required provider (#4431), and
    // fallback marker (#1527) are resolved there, verbatim.
    // Downstream code keeps using these same names unchanged.
    const plan = planStockScreenRun(req, timestamp);
    const sector = plan.sector;
    const screener = new DynamicMarketScreener();
    const userLogin = req.userLogin || (await this.userLogin());
    // Issue #2869 slice 2 — stage boundaries, emitted in the
    // order the fused path actually crosses them (the stage
    // list names the set; the pipeline computes indicators
    // before enriching with history technicals, so enrich
    // follows applyFilters here). brokerStart marks the
    // broker-routed command entering the agent — the broker
    // start decision itself is upstream, not re-decided here.
    await this.emitStageBoundary(timestamp, userLogin, "brokerStart", { trigger: req.trigger });
    await this.emitStageBoundary(timestamp, userLogin, "plan", {
      universe: plan.universe,
      provider: plan.provider,
      sector: plan.sector,
    });
    const universe: UniverseId = plan.universe;
    const provider: StockScreenProvider = plan.provider;
    const yahooDataMode = plan.yahooDataMode;
    let expectedCount = 0;

    // Issue #607: durable task record for this run (mandate §6; design
    // in docs/agents/agentic-architecture.md §5/§7). Scheduled runs key
    // on their minute slot — the same identity claimScheduledExecution
    // dedups on — so duplicate deliveries share one record; manual
    // runs key on their own timestamp. Ledger failures never break a
    // screen: warn and continue untracked.
    let taskId: string | null = null;
    // Issue #1157 (E2): the platform run id for E*TRADE-provider
    // runs — minted when the run's quote deps are bound (below),
    // stamped on the result (success and failure alike).
    let platformRunId: string | undefined;
    try {
      const created = await this.createScreenerTask({
        trigger: req.trigger,
        universe,
        sector,
        userLogin,
        idempotencyKey: plan.idempotencyKey,
      });
      taskId = created.task.id;
      if (created.task.status === "queued") {
        await this.beginScreenerTask(taskId);
      }
    } catch (err) {
      structuredLog.warn("screenerAgent.run_screen_inner_task_ledger_create_unavailable", {
        message: `[ScreenerAgent] Screener task ledger unavailable (create/begin): ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
      });
      taskId = null;
    }

    // Issue #624: phase-checkpoint heartbeats for this run's task,
    // throttled to at most one ledger write per minute, so a long run
    // never looks stale (#615) without amplifying storage writes.
    let lastHeartbeatMs = Date.now();
    const beat = async (): Promise<void> => {
      if (!taskId) return;
      const nowMs = Date.now();
      if (nowMs - lastHeartbeatMs < SCREENER_HEARTBEAT_MIN_MS) return;
      lastHeartbeatMs = nowMs;
      try {
        await this.heartbeatScreenerTask(taskId);
      } catch {
        // Ledger is best-effort; a missed heartbeat never breaks a screen.
      }
    };

    try {
      if (req.trigger === "scheduled" && !(await this.claimScheduledExecution(plan.scheduledClaimKey, req.environment))) {
        const dupResult: ScreenerRunResult = {
          timestamp,
          trigger: req.trigger,
          provider,
          ...(yahooDataMode ? { yahooDataMode } : {}),
          universe,
          sector,
          success: false,
          totalScanned: 0,
          expectedCount: 0,
          matchedCount: 0,
          opportunities: [],
          allStocks: [],
          discoveryMessage: "Duplicate scheduled delivery suppressed for this account, environment, universe, and minute.",
          skippedDuplicate: true,
          ...(taskId ? { taskId } : {}),
        };
        // Issue #607: a suppressed duplicate closes as cancelled —
        // it never ran, so it must not read as completed or failed.
        if (taskId) {
          try {
            await this.cancelScreenerTask(
              taskId,
              "duplicate scheduled delivery suppressed"
            );
          } catch {
            // Ledger is best-effort; the suppression result stands.
          }
        }
        return dupResult;
      }
      // Issue #1007: the E*TRADE service is constructed only for
      // E*TRADE-provider runs. A Yahoo-provider run never touches the
      // broker (no credentials read, no token lookup) and never falls
      // back to it.
      const etrade = provider === "etrade"
        ? new ETradeService(
            this.getOrm(),
            this.env,
            userLogin,
            req.environment
          )
        : null;

      // Issue #270: resolve the universe to symbols (listings directory
      // = symbol membership only, not market data). E*TRADE-only quotes.
      // Issue #1368: universe resolution acquires through the
      // data-provider platform, mirroring the #1317 yahoo cutover:
      // bootstrap this DO's platform store (seed + routes), verify
      // + enable nasdaq through the lifecycle API when it is not
      // already enabled, resolve the screenUniverse route's primary
      // assignment to the nasdaq adapter, and bind the listings
      // fetch over it (capture + outcome tracking ride along under
      // the run id, minted here when no provider block has minted
      // one yet — the etrade/yahoo blocks reuse it via ??=, so the
      // listings capture shares the screen's run id).
      const universeDef = UNIVERSES[universe];
      let symbols = req.symbols;
      if (!symbols && universe !== "ALL") {
        await this.platformBootstrap();
        platformRunId ??= crypto.randomUUID();
        const nasdaqConfig = await this.platformConfig("nasdaq");
        if (!nasdaqConfig || nasdaqConfig.lifecycleState !== "enabled" || !nasdaqConfig.enabled) {
          await this.platformTransition("nasdaq", "verify", userLogin, {
            verifier: async () => verifyNasdaqDataProvider(),
          });
          await this.platformTransition("nasdaq", "enable", userLogin, {});
        }
        const nasdaqRegistry = new DataProviderRegistry();
        const nasdaqAdapter = createNasdaqDataProvider(undefined, {
          capture: await this.platformCaptureDeps(),
        });
        nasdaqRegistry.register(nasdaqAdapter);
        const nasdaqProvider = nasdaqUniverseProviderFromRoute(
          nasdaqRegistry,
          await this.platformConfigs(),
          await this.platformRoutes()
        );
        const nasdaqUniverseDeps = bindNasdaqUniverseDeps(nasdaqProvider, {
          runId: platformRunId,
          userLogin,
        });
        const listings = await nasdaqUniverseDeps.fetchListings();
        symbols = resolveUniverse(universe, listings);
      }
      const requestedMaxSymbols = req.maxSymbols ?? universeDef.defaultMaxSymbols;
      const selectedSymbols = symbols
        ? (requestedMaxSymbols > 0 ? symbols.slice(0, requestedMaxSymbols) : symbols)
        : [];
      expectedCount = selectedSymbols.length;
      // Issue #2869 slice 2 — universe membership resolved to
      // symbols (the acquireUniverse boundary); quotes are
      // fetched by the next stage.
      await this.emitStageBoundary(timestamp, userLogin, "acquireUniverse", {
        universe,
        symbolCount: selectedSymbols.length,
      });
      // Issue #816: create a QuoteTrace to capture the pipeline details for the UI.
      const { QuoteTrace } = await import("../trading");
      const quoteTrace = new QuoteTrace();
      quoteTrace.setNasdaqSymbols(selectedSymbols.map(s => typeof s === 'string' ? s : s.symbol));
      platformRunId ??= crypto.randomUUID();
      const quoteBundle = await this.bindScreenerQuoteDeps(provider, {
        userLogin,
        platformRunId,
        ...(req.yahooDeps ? { yahooDepsOverride: req.yahooDeps } : {}),
        ...(etrade ? { etradeService: etrade, quoteTrace } : {}),
      });
      // Issue #1331: technicals history through the platform —
      // the historicalBars route's yahoo primary, resolved with
      // capture + outcome tracking under the run id (shared with
      // the quotes/etrade blocks via platformRunId). The
      // technicals leg runs for every screen (both providers), so
      // yahoo is verified→enabled here when the quotes block did
      // not already enable it — the run depends on yahoo for
      // history exactly as it always fetched it directly.
      platformRunId ??= crypto.randomUUID();
      // Issue #1331 (fix): resolution failure degrades to a
      // null-fetching deps object, so the batch still runs (chunking
      // + heartbeat beat intact) and every symbol gets honest null
      // technicals — the screen itself never fails on history
      // resolution. See resolveYahooHistoryDeps.
      const platformHistoryDeps = await this.bindScreenerHistoryDeps({
        userLogin,
        platformRunId,
      });
      // Issue #3931: persisted technicals are the PRIMARY source
      // for this run's technicals leg — the technicals job's
      // stored daily bars, read once up front. A fresh copy
      // serves every symbol it carries (no live call at all for
      // those symbols, labelled persisted); a missing or stale
      // copy degrades to the live deps above, exactly as before.
      // The read never fails the screen: any failure here falls
      // back to live.
      let historyDeps = platformHistoryDeps;
      try {
        const datasetStore = createFeedDatasetAdapter(this.env);
        if (datasetStore) {
          const envStrings: Record<string, string | undefined> = {};
          for (const [key, value] of Object.entries(
            this.env as unknown as Record<string, unknown>,
          )) {
            if (typeof value === "string") envStrings[key] = value;
          }
          const technicalsDef = buildFeedJobRegistry(envStrings).get(
            YAHOO_NASDAQ100_TECHNICALS_JOB_ID,
          );
          const persisted = await readPersistedTechnicalsBars(datasetStore, {
            ...(technicalsDef
              ? { maxAgeSeconds: technicalsDef.staleAfterMinutes * 60 }
              : {}),
            nowMs: Date.now(),
          });
          if (persisted && !persisted.stale) {
            historyDeps = withPersistedBarsFirst(platformHistoryDeps, persisted);
          }
        }
      } catch {
        // Persisted read unavailable — the live fallback stands.
      }
      // Issue #3932: persisted sentiment is the PRIMARY source
      // for this run's sentiment column — the sentiment job's
      // stored rows, read once up front. A fresh copy labels
      // every symbol it carries (no live call at all for those
      // symbols); a missing or stale copy leaves the column a
      // named gap ("—"), never the price-derived heuristic.
      // The read never fails the screen: any failure here
      // leaves every row unlabelled, honestly.
      let persistedSentiment: Awaited<
        ReturnType<typeof readPersistedSentiment>
      > = undefined;
      try {
        const datasetStore = createFeedDatasetAdapter(this.env);
        if (datasetStore) {
          const envStrings: Record<string, string | undefined> = {};
          for (const [key, value] of Object.entries(
            this.env as unknown as Record<string, unknown>,
          )) {
            if (typeof value === "string") envStrings[key] = value;
          }
          const sentimentDef = buildFeedJobRegistry(envStrings).get(
            YAHOO_NASDAQ100_SENTIMENT_JOB_ID,
          );
          const read = await readPersistedSentiment(datasetStore, {
            ...(sentimentDef
              ? { maxAgeSeconds: sentimentDef.staleAfterMinutes * 60 }
              : {}),
            nowMs: Date.now(),
          });
          if (read && !read.stale) persistedSentiment = read;
        }
      } catch {
        // Persisted read unavailable — the sentiment column gaps.
      }
      // Provider-scoped acquisition (#261, #1007). Symbols come from
      // the listings directory (membership, not market data) for both
      // providers; quotes come from the named provider or nothing.
      const acquired = provider === "yahoo"
        ? await acquireUniverse({
            mode: "yahoo",
            symbols: selectedSymbols,
            maxSymbols: selectedSymbols.length,
            // Issue #4439: the run's exchange scope rides the acquisition.
            exchange: req.filters?.exchange,
            yahooDeps: quoteBundle.yahoo!,
          })
        : provider === "alpaca"
          ? await acquireUniverse({
              mode: "alpaca",
              symbols: selectedSymbols,
              maxSymbols: selectedSymbols.length,
              // Issue #4439: the run's exchange scope rides the acquisition.
              exchange: req.filters?.exchange,
              quoteDeps: quoteBundle.alpaca!,
            })
          : provider === "public"
            ? await acquireUniverse({
                mode: "public",
                symbols: selectedSymbols,
                maxSymbols: selectedSymbols.length,
                // Issue #4439: the run's exchange scope rides the acquisition.
                exchange: req.filters?.exchange,
                quoteDeps: quoteBundle.public!,
              })
          : await acquireUniverse({
              mode: "etrade-only",
              symbols: selectedSymbols,
              maxSymbols: selectedSymbols.length,
              // Issue #4439: the run's exchange scope rides the acquisition.
              exchange: req.filters?.exchange,
              quoteDeps: quoteBundle.etrade!,
            });
      await beat();
      // Issue #2869 slice 2 — quotes fetched for the resolved
      // universe (the fetchQuotes boundary).
      await this.emitStageBoundary(timestamp, userLogin, "fetchQuotes", {
        quotes: acquired.quotes.length,
        ...(acquired.partial ? { partial: acquired.partial } : {}),
        discoveryMessage: acquired.discovery.message,
      });
      const screenResult = screenUniverse(screener, acquired, {
        ...(req.filters ?? {}),
        sector,
      });
      // Issue #2869 slice 2 — indicators/scores computed, then
      // filters applied (the computeIndicatorsAndScores and
      // applyFilters boundaries, in pipeline order).
      await this.emitStageBoundary(timestamp, userLogin, "computeIndicatorsAndScores", {
        totalScanned: screenResult.totalScanned,
        matchedCount: screenResult.matchedCount,
      });
      await this.emitStageBoundary(timestamp, userLogin, "applyFilters", {
        matchedCount: screenResult.matchedCount,
        filterSummary: screenResult.filterSummary,
      });

      // Issue #269: Yahoo history complement — real RSI/MACD/gaps.
      // E*TRADE stays the primary quote source; Yahoo fills only the
      // history-shaped hole. Per-symbol failures → honest nulls.
      // Issue #1331: bars come through the platform history deps
      // (bound above); the throttled beat stays the onBatch hook.
      const technicalsBySymbol = await fetchPlatformTechnicalsBatch(
        historyDeps,
        acquired.quotes.map((q) => q.symbol),
        { onBatch: () => beat() }
      );
      // Issue #1184 (#1173 R2): record technicals coverage on the
      // result — symbols quoted vs symbols with real MACD / gap
      // values. Zero coverage after a throttle storm is now visible
      // in the run record instead of silently blank columns.
      const technicalsCoverage = {
        symbols: acquired.quotes.length,
        withMacd: [...technicalsBySymbol.values()].filter((t) => t.macdLine != null).length,
        withGap: [...technicalsBySymbol.values()].filter((t) => t.gapPercent != null).length,
        // #3931: ATR coverage rides the same record (same bars).
        withAtr: [...technicalsBySymbol.values()].filter((t) => t.atr14 != null).length,
      };

      // Issue #266: SA-style factor grades, computed percentile-relative
      // across the full scanned universe, then joined onto opportunities.
      // Issue #2869 slice 2 — factor grades attached (the
      // rankAndGrade boundary), then history technicals joined
      // (the enrich boundary). The expression is split into
      // two statements for exactly these two boundaries;
      // the computation is unchanged.
      const gradedStocks = attachFactorGrades(buildAllStocks(acquired.quotes, screenResult.stocks));
      await this.emitStageBoundary(timestamp, userLogin, "rankAndGrade", {
        symbols: gradedStocks.length,
      });
      const technicalsAttached = attachTechnicals(gradedStocks, technicalsBySymbol);
      // #3932: persisted news sentiment joins the rows — the
      // sentiment column is sourced or a named gap, never the
      // price-derived day action (which rides as dayAction).
      const allStocks = persistedSentiment
        ? attachPersistedSentiment(
            technicalsAttached,
            persistedSentiment.sentimentBySymbol,
            persistedSentiment.label,
          )
        : technicalsAttached;
      const sentimentCoverage = {
        symbols: acquired.quotes.length,
        withSentiment: allStocks.filter((s) => s.indicators.sentiment !== null)
          .length,
      };
      await this.emitStageBoundary(timestamp, userLogin, "enrich", {
        symbols: allStocks.length,
        withMacd: technicalsCoverage.withMacd,
        withGap: technicalsCoverage.withGap,
        withAtr: technicalsCoverage.withAtr,
        withSentiment: sentimentCoverage.withSentiment,
      });
      const bySymbol = new Map(allStocks.map((s) => [s.symbol, s]));
      let opportunities = selectStandouts(
        screenResult.stocks,
        req.maxItems ?? cfg.acquisition.defaultMaxItems
      ).map((s) => {
        const opp = toOpportunityStock(s);
        const graded = bySymbol.get(s.symbol);
        return graded
          ? { ...opp, factorGrades: graded.factorGrades, technicals: graded.technicals, indicators: graded.indicators }
          : opp;
      });
      // Issue #2869 slice 2 — standouts selected (the
      // detectStandouts boundary). Portfolio context below
      // may re-rank them; it is a modifier, not a stage.
      await this.emitStageBoundary(timestamp, userLogin, "detectStandouts", {
        opportunities: opportunities.length,
        matchedCount: screenResult.matchedCount,
      });

      // Issue #17: portfolio context (opt-in). The modifier runs only
      // on E*TRADE-provider runs with a broker in scope — Yahoo runs
      // never touch the broker, so they cannot load a book. Every
      // failure degrades to the unmodified ranking plus a marker
      // reason; the run itself never fails for a modifier.
      let portfolioContext: PortfolioContextMarker | undefined;
      if (req.portfolioContext === true) {
        if (provider !== "etrade" || !etrade) {
          portfolioContext = { applied: false, reason: "no-broker" };
        } else {
          try {
            const { account, positions } = await etrade.fetchPortfolioRemote(
              undefined,
              true
            );
            const outcome = applyPortfolioContextToOpportunities(
              opportunities,
              {
                ok: true,
                accountId: account.accountId,
                positions: positions.map((p) => ({
                  symbol: p.symbol,
                  marketValue: p.marketValue,
                })),
              }
            );
            opportunities = outcome.ranked;
            portfolioContext = outcome.marker;
          } catch {
            portfolioContext = {
              applied: false,
              reason: "positions-unavailable",
            };
          }
        }
      }

      const result: ScreenerRunResult = {
        timestamp,
        trigger: req.trigger,
        provider,
        // Issue #3331: provenance from the request, never from ambient state.
        ...(req.broker ? { broker: req.broker } : {}),
        ...(req.environment ? { environment: req.environment } : {}),
        ...(req.mode ? { mode: req.mode } : {}),
        ...(req.modeSource ? { modeSource: req.modeSource } : {}),
        ...(yahooDataMode ? { yahooDataMode } : {}),
        universe,
        sector,
        success: true,
        totalScanned: screenResult.totalScanned,
        expectedCount,
        matchedCount: screenResult.matchedCount,
        opportunities,
        allStocks,
        discoveryMessage: acquired.discovery.message,
        technicalsCoverage,
        // #3932: persisted-sentiment coverage for this run.
        sentimentCoverage,
        filterSummary: screenResult.filterSummary,
        ...(acquired.partial ? { partial: acquired.partial } : {}),
        // Issue #728: rejection reasons for the Slack breakdown.
        ...(screenResult.ledger?.rejections?.length
          ? { rejections: screenResult.ledger.rejections }
          : {}),
        // Issue #17: portfolio-context marker (only when requested).
        ...(portfolioContext ? { portfolioContext } : {}),
      };
      if (taskId) result.taskId = taskId;
      // Issue #1157 (E2): stamp the platform run id (E*TRADE runs).
      if (platformRunId) result.runId = platformRunId;
      // Issue #706: record which learnings were applied.
      if (appliedLearnings.length > 0) result.appliedLearnings = appliedLearnings;
      // Issue #816: attach the quote pipeline trace summary for the UI.
      const traceSummary = quoteTrace.complete();
      result.quoteTrace = {
        traceId: traceSummary.traceId,
        symbolCount: traceSummary.uniqueSymbolCount,
        batchCount: traceSummary.batchesTotal,
        quotesReceived: traceSummary.quotesReceived,
        quotesFailed: traceSummary.quotesFailed,
        failuresByCategory: traceSummary.failuresByCategory as Record<string, number>,
        batches: [], // Detailed batch info available in logs via traceId
      };

      // Issue #2773: post-screening Pareto stage — pure view
      // over the scanned set, computed before persistence so
      // the agent's run store carries it. Opportunities,
      // ranking, delivery, and charging are untouched.
      result.pareto = paretoFrontierForScreen(result.allStocks);

      await beat();
      await this.persistRun(result);
      // Issue #2869 slice 2 — the remaining boundaries, in
      // stage-list order. persistCanonicalResults marks the
      // agent's persistRun boundary (latest/history +
      // per-run artifacts in DO storage); the canonical row
      // in the orchestrator seam lands downstream, and its
      // own boundary is slice 1's analysis-done publish.
      // shapeReport marks the artifacts persistRun recorded
      // (generation ran inside persistRun, before the
      // agent-local persist). deliver marks handoff of the
      // persisted result to the delivery bridge — actual
      // delivery and suppression are the bridge's, and are
      // not claimed by this message. analysis-done is NOT
      // emitted here: slice 1 already publishes it after
      // the canonical row lands.
      await this.emitStageBoundary(timestamp, userLogin, "persistCanonicalResults", {
        success: result.success,
        totalScanned: result.totalScanned,
        matchedCount: result.matchedCount,
        ...(result.pdfKey ? { pdfKey: result.pdfKey } : {}),
        ...(result.xlsxKey ? { xlsxKey: result.xlsxKey } : {}),
        ...(result.csvKey ? { csvKey: result.csvKey } : {}),
      });
      await this.emitStageBoundary(timestamp, userLogin, "shapeReport", {
        ...(result.pdfKey ? { pdfKey: result.pdfKey } : {}),
        ...(result.pdfStatus ? { pdfStatus: result.pdfStatus } : {}),
        ...(result.xlsxKey ? { xlsxKey: result.xlsxKey } : {}),
        ...(result.csvKey ? { csvKey: result.csvKey } : {}),
      });
      await this.emitStageBoundary(timestamp, userLogin, "deliver", {
        success: result.success,
        totalScanned: result.totalScanned,
        matchedCount: result.matchedCount,
        opportunities: result.opportunities.length,
      });
      // Issue #607: complete the task with a deterministic honesty
      // evaluation of the outcome. Best-effort — the run stands either way.
      if (taskId) {
        try {
          const evaluation = evaluateScreenerOutcome(
            {
              success: result.success,
              runTimestamp: result.timestamp,
              totalScanned: result.totalScanned,
              matchedCount: result.matchedCount,
              opportunities: result.opportunities.length,
              partial: !!result.partial,
              qualificationPresent: !!result.partial,
              error: result.error ?? null,
            },
            new Date().toISOString()
          );
          await this.completeScreenerTask(taskId, {
            runTimestamp: result.timestamp,
            totalScanned: result.totalScanned,
            matchedCount: result.matchedCount,
            opportunitiesCount: result.opportunities.length,
            partial: !!result.partial,
            evaluation,
          });
        } catch (err) {
          structuredLog.warn("screenerAgent.run_screen_inner_task_ledger_complete_unavailable", {
            message: `[ScreenerAgent] Screener task ledger unavailable (complete): ${err instanceof Error ? err.message : String(err)}`,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      return result;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Screener failed";
      const result: ScreenerRunResult = {
        timestamp,
        trigger: req.trigger,
        provider,
        // Issue #3331: provenance from the request, never from ambient state.
        ...(req.broker ? { broker: req.broker } : {}),
        ...(req.environment ? { environment: req.environment } : {}),
        ...(req.mode ? { mode: req.mode } : {}),
        ...(req.modeSource ? { modeSource: req.modeSource } : {}),
        ...(yahooDataMode ? { yahooDataMode } : {}),
        universe,
        sector,
        success: false,
        totalScanned: 0,
        expectedCount,
        matchedCount: 0,
        opportunities: [],
        allStocks: [],
        discoveryMessage: "",
        error: message,
        ...(taskId ? { taskId } : {}),
        ...(platformRunId ? { runId: platformRunId } : {}),
      };
      await this.persistRun(result);
      // Issue #2869 slice 2 — the failed result was persisted
      // too, so its persist boundary is emitted; shapeReport
      // and deliver are not (no report was shaped or handed
      // to delivery for a failed run), and the missing later
      // boundaries are the loud-failure signal.
      await this.emitStageBoundary(timestamp, userLogin, "persistCanonicalResults", {
        success: false,
        error: message,
      });
      // Issue #607: a failed screen escalates its task for a human
      // instead of existing only as a result blob nobody may open.
      if (taskId) {
        try {
          await this.failScreenerTask(taskId, message, true);
        } catch {
          // Ledger is best-effort; the failure result stands either way.
        }
      }
      return result;
    }
  }

  // ------------------------------------------------------------------
  // Issue #4190 ([One engine] #3550 S1) — the engine-stage surface.
  // The per-stage extractions of runScreenInner's bodies, one per
  // catalog stage. runScreenInner itself is UNTOUCHED in this slice
  // (the bespoke flow still runs production screens); these methods
  // call the same service functions with the same arguments, in
  // stage order (feed -> gather -> analysis -> store -> serve ->
  // deliver). The S2 cutover repoints the live path at them.
  // ------------------------------------------------------------------

  /**
   * The per-run state for an engine run id: built once, cached on
   * the instance, rebuilt idempotently on miss (a DO restart
   * mid-run re-bootstraps from the step's own inputs; the engine
   * checkpoint says which stage to resume from).
   */
  private async ensureScreenerEngineState(
    runId: string,
    req: ScreenerRunRequest,
    timestamp: string,
    restore?: { platformRunId?: string; taskId?: string | null; appliedLearnings?: string[] },
  ): Promise<ScreenerEngineRunState> {
    const cached = this.screenerEngineStates.get(runId);
    if (cached) return cached;
    const { QuoteTrace } = await import("../trading");
    const plan = planStockScreenRun(req, timestamp);
    const userLogin = req.userLogin || (await this.userLogin());
    const quoteTrace = new QuoteTrace();
    const state: ScreenerEngineRunState = {
      runId,
      req,
      timestamp,
      userLogin,
      plan,
      quoteTrace,
      // A rebuild after a DO restart restores the minted run id
      // from the prior stage's hand-off — never a fresh one, so
      // the run's captures keep one identity.
      platformRunId: restore?.platformRunId ?? crypto.randomUUID(),
      taskId: restore?.taskId ?? null,
      appliedLearnings: restore?.appliedLearnings ?? [],
      lastHeartbeatMs: Date.now(),
      etrade: null,
    };
    if (restore?.platformRunId !== undefined || restore?.taskId !== undefined) {
      // Restored state: the ledger + learnings already ran under
      // the prior incarnation; do not re-create them.
      this.screenerEngineStates.set(runId, state);
      return state;
    }
    // Issue #706: read active learnings at run start; log which ones applied.
    try {
      const { getActiveLearnings } = await import("../services/learnings");
      const learnings = getActiveLearnings(this.sql, "screener");
      state.appliedLearnings = learnings.map((l) => `${l.id}: ${l.observation.slice(0, 80)}`);
      if (learnings.length > 0) {
        structuredLog.info("screenerAgent.engine_feed_learnings_applied", {
          message: `[ScreenerAgent] Applied ${learnings.length} learnings:`,
          learningsCount: learnings.length,
          appliedLearnings: state.appliedLearnings,
        });
      }
    } catch {}
    // Issue #607: durable task record for this run — best-effort,
    // exactly as runScreenInner treats it (a ledger miss never
    // breaks a screen).
    try {
      const created = await this.createScreenerTask({
        trigger: req.trigger,
        universe: plan.universe,
        sector: plan.sector,
        userLogin,
        idempotencyKey: plan.idempotencyKey,
      });
      state.taskId = created.task.id;
      if (created.task.status === "queued") {
        await this.beginScreenerTask(state.taskId);
      }
    } catch (err) {
      structuredLog.warn("screenerAgent.engine_feed_task_ledger_create_unavailable", {
        message: `[ScreenerAgent] Screener task ledger unavailable (create/begin): ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
      });
      state.taskId = null;
    }
    this.screenerEngineStates.set(runId, state);
    return state;
  }

  /** Phase-checkpoint heartbeat for the run's task, throttled like runScreenInner's. */
  private async beatScreenerEngineState(state: ScreenerEngineRunState): Promise<void> {
    if (!state.taskId) return;
    const nowMs = Date.now();
    if (nowMs - state.lastHeartbeatMs < SCREENER_HEARTBEAT_MIN_MS) return;
    state.lastHeartbeatMs = nowMs;
    try {
      await this.heartbeatScreenerTask(state.taskId);
    } catch {
      // Ledger is best-effort; a missed heartbeat never breaks a screen.
    }
  }

  /**
   * Issue #4192 — bind the platform quote deps for the planned
   * provider, for runScreenInner (the bespoke flow). The engine
   * stages no longer call it: since #5823 the step handler binds
   * the deps over the #3941 capture-wired provider and the stages
   * refuse by name when they are absent. runScreenInner keeps
   * this bind until slice 7 retires the bespoke flow.
   * The binding lives on the agent (the DO instance holds the
   * platform bootstrap / config / capture deps). One binding,
   * moved not copied: the provider mentions in this file are
   * unchanged (the neutrality census counts them). A missing leg
   * for the planned provider is a named refusal, never a fallback.
   */
  async bindScreenerQuoteDeps(
    provider: StockScreenProvider,
    opts: {
      userLogin: string;
      platformRunId: string;
      yahooDepsOverride?: YahooScreenerDeps;
      etradeService?: ETradeService | null;
      quoteTrace?: QuoteTrace;
    },
  ): Promise<ScreenerQuoteDepsBundle> {
    const { userLogin, platformRunId } = opts;
    if (provider === "etrade" && (!opts.etradeService || !opts.quoteTrace)) {
      throw new Error(
        "SCREENER_QUOTE_DEPS_MISSING: no E*TRADE service bound for this run — the agent's platform binding needs the session-scoped service and quote trace.",
      );
    }
    const etradeService = opts.etradeService;
    const quoteTrace = opts.quoteTrace;
    // Issue #1356: E*TRADE-provider runs acquire through the
    // platform quote seam (replacing the E2 LiveScreenerDeps
    // binding): bootstrap this DO's platform store (seed +
    // enable etrade — no separate verify→enable step, unlike the
    // nasdaq/yahoo blocks), mint the run id, construct the
    // adapter over the session-scoped ETradeService (D2: the
    // from-env fallback login is not equivalent to this
    // construction, so the service stays the adapter's fetcher),
    // resolve the quotes route's etrade primary, and
    // bind the pipeline deps over it (batch via getQuotesBatch,
    // per-symbol via getQuote — the QuoteTrace rides along
    // unchanged through the adapter options, capture + outcome
    // tracking under the run id). Non-E*TRADE modes are
    // untouched. (The deps type is taken from the binding
    // helper's return — the #290 boundary keeps trading-internal
    // type paths out of this module; only the barrel is imported.)
    let platformQuoteDeps: ReturnType<typeof bindEtradeQuoteDeps> | undefined;
    if (provider === "etrade") {
      await this.platformBootstrap();
      const etradeAdapter = createETradeDataProvider(etradeService!, {
        capture: await this.platformCaptureDeps(),
        trace: quoteTrace!,
      });
      const etradeRegistry = new DataProviderRegistry();
      etradeRegistry.register(etradeAdapter);
      const etradeProvider = etradeQuoteProviderFromRoute(
        etradeRegistry,
        await this.platformConfigs(),
        await this.platformRoutes()
      );
      platformQuoteDeps = bindEtradeQuoteDeps(etradeProvider, {
        runId: platformRunId,
        userLogin,
      });
    }
    // Issue #1317: Yahoo-provider runs acquire through the
    // data-provider platform, mirroring the E2 etrade cutover:
    // bootstrap this DO's platform store (seed + routes), verify
    // + enable yahoo through the lifecycle API when it is not
    // already enabled, resolve the quotes route's gap-fill
    // assignment to the yahoo adapter, and bind the pipeline deps
    // over it (batch via getQuotesBatch, per-symbol via getQuote
    // — capture + outcome tracking ride along under the run id).
    // A Yahoo-provider run never touches the broker (no
    // ETradeService constructed) and never falls back to it. The
    // yahooDepsOverride seam stays as a test override.
    let platformYahooDeps: ReturnType<typeof bindYahooScreenerDeps> | undefined;
    if (provider === "yahoo" && !opts.yahooDepsOverride) {
      await this.platformBootstrap();
      const yahooConfig = await this.platformConfig("yahoo");
      if (!yahooConfig || yahooConfig.lifecycleState !== "enabled" || !yahooConfig.enabled) {
        await this.platformTransition("yahoo", "verify", userLogin, {
          verifier: async () => verifyYahooDataProvider(this.env),
        });
        await this.platformTransition("yahoo", "enable", userLogin, {});
      }
      const yahooRegistry = new DataProviderRegistry();
      const yahooAdapter = createYahooDataProvider(new YahooFinanceProvider(this.env), this.env, {
        capture: await this.platformCaptureDeps(),
        // Issue #1745: pipeline Yahoo quotes run behind the yahoo
        // breaker (stale-cache fallback on trip).
        breaker: defaultBreakerRegistry().breakerFor("yahoo"),
      });
      yahooRegistry.register(yahooAdapter);
      const yahooProvider = yahooQuoteProviderFromRoute(
        yahooRegistry,
        await this.platformConfigs(),
        await this.platformRoutes()
      );
      platformYahooDeps = bindYahooScreenerDeps(yahooProvider, {
        runId: platformRunId,
        userLogin,
      });
    }
    // Issue #3655: Alpaca-provider runs acquire through the
    // data-provider platform, mirroring the #1317 yahoo cutover:
    // bootstrap this DO's platform store (seed + routes), verify
    // + enable alpaca through the lifecycle API when it is not
    // already enabled, resolve the quotes route's alpaca adapter,
    // and bind the pipeline deps over it (batch via getQuotesBatch,
    // per-symbol via getQuote — capture + outcome tracking ride
    // along under the run id). An Alpaca-provider run never touches
    // the broker (no ETradeService constructed) and never falls
    // back to it. Alpaca quotes are keyed by the deployment Alpaca
    // API keys, not an E*TRADE session.
    let platformAlpacaDeps: ReturnType<typeof bindAlpacaQuoteDeps> | undefined;
    if (provider === "alpaca") {
      await this.platformBootstrap();
      const alpacaConfig = await this.platformConfig("alpaca");
      if (!alpacaConfig || alpacaConfig.lifecycleState !== "enabled" || !alpacaConfig.enabled) {
        await this.platformTransition("alpaca", "verify", userLogin, {
          verifier: async () => verifyAlpacaDataProvider(this.env),
        });
        await this.platformTransition("alpaca", "enable", userLogin, {});
      }
      const alpacaRegistry = new DataProviderRegistry();
      const alpacaAdapter = createAlpacaDataProvider(new AlpacaMarketDataProvider(this.env), this.env, {
        capture: await this.platformCaptureDeps(),
      });
      alpacaRegistry.register(alpacaAdapter);
      const alpacaProvider = alpacaQuoteProviderFromRoute(
        alpacaRegistry,
        await this.platformConfigs(),
        await this.platformRoutes()
      );
      platformAlpacaDeps = bindAlpacaQuoteDeps(alpacaProvider, {
        runId: platformRunId,
        userLogin,
      });
    }
    // Issue #3990: Public-provider runs acquire through the
    // data-provider platform, mirroring the #3655 alpaca cutover:
    // bootstrap this DO's platform store (seed + routes), verify
    // + enable public through the lifecycle API when it is not
    // already enabled, resolve the quotes route's public adapter,
    // and bind the pipeline deps over it (batch via getQuotesBatch,
    // per-symbol via getQuote — capture + outcome tracking ride
    // along under the run id). A Public-provider run never touches
    // the broker (no ETradeService constructed) and never falls
    // back to it. Public quotes are keyed by the signed-in user's
    // own Public token (verify resolves it from the session store
    // when no credential ref is passed), not an E*TRADE session —
    // and public serves nothing until an operator enables it (the
    // seed is "registered", Slice C). The run fails explicitly
    // when the token is absent, exactly as a missing Alpaca key
    // fails an Alpaca run.
    let platformPublicDeps: ReturnType<typeof bindPublicQuoteDeps> | undefined;
    if (provider === "public") {
      await this.platformBootstrap();
      const publicConfig = await this.platformConfig("public");
      if (!publicConfig || publicConfig.lifecycleState !== "enabled" || !publicConfig.enabled) {
        await this.platformTransition("public", "verify", userLogin, {
          verifier: async () => verifyPublicDataProvider(this.env, userLogin, null),
        });
        await this.platformTransition("public", "enable", userLogin, {});
      }
      const publicRegistry = new DataProviderRegistry();
      const publicAdapter = createPublicDataProviderFromEnv(this.env, userLogin, {
        capture: await this.platformCaptureDeps(),
      });
      publicRegistry.register(publicAdapter);
      const publicProvider = publicQuoteProviderFromRoute(
        publicRegistry,
        await this.platformConfigs(),
        await this.platformRoutes()
      );
      platformPublicDeps = bindPublicQuoteDeps(publicProvider, {
        runId: platformRunId,
        userLogin,
      });
    }
    return {
      ...(platformYahooDeps ?? opts.yahooDepsOverride
        ? { yahoo: platformYahooDeps ?? opts.yahooDepsOverride }
        : {}),
      ...(platformQuoteDeps ? { etrade: platformQuoteDeps } : {}),
      ...(platformAlpacaDeps ? { alpaca: platformAlpacaDeps } : {}),
      ...(platformPublicDeps ? { public: platformPublicDeps } : {}),
    };
  }

  /**
   * Issue #4192 — bind the platform history deps, for
   * runScreenInner (the bespoke flow). The engine stages no
   * longer call it (#5823 — the step handler binds over the
   * #3941 Yahoo provider and the gather stage refuses by name
   * when they are absent). Resolution failure degrades to a
   * null-fetching deps object, so the batch still runs and every
   * symbol gets honest null technicals — the screen itself never
   * fails on history resolution (see resolveYahooHistoryDeps).
   */
  async bindScreenerHistoryDeps(opts: {
    userLogin: string;
    platformRunId: string;
  }): Promise<YahooHistoryDeps> {
    const platformPorts = await this.dataProviderPorts();
    const deps = await resolveYahooHistoryDeps({
      sql: this.ctx.storage.sql,
      env: this.env,
      userLogin: opts.userLogin,
      blobStorage: this.ctx.storage,
      runId: opts.platformRunId,
      ...(platformPorts.config ? { configPort: platformPorts.config } : {}),
      ...(platformPorts.captures ? { capturePort: platformPorts.captures } : {}),
    });
    return deps ?? { fetchBars: async () => null };
  }


  /**
   * FEED stage (catalog: feed — quotes): plan + universe
   * resolution + acquireUniverse over the pre-bound quote deps.
   * The same service calls runScreenInner makes today, in the
   * same order; the quote deps arrive pre-bound from the step
   * handler, over the #3941 capture-wired provider (#5823 —
   * the S2 cutover wired them into the handler's deps, so the
   * agent no longer binds them at stage time).
   * A goal command resolves its symbols from the goal
   * descriptor instead of the market universe.
   */
  async screenFeedStage(runId: string, input: ScreenerFeedStageInput): Promise<ScreenerFeedStageOutput> {
    const req = input.request;
    const timestamp = input.timestamp;
    const state = await this.ensureScreenerEngineState(runId, req, timestamp);
    const plan = state.plan;
    const userLogin = state.userLogin;
    const universe = plan.universe;
    const provider = plan.provider;
    const yahooDataMode = plan.yahooDataMode;
    const sector = plan.sector;

    // Issue #607 (scheduled): a duplicate scheduled delivery is
    // suppressed before any fetch — the same claim
    // runScreenInner makes, returning the same dup result.
    if (req.trigger === "scheduled" && !(await this.claimScheduledExecution(plan.scheduledClaimKey, req.environment))) {
      const dupResult: ScreenerRunResult = {
        timestamp,
        trigger: req.trigger,
        provider,
        ...(yahooDataMode ? { yahooDataMode } : {}),
        universe,
        sector,
        success: false,
        totalScanned: 0,
        expectedCount: 0,
        matchedCount: 0,
        opportunities: [],
        allStocks: [],
        discoveryMessage: "Duplicate scheduled delivery suppressed for this account, environment, universe, and minute.",
        skippedDuplicate: true,
        ...(state.taskId ? { taskId: state.taskId } : {}),
      };
      if (state.taskId) {
        try {
          await this.cancelScreenerTask(state.taskId, "duplicate scheduled delivery suppressed");
        } catch {
          // Ledger is best-effort; the suppression result stands.
        }
      }
      return {
        timestamp,
        userLogin,
        universe,
        sector,
        provider,
        ...(yahooDataMode ? { yahooDataMode } : {}),
        symbols: input.symbols,
        expectedCount: 0,
        acquired: { quotes: [], discovery: { mode: "live_quotes", candidateCount: 0, listingCount: 0, message: dupResult.discoveryMessage } },
        platformRunId: state.platformRunId,
        quoteTraceSummary: state.quoteTrace.complete(),
        taskId: state.taskId,
        appliedLearnings: state.appliedLearnings,
        duplicate: true,
        dupResult,
      };
    }

    // Issue #1007: the E*TRADE service is constructed only for
    // E*TRADE-provider runs (a Yahoo-provider run never touches
    // the broker). Kept on the state for the analysis stage's
    // portfolio-context modifier.
    if (provider === "etrade" && !state.etrade) {
      state.etrade = new ETradeService(this.getOrm(), this.env, userLogin, req.environment);
    }

    // Issue #270: resolve the universe to symbols. Explicit
    // symbols (the shard's row, or the goal descriptor's list)
    // win; otherwise the listings directory resolves membership
    // through the platform, exactly as runScreenInner does.
    // A goal command stops here: its quotes are the goal
    // runner's stock leg (analysis stage) — the feed stage
    // only resolves the goal's symbols.
    if (input.goalScreen) {
      const goalSymbols = (input.goalScreen.symbols ?? []).map((symbol) => ({ symbol }) as NasdaqStockListing);
      return {
        timestamp,
        userLogin,
        universe,
        sector,
        provider,
        ...(yahooDataMode ? { yahooDataMode } : {}),
        symbols: goalSymbols,
        expectedCount: goalSymbols.length,
        acquired: { quotes: [], discovery: { mode: "live_quotes", candidateCount: 0, listingCount: 0, message: "Goal run — quotes are the goal runner's stock leg." } },
        platformRunId: state.platformRunId,
        quoteTraceSummary: state.quoteTrace.complete(),
        taskId: state.taskId,
        appliedLearnings: state.appliedLearnings,
        goalSymbols: goalSymbols.map((s) => s.symbol),
      };
    }
    let symbols = input.symbols;
    if (!symbols?.length && universe !== "ALL") {
      await this.platformBootstrap();
      const nasdaqConfig = await this.platformConfig("nasdaq");
      if (!nasdaqConfig || nasdaqConfig.lifecycleState !== "enabled" || !nasdaqConfig.enabled) {
        await this.platformTransition("nasdaq", "verify", userLogin, {
          verifier: async () => verifyNasdaqDataProvider(),
        });
        await this.platformTransition("nasdaq", "enable", userLogin, {});
      }
      const nasdaqRegistry = new DataProviderRegistry();
      const nasdaqAdapter = createNasdaqDataProvider(undefined, {
        capture: await this.platformCaptureDeps(),
      });
      nasdaqRegistry.register(nasdaqAdapter);
      const nasdaqProvider = nasdaqUniverseProviderFromRoute(
        nasdaqRegistry,
        await this.platformConfigs(),
        await this.platformRoutes(),
      );
      const nasdaqUniverseDeps = bindNasdaqUniverseDeps(nasdaqProvider, {
        runId: state.platformRunId,
        userLogin,
      });
      const listings = await nasdaqUniverseDeps.fetchListings();
      symbols = resolveUniverse(universe, listings);
    }
    const universeDef = UNIVERSES[universe];
    const requestedMaxSymbols = req.maxSymbols ?? universeDef.defaultMaxSymbols;
    const selectedSymbols = symbols
      ? (requestedMaxSymbols > 0 ? symbols.slice(0, requestedMaxSymbols) : symbols)
      : [];
    const expectedCount = selectedSymbols.length;
    state.quoteTrace.setNasdaqSymbols(selectedSymbols.map((s) => (typeof s === "string" ? s : s.symbol)));

    // Provider-scoped acquisition (#261, #1007). Issue #5823:
    // the deps arrive pre-bound from the step handler, over the
    // #3941 capture-wired provider — the agent no longer binds
    // them itself at stage time. Absent = a named refusal, never
    // a fallback (and never an unwired fetch). A missing leg for
    // the planned provider is likewise a named refusal.
    const bundle = input.quoteDeps;
    if (!bundle) {
      throw new Error(
        "SCREENER_QUOTE_DEPS_MISSING: no quote deps bound for this run — the feed stage reads through the #3941 capture-wired provider, bound by the step handler (#5823); the agent no longer binds them at stage time.",
      );
    }
    const acquired =
      provider === "yahoo"
        ? await acquireUniverse({
            mode: "yahoo",
            symbols: selectedSymbols,
            maxSymbols: selectedSymbols.length,
            // Issue #4439: the run's exchange scope rides the acquisition.
            exchange: req.filters?.exchange,
            yahooDeps: req.yahooDeps ?? bundle.yahoo!,
          })
        : provider === "alpaca"
          ? await acquireUniverse({
              mode: "alpaca",
              symbols: selectedSymbols,
              maxSymbols: selectedSymbols.length,
              // Issue #4439: the run's exchange scope rides the acquisition.
              exchange: req.filters?.exchange,
              quoteDeps: bundle.alpaca ?? (() => { throw new Error("SCREENER_QUOTE_DEPS_MISSING: no Alpaca quote deps bound for this run — the agent's platform binding did not produce an Alpaca leg."); })(),
            })
          : provider === "public"
            ? await acquireUniverse({
                mode: "public",
                symbols: selectedSymbols,
                maxSymbols: selectedSymbols.length,
                // Issue #4439: the run's exchange scope rides the acquisition.
                exchange: req.filters?.exchange,
                quoteDeps: bundle.public ?? (() => { throw new Error("SCREENER_QUOTE_DEPS_MISSING: no Public quote deps bound for this run — the agent's platform binding did not produce a Public leg."); })(),
              })
            : await acquireUniverse({
                mode: "etrade-only",
                symbols: selectedSymbols,
                maxSymbols: selectedSymbols.length,
                // Issue #4439: the run's exchange scope rides the acquisition.
                exchange: req.filters?.exchange,
                quoteDeps: bundle.etrade ?? (() => { throw new Error("SCREENER_QUOTE_DEPS_MISSING: no E*TRADE quote deps bound for this run — the agent's platform binding did not produce an E*TRADE leg."); })(),
              });
    state.acquired = acquired;
    await this.beatScreenerEngineState(state);
    return {
      timestamp,
      userLogin,
      universe,
      sector,
      provider,
      ...(yahooDataMode ? { yahooDataMode } : {}),
      symbols: selectedSymbols,
      expectedCount,
      acquired,
      platformRunId: state.platformRunId,
      quoteTraceSummary: state.quoteTrace.complete(),
      taskId: state.taskId,
      appliedLearnings: state.appliedLearnings,
      ...(input.goalScreen ? { goalSymbols: selectedSymbols.map((s) => (typeof s === "string" ? s : s.symbol)) } : {}),
    };
  }

  /**
   * GATHER stage (catalog: gather — enrichment): history deps +
   * persisted technicals/sentiment reads + the technicals batch.
   * The joins (attachTechnicals / attachPersistedSentiment) live
   * in ANALYSIS: they need the graded rows, which only exist
   * after screenUniverse + factor grades.
   */
  async screenGatherStage(runId: string, input: ScreenerGatherStageInput): Promise<ScreenerGatherStageOutput> {
    const req = input.request;
    const feedOutput = input.feedOutput;
    const state = await this.ensureScreenerEngineState(runId, req, feedOutput.timestamp, {
      platformRunId: feedOutput.platformRunId,
      taskId: feedOutput.taskId,
      appliedLearnings: feedOutput.appliedLearnings,
    });
    state.acquired = feedOutput.acquired;

    // Issue #1331: bars come through the platform history deps.
    // Issue #5823: the handler supplies the bound deps, over the
    // #3941 Yahoo provider — the agent no longer binds them itself
    // at stage time. Absent = a named refusal. The persisted-first
    // reads below are best-effort, exactly as in runScreenInner.
    let historyDeps = input.historyDeps;
    if (!historyDeps) {
      throw new Error(
        "SCREENER_HISTORY_DEPS_MISSING: no history deps bound for this run — the gather stage reads through the #3941 capture-wired provider, bound by the step handler (#5823); the agent no longer binds them at stage time.",
      );
    }
    try {
      const datasetStore = createFeedDatasetAdapter(this.env);
      if (datasetStore) {
        const envStrings: Record<string, string | undefined> = {};
        for (const [key, value] of Object.entries(this.env as unknown as Record<string, unknown>)) {
          if (typeof value === "string") envStrings[key] = value;
        }
        const technicalsDef = buildFeedJobRegistry(envStrings).get(YAHOO_NASDAQ100_TECHNICALS_JOB_ID);
        const persisted = await readPersistedTechnicalsBars(datasetStore, {
          ...(technicalsDef ? { maxAgeSeconds: technicalsDef.staleAfterMinutes * 60 } : {}),
          nowMs: Date.now(),
        });
        if (persisted && !persisted.stale) {
          historyDeps = withPersistedBarsFirst(historyDeps, persisted);
        }
      }
    } catch {
      // Persisted read unavailable — the live fallback stands.
    }
    let persistedSentiment = state.persistedSentiment;
    try {
      const datasetStore = createFeedDatasetAdapter(this.env);
      if (datasetStore) {
        const envStrings: Record<string, string | undefined> = {};
        for (const [key, value] of Object.entries(this.env as unknown as Record<string, unknown>)) {
          if (typeof value === "string") envStrings[key] = value;
        }
        const sentimentDef = buildFeedJobRegistry(envStrings).get(YAHOO_NASDAQ100_SENTIMENT_JOB_ID);
        const read = await readPersistedSentiment(datasetStore, {
          ...(sentimentDef ? { maxAgeSeconds: sentimentDef.staleAfterMinutes * 60 } : {}),
          nowMs: Date.now(),
        });
        if (read && !read.stale) persistedSentiment = read;
      }
    } catch {
      // Persisted read unavailable — the sentiment column gaps.
    }
    state.persistedSentiment = persistedSentiment;

    // Issue #5874: portfolio book (opt-in). The gather stage fetches
    // the book — the one live broker leg — and carries the JSON
    // snapshot on the hand-off; analyze applies the modifier purely
    // from it. A goal run skips the fetch (the goal leg never
    // consumes positions). Best-effort by construction:
    // loadPortfolioBook always answers with a snapshot, so this leg
    // can never fail the stage.
    let portfolioBook: PortfolioContextSnapshot | undefined;
    if (req.portfolioContext === true && !input.goalScreen) {
      portfolioBook = await loadPortfolioBook(feedOutput.provider, state.etrade);
    }

    // Issue #269: Yahoo history complement — real RSI/MACD/gaps.
    const technicalsBySymbol = await fetchPlatformTechnicalsBatch(
      historyDeps,
      feedOutput.acquired.quotes.map((q) => q.symbol),
      { onBatch: () => this.beatScreenerEngineState(state) },
    );
    state.technicalsBySymbol = technicalsBySymbol;
    const technicalsCoverage = {
      symbols: feedOutput.acquired.quotes.length,
      withMacd: [...technicalsBySymbol.values()].filter((t) => t.macdLine != null).length,
      withGap: [...technicalsBySymbol.values()].filter((t) => t.gapPercent != null).length,
      withAtr: [...technicalsBySymbol.values()].filter((t) => t.atr14 != null).length,
    };
    return {
      ...feedOutput,
      technicalsBySymbol: Object.fromEntries(technicalsBySymbol),
      technicalsCoverage,
      ...(portfolioBook ? { portfolioBook } : {}),
      persistedSentiment: persistedSentiment
        ? {
            entries: [...persistedSentiment.sentimentBySymbol.entries()],
            label: persistedSentiment.label,
            asOf: persistedSentiment.asOf,
            universeIndex: persistedSentiment.universeIndex,
            universeLabel: persistedSentiment.universeLabel,
            ageSeconds: persistedSentiment.ageSeconds,
            stale: persistedSentiment.stale,
          }
        : null,
    };
  }

  /**
   * GOAL stage (catalog: analysis — the goal dispatch, #5873): the
   * goal leg's own stage on the "goalScreen" definition. Runs the
   * goal runner instead of the market screen — never a market
   * screen presented as a goal result (#1996).
   */
  async screenGoalStage(runId: string, input: ScreenerGoalStageInput): Promise<ScreenerAnalysisStageOutput> {
    const req = input.request;
    const gatherOutput = input.gatherOutput;
    const state = await this.ensureScreenerEngineState(runId, req, gatherOutput.timestamp, {
      platformRunId: gatherOutput.platformRunId,
      taskId: gatherOutput.taskId,
      appliedLearnings: gatherOutput.appliedLearnings,
    });
    state.acquired = gatherOutput.acquired;
    state.technicalsBySymbol = new Map(Object.entries(gatherOutput.technicalsBySymbol));
    state.persistedSentiment = gatherOutput.persistedSentiment
      ? {
          sentimentBySymbol: new Map(gatherOutput.persistedSentiment.entries),
          label: gatherOutput.persistedSentiment.label,
          asOf: gatherOutput.persistedSentiment.asOf,
          universeIndex: gatherOutput.persistedSentiment.universeIndex,
          universeLabel: gatherOutput.persistedSentiment.universeLabel,
          ageSeconds: gatherOutput.persistedSentiment.ageSeconds,
          stale: gatherOutput.persistedSentiment.stale,
        }
      : undefined;

    // Issue #4279 ([One engine] #3550 S4): the goal runner is the
    // engine method — both legs run on the engine (stock leg via
    // the S3 seam, options leg via the one options pipeline). The
    // direct runGoalScreen is no longer the default on any live
    // path; the injection point stays so tests can substitute a
    // fake runner.
    const goalRunner = input.goalRunner ?? ((goalReq) => this.runGoalScreenOnEngine(goalReq));
    const out = await goalRunner({
      scenario: input.goalScreen.scenario,
      trigger: req.trigger,
      idempotencyKey: runId,
      userLogin: state.userLogin,
      ...(req.environment ? { environment: req.environment } : {}),
      ...(input.goalScreen.assetClasses ? { assetClasses: input.goalScreen.assetClasses } : {}),
      ...(gatherOutput.goalSymbols?.length ? { symbols: gatherOutput.goalSymbols } : {}),
      ...(input.goalScreen.provider ? { provider: input.goalScreen.provider } : {}),
      ...(input.goalScreen.yahooDataMode ? { yahooDataMode: input.goalScreen.yahooDataMode } : {}),
      ...(input.goalScreen.baseStockFilter ? { baseStockFilter: input.goalScreen.baseStockFilter } : {}),
      ...(input.goalScreen.baseOptionsFilter ? { baseOptionsFilter: input.goalScreen.baseOptionsFilter } : {}),
    });
    return {
      ...gatherOutput,
      screenResult: {
        totalScanned: out.result?.counts?.stocksScanned ?? 0,
        matchedCount: out.result?.counts?.stocksMatched ?? 0,
        filterSummary: undefined,
      },
      allStocks: [],
      opportunities: [],
      sentimentCoverage: { symbols: 0, withSentiment: 0 },
      goalTask: out.task,
      goalExecuted: out.executed,
      ...(out.result ? { goalResult: out.result } : {}),
    };
  }

  /**
   * ANALYSIS stage (catalog: analysis — screen): screenUniverse
   * + factor grades + the enrichment joins + selectStandouts +
   * the portfolio-context modifier. Market-only: a goal command
   * runs the goal stage instead (#5873).
   */
  async screenAnalysisStage(runId: string, input: ScreenerAnalysisStageInput): Promise<ScreenerAnalysisStageOutput> {
    const req = input.request;
    const gatherOutput = input.gatherOutput;
    const state = await this.ensureScreenerEngineState(runId, req, gatherOutput.timestamp, {
      platformRunId: gatherOutput.platformRunId,
      taskId: gatherOutput.taskId,
      appliedLearnings: gatherOutput.appliedLearnings,
    });
    state.acquired = gatherOutput.acquired;
    state.technicalsBySymbol = new Map(Object.entries(gatherOutput.technicalsBySymbol));
    state.persistedSentiment = gatherOutput.persistedSentiment
      ? {
          sentimentBySymbol: new Map(gatherOutput.persistedSentiment.entries),
          label: gatherOutput.persistedSentiment.label,
          asOf: gatherOutput.persistedSentiment.asOf,
          universeIndex: gatherOutput.persistedSentiment.universeIndex,
          universeLabel: gatherOutput.persistedSentiment.universeLabel,
          ageSeconds: gatherOutput.persistedSentiment.ageSeconds,
          stale: gatherOutput.persistedSentiment.stale,
        }
      : undefined;

    const screener = new DynamicMarketScreener();
    const acquired = gatherOutput.acquired;
    const screenResult = screenUniverse(screener, acquired, {
      ...(req.filters ?? {}),
      sector: gatherOutput.sector,
    });
    state.screenResult = screenResult;

    // Issue #266: SA-style factor grades, computed
    // percentile-relative across the full scanned universe,
    // then joined onto opportunities — with the history
    // technicals and persisted sentiment joined onto the same
    // rows (the gather stage's fetch, joined here because the
    // rows only exist after screening + grading).
    const gradedStocks = attachFactorGrades(buildAllStocks(acquired.quotes, screenResult.stocks));
    const technicalsAttached = attachTechnicals(gradedStocks, state.technicalsBySymbol!);
    const allStocks = state.persistedSentiment
      ? attachPersistedSentiment(
          technicalsAttached,
          state.persistedSentiment.sentimentBySymbol,
          state.persistedSentiment.label,
        )
      : technicalsAttached;
    state.allStocks = allStocks;
    const sentimentCoverage = {
      symbols: acquired.quotes.length,
      withSentiment: allStocks.filter((s) => s.indicators.sentiment !== null).length,
    };
    const bySymbol = new Map(allStocks.map((s) => [s.symbol, s]));
    let opportunities = selectStandouts(
      screenResult.stocks,
      req.maxItems ?? DEFAULT_SCREENER_CONFIG.acquisition.defaultMaxItems,
    ).map((s) => {
      const opp = toOpportunityStock(s);
      const graded = bySymbol.get(s.symbol);
      return graded
        ? { ...opp, factorGrades: graded.factorGrades, technicals: graded.technicals, indicators: graded.indicators }
        : opp;
    });
    state.opportunities = opportunities;

    // Issue #17: portfolio context (opt-in). The modifier runs
    // purely from the gather stage's hand-off snapshot (#5874):
    // positions ride the parent hand-off as `portfolioBook`, so
    // this stage never touches the broker — a hand-off without
    // the field degrades to `positions-unavailable`, never a
    // failure. The fetch lives in the gather stage
    // (`loadPortfolioBook`); a goal run carries no book.
    let portfolioContext: PortfolioContextMarker | undefined;
    if (req.portfolioContext === true) {
      const outcome = applyPortfolioContextToOpportunities(
        opportunities,
        gatherOutput.portfolioBook ?? {
          ok: false,
          reason: "positions-unavailable",
        },
      );
      opportunities = outcome.ranked;
      portfolioContext = outcome.marker;
    }
    state.opportunities = opportunities;
    return {
      ...gatherOutput,
      screenResult: {
        totalScanned: screenResult.totalScanned,
        matchedCount: screenResult.matchedCount,
        filterSummary: screenResult.filterSummary,
        ...(screenResult.ledger?.rejections?.length ? { rejections: screenResult.ledger.rejections } : {}),
      },
      allStocks,
      opportunities,
      sentimentCoverage,
      ...(portfolioContext ? { portfolioContext } : {}),
    };
  }

  /**
   * STORE stage (catalog: store — canonical report): the agent-
   * local persistRun + the canonical row via the orchestrator
   * door (the flow's store-shard, moved here). A store refusal
   * is recorded, never a failed run — the flow's rule.
   */
  async screenStoreStage(runId: string, input: ScreenerStoreStageInput): Promise<ScreenerStoreStageOutput> {
    const req = input.request;
    const analysisOutput = input.analysisOutput;
    const state = await this.ensureScreenerEngineState(runId, req, analysisOutput.timestamp, {
      platformRunId: analysisOutput.platformRunId,
      taskId: analysisOutput.taskId,
      appliedLearnings: analysisOutput.appliedLearnings,
    });

    if (input.goalScreen) {
      const envelope: Record<string, unknown> = {
        taskId: (analysisOutput.goalTask as { id?: string } | undefined)?.id,
        scenarioSource: input.goalScreen.scenarioSource,
        trigger: req.trigger,
        result: analysisOutput.goalResult,
        ...(runId ? { idempotencyKey: runId } : {}),
        ...(input.goalScreen.provider ? { provider: input.goalScreen.provider } : {}),
      };
      let stored = false;
      let reportId: string | undefined;
      let storeError: string | undefined;
      try {
        const storedId = await input.storeReport(envelope, state.userLogin, { goalScreen: input.goalScreen });
        stored = true;
        if (typeof storedId === "string") reportId = storedId;
      } catch (err) {
        stored = false;
        storeError = err instanceof Error ? err.message : String(err);
      }
      return {
        ...analysisOutput,
        goalEnvelope: envelope,
        payload: envelope,
        stored,
        ...(reportId ? { reportId } : {}),
        ...(storeError ? { storeError } : {}),
      };
    }

    const acquired = analysisOutput.acquired;
    const result: ScreenerRunResult = {
      timestamp: analysisOutput.timestamp,
      trigger: req.trigger,
      provider: analysisOutput.provider,
      ...(req.broker ? { broker: req.broker } : {}),
      ...(req.environment ? { environment: req.environment } : {}),
      ...(req.mode ? { mode: req.mode } : {}),
      ...(req.modeSource ? { modeSource: req.modeSource } : {}),
      ...(analysisOutput.yahooDataMode ? { yahooDataMode: analysisOutput.yahooDataMode } : {}),
      universe: analysisOutput.universe as UniverseId,
      sector: analysisOutput.sector,
      success: true,
      totalScanned: analysisOutput.screenResult.totalScanned,
      expectedCount: analysisOutput.expectedCount,
      matchedCount: analysisOutput.screenResult.matchedCount,
      opportunities: analysisOutput.opportunities,
      allStocks: analysisOutput.allStocks,
      discoveryMessage: acquired.discovery.message,
      technicalsCoverage: analysisOutput.technicalsCoverage,
      sentimentCoverage: analysisOutput.sentimentCoverage,
      filterSummary: analysisOutput.screenResult.filterSummary as string,
      // Issue #2863 (S3): stamp the validated criteria onto the
      // result (and through it the store payload + canonical
      // copy) — the run request's filters, as the route parsed
      // them. Absent when the request carried no filters.
      ...(req.filters ? { criteria: req.filters } : {}),
      ...(acquired.partial ? { partial: acquired.partial } : {}),
      ...(analysisOutput.screenResult.rejections
        ? { rejections: analysisOutput.screenResult.rejections as ScreenerRunResult["rejections"] }
        : {}),
      ...(analysisOutput.portfolioContext ? { portfolioContext: analysisOutput.portfolioContext } : {}),
    };
    if (state.taskId) result.taskId = state.taskId;
    if (state.platformRunId) result.runId = state.platformRunId;
    if (state.appliedLearnings.length > 0) result.appliedLearnings = state.appliedLearnings;
    const traceSummary = state.quoteTrace.complete();
    result.quoteTrace = {
      traceId: traceSummary.traceId,
      symbolCount: traceSummary.uniqueSymbolCount,
      batchCount: traceSummary.batchesTotal,
      quotesReceived: traceSummary.quotesReceived,
      quotesFailed: traceSummary.quotesFailed,
      failuresByCategory: traceSummary.failuresByCategory as Record<string, number>,
      batches: [],
    };
    result.pareto = paretoFrontierForScreen(result.allStocks);
    state.result = result;

    await this.beatScreenerEngineState(state);
    await this.persistRun(result);
    // Issue #607: complete the task with a deterministic honesty
    // evaluation of the outcome. Best-effort — the run stands either way.
    if (state.taskId) {
      try {
        const evaluation = evaluateScreenerOutcome(
          {
            success: result.success,
            runTimestamp: result.timestamp,
            totalScanned: result.totalScanned,
            matchedCount: result.matchedCount,
            opportunities: result.opportunities.length,
            partial: !!result.partial,
            qualificationPresent: !!result.partial,
            error: result.error ?? null,
          },
          new Date().toISOString(),
        );
        await this.completeScreenerTask(state.taskId, {
          runTimestamp: result.timestamp,
          totalScanned: result.totalScanned,
          matchedCount: result.matchedCount,
          opportunitiesCount: result.opportunities.length,
          partial: !!result.partial,
          evaluation,
        });
      } catch (err) {
        structuredLog.warn("screenerAgent.engine_store_task_ledger_complete_unavailable", {
          message: `[ScreenerAgent] Screener task ledger unavailable (complete): ${err instanceof Error ? err.message : String(err)}`,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const payload = {
      ...result,
      ...(result.xlsxKey ? { xlsxKey: result.xlsxKey } : {}),
      ...(result.csvKey ? { csvKey: result.csvKey } : {}),
      trigger: req.trigger,
    };
    let stored = false;
    let reportId: string | undefined;
    let storeError: string | undefined;
    try {
      const storedId = await input.storeReport(payload, state.userLogin);
      stored = true;
      if (typeof storedId === "string") reportId = storedId;
    } catch (err) {
      stored = false;
      storeError = err instanceof Error ? err.message : String(err);
    }
    return {
      ...analysisOutput,
      result,
      payload,
      stored,
      ...(reportId ? { reportId } : {}),
      ...(storeError ? { storeError } : {}),
    };
  }

  /**
   * SERVE stage (catalog: serve — report availability): shape
   * the served-report record from the store hand-off and verify
   * every shaped artifact key resolves in this agent's storage
   * — fail-closed, never claim a served report whose bytes are
   * absent. (Generation stays inside persistRun in this slice;
   * serve shapes + verifies the served record.)
   */
  async screenServeStage(runId: string, input: ScreenerServeStageInput): Promise<ScreenerServeStageOutput> {
    const storeOutput = input.storeOutput;
    const result = storeOutput.result;
    const formats: { format: "pdf" | "xlsx" | "csv"; key?: string; status?: string }[] = [];
    if (result) {
      if (result.pdfKey || result.pdfStatus) {
        formats.push({ format: "pdf", ...(result.pdfKey ? { key: result.pdfKey } : {}), ...(result.pdfStatus ? { status: result.pdfStatus } : {}) });
      }
      if (result.xlsxKey || result.xlsxStatus) {
        formats.push({ format: "xlsx", ...(result.xlsxKey ? { key: result.xlsxKey } : {}), ...(result.xlsxStatus ? { status: result.xlsxStatus } : {}) });
      }
      if (result.csvKey || result.csvStatus) {
        formats.push({ format: "csv", ...(result.csvKey ? { key: result.csvKey } : {}), ...(result.csvStatus ? { status: result.csvStatus } : {}) });
      }
      for (const entry of formats) {
        if (!entry.key) continue;
        const bytes = await this.ctx.storage.get(entry.key);
        if (bytes === undefined || bytes === null) {
          throw new Error(
            `SCREENER_SERVE_ARTIFACT_MISSING: served ${entry.format} artifact "${entry.key}" is absent from agent storage for run ${runId} — refusing to claim it served.`,
          );
        }
      }
    }
    return {
      ...storeOutput,
      servedReport: {
        ...(storeOutput.reportId ? { reportId: storeOutput.reportId } : {}),
        formats,
        servedAt: new Date().toISOString(),
      },
    };
  }

  /**
   * DELIVER stage (catalog: deliver — channels): handoff of the
   * persisted result to the delivery door (the flow's
   * deliver-shard, moved here). The delivery id
   * `workflow:<jobId>` is the #3943 suppression key — a retried
   * deliver converges in the outcome sink instead of forking a
   * second tracked record. A deliver refusal is recorded, never
   * a failed run — the flow's rule.
   */
  async screenDeliverStage(runId: string, input: ScreenerDeliverStageInput): Promise<ScreenerDeliverStageOutput> {
    const serveOutput = input.serveOutput;
    if (!input.deliver) {
      return {
        ...serveOutput,
        delivered: false,
        deliverSkipped: true,
        deliverSkipReason: input.deliverSkipReason ?? "delivery_not_requested",
      };
    }
    let delivered = false;
    let deliverError: string | undefined;
    try {
      await input.deliverOutcome(serveOutput.payload, serveOutput.userLogin, {
        ...(input.goalScreen ? { goalScreen: input.goalScreen } : {}),
        deliveryId: input.deliveryId,
        // Issue #4280 ([One engine] #3550 S5): the deliver step's
        // envelope + stage chain ride to the door; the canonical
        // report id the serve stage verified rides too (goal runs
        // bridge on it — the canonical row IS the artifact).
        ...(input.delivery ? { delivery: input.delivery } : {}),
        ...(input.stageChain ? { stageChain: input.stageChain } : {}),
        ...(input.chainId ? { chainId: input.chainId } : {}),
        ...(serveOutput.reportId ? { canonicalReportId: serveOutput.reportId } : {}),
      });
      delivered = true;
    } catch (err) {
      delivered = false;
      deliverError = err instanceof Error ? err.message : String(err);
    }
    return {
      ...serveOutput,
      delivered,
      ...(deliverError ? { deliverError } : {}),
    };
  }

  /** Latest run for the unified results UI. */
  /**
   * Issue #4279 ([One engine] #3550 S4) — the goal run's routed
   * universe seam for options discovery (the #1378 block, moved
   * here so the direct and engine goal runners share it). A bundle
   * failure degrades to undefined, and discovery then throws naming
   * the seam rather than fetching directly. The goal screen's
   * idempotency key is the caller run id (decision D2).
   */
  private async buildGoalUniverseDeps(args: {
    userLogin: string;
    idempotencyKey: string;
  }): Promise<{
    goalUniverseDeps?: import("../trading").NasdaqUniverseDeps;
    goalBundle?: Awaited<ReturnType<typeof nasdaqUniverseRouteBundle>>;
  }> {
    const { userLogin } = args;
    let goalUniverseDeps: import("../trading").NasdaqUniverseDeps | undefined;
    let goalBundle: Awaited<ReturnType<typeof nasdaqUniverseRouteBundle>> | undefined;
    try {
      const goalPorts = await this.dataProviderPorts();
      goalBundle = await nasdaqUniverseRouteBundle({
        sql: this.ctx.storage.sql,
        storage: this.ctx.storage,
        env: this.env,
        userLogin,
        runId: args.idempotencyKey,
        ...(goalPorts.config ? { configPort: goalPorts.config } : {}),
        ...(goalPorts.captures ? { capturePort: goalPorts.captures } : {}),
      });
      const goalNasdaqProvider = nasdaqUniverseProviderFromRoute(
        goalBundle.registry,
        goalBundle.configs,
        goalBundle.routes
      );
      goalUniverseDeps = bindNasdaqUniverseDeps(goalNasdaqProvider, goalBundle.runContext);
    } catch (err) {
      structuredLog.warn("screenerAgent.run_goal_screen_universe_deps_unavailable", {
        message: `[screener-agent] universe deps unavailable for goal screen, discovery degrades to the missing-seam throw: ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return { goalUniverseDeps, goalBundle };
  }

  /**
   * Issue #4279 ([One engine] #3550 S4) — the goal run's options-leg
   * deps (the #3272/#3460/#3186 block, moved here so the direct and
   * engine goal runners share it). The broker is read through the
   * presence-aware seam — no default. Unconfigured or store failure
   * refuses with the named reason instead of screening E*TRADE data.
   * A non-E*TRADE tenant whose platform has no options chain source
   * gets a refusing screener, never an E*TRADE one. The returned
   * optionsWorkflow omits the screener (runProductionGoalScreen adds
   * it from the returned optionsScreener); neutralStockScreener +
   * stockProviderId serve the registry stock leg only.
   */
  /**
   * Issue #4279 ([One engine] #3550 S4) — the one trade-client
   * construction the goal runners share: the direct runGoalScreen
   * and the engine runGoalScreenOnEngine both need the client
   * behind the options leg. One site, so the trading-extraction
   * ledger's construction count does not grow per runner.
   */
  private tradeService(userLogin: string, environment?: "TEST" | "PROD"): ETradeService {
    return new ETradeService(this.getOrm(), this.env, userLogin, environment);
  }

  private async buildGoalOptionsLegDeps(args: {
    tradeClient: ETradeService;
    goalUniverseDeps?: import("../trading").NasdaqUniverseDeps;
    userLogin: string;
    environment?: "TEST" | "PROD";
    idempotencyKey: string;
  }): Promise<{
    optionsScreener: Pick<DynamicOptionsScreener, "screenOptions">;
    optionsWorkflow: Omit<OptionsWorkflowDeps, "screener">;
    neutralStockScreener?: import("../trading").NeutralMarketScreener;
    stockProviderId?: string;
  }> {
    const { goalUniverseDeps, userLogin } = args;
    const { readTenantBrokerSelection } = await import("../services/providerConnections");
    const {
      TradingPlatformRegistry,
      defaultBrokerId,
      defaultTradingMode,
      environmentForTradingType,
      platformChainSource,
      platformQuoteSource,
      NeutralMarketScreener,
      NEUTRAL_STOCK_SCREENING_PROVIDER_ID,
      createRefusingOptionsScreener,
    } = await import("../trading");
    const brokerRead = await readTenantBrokerSelection(this.env);
    if (brokerRead.status === "store_unavailable") {
      throw new Error(brokerRead.error);
    }
    // Issue #5104 (DEFAULT part of B1): an unconfigured tenant falls
    // back to the EXISTING vocabulary default. A
    // genuine store failure above still refuses by name.
    const selectedBroker =
      brokerRead.status === "unconfigured" ? defaultBrokerId() : brokerRead.brokerId;
    // The platform runs in the vocabulary default mode on the
    // fallback — never in the caller's environment, so a defaulted
    // broker never runs live on a stored environment it was never
    // selected for.
    let platformEnv = args.environment;
    if (brokerRead.status === "unconfigured") {
      const fallbackMode = defaultTradingMode();
      const defaultEnvironment = environmentForTradingType(selectedBroker, fallbackMode);
      if (!defaultEnvironment) {
        throw new Error(
          `[screener-agent] the configured default broker "${selectedBroker}" cannot trade in the ` +
            `configured default mode "${fallbackMode}" (#5104). No environment maps to that mode.`,
        );
      }
      platformEnv = defaultEnvironment;
    }
    const goalPlatform =
      selectedBroker === "etrade"
        ? null
        : TradingPlatformRegistry.getPlatform(selectedBroker, this.env, this.getOrm?.(), userLogin, platformEnv);
    const neutralChainSource = goalPlatform ? platformChainSource(goalPlatform) : null;
    const neutralQuoteSource = goalPlatform ? platformQuoteSource(goalPlatform) : null;
    const optionsScreener =
      selectedBroker === "etrade"
        ? new DynamicOptionsScreener(args.tradeClient.client, undefined, goalUniverseDeps)
        : neutralChainSource
          ? new DynamicOptionsScreener(neutralChainSource, undefined, goalUniverseDeps)
          : createRefusingOptionsScreener(selectedBroker);
    const { createGoalOptionsLegDelivery } = await import("../workflows/goalOptionsLeg");
    const { createSqlStageClaimStore } = await import("../data/stageClaimsStore");
    const optionsWorkflow = {
      storage: this.ctx.storage,
      ...createGoalOptionsLegDelivery({ goalRunId: `goal-screen:${args.idempotencyKey}` }),
      claims: createSqlStageClaimStore(() => this.ctx.storage.sql),
      queue: (this.env as { SCREENER_EVENTS?: { send: (body: unknown) => Promise<unknown> } }).SCREENER_EVENTS ?? null,
    };
    return {
      optionsScreener,
      optionsWorkflow,
      ...(neutralQuoteSource
        ? {
            neutralStockScreener: new NeutralMarketScreener({ quoteSource: neutralQuoteSource }),
            stockProviderId: NEUTRAL_STOCK_SCREENING_PROVIDER_ID,
          }
        : {}),
    };
  }

  /**
   * Issue #4279 ([One engine] #3550 S4) — run a goal-driven screen
   * with BOTH legs on the engine: the stock leg dispatches a
   * stock-engine job through the S3 seam and the options leg runs
   * the one options pipeline. This is the analysis stage's default
   * goal runner; the direct runGoalScreen below stays as the
   * registry-leg implementation (unreachable on live paths after
   * S4 — every goal entry submits through the workflow). The
   * goalScreen-kind quota charge is the same call runGoalScreen
   * made (same run id, same tenant partition), and the artifact
   * tail is the same (failure recorded on the result, never
   * thrown). NOT built here: the provider stock-screener bootstrap,
   * the #1998 gather enrichment, and the live/neutral stock
   * screener — the registry stock leg they served is gone on this
   * path; the leg's provider rides the seam override instead.
   *
   * @deprecated Issue #6074 ([One engine] #4437 slice 6d-c):
   * retired by deprecation, recorded in the deprecation ledger
   * (docs/architecture/transition/deprecations.md). Superseded by
   * `runGoalScreenComposition` in
   * `src/services/screenerPipelineJobs.ts` — the goal step's
   * default runner is the 6d-a composition itself, so
   * `screenGoalStage` no longer defaults to this method and it
   * has no live callers.
   * The method stays, pinned by the 6072/4192/6074 suites, per
   * the no-deletion rule (gitops §22); deletion needs zero
   * consumers plus an owner decision plus a gate amendment, and
   * is never part of a program slice.
   */
  async runGoalScreenOnEngine(
    req: Parameters<ScreenerGoalRunner>[0],
  ): Promise<{ task: ScreenerTask; executed: boolean; result?: GoalDrivenScreenResult }> {
    const userLogin = req.userLogin || (await this.userLogin());
    await checkAndChargeUserRequestQuotaAsync({
      port: this.userRequestQuotaAsync(),
      policy: this.userRequestQuotaPolicy(),
      tenantId: userLogin,
      userLogin,
      kind: "goalScreen",
      runId: `goalScreen:${req.idempotencyKey}`,
      onCharge: this.quotaMetricsOnCharge(),
    });
    const tradeClient = this.tradeService(userLogin, req.environment);
    const { goalUniverseDeps } = await this.buildGoalUniverseDeps({
      userLogin,
      idempotencyKey: req.idempotencyKey,
    });
    const { optionsScreener, optionsWorkflow } = await this.buildGoalOptionsLegDeps({
      tradeClient,
      goalUniverseDeps,
      userLogin,
      environment: req.environment,
      idempotencyKey: req.idempotencyKey,
    });
    const { runProductionGoalScreen } = await import("../services/screeningRuntime");
    const out = await runProductionGoalScreen({
      ledger: this.taskLedger(),
      optionsScreener,
      scenario: req.scenario,
      trigger: req.trigger,
      idempotencyKey: req.idempotencyKey,
      userLogin,
      assetClasses: req.assetClasses,
      symbols: req.symbols,
      optionsWorkflow,
      // Issue #4858: the goal leg's host-dispatch input — the
      // Worker's env carries the residency bindings, the requested
      // env is the one the leg's service was constructed with, and
      // the universe descriptor travels only when live universe
      // deps were built for the run (a discovery-mode leg without
      // it stays on sync, exactly as today).
      goalLegHost: {
        env: this.env,
        ...(req.environment ? { requestedEnv: req.environment } : {}),
        ...(goalUniverseDeps ? { universe: { provider: "nasdaq" } } : {}),
      },
      stockWorkflow: { env: this.env, agent: this },
      ...(req.environment ? { environment: req.environment } : {}),
      ...(req.provider ? { provider: req.provider } : {}),
      ...(req.baseStockFilter ? { baseStockFilter: req.baseStockFilter } : {}),
      ...(req.baseOptionsFilter ? { baseOptionsFilter: req.baseOptionsFilter } : {}),
    });
    if (out.executed && out.result) {
      if (req.yahooDataMode && !out.result.yahooDataMode) {
        out.result.yahooDataMode = req.yahooDataMode;
      }
      if (req.provider && !out.result.provider) {
        out.result.provider = req.provider;
      }
      const { generateAndStoreGoalScreenArtifacts } = await import(
        "../services/goalScreenReports"
      );
      const artifacts = await generateAndStoreGoalScreenArtifacts(
        this.env,
        this.ctx.storage as any,
        out.result
      );
      Object.assign(out.result, artifacts);
    }
    return out;
  }

  /**
   * Issue #6072 (#4437 slice 6d-a) — the goal composition's production
   * bindings (see ScreenerAgentPort): the quota charge, the two leg
   * dispatches, and the artifact tail. Each reuses the dep
   * construction runGoalScreenOnEngine performed inline (the private
   * builders below); the composition steps call these only when no
   * dep is injected, so tests substitute fakes without touching
   * production wiring. The leg bindings are transitional: 6d-b
   * (#6073) and 6d-c (#6074) re-point the legs onto engine nodes.
   */
  async chargeGoalScreenQuota(input: { userLogin: string; runId: string }): Promise<void> {
    await checkAndChargeUserRequestQuotaAsync({
      port: this.userRequestQuotaAsync(),
      policy: this.userRequestQuotaPolicy(),
      tenantId: input.userLogin,
      userLogin: input.userLogin,
      kind: "goalScreen",
      runId: input.runId,
      onCharge: this.quotaMetricsOnCharge(),
    });
  }

  async runGoalStockLeg(input: GoalStockLegInput): Promise<ScreeningResult> {
    const userLogin = input.userLogin;
    const tradeClient = this.tradeService(userLogin, input.environment);
    const { goalUniverseDeps } = await this.buildGoalUniverseDeps({
      userLogin,
      idempotencyKey: input.idempotencyKey,
    });
    const { optionsScreener } = await this.buildGoalOptionsLegDeps({
      tradeClient,
      goalUniverseDeps,
      userLogin,
      environment: input.environment,
      idempotencyKey: input.idempotencyKey,
    });
    const { createProductionScreeningRegistry } = await import(
      "../services/screeningRuntime"
    );
    const { runGoalStockLegViaWorkflow } = await import("../services/goalDrivenScreen");
    return runGoalStockLegViaWorkflow({
      stock: { env: this.env, agent: this },
      registry: createProductionScreeningRegistry({ optionsScreener }),
      plan: input.plan,
      userLogin,
      trigger: input.trigger,
      idempotencyKey: input.idempotencyKey,
      ...(input.environment ? { environment: input.environment } : {}),
      ...(input.provider ? { provider: input.provider } : {}),
    });
  }

  async runGoalOptionsLeg(input: GoalOptionsLegInput): Promise<ScreeningResult> {
    const userLogin = input.userLogin;
    const tradeClient = this.tradeService(userLogin, input.environment);
    const { goalUniverseDeps } = await this.buildGoalUniverseDeps({
      userLogin,
      idempotencyKey: input.idempotencyKey,
    });
    const { optionsScreener, optionsWorkflow } = await this.buildGoalOptionsLegDeps({
      tradeClient,
      goalUniverseDeps,
      userLogin,
      environment: input.environment,
      idempotencyKey: input.idempotencyKey,
    });
    const { createProductionScreeningRegistry } = await import(
      "../services/screeningRuntime"
    );
    const { runGoalOptionsLegViaWorkflow } = await import("../services/goalDrivenScreen");
    return runGoalOptionsLegViaWorkflow({
      // Issue #3186: the workflow deps carry the full screener (the
      // cast is runProductionGoalScreen's — the builder returns the
      // screenOptions pick, production always builds the full one).
      workflow: {
        screener: optionsScreener as DynamicOptionsScreener,
        ...optionsWorkflow,
      },
      registry: createProductionScreeningRegistry({ optionsScreener }),
      plan: input.plan,
      userLogin,
      trigger: input.trigger,
      idempotencyKey: input.idempotencyKey,
      host: {
        env: this.env,
        ...(input.environment ? { requestedEnv: input.environment } : {}),
        ...(goalUniverseDeps ? { universe: { provider: "nasdaq" } } : {}),
      },
    });
  }

  async generateGoalScreenArtifacts(
    result: GoalDrivenScreenResult,
  ): Promise<GoalScreenArtifactOutcome> {
    const { generateAndStoreGoalScreenArtifacts } = await import(
      "../services/goalScreenReports"
    );
    return generateAndStoreGoalScreenArtifacts(this.env, this.ctx.storage as any, result);
  }

  /**
   * Consolidation C1 (issue #1201, epic #1151 R1): run a goal-driven
   * screen (epic #1096 Phase 3 semantics) as a production citizen of
   * this agent — the Phase 0 registry over production engines,
   * executed under this DO's screener task ledger (the same ledger
   * store runScreen uses). The composition lives in
   * services/screeningRuntime.ts (runProductionGoalScreen); this
   * method only binds the DO-owned pieces: the ledger and the
   * E*TRADE client behind the options leg. A duplicate delivery
   * returns the existing ledger record without re-executing.
   *
   * Issue #4279 ([One engine] #3550 S4): no live path calls this
   * method anymore — every goal entry submits through the workflow
   * and the analysis stage's default goal runner is
   * runGoalScreenOnEngine. This method stays as the registry-leg
   * implementation (its tests keep pinning it); deleting it is
   * forbidden by the no-deletion rule.
   */
  async runGoalScreen(req: {
    scenario: ScenarioDefinition;
    trigger: "manual" | "scheduled";
    idempotencyKey: string;
    userLogin?: string;
    /** Issue #2842: tenant partition for the quota charge (defaults to the owner login, as in runScreen). */
    tenantId?: string;
    environment?: "TEST" | "PROD";
    assetClasses?: ScreeningProviderAssetClass[];
    symbols?: string[];
    baseStockFilter?: StockScreenerFilter;
    baseOptionsFilter?: OptionScreenerFilter;
    /** Issue #1571: "yahoo" runs the stock leg on the Yahoo engine
     *  (see createYahooStockScreener). Absent keeps the default
     *  listings-feed leg. */
    provider?: "yahoo";
    /** Issue #4436: the run's explicit data mode, stamped
     *  onto the result before artifact generation so the PDF
     *  provenance names the mode. */
    yahooDataMode?: YahooDataMode;
    /** Issue #1571: Yahoo fetcher override (test seam, mirroring
     *  runScreen's req.yahooDeps). Production binds the platform
     *  Yahoo provider below. */
    yahooDeps?: import("../trading").YahooScreenerDeps;
  }): Promise<{ task: ScreenerTask; executed: boolean; result?: GoalDrivenScreenResult }> {
    const userLogin = req.userLogin || (await this.userLogin());
    // Issue #2842: the run-submission gate, before any work
    // (before the E*TRADE client, before the universe bundle).
    // The caller's idempotencyKey IS the run id, so a retried
    // goal screen with the same key never double-charges; a
    // duplicate delivery that reaches here passes the gate
    // already-counted and is deduped downstream without a new
    // charge. A quota refusal throws (fail-visible to the
    // scheduled/A2A caller) and charges nothing.
    await checkAndChargeUserRequestQuotaAsync({
      port: this.userRequestQuotaAsync(),
      policy: this.userRequestQuotaPolicy(),
      tenantId: req.tenantId ?? userLogin,
      userLogin,
      kind: "goalScreen",
      runId: `goalScreen:${req.idempotencyKey}`,
      onCharge: this.quotaMetricsOnCharge(),
    });
    const tradeClient = this.tradeService(userLogin, req.environment);
    const { runProductionGoalScreen, createYahooStockScreener, createLiveStockScreener } = await import("../services/screeningRuntime");
    // Issue #3186 (step 3c): the goal options leg runs the one
    // options pipeline. The agent supplies the pipeline's deps via
    // buildGoalOptionsLegDeps below (shared with the engine goal
    // runner): the same screener instance, this DO's storage
    // (checkpoint artifacts), the goal leg's shapeReport/deliver
    // (report section + handoff to the goal run's delivery), the
    // durable stage claims, and the shared screener-events queue.
    // NO canonical store: the leg builds its canonical record
    // in-memory and writes no canonical row — the goal run's row
    // (written by the caller via its own ORM) is the single
    // canonical home (#783); this DO's store is a different
    // SQLite, so writing there would be a second home.
    // Issue #1571: a Yahoo goal run binds the platform Yahoo provider
    // exactly like runScreen's #1317 block — bootstrap, verify→enable,
    // and bind the pipeline deps over the quotes route. The options
    // leg keeps its E*TRADE client (it fails per-class on auth-dead,
    // unchanged); only the stock leg is rerouted.
    let stockScreener: import("../trading").IMarketScreener | undefined;
    if (req.provider === "yahoo") {
      let yahooDeps = req.yahooDeps;
      if (!yahooDeps) {
        await this.platformBootstrap();
        const platformRunId = crypto.randomUUID();
        const yahooConfig = await this.platformConfig("yahoo");
        if (!yahooConfig || yahooConfig.lifecycleState !== "enabled" || !yahooConfig.enabled) {
          await this.platformTransition("yahoo", "verify", userLogin, {
            verifier: async () => verifyYahooDataProvider(this.env),
          });
          await this.platformTransition("yahoo", "enable", userLogin, {});
        }
        const yahooRegistry = new DataProviderRegistry();
        const yahooAdapter = createYahooDataProvider(new YahooFinanceProvider(this.env), this.env, {
          capture: await this.platformCaptureDeps(),
          // Issue #1745: pipeline Yahoo quotes run behind the yahoo
          // breaker (stale-cache fallback on trip).
          breaker: defaultBreakerRegistry().breakerFor("yahoo"),
        });
        yahooRegistry.register(yahooAdapter);
        const yahooProvider = yahooQuoteProviderFromRoute(
          yahooRegistry,
          await this.platformConfigs(),
          await this.platformRoutes()
        );
        yahooDeps = bindYahooScreenerDeps(yahooProvider, {
          runId: platformRunId,
          userLogin,
        });
      }
      stockScreener = createYahooStockScreener(yahooDeps);
    }
    // Issue #1378: thread the routed universe seam into options
    // discovery (full capture via the agent's DO storage; the goal
    // screen's idempotency key is the caller run id — decision D2).
    // Shared with the engine goal runner (buildGoalUniverseDeps).
    const { goalUniverseDeps, goalBundle } = await this.buildGoalUniverseDeps({
      userLogin,
      idempotencyKey: req.idempotencyKey,
    });
    // Issue #1998 (Phase 3): persisted gather for the goal stock
    // leg. Issue #6798 (D6): the gather is unconditional now — the
    // `goal_workflow` flag gate is removed, so both direct and
    // workflow-child goal runs gather; the flag key stays
    // registered (dead). Yahoo-fallback runs keep their Yahoo engine
    // Issue #2056: the gather fetches live and Yahoo separately —
    // rows come from the live side alone, Yahoo complements columns
    // where present (never adds rows, never vetoes them). The
    // combined gap-fill seam is NOT used here, because gap-fill
    // alone cannot prove Yahoo membership for a live-served symbol.
    // Without a Yahoo gap-fill provider the Yahoo side is absent
    // and rows store with live columns only. Any binding failure
    // degrades to no hook — the leg then refuses technical filters
    // exactly as before, never a silent partial enrichment.
    let gatherEnrichment: import("../trading").ScreenLiveEnrichment | undefined;
    if (req.provider !== "yahoo") {
      try {
        const { createGoalGatherEnrichment } = await import("../services/goalGather");
        const {
          bootstrapDataProviders: gatherBootstrap,
          DataProviderRegistry: GatherRegistry,
          createETradeDataProvider: gatherEtradeAdapter,
          createYahooDataProvider: gatherYahooAdapter,
          listCapabilityRoutes: gatherListRoutes,
          listProviderConfigs: gatherListConfigs,
          quotesProvidersFromRoute: gatherQuotesFromRoute,
          bindEtradeQuoteDeps: gatherBindLive,
          bindYahooQuoteDeps: gatherBindYahoo,
          resolveYahooHistoryDeps: gatherResolveHistory,
        } = await import("../trading");
        const { createObservabilitySink } = await import("../observability/createObservabilityPorts");
        // #2303: the gather's platform reads/writes run through
        // the ports when bound (same store discipline as the
        // screen blocks); the sql fallbacks are unchanged.
        const gatherPorts = await this.dataProviderPorts();
        if (gatherPorts.config) await gatherPorts.config.bootstrapDataProviders();
        else gatherBootstrap(this.ctx.storage.sql);
        const gatherCaptureDeps = await this.platformCaptureDeps();
        const gatherRegistry = new GatherRegistry();
        gatherRegistry.register(
          gatherEtradeAdapter(tradeClient, {
            capture: gatherCaptureDeps,
          })
        );
        gatherRegistry.register(
          gatherYahooAdapter(new YahooFinanceProvider(this.env), this.env, {
            capture: gatherCaptureDeps,
            breaker: defaultBreakerRegistry().breakerFor("yahoo"),
          })
        );
        const { primary: gatherPrimary, gapFill: gatherGapFill } = gatherQuotesFromRoute(
          gatherRegistry,
          gatherPorts.config
            ? await gatherPorts.config.listProviderConfigs()
            : gatherListConfigs(this.ctx.storage.sql),
          gatherPorts.config
            ? await gatherPorts.config.listCapabilityRoutes()
            : gatherListRoutes(this.ctx.storage.sql)
        );
        // Issue #2426 (G14): the gather tenant is the run owner's
        // login — userLogin is guaranteed present here (the
        // userLogin() resolution above throws without a recorded
        // owner), so the captures this run writes and reads back
        // partition by their real owner instead of a shared
        // synthetic "default" tenant.
        const gatherRunContext = {
          runId: req.idempotencyKey,
          tenantId: userLogin,
          userLogin,
        };
        const gatherLiveQuoteDeps = gatherBindLive(gatherPrimary, gatherRunContext);
        const gatherYahooQuoteDeps = gatherGapFill
          ? gatherBindYahoo(gatherGapFill, gatherRunContext)
          : undefined;
        const gatherHistoryDeps = await gatherResolveHistory({
          sql: this.ctx.storage.sql,
          env: this.env,
          userLogin,
          blobStorage: this.ctx.storage,
          runId: req.idempotencyKey,
          ...(gatherPorts.config ? { configPort: gatherPorts.config } : {}),
          ...(gatherPorts.captures ? { capturePort: gatherPorts.captures } : {}),
        });
        gatherEnrichment = createGoalGatherEnrichment({
          sql: this.ctx.storage.sql,
          blobStorage: this.ctx.storage,
          blobEnv: this.env,
          ...(gatherPorts.captures ? { capturePort: gatherPorts.captures } : {}),
          ...(gatherPorts.config ? { configPort: gatherPorts.config } : {}),
          // Issue #2426: same disposition as gatherRunContext
          // above — the enrichment reads back this run's captures
          // under the owner's login, not a shared "default" tenant.
          tenantId: userLogin,
          userLogin,
          runId: req.idempotencyKey,
          liveQuoteDeps: gatherLiveQuoteDeps,
          ...(gatherYahooQuoteDeps ? { yahooQuoteDeps: gatherYahooQuoteDeps } : {}),
          ...(gatherHistoryDeps ? { historyDeps: gatherHistoryDeps } : {}),
          sink: createObservabilitySink(this.env),
          // Phase 5 slice 7 (#2000): total-miss page through
          // the existing postSlackText channel (best-effort
          // inside the gather — a failed page never fails the
          // run; a partial miss emits the event only).
          alertText: async (text) => {
            const { postSlackText } = await import("./resourceGoals");
            const { fetchSlackPost } = await import("./social/delivery");
            await postSlackText({ post: fetchSlackPost, env: this.env, text });
          },
        });
      } catch (err) {
        const attachError = err instanceof Error ? err.message : String(err);
        structuredLog.warn("screenerAgent.run_goal_screen_goal_gather_unavailable", {
          message: `[screener-agent] goal gather unavailable, technical filters refuse as before: ${attachError}`,
          error: attachError,
        });
        // Issue #1999: an attach failure is a gather failure, not
        // a silent no-hook. The stub throws into screenLive's
        // failed-gather path when a technical filter needs it;
        // filters that need no enrichment never call it, so
        // Yahoo runs are unchanged.
        gatherEnrichment = {
          enrich: async () => {
            throw new Error(attachError);
          },
        };
      }
    }
    // Issue #1686: non-Yahoo goal screens previously defaulted to a
    // no-seam listings screener, so the stock leg returned the
    // missing-seam error result. Reuse the storage-carrying goal
    // bundle (built above for options discovery) as the stock leg's
    // seam: the stock leg now fetches live + captures under the
    // caller run id (D2, same id as discovery). Yahoo runs keep
    // their Yahoo screener; a failed bundle keeps today's error
    // result (no regression — the default still applies).
    if (!stockScreener && goalBundle) {
      stockScreener = createLiveStockScreener(new DynamicMarketScreener(), {
        universeRoute: goalBundle,
        ...(gatherEnrichment ? { enrichment: gatherEnrichment } : {}),
      });
    }
    // Issue #3272 S3: the goal path used to build its engines on the E*TRADE
    // client regardless of the selection, so an Alpaca tenant's scheduled run
    // would have screened E*TRADE data and labelled it etrade-yahoo-stocks.
    // Non-E*TRADE selections run on the neutral engines and keep their own id.
    // Shared with the engine goal runner (buildGoalOptionsLegDeps).
    const {
      optionsScreener,
      optionsWorkflow,
      neutralStockScreener: helperNeutralStockScreener,
      stockProviderId: helperStockProviderId,
    } = await this.buildGoalOptionsLegDeps({
      tradeClient,
      goalUniverseDeps,
      userLogin,
      environment: req.environment,
      idempotencyKey: req.idempotencyKey,
    });
    const out = await runProductionGoalScreen({
      ledger: this.taskLedger(),
      ...(helperNeutralStockScreener
        ? {
            neutralStockScreener: helperNeutralStockScreener,
            stockProviderId: helperStockProviderId,
          }
        : stockScreener
          ? { stockScreener }
          : {}),
      optionsScreener,
      scenario: req.scenario,
      trigger: req.trigger,
      idempotencyKey: req.idempotencyKey,
      userLogin,
      assetClasses: req.assetClasses,
      symbols: req.symbols,
      baseStockFilter: req.baseStockFilter,
      baseOptionsFilter: req.baseOptionsFilter,
      optionsWorkflow,
    });
    // Issue #1335: every completed goal-screen run — 0 hits included —
    // leaves PDF + XLSX + CSV artifacts in the blob store, mirroring
    // generateRunPdf for stock runs. Artifact failure is recorded on
    // the result, never thrown: the run completed, the artifact did not.
    if (out.executed && out.result) {
      // Issue #1571: stamp the fallback marker BEFORE artifact
      // generation so the goal PDF provenance names the fallback.
      if (req.yahooDataMode && !out.result.yahooDataMode) {
        out.result.yahooDataMode = req.yahooDataMode;
      }
      if (req.provider && !out.result.provider) {
        out.result.provider = req.provider;
      }
      const { generateAndStoreGoalScreenArtifacts } = await import(
        "../services/goalScreenReports"
      );
      const artifacts = await generateAndStoreGoalScreenArtifacts(
        this.env,
        this.ctx.storage as any,
        out.result
      );
      Object.assign(out.result, artifacts);
    }
    return out;
  }

  async getLatest(): Promise<ScreenerRunResult | null> {
    return (await this.ctx.storage.get<ScreenerRunResult>(LATEST_KEY)) ?? null;
  }

  /** Recent run history, newest first (capped). */
  async getHistory(): Promise<ScreenerRunResult[]> {
    return (await this.ctx.storage.get<ScreenerRunResult[]>(HISTORY_KEY)) ?? [];
  }

  /**
   * Sharded run (issue #270): "ALL" fans out into parallel per-universe
   * screens. Each shard runs the full pipeline (E*TRADE + Yahoo + grades +
   * PDF) and persists under its own universe key. Returns one result per
   * universe, in shardableUniverses() order.
   *
   * @deprecated Issue #5828 ([One engine] #4437 slice 7): retired by
   * rename, recorded in the deprecation ledger
   * (docs/architecture/transition/deprecations.md). Superseded by the
   * engine path: screens dispatch through `ensureScreenerJob`
   * (`src/workflows/screenDispatch.ts`) onto `JobPipelineWorkflow`,
   * whose run `shape` is "sharded" when more than one shard
   * (`src/services/screenerPipelineJobs.ts:2043`; `shardsForUniverse`
   * in `src/workflows/screenExecutionBroker.ts:75` fans "ALL" out
   * to every shardable universe). The method stays, per the
   * no-deletion rule (gitops §22); deletion needs zero consumers
   * plus an owner decision plus a gate amendment, and is never part
   * of a program slice.
   */
  async runShardedRetired5828(
    req: Omit<ScreenerRunRequest, "universe" | "symbols">
  ): Promise<ScreenerRunResult[]> {
    const shards = shardableUniverses();
    return Promise.all(
      shards.map((universe) => this.runScreen({ ...req, universe }))
    );
  }

  /**
   * Latest report PDF (issue #269, #297) — generated at run time, served by
   * GET /api/screener/report.pdf and attached to Slack/email deliveries.
   * Issue #297: Also stores per-run PDFs with unique keys to prevent
   * franken-PDFs from concurrent runs overwriting each other.
   * Issue #605: blobs live in R2 when bound, else legacy DO storage.
   */
  async getLatestPdf(): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    const local = await getReportPdf(this.env, this.ctx.storage, PDF_LATEST_KEY);
    if (local) return local;
    const { getPdfAsset } = await import("./report-asset-agent");
    return await getPdfAsset(this.env, await this.userLogin(), PDF_LATEST_KEY);
  }

  /**
   * Get a specific run's PDF by its storage key (issue #297).
   */
  async getPdfByKey(pdfKey: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    const local = await getReportPdf(this.env, this.ctx.storage, pdfKey);
    if (local) return local;
    const { getPdfAsset } = await import("./report-asset-agent");
    return await getPdfAsset(this.env, await this.userLogin(), pdfKey);
  }

  /**
   * Latest report XLSX — generated at run time, served by GET /api/screener/report.xlsx.
   */
  async getLatestXlsx(): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, XLSX_LATEST_KEY);
  }

  /**
   * Get a specific run's XLSX report by its storage key.
   */
  async getXlsxByKey(xlsxKey: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, xlsxKey);
  }

  /**
   * Issue #1346: get a specific run's CSV report by its storage
   * key. Prefix-validated like getGoalScreenArtifactByKey — a
   * non-CSV key never reads another family's blob through this
   * getter, so /api/screener/report.csv cannot serve a PDF/XLSX.
   */
  async getCsvByKey(csvKey: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { isScreenerCsvKey } = await import("../trading");
    if (!isScreenerCsvKey(csvKey)) return null;
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, csvKey);
  }

  /** Latest report CSV — generated at run time, served by GET /api/screener/report.csv. */
  async getLatestCsv(): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, CSV_LATEST_KEY);
  }

  /**
   * Issue #1335: one getter for all three goal-screen artifact formats.
   * The key must be goal_screen-namespaced — this getter never serves
   * stock/options blobs, so a goal-screen download link cannot be
   * repurposed into an open blob read.
   */
  async getGoalScreenArtifactByKey(
    key: string
  ): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { isGoalScreenArtifactKey } = await import("../services/goalScreenReports");
    if (!isGoalScreenArtifactKey(key)) return null;
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, key);
  }

  /**
   * Get the latest options PDF (issue #361).
   */
  async getLatestOptionsPdf(): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    const local = await getReportPdf(this.env, this.ctx.storage, OPTIONS_PDF_LATEST_KEY);
    if (local) return local;
    const { getPdfAsset } = await import("./report-asset-agent");
    return await getPdfAsset(this.env, await this.userLogin(), OPTIONS_PDF_LATEST_KEY);
  }

  /**
   * Issue #2180: serve a stored discovery run report (PDF/XLSX/CSV) by key.
   * The artifacts live in the same blob store the report routes read.
   */
  async getDiscoveryReportByKey(key: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, key);
  }

  /**
   * Get a specific options run's PDF by its storage key (issue #361).
   */
  async getOptionsPdfByKey(pdfKey: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    const local = await getReportPdf(this.env, this.ctx.storage, pdfKey);
    if (local) return local;
    const { getPdfAsset } = await import("./report-asset-agent");
    return await getPdfAsset(this.env, await this.userLogin(), pdfKey);
  }

  /**
   * Issue #1195 (#1173 R3b): generate an options run's XLSX report
   * and store it under a per-run key (+ the latest pointer), the
   * options twin of the stock XLSX block in persistRun. Throws on
   * failure — callers record xlsxStatus "failed" with the error,
   * mirroring the stock convention.
   */
  async generateAndStoreOptionsXlsx(
    result: import("../types").OptionScreenResult,
  ): Promise<{ key: string; fileName: string }> {
    // Issue #1278 (#1173 R5): generate+store retries under the R1 report
    // policy, mirroring the stock XLSX block in persistRun.
    const { withRetry } = await import("../services/resilience");
    const { resolvePipelinePolicy } = await import("../services/pipelinePolicy");
    const reportRetry = resolvePipelinePolicy(this.env as unknown as Record<string, unknown>).retry.report;
    const key = `${OPTIONS_XLSX_KEY_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
    return withRetry(async () => {
      const { generateOptionsXlsx, optionsXlsxFileName } = await import("../trading");
      const { putReportPdf } = await import("../services/reportBlobStore");
      const bytes = generateOptionsXlsx(result);
      const fileName = optionsXlsxFileName(result);
      await putReportPdf(this.env, this.ctx.storage as any, key, fileName, bytes);
      await putReportPdf(this.env, this.ctx.storage as any, OPTIONS_XLSX_LATEST_KEY, fileName, bytes);
      return { key, fileName };
    }, reportRetry, { label: "options-xlsx" });
  }

  /** Get a specific options run's XLSX report by its storage key (#1195). */
  async getOptionsXlsxByKey(xlsxKey: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, xlsxKey);
  }

  /**
   * Issue #1346: generate an options run's CSV report and store it
   * under a per-run key (+ the latest pointer), the options twin
   * of generateAndStoreOptionsXlsx. Throws on failure — callers
   * record csvStatus "failed" with the error, mirroring the XLSX
   * convention. A 0-contract run stores a headers-only CSV.
   */
  async generateAndStoreOptionsCsv(
    result: import("../types").OptionScreenResult,
  ): Promise<{ key: string; fileName: string }> {
    const { withRetry } = await import("../services/resilience");
    const { resolvePipelinePolicy } = await import("../services/pipelinePolicy");
    const reportRetry = resolvePipelinePolicy(this.env as unknown as Record<string, unknown>).retry.report;
    const key = `options:csv:${crypto.randomUUID().slice(0, 8)}`;
    return withRetry(async () => {
      const { generateOptionsCsv, optionsCsvFileName } = await import("../trading");
      const { putReportPdf } = await import("../services/reportBlobStore");
      const bytes = new TextEncoder().encode(generateOptionsCsv(result));
      const fileName = optionsCsvFileName(result);
      await putReportPdf(this.env, this.ctx.storage as any, key, fileName, bytes, "text/csv");
      await putReportPdf(this.env, this.ctx.storage as any, OPTIONS_CSV_LATEST_KEY, fileName, bytes, "text/csv");
      return { key, fileName };
    }, reportRetry, { label: "options-csv" });
  }

  /** Get a specific options run's CSV report by its storage key (#1346, prefix-validated). */
  async getOptionsCsvByKey(csvKey: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { isOptionsCsvKey } = await import("../trading");
    if (!isOptionsCsvKey(csvKey)) return null;
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, csvKey);
  }

  /** Get the latest options CSV report (#1346). */
  async getLatestOptionsCsv(): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, OPTIONS_CSV_LATEST_KEY);
  }

  /** Get the latest options XLSX report (#1195). */
  async getLatestOptionsXlsx(): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    const { getReportPdf } = await import("../services/reportBlobStore");
    return await getReportPdf(this.env, this.ctx.storage, OPTIONS_XLSX_LATEST_KEY);
  }

  /**
   * Generate + store the strategy screener's PDF/XLSX/CSV for one run.
   *
   * Strategy screens (both fit directions and the AI actions) store
   * these under the existing options key families, so the established
   * /api/options/report.pdf|xlsx|csv endpoints serve them with no new
   * route surface. Each format has its own failure domain and retry
   * policy (#1278): a failed format is recorded, never fatal.
   */
  async generateAndStoreStrategyReport(
    input: import("../trading").StrategyReportInput,
  ): Promise<import("../trading").StrategyReportArtifactOutcome> {
    const { withRetry } = await import("../services/resilience");
    const { resolvePipelinePolicy } = await import("../services/pipelinePolicy");
    const { putReportPdf } = await import("../services/reportBlobStore");
    const {
      generateStrategyReportPdf,
      generateStrategyReportXlsx,
      generateStrategyReportCsv,
      strategyReportFileName,
    } = await import("../trading");
    const policy = resolvePipelinePolicy(this.env as unknown as Record<string, unknown>).retry.report;
    const id = crypto.randomUUID().slice(0, 8);
    const outcome: import("../trading").StrategyReportArtifactOutcome = {
      pdfStatus: "failed",
      xlsxStatus: "failed",
      csvStatus: "failed",
    };

    try {
      const key = `options:pdf:strategy:${id}`;
      const bytes = await generateStrategyReportPdf(input);
      await withRetry(
        () => putReportPdf(this.env, this.ctx.storage as any, key, strategyReportFileName(input, "pdf"), bytes),
        policy,
        { label: "strategy-pdf" },
      );
      outcome.pdfKey = key;
      outcome.pdfStatus = "generated";
    } catch (err) {
      outcome.pdfError = err instanceof Error ? err.message : String(err);
      structuredLog.error("screenerAgent.generate_and_store_strategy_report_pdf_generation_failed", {
        message: "[ScreenerAgent] Strategy PDF generation failed:",
        error: outcome.pdfError,
      });
    }

    try {
      const key = `options:xlsx:strategy:${id}`;
      const bytes = generateStrategyReportXlsx(input);
      await withRetry(
        () =>
          putReportPdf(
            this.env,
            this.ctx.storage as any,
            key,
            strategyReportFileName(input, "xlsx"),
            bytes,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          ),
        policy,
        { label: "strategy-xlsx" },
      );
      outcome.xlsxKey = key;
      outcome.xlsxStatus = "generated";
    } catch (err) {
      outcome.xlsxError = codedMessage("FAILURE_REPORT_XLSX_GENERATION", err instanceof Error ? err.message : String(err));
      structuredLog.error("screenerAgent.generate_and_store_strategy_report_xlsx_generation_failed", {
        message: "[ScreenerAgent] Strategy XLSX generation failed:",
        error: outcome.xlsxError,
      });
    }

    try {
      const key = `options:csv:strategy:${id}`;
      const bytes = new TextEncoder().encode(generateStrategyReportCsv(input));
      await withRetry(
        () =>
          putReportPdf(
            this.env,
            this.ctx.storage as any,
            key,
            strategyReportFileName(input, "csv"),
            bytes,
            "text/csv",
          ),
        policy,
        { label: "strategy-csv" },
      );
      outcome.csvKey = key;
      outcome.csvStatus = "generated";
    } catch (err) {
      outcome.csvError = codedMessage("FAILURE_REPORT_CSV_GENERATION", err instanceof Error ? err.message : String(err));
      structuredLog.error("screenerAgent.generate_and_store_strategy_report_csv_generation_failed", {
        message: "[ScreenerAgent] Strategy CSV generation failed:",
        error: outcome.csvError,
      });
    }

    return outcome;
  }

  private async persistRun(result: ScreenerRunResult): Promise<void> {
    // Issue #269/#914: PDF generation + storage lives in generateRunPdf
    // (shared with regeneration, #1278).
    // Issue #1793: Generate the full document set BEFORE writing result
    // into storage so LATEST and HISTORY retain pdfKey, pdfStatus,
    // xlsxKey, xlsxStatus, csvKey, and csvStatus.
    // Issue #2911 (G4): the tabular legs no longer live here — XLSX +
    // CSV come from the one generation module
    // (src/services/stockReportArtifacts.ts), which is also the shard
    // executor's stock path. Issue #2062: every stock run records its
    // full document set.
    await this.generateRunPdf(result);
    const { generateStockReportArtifacts } = await import("../services/stockReportArtifacts");
    await generateStockReportArtifacts({
      env: this.env,
      storage: this.ctx.storage as any,
      result,
      userLogin: await this.userLogin(),
      formats: ["xlsx", "csv"],
    });

    await this.ctx.storage.put(LATEST_KEY, result);
    const history =
      (await this.ctx.storage.get<ScreenerRunResult[]>(HISTORY_KEY)) ?? [];
    await this.ctx.storage.put(
      HISTORY_KEY,
      [result, ...history].slice(0, DEFAULT_SCREENER_CONFIG.acquisition.historyLimit)
    );
    // Issue #783: no report-store write happens here. The #732 block that
    // persisted a second copy into this DO's own report table is removed:
    // nothing read that copy. The canonical report copy for a run is
    // stored exactly once by OrchestratorAgent at generation time (the
    // store every report surface reads — Reports tab, routes, AI Search);
    // this method keeps only the delivery cache above (latest/history in
    // DO storage + the per-run PDFs).
  }

  /**
   * Issue #269: generate + store the report PDF for download/delivery.
   * Issue #297: Store with per-run key (not shared) to prevent franken-PDFs.
   * Issue #605: blobs go to R2 when bound, else legacy DO storage.
   * Issue #914: Use the unified report pipeline (shared by stock + options,
   * manual + scheduled). Mutates result.pdfKey/pdfStatus/pdfError.
   * Extracted from persistRun for #1278 so regeneration runs the exact
   * same generation path (which itself retries per #1278 part A).
   * Issue #2911 (G4): the pipeline call itself lives in the one
   * generation module (src/services/stockReportArtifacts.ts); this
   * method keeps only the latest-pointer copy, which needs the agent's
   * ReportAssetAgent fallback — storage, not generation.
   */
  /**
   * Issue #2869 slice 1 — the queue executor's agent-side
   * endpoint. server.ts queue() routes a screener-events
   * analysis-done message here, addressed to the owning
   * ScreenerAgent DO (per-owner instance, so the durable
   * stage claims in that DO's SQL are the same claims the
   * in-process leg used — a redelivery is suppressed
   * across isolates, not just within one worker).
   * It consumes the GIVEN message through the shared
   * consumeAnalysisDoneMessage helper (never rebuilds a
   * message, never re-runs a screen, never live-fetches):
   * the persisted analysis is read by the message's own
   * artifact key, generated through the one generation
   * module's PDF leg, and re-put with its pdf fields so
   * replay reads the generated artifact. On generated,
   * the caller acks; on duplicate-suppressed or
   * dead-lettered, the caller also acks (the consumer
   * already dead-lettered); on a missing persisted
   * analysis the consumer throws and the caller retries
   * into the DLQ. This method does NOT itself refresh
   * the canonical report row's pdfKey — on a generated
   * outcome it returns the generated PDF fields so the
   * queue handler refreshes the row through the one
   * recorder (slice 1 follow-up, #2869).
   * (No canonical-store reference lives in this file:
   * the canonical report copy is written exactly once by
   * the orchestrator seam, never here.)
   */
  async consumeQueuedAnalysisDone(
    message: {
      runId: string;
      stageId: string;
      artifactKeys: string[];
      userLogin: string;
      idempotencyKey: string;
      producedBy: string;
      provenance: { parentRunId: string; traceId?: string };
    },
    attempt = 1,
  ): Promise<{ status: "generated" | "duplicate-suppressed" | "dead-lettered"; reason?: string; pdfKey?: string; pdfStatus?: string; pdfError?: string }> {
    const { consumeAnalysisDoneMessage } = await import("../workflows/stageReportProduction");
    const { isAnalysisDoneStageMessage } = await import("../workflows/stageQueueTransport");
    if (!isAnalysisDoneStageMessage(message)) {
      structuredLog.warn("screenerAgent.consume_queued_analysis_done_dead_lettered", {
        message: "[screener-agent] queued stage message dead-lettered: not a well-shaped analysis-done message.",
      });
      return { status: "dead-lettered", reason: "poison message: not a well-shaped analysis-done stage message." };
    }
    let generatedPersisted: unknown;
    const outcome = await consumeAnalysisDoneMessage({
      env: this.env,
      storage: this.ctx.storage as never,
      sql: (this.ctx.storage as { sql?: unknown }).sql as never,
      message: message as never,
      userLogin: message.userLogin,
      attempt,
      generate: async (input) => {
        generatedPersisted = input.result;
        const { generateStockReportArtifacts } = await import("../services/stockReportArtifacts");
        return generateStockReportArtifacts({
          env: this.env as never,
          storage: this.ctx.storage as never,
          result: input.result as never,
          userLogin: input.userLogin,
          formats: ["pdf"],
        });
      },
    });
    if (outcome.status === "generated" && generatedPersisted) {
      // Re-put so the analysis key holds the run WITH its
      // pdf fields (what replay reads), mirroring the
      // in-process leg's copy-back.
      await this.ctx.storage.put(message.artifactKeys[0], generatedPersisted);
      // Issue #2869 slice 1 follow-up: carry the generated
      // PDF fields back to the queue handler, which refreshes
      // the canonical row through the one recorder. This
      // method itself keeps zero canonical-store references
      // — it only reports what generation produced.
      const gp = generatedPersisted as Partial<{
        pdfKey: unknown;
        pdfStatus: unknown;
        pdfError: unknown;
      }>;
      return {
        ...outcome,
        ...(typeof gp.pdfKey === "string" ? { pdfKey: gp.pdfKey } : {}),
        ...(typeof gp.pdfStatus === "string" ? { pdfStatus: gp.pdfStatus } : {}),
        ...(typeof gp.pdfError === "string" ? { pdfError: gp.pdfError } : {}),
      };
    }
    return outcome;
  }

  /**
   * Issue #2869 slice 2 — one stage-boundary message per stage
   * boundary inside runScreenInner, persist-then-publish: the
   * boundary summary is put to this DO's storage FIRST under
   * the stage artifact key, then the message referencing that
   * key is published to the shared screener-events queue.
   * Never throws and never fails a run: a missing queue
   * binding, a storage failure, or a publish failure is
   * logged and the in-process stage's result stands — the
   * artifact is durable (or the run already failed for its
   * own reason), so a later republish with the same
   * idempotencyKey replays the same message. The summary
   * is counts/keys/statuses only, never the stage payload.
   */
  private async emitStageBoundary(
    timestamp: string,
    userLogin: string,
    stageId: import("../workflows/stageMessage").StockStageId,
    summary: Record<string, unknown>,
  ): Promise<void> {
    try {
      const { stageBoundaryKey } = await import("../workflows/stageQueueTransport");
      const { buildStageBoundaryMessage, publishStageBoundaryMessage } = await import("../workflows/stageQueueTransport");
      const key = stageBoundaryKey(timestamp, stageId);
      await this.ctx.storage.put(key, {
        runId: `screener:${timestamp}`,
        stageId,
        timestamp,
        userLogin,
        ...summary,
      });
      await publishStageBoundaryMessage({
        queue: (this.env as { SCREENER_EVENTS?: { send: (body: unknown) => Promise<unknown> } }).SCREENER_EVENTS as never,
        message: buildStageBoundaryMessage({ timestamp, userLogin, stageId, artifactKeys: [key] }),
      });
    } catch (err) {
      structuredLog.warn("screenerAgent.emit_stage_boundary_publish_skipped", {
        message: `[ScreenerAgent] Stage-boundary publish skipped for ${stageId} (run stands):`,
        stageId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Issue #2869 slice 2 — the queue executor's agent-side
   * endpoint for non-analysis-done stage-boundary messages.
   * server.ts queue() routes a well-shaped stage message
   * here, addressed to the owning ScreenerAgent DO (per-owner
   * instance, so the durable stage claims in that DO's SQL
   * are the same claims any redelivery would hit).
   * It claims the message's idempotencyKey and verifies the
   * artifact key exists in this DO's storage: a claimed key
   * is duplicate-suppressed (never re-recorded), a missing
   * artifact THROWS so the platform retries into the DLQ
   * (the boundary was never persisted — nothing to record),
   * and a well-shaped message for analysis-done is
   * dead-lettered here (that stage has its own endpoint,
   * consumeQueuedAnalysisDone). This method never
   * re-executes a stage and never calls the report
   * consumer — the Factor 6 pin (only one production
   * caller of the consumer) stays intact.
   */
  async recordQueuedStageBoundary(
    message: {
      runId: string;
      stageId: string;
      artifactKeys: string[];
      userLogin: string;
      idempotencyKey: string;
      producedBy: string;
      provenance: { parentRunId: string; traceId?: string };
    },
    _attempt = 1,
  ): Promise<{ status: "recorded" | "duplicate-suppressed" | "dead-lettered"; reason?: string }> {
    const { isStageBoundaryMessage } = await import("../workflows/stageQueueTransport");
    if (!isStageBoundaryMessage(message)) {
      structuredLog.warn("screenerAgent.record_queued_stage_boundary_dead_lettered", {
        message: "[screener-agent] queued stage message dead-lettered: not a well-shaped non-analysis-done stage message.",
      });
      return { status: "dead-lettered", reason: "poison message: not a well-shaped non-analysis-done stage message." };
    }
    const sql = (this.ctx.storage as { sql?: unknown }).sql as import("../orm").SqlStorage | undefined;
    const claims = sql
      ? (await import("../data/stageClaimsStore")).createSqlStageClaimStore(() => sql)
      : (() => {
          const seen = new Set<string>();
          return {
            has: (key: string) => seen.has(key),
            add: (key: string) => {
              seen.add(key);
            },
            delete: (key: string) => {
              seen.delete(key);
            },
          };
        })();
    if (claims.has(message.idempotencyKey)) {
      return { status: "duplicate-suppressed" };
    }
    const artifact = await this.ctx.storage.get(message.artifactKeys[0]);
    if (artifact === undefined || artifact === null) {
      throw new Error(`stage boundary artifact missing for ${message.stageId} (${message.artifactKeys[0]}); refusing to record a boundary that was never persisted.`);
    }
    claims.add(message.idempotencyKey);
    return { status: "recorded" };
  }

  private async generateRunPdf(result: ScreenerRunResult): Promise<void> {
    // Issue #2869 (G8): PDF generation runs through the
    // stage consumer — the helper persists the analysis,
    // builds a real analysis-done message, and consumes
    // it. The module's PDF leg is unchanged; only the
    // path to it moved (in-process consume, not direct
    // call). Queue transport for the message stays open
    // on #2869.
    const { generateRunPdfViaStageConsumer } = await import("../workflows/stageReportProduction");
    const { putReportPdf, getReportPdf } = await import("../services/reportBlobStore");
    const outcome = await generateRunPdfViaStageConsumer({
      env: this.env,
      storage: this.ctx.storage as any,
      sql: (this.ctx.storage as any).sql,
      result: result as any,
      userLogin: await this.userLogin(),
    });
    const pdf = { status: result.pdfStatus, key: result.pdfKey };
    if ((outcome.status === "generated" || outcome.status === "duplicate-suppressed") && pdf.status === "generated" && pdf.key) {
      // Keep the "latest" pointer for backward compatibility.
      let stored = await getReportPdf(this.env, this.ctx.storage as any, pdf.key);
      if (!stored) {
        const { getPdfAsset } = await import("./report-asset-agent");
        stored = await getPdfAsset(this.env, await this.userLogin(), pdf.key);
      }
      if (stored) {
        await putReportPdf(this.env, this.ctx.storage as any, pdf.key, stored.fileName, stored.bytes);
        await putReportPdf(this.env, this.ctx.storage as any, PDF_LATEST_KEY, stored.fileName, stored.bytes);
      }
      // result.pdfKey/pdfStatus already set by the helper
      // (copy-back from the module's leg); a regenerated
      // run must not keep its previous failure on record
      // (the module deletes pdfError on success, and the
      // helper copy-backs that deletion).
    } else {
      // Issue #1023 (S4): NO direct-generator fallback — the unified
      // pipeline is the only PDF path (#914/#680). Issue #822: do NOT
      // swallow. The helper records the failure explicitly on the run
      // (failed leg, dead-letter, or suppressed-without-fields)
      // so the publisher knows not to fall back to a stale PDF.
      // A duplicate-suppressed outcome with no pdf fields can
      // only mean the previous generation left none — the
      // helper copy-backs whatever the persisted analysis
      // holds, so nothing is silently dropped here.
    }
  }

  /**
   * Issue #1278 (#1173 R5): regenerate the stored latest run's PDF —
   * the #1123-deferred recovery path for a run whose PDF failed. No
   * re-screen: the full run result persists in this agent's storage.
   * The outcome is written back to LATEST and the matching HISTORY
   * entry (same timestamp), so the Runs list (F3 twin inheritance)
   * surfaces the healed artifact.
   */
  async regenerateLatestReport(): Promise<{
    pdfStatus: "generated" | "failed";
    pdfKey?: string;
    pdfError?: string;
    timestamp?: string;
  }> {
    const latest = await this.ctx.storage.get<ScreenerRunResult>(LATEST_KEY);
    if (!latest) {
      const { codedMessage } = await import("../outcomes/outcomeAspects");
      return {
        pdfStatus: "failed",
        pdfError: codedMessage("FAILURE_REPORT_ARTIFACT_MISSING", "no stored screener run to regenerate"),
      };
    }
    await this.generateRunPdf(latest);
    await this.ctx.storage.put(LATEST_KEY, latest);
    const history =
      (await this.ctx.storage.get<ScreenerRunResult[]>(HISTORY_KEY)) ?? [];
    const idx = history.findIndex((r) => r.timestamp === latest.timestamp);
    if (idx >= 0) {
      history[idx] = latest;
      await this.ctx.storage.put(HISTORY_KEY, history);
    }
    return {
      pdfStatus: latest.pdfStatus === "generated" ? "generated" : "failed",
      pdfKey: latest.pdfKey,
      pdfError: latest.pdfError,
      timestamp: latest.timestamp,
    };
  }
}