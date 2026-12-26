/**
 * Strategy request contract (leaf): the viewed-options request
 * shape shared by the strategy engine and job payloads, with no
 * engine/graph imports.
 */
export type OptionThesis = "bullish" | "bearish" | "range_bound" | "large_move";
export type ExpectedIvDirection = "rise" | "unchanged" | "fall";

/**
 * Earnings/dividend calendar facts for the request's symbol (issue #16),
 * supplied by the caller from a live calendar source (see
 * src/services/eventCalendar.ts). `covered` is the honesty flag: it is
 * true only when a live source answered for the name — the dates may
 * still be null when no event is scheduled. When coverage is absent the
 * engine keeps its pre-#16 behavior exactly: "exclude" withholds
 * everything as unverifiable and "warn" carries the unverified warning.
 * The engine never guesses a date.
 */
export interface EventCalendarInfo {
  covered: boolean;
  /** Provenance label of the calendar source (e.g. "yahoo-calendarEvents"). */
  source?: string;
  /** Next earnings date (YYYY-MM-DD), or null when none is scheduled. */
  earningsDate?: string | null;
  /** Whole days until the next earnings date; null when none is scheduled. */
  daysToEarnings?: number | null;
  /** Next ex-dividend date (YYYY-MM-DD), or null when none is scheduled. */
  exDividendDate?: string | null;
  /** Whole days until the next ex-dividend date; null when none is scheduled. */
  daysToExDiv?: number | null;
}

export type OptionStrategyType = string;

export interface StrategyRequest {
  symbol: string;
  thesis: OptionThesis;
  targetPrice: number;
  targetDate: string;
  expectedIvDirection: ExpectedIvDirection;
  maxPlannedLoss: number;
  minRewardRisk: number;
  /** Optimization bias slider ported from the retired client ranker (issue #29):
   *  0 = max return, 50 = balanced, 100 = max chance. Converted to score
   *  weights by resolveScoreWeights; absent = balanced defaults. */
  optimizationBias?: number;
  /** Data provenance for the run (issue #65): "live" (default) serves broker
   *  chains only; "calibrated-demo" explicitly requests generated chains and
   *  is honored only when the dev/demo gate is enabled. */
  dataMode?: "live" | "calibrated-demo";
  minDte?: number;
  maxDte?: number;
  minVolume?: number; // User-visible option-screen thresholds
  minOpenInterest?: number; // User-visible option-screen thresholds
  maxSpreadPct?: number; // User-visible option-screen thresholds
  maxQuoteAgeSeconds?: number; // User-visible option-screen thresholds
  contractLimit?: number; // User-visible option-screen thresholds
  candidateLimit?: number; // User-visible option-screen thresholds
  maxStrikesPerSide?: number; // User-visible option-screen thresholds
  maxIronCondors?: number; // User-visible option-screen thresholds
  allowedStrategies: OptionStrategyType[];
  /**
   * Issue #2091: evaluate every wanted strategy against the chain instead
   * of only the thesis-matching ones. Default false (existing callers
   * unchanged). When true, the request thesis still orients the
   * thesisAlignment score component — it no longer excludes strategies.
   * Strategies whose required expiries are absent from the chain are
   * ledger-skipped ("no contracts inside the DTE window"), never silently
   * dropped. Fetch bands are unaffected: this flag judges the chain that
   * was fetched, it does not widen what is fetched.
   *
   * Issue #2600: deprecated alias, superseded by strategyMode
   * (src/trading/options/strategyChoice.ts). true === "all",
   * false/absent === "thesis"; a conflicting pair is rejected at the
   * schema boundary, never resolved silently here.
   */
  evaluateAllStrategies?: boolean;
  /**
   * Issue #2600: canonical per-run strategy scope — "thesis" (default:
   * only thesis-matching wanted strategies), "all" (every wanted
   * strategy, thesis kept as a score bias), "no-view" (never on this
   * viewed request type; no-view uses NoViewStrategyRequest).
   */
  strategyMode?: "thesis" | "all" | "no-view";
  /**
   * Issue #2600: far-dated fetch toggle for this run. true widens the
   * fetch bands to the selected templates' horizons (see
   * deriveFetchBands); false keeps the near band only and reports
   * far-horizon selections as horizon-limited. Absent on engine-only
   * callers = the engine judges the chain it was given.
   */
  farDated?: boolean;
  /**
   * Issue #2600: fetch bands derived from the mode-resolved selected
   * templates (deriveFetchBands), carried so the snapshot loader and
   * the run record use the same band list. Absent = the loader's own
   * default window.
   */
  expirationDteBands?: Array<{ minDte: number; maxDte: number; maxExpirations?: number }>;
  eventPolicy?: "warn" | "exclude";
  eventCalendar?: EventCalendarInfo;
  riskFreeRate?: number;
  dividendYield?: number;
  feesPerContract?: number;
}
