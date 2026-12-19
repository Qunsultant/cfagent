/**
 * Shared screener pipeline (issue #259).
 *
 * The shared pipeline helper library used by ScreenerAgent: universe
 * acquisition, screening and result shaping live here, exactly once,
 * and both the manual and scheduled stock-screen paths run through
 * ScreenerAgent into it. It is NOT itself an entry point — the entry
 * points are the REST routes (POST /api/etrade/screen,
 * POST /api/v2/screener/screens), the NLQ port, and the autonomousMarketScreen
 * schedule callback, and since issue #959 every one of them validates
 * its criteria through the single shared schema module,
 * src/trading/screeningSchemas.ts, before anything reaches this
 * pipeline. (The original #259 header claimed this module was the one
 * entry point through which every stock screen flows; that was never
 * true of the routes, the NLQ port, or the schedules, and the claim
 * is corrected here under #959.)
 *
 * Capability union (all preserved, none lost):
 * - Manual: full listings universe (6,629), user filters (search/limit/
 *   exchange/price-range/trend), unsupported-filter detection, discovery
 *   metadata, ledger.
 * - Scheduled: keyword-filtered symbols, E*TRADE-primary live quotes with
 *   per-symbol Nasdaq fallback + retries, standout detection, full scanned
 *   set with provenance, event publishing inputs.
 *
 * Both triggers already shared DynamicMarketScreener.evaluateUniverse
 * (via screenWithQuotes); this module unifies everything above it.
 */

import { DynamicMarketScreener, inferSectorFromCompanyName, resolveStockSector } from "./screener";
import {
  filterTechnologySymbols,
  withRetries,
} from "./liveScreener";
import { DEFAULT_PIPELINE_POLICY, type RetryPolicy } from "@supra/set";
import { withRetry } from "../services/resilience";
import {
  getCachedQuoteWithAge,
  setCachedQuote,
} from "../services/quoteCache";
import {
  YFINANCE_MARKET_UNIVERSE,
  getCuratedStockBySymbol,
  type CuratedStockSecurity,
} from "../config/curatedStockUniverse";
import type {
  DataProvider,
  DataRunContext,
} from "./dataProviders/contract";
import {
  bootstrapDataProviders,
  getProviderConfig,
  listCapabilityRoutes,
  listProviderConfigs,
  type CapabilityRouteRecord,
  type ProviderConfigRecord,
} from "./dataProviders/providerConfigStore";
import {
  transitionProvider,
  transitionProviderViaPort,
} from "./dataProviders/lifecycle";
import type { ProviderConfigStore } from "../data/providerConfigPorts";
import type { ProviderCaptureStore } from "../data/providerCapturePorts";
import type { FeedSentimentRow } from "@supra/tap";
import type { DataProviderPorts } from "../data/buildDataProviderPorts";
import {
  createNasdaqDataProvider,
  verifyNasdaqDataProvider,
} from "./dataProviders/adapters";
import { createCaptureFetchOutcomeRecorder } from "./dataProviders/captureStore";
import {
  DataProviderNotFoundError,
  DataProviderRegistry,
} from "./dataProviders/registry";
import { computeScreeningIndicators } from "./screeningIndicators";
import { DEFAULT_SCREENER_CONFIG, type ScreenerConfig } from "./screenerConfig";
import { vocabularyDefaults } from "../config/vocabulary";
import type { YahooTechnicals } from "./technicals";
import {
  computeFactorGrades,
  EMPTY_GRADES,
  type FactorGrades,
  type GradeableStock,
} from "./factorGrades";
import {
  type NasdaqStockListing,
} from "../services/nasdaqListings";
import type { SqlStorage } from "../orm";
import type {
  Env,
  ETradeQuote,
  MarketDataResearchQuote,
  ScreenedStockItem,
  StockScreenerFilter,
  StockScreenResult,
} from "../types";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "trading/screenerPipeline",
});

// ---------------------------------------------------------------------------
// Serializable shapes — single source of truth for every consumer
// (panel, retained runs, events, publishers).
// ---------------------------------------------------------------------------

/** One scanned symbol, JSON-safe. Superset of what the panel needs. */
/** Screening indicators (issue #261) — E*TRADE-honest, methodology-labeled. */
export interface ScreenedIndicators {
  /**
   * #3932 — the SOURCED news sentiment label (bullish / bearish /
   * neutral, from the persisted sentiment dataset — Yahoo News,
   * LLM-classified) when a persisted copy covers the symbol,
   * else null (a named gap — the UX renders "—", never the
   * price-derived label). Before #3932 this held the
   * price-derived heuristic; that value is `dayAction` now.
   */
  sentiment: string | null;
  /** #3932 — the price-derived day-action label (the old
   *  `sentiment` value, renamed): the day's changePercent
   *  classified. Never presented as sentiment. */
  dayAction: string;
  /**
   * #3932 — provenance of `sentiment`: the persisted-sentiment
   * label ("Yahoo News (persisted sentiment, as of …)") when
   * sourced, else null.
   */
  sentimentSource: string | null;
  directional: boolean;
  rangeZone: string;
  valueZone: string;
  screenScore: number;
  intradayPosition: number | null;
  rangePosition: number | null;
  summary: string;
}

/** Yahoo-complement technicals (issue #269) — real RSI/MACD/gaps from history. */
export interface StockTechnicals {
  rsi14: number | null;
  macdLine: number | null;
  macdSignalLine: number | null;
  macdHistogram: number | null;
  macdSignal: string | null;
  /**
   * #3931 — Wilder ATR(14) from the same daily bars (live or
   * persisted). Null when history is insufficient — the results
   * view renders "—", never a zero.
   */
  atr14: number | null;
  gapPercent: number | null;
  gapDirection: "up" | "down" | "flat" | null;
  historyBars: number;
  historySource: string | null;
}

export interface ScannedStock {
  symbol: string;
  companyName: string;
  signal: string;
  momentumScore: number;
  lastPrice: number;
  changePercent: number;
  rsi14: number | null;
  source: string;
  indicators: ScreenedIndicators;
  /** SA-style factor grades (issue #266). Attached via attachFactorGrades. */
  factorGrades: FactorGrades;
  /** Yahoo technicals (issue #269). Attached via attachTechnicals. */
  technicals: StockTechnicals;
  /** Grading inputs (not displayed). */
  peRatio?: number | null;
  sector?: string;
}

/** One standout opportunity, JSON-safe. */
export interface OpportunityStock {
  symbol: string;
  companyName: string;
  signal: string;
  momentumScore: number;
  lastPrice: number;
  changePercent: number;
  indicators: ScreenedIndicators;
  factorGrades: FactorGrades;
  technicals: StockTechnicals;
}

// ---------------------------------------------------------------------------
// Universe acquisition — the ONLY stage that varies by trigger.
// ---------------------------------------------------------------------------

export type UniverseMode = "all-listings" | "live-quotes" | "etrade-only" | "yahoo" | "alpaca" | "public";

/**
 * Issue #1007: which data provider feeds a run. A provider changes
 * data provenance only — never semantics, scoring, result shape, or
 * persistence. Recorded on ScreenerRunResult and in the canonical
 * report body so every run states which provider produced it.
 *
 * Issue #3990 — the providers a stock screen may run on: the four that serve
 * quotes. The listings-only provider is excluded by design (it serves the
 * universe listing, never a run's quotes). Issue #5516 derives the type from
 * this one list so
 * the default bridge reads the same members the type declares.
 */
export const STOCK_SCREEN_PROVIDERS = ["etrade", "yahoo", "alpaca", "public"] as const;
export type StockScreenProvider = (typeof STOCK_SCREEN_PROVIDERS)[number];

/**
 * Issue #5516 — the configured default screen provider, read on every call
 * from the one externalized block (`config/vocabulary.json` → `provider`), so
 * a seam change moves it and no surface carries its own copy. Fail closed: a
 * configured default that cannot run a screen refuses by name instead of
 * screening under a provider the run never selected.
 */
export function defaultStockScreenProvider(): StockScreenProvider {
  const configured = vocabularyDefaults().provider;
  if (isStockScreenProvider(configured)) return configured;
  throw new Error(
    `[screener] configured default provider "${configured}" cannot run a stock screen (#5516). ` +
      `Screen-capable providers: ${STOCK_SCREEN_PROVIDERS.join(", ")}.`,
  );
}

/**
 * Issue #4431 (S5/N3): the stock-screen provider guard — the four
 * ids a stock-screen run can name. Any other data-provider id
 * (notably `nasdaq`, a listings feed, not a screen provider) is
 * not a screen provider: a run that would name it refuses with
 * FAILURE_NO_SCREENING_PROVIDER instead of screening another
 * provider's data.
 */
export function isStockScreenProvider(value: unknown): value is StockScreenProvider {
  return (STOCK_SCREEN_PROVIDERS as readonly unknown[]).includes(value);
}

export interface AcquireUniverseOptions {
  mode: UniverseMode;
  /** Tunables (defaults to DEFAULT_SCREENER_CONFIG). */
  config?: ScreenerConfig;
  /** Exchange scope filter ("ALL" or exchange code). Issue #4439: every
   * mode honours it — the live-quote modes filter the resolved listings
   * by it before fetching quotes, exactly like all-listings. */
  exchange?: string;
  /** live-quotes / etrade-only / yahoo: pre-filtered listings (default: tech-keyword filter; yahoo: the curated Yahoo universe). */
  symbols?: NasdaqStockListing[];
  /** live-quotes / etrade-only / yahoo: cap on symbols quoted (default 50). */
  maxSymbols?: number;
  /**
   * live-quotes / etrade-only: platform quote fetcher (required for
   * these modes). Bound by bindEtradeQuoteDeps (etrade-only:
   * E*TRADE or nothing) or bindLiveQuotesQuoteDeps (live-quotes:
   * E*TRADE primary + Yahoo gap-fill per element). Replaces the
   * retired broker-shaped LiveScreenerDeps seam (#1356).
   */
  quoteDeps?: QuoteScreenerDeps;
  /** yahoo: Yahoo fetcher (required for that mode) — the data-source adapter seam. */
  yahooDeps?: YahooScreenerDeps;
  /**
   * all-listings: Nasdaq universe fetcher (the platform nasdaq
   * provider, bound by bindNasdaqUniverseDeps). Issue #1378
   * removed the dep-less direct fallback: without universeDeps
   * or universeRoute, all-listings returns the error-result shape
   * naming the missing seam (decision D1), and the
   * live-quotes/etrade-only symbol legs throw when symbols are
   * absent. No dep-less production path remains.
   */
  universeDeps?: NasdaqUniverseDeps;
  /**
   * Issue #1378: the route bundle a caller threads instead of a
   * pre-bound fetcher (service paths that cannot bind a fetcher
   * without a DO context). Resolution happens INSIDE
   * acquireUniverse (decision D1) so a route-unservable universe
   * becomes the existing error-result shape naming the
   * route/provider, never a caller-propagated throw and never a
   * per-site improvisation. Built by
   * nasdaqUniverseRouteBundle; pre-bound universeDeps wins when
   * both are present.
   */
  universeRoute?: NasdaqUniverseRouteBundle;
}

export interface AcquiredUniverse {
  quotes: ETradeQuote[];
  /** Issue #1007: the provider that produced these quotes. */
  provider?: StockScreenProvider;
  discovery: {
    mode: "all_us_listings" | "live_quotes";
    candidateCount: number;
    listingCount: number;
    sourceCounts?: Record<string, number>;
    message: string;
    isCuratedUniverse?: boolean;
    error?: string;
  };
  /**
   * Issue #462: set when E*TRADE quoted only part of the requested universe.
   * The pipeline returns the successful quotes and the screen runs on them;
   * the result is published as a *qualified partial* report (never as a
   * complete screen, and never as a failure). No fallback data is substituted.
   */
  partial?: PartialQuoteQualification;
  /** Set when acquisition failed under a test fixture (screenLive parity). */
  error?: string;
}

/**
 * Issue #462: qualification metadata for a screen run on an incomplete
 * quote set. Carried on AcquiredUniverse -> ScreenerRunResult ->
 * ScreenerCompletedEvent -> PDF/publishers so every delivery shows the
 * qualification prominently.
 */
export interface PartialQuoteQualification {
  /** Symbols successfully quoted (the subset the screen ran on). */
  quotedCount: number;
  /** Symbols requested from the universe (the full target). */
  requestedCount: number;
  /** Symbols that failed to quote (no fallback substituted). */
  failedSymbols: string[];
  /** Categorized failure counts (e.g. { other: 53 }). */
  failureReasons: Record<string, number>;
  /** Up to 3 redacted failure samples for diagnostics. */
  failureSamples: string[];
}

/**
 * Issue #1770: named reason recorded for a symbol whose quote fetches
 * were never issued (or could not complete) because the run's
 * subrequest budget ran out. A deferral is not an upstream failure:
 * the symbol was not fetched, so it must never be reported as a
 * broker/quote failure — it lands in the qualified partial under
 * failureReasons["request-budget"], the same category the pipeline
 * already uses when the platform itself reports a subrequest cap.
 * Stock-side twin of the options ledger (#1204); deliberately a
 * separate definition, not an import of optionsScreener, because
 * optionsScreener imports this module's universe types — importing
 * it back would be a cycle.
 */
