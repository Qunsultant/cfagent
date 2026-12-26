/**
 * Research pipeline contract types (leaf): shared by the pipeline,
 * providers, triggers, and job adapters without pulling the
 * pipeline implementation graph into type consumers.
 */
import type { ResearchConfig } from "./researchConfigTypes";
import type { ResearchRules } from "../config/researchRules";
import type { ResearchLeg, ScenarioRow, StructureEconomics } from "./researchEconomics";
import type { Falsification, Premortem } from "./researchFalsification";

export type IdeaStatus = "qualified" | "watchlist" | "unverified" | "rejected";

export type Outlook = "bullish" | "bearish" | "range_bound" | "volatile" | "unknown";

export type ChainProvenance = "live" | "calibrated" | "unavailable";

export type TriggerSource = "manual" | "scheduled";

/* ------------------------------------------------------------------ */
/* Provider interface                                                  */
/* ------------------------------------------------------------------ */

export interface QuoteSnapshot {
  symbol: string;
  price: number;
  /** ms epoch. */
  timestamp: number;
  marketCap?: number | null;
  isEtf?: boolean;
  quoteStatus: string;
  source: string;
}

export interface ProviderChainLeg {
  optionType: "call" | "put";
  strike: number;
  expiry: string;
  dte: number;
  bid: number;
  ask: number;
  iv?: number | null;
  volume?: number | null;
  openInterest?: number | null;
}

export interface ProviderChainExpiry {
  expiry: string;
  dte: number;
  legs: ProviderChainLeg[];
}

export interface ChainSnapshot {
  symbol: string;
  underlyingPrice: number;
  asOf: number;
  provenance: ChainProvenance;
  /** Selected broker or feed identity, when the provider can record it. */
  source?: string;
  /** Safe, actionable chain retrieval details when the provider could not supply a usable chain. */
  failureReason?: string;
  expiries: ProviderChainExpiry[];
}

export interface Technicals {
  trend: "up" | "down" | "flat";
  /** Signed momentum signal in [-1, 1]. */
  momentum: number | null;
  rsi?: number | null;
  notes: string[];
}

export interface CatalystInfo {
  description: string;
  date?: string | null;
  direction: "bullish" | "bearish" | "neutral";
}

export interface RegimeAssessment {
  regime: "bull" | "bear" | "chop" | "high_vol" | "unknown";
  notes: string[];
  asOf: number;
}

export interface ResearchDataProvider {
  getUniverseSymbols(universe: string): Promise<string[]>;
  getQuote(symbol: string): Promise<QuoteSnapshot | null>;
  getChain(symbol: string): Promise<ChainSnapshot>;
  getTechnicals(symbol: string): Promise<Technicals | null>;
  /** Null when no catalyst feed is wired — never fabricated. */
  getCatalysts(symbol: string): Promise<CatalystInfo[] | null>;
  getRegime(): Promise<RegimeAssessment>;
}

/* ------------------------------------------------------------------ */
/* Report types                                                        */
/* ------------------------------------------------------------------ */

export interface TradeCard {
  rank: number;
  symbol: string;
  outlook: Outlook;
  thesis: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  falsification: Falsification;
  falsificationWarnings: string[];
  premortem: Premortem;
  structure: string;
  legs: ResearchLeg[];
  economics: StructureEconomics;
  /** PMCC-only: correct model figures (null for other structures). */
  pmcc?: {
    maxProfit: number;
    maxLoss: number;
    netDebit: number;
    maxProfitSpot: number;
  } | null;
  scenarios: ScenarioRow[];
  entryCondition: string;
  invalidation: string;
  contractualMaxLoss: number;
  feesNote: string;
  limitations: string[];
  sources: string[];
  quoteTimestamp: number;
  /** Underlying spot price at idea creation (§9 baseline for evaluation). */
  entrySpot: number;
  chainProvenance: ChainProvenance;
  score: number;
  status: "qualified";
}

export interface WatchlistEntry {
  symbol: string;
  outlook: Outlook;
  thesis: string;
  structure: string;
  reason: string;
  triggerCondition: string;
}

