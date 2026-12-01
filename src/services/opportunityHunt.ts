/**
 * Issue #3652 — the `search.opportunity_hunt` operation, implemented.
 *
 * The seeded `opportunity-hunt` goal (daily 07:00, enabled) declared this
 * operation, but `OPERATION_CATALOG` registered only `search.query` for the
 * search agent, so every firing — scheduled or manual — threw
 * `Unknown operation: search.opportunity_hunt` at descriptor creation and the
 * goal recorded a failure. Registering the name alone would have turned that
 * red row into a green descriptor that does nothing (#1655's "registration is
 * the complete fix" precedent applies only where the job has a consumer; this
 * one has none). So the operation executes here.
 *
 * What a hunt is: evaluate the existing pattern strategies over the tradable
 * universe's daily closes and report the symbols whose latest bar produces an
 * entry signal. Reuse, not a new indicator: `evaluateLatestPatternSignal` is
 * the same pure evaluator the Stock Copilot's plan step uses, with the same
 * five-bar floor. A hunt that finds nothing is a completed hunt (success with
 * zero setups), not a failure — only an unreadable bar source fails.
 */
import {
  evaluateLatestPatternSignal,
  SANDBOX_STRATEGY_IDS,
  type SandboxStrategyId,
} from "./patternSignals";
import {
  deriveOpportunityHuntLevels,
  OPPORTUNITY_HUNT_CHART_BARS,
  type OpportunityHuntPriceLevels,
} from "../config/opportunityHuntLevels";
import { createFeedDatasetAdapter } from "../data/createFeedDatasetPorts";
import {
  buildFeedJobRegistry,
  readPersistedTechnicalsBars,
  YAHOO_NASDAQ100_TECHNICALS_JOB_ID,
} from "./feedJobs";
import type {
  JobRunRecord,
  JobRunTrigger,
} from "../data/jobRunRecordPorts";
import type { StructuredLogger } from "../observability/structuredLogger";

/** The catalog operation this module implements (issue #3652). */
export const OPPORTUNITY_HUNT_OPERATION = "search.opportunity_hunt";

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

/** Pure hunt over supplied closes. The caller owns the bar source. */
export function runOpportunityHunt(input: OpportunityHuntInput): OpportunityHuntResult {
  const strategies = input.strategies ?? SANDBOX_STRATEGY_IDS;
  const minBars = input.minBars ?? OPPORTUNITY_HUNT_MIN_BARS;
  const setups: OpportunityHuntSetup[] = [];
  const seriesBySymbol: Record<string, readonly number[]> = {};
  let scanned = 0;
  let skipped = 0;

  for (const [symbol, closes] of input.closesBySymbol) {
    if (!Array.isArray(closes) || closes.length < minBars) {
      skipped += 1;
      continue;
    }
    scanned += 1;
    // Issue 6478 — retain every evaluated symbol's chart series, not only the
    // symbols that fire a setup. The report must show what was evaluated and
    // found uninteresting; a renderer cannot draw a symbol the run dropped.
    seriesBySymbol[symbol] = closes.slice(-OPPORTUNITY_HUNT_CHART_BARS);
    // Issue 6406 — a held symbol evaluates with its cost basis, so the
    // evaluator's exit rules can fire; a symbol with no holding evaluates
    // flat, exactly as before.
    const entryPrice = input.holdings?.get(symbol);
    const holding = entryPrice !== undefined;
    const lastClose = closes[closes.length - 1];
    for (const strategy of strategies) {
      const signal = evaluateLatestPatternSignal(strategy, closes as readonly number[], {
        holding,
        entryPrice: entryPrice ?? 0,
      });
      if (signal.action === "enter_long") {
        setups.push({
          symbol,
          strategy,
          direction: "entry",
          lastClose,
          detail: signal.detail,
          levels: deriveOpportunityHuntLevels(strategy, lastClose),
        });
      } else if (signal.action === "exit_long") {
        setups.push({
          symbol,
          strategy,
          direction: "exit",
          lastClose,
          detail: signal.detail,
          entryPrice,
        });
      }
    }
  }

  // Stable output: symbol then strategy, so the ledger line is comparable run to run.
  setups.sort((a, b) =>
    a.symbol === b.symbol ? a.strategy.localeCompare(b.strategy) : a.symbol.localeCompare(b.symbol),
  );

  const partial = {
    scanned,
    skipped,
    setups,
    asOf: (input.now ?? (() => new Date()))().toISOString(),
    holdingsStatus: input.holdingsStatus ?? {
      available: false,
      reason: "holdings_not_loaded",
    },
    seriesBySymbol,
  };
  return { ...partial, summary: huntSummary(partial) };
}

