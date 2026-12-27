// superseded-by: src/supra/suprareg/core/capabilityRoutes.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #7654 — capability routes are SupraReg registry bindings
 * (moved from the SupraTap seed file, #7523): the ONE canonical
 * list of the five capability routes the stock/options screeners
 * run. The seeding mechanism (SupraReg) smart-seeds them
 * into agent_data_provider_routes; SupraFlo executes. No route
 * for `news`: nothing serves it yet, resolution fails explicitly.
 */
import type {
  CapabilityRouteInput,
} from "../../../data/providerConfigPorts";

export const DEFAULT_CAPABILITY_ROUTES: readonly CapabilityRouteInput[] = [
  { capability: "screenUniverse", primaryProviderId: "nasdaq", gapFillProviderId: null, minTier: "freemium" },
  { capability: "historicalBars", primaryProviderId: "yahoo", gapFillProviderId: null, minTier: "freemium" },
  { capability: "quotes", primaryProviderId: "alpaca", gapFillProviderId: "etrade", minTier: "freemium" },
  { capability: "optionsChains", primaryProviderId: "alpaca", gapFillProviderId: "etrade", minTier: "freemium" },
  { capability: "fundamentals", primaryProviderId: "yahoo", gapFillProviderId: null, minTier: "freemium" },
];
