/**
 * SupraRes — strategy profiles (InvHub; #7402 S3) — the ONE barrel.
 *
 * Principle 6 (suprahub.md §4): one barrel per capability, one alias
 * map, one registry. Nothing outside this capability imports a file
 * under adapters/ or doors/ directly — the router, the composition
 * root, and the legacy handlers import this barrel only, through the
 * alias map (`@supra/res`, tsconfig paths + vite resolve.alias).
 *
 * Standard capability layout (suprahub.md §4):
 *   core/      Reserved: the lazy DO → D1 cutover lived here; removed
 *              2026-12-10 — no data migration, ever (ADR 0044).
 *   ports/     The store contract + shared helpers (the one minter).
 *   adapters/  The D1 store (the profiles D1 home, migration 0008).
 *   doors/     The neutral profiles reads (list + by-id).
 *   config/    Reserved: the capability has no configuration as data
 *              today (table names live in the D1 schema; the legacy
 *              broker default lives in the port normalizer). When
 *              config-as-data appears, it lands here — nothing new
 *              goes in `shared/` or in a second config path.
 *
 * Not here yet (S9 reorg pass): the DO + in-memory adapters and the
 * profile type stay in their old homes (src/data/,
 * src/trading/options/) until the S1–S3 reorg; the SupraReg
 * registry entry is pending — no SupraReg home exists yet
 * (SupraReg platform definition, #7107). The alias map is the
 * registry entry this slice lands: one name (`@supra/res`) maps
 * to this barrel, so the files can move again with zero consumer
 * changes.
 *
 * Catalog content (#7558): definitions live asset-class-first in
 * assets/{equity/{indicators,patterns,signals,strategies},
 * options/strategies} (99 live JSON + 2 tombstones), domain
 * vocabulary in taxonomy/ (import via @supra/res/taxonomy — kept
 * out of this barrel so profile importers do not bundle the
 * definition JSON), the StrategyPicker home in components/
 * (slice 6, #7547), and the migration generator in
 * migration/generator/ (kept, nothing operational imports it).
 * Registry machinery is SupraReg (src/supra/suprareg/, @supra/reg).
 *
 * Client-bundle boundary: this barrel re-exports server-only
 * modules (Drizzle, the D1 adapter, the doors). Client-reachable
 * code must NOT import it — the profiles endpoint strings stay
 * in src/client/brokerEndpoints.ts, and the client reads them
 * through the selectors there.
 */
/** Seed definitions (#7827): SupraReg consumes through the barrel only. */
export {
  CATALOG_FILE_DEFINITIONS,
  CATALOG_LAYERS,
  FILE_DEFINITION_IDS,
  getFileDefinition,
  getLayer,
  listFileDefinitions,
  toEntryInput,
  validateFileDefinitions,
  type CatalogFileDefinition,
  type CatalogLayer,
} from "./seeds/definitions";
export {
  RESEARCH_SERVICE_DEFINITIONS,
  SERVICE_DEFAULT_DEFINITIONS,
  type ServiceBrokerDefault,
  type ServiceDefaults,
} from "./seeds/researchServices";
export * from "./seeds/catalogContract";
export * from "./ports/strategyProfilePorts";
export * from "./adapters/d1StrategyProfileAdapter";
export * from "./doors/strategyProfileDoors";
// #5828: screenerDoors is NOT barrel-exported — it is server-only
// (csv-stringify via SupraDoc tabular) and this barrel is re-exported
// into the client bundle through trading/strategyProfileStore
// (#7213 Buffer crash). Server consumers import the door directly.
// #8031: optionsRoutes is NOT barrel-exported — server-only
// (delegates to the legacy options engine handler); server
// consumers import src/supra/suprares/doors/optionsRoutes
// directly, same boundary as screenerDoors above.
// #8129 (6d-1): stockCopilotDoor/stockCopilotMcpTools are NOT
// barrel-exported — server-only doors, same boundary as
// screenerDoors/optionsRoutes above; server consumers import
// src/supra/suprares/doors/stockCopilotMcpTools directly.
export { D1StrategyReviewStore } from "./adapters/d1StrategyReviewAdapter";
export { D1GoalScenarioStore } from "./adapters/d1GoalScenarioAdapter";
// Scheduled screener surface (#7614 architecture conformance) is
// NOT barrel-exported (cycle evidence: barrel -> scheduled graph
// -> screener workflow TDZ-fails leaf entries via SupraReg
// seeding). Consumers use the narrow entries:
// @supra/res/scheduled (baseline/stock-copilot/observe, SupraTik
// contexts), @supra/res/scheduled-handlers (autonomous bodies,
// dispatch facade/host). ScreenerDoors stays type-only here: the
// value (createScreenerDoors) is a direct server import per #5828.
export type { ScreenerRunRequest } from "./ports/screenerPorts";
export type { ScreenerDoors } from "./core/screenerService";
export {
  absoluteReportUrl,
  screenerReportUrl,
  optionsReportUrl,
  opportunityHuntReportUrl,
} from "./core/screenerReportUrl";
