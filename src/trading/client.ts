/**
 * Issue #8328 — the browser-safe public surface of src/trading/.
 *
 * src/trading/index.ts is the SERVER barrel: it registers broker
 * platforms and re-exports the data-provider store, whose D1 adapter
 * imports the transaction aspect (node:async_hooks, constructed at
 * module top level). A client value-import of that barrel therefore
 * dragged node:async_hooks into the browser bundle; vite externalized
 * it to an empty stub and the app blanked at import time
 * (`AsyncLocalStorage is not a constructor`, owner-reported 2026-12-23).
 *
 * This entry exports ONLY browser-safe vocabulary, presentation,
 * contract and pure-data modules, plus type-only re-exports (erased at
 * runtime). Client code imports trading capabilities from here, never
 * from the server barrel. The trading boundary (#290) has exactly two
 * public surfaces: index.ts (server) and this file (browser), enforced
 * by tests/trading-boundary.test.ts; the client value-import graph is
 * pinned node:-free by tests/client_graph_no_node_8328.test.ts.
 */
export * from "./brokerCatalog";
export * from "./brokerPanels";
export * from "./brokerPresentation";
export * from "./accountBindings";
export * from "@supra/tap/client"; // provider contract home: SupraTap
export * from "./screeningDescriptors";
export * from "./indexMembershipConfig";
export * from "../supra/suprares/seeds/setups"; // #7955 setups derive from SupraRes pattern seeds
export * from "./options/strategies/directionTags";
export * from "./options/flows/types";
export * from "./options/flows/flowDisplay";
export {
  marketScreenScheduleCriteriaSchema,
  optionsAnalysisScheduleCriteriaSchema,
  strategyDiscoveryScheduleCriteriaSchema,
} from "./screeningSchemas";
export { contractKey, toLeg } from "./options/strategies/legs";
export {
  NO_VIEW_DEFAULT_MIN_PROBABILITY_OF_PROFIT,
  reviseCandidate,
} from "./options/strategyEngine";

export type {
  ExpectedIvDirection,
  OptionStrategyType,
  OptionThesis,
  StrategyCandidate,
  StrategyLeg,
  StrategyRecommendationResult,
} from "./options/strategyEngine";
export type { StrategyEvaluation } from "./options/strategies/types";
export type {
  OpportunityRow,
  OpportunityScanResult,
  ScanMatrixCell,
  ScanMatrixCellBest,
  ScanMatrixRow,
  ScanMode,
  ScanTargetSource,
  ScanTypeRollup,
} from "./options/opportunityScanner";
export type { StrategyProfile, StrategyProfileSpec } from "./options/strategyProfile";
export type { UnifiedOptionsRequest } from "./options/unifiedOptionsService";
export type { TradeAssetClass } from "./interfaces";
export type {
  DiscoveryConstraintSet,
  DiscoveryInputModel,
  DiscoveryRunStatus,
  DiscoveryRunSummary,
  DiscoverySymbolOutcome,
  DiscoveryTargetDerivation,
  StoredDiscoveryRun,
} from "../data/discoveryRunPorts";
export type { ScanRunDiff, ScanRunSummary, StoredScanRun } from "../data/scanRunPorts";
