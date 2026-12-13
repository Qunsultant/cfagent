/**
 * SupraReg client barrel (#7558; barrel-only imports).
 *
 * The client cached view of the catalog: typed API client +
 * version-stamped strategy view, consuming only the v2 catalog
 * routes. Consumers import through `@supra/reg/client`, never the
 * internals, and never the server barrel (`@supra/reg` re-exports
 * Drizzle/D1 modules that must not reach the client bundle).
 */
export * from "./catalogApi";
export * from "./strategyCatalogView";
export type { CatalogFileDefinition } from "../seeding/fileDefinitions";
