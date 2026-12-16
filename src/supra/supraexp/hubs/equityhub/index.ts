/**
 * EquityHub — equity research surfaces (renamed from StockHub in structure/naming; existing routes/labels migrate later, not renamed yet).
 * Outside code imports SupraExp only through the @supra/exp barrel.
 */
export const SUPRAEXP_HUBS_EQUITYHUB = [] as const;

/** Equity naming over existing registered surfaces; routes/labels migrate later. */
export const EQUITYHUB_SURFACES = [
  { equityName: "equityhub", registryId: "stock-hub", folder: "hubs/equityhub" },
  { equityName: "equityhub/new-screen", registryId: "new-screen", folder: "hubs/equityhub/new-screen" },
  { equityName: "equityhub/run-report", registryId: "stock-hub", folder: "hubs/equityhub/run-report" },
  { equityName: "equityhub/presets", registryId: "stock-hub", folder: "hubs/equityhub/presets" },
  { equityName: "equityhub/patterns", registryId: "stock-hub", folder: "hubs/equityhub/patterns" },
  { equityName: "equityhub/opportunity-hunt", registryId: "stock-hub", folder: "hubs/equityhub/opportunity-hunt" },
  { equityName: "equityhub/research", registryId: "stock-hub", folder: "hubs/equityhub/research" },
] as const;
export type EquityHubSurface = (typeof EQUITYHUB_SURFACES)[number];
