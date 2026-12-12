/**
 * Client catalog barrel (#7543; barrel-only imports, owner
 * 2026-12-11). Consumers import the catalog API client and the
 * cached strategy view through here, never the internals, so the
 * modules can move freely. The census pin test fails CI on a deep
 * import into catalog internals from outside the catalog modules.
 */
export * from "../catalogApi";
export * from "../options/strategyCatalogView";
export type { CatalogFileDefinition } from "../../data/catalogDefinitions";
