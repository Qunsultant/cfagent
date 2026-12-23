/** @deprecated Archived path-mirrored per gitops §22 (deprecated-archive-all, domain C). Superseded by src/supra/suprareg/index.ts (@supra/reg barrel). Zero live consumers; frozen record, do not import. */
/**
 * Server catalog barrel (#7543; barrel-only imports, owner
 * 2026-12-11). Route mounts consume the Worker-native catalog
 * handler through here, never the handler internals.
 */
/** DEPRECATED (#7558) — superseded by @supra/reg barrel (src/supra/suprareg/index.ts). Zero importers. */
export * from "./routes/handlers/catalog.deprecated";
