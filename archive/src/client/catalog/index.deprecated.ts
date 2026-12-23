/**
 * @deprecated Archived path-mirrored (#7948 slice 8); superseded-by: see docs/supra/supraflo.md slice 8 mapping.
 */
/** DEPRECATED (#7558) — superseded by @supra/reg/client barrel. Zero importers. */
/**
 * Client catalog barrel (#7543; barrel-only imports, owner
 * 2026-12-11). Consumers import the catalog API client and the
 * cached strategy view through here, never the internals, so the
 * modules can move freely. The census pin test fails CI on a deep
 * import into catalog internals from outside the catalog modules.
 */
export * from "../../supra/suprareg/client/catalogApi";
export * from "../../supra/suprareg/client/strategyCatalogView";
export type { CatalogFileDefinition } from "../../supra/suprareg/seeding/fileDefinitions";
