/**
 * EquityHub — the equity screener surface (#7838). EquityHub replaces
 * EquityHub at the canonical `stock-hub` address (rename in place, no
 * alias/redirect; the `stock-screener-v2` pilot id is retired). The
 * composed component is src/client/EquityHub.tsx; its tabs/sections
 * are composed from composition/equityHubComposition.ts (114-row
 * inventory accounting). Outside code imports SupraExp only through
 * the @supra/exp barrel.
 */
export const SUPRAEXP_HUBS_EQUITYHUB = [] as const;

/** EquityHub surfaces over the canonical stock-hub address. */
export const EQUITYHUB_SURFACES = [
  { equityName: "equityhub", registryId: "stock-hub", folder: "hubs/equityhub" },
  { equityName: "equityhub/stocks", registryId: "stock-hub", folder: "hubs/equityhub/run-report" },
  { equityName: "equityhub/new-screen", registryId: "new-screen", folder: "hubs/equityhub/new-screen" },
  { equityName: "equityhub/run-report", registryId: "stock-hub", folder: "hubs/equityhub/run-report" },
  { equityName: "equityhub/presets", registryId: "stock-hub", folder: "hubs/equityhub/presets" },
  { equityName: "equityhub/patterns", registryId: "stock-hub", folder: "hubs/equityhub/patterns" },
  { equityName: "equityhub/opportunity-hunt", registryId: "stock-hub", folder: "hubs/equityhub/opportunity-hunt" },
  { equityName: "equityhub/research", registryId: "stock-hub", folder: "hubs/equityhub/research" },
] as const;
export type EquityHubSurface = (typeof EQUITYHUB_SURFACES)[number];

export * from "./new-screen";
export * from "./run-report";
