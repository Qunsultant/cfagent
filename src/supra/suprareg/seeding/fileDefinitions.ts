/**
 * #7827 item 1 — re-export shim only. The one definition home is
 * SupraRes seeds (`src/supra/suprares/seeds/definitions.ts`, assets
 * travel with the capability); SupraReg seeding consumes it.
 */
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
} from "@supra/res";
