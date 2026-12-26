/**
 * EquityHub — the new stock screener surface (#7838) at its own
 * distinct `?tab=equity-hub` address (owner correction
 * 2026-12-18; equity-hub redirects here, no legacy resurrection). The
 * composed component is src/client/EquityHub.tsx; its tabs/sections
 * are composed from composition/equityHubComposition.ts (114-row
 * inventory accounting). Outside code imports SupraExp only through
 * the @supra/exp barrel.
 */
export const SUPRAEXP_HUBS_EQUITYHUB = [] as const;

/** EquityHub surfaces over the canonical equity-hub address. */
export const EQUITYHUB_SURFACES = [
  { equityName: "equityhub", registryId: "equity-hub", folder: "hubs/equityhub" },
  { equityName: "equityhub/stocks", registryId: "equity-hub", folder: "hubs/equityhub/run-report" },
  { equityName: "equityhub/new-screen", registryId: "new-screen", folder: "hubs/equityhub/new-screen" },
  { equityName: "equityhub/run-report", registryId: "equity-hub", folder: "hubs/equityhub/run-report" },
  { equityName: "equityhub/presets", registryId: "equity-hub", folder: "hubs/equityhub/presets" },
  { equityName: "equityhub/patterns", registryId: "equity-hub", folder: "hubs/equityhub/patterns" },
  { equityName: "equityhub/opportunity-hunt", registryId: "equity-hub", folder: "hubs/equityhub/opportunity-hunt" },
  { equityName: "equityhub/research", registryId: "equity-hub", folder: "hubs/equityhub/research" },
  { equityName: "equityhub/fluent", registryId: "stock-screener-v2", folder: "hubs/equityhub/fluent" },
] as const;
export type EquityHubSurface = (typeof EQUITYHUB_SURFACES)[number];

export * from "./new-screen";
export * from "./run-report";
export * from "./fluent";
