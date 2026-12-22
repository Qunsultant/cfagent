/**
 * SupraDoc adapters — storage/index adapters live here (#7800):
 * report body/blob stores, semantic + AI-search indexing, canonical
 * report store adapters. Outside code imports them only through
 * @supra/doc/storage (cycle-free entry, publish precedent); this
 * index names the adapter set for the home's own composition.
 */
export const SUPRADOC_ADAPTERS = [
  "writer",
  "fetch",
  "serve",
  "documentPublish",
  "discoveryReportPublish",
  "reportBodyStore",
  "reportBlobStore",
  "reportAiSearchIndex",
  "reportSemanticIndex",
  "parentScreenReportStore",
  "createCanonicalReportStorePorts",
  "doSqliteCanonicalReportStoreAdapter",
  "inMemoryCanonicalReportStoreAdapters",
] as const;
