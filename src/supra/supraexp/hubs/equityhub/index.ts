/**
 * EquityHub — the new stock screener surface (#7838) at its own
 * distinct `?tab=stock-screener-v2` address (owner correction
 * 2026-12-18; stock-hub redirects here, no legacy resurrection). The
 * composed component is src/client/EquityHub.tsx; its tabs/sections
 * are composed from composition/equityHubComposition.ts (114-row
 * inventory accounting). Outside code imports SupraExp only through
 * the @supra/exp barrel.
 */
export const SUPRAEXP_HUBS_EQUITYHUB = [] as const;

/** EquityHub surfaces over the canonical stock-screener-v2 address. */
export const EQUITYHUB_SURFACES = [
  { equityName: "equityhub", registryId: "stock-screener-v2", folder: "hubs/equityhub" },
  { equityName: "equityhub/stocks", registryId: "stock-screener-v2", folder: "hubs/equityhub/run-report" },
  { equityName: "equityhub/new-screen", registryId: "new-screen", folder: "hubs/equityhub/new-screen" },
  { equityName: "equityhub/run-report", registryId: "stock-screener-v2", folder: "hubs/equityhub/run-report" },
  { equityName: "equityhub/presets", registryId: "stock-screener-v2", folder: "hubs/equityhub/presets" },
  { equityName: "equityhub/patterns", registryId: "stock-screener-v2", folder: "hubs/equityhub/patterns" },
  { equityName: "equityhub/opportunity-hunt", registryId: "stock-screener-v2", folder: "hubs/equityhub/opportunity-hunt" },
  { equityName: "equityhub/research", registryId: "stock-screener-v2", folder: "hubs/equityhub/research" },
  { equityName: "equityhub/fluent", registryId: "stock-screener-v2", folder: "hubs/equityhub/fluent" },
] as const;
export type EquityHubSurface = (typeof EQUITYHUB_SURFACES)[number];

export * from "./new-screen";
export * from "./run-report";
export * from "./fluent";
