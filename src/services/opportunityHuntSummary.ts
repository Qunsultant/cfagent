/**
 * Issue #8328 — pure Opportunity Hunt result types + summary helpers,
 * split out of opportunityHunt.ts so the client report model can import
 * them without the hunt service's server graph (@supra/tap feed jobs,
 * node:async_hooks). opportunityHunt.ts re-exports everything here, so
 * server consumers keep their path.
 */
import type { SandboxStrategyId } from "./patternSignals";
import type { OpportunityHuntPriceLevels } from "../config/opportunityHuntLevels";


/** Minimum closes before a pattern can be evaluated (same floor as the copilot plan step). */
export const OPPORTUNITY_HUNT_MIN_BARS = 5;

/** Which side of the trade the signal is on (issue 6406). */
export type OpportunityHuntDirection = "entry" | "exit";

export interface OpportunityHuntSetup {
  symbol: string;
  strategy: SandboxStrategyId;
  /** Entry for a fresh signal; exit for a held position the evaluator says to close. */
  direction: OpportunityHuntDirection;
  /** Latest close — the execution/reference price for the recommendation. */
  lastClose: number;
  /** The evaluator's own reason string (e.g. "(Fast SMA 143.46 > Slow 136.24)"). */
  detail: string;
  /** Held position's cost basis — exits only. */
  entryPrice?: number;
  /** Entry recommendation's price range — entries only. */
  levels?: OpportunityHuntPriceLevels;
}

/**
 * Whether the hunt knew the tenant's holdings (issue 6406). Exits can only
 * fire when holdings are known; when they are not, the reason rides along
 * so the panel states it instead of silently showing entries only.
 */
export interface OpportunityHuntHoldingsStatus {
  available: boolean;
  /** The broker that answered the holdings read, when one did. */
  broker?: string;
  /** Coded reason the holdings were unavailable, when they were. */
  reason?: string;
}

export interface OpportunityHuntResult {
  /** Symbols with enough bars to evaluate. */
  scanned: number;
  /** Symbols skipped for too few bars. */
  skipped: number;
  setups: OpportunityHuntSetup[];
  /** One line for the run ledger's descriptor cell. */
  summary: string;
  asOf: string;
  holdingsStatus: OpportunityHuntHoldingsStatus;
  /**
   * Trailing closes per EVALUATED symbol, oldest → newest, capped at
   * OPPORTUNITY_HUNT_CHART_BARS — the report's chart data, not a new store.
   * Issue 6478: every symbol the run scanned is retained, including symbols
   * with no setup, so the report can show what was evaluated and found
   * uninteresting. A symbol skipped for short history has no series.
   */
  seriesBySymbol: Record<string, readonly number[]>;
}

export interface OpportunityHuntInput {
  /** Daily closes per symbol, oldest → newest. */
  closesBySymbol: ReadonlyMap<string, readonly number[]>;
  strategies?: readonly SandboxStrategyId[];
  minBars?: number;
  now?: () => Date;
  /**
   * Held positions, symbol → entry (cost-basis) price. Absent = flat:
   * the hunt evaluates entries only, exactly as before. Supplied by the
   * caller from the tenant's broker-neutral positions read.
   */
  holdings?: ReadonlyMap<string, number>;
  /** Why holdings were unavailable, when the caller knows (else a default). */
  holdingsStatus?: OpportunityHuntHoldingsStatus;
}

/** Summarise a hunt for the ledger: counts first, then the first few symbols. */
export function huntSummary(result: Omit<OpportunityHuntResult, "summary">): string {
  const entries = result.setups.filter((s) => s.direction === "entry").length;
  const exits = result.setups.length - entries;
  const head = `Opportunity hunt: ${result.setups.length} setup(s) across ${result.scanned} symbol(s)`;
  // Issue 6406 — the entry/exit split rides after the established prefix,
  // so the pinned "N setup(s) across M symbol(s)" shape is unchanged.
  const split =
    result.setups.length > 0
      ? `, ${entries} ${entries === 1 ? "entry" : "entries"}, ${exits} ${exits === 1 ? "exit" : "exits"}`
      : "";
  const tail = result.skipped > 0 ? `, ${result.skipped} skipped (short history)` : "";
  // Issue #6473 — the summary is the COUNTS headline only. It is rendered as
  // the report's title block, and a symbol enumeration there pushed the
  // document's first content line to the edge (and repeated the table below).
  // The symbols live in the body: the per-symbol table, the charts, and the
  // "How the counts add up" section that explains why setups outnumber them.
  return `${head}${split}${tail}`;
}

/**
 * Issue #6473 — the sentence that explains why setups outnumber symbols,
 * computed from the result's own counts: a symbol carries one entry setup per
 * strategy that fired, and exits are counted apart from entries. Pure, so the
 * report and any other surface render one wording rather than two.
 */
export function huntCountsExplanation(result: OpportunityHuntResult): string {
  const entries = result.setups.filter((s) => s.direction === "entry");
  const exits = result.setups.filter((s) => s.direction === "exit");
  const symbolsWithSetups = new Set(result.setups.map((s) => s.symbol)).size;
  const perStrategy = new Map<string, number>();
  for (const setup of entries) {
    perStrategy.set(setup.strategy, (perStrategy.get(setup.strategy) ?? 0) + 1);
  }
  const strategyText = [...perStrategy.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([strategy, count]) => `${count} ${strategy}`)
    .join(", ");
  const head = `${result.scanned} symbol(s) scanned → ${symbolsWithSetups} produced at least one setup → ${result.setups.length} setups = ${entries.length} entry setup(s) + ${exits.length} exit setup(s).`;
  const why = `A symbol can carry one entry setup per strategy, so setups outnumber symbols: ${strategyText || "no strategy fired"}.`;
  const exitsNote =
    exits.length > 0
      ? ` The ${exits.length} exit setup(s) are evaluated separately against the run's holdings, not counted as entries.`
      : "";
  return `${head} ${why}${exitsNote}`;
}
