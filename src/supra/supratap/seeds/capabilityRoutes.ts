/**
 * Issue #7523 — the capability-route seed file: the ONE canonical list
 * of the five capability routes (owner correction, comment 6358714200
 * on #1116) — the routes the current stock/options screeners actually
 * run.
 *
 * This file is the seed source (supratap-SW-1): the SupraFlo seeding job
 * reads these rows and writes them into D1 (agent_data_provider_routes)
 * idempotently. No route for `news`: nothing serves it yet, and
 * resolution fails explicitly rather than inventing an assignment.
 *
 * Moved verbatim from `src/data/providerConfigPorts.ts` (#7523):
 * the canonical definition lives here now; that module re-exports
 * it so existing importers keep resolving to the same symbols.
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
