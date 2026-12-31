/**
 * Pluggable Trading Capability Microservice
 *
 * Implements:
 * - Strategy + Abstract Factory + Registry patterns for broker platforms.
 * - Dynamic Market Screener.
 * - Trading Micro-Agent with HITL safety and W3C DID stamping.
 *
 * BOUNDARY (issue #290): this module is the SOLE public import surface of
 * src/trading/. Every module outside src/trading/ must import trading
 * capabilities only through this index. Importing a deeper trading path
 * (e.g. "../trading/options/scanRunStore") from outside src/trading/ is a
 * defect — enforced by tests/trading-boundary.test.ts.
 */

import { TradingPlatformRegistry } from "./registry";
import { ETradeTradingPlatform } from "./etrade/platform";
import { AlpacaTradingPlatform } from "./alpaca/platform";
import { PublicTradingPlatform } from "./public/platform";
import { TastytradeTradingPlatform } from "@supra/exe";
import { assertBrokerCatalogComplete } from "./brokerCatalog";

// Register default pluggable platforms (unchanged)
TradingPlatformRegistry.register(
  "etrade",
  (env, orm, userLogin, overrideEnv, storage) =>
    new ETradeTradingPlatform(env, orm, userLogin, overrideEnv, undefined, storage),
);
// Issue #3272: the selection must reach the adapter, or `paper` can never be
// chosen for Alpaca and the hub switch stays E*TRADE-only.
TradingPlatformRegistry.register(
  "alpaca",
  (env, orm, userLogin, overrideEnv) => new AlpacaTradingPlatform(env, orm, userLogin, overrideEnv),
);
// Issue #3990: Public as a live-only broker. Paper mode is refused at
// the platform seam; the canonical mode still drives its status contract.
TradingPlatformRegistry.register(
  "public",
  (env, orm, userLogin, overrideEnv) => new PublicTradingPlatform(env, orm, userLogin, overrideEnv),
);
TradingPlatformRegistry.register(
  "tastytrade",
  (env, orm, userLogin, overrideEnv) =>
    new TastytradeTradingPlatform(env, orm, userLogin, overrideEnv),
);

// Issue #3232 (program #3216): every registered platform id must be a broker
// in the catalog.
// Registering a broker without a catalog entry fails HERE, at import time,
// instead of surfacing later as an unlabeled or mis-vocabulated platform.
assertBrokerCatalogComplete(TradingPlatformRegistry.getRegisteredPlatforms() as string[]);

// --- boundary surface (pre-existing) ---
export * from "./interfaces";
export * from "./registry";
// Issue #3812: percent bracket exits — the one deterministic conversion
// from "+4% / -2%" to absolute leg prices (public trading surface).
export * from "./bracketPercent";
// Issue #3888: the externalized trading limits every engine, the limits
// route, the trading_limits tool and the copilot's answers resolve.
export * from "./limits";
// Issue #3883/#3886: the neutral cancel vocabulary — order classes, status
// classification and the mapping from a broker row onto a cancel target.
export * from "./cancelFilters";
// Issue #3887: the base-breakout continuation ladder — detection, plan and
// the state machine that places rung N+1 only after a continuation step.
export * from "./baseBreakout";
// Issue #3892: the declarative advanced/complex order-type registry, the named
// option-strategy builders and the collateral/protective-exit validators.
export * from "./advancedOrders";
// Issue #4656: the canonical time-in-force vocabulary shared by the routes and
// the platform seams (see src/trading/timeInForce.ts).
export * from "./timeInForce";
export * from "./brokerCatalog";
export * from "./accountBindings";
export * from "./brokerPanels";
// Issue #3417: what a broker is CALLED, beside what it can do. The worker and
// the client both read it, so no surface has to invent a name.
export * from "./brokerPresentation";
// Issue #5131: the one resolution of which broker a channel surface (voice,
// NLQ, Slack) names and executes on — the label and the execution come from
// the same value, so they cannot disagree.
export * from "./channelBroker";
export * from "./optionChainSource";
export * from "./stockQuoteSource";
export * from "./neutralMarketScreener";
export * from "./portfolioRiskSource";
export * from "./screeningProvider";
export * from "./dataProviders";
export * from "./screener";
export * from "./agent";
export * from "./etrade/client";
export * from "./etrade/platform";
export * from "./alpaca/platform";
export * from "./public/platform";
export * from "./tastytrade/platform";
export * from "./tastytrade/credentials";
export * from "./alpaca/fillLots";
export { formatOccSymbol, parseOccSymbol, type OccContract } from "@supra/tap/brokers/alpaca"; // #8043 SupraTap home
// Issue #3351: the sign-in surface. Exported through the boundary so route
// handlers never import a trading-internal path (issue #290).
export * from "./alpaca/credentials";
export * from "./alpaca/credentialStore";
export * from "./alpaca/credentialResolution";
export * from "./alpaca/signIn";
export * from "./optionsScreener";

