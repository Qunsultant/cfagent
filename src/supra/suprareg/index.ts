/**
 * SupraReg — registry machinery (#7558 catalog + #7523 seed areas) — the ONE server barrel.
 *
 * SupraReg owns the catalog machinery for every hub: definition
 * loading/validation, D1 storage + versions + lifecycle (Drizzle,
 * zero inline SQL), the v2 catalog API, usage, the MCP surface,
 * the client cached view, seed-job machinery, and the census /
 * integrity pin machinery. Definitions themselves are SupraRes
 * content (src/supra/suprares/assets/). Placement test: another
 * hub's catalog reuses this machinery as-is; only definitions
 * change.
 *
 * Layout:
 *   core/      port types, errors, CatalogService (validation,
 *              versioning, lifecycle, sync)
 *   store/     D1 adapter (Drizzle over AGENT_DB) + port factory
 *   api/       v2 Hono/Zod/OpenAPI catalog routes (the only routes)
 *   usage/     usage-by-id contract (writers land in slice 4, #7545)
 *   mcp/       MCP catalog surface (lands in slice 4, #7545)
 *   client/    client cached view — import via @supra/reg/client,
 *              never this barrel (server-only modules live here)
 *   seeding/   bundled file-definition loader (seed jobs: #7551)
 *   integrity/ census constants the pin tests enforce
 *
 * Consumers import this barrel through the alias map (`@supra/reg`,
 * tsconfig paths + vite resolve.alias), never internals.
 */
export * from "./core/catalogPorts";
export * from "./core/seedAreas"; // #7523 seed areas (one seeding place)
export * from "./core/catalogService";
export * from "./store/d1CatalogAdapter";
export * from "./store/createCatalogPorts";
export * from "./seeding/fileDefinitions";
export * from "./api/catalogRoutes";
export * from "./integrity/index";
export * from "./catalogue/index"; // #7743 one catalogue/pickers