/**
 * The bars a hunt ran on: the universe + asOf the loader read, and
 * whether the artifact was stale. Issue #6734 — the run record
 * carries "bars asOf + staleness", and the loader is the only place
 * that knows them, so it returns them alongside the closes instead
 * of dropping them. `universe`/`asOf`/`ageSeconds` are null when no
 * artifact was readable at all (missing, empty, or wrong-universe);
 * `stale` is false then — there is nothing to be stale about, and
 * the failure code (`opportunity_hunt_no_bars`) names the miss.
 * A stale artifact returns its asOf + age with empty closes, so the
 * failure record still carries what was stale.
 */
export interface HuntBarsMeta {
  /** The stored-list universe index the artifact names (e.g. "nasdaq100"). */
  universe: string | null;
  /** The artifact's asOf (the bars' timestamp), ISO. */
  asOf: string | null;
  /** True when the artifact's age exceeds the technicals job's max age. */
  stale: boolean;
  /** Seconds between the artifact's asOf and the read, or null when unreadable. */
  ageSeconds: number | null;
}

/** The loader's return: the closes plus the bars metadata (#6734). */
export interface HuntBars extends HuntBarsMeta {
  closes: ReadonlyMap<string, readonly number[]>;
}

/**
 * Load the hunt's closes from the persisted technicals bars — the ONE
 * bar loader (issue #6733). Every consumer uses this function: the
 * Worker route, the (deprecated) DO route, and the scheduled handler.
 * Before slice 3 the scheduled handler carried its own inline copy of
 * this body; the two could drift (different staleness handling,
 * different failure modes) and a fix landed twice — or once, silently.
 * One loader, one staleness rule, one failure contract.
 *
 * An unbound store is a configuration state, not an empty universe;
 * a missing or stale artifact yields no closes, and the execute step
 * names that failure (opportunity_hunt_no_bars).
 */
export async function loadHuntCloses(
  env: unknown,
  now: Date,
): Promise<HuntBars> {
  const envStrings: Record<string, string> = {};
  for (const [key, value] of Object.entries(
    env as unknown as Record<string, unknown>,
  )) {
    if (typeof value === "string") envStrings[key] = value;
  }
  const technicalsDef = buildFeedJobRegistry(envStrings).get(
    YAHOO_NASDAQ100_TECHNICALS_JOB_ID,
  );
  const store = createFeedDatasetAdapter(env as { AGENT_DB?: unknown });
  if (!store) {
    throw new Error(
      "opportunity_hunt_store_unbound: AGENT_DB is not bound on this host",
    );
  }
  const persisted = await readPersistedTechnicalsBars(store, {
    ...(technicalsDef
      ? { maxAgeSeconds: technicalsDef.staleAfterMinutes * 60 }
      : {}),
    nowMs: now.getTime(),
  });
  const closes = new Map<string, number[]>();
  // Issue #6734 — the metadata rides out even when the closes do
  // not: a stale artifact's asOf + age name what was stale on the
  // failure record, and a missing artifact reads nulls (never an
  // invented asOf). The empty-closes contract is unchanged: a
  // missing or stale artifact yields no closes, and the execute
  // step names that failure (opportunity_hunt_no_bars).
  if (!persisted) {
    return {
      closes,
      universe: null,
      asOf: null,
      stale: false,
      ageSeconds: null,
    };
  }
  if (persisted.stale) {
    return {
      closes,
      universe: persisted.universeIndex,
      asOf: persisted.asOf,
      stale: true,
      ageSeconds: persisted.ageSeconds,
    };
  }
  for (const [symbol, bars] of persisted.barsBySymbol) {
    const series = bars
      .map((bar) => bar.close)
      .filter((close) => Number.isFinite(close));
    if (series.length > 0) closes.set(symbol, series);
  }
  return {
    closes,
    universe: persisted.universeIndex,
    asOf: persisted.asOf,
    stale: false,
    ageSeconds: persisted.ageSeconds,
  };
}

