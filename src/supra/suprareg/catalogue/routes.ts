/** Issue #7743 — capability routes: one primary + optional gap-fill. Alpaca paper primary incl. optionsChains (owner 2026-12-14). */
export interface CapabilityRoute {
  capability: string;
  primaryProviderId: string;
  gapFillProviderId: string | null;
}

export const CAPABILITY_ROUTES: readonly CapabilityRoute[] = [
  { capability: "quotes", primaryProviderId: "alpaca", gapFillProviderId: "etrade" },
  { capability: "optionsChains", primaryProviderId: "alpaca", gapFillProviderId: "etrade" },
  { capability: "screenUniverse", primaryProviderId: "nasdaq", gapFillProviderId: "ishares" },
  { capability: "listings", primaryProviderId: "nasdaq", gapFillProviderId: null },
  { capability: "holdings", primaryProviderId: "ishares", gapFillProviderId: null },
  { capability: "historicalBars", primaryProviderId: "yahoo", gapFillProviderId: "alpaca" },
  { capability: "fundamentals", primaryProviderId: "yahoo", gapFillProviderId: null },
  { capability: "technicals", primaryProviderId: "yahoo", gapFillProviderId: null },
  { capability: "sentiment", primaryProviderId: "yahoo", gapFillProviderId: null },
  { capability: "news", primaryProviderId: "yahoo", gapFillProviderId: null },
];

export function capabilityRoute(capability: string): CapabilityRoute | null {
  return CAPABILITY_ROUTES.find((r) => r.capability === capability) ?? null;
}