export interface RejectedEntry {
  symbol: string;
  outlook: Outlook;
  structure: string;
  gate: string;
  reason: string;
}

export interface RunStats {
  universeSize: number;
  quotesRetrieved: number;
  candidatesEvaluated: number;
  chainsFetched: number;
  chainsAttempted?: number;
  chainsCalibrated: number;
  qualified: number;
  watchlist: number;
  rejected: number;
  unverified: number;
  oodaIterations: number;
  durationMs: number;
}

export type ResearchSymbolOutcome =
  | "not_screened"
  | "not_evaluated"
  | "quote_unavailable"
  | "filtered"
  | "thesis_rejected"
  | "chain_failed"
  | "evaluated";

export interface ResearchStrategyEvaluation {
  strategy: string;
  outcome: "build_unavailable" | "rejected" | "unverified" | "watchlist" | "qualified";
  gate?: string;
  reason?: string;
  legs?: ResearchLeg[];
}

/** One durable account of what happened to each symbol considered by OODA. */
export interface ResearchSymbolEvaluation {
  symbol: string;
  outcome: ResearchSymbolOutcome;
  reason?: string;
  quote?: Pick<
    QuoteSnapshot,
    "price" | "timestamp" | "quoteStatus" | "source" | "marketCap" | "isEtf"
  >;
  chain?: {
    outcome: "retrieved" | "failed";
    source: string;
    provenance?: ChainProvenance;
    asOf?: number;
    expiryCount?: number;
    legCount?: number;
    failureReason?: string;
  };
  outlook?: Outlook;
  strategies: ResearchStrategyEvaluation[];
  selectedStrategy?: string;
}

export interface OodaStep {
  stage: "observe" | "orient" | "decide" | "act";
  detail: string;
  at: string;
  /**
   * Issue #4774: the level-qualified short id of this step —
   * `ooda:observe` | `ooda:orient` | `ooda:decide` | `ooda:act`.
   * The bare `stage` string is unchanged; the short id is what tells
   * this candidate-level step apart from the run-level stage of the
   * same name (whose id is the stage execution id
   * `stage:<runBody>:observe:-`). Always populated by the recorder
   * in `runResearchPipeline`.
   */
  shortId?: string;
}

/**
 * Issue #774: the 8 pipeline stages from the design doc
 * (docs/research/autonomous-options-research-pipeline.docx §1).
 * The OODA steps (above) operate *within* these stages — OODA is the
 * candidate-level loop, the pipeline stages are the run-level flow.
 * Issue #4774: the two levels share the stage names "observe" |
 * "orient" | "decide" — the level is what resolves them: the
 * candidate-level step carries its `ooda:*` shortId, the run-level
 * stage is identified by its stage execution id
 * (`stage:<runBody>:<stage>:-`). The `respipe:` namespace that used
 * to qualify run-level stages was retired by the uniform-convention
 * adoption (#5175, 2026-11-17) — the hierarchy scopes the stages,
 * so no separate namespace is needed.
 */
export type PipelineStage =
  | "configure"
  | "observe"
  | "orient"
  | "decide"
  | "build-and-price"
  | "challenge-and-gate"
  | "rank-and-report"
  | "evaluate-later";

export interface PipelineStageStep {
  stage: PipelineStage;
  detail: string;
  at: string;
  // No shortId: run-level stages carry no loop qualifier. The
  // `respipe:` short id this interface used to carry was retired by
  // the uniform-convention adoption (#5175, 2026-11-17) — a
  // run-level stage is identified by its stage execution id
  // (`stage:<runBody>:<stage>:-`), and only the candidate-level
  // OODA loop carries a shortId (`OodaStep.shortId`, `ooda:*`).
}

/** Issue #773 (a) — the evaluation history as a run saw it. */
export interface EvaluationFeedback {
  /** Where the numbers came from; there is no second source. */
  source: "track-record";
  published: number;
  evaluated: number;
  /** Minimum evaluated ideas a family needs before it may reorder anything. */
  minEvaluated: number;
  /** The per-family slices the run could see, verbatim from the track record. */
  families: Array<{
    key: string;
    evaluated: number;
    winRate: number | null;
    avgRMultiple: number | null;
    /** True when this family carried a per-family direction accuracy. */
    directionAccuracyRecorded: boolean;
    /** Issue #773 (b) — the recorded share of correct direction calls. */
    directionAccuracy: number | null;
  }>;
  /** True when the history actually changed the structure order this run. */
  orderingApplied: boolean;
  /** One sentence an operator can read: closed, or open and why. */
  statement: string;
}