/**
 * Execute the operation with a supplied bar loader. Fails — with a named
 * reason, never a fabricated empty result — when the source cannot be read.
 *
 * Issue #6733 — the holdings difference is NAMED here, not hidden in
 * two call sites. The scheduled path passes no holdings: entries-only
 * by design, in this phase (parity — the plan, #6725 §10), and the
 * result carries holdingsStatus `{ available: false, reason:
 * "holdings_not_loaded" }` so the panel states it instead of silently
 * showing entries only. The API paths pass the tenant's holdings
 * (loaded by loadHuntHoldings), so exit signals can fire there.
 *
 * Issue #6734 — the service emits the structured logs (start, finish,
 * failure with the named failure code) through the caller's logger
 * and returns the bars metadata alongside the result, so each caller
 * can write the one run record from the same shape. The service never
 * writes the record itself: the callers' writers differ (the Worker
 * route writes D1 directly; the scheduled handler posts through the
 * ledger post) and their failure semantics differ (fail-closed vs
 * tick error), so the write rides each caller's existing writer and
 * the record SHAPE lives in one pure helper here (`buildHuntRunRecordInput`).
 * The logger is a port: a caller that passes none gets no logs from
 * the service (the pin tests assert both live callers pass one).
 */
export async function executeOpportunityHunt(input: {
  loadCloses: () => Promise<HuntBars>;
  /** What dispatched this run — required, never invented: the route passes "manual", the scheduled handler "scheduled". */
  trigger: JobRunTrigger;
  strategies?: readonly SandboxStrategyId[];
  now?: () => Date;
  /** Held positions, symbol → entry price (issue 6406). */
  holdings?: ReadonlyMap<string, number>;
  holdingsStatus?: OpportunityHuntHoldingsStatus;
  /** The caller's structured logger (component "opportunity-hunt"); absent = no service logs. */
  logger?: StructuredLogger;
}): Promise<{ result: OpportunityHuntResult; bars: HuntBarsMeta }> {
  const startedMs = Date.now();
  const trigger = input.trigger;
  input.logger?.info("opportunity_hunt.run_started", {
    trigger,
    strategies: input.strategies ?? SANDBOX_STRATEGY_IDS,
  });
  // Issue #6734 — the bars metadata survives a failure: the loader
  // returns it before the execute step can throw (a stale artifact
  // still names its asOf + age), and the callers' failure records
  // carry it. It rides the thrown error as `bars` so the callers
  // do not need a second load.
  let bars: HuntBarsMeta | null = null;
  try {
    const { closes, ...loaded } = await input.loadCloses();
    bars = loaded;
    if (!closes || closes.size === 0) {
      throw new Error(
        "opportunity_hunt_no_bars: no live persisted technicals bars are available for the universe",
      );
    }
    const result = runOpportunityHunt({
      closesBySymbol: closes,
      ...(input.strategies ? { strategies: input.strategies } : {}),
      ...(input.now ? { now: input.now } : {}),
      ...(input.holdings ? { holdings: input.holdings } : {}),
      ...(input.holdingsStatus ? { holdingsStatus: input.holdingsStatus } : {}),
    });
    const entries = result.setups.filter((s) => s.direction === "entry").length;
    input.logger?.info("opportunity_hunt.run_finished", {
      trigger,
      universe: bars.universe,
      scanned: result.scanned,
      skipped: result.skipped,
      setups: result.setups.length,
      entries,
      exits: result.setups.length - entries,
      durationMs: Date.now() - startedMs,
      barsAsOf: bars.asOf,
      barsStale: bars.stale,
      barsAgeSeconds: bars.ageSeconds,
    });
    return { result, bars };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const code = message.split(":")[0] || "opportunity_hunt_failed";
    input.logger?.error(
      "opportunity_hunt.run_failed",
      { trigger, durationMs: Date.now() - startedMs, error: message },
      { errorCode: code },
    );
    // The bar-source wrapper names the failure the same way as
    // before; the log above is the only addition on this path.
    const error =
      message.startsWith("opportunity_hunt_no_bars") ||
      message.startsWith("opportunity_hunt_bar_source_failed")
        ? err instanceof Error
          ? err
          : new Error(message)
        : new Error(`opportunity_hunt_bar_source_failed: ${message}`);
    if (bars !== null) {
      (error as Error & { bars?: HuntBarsMeta }).bars = bars;
    }
    throw error;
  }
}