// --- boundary surface (#290): every capability external code used via deep paths ---
// Issue #1317: the deleted Yahoo data-source module's helpers moved
// into screenerPipeline.ts. Issue #1331: the yahooHistory runtime
// is deleted — its pure technicals moved into technicals.ts and its
// consumers fetch through the platform historicalBars route via
// platformHistory.ts.
export * from "./technicals";
export * from "./platformHistory";
// Issue #3536: the pipeline enrich stage computes the snapshot
// screening indicators over persisted feed datasets — the
// capability joins the boundary surface by name (a star export
// would collide on this module's generic type names).
export {
  computeScreeningIndicators,
  type QuoteSnapshot,
  type ScreeningIndicators,
} from "./screeningIndicators";
export * from "./universes";
export * from "./screenerConfig";
export * from "./screenerPipeline";
// Issue #5824 (#4437 slice 3a): the screener analyze application
// grades factors through computeFactorGrades — the capability
// joins the boundary surface by name, so the analyze family
// reads it through the index instead of a trading-internal path.
export { computeFactorGrades, type FactorGrades, type GradeableStock } from "./factorGrades";
export * from "./indexMembership";
export * from "./screeningSchemas";
// Issue #2583: the options report scope resolver joins the trading surface.
export * from "./optionsReportScope";
// Issue #7800: the options report matrix builders join the boundary
// surface — the SupraDoc renderers read them through this index,
// never a trading-internal path (issue #290).
export * from "./optionsReportMatrix";
export * from "../supra/suprares/seeds/setups"; // #7955 setups derive from SupraRes pattern seeds
export * from "./researchReportData";
export * from "./discoveryReportData";
// Issue 6403: the Opportunity Hunt report PDF (same output as the panel).
export * from "./options";
export * from "./options/flows";
export * from "./options/flows/types";
export * from "./options/strategyEngine";
export * from "./options/strategyProfile";
export * from "./options/strategyProfileStore";
export {
  SCAN_RUN_MAX_ROWS,
  SCAN_RUN_RETENTION_DAYS,
  diffScanRuns,
  normalizeScanRunBroker,
  normalizeScanRunLinkage,
  resolveScanBackfillLinkage,
  scanRunRetentionCutoff,
  summarizeScanRun,
  visibleToCaller,
  D1ScanRunStore,
  InMemoryScanRunStore,
  createD1ScanRunDb,
  type ScanMatrixRowShape,
  type ScanRunBroker,
  type ScanRunDiff,
  type ScanRunStore,
  type ScanRunStoreOptions,
  type ScanRunSummary,
  type ScanSqlExecutor,
  type StoredScanRun,
} from "./options/scanRunStore";
export * from "./options/discoveryRunStore";
export * from "./options/discoveryDerivation";
export * from "./options/ivHistoryStore";
export * from "./options/discoverySignals";
export * from "./options/discoveryInference";
export * from "./options/discoveryExpression";
export * from "./options/discoverySetupStore";
export * from "./options/discoveryAlertStore";
export * from "./options/discoveryDelta";
export * from "./options/ivCollector";
export * from "./options/optionsDataAgent";
export * from "./options/panelFetchDteBands";
export * from "./options/opportunityScanner";
export * from "./options/unifiedOptionsService";
export * from "./options/calibratedOptionChains";
export * from "./options/syntheticChains";
export * from "./options/llmComparison";
export * from "./options/recommendationAgent";
export * from "./options/strategyRiskAgent";
export * from "./options/strategies";
export * from "./options/strategies/ledger";
export * from "./email/agent";
export * from "./slack/agent";
export * from "./voice/agent";
export * from "./voice/stockCopilotVoiceActivation";
export * from "./channels/intake";
export * from "./channels/approval";
export * from "./channels/signedLinks";

// Disambiguation (#290): MAX_SCAN_SYMBOLS exists in both ./optionsScreener
// (screener config) and ./options/opportunityScanner (options config) with
// different values. External code used the options value, so an explicit
// named export — which always wins over `export *` — pins that binding.
export { MAX_SCAN_SYMBOLS } from "./options/opportunityScanner";
// Disambiguation (#4270): toLeg lives in ./options/strategies/legs, which
// the barrel does NOT star-export — a star export would make `contractKey`
// ambiguous, because ./options/strategyEngine already re-exports the same
// `contractKey` from legs. A named export joins the surface without that
// collision, the same pattern as MAX_SCAN_SYMBOLS above.
export { toLeg } from "./options/strategies/legs";
export * from "../supra/supratap/adapters/brokers/etrade/quoteTrace";
export * from "./quotePolicies";
