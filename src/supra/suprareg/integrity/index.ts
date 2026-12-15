/**
 * SupraReg integrity (#7558): the census constants the pin tests
 * enforce — exactly one live catalog source, every deprecated
 * former source enumerated with zero importers, retired loser ids
 * absent from live code and fixtures.
 */

/** Deprecated former catalog sources; zero importers, census-pinned. */
export const CATALOG_DEPRECATED_FILES = [
  "src/client/options/strategyLibrary.deprecated.ts",
  "src/trading/options/strategies/catalog.deprecated.ts",
  "src/shared/optionsStrategyVocabulary.deprecated.ts",
  "src/services/researchStructureArms.deprecated.ts",
  "src/trading/setupCatalogOptionsFamilies.deprecated.ts",
  "src/supra/suprares/migration/generator/generate-options-catalog.deprecated.ts",
  "src/supra/suprares/assets/options/strategies/long_call.deprecated.json",
  "src/supra/suprares/assets/options/strategies/short_put.deprecated.json",
  "public/strategies/long_call.deprecated.html",
  "public/strategies/short_put.deprecated.html",
  "src/server/routes/handlers/catalog.deprecated.ts",
  "src/server/catalog.deprecated.ts",
  "src/client/catalog/index.deprecated.ts",
] as const;

/**
 * Retired loser ids (owner Q1/Q2, 2026-12-10: no alias maps).
 * They must never appear as live ids in code or test fixtures;
 * content survives merged into the canonical entries.
 */
export const CATALOG_RETIRED_LOSER_IDS = ["short_put", "long_call"] as const;
