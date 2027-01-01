/**
 * superseded-by: src/supra/supratap/core/indexListJob.ts
 * and the provider adapters under src/supra/supratap/adapters/;
 * zero consumers remain (all migrated in the same PR that
 * archived this delegate shim). Kept for history, never imported.
 * Delegate remainder (#8045): job skeleton in
 * src/supra/supratap/core/indexListJob.ts, Wikipedia fetcher in
 * adapters/providers/wikipedia/, iShares holdings fetcher in
 * adapters/providers/ishares/ (#8040). Re-exported here for
 * existing importers; no logic remains in this file.
 */
export {
  INDEX_REFRESH_INDICES,
  createIndexListRefreshExecutor,
  executeIndexListRefreshJob,
  expandIndexGroup,
  indicesForRefreshOperation,
  type IndexListJobResult,
  type IndexRefreshOperation,
} from "../../../src/supra/supratap/core/indexListJob";
export {
  ETF_EXCLUDE_SYMBOLS,
  WIKIPEDIA_INDEX_USER_AGENT,
  buildCuratedWikipediaFallbackHtml,
  fetchWikipediaIndexHtml,
} from "../../../src/supra/supratap/adapters/providers/wikipedia/indexHtmlFetcher";
export * from "../../../src/supra/supratap/adapters/providers/ishares/holdingsCsvFetcher";