export const STOCK_SUBREQUEST_BUDGET_DEFERRED_REASON =
  "Subrequest budget exhausted: quote fetch deferred (Worker per-invocation subrequest limit).";

/**
 * Issue #1770: a per-run ledger bounding how many upstream quote
 * fetches stock acquisition may issue inside one Worker invocation.
 * The ledger is created once per acquireUniverse call and shared
 * across every batch and per-symbol call of that run, so the bound
 * applies to the run, not to each symbol. Callers charge it
 * synchronously before each actual upstream invocation — including
 * retries, which re-invoke the charged wrapper — so concurrent
 * calls cannot overspend. Universe-listing resolution is outside
 * this ledger (a separate single fetch per run); the ledger bounds
 * the quote fan-out, which is the unbounded part.
 */
export interface StockSubrequestBudget {
  readonly limit: number;
  used: number;
  exhausted: boolean;
  tryConsume(): boolean;
}

export function createStockSubrequestBudget(limit: number): StockSubrequestBudget {
  const budget: StockSubrequestBudget = {
    limit: Math.max(0, Math.floor(limit)),
    used: 0,
    exhausted: false,
    tryConsume() {
      if (budget.used >= budget.limit) {
        budget.exhausted = true;
        return false;
      }
      budget.used += 1;
      return true;
    },
  };
  return budget;
}

/** Error thrown when a charged fetch finds the run budget exhausted. */
function stockBudgetError(): Error {
  return new Error(STOCK_SUBREQUEST_BUDGET_DEFERRED_REASON);
}

/**
 * Issue #1317: Yahoo acquisition, moved here from the deleted
 * src/trading/yahooDataSource.ts (the pipeline's yahoo-mode helpers
 * are pipeline logic — retry policy, curated universe, pipeline
 * quote shape — not platform adapter logic, which must not retry or
 * convert). Behaviour is byte-identical to the moved module; only
 * the data source changed: production deps are now bound over the
 * platform yahoo provider (bindYahooScreenerDeps) instead of a
 * directly-injected YahooFinanceProvider, so every Yahoo fetch in a
 * run is captured (E1) and outcome-tracked (E7) under the run id.
 *
 * Honesty rules (carried from #913/#916, previously enforced inside
 * the retired YFinanceMarketScreener):
 * - Only a genuinely live provider quote (provenance === "live",
 *   price > 0) may enter the pipeline. The provider's static/generated
 *   sync fallback is not live data and is never re-stamped as a Yahoo
 *   quote here.
 * - A failed lookup yields NO row for that symbol — never a substitute
 *   quote. If every lookup fails the caller (acquireUniverse, yahoo
 *   mode) fails the run visibly; there is no silent fallback to
 *   another provider's data.
 *
 * YFinance's indicator work survives as adapter internals: the RSI-14
 * and MACD values YahooFinanceProvider computes from daily history
 * (computeRsi14 / computeMacd in marketDataResearch.ts) ride through as DATA
 * fields on the adapted quote (rsi, macdSignal) where the pipeline can
 * consume them — the pipeline's RSI filter reads the quote's RSI, and
 * screenWithQuotes surfaces the MACD signal on the screened row.
 */

/** Provider id recorded in canonical-report provenance for Yahoo runs. */
export const YAHOO_PROVIDER_ID = "yahoo" as const;

/** Source label stamped on every adapted quote (its provenance). */
export const YAHOO_QUOTE_SOURCE = "Yahoo Finance";

/**
 * The Yahoo provider seam — mirrors QuoteScreenerDeps: an injected
 * per-symbol live-quote fetcher. Production binds the platform yahoo
 * provider (bindYahooScreenerDeps); tests bind fixtures.
 */
export interface YahooScreenerDeps {
  /** Fetch a live Yahoo quote for a symbol. Throws on failure. */
  fetchYahooQuote: (symbol: string) => Promise<MarketDataResearchQuote>;
  /** Issue #1184 (#1173 R2): batch quote fetcher (one request per
   *  symbol chunk). Optional — providers without it keep the
   *  per-symbol path for everything. */
  fetchYahooBatchQuotes?: (symbols: string[]) => Promise<MarketDataResearchQuote[]>;
  /** Issue #1181 (#1173 R1): retry policy for per-symbol fetches.
   *  Defaults to the pipeline policy's acquisition policy — the
   *  Yahoo path's first retry coverage (it previously had none). */
  retryPolicy?: RetryPolicy;
  /** Test seam: sleep implementation for the retry executor. */
  retrySleep?: (ms: number) => Promise<void>;
}

/** Bind a YahooFinanceProvider-shaped object as pipeline deps. */
export function yahooDepsFromProvider(provider: {
  getQuote: (symbol: string) => Promise<MarketDataResearchQuote>;
  getQuotes?: (symbols: string[]) => Promise<MarketDataResearchQuote[]>;
}): YahooScreenerDeps {
  return {
    fetchYahooQuote: (symbol) => provider.getQuote(symbol),
    ...(typeof provider.getQuotes === "function"
      ? { fetchYahooBatchQuotes: (symbols: string[]) => provider.getQuotes!(symbols) }
      : {}),
  };
}

/**
 * Issue #1317: bind the platform yahoo provider to the pipeline seam
 * — the E2 platform-binding pattern for Yahoo. The provider's
 * getQuote/getQuotesBatch results are MarketDataResearchQuote rows (P1 parity: the
 * envelope wraps by reference); the run context rides along so every
 * quote the run acquires is captured under the run's id. The batch
 * dep exists only when the provider offers getQuotesBatch (the market-data
 * adapter offers it only when the wrapped provider has getQuotes),
 * so providers without batch keep the per-symbol path.
 */
export function bindYahooScreenerDeps(
  provider: DataProvider,
  runContext: DataRunContext
): YahooScreenerDeps {
  // Issue #5822 (#4437 slice 1): freshness gate — the provider
  // seam checks the quoteCache before fetching live. A fresh
  // cached row (within QUOTE_CACHE_TTL_MS) is served with zero
  // provider calls; a miss fetches live once and writes through.
  // The cached row is served as recorded: yahooQuoteToPipelineQuote
  // refuses non-"live" rows, so re-stamping it "cached" would
  // defeat the gate; the TTL is the staleness bound. Any job can
  // fetch — it just needs to check how fresh the data is (owner
  // principle 2026-11-19). Same idiom as the research path
  // (marketDataResearch.ts); no new helper abstraction (#5822
  // out of scope).
  return {
    fetchYahooQuote: async (symbol: string) => {
      const key = `yahoo:${symbol.toUpperCase()}`;
      const cached =
        getCachedQuoteWithAge<MarketDataResearchQuote>(key);
      if (cached) return cached.value;
      const row = (await provider.getQuote!(symbol, runContext))
        .result as MarketDataResearchQuote;
      setCachedQuote(key, row);
      return row;
    },
    ...(typeof provider.getQuotesBatch === "function"
      ? {
          fetchYahooBatchQuotes: async (symbols: string[]) => {
            const bySymbol = new Map<string, MarketDataResearchQuote>();
            const missing: string[] = [];
            for (const symbol of symbols) {
              const cached =
                getCachedQuoteWithAge<MarketDataResearchQuote>(
                  `yahoo:${symbol.toUpperCase()}`
                );
              if (cached) bySymbol.set(symbol.toUpperCase(), cached.value);
              else missing.push(symbol);
            }
            if (missing.length > 0) {
              const rows = (
                await provider.getQuotesBatch!(missing, runContext)
              ).result as MarketDataResearchQuote[];
              for (const row of rows) {
                const upper = String(row.symbol || "").toUpperCase();
                if (!upper) continue;
                setCachedQuote(`yahoo:${upper}`, row);
                bySymbol.set(upper, row);
              }
            }
            // Input order; symbols the live batch omitted stay
            // absent, exactly as the ungated dep returned them.
            return symbols
              .map((s) => bySymbol.get(s.toUpperCase()))
              .filter(
                (r): r is MarketDataResearchQuote => r !== undefined
              );
          },
        }
      : {}),
  };
}

/**
 * The Nasdaq universe seam — mirrors YahooScreenerDeps: an injected
 * listings fetcher. Production binds the platform nasdaq provider
 * (bindNasdaqUniverseDeps); tests bind fixtures.
 */
export interface NasdaqUniverseDeps {
  /** Fetch the full listings directory. Throws on failure. */
  fetchListings: () => Promise<NasdaqStockListing[]>;
}

/**
 * Issue #1368: bind the platform nasdaq provider to the pipeline
 * seam — the E2 platform-binding pattern for Nasdaq. The
 * provider's getScreenUniverse result is the listings array (the
 * envelope wraps by reference); the run context rides along so every
 * universe the run acquires is captured under the run's id.
 */
export function bindNasdaqUniverseDeps(
  provider: DataProvider,
  runContext: DataRunContext
): NasdaqUniverseDeps {
  return {
    fetchListings: async () =>
      (await provider.getScreenUniverse!(runContext)).result as NasdaqStockListing[],
  };
}

/**
 * Issue #1368: resolve the universe provider from the platform
 * route table — the screenUniverse route's primary assignment
 * (seeded: nasdaq, freemium, no gap-fill). The route must name
 * nasdaq as primary, nasdaq's config must be enabled (state and
 * flag), and the registry must hold a screenUniverse-capable
 * nasdaq adapter. Anything else throws — no silent substitution,
 * no fallback to another provider.
 */
export function nasdaqUniverseProviderFromRoute(
  registry: DataProviderRegistry,
  configs: readonly ProviderConfigRecord[],
  routes: readonly CapabilityRouteRecord[]
): DataProvider {
  const route = routes.find((r) => r.capability === "screenUniverse");
  if (!route || route.primaryProviderId !== "nasdaq") {
    throw new Error(
      "Nasdaq-mode universe resolution failed: the screenUniverse route does not name nasdaq as primary."
    );
  }
  const config = configs.find((c) => c.id === "nasdaq");
  if (!config || config.lifecycleState !== "enabled" || !config.enabled) {
    throw new Error(
      "Nasdaq-mode universe resolution failed: the nasdaq provider is not enabled (lifecycle state and flag)."
    );
  }
  const provider = registry.get("nasdaq");
  if (!provider || !provider.capabilities.includes("screenUniverse")) {
    throw new Error(
      "Nasdaq-mode universe resolution failed: no screenUniverse-capable nasdaq adapter is registered."
    );
  }
  return provider;
}

/**
 * Issue #1378: the route bundle a caller threads to acquireUniverse
 * instead of a pre-bound fetcher. It carries the registry (with the
 * nasdaq adapter registered), the route table snapshot, and the run
 * context — but NOT a resolved provider: resolution stays inside
 * acquireUniverse (decision D1), so route-unservable failures
 * convert to the existing error-result shape there.
 */
export interface NasdaqUniverseRouteBundle {
  registry: DataProviderRegistry;
  configs: readonly ProviderConfigRecord[];
  routes: readonly CapabilityRouteRecord[];
  runContext: DataRunContext;
}

/**
 * Issue #1378: input for nasdaqUniverseRouteBundle. The caller
 * supplies DO sql (and, where it has one, blob storage); the helper
 * performs the screener-agent #1368 sequence — bootstrap, verify →
 * enable when not already enabled, adapter construction, registry
 * registration — and returns the bundle WITHOUT resolving it.
 * With storage the adapter captures full blobs; without storage it
 * records outcomes only (the #1331 fit-runner precedent: a
 * capture_failed marker on every successful fetch would poison
 * provider health, so no capture is attempted without a blob
 * handle — see providerHealth.ts, where capture_failed counts as
 * a failure). The helper THROWS on failure (neutral); each caller
 * chooses per its established contract — service paths catch and
 * degrade to the missing-seam error result, shard/scheduled paths
 * propagate into their failure boundaries, research paths catch
 * and degrade to empty.
 *
 * Issue #4473: the sql handle is optional when BOTH D1 ports are
 * supplied — the workflow residency has no SqlStorage handle, so
 * the residency factory builds the bundle over the ports alone.
 * Config reads need sql or the config port; capture/outcome writes
 * need sql or the capture port; anything less throws by name.
 */
export interface NasdaqUniverseRouteBundleInput {
  /**
   * DO sql — required for the legacy path; optional when both D1
   * ports are supplied (#4473). On the ports path it is never
   * dereferenced: bootstrap/config/route reads go through the
   * config port and capture/outcome writes through the capture
   * port.
   */
  sql?: SqlStorage;
  /** Blob storage when the caller has a DO storage handle; omitted → outcome-only. */
  storage?: { get: (key: string) => Promise<unknown>; put: (key: string, value: unknown) => Promise<void> };
  env: Env;
  userLogin: string;
  runId: string;
  tenantId?: string;
  /** Override fetcher (tests); omitted → the adapter's live feed fetcher. */
  fetchListings?: () => Promise<NasdaqStockListing[]>;
  /**
   * #2303 (#1976 step 1): the data-layer ports. When the caller
   * supplies them, bootstrap/transitions/route reads run on D1
   * through the config port and captures/outcomes land through
   * the capture port; otherwise the sql path above runs.
   */
  configPort?: ProviderConfigStore | null;
  capturePort?: ProviderCaptureStore | null;
}

