// DEPRECATED (#7665 slice B): superseded by src/supra/supratap/core/indexListJob.ts and src/supra/supratap/adapters/providers/wikipedia/indexHtmlFetcher.ts — delegate remainder archived path-mirrored; every importer repointed to the @supra/tap barrel, zero callers remain. Archive copy, do not import.
// superseded-by: src/supra/supratap/core/indexListJob.ts
/**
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
} from "../supra/supratap/core/indexListJob";
export {
  ETF_EXCLUDE_SYMBOLS,
  WIKIPEDIA_INDEX_USER_AGENT,
  buildCuratedWikipediaFallbackHtml,
  fetchWikipediaIndexHtml,
} from "../supra/supratap/adapters/providers/wikipedia/indexHtmlFetcher";
export * from "../supra/supratap/adapters/providers/ishares/holdingsCsvFetcher";
