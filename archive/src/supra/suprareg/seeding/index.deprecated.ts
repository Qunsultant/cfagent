// superseded-by: src/supra/suprareg/seeding/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraReg seeding barrel (#7558).
 *
 * The bundled file-definition loader, importable without the
 * server barrel's API/store graph — synchronous in-process
 * consumers (strategy runtime, pattern signals, taxonomy) read
 * definitions through here so no import cycle forms through the
 * v2 routes. Seed jobs land here in slice 11 (#7551).
 */
// Leaf contract/seed-mechanism re-exports FIRST: seed homes
// (suprares definitions, sku/soc/sub spine slices, SupraSet
// smart-seeding) consume these through this cycle-free
// sub-barrel instead of deep core imports or the full
// @supra/reg barrel (which re-exports the seed homes +
// catalogue projections of them and cycles, TDZ at load).
// Order is load-bearing: these evaluate before fileDefinitions
// / seedHandlers pull the seed homes in.
export {
  CatalogUnknownIdError,
  validateCatalogDefinition,
  type CatalogDefinition,
  type CatalogEntryInput,
} from "../../suprares/seeds/catalogContract";
export * from "../core/seedRows";
export * from "../core/seedMechanism";

export * from "./fileDefinitions";
export * from "./seedingJobDefinition";
export * from "./seedIndex";
export { SEED_INDEX } from "./seedIndex.generated";
export * from "./legacyTransforms";
export * from "./seedHandlers";