export async function nasdaqUniverseRouteBundle(
  input: NasdaqUniverseRouteBundleInput
): Promise<NasdaqUniverseRouteBundle> {
  const { sql, storage, env, userLogin, runId } = input;
  const configPort = input.configPort ?? null;
  const capturePort = input.capturePort ?? null;
  // #4473: sql is optional only when both D1 ports are present —
  // config reads and capture/outcome writes each need a store.
  if (!configPort && !sql) {
    throw new Error(
      "nasdaqUniverseRouteBundle requires a sql handle or a config port — config reads need one of them (the legacy DO-sql path, or the D1 config port, #2303)",
    );
  }
  if (!capturePort && !sql) {
    throw new Error(
      "nasdaqUniverseRouteBundle requires a sql handle or a capture port — capture/outcome writes need one of them (the legacy DO-sql path, or the D1 capture port, #2303)",
    );
  }
  // The guards establish the invariant the legacy branches rest
  // on: wherever a port is absent, sql is defined. The branches
  // read it through this handle instead of asserting it at every
  // use site, so the invariant is enforced at one point if the
  // guards ever change.
  const sqlHandle = (): SqlStorage => {
    if (!sql) {
      throw new Error(
        "nasdaqUniverseRouteBundle: a legacy-path branch ran without a sql handle — the guards above reject every such configuration",
      );
    }
    return sql;
  };
  if (configPort) await configPort.bootstrapDataProviders();
  else bootstrapDataProviders(sqlHandle());
  const config = configPort
    ? await configPort.getProviderConfig("nasdaq")
    : getProviderConfig(sqlHandle(), "nasdaq");
  if (!config || config.lifecycleState !== "enabled" || !config.enabled) {
    const verifyDeps = {
      verifier: async () =>
        verifyNasdaqDataProvider(
          input.fetchListings ? { fetchListings: input.fetchListings } : {}
        ),
    };
    if (configPort) {
      await transitionProviderViaPort(configPort, "nasdaq", "verify", userLogin, verifyDeps);
      await transitionProviderViaPort(configPort, "nasdaq", "enable", userLogin, {});
    } else {
      await transitionProvider(sqlHandle(), "nasdaq", "verify", userLogin, verifyDeps);
      await transitionProvider(sqlHandle(), "nasdaq", "enable", userLogin, {});
    }
  }
  const registry = new DataProviderRegistry();
  registry.register(
    createNasdaqDataProvider(
      input.fetchListings,
      storage
        ? {
            capture: {
              sql,
              blobStorage: storage as never,
              env,
              ...(capturePort ? { capturePort } : {}),
            },
          }
        : {
            outcomeRecorder: capturePort
              ? capturePort.createFetchOutcomeRecorder()
              : createCaptureFetchOutcomeRecorder(sqlHandle()),
          }
    )
  );
  return {
    registry,
    configs: configPort
      ? await configPort.listProviderConfigs()
      : listProviderConfigs(sqlHandle()),
    routes: configPort
      ? await configPort.listCapabilityRoutes()
      : listCapabilityRoutes(sqlHandle()),
    runContext: {
      runId,
      tenantId: input.tenantId ?? "default",
      userLogin,
    },
  };
}

/**
 * Issue #1378: the seam screenLive and its callers thread — either
 * a pre-bound fetcher or a route bundle (never both needed;
 * pre-bound deps win in acquireUniverse).
 */
export interface NasdaqUniverseSeam {
  universeDeps?: NasdaqUniverseDeps;
  universeRoute?: NasdaqUniverseRouteBundle;
  /**
   * Issue #1998 (Phase 3): optional gather hook for listing-feed
   * screens whose filter needs technical fields. Absent = today's
   * refusal behavior, unchanged. Type-only import: the hook
   * implementation lives outside src/trading.
   */
  enrichment?: import("./screener").ScreenLiveEnrichment;
}

/**
 * Issue #1378: build the screenLive seam from a service-held ORM.
 * Issue #1661: when the caller threads a DO blob handle, the bundle
 * captures fully; without one the #1378 outcome-only contract is
 * preserved (route resolution enforced, fetch failures
 * outcome-recorded, successful fetches leave no capture row). A
 * bundle-build failure (verify/network) degrades to undefined +
 * warn — never a throw out of screenLive — so the caller gets the
 * missing-seam error-result shape, matching screenLive's contract.
 */
