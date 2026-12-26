/**
 * Research configuration contract (leaf): the effective config
 * shape embedded in published reports and read by stage gates,
 * without the settings service implementation graph.
 */
import type { ResearchRules } from "../config/researchRules";
import type {
  ResearchStageModes,
  ResearchStageRetryBuckets,
  ResearchStageTimeouts,
} from "../config/researchStageTypes";

export interface ResearchConfig {
  /** Minimum market cap for company screening (spec default: $5B). */
  marketCapMin: number;
  /** Maximum underlying price; null = no restriction (spec default). */
  priceCap: number | null;
  /** Screening universe id (e.g. "NASDAQ100"). */
  universe: string;
  /** ETFs evaluated separately from companies (spec default: true). */
  etfsIncluded: boolean;
  /** Maximum qualified ideas per report (spec default: 5). */
  maxIdeas: number;
  /** Option quote freshness window in seconds (configurable per spec §5). */
  quoteFreshnessSeconds: number;
  /** Underlying quote max age in seconds. */
  maxQuoteAgeSeconds: number;
  /** Maximum bid/ask spread as a percent of mid (configurable). */
  maxSpreadPct: number;
  /** Minimum option volume (configurable activity threshold). */
  minOptionVolume: number;
  /** Minimum open interest (configurable activity threshold). */
  minOpenInterest: number;
  /** Minimum days to expiry for any leg. */
  minDte: number;
  /** Lower bound for the near-term option-chain selection band. */
  nearExpiryMinDte: number;
  /** Upper bound for the near-term option-chain selection band. */
  nearExpiryMaxDte: number;
  /** Lower bound for the long-dated option-chain selection band. */
  leapsExpiryMinDte: number;
  /** Maximum expirations to request in each chain-selection band. */
  maxExpiriesPerBand: number;
  /** Upper bound for calibrated demo chains in the near-term band. */
  calibratedNearMaxDte: number;
  /** Upper bound for calibrated demo chains in the LEAPS band. */
  calibratedLeapsMaxDte: number;
  /** DTE at/below which short legs carry assignment risk. */
  assignmentRiskDte: number;
  /**
   * Ownership-dependent strategies (cash-secured puts, covered calls)
   * require explicit permission (spec default: OFF).
   */
  ownershipStrategiesAllowed: boolean;
  /** PMCC analysis enabled for longer-term bullish theses (spec: optional). */
  pmccEnabled: boolean;
  /** Email the published report after each run (default off). */
  autoEmail: boolean;
  /** Report email recipient (empty = no email). */
  emailTo: string;
  /** Pricing assumptions. */
  riskFreeRate: number;
  dividendYield: number;
  feePerContract: number;
  slippagePerContract: number;
  /** OODA loop budgets (spec §3: enforce limits on tool calls/runtime). */
  maxCandidates: number;
  maxChainsPerRun: number;
  oodaMaxIterations: number;
  /** Rules version pinned on every published idea (spec §9). */
  rulesVersion: string;
  /**
   * Issue #5975 - the per-stage execution-mode overrides the OODA job runs
   * with, persisted here instead of only in `RESEARCH_STAGE_MODES`. Empty by
   * default (every stage inherits the job mode); a stored value wins over the
   * deployment default, per stage and per axis.
   */
  stageModes: ResearchStageModes;
  /**
   * Issue #6037 (a) - the OODA strategy rules as one declared block. Empty by
   * default (every rule takes its declared default, which is today's literal);
   * a stored key overrides that rule. The block is versioned by `rulesVersion`:
   * a change without a version bump is refused, so a report's version always
   * identifies the rules it ran under.
   */
  rules: Partial<ResearchRules>;
  /**
   * Issue #6466 part 4 — the per-stage timeout overrides (ms), persisted
   * here like stageModes: empty by default (every stage takes the deployment
   * resolution); a stored value wins over the deployment carrier, per stage.
   */
  stageTimeouts: ResearchStageTimeouts;
  /**
   * Issue #6466 part 4 — the per-stage retry-bucket overrides, persisted
   * here like stageModes: empty by default; a stored value wins over the
   * deployment carrier, per stage.
   */
  stageRetryBuckets: ResearchStageRetryBuckets;
  /**
   * Issue #6466 part 3 — the dispatch settlement-wait override (ms). Null by
   * default (the deployment carrier governs, then the 120 s default); a
   * stored value wins, raisable to 10–15x through the settings surface.
   */
  settlementWaitMs: number | null;
}
