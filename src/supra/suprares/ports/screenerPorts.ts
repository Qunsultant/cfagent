/**
 * SupraRes screener ports (#5828) — shared screener types extracted
 * from the deprecated screener DO. One class, one capability:
 * these contracts live in the owning capability (SupraRes, InvHub);
 * consumers import this port, never the deprecated agent file.
 * Dual-mode: deterministic stage services implement the port; a thin
 * agent manages screening over the same doors.
 */
import type { TradingMode } from "../../../config/modeSwitch";
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import type {
  PortfolioContextMarker,
  PortfolioContextSnapshot,
} from "../../../services/portfolioContextRanking";
import type { NasdaqStockListing } from "@supra/tap";
import type { ETradeServicePort } from "../../../services/etradeServicePort";
// Type-only: these functions are referenced solely via ReturnType<>.
// Value imports here dragged server-only modules (csv-stringify via
// goalScreenReports) into the client bundle (#7213 regression, #5828).
import type { readPersistedSentiment, FeedSentimentRow, PersistedSentimentRead } from "@supra/tap";
import type {
  bindAlpacaQuoteDeps,
  bindEtradeQuoteDeps,
  bindPublicQuoteDeps,
  AcquiredUniverse,
  QuoteTrace,
  YahooHistoryDeps,
  YahooTechnicals,
} from "../../../trading";
import type { StockScreenPlan } from "../../supraflo/workflows/stockScreenPlanner";
import type { ScenarioDefinition } from "../../../services/goalScenarioEngine";

import type { GoalScreenCommand } from "../../supraflo/ports/workflowPorts";
import { type StockScreenDelivery } from "../../supraflo/workflows/stockScreenSpecTypes";
import type { YahooDataMode } from "../../supraflo/workflows/stockScreenPlanner";
import type { GoalDrivenScreenResult } from "../../../services/goalScreenPlanTypes";
import type { GoalScreenArtifactOutcome } from "@supra/doc";
import type {
  OpportunityStock,
  PartialQuoteQualification,
  ScannedStock,
  ScreeningResult,
  StockScreenProvider,
  UniverseId,
  YahooScreenerDeps,
} from "../../../trading";
import type {
  OptionScreenerFilter,
  StageChainConfig,
  StockScreenResult,
  StockScreenerFilter,
} from "../../../types";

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
  environment?: TradingMode;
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
  yahooDeps?: import("../../../trading").YahooScreenerDeps;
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
 * runScreenInner's bodies as agent methods, one per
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
  etrade: ETradeServicePort | null;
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
  technicalsCoverage: {
    symbols: number;
    withMacd: number;
    withGap: number;
    withAtr: number;
  };
  /** Serialized form of the persisted-sentiment Map (hand-offs are JSON). */
  persistedSentiment:
    | ({ entries: [string, FeedSentimentRow][] } & Omit<
        PersistedSentimentRead,
        "sentimentBySymbol"
      >)
    | null;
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
    environment?: TradingMode;
    assetClasses?: ("stocks" | "options")[];
    symbols?: string[];
    provider?: "yahoo";
    yahooDataMode?: YahooDataMode;
    /** Issue #4279: caller base filters, carried from the goal command (see GoalScreenCommand). */
    baseStockFilter?: StockScreenerFilter;
    baseOptionsFilter?: OptionScreenerFilter;
  }): Promise<{
    task: unknown;
    executed: boolean;
    result?: GoalDrivenScreenResult;
  }>;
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
  screenResult: {
    totalScanned: number;
    matchedCount: number;
    filterSummary: unknown;
    rejections?: unknown;
  };
  allStocks: ScannedStock[];
  opportunities: OpportunityStock[];
  sentimentCoverage: { symbols: number; withSentiment: number };
  portfolioContext?: PortfolioContextMarker;
  goalTask?: unknown;
  goalExecuted?: boolean;
  goalResult?: GoalDrivenScreenResult;
}

export interface ScreenerStoreDoor {
  (
    payload: unknown,
    userLogin: string,
    opts?: { goalScreen?: GoalScreenCommand },
  ): Promise<unknown>;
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
    formats: {
      format: "pdf" | "xlsx" | "csv";
      key?: string;
      status?: string;
    }[];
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
export interface ScreenerStagePort {
  screenFeedStage(runId: string, input: ScreenerFeedStageInput): Promise<ScreenerFeedStageOutput>;
  screenGatherStage(
    runId: string,
    input: ScreenerGatherStageInput,
  ): Promise<ScreenerGatherStageOutput>;
  screenAnalysisStage(
    runId: string,
    input: ScreenerAnalysisStageInput,
  ): Promise<ScreenerAnalysisStageOutput>;
  screenGoalStage(
    runId: string,
    input: ScreenerGoalStageInput,
  ): Promise<ScreenerAnalysisStageOutput>;
  screenStoreStage(
    runId: string,
    input: ScreenerStoreStageInput,
  ): Promise<ScreenerStoreStageOutput>;
  screenServeStage(
    runId: string,
    input: ScreenerServeStageInput,
  ): Promise<ScreenerServeStageOutput>;
  screenDeliverStage(
    runId: string,
    input: ScreenerDeliverStageInput,
  ): Promise<ScreenerDeliverStageOutput>;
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
  environment?: TradingMode;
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
  pareto?: import("../../supraflo/workflows/paretoFrontier").ParetoEvaluation;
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
  technicalsCoverage?: {
    symbols: number;
    withMacd: number;
    withGap: number;
    withAtr?: number;
  };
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