/**
 * The one run-record shape for a hunt run (issue #6734). Pure: the
 * callers build the record input from the run's result + bars meta
 * and write it through their own writer — the route through the D1
 * recorder, the scheduled handler through the ledger post — so the
 * shape cannot drift between the two write sites.
 *
 * - `jobId` is the one hunt job ("opportunity-hunt") on every
 *   trigger; the trigger says what dispatched THIS execution.
 * - `scanned`/`matched` are the run's counts (scanned symbols, setups
 *   found); `descriptor` is the hunt summary on success.
 * - `rules` is null until the catalog lands (#6605 step 5) — the
 *   field exists on the record now, values-preserving, never an
 *   invented rule id or version.
 * - `barsAsOf`/`barsStale` ride the loader's metadata: a failed run
 *   still names what was stale (the loader returns the meta with
 *   empty closes), a run with no artifact at all reads nulls.
 * - Broker/data-provider provenance reads null here: the hunt has no
 *   firing-payload provenance (the scheduled goal carries none, the
 *   API call carries none) — never backfilled from the currently
 *   selected broker.
 */
export function buildHuntRunRecordInput(input: {
  /**
   * The hunt's result on success; null on failure — a failed run
   * scanned nothing, so scanned/matched read 0 and the error
   * carries the failure (never a fabricated summary).
   */
  result: OpportunityHuntResult | null;
  /**
   * The bars metadata; null when the loader never returned it
   * (the store was unbound) — barsAsOf/barsStale read null,
   * never an invented asOf.
   */
  bars: HuntBarsMeta | null;
  started: string;
  finished: string;
  triggeredBy: JobRunTrigger;
  scheduleId?: string | null;
  userId?: string | null;
  sessionId?: string | null;
  correlationId?: string | null;
  traceId?: string | null;
  /** Failure error text (coded "code: message"); absent = success. */
  error?: string;
}): Omit<JobRunRecord, "system"> {
  const codedError = input.error
    ? (input.error.split(":")[0] || "opportunity_hunt_failed")
    : undefined;
  return {
    jobId: "opportunity-hunt",
    operation: OPPORTUNITY_HUNT_OPERATION,
    started: input.started,
    finished: input.finished,
    outcome: input.error ? "failure" : "success",
    triggeredBy: input.triggeredBy,
    ...(input.scheduleId !== undefined
      ? { scheduleId: input.scheduleId }
      : {}),
    ...(input.userId !== undefined ? { userId: input.userId } : {}),
    ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
    ...(input.correlationId !== undefined
      ? { correlationId: input.correlationId }
      : {}),
    ...(input.traceId !== undefined ? { traceId: input.traceId } : {}),
    ...(input.error !== undefined
      ? { error: input.error, codedError }
      : {}),
    ...(input.error === undefined && input.result !== null
      ? { descriptor: input.result.summary }
      : {}),
    scanned: input.result?.scanned ?? 0,
    matched: input.result?.setups.length ?? 0,
    rules: null,
    barsAsOf: input.bars?.asOf ?? null,
    barsStale: input.bars?.stale ?? null,
  };
}
