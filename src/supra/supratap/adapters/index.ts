/**
 * SupraTap adapters — structural boundary completed by issue #7631.
 * Existing SupraTap code converges here; nothing moves in this slice.
 * Outside code imports SupraTap only through the @supra/tap barrel.
 */
export const SUPRATAP_ADAPTERS = [] as const;
export * from "./d1EnrichmentAdapter";

export * from "./providers/wikipedia/indexHtmlFetcher";
export * from "./providers/nasdaq/nasdaqListings";
