/**
 * SupraDoc storage entry (@supra/doc/storage) — #7800 singularity.
 *
 * Report storage, indexing and storage configuration live in the
 * SupraDoc home (adapters/ + ports/ + config/ + core/); this entry is
 * the one import surface for outside consumers, mirroring the
 * @supra/doc/publish precedent: the storage adapters compose corpus,
 * scheduling and data services, so barrel consumers (generate
 * pipeline, doors, client) must stay cycle-free and server-graph-free.
 * No report storage implementation lives in src/services, src/data
 * or src/config any more — the census pin
 * tests/supradoc_singularity_7800.test.ts enforces that.
 */
export * from "./config/reportBodyStore";
export * from "./config/reportGeneratorModes";
export * from "./ports/canonicalReportPorts";
export * from "./ports/canonicalReportStorePorts";
export * from "./adapters/reportBodyStore";
export * from "./adapters/reportBlobStore";
export * from "./adapters/reportAiSearchIndex";
export * from "./adapters/reportSemanticIndex";
export * from "./adapters/parentScreenReportStore";
export * from "./adapters/createCanonicalReportStorePorts";
export * from "./adapters/doSqliteCanonicalReportStoreAdapter";
export * from "./adapters/inMemoryCanonicalReportStoreAdapters";
export * from "./core/canonicalReportLeg";
export * from "./core/reportTimestamp";
export * from "./core/stockReportFormatStatus";