export async function nasdaqUniverseSeamFromSql(
  sql: SqlStorage | undefined,
  env: Env,
  userLogin: string,
  storage?: NasdaqUniverseRouteBundleInput["storage"],
  ports?: DataProviderPorts
): Promise<NasdaqUniverseSeam | undefined> {
  if (!sql) return undefined;
  try {
    const bundle = await nasdaqUniverseRouteBundle({
      sql,
      env,
      userLogin,
      runId: crypto.randomUUID(),
      ...(storage ? { storage } : {}),
      ...(ports?.config ? { configPort: ports.config } : {}),
      ...(ports?.captures ? { capturePort: ports.captures } : {}),
    });
    return { universeRoute: bundle };
  } catch (err) {
    structuredLog.warn("screenerPipeline.universe_seam_unavailable", {
      message: `[screener] universe seam unavailable, degrading to the missing-seam error result: ${err instanceof Error ? err.message : String(err)}`,
      error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  }
}

/**
 * Issue #1378: resolve the all-listings universe from the threaded
 * seam. Called INSIDE acquireUniverse's try block (decision D1),
 * so every failure — missing seam, route not naming nasdaq,
 * nasdaq not enabled, fetch failure — becomes the existing
 * error-result shape naming the route/provider.
 */
async function resolveAllListings(
  opts: AcquireUniverseOptions
): Promise<NasdaqStockListing[]> {
  // #7838: a live-feed failure or empty feed serves the labeled
  // last-good/curated universe — never silent, never hard-fail while a
  // labeled universe exists (provenance rides every listing). Seam,
  // route, and enabled-check failures are configuration errors, not
  // feed failures: they propagate into the D1 error-result shape
  // naming the missing seam/route/provider — the labeled fallback
  // must never mask a miswired or disabled provider.
  const { labeledFallbackListings } = await import("../services/nasdaqListings");
  let fetchListings: () => Promise<NasdaqStockListing[]>;
  if (opts.universeDeps) {
    fetchListings = () => opts.universeDeps!.fetchListings();
  } else if (opts.universeRoute) {
    const provider = nasdaqUniverseProviderFromRoute(
      opts.universeRoute.registry,
      opts.universeRoute.configs,
      opts.universeRoute.routes
    );
    const deps = bindNasdaqUniverseDeps(provider, opts.universeRoute.runContext);
    fetchListings = () => deps.fetchListings();
  } else {
    const { BusinessError } = await import("../outcomes/outcomeAspects");
    throw new BusinessError("FAILURE_QUOTE_SERVICE_UNAVAILABLE", {
      reason:
        "all-listings mode requires universeDeps or universeRoute — no dep-less listings fetch exists (#1378)",
    });
  }
  try {
    const listings = await fetchListings();
    if (!listings || listings.length === 0)
      return labeledFallbackListings("Live listings feed returned no listings");
    return listings;
  } catch (error) {
    return labeledFallbackListings(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Issue #1378: resolve the live-quotes/etrade-only symbol source
 * from the threaded seam, with the pre-#1378 three-attempt retry
 * (the old fetchTechnologySymbols wrapper) preserved around the
 * seam fetch. Symbols explicitly passed still win; when they are
 * absent and no seam exists, the throw mirrors the existing
 * quoteDeps throw pattern for the same modes.
 */
async function resolveUniverseListings(
  opts: AcquireUniverseOptions,
  mode: "live-quotes" | "etrade-only" | "alpaca" | "public"
): Promise<NasdaqStockListing[]> {
  if (opts.symbols) return opts.symbols;
  if (opts.universeDeps) {
    return withRetries(() => opts.universeDeps!.fetchListings(), "Nasdaq listings");
  }
  if (opts.universeRoute) {
    const provider = nasdaqUniverseProviderFromRoute(
      opts.universeRoute.registry,
      opts.universeRoute.configs,
      opts.universeRoute.routes
    );
    const deps = bindNasdaqUniverseDeps(provider, opts.universeRoute.runContext);
    return withRetries(() => deps.fetchListings(), "Nasdaq listings");
  }
  throw new Error(
    `${mode} mode requires universeDeps or universeRoute when symbols are absent (#1378)`
  );
}

/**
 * Issue #1317: resolve the yahoo-mode quote provider from the
 * platform route table. The full resolveRoute cannot serve yahoo
 * mode: it throws when the route's primary is unservable,
 * and a Yahoo-provider run must never construct the broker service
 * (#1007). So this helper reads the same route table directly: the
 * quotes route must exist, yahoo's config must be enabled (state
 * and flag), and the registry must hold a quotes-capable yahoo
 * adapter. Anything else throws — no silent substitution, no
 * fallback to another provider.
 * Issue #2144: the route no longer needs to name yahoo as gap-fill
 * — quotes resolution yields no gap-fill (#2144 suppresses the seeded gap-fill at resolution), and a live quote row is
 * never gap-filled. Yahoo mode is a caller-selected uniform mode
 * (provider "yahoo"), so it resolves on yahoo being enabled and
 * registered, not on the gap-fill field.
 */
export function yahooQuoteProviderFromRoute(
  registry: DataProviderRegistry,
  configs: readonly ProviderConfigRecord[],
  routes: readonly CapabilityRouteRecord[]
): DataProvider {
  const route = routes.find((r) => r.capability === "quotes");
  if (!route) {
    throw new Error(
      "Yahoo-mode quote resolution failed: no quotes route exists."
    );
  }
  const config = configs.find((c) => c.id === "yahoo");
  if (!config || config.lifecycleState !== "enabled" || !config.enabled) {
    throw new Error(
      "Yahoo-mode quote resolution failed: the yahoo provider is not enabled (lifecycle state and flag)."
    );
  }
  const provider = registry.get("yahoo");
  if (!provider || !provider.capabilities.includes("quotes")) {
    throw new Error(
      "Yahoo-mode quote resolution failed: no quotes-capable yahoo adapter is registered."
    );
  }
  return provider;
}

/**
 * Issue #1356: the platform quote seam — replaces the retired
 * broker-shaped LiveScreenerDeps. An injected live-quote fetcher
 * bound over a platform DataProvider (never over a broker service
 * directly). Production binds the quotes-route provider(s);
 * tests bind fixtures.
 */
export interface QuoteScreenerDeps {
  /** Fetch a live quote for a symbol. Throws on failure. */
  fetchQuote: (symbol: string) => Promise<ETradeQuote>;
  /**
   * Issue #495 (carried from the retired LiveScreenerDeps batch):
   * fetch quotes for many symbols in one request. Optional —
   * providers without it keep the per-symbol path. Returns the
   * quotes actually served; the caller diffs against the request
   * to see which symbols are missing.
   */
  fetchQuotes?: (symbols: string[]) => Promise<ETradeQuote[]>;
  /**
   * Issue #1356: label of the gap-fill provider the live-quotes
   * composer consults ("Yahoo Finance"), for honest-failure
   * messages. Absent on the etrade-only binding, which has no
   * gap-fill by construction.
   */
  gapFillLabel?: string;
}

/**
 * Issue #1356: resolve this mode's quote provider from the
 * platform route table. Issue #7743: the seeded quotes route
 * names another provider primary, so this caller-selected mode
 * resolves its NAMED provider — the route must name it (primary
 * or gap-fill), its config must be enabled (state and flag), and
 * the registry must hold a quotes-capable adapter for it.
 * Anything else throws DataProviderNotFoundError — no silent
 * substitution.
 */
export function etradeQuoteProviderFromRoute(
  registry: DataProviderRegistry,
  configs: readonly ProviderConfigRecord[],
  routes: readonly CapabilityRouteRecord[]
): DataProvider {
  return registry.resolveNamedProvider("quotes", "etrade", configs, routes);
}

/**
 * Issue #1356: resolve the live-quotes quote providers from the
 * platform route table. Issue #2144 (owner ruling): the quotes
 * route never yields a gap-fill — live quote rows are never filled
 * by another provider, even when the route declares one — so this
 * helper returns the named provider only (#7743: it is the
 * seeded gap-fill, not the primary). It must resolve exactly as
 * the named-provider reader above resolves it: unservable throws
 * DataProviderNotFoundError even when another provider could serve.
 */
export function quotesProvidersFromRoute(
  registry: DataProviderRegistry,
  configs: readonly ProviderConfigRecord[],
  routes: readonly CapabilityRouteRecord[]
): { primary: DataProvider; gapFill?: DataProvider } {
  const primary = etradeQuoteProviderFromRoute(registry, configs, routes);
  return { primary };
}

/**
 * Issue #1356: bind one platform quotes provider to the pipeline
 * seam — the etrade-only binding. The provider's getQuote /
 * getQuotesBatch results are pipeline quotes (P1 parity: the
 * envelope wraps by reference); the run context rides along so
 * every quote the run acquires is captured under the run's id.
 * The batch dep exists only when the provider offers
 * getQuotesBatch, so providers without batch keep the per-symbol
 * path. This binding takes NO gap-fill parameter: etrade-only
 * means E*TRADE or nothing, by construction.
 */
export function bindEtradeQuoteDeps(
  provider: DataProvider,
  runContext: DataRunContext,
  providerId: "etrade" | "alpaca" | "public" = "etrade"
): QuoteScreenerDeps {
  // Issue #5822: freshness gate, same idiom as
  // bindYahooScreenerDeps above — the cache namespace is the
  // provider id, so a row cached for one provider is never served
  // to another. The alpaca/public binds pass their own id.
  const keyFor = (symbol: string) =>
    `${providerId}:${symbol.toUpperCase()}`;
  return {
    fetchQuote: async (symbol: string) => {
      const key = keyFor(symbol);
      const cached = getCachedQuoteWithAge<ETradeQuote>(key);
      if (cached) return cached.value;
      const row = (await provider.getQuote!(symbol, runContext))
        .result as ETradeQuote;
      setCachedQuote(key, row);
      return row;
    },
    ...(typeof provider.getQuotesBatch === "function"
      ? {
          fetchQuotes: async (symbols: string[]) => {
            const bySymbol = new Map<string, ETradeQuote>();
            const missing: string[] = [];
            for (const symbol of symbols) {
              const cached = getCachedQuoteWithAge<ETradeQuote>(
                keyFor(symbol)
              );
              if (cached) bySymbol.set(symbol.toUpperCase(), cached.value);
              else missing.push(symbol);
            }
            if (missing.length > 0) {
              const rows = (
                await provider.getQuotesBatch!(missing, runContext)
              ).result as ETradeQuote[];
              for (const row of rows) {
                const upper = String(row.symbol || "").toUpperCase();
                if (!upper) continue;
                setCachedQuote(keyFor(upper), row);
                bySymbol.set(upper, row);
              }
            }
            // Input order; symbols the live batch omitted stay
            // absent, exactly as the ungated dep returned them.
            return symbols
              .map((s) => bySymbol.get(s.toUpperCase()))
              .filter((r): r is ETradeQuote => r !== undefined);
          },
        }
      : {}),
  };
}

/**
 * Issue #3655: bind one platform quotes provider to the pipeline
 * seam — the Alpaca binding. The binding itself is provider-generic
 * (the same getQuote/getQuotesBatch shape as the etrade-only
 * binding); only the name differs, so an Alpaca run's deps are
 * visibly Alpaca-bound at the call site and never pass through an
 * E*TRADE-named binding. This binding takes NO gap-fill parameter:
 * alpaca means Alpaca or nothing, by construction.
 */
export function bindAlpacaQuoteDeps(
  provider: DataProvider,
  runContext: DataRunContext
): QuoteScreenerDeps {
  // Issue #5822: the namespace matters now — the alpaca bind
  // passes its own id so the freshness gate caches under
  // "alpaca:", never under "etrade:".
  return bindEtradeQuoteDeps(provider, runContext, "alpaca");
}

/**
 * Issue #3990: bind one platform quotes provider to the pipeline
 * seam — the Public binding. The binding itself is provider-generic
 * (the same getQuote/getQuotesBatch shape as the etrade-only
 * binding); only the name differs, so a Public run's deps are
 * visibly Public-bound at the call site and never pass through an
 * E*TRADE- or Alpaca-named binding. This binding takes NO gap-fill
 * parameter: public means Public or nothing, by construction.
 */
export function bindPublicQuoteDeps(
  provider: DataProvider,
  runContext: DataRunContext
): QuoteScreenerDeps {
  // Issue #5822: the namespace matters now — the public bind
  // passes its own id so the freshness gate caches under
  // "public:", never under "etrade:".
  return bindEtradeQuoteDeps(provider, runContext, "public");
}

/**
 * Issue #3655: resolve the alpaca-mode quote provider from the
 * platform route table, mirroring yahooQuoteProviderFromRoute. The
 * quotes route must exist, alpaca's config must be enabled (state
 * and flag), and the registry must hold a quotes-capable alpaca
 * adapter. Anything else throws — no silent substitution, no
 * fallback to another provider.
 */
export function alpacaQuoteProviderFromRoute(
  registry: DataProviderRegistry,
  configs: readonly ProviderConfigRecord[],
  routes: readonly CapabilityRouteRecord[]
): DataProvider {
  const route = routes.find((r) => r.capability === "quotes");
  if (!route) {
    throw new Error(
      "Alpaca-mode quote resolution failed: no quotes route exists."
    );
  }
  const config = configs.find((c) => c.id === "alpaca");
  if (!config || config.lifecycleState !== "enabled" || !config.enabled) {
    throw new Error(
      "Alpaca-mode quote resolution failed: the alpaca provider is not enabled (lifecycle state and flag)."
    );
  }
  const provider = registry.get("alpaca");
  if (!provider || !provider.capabilities.includes("quotes")) {
    throw new Error(
      "Alpaca-mode quote resolution failed: no quotes-capable alpaca adapter is registered."
    );
  }
  return provider;
}

/**
 * Issue #3990: resolve the public-mode quote provider from the
 * platform route table, mirroring alpacaQuoteProviderFromRoute. The
 * quotes route must exist, public's config must be enabled (state
 * and flag — the operator lifecycle act that makes the Public data
 * adapter servable), and the registry must hold a quotes-capable
 * public adapter. Anything else throws — no silent substitution, no
 * fallback to another provider.
 */
export function publicQuoteProviderFromRoute(
  registry: DataProviderRegistry,
  configs: readonly ProviderConfigRecord[],
  routes: readonly CapabilityRouteRecord[]
): DataProvider {
  const route = routes.find((r) => r.capability === "quotes");
  if (!route) {
    throw new Error(
      "Public-mode quote resolution failed: no quotes route exists."
    );
  }
  const config = configs.find((c) => c.id === "public");
  if (!config || config.lifecycleState !== "enabled" || !config.enabled) {
    throw new Error(
      "Public-mode quote resolution failed: the public provider is not enabled (lifecycle state and flag)."
    );
  }
  const provider = registry.get("public");
  if (!provider || !provider.capabilities.includes("quotes")) {
    throw new Error(
      "Public-mode quote resolution failed: no quotes-capable public adapter is registered."
    );
  }
  return provider;
}

/**
 * Issue #2056: bind a Yahoo-only quote seam — the mirror of
 * bindEtradeQuoteDeps, with Yahoo rows adapted through
 * yahooQuoteToPipelineQuote (non-live or non-positive rows are
 * refused, never re-stamped). The gather path fetches live and
 * Yahoo separately and intersects on symbols, so it needs Yahoo
 * membership proven independently — the combined seam's gap-fill
 * alone cannot prove it (gap-fill only touches live-missed
 * symbols). fetchQuote throws on failure, per the QuoteScreenerDeps
 * contract; fetchQuotes returns only adapted rows.
 */
export function bindYahooQuoteDeps(
  provider: DataProvider,
  runContext: DataRunContext
): QuoteScreenerDeps {
  return {
    fetchQuote: async (symbol: string) => {
      const row = (await provider.getQuote!(symbol, runContext)).result as MarketDataResearchQuote;
      const quote = yahooQuoteToPipelineQuote(row);
      if (!quote) throw new Error(`Yahoo Finance returned no live quote for ${symbol}`);
      return quote;
    },
    ...(typeof provider.getQuotesBatch === "function"
      ? {
          fetchQuotes: async (symbols: string[]) => {
            const rows = (await provider.getQuotesBatch!(symbols, runContext))
              .result as MarketDataResearchQuote[];
            const out: ETradeQuote[] = [];
            for (const row of rows) {
              const quote = yahooQuoteToPipelineQuote(row);
              if (quote) out.push(quote);
            }
            return out;
          },
        }
      : {}),
  };
}

/**
 * Issue #1356: bind the live-quotes composition to the pipeline
 * seam — E*TRADE primary + Yahoo gap-fill, per element. Each
 * element is served by the primary when it serves a positive-price
 * quote; exactly the elements the primary omits, fails, or
 * zero-prices go to the gap-fill, adapted through
 * yahooQuoteToPipelineQuote (non-live or non-positive gap-fill
 * rows are refused, never re-stamped). A gap-fill failure for an
 * element never masks the primary's error: when nothing serves the
 * element, the primary's failure is what the caller categorizes.
 * Provenance is stamped here: primary rows are stamped
 * "E*TRADE live" / "LIVE" (the adapter's own rows carry the
 * service's feed label, and the retired leg overwrote it the same
 * way), gap-fill rows carry yahooQuoteToPipelineQuote's
 * "Yahoo Finance" / "LIVE". The run context rides along to both
 * providers so every quote the run acquires is captured under the
 * run's id.
 */
export function bindLiveQuotesQuoteDeps(
  primary: DataProvider,
  gapFill: DataProvider | undefined,
  runContext: DataRunContext
): QuoteScreenerDeps {
  const primaryDeps = bindEtradeQuoteDeps(primary, runContext);
  // Issue #5822: the gap-fill leg reads through the gated Yahoo
  // bind, not the provider directly — the freshness gate applies
  // to every quote fetch in the run, primary and gap-fill alike.
  const gapDeps = gapFill ? bindYahooScreenerDeps(gapFill, runContext) : null;
  const gapQuote = gapDeps
    ? async (symbol: string): Promise<ETradeQuote | null> => {
        try {
          const row = await gapDeps.fetchYahooQuote(symbol);
          return yahooQuoteToPipelineQuote(row);
        } catch {
          return null;
        }
      }
    : null;
  const gapQuotes = gapDeps?.fetchYahooBatchQuotes
    ? async (symbols: string[]): Promise<Map<string, ETradeQuote>> => {
        try {
          const rows = await gapDeps.fetchYahooBatchQuotes!(symbols);
          const out = new Map<string, ETradeQuote>();
          for (const row of rows) {
            const quote = yahooQuoteToPipelineQuote(row);
            if (quote) out.set(quote.symbol.toUpperCase(), quote);
          }
          return out;
        } catch {
          return new Map();
        }
      }
    : null;
  return {
    fetchQuote: async (symbol: string) => {
      try {
        const prime = await primaryDeps.fetchQuote(symbol);
        if (prime && prime.lastPrice > 0) {
          return { ...prime, source: "E*TRADE live", quoteStatus: "LIVE" } as ETradeQuote;
        }
        if (gapQuote) {
          const filled = await gapQuote(symbol);
          if (filled) return filled;
        }
        return prime;
      } catch (err) {
        if (gapQuote) {
          const filled = await gapQuote(symbol);
          if (filled) return filled;
        }
        throw err;
      }
    },
    ...(primaryDeps.fetchQuotes || gapQuotes
      ? {
          fetchQuotes: async (symbols: string[]) => {
            const served = new Map<string, ETradeQuote>();
            if (primaryDeps.fetchQuotes) {
              try {
                const rows = await primaryDeps.fetchQuotes(symbols);
                for (const row of rows) {
                  if (row && row.lastPrice > 0) {
                    served.set(row.symbol.toUpperCase(), {
                      ...row,
                      source: "E*TRADE live",
                      quoteStatus: "LIVE",
                    } as ETradeQuote);
                  }
                }
              } catch {
                // Whole-batch primary failure: every element stays
                // missing for the gap-fill pass below.
              }
            }
            const missing = symbols.filter((s) => !served.has(s.toUpperCase()));
            if (gapQuotes && missing.length > 0) {
              const filled = await gapQuotes(missing);
              for (const [symbol, quote] of filled) served.set(symbol, quote);
            }
            return symbols
              .filter((s) => served.has(s.toUpperCase()))
              .map((s) => served.get(s.toUpperCase())!);
          },
        }
      : {}),
    ...(gapFill ? { gapFillLabel: YAHOO_QUOTE_SOURCE } : {}),
  };
}

/**
 * Adapt one live Yahoo provider quote to the pipeline quote shape.
 * Returns null when the quote is not genuinely live Yahoo data
 * (provenance !== "live" or no positive price) — the caller skips the
 * symbol rather than screening fabricated data.
 */
export function yahooQuoteToPipelineQuote(
  live: MarketDataResearchQuote,
  base?: CuratedStockSecurity
): ETradeQuote | null {
  if (!live || live.provenance !== "live" || !(live.price > 0)) return null;
  const symbol = (live.symbol || base?.symbol || "").toUpperCase();
  if (!symbol) return null;
  const prevClose =
    live.previousClose ||
    Number((live.price - live.change).toFixed(2));
  const change = Number((live.price - prevClose).toFixed(2));
  const changePercent =
    prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;
  return {
    symbol,
    companyName: live.companyName || base?.companyName || symbol,
    sector: base?.sector,
    lastPrice: live.price,
    price: live.price,
    change,
    changePercent,
    bid: live.bid || live.price,
    ask: live.ask || live.price,
    volume: live.volume || 0,
    open: live.open || live.price,
    high: live.high || live.price,
    low: live.low || live.price,
    previousClose: prevClose,
    peRatio: live.trailingPE,
    // Yahoo reports market cap in raw dollars; the pipeline's
    // evaluator normalizes magnitudes itself (screener.ts).
    marketCap: live.marketCap,
    // Indicator DATA fields: real RSI-14 / MACD from Yahoo history,
    // computed by the provider. Absent when history was insufficient —
    // never estimated here.
    rsi: live.rsi14,
    macdSignal: live.macdSignal,
    quoteStatus: "LIVE",
    source: YAHOO_QUOTE_SOURCE,
    timestamp: live.timestamp || new Date().toISOString(),
  };
}

/**
 * Fetch live Yahoo quotes for a symbol list (concurrency-batched).
 * Symbols whose lookup fails or is not
 * genuinely live are SKIPPED — no fallback data is substituted. The
 * caller decides what an empty/short result means (acquireUniverse's
 * yahoo mode fails the run when nothing quoted, and qualifies a
 * partial set exactly like the E*TRADE path).
 */
/** Symbols per batch-endpoint request (issue #1184). */
const YAHOO_BATCH_CHUNK = 50;

export async function fetchYahooQuotes(
  symbols: string[],
  deps: YahooScreenerDeps,
  opts?: {
    /**
     * Issue #1770: per-run subrequest budget. When supplied, every
     * actual upstream invocation charges one unit (the first attempt
     * is charged synchronously before launch; retries charge on each
     * re-invocation), and symbols never attempted because the budget
     * ran out are reported via onBudgetDeferred — never fetched past
     * the budget, never silently dropped. Absent = unbounded legacy
     * behaviour (existing callers/tests unaffected).
     */
    budget?: StockSubrequestBudget;
    onBudgetDeferred?: (symbols: string[]) => void;
  }
): Promise<ETradeQuote[]> {
  const policy = deps.retryPolicy ?? DEFAULT_PIPELINE_POLICY.retry.acquisition;
  const bySymbol = new Map<string, ETradeQuote>();
  const budget = opts?.budget;
  const deferredSymbols: string[] = [];

  // Issue #1184 (#1173 R2): batch first — one request per chunk of
  // 50 replaces 2–3 requests per symbol (the burst Yahoo throttled
  // to 25% success on 2026-10-23). A failed chunk (after the shared
  // acquisition policy's retries) falls back to per-symbol fetches
  // for its symbols; symbols a batch response omits do the same.
  if (deps.fetchYahooBatchQuotes) {
    for (let i = 0; i < symbols.length; i += YAHOO_BATCH_CHUNK) {
      if (budget?.exhausted) {
        deferredSymbols.push(...symbols.slice(i));
        break;
      }
      const chunk = symbols.slice(i, i + YAHOO_BATCH_CHUNK);
      // First attempt charged synchronously before launch; retries
      // charge on each re-invocation through the wrapper.
      if (budget && !budget.tryConsume()) {
        deferredSymbols.push(...symbols.slice(i));
        break;
      }
      let attempts = 0;
      try {
        const batch = await withRetry(
          () => {
            attempts++;
            if (attempts > 1 && budget && !budget.tryConsume()) {
              throw stockBudgetError();
            }
            return deps.fetchYahooBatchQuotes!(chunk);
          },
          policy,
          { label: `yahoo-batch:${chunk.length}`, sleep: deps.retrySleep }
        );
        for (const live of batch) {
          const adapted = yahooQuoteToPipelineQuote(
            live,
            getCuratedStockBySymbol(live.symbol)
          );
          if (adapted) bySymbol.set(adapted.symbol.toUpperCase(), adapted);
        }
      } catch (err) {
        structuredLog.warn("screenerPipeline.yahoo_batch_quote_chunk_failed", {
          message: `[yahooAcquisition] batch quote chunk failed (${chunk.length} symbols); falling back per-symbol: ${err instanceof Error ? err.message : String(err)}`,
          symbolCount: chunk.length,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  const missing = symbols.filter(
    (s) =>
      !bySymbol.has(s.toUpperCase()) &&
      !deferredSymbols.some((d) => d.toUpperCase() === s.toUpperCase())
  );
  const quotes: ETradeQuote[] = [];
  const CONCURRENCY = 10;
  for (let i = 0; i < missing.length; i += CONCURRENCY) {
    if (budget?.exhausted) {
      deferredSymbols.push(...missing.slice(i));
      break;
    }
    const batch = missing.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (symbol) => {
        // Issue #1770: the budget gate runs synchronously before the
        // first await, so concurrent callbacks in one chunk consume
        // in order and cannot overspend; the symbol is deferred, not
        // attempted, once the budget is gone.
        if (budget && !budget.tryConsume()) {
          deferredSymbols.push(symbol);
          return null;
        }
        // Issue #1181 (#1173 R1): every symbol fetch retries under
        // the shared acquisition policy (exponential backoff) — the
        // parity the E*TRADE path always had. A symbol is dropped
        // only after its attempts are exhausted; the partial-quote
        // qualification in acquireUniverse reports it as before.
        let attempts = 0;
        return withRetry(
          async () => {
            attempts++;
            if (attempts > 1 && budget && !budget.tryConsume()) {
              throw stockBudgetError();
            }
            const live = await deps.fetchYahooQuote(symbol);
            const adapted = yahooQuoteToPipelineQuote(
              live,
              getCuratedStockBySymbol(symbol)
            );
            if (!adapted) {
              throw new Error(
                `Yahoo Finance returned no live quote for ${symbol}`
              );
            }
            return adapted;
          },
          policy,
          { label: `yahoo:${symbol}`, sleep: deps.retrySleep }
        );
      })
    );
    for (const r of results) {
      if (r.status === "fulfilled" && r.value) quotes.push(r.value);
    }
  }
  if (deferredSymbols.length > 0) opts?.onBudgetDeferred?.(deferredSymbols);
  for (const q of quotes) bySymbol.set(q.symbol.toUpperCase(), q);
  // Input order, batch and per-symbol results merged.
  return symbols
    .map((s) => bySymbol.get(s.toUpperCase()))
    .filter((q): q is ETradeQuote => !!q);
}

/**
 * The Yahoo provider's default universe: the curated market universe
 * (the membership the retired engine screened), expressed as pipeline
 * listings. Membership only — prices always come from live quotes.
 */
export function yahooUniverseListings(): NasdaqStockListing[] {
  return YFINANCE_MARKET_UNIVERSE.map((item) => ({
    symbol: item.symbol,
    companyName: item.companyName,
    exchange: item.exchange,
    change: 0,
    changePercent: 0,
    marketCap: item.marketCap,
    sector: item.sector,
  }));
}

/**
 * Issue #4439: scope a listings array to one exchange ("ALL" or absent
 * means the whole directory). The manual path's predicate, shared by
 * every mode: a listing matches when its exchange code matches the
 * requested code, compared case-insensitively on both sides. Typed
 * structurally — it only reads `.exchange` — so call sites keep their
 * own listing types.
 */
function applyExchangeScope<T extends { exchange: string }>(
  listings: T[],
  exchange?: string
): T[] {
  if (!exchange || exchange === "ALL") return listings;
  const wanted = exchange.toUpperCase();
  return listings.filter((listing) => listing.exchange.toUpperCase() === wanted);
}

/**
 * Acquire the screening universe. Manual uses all-listings; the
 * screener agent and scheduled runs use etrade-only; live-quotes is
 * the composed E*TRADE-primary + Yahoo gap-fill mode (#1356).
 * Returns quotes ready for screenWithQuotes plus discovery metadata
 * for the UI.
 */
export async function acquireUniverse(
  opts: AcquireUniverseOptions
): Promise<AcquiredUniverse> {
  // Issue #1007: yahoo mode — Yahoo Finance as a data-source adapter
  // inside this pipeline. Quotes arrive already adapted to the
  // pipeline quote shape with RSI/MACD as data fields (helpers above,
  // moved from yahooDataSource.ts in #1317); production deps are
  // bound over the platform yahoo provider (bindYahooScreenerDeps),
  // so every fetch is captured and outcome-tracked under the run id.
  // Everything downstream (screenUniverse, shaping, persistence) is
  // identical to the E*TRADE path. Honest failure: if Yahoo returns
  // no live quote the run FAILS — there is no fallback to E*TRADE
  // data and no fabricated row. A partial set is qualified exactly
  // like the E*TRADE path's partial (issue #462).
  if (opts.mode === "yahoo") {
    if (!opts.yahooDeps) {
      throw new Error("yahoo mode requires yahooDeps.fetchYahooQuote");
    }
    const cfg = opts.config ?? DEFAULT_SCREENER_CONFIG;
    const symbols = applyExchangeScope(opts.symbols ?? yahooUniverseListings(), opts.exchange);
    const maxSymbols = opts.maxSymbols ?? cfg.acquisition.defaultMaxSymbols;
    const limited = maxSymbols > 0 ? symbols.slice(0, maxSymbols) : symbols;
    if (limited.length === 0) {
      throw new Error(
        "The selected Yahoo universe contains no listings" +
          (opts.exchange && opts.exchange !== "ALL" ? ` in exchange scope ${opts.exchange}` : "") +
          "; no static symbols were substituted."
      );
    }
    // Issue #1770: the run's subrequest budget bounds Yahoo
    // acquisition exactly like the E*TRADE legs below; deferred
    // symbols are a named reason, not yahoo-unavailable.
    const budget = createStockSubrequestBudget(
      cfg.acquisition.maxSubrequestsPerRun
    );
    const budgetDeferred: string[] = [];
    const quotes = await fetchYahooQuotes(
      limited.map((l) => l.symbol),
      opts.yahooDeps,
      {
        budget,
        onBudgetDeferred: (symbols) => budgetDeferred.push(...symbols),
      }
    );
    // Issue #4439: stamp each quote with its listing exchange, so the
    // filter stage can see the scope the acquisition applied.
    const listingsBySymbol = new Map(
      limited.map((listing) => [listing.symbol.toUpperCase(), listing])
    );
    for (const quote of quotes) {
      const listing = listingsBySymbol.get(quote.symbol.toUpperCase());
      if (listing) quote.listingExchange = listing.exchange.toUpperCase();
    }
    const quotedSymbols = new Set(quotes.map((q) => q.symbol.toUpperCase()));
    const failed = limited
      .map((l) => l.symbol)
      .filter((s) => !quotedSymbols.has(s.toUpperCase()));
    const deferredSet = new Set(budgetDeferred.map((s) => s.toUpperCase()));
    const failureReasons: Record<string, number> = {};
    if (failed.length - budgetDeferred.length > 0) {
      failureReasons["yahoo-unavailable"] =
        failed.length - budgetDeferred.length;
    }
    if (budgetDeferred.length > 0) {
      failureReasons["request-budget"] = budgetDeferred.length;
    }
    if (quotes.length === 0) {
      throw new Error(
        `Yahoo Finance unavailable: no live quotes returned (0 of ${limited.length} symbols quoted` +
          (failed.length > 0 ? ` (failed: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""})` : "") +
          (budgetDeferred.length > 0
            ? ` (failure reasons: request-budget=${budgetDeferred.length})`
            : "") +
          `). No fallback data substituted.`
      );
    }
    const partial: PartialQuoteQualification | undefined =
      failed.length > 0
        ? {
            quotedCount: quotes.length,
            requestedCount: limited.length,
            failedSymbols: failed,
            failureReasons,
            failureSamples: failed
              .slice(0, 3)
              .map((s) =>
                deferredSet.has(s.toUpperCase())
                  ? `${s}: request-budget (${STOCK_SUBREQUEST_BUDGET_DEFERRED_REASON})`
                  : `${s}: yahoo-unavailable (Yahoo Finance returned no live quote)`
              ),
          }
        : undefined;
    return {
      quotes,
      provider: "yahoo",
      ...(partial ? { partial } : {}),
      discovery: {
        mode: "live_quotes",
        candidateCount: symbols.length,
        listingCount: quotes.length,
        message: partial
          ? `Partial screen — qualified results: Yahoo Finance quoted ${quotes.length} of ${limited.length} symbols ` +
            `(${failed.length} unavailable: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""}). Screen ran on the quoted subset only; no fallback data substituted.`
          : `Yahoo Finance live quotes; ${quotes.length} of ${limited.length} symbols quoted.`,
      },
    };
  }

  // Issue #1356: live-quotes mode — E*TRADE primary + Yahoo gap-fill
  // per element, composed by bindLiveQuotesQuoteDeps. The retired
  // Nasdaq-listing DELAYED fallback is gone: a symbol neither
  // provider serves is a categorized failure, never a stale row.
  // Unlike etrade-only, an empty universe returns empty quotes
  // (the pre-#1356 live-quotes behaviour for empty input).
  if (opts.mode === "live-quotes") {
    if (!opts.quoteDeps) {
      throw new Error("live-quotes mode requires quoteDeps.fetchQuote");
    }
    const cfg = opts.config ?? DEFAULT_SCREENER_CONFIG;
    // Issue #1770: same run budget as the etrade-only leg below —
    // batch + per-symbol passes share one ledger per run, and
    // budget-deferred symbols are never re-attempted.
    const budget = createStockSubrequestBudget(
      cfg.acquisition.maxSubrequestsPerRun
    );
    const budgetDeferred = new Set<string>();
    const symbols = applyExchangeScope(
      opts.symbols ?? filterTechnologySymbols(await resolveUniverseListings(opts, "live-quotes")),
      opts.exchange
    );
    const maxSymbols = opts.maxSymbols ?? cfg.acquisition.defaultMaxSymbols;
    const limited = maxSymbols > 0 ? symbols.slice(0, maxSymbols) : symbols;
    const gapFillLabel = opts.quoteDeps.gapFillLabel;
    const providerLabel = gapFillLabel ? `E*TRADE and ${gapFillLabel}` : "E*TRADE";
    if (limited.length === 0) {
      return {
        quotes: [],
        provider: "etrade",
        discovery: {
          mode: "live_quotes",
          candidateCount: symbols.length,
          listingCount: 0,
          message: `E*TRADE-primary live quotes${gapFillLabel ? ` with ${gapFillLabel} gap-fill` : ""}; 0 of 0 symbols quoted${opts.exchange && opts.exchange !== "ALL" ? ` in exchange scope ${opts.exchange}` : ""}.`,
        },
      };
    }
    const quotes: ETradeQuote[] = [];
    const quotedSymbols = new Set<string>();
    const failed: string[] = [];
    const failureReasons: Record<string, number> = {};
    const failureSamples: string[] = [];
    const quoteErrors = new Map<string, unknown>();
    const listingsBySymbol = new Map(
      limited.map((listing) => [listing.symbol.toUpperCase(), listing])
    );
    const CONCURRENCY = Math.min(cfg.acquisition.quoteConcurrency, 5);
    const BATCH_PAUSE_MS = 500;

    // Provenance-preserving accept: the composer already stamps each
    // row's source (E*TRADE live / Yahoo Finance). The leg keeps
    // that stamp and only fills sector/companyName enrichment.
    // Issue #4431 (S5/N3): a row with no source is "unknown", never
    // a guessed provider — the old "E*TRADE live" fallback mislabelled
    // provenance the composer never stamped.
    const acceptQuote = (
      listing: NasdaqStockListing,
      live: ETradeQuote | null
    ): boolean => {
      if (!live || !(live.lastPrice > 0)) return false;
      if (quotedSymbols.has(listing.symbol.toUpperCase())) return true;
      quotes.push({
        ...live,
        symbol: listing.symbol,
        companyName: live.companyName || listing.companyName,
        // Issue #4439: the listing row is the authority for exchange.
        listingExchange: listing.exchange.toUpperCase(),
        sector: resolveStockSector(listing.symbol, live.companyName || listing.companyName, live.sector || listing.sector),
        source: live.source ?? "unknown",
        quoteStatus: live.quoteStatus || "LIVE",
      } as ETradeQuote);
      quotedSymbols.add(listing.symbol.toUpperCase());
      return true;
    };

    const batchSize = Math.max(1, cfg.acquisition.quoteBatchSize);
    if (opts.quoteDeps.fetchQuotes) {
      const requestedSymbols = limited.map((listing) => listing.symbol);
      for (let i = 0; i < requestedSymbols.length; i += batchSize) {
        // Issue #1770: an exhausted budget defers every remaining
        // chunk without issuing (or retry-delaying) another fetch.
        if (!budget.tryConsume()) {
          for (const symbol of requestedSymbols.slice(i)) {
            budgetDeferred.add(symbol.toUpperCase());
            quoteErrors.set(symbol, stockBudgetError());
          }
          break;
        }
        const chunk = requestedSymbols.slice(i, i + batchSize);
        let batchAttempts = 0;
        try {
          const batchQuotes = await withRetries(
            () => {
              batchAttempts++;
              if (batchAttempts > 1 && !budget.tryConsume()) {
                throw stockBudgetError();
              }
              return opts.quoteDeps!.fetchQuotes!(chunk);
            },
            "Live quotes batch"
          );
          const bySymbol = new Map(
            batchQuotes.map((quote) => [
              String(quote.symbol || "").toUpperCase(),
              quote,
            ])
          );
          for (const symbol of chunk) {
            const listing = listingsBySymbol.get(symbol.toUpperCase());
            const live = bySymbol.get(symbol.toUpperCase());
            if (!listing) continue;
            if (!live) {
              quoteErrors.set(symbol, new Error(`Batch quote omitted ${symbol}`));
            } else if (!acceptQuote(listing, live)) {
              quoteErrors.set(
                symbol,
                new Error(`No live quote returned for ${symbol} [zero-price(lastPrice=${live.lastPrice})]`)
              );
            }
          }
        } catch (err) {
          // Whole-batch failure: remember it per symbol, then let the
          // per-symbol pass produce the specific error where affordable.
          for (const symbol of chunk) quoteErrors.set(symbol, err);
        }
        // Pace batches to stay under provider rate limits.
        if (i + batchSize < requestedSymbols.length) {
          await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
        }
      }
    }

    // Per-symbol pass: covers providers without a batch fetcher and
    // symbols a successful batch omitted. Bounded by
    // maxIndividualQuoteRetries so a provider-wide outage cannot
    // turn one screen into hundreds of requests.
    // Issue #1770: budget-deferred symbols are excluded here and
    // every fetch charges the run budget (first attempt synchronously
    // before launch, retries on each re-invocation).
    const missingSymbols = limited
      .map((listing) => listing.symbol)
      .filter(
        (symbol) =>
          !quotedSymbols.has(symbol.toUpperCase()) &&
          !budgetDeferred.has(symbol.toUpperCase())
      );
    const retryBudget = Math.max(0, cfg.acquisition.maxIndividualQuoteRetries);
    const retrySymbols = missingSymbols.slice(0, retryBudget);
    for (let i = 0; i < retrySymbols.length; i += CONCURRENCY) {
      if (budget.exhausted) {
        for (const symbol of retrySymbols.slice(i)) {
          budgetDeferred.add(symbol.toUpperCase());
          quoteErrors.set(symbol, stockBudgetError());
        }
        break;
      }
      const batch = retrySymbols.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map(async (symbol) => {
          if (!budget.tryConsume()) {
            budgetDeferred.add(symbol.toUpperCase());
            quoteErrors.set(symbol, stockBudgetError());
            return { symbol, live: null, deferred: true as const };
          }
          let attempts = 0;
          const live = await withRetries(
            () => {
              attempts++;
              if (attempts > 1 && !budget.tryConsume()) {
                throw stockBudgetError();
              }
              return opts.quoteDeps!.fetchQuote(symbol);
            },
            "Live quote",
            symbol
          );
          if (!live || !(live.lastPrice > 0)) {
            // Preserve the underlying state for diagnostics: distinguish
            // null (provider returned nothing) from zero-price (empty quote).
            const detail = !live ? "null-response" : `zero-price(lastPrice=${live.lastPrice})`;
            throw new Error(`No live quote returned for ${symbol} [${detail}]`);
          }
          return { symbol, live, deferred: false as const };
        })
      );
      for (let j = 0; j < results.length; j++) {
        const r = results[j];
        if (r.status === "fulfilled" && !r.value.deferred) {
          const listing = listingsBySymbol.get(batch[j].toUpperCase());
          if (listing) acceptQuote(listing, r.value.live);
        } else if (r.status === "rejected") {
          quoteErrors.set(batch[j], r.reason);
        }
        // Fulfilled + deferred: the budget error is already recorded
        // in quoteErrors above; nothing further to do for the symbol.
      }
      // Pace batches to stay under provider rate limits.
      if (i + CONCURRENCY < retrySymbols.length) {
        await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
      }
    }

    for (const symbol of limited.map((listing) => listing.symbol)) {
      if (quotedSymbols.has(symbol.toUpperCase())) continue;
      failed.push(symbol);
      const reason =
        quoteErrors.get(symbol) ??
        new Error(`No live quote returned for ${symbol} [null-response]`);
      const category = categorizeQuoteFailure(reason);
      failureReasons[category] = (failureReasons[category] ?? 0) + 1;
      if (failureSamples.length < 3) {
        failureSamples.push(`${symbol}: ${category} (${safeQuoteFailure(reason)})`);
      }
    }
    if (failed.length > 0) {
      structuredLog.warn("screenerPipeline.live_quote_failures", {
        message:
          `[screenerPipeline] Live quote failures: ${failed.length}/${limited.length}. ` +
          `Reasons: ${JSON.stringify(failureReasons)}. Samples: ${failureSamples.join("; ")}`,
        failedCount: failed.length,
        totalCount: limited.length,
        failureReasons,
        failureSamples,
      });
    }
    const reasonSummary = Object.entries(failureReasons)
      .map(([reason, count]) => `${reason}=${count}`)
      .join(", ");
    if (quotes.length === 0 && failed.length > 0) {
      // With zero quotes there is no screen to qualify — fail
      // honestly with the full diagnostics (mirrors etrade-only,
      // issue #462/#902/#907: any auth failure makes the root
      // cause auth, hence FAILURE_AUTH_TOKEN_EXPIRED).
      const authFailures = failureReasons["auth"] ?? 0;
      if (authFailures > 0) {
        const { BusinessError } = await import("../outcomes/outcomeAspects");
        throw new BusinessError("FAILURE_AUTH_TOKEN_EXPIRED", { failedCount: failed.length, authFailures });
      }
      throw new Error(
        `Live quotes unavailable: ${providerLabel} returned no live quotes (${quotes.length} of ${limited.length} symbols quoted` +
          (failed.length > 0 ? ` (failed: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""})` : "") +
          (reasonSummary ? ` (failure reasons: ${reasonSummary})` : "") +
          (failureSamples.length > 0 ? ` (diagnostics: ${failureSamples.join("; ")})` : "") +
          `). No fallback data substituted.`
      );
    }
    const gapFillCount = quotes.filter((q) => q.source === YAHOO_QUOTE_SOURCE).length;
    const partial: PartialQuoteQualification | undefined =
      failed.length > 0
        ? {
            quotedCount: quotes.length,
            requestedCount: limited.length,
            failedSymbols: failed,
            failureReasons,
            failureSamples,
          }
        : undefined;
    return {
      quotes,
      provider: "etrade",
      ...(partial ? { partial } : {}),
      discovery: {
        mode: "live_quotes",
        candidateCount: symbols.length,
        listingCount: quotes.length,
        message: partial
          ? `Partial screen — qualified results: live quotes covered ${quotes.length} of ${limited.length} symbols ` +
            (gapFillLabel && gapFillCount > 0 ? `(${gapFillLabel} gap-fill covered ${gapFillCount}) ` : "") +
            `(${failed.length} unavailable: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""}` +
            (reasonSummary ? `; failure reasons: ${reasonSummary}` : "") +
            `). Screen ran on the quoted subset only; no fallback data substituted.`
          : `E*TRADE-primary live quotes${gapFillLabel ? ` with ${gapFillLabel} gap-fill` : ""}; ${quotes.length} of ${limited.length} symbols quoted.`,
      },
    };
  }

  // Issue #261: etrade-only mode — market data comes from E*TRADE or
  // nothing. No Nasdaq fallback, no zero-filled substitute rows. If
  // Categorize an E*TRADE quote failure for diagnostics.
  function categorizeQuoteFailure(reason: unknown): string {
    const msg = reason instanceof Error ? reason.message : String(reason);
    const lower = msg.toLowerCase();
    if (lower.includes("rate") || lower.includes("429") || lower.includes("throttl")) {
      return "rate-limited";
    }
    // Cloudflare Workers cap subrequests per invocation. Batch acquisition
    // exists to stay under that cap; a run that still exceeds it must say so
    // instead of reporting a broker outage.
    if (lower.includes("too many subrequests") || lower.includes("subrequest")) {
      return "request-budget";
    }
    if (
      lower.includes("auth") ||
      lower.includes("oauth") ||
      lower.includes("signature") ||
      lower.includes("401") ||
      lower.includes("403") ||
      lower.includes("token")
    ) {
      return "auth";
    }
    if (lower.includes("null-response")) {
      return "api-empty-response";
    }
    if (lower.includes("http 200 empty response") || lower.includes("returned no quote data")) {
      return "api-empty-response";
    }
    if (lower.includes("zero-price")) {
      return "api-zero-price";
    }
    // Issue #462: the E*TRADE client's actual error strings (previously
    // unrecognized, so every one of these landed in "other"):
    // "contained no positive trade or bid price" is E*TRADE's zero-price.
    if (lower.includes("no positive trade or bid price")) {
      return "api-zero-price";
    }
    // "Quote API Error [HTTP <n>]" with 5xx is an upstream E*TRADE failure
    // (4xx statuses are caught above by their digits: 401/403 → auth,
    // 429 → rate-limited).
    const httpStatus = lower.match(/quote api error \[http (\d{3})\]/);
    if (httpStatus) {
      return Number(httpStatus[1]) >= 500 ? "api-http-5xx" : "api-http-error";
    }
    if (lower.includes("symbol mismatch") || lower.includes("mismatched sandbox quote")) {
      return "symbol-mismatch";
    }
    if (lower.includes("batch quote omitted")) {
      return "batch-omitted";
    }
    if (
      lower.includes("no live quote") ||
      lower.includes("no quote") ||
      lower.includes("not found") ||
      lower.includes("invalid symbol")
    ) {
      return "symbol-not-quotable";
    }
    if (lower.includes("timeout") || lower.includes("econnreset") || lower.includes("network")) {
      return "network";
    }
    return "other";
  }

  // Keep enough upstream detail to diagnose a failed quote run while
  // preventing credentials or OAuth signing material from entering logs and
  // user-visible errors.
  function safeQuoteFailure(reason: unknown): string {
    const message = reason instanceof Error ? reason.message : String(reason);
    return message
      .replace(/\b(oauth_(?:token|token_secret|signature|consumer_key|consumer_secret))=[^\s&,]+/gi, "$1=[redacted]")
      .replace(/\b(accessToken|accessTokenSecret|consumerSecret|tokenSecret)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
      .replace(/[\r\n]+/g, " ")
      .slice(0, 180);
  }

  // E*TRADE cannot quote a symbol it is skipped; if it cannot quote
  // any, the screen fails honestly instead of presenting fake data.
  // Issue #3655: "alpaca" mode shares this live-quotes branch with
  // "etrade-only": the branch is generic over the bound quoteDeps
  // (the caller binds the Alpaca adapter for alpaca, the E*TRADE
  // adapter for etrade-only). Labels, provenance, and the auth
  // failure code are parameterized on the mode below, so an Alpaca
  // run never reports E*TRADE provenance or an E*TRADE OAuth code.
  // Issue #3990: "public" mode joins the same branch — the caller
  // binds the Public adapter, and a Public run reports Public.com
  // provenance (never Alpaca's, never E*TRADE's).
  if (opts.mode === "etrade-only" || opts.mode === "alpaca" || opts.mode === "public") {
    if (!opts.quoteDeps) {
      throw new Error(`${opts.mode} mode requires quoteDeps.fetchQuote`);
    }
    const isAlpacaQuotes = opts.mode === "alpaca";
    const isPublicQuotes = opts.mode === "public";
    const isNonEtradeQuotes = isAlpacaQuotes || isPublicQuotes;
    const quoteProviderName = isAlpacaQuotes ? "Alpaca" : isPublicQuotes ? "Public.com" : "E*TRADE";
    const quoteProviderId: StockScreenProvider = opts.mode === "etrade-only" ? "etrade" : opts.mode;
    const cfg = opts.config ?? DEFAULT_SCREENER_CONFIG;
    // Issue #1770: the run's subrequest budget, shared by the batch
    // and per-symbol passes below. Symbols deferred by the budget are
    // tracked separately so the per-symbol pass never re-attempts
    // them and the final loop reports request-budget, not a broker
    // failure, for them.
    const budget = createStockSubrequestBudget(
      cfg.acquisition.maxSubrequestsPerRun
    );
    const budgetDeferred = new Set<string>();
    const symbols = applyExchangeScope(
      opts.symbols ?? filterTechnologySymbols(await resolveUniverseListings(opts, opts.mode === "etrade-only" ? "etrade-only" : opts.mode)),
      opts.exchange
    );
    const maxSymbols = opts.maxSymbols ?? cfg.acquisition.defaultMaxSymbols;
    const limited = maxSymbols > 0 ? symbols.slice(0, maxSymbols) : symbols;
    if (limited.length === 0) {
      throw new Error(
        "The selected live universe contains no listings" +
          (opts.exchange && opts.exchange !== "ALL" ? ` in exchange scope ${opts.exchange}` : "") +
          "; no static symbols were substituted."
      );
    }
    const quotes: ETradeQuote[] = [];
    const quotedSymbols = new Set<string>();
    const failed: string[] = [];
    // Categorized failure reasons for diagnostics (issue: stuck-at-6).
    const failureReasons: Record<string, number> = {};
    const failureSamples: string[] = [];
    // Last error seen for a symbol: batch-pass omission first, then the
    // per-symbol retry result (which is the more specific one).
    const quoteErrors = new Map<string, unknown>();
    const listingsBySymbol = new Map(
      limited.map((listing) => [listing.symbol.toUpperCase(), listing])
    );
    // Lower concurrency + pacing: the provider rate-limits rapid quote bursts.
    const CONCURRENCY = Math.min(cfg.acquisition.quoteConcurrency, 5);
    const BATCH_PAUSE_MS = 500;

    const acceptQuote = (
      listing: NasdaqStockListing,
      live: ETradeQuote | null
    ): boolean => {
      if (!live || !(live.lastPrice > 0)) return false;
      if (quotedSymbols.has(listing.symbol.toUpperCase())) return true;
      quotes.push({
        ...live,
        symbol: listing.symbol,
        companyName: live.companyName || listing.companyName,
        // Issue #4439: the listing row is the authority for exchange — but a
        // listing row may carry none (curated universes and test fixtures do
        // not always have it). A missing exchange is "unknown", never a crash
        // on a live quote path.
        ...(listing.exchange ? { listingExchange: listing.exchange.toUpperCase() } : {}),
        // This provider's quote payloads do not reliably include sector. The
        // dynamically fetched Nasdaq listing row does, and resolveStockSector
        // provides curated/inferred enrichment.
        sector: resolveStockSector(listing.symbol, live.companyName || listing.companyName, live.sector || listing.sector),
        source: isAlpacaQuotes ? "Alpaca live" : isPublicQuotes ? "Public.com live" : "E*TRADE live",
        quoteStatus: "LIVE",
      } as ETradeQuote);
      quotedSymbols.add(listing.symbol.toUpperCase());
      return true;
    };

    // Issue #495: ask the provider for the universe in batches. One request per
    // symbol (100 calls for NASDAQ100, each retried) exhausted the Worker
    // subrequest budget and the provider's quote rate limit, so 53 of 100 symbols
    // failed with a generic "no live quote" and the run died with 47 quotes.
    // The quote endpoint takes a symbol list: a 100-symbol screen is two
    // requests, and per-symbol calls are kept for the stragglers only.
    const batchSize = Math.max(1, cfg.acquisition.quoteBatchSize);
    if (opts.quoteDeps.fetchQuotes) {
      const requestedSymbols = limited.map((listing) => listing.symbol);
      for (let i = 0; i < requestedSymbols.length; i += batchSize) {
        // Issue #1770: an exhausted budget defers every remaining
        // chunk without issuing (or retry-delaying) another fetch.
        if (!budget.tryConsume()) {
          for (const symbol of requestedSymbols.slice(i)) {
            budgetDeferred.add(symbol.toUpperCase());
            quoteErrors.set(symbol, stockBudgetError());
          }
          break;
        }
        const chunk = requestedSymbols.slice(i, i + batchSize);
        let batchAttempts = 0;
        try {
          const batchQuotes = await withRetries(
            () => {
              batchAttempts++;
              if (batchAttempts > 1 && !budget.tryConsume()) {
                throw stockBudgetError();
              }
              return opts.quoteDeps!.fetchQuotes!(chunk);
            },
            `${quoteProviderName} batch quote`
          );
          const bySymbol = new Map(
            batchQuotes.map((quote) => [
              String(quote.symbol || "").toUpperCase(),
              quote,
            ])
          );
          for (const symbol of chunk) {
            const listing = listingsBySymbol.get(symbol.toUpperCase());
            const live = bySymbol.get(symbol.toUpperCase());
            if (!listing) continue;
            if (!live) {
              quoteErrors.set(
                symbol,
                new Error(`${quoteProviderName} batch quote omitted ${symbol}`)
              );
            } else if (!acceptQuote(listing, live)) {
              quoteErrors.set(
                symbol,
                new Error(`${quoteProviderName} returned zero-price quote for ${symbol}`)
              );
            }
          }
        } catch (err) {
          // Whole-batch failure: remember it per symbol, then let the
          // per-symbol pass produce the specific error where affordable.
          for (const symbol of chunk) quoteErrors.set(symbol, err);
        }
        // Pace batches to stay under the provider rate limits.
        if (i + batchSize < requestedSymbols.length) {
          await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
        }
      }
    }

    // Per-symbol pass: covers brokers without a batch fetcher and symbols a
    // successful batch omitted. Bounded by maxIndividualQuoteRetries so a
    // broker-wide outage cannot turn one screen into hundreds of requests.
    // Issue #1770: budget-deferred symbols are excluded here (the
    // batch leg already recorded them) and every fetch charges the
    // run budget — first attempt synchronously before launch, retries
    // on each re-invocation — so the pass stops at the budget instead
    // of issuing fetches past it.
    const missingSymbols = limited
      .map((listing) => listing.symbol)
      .filter(
        (symbol) =>
          !quotedSymbols.has(symbol.toUpperCase()) &&
          !budgetDeferred.has(symbol.toUpperCase())
      );
    const retryBudget = Math.max(0, cfg.acquisition.maxIndividualQuoteRetries);
    const retrySymbols = missingSymbols.slice(0, retryBudget);
    for (let i = 0; i < retrySymbols.length; i += CONCURRENCY) {
      if (budget.exhausted) {
        for (const symbol of retrySymbols.slice(i)) {
          budgetDeferred.add(symbol.toUpperCase());
          quoteErrors.set(symbol, stockBudgetError());
        }
        break;
      }
      const batch = retrySymbols.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map(async (symbol) => {
          if (!budget.tryConsume()) {
            budgetDeferred.add(symbol.toUpperCase());
            quoteErrors.set(symbol, stockBudgetError());
            return { symbol, live: null, deferred: true as const };
          }
          let attempts = 0;
          const live = await withRetries(
            () => {
              attempts++;
              if (attempts > 1 && !budget.tryConsume()) {
                throw stockBudgetError();
              }
              return opts.quoteDeps!.fetchQuote(symbol);
            },
            quoteProviderName,
            symbol
          );
          if (!live || !(live.lastPrice > 0)) {
            // Preserve the underlying state for diagnostics: distinguish
            // null (API returned nothing) from zero-price (empty quote).
            const detail = !live ? "null-response" : `zero-price(lastPrice=${live.lastPrice})`;
            throw new Error(`${quoteProviderName} returned no quote for ${symbol} [${detail}]`);
          }
          return { symbol, live, deferred: false as const };
        })
      );
      for (let j = 0; j < results.length; j++) {
        const r = results[j];
        if (r.status === "fulfilled" && !r.value.deferred) {
          const listing = listingsBySymbol.get(batch[j].toUpperCase());
          if (listing) acceptQuote(listing, r.value.live);
        } else if (r.status === "rejected") {
          quoteErrors.set(batch[j], r.reason);
        }
        // Fulfilled + deferred: the budget error is already recorded
        // in quoteErrors above; nothing further to do for the symbol.
      }
      // Pace batches to stay under the provider rate limits.
      if (i + CONCURRENCY < retrySymbols.length) {
        await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
      }
    }

    for (const symbol of limited.map((listing) => listing.symbol)) {
      if (quotedSymbols.has(symbol.toUpperCase())) continue;
      failed.push(symbol);
      const reason =
        quoteErrors.get(symbol) ??
        new Error(`${quoteProviderName} returned no quote for ${symbol} [null-response]`);
      const category = categorizeQuoteFailure(reason);
      failureReasons[category] = (failureReasons[category] ?? 0) + 1;
      if (failureSamples.length < 3) {
        failureSamples.push(`${symbol}: ${category} (${safeQuoteFailure(reason)})`);
      }
    }
    if (failed.length > 0) {
      structuredLog.warn("screenerPipeline.etrade_quote_failures", {
        message:
          `[screenerPipeline] ${quoteProviderName} quote failures: ${failed.length}/${limited.length}. ` +
          `Reasons: ${JSON.stringify(failureReasons)}. Samples: ${failureSamples.join("; ")}`,
        failedCount: failed.length,
        totalCount: limited.length,
        failureReasons,
        failureSamples,
      });
    }
    const reasonSummary = Object.entries(failureReasons)
      .map(([reason, count]) => `${reason}=${count}`)
      .join(", ");
    if (quotes.length === 0 && failed.length > 0) {
      // Issue #462: with zero quotes there is no screen to qualify — fail
      // honestly with the full diagnostics. (A partial set, by contrast,
      // returns qualified results below instead of failing.)
      // Issue #902/#907: if ANY auth failures occurred and no quotes were
      // returned, the root cause is auth (batch-omitted are secondary to the
      // auth failure). Throw BusinessError with FAILURE_AUTH_TOKEN_EXPIRED instead of the
      // technical "OAuth access token is missing".
      const authFailures = failureReasons["auth"] ?? 0;
      // Issue #3655: FAILURE_AUTH_TOKEN_EXPIRED is the E*TRADE OAuth
      // code — an Alpaca run with auth failures falls through to the
      // generic provider-unavailable error below, which names Alpaca.
      // Issue #3990: the same holds for a Public run — its auth
      // failure is a Public token failure, never an E*TRADE OAuth code.
      if (authFailures > 0 && !isNonEtradeQuotes) {
        const { BusinessError } = await import("../outcomes/outcomeAspects");
        throw new BusinessError("FAILURE_AUTH_TOKEN_EXPIRED", { failedCount: failed.length, authFailures });
      }
      throw new Error(
        `${quoteProviderName} unavailable: no live quotes returned (${quotes.length} of ${limited.length} symbols quoted` +
          (failed.length > 0 ? ` (failed: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""})` : "") +
          (reasonSummary ? ` (failure reasons: ${reasonSummary})` : "") +
          (failureSamples.length > 0 ? ` (diagnostics: ${failureSamples.join("; ")})` : "") +
          `). No fallback data substituted.`
      );
    }
    const partial: PartialQuoteQualification | undefined =
      failed.length > 0
        ? {
            quotedCount: quotes.length,
            requestedCount: limited.length,
            failedSymbols: failed,
            failureReasons,
            failureSamples,
          }
        : undefined;
    return {
      quotes,
      provider: quoteProviderId,
      ...(partial ? { partial } : {}),
      discovery: {
        mode: "live_quotes",
        candidateCount: symbols.length,
        listingCount: quotes.length,
        message: partial
          ? `Partial screen — qualified results: ${quoteProviderName} quoted ${quotes.length} of ${limited.length} symbols ` +
            `(${failed.length} unavailable: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""}` +
            (reasonSummary ? `; failure reasons: ${reasonSummary}` : "") +
            `). Screen ran on the quoted subset only; no fallback data substituted.`
          : `${quoteProviderName}-only live quotes; ${quotes.length} of ${limited.length} symbols quoted.`,
      },
    };
  }

  // all-listings mode. Production membership always comes from the live
  // listings directory; test fixtures are only used by explicit tests.
  const sourceCounts: Record<string, number> = {};
  let listings: NasdaqStockListing[];
  try {
    listings =
      DynamicMarketScreener.getTestListingsFixture() ??
      (await resolveAllListings(opts));
    if (!DynamicMarketScreener.getTestListingsFixture() && (!listings || listings.length === 0)) {
      const { BusinessError } = await import("../outcomes/outcomeAspects");
      throw new BusinessError("FAILURE_QUOTE_SERVICE_UNAVAILABLE", {
        reason: "The listings directory returned no symbols.",
      });
    }
  } catch (error) {
    if (
      DynamicMarketScreener.getTestListingsFixture() !== null &&
      DynamicMarketScreener.getTestListingsFixture() !== undefined
    ) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        quotes: [],
        discovery: {
          mode: "all_us_listings",
          candidateCount: 0,
          listingCount: 0,
          sourceCounts,
          message: `Dynamic all-exchange listing request failed: ${message}`,
          error: message,
        },
        error: message,
      };
    }
    // Cataloged BusinessError: the reason names the seam/route/
    // provider (D1) — surface it, never only the generic business
    // message, or the error shape stops naming the failure.
    const reason =
      error instanceof Error &&
      typeof (error as unknown as { context?: { reason?: unknown } }).context?.reason === "string"
        ? ((error as unknown as { context: { reason: string } }).context.reason)
        : undefined;
    const message = reason ?? (error instanceof Error ? error.message : String(error));
    return {
      quotes: [],
      discovery: {
        mode: "all_us_listings",
        candidateCount: 0,
        listingCount: 0,
        sourceCounts,
        message: `Dynamic all-exchange listing request failed: ${message}.`,
        error: message,
      },
      error: message,
    };
  }

  for (const listing of listings)
    sourceCounts[listing.exchange] = (sourceCounts[listing.exchange] || 0) + 1;
  sourceCounts.uniqueListings = listings.length;
  // Issue #4439: the same exchange-scope predicate as the live-quote
  // modes, via the shared helper. The empty-selection fallback below
  // is this branch's pre-existing behaviour, unchanged by this slice.
  let selectedListings = applyExchangeScope(listings, opts.exchange);
  // This non-E*TRADE discovery view displays the listings feed's last sale as
  // its price. Keep symbol-only rows for universe resolution elsewhere, but do
  // not render a made-up zero-price quote in this view.
  selectedListings = selectedListings.filter(
    (listing) => typeof listing.lastPrice === "number" && listing.lastPrice > 0
  );
  if (
    selectedListings.length === 0 &&
    !DynamicMarketScreener.getTestListingsFixture()
  ) {
    selectedListings = listings;
  }
  sourceCounts.selectedListings = selectedListings.length;
  if (selectedListings.length === 0) {
    // Valid empty result (not a failure): screenLive returns the discovery
    // message with an empty screen. No top-level error set.
    const message =
      listings.length === 0
        ? "Dynamic all-exchange listing request returned no rows from Nasdaq, NYSE, or AMEX."
        : `No dynamic listings were returned for ${opts.exchange}; ${listings.length.toLocaleString()} rows were loaded across all exchanges.`;
    return {
      quotes: [],
      discovery: {
        mode: "all_us_listings",
        candidateCount: 0,
        listingCount: 0,
        sourceCounts,
        message,
      },
    };
  }

  const quotes: ETradeQuote[] = selectedListings.map((listing) => {
    const listingPrice = listing.lastPrice!; // selectedListings excludes missing last-sale values above
    const sector =
      listing.sector ||
      inferSectorFromCompanyName(listing.companyName);
    return {
      symbol: listing.symbol,
      companyName: listing.companyName,
      listingExchange: listing.exchange.toUpperCase(),
      lastPrice: listingPrice,
      price: listingPrice,
      change: listing.change,
      changePercent: listing.changePercent,
      bid: 0,
      ask: 0,
      volume: 0,
      open: 0,
      high: 0,
      low: 0,
      marketCap: listing.marketCap,
      week52High: 0,
      week52Low: 0,
      sector,
      quoteStatus: "AS_OF_UNKNOWN",
      source: "Nasdaq all-exchange stock listings (source quote time unavailable)",
      timestamp: "",
    };
  });

  const { listingProvenanceLabel } = await import("../services/nasdaqListings");
  const message = `Loaded ${listings.length.toLocaleString()} listings; ${selectedListings.length.toLocaleString()} are in the selected exchange scope. Applied the remaining supported filters. Source quote timestamps are unavailable. ${listingProvenanceLabel(listings)}.`;

  return {
    quotes,
    discovery: {
      mode: "all_us_listings",
      candidateCount: selectedListings.length,
      listingCount: quotes.length,
      sourceCounts,
      message,
    },
  };
}

// ---------------------------------------------------------------------------
// Screening — shared by both triggers.
// ---------------------------------------------------------------------------

export function screenUniverse(
  screener: DynamicMarketScreener,
  acquired: AcquiredUniverse,
  filter: StockScreenerFilter = {}
): StockScreenResult {
  return screener.screenWithQuotes(acquired.quotes, filter, false);
}

// ---------------------------------------------------------------------------
// Result shaping — single implementations, used by every consumer.
// ---------------------------------------------------------------------------

/**
 * Map one quote (+ optional screened fields) to the serializable shape.
 * The ONLY place this mapping lives.
 */
export function toScannedStock(
  quote: Pick<
    ETradeQuote,
    | "symbol"
    | "companyName"
    | "lastPrice"
    | "changePercent"
    | "source"
    | "open"
    | "high"
    | "low"
    | "week52High"
    | "week52Low"
    | "peRatio"
    | "volume"
    | "averageVolume"
    | "sector"
  >,
  screened?: Pick<ScreenedStockItem, "signal" | "momentumScore" | "rsi14"> | null
): ScannedStock {
  const ind = computeScreeningIndicators({
    lastPrice: quote.lastPrice || 0,
    changePercent: quote.changePercent || 0,
    open: quote.open || 0,
    high: quote.high || 0,
    low: quote.low || 0,
    week52High: quote.week52High || 0,
    week52Low: quote.week52Low || 0,
    peRatio: quote.peRatio,
    volume: quote.volume || 0,
    averageVolume: quote.averageVolume,
  });
  return {
    symbol: quote.symbol,
    companyName: quote.companyName || quote.symbol,
    signal: screened?.signal || "unknown",
    momentumScore: screened?.momentumScore ?? 0,
    lastPrice: quote.lastPrice || 0,
    changePercent: quote.changePercent || 0,
    rsi14: screened?.rsi14 ?? null,
    source: quote.source || "unknown",
    indicators: {
      // #3932: sentiment is sourced, attached by
      // attachPersistedSentiment — the row builder carries no
      // sourced value (null = no persisted coverage, a gap).
      // The price-derived label rides as dayAction.
      sentiment: null,
      dayAction: ind.dayAction,
      sentimentSource: null,
      directional: ind.directional,
      rangeZone: ind.rangeZone,
      valueZone: ind.valueZone,
      screenScore: ind.screenScore,
      intradayPosition: ind.intradayPosition,
      rangePosition: ind.rangePosition,
      summary: ind.summary,
    },
    // Issue #266: default grades; attachFactorGrades() replaces with the
    // universe-relative computation.
    factorGrades: EMPTY_GRADES,
    // Issue #269: default technicals; attachTechnicals() fills from Yahoo.
    technicals: EMPTY_TECHNICALS,
    peRatio: quote.peRatio ?? null,
    sector: resolveStockSector(quote.symbol, quote.companyName, quote.sector),
  };
}

/** Empty technicals — Yahoo history unavailable or not yet fetched. */
export const EMPTY_TECHNICALS: StockTechnicals = {
  rsi14: null,
  macdLine: null,
  macdSignalLine: null,
  macdHistogram: null,
  macdSignal: null,
  atr14: null,
  gapPercent: null,
  gapDirection: null,
  historyBars: 0,
  historySource: null,
};

/**
 * Attach Yahoo technicals (issue #269). Returns new objects; input unmutated.
 * Symbols missing from the map keep EMPTY_TECHNICALS (honest, not zeroed).
 */
export function attachTechnicals(
  stocks: ScannedStock[],
  technicalsBySymbol: Map<string, YahooTechnicals>
): ScannedStock[] {
  return stocks.map((s) => {
    const t = technicalsBySymbol.get(s.symbol);
    if (!t) return s;
    return {
      ...s,
      // Real RSI from Yahoo history supersedes the (usually null) snapshot RSI.
      rsi14: t.rsi14 ?? s.rsi14,
      technicals: {
        rsi14: t.rsi14,
        macdLine: t.macdLine,
        macdSignalLine: t.macdSignalLine,
        macdHistogram: t.macdHistogram,
        macdSignal: t.macdSignal,
        atr14: t.atr14,
        gapPercent: t.gapPercent,
        gapDirection: t.gapDirection,
        historyBars: t.barsUsed,
        historySource: t.source,
      },
    };
  });
}

/**
 * #3932 — attach persisted news sentiment to screener rows.
 * Returns new objects; input unmutated. A symbol the persisted
 * copy carries WITH a label gets the sourced label + the
 * source label; a symbol the copy does not carry, or whose row
 * was fetched but never assessed (label null), keeps
 * indicators.sentiment null — a named gap the UX renders "—",
 * never the price-derived day action. The day action is
 * untouched (it rides alongside under its own name).
 */
export function attachPersistedSentiment(
  stocks: ScannedStock[],
  sentimentBySymbol: ReadonlyMap<string, FeedSentimentRow>,
  sourceLabel: string | null,
): ScannedStock[] {
  return stocks.map((s) => {
    const row = sentimentBySymbol.get(s.symbol.toUpperCase());
    if (!row || row.sentiment.label === null) return s;
    return {
      ...s,
      indicators: {
        ...s.indicators,
        sentiment: row.sentiment.label,
        sentimentSource: sourceLabel,
      },
    };
  });
}

/**
 * Attach SA-style factor grades (issue #266), computed percentile-relative
 * across the given universe. Returns new objects; input is not mutated.
 */
export function attachFactorGrades(stocks: ScannedStock[]): ScannedStock[] {
  const gradeable: GradeableStock[] = stocks.map((s) => ({
    symbol: s.symbol,
    sector: s.sector,
    peRatio: s.peRatio ?? null,
    rangePosition: s.indicators.rangePosition,
    changePercent: s.changePercent,
    intradayPosition: s.indicators.intradayPosition,
    screenScore: s.indicators.screenScore,
  }));
  const grades = computeFactorGrades(gradeable);
  return stocks.map((s) => ({
    ...s,
    factorGrades: grades.get(s.symbol) ?? EMPTY_GRADES,
  }));
}

/** Map one screened stock to the opportunity shape. The ONLY place. */
export function toOpportunityStock(s: ScreenedStockItem): OpportunityStock {
  const scanned = toScannedStock(
    {
      symbol: s.symbol,
      companyName: s.companyName,
      lastPrice: s.lastPrice,
      changePercent: s.changePercent,
      source: (s as any).source,
      open: (s as any).open ?? 0,
      high: (s as any).high ?? 0,
      low: (s as any).low ?? 0,
      week52High: (s as any).week52High ?? 0,
      week52Low: (s as any).week52Low ?? 0,
      peRatio: (s as any).peRatio,
      volume: (s as any).volume ?? 0,
      averageVolume: (s as any).averageVolume,
      sector: (s as any).sector,
    },
    s
  );
  return {
    symbol: scanned.symbol,
    companyName: scanned.companyName,
    signal: scanned.signal,
    momentumScore: scanned.momentumScore,
    lastPrice: scanned.lastPrice,
    changePercent: scanned.changePercent,
    indicators: scanned.indicators,
    factorGrades: scanned.factorGrades,
    technicals: scanned.technicals,
  };
}

/**
 * Standout filter — the ONLY place this predicate lives.
 * (OVERSOLD_BOUNCE / BULLISH_MOMENTUM / momentumScore >= 60, top N.)
 */
export function selectStandouts(
  stocks: ScreenedStockItem[],
  maxItems = 5
): ScreenedStockItem[] {
  return stocks
    .filter(
      (s) =>
        s.signal === "OVERSOLD_BOUNCE" ||
        s.signal === "BULLISH_MOMENTUM" ||
        s.momentumScore >= 60
    )
    .slice(0, maxItems);
}

/**
 * Full scanned set: every acquired quote, enriched with screened fields
 * where the symbol survived filtering. Backs the panel's "all scanned"
 * table (#253).
 */
export function buildAllStocks(
  quotes: ETradeQuote[],
  screened: ScreenedStockItem[]
): ScannedStock[] {
  const screenedBySymbol = new Map(screened.map((s) => [s.symbol, s]));
  return quotes.map((q) => toScannedStock(q, screenedBySymbol.get(q.symbol) ?? null));
}