export interface ResearchReport {
  runId: string;
  generationId: string;
  trigger: TriggerSource;
  userLogin: string;
  createdAt: string;
  rulesVersion: string;
  /**
   * Issue #6037 (d) — the resolved rules this run decided under. Recorded
   * from the block the pipeline read (one resolution), so a report is
   * reproducible from its own evidence, not from "current settings".
   */
  rules: ResearchRules;
  /**
   * Issue #5912 — the venue and mode this run actually quoted from, recorded
   * on the report so the row can name them. Absent = the configured default.
   */
  brokerId?: string;
  mode?: string;
  /** Read-only instrument selection resolved for this run, when recorded. */
  assetType?: string;
  accountType?: string;
  /** Safe masked identifier only; credentials are never report fields. */
  accountId?: string;
  /** Amendment 1: the effective filter/config snapshot this run used. */
  configSnapshot: ResearchConfig;
  /**
   * Issue #773 (a) — what the run read from the evaluation history, and
   * whether any of it changed a decision. Visible and auditable by design: the
   * loop is either stated as closed, or stated as open with the reason — never
   * a silence that reads like a decision.
   */
  evaluationFeedback: EvaluationFeedback;
  regime: RegimeAssessment;
  summary: string;
  ideas: TradeCard[];
  watchlist: WatchlistEntry[];
  rejected: RejectedEntry[];
  /** Complete universe ledger, including budget/filter/quote/chain outcomes. */
  symbolEvaluations?: ResearchSymbolEvaluation[];
  stats: RunStats;
  oodaTrace: OodaStep[];
  /** Issue #774: pipeline stage trace — the 8 stages from the design doc. */
  stageTrace: PipelineStageStep[];
  /**
   * Issue #5909 — a total data outage: the run retrieved no quote at all for
   * a non-empty universe. The report is still published (it is the evidence),
   * but the caller must record the run as failed, not as "nothing qualified".
   */
  dataRefusal?: {
    code: "research_data_unavailable" | "research_universe_unknown";
    message: string;
  };
}

export interface StoredIdeaRecord {
  runId: string;
  symbol: string;
  structure: string;
  legs: ResearchLeg[];
  economics: StructureEconomics;
  thesis: string;
  invalidation: string;
  entrySpot: number;
  quoteTimestamp: number;
  rulesVersion: string;
  createdAt: string;
  /** Idea outlook for direction scoring (#583); absent on legacy records. */
  outlook?: Outlook;
}

export interface IdeaEvaluation {
  symbol: string;
  structure: string;
  invalidated: boolean;
  /** P&L estimate per unit at evaluation (intrinsic-based when expired, BS otherwise). */
  pnlEstimatePerUnit: number | null;
  evalSpot: number | null;
  /**
   * #583 docx §9 direction dimension: did spot move in the thesis outlook's
   * direction vs entry? Null when unscored (non-directional outlook or no
   * follow-up quote). Heuristic, not a fill record.
   */
  directionCorrect: boolean | null;
  notes: string[];
}

export interface ResearchEvaluation {
  runId: string;
  evaluatedAt: string;
  rulesVersion: string;
  ideas: IdeaEvaluation[];
  aggregates: {
    evaluated: number;
    invalidated: number;
    avgPnlPerUnit: number | null;
    dataQualityFailures: number;
    /**
     * #583: fraction of direction-scored ideas that scored correct
     * (null when none scored).
     */
    directionAccuracy: number | null;
  };
  /** Rules are versioned; evaluation never edits the original record. */
  note: string;
}

/**
 * Evaluate a published run against later prices. Reads the stored idea
 * records; writes an evaluation row; never mutates the original report
 * (spec §9: no retrospective rule changes).
 */
