/**
 * SupraReg integrity (#7558): the census constants the pin tests
 * enforce — exactly one live catalog source, every deprecated
 * former source enumerated with zero importers, retired loser ids
 * absent from live code and fixtures.
 */

/** Deprecated former catalog sources (#7955): archived path-mirrored
 * under archive/ after zero-caller proof both ways; census-pinned. */
export const CATALOG_DEPRECATED_FILES = [
  "archive/src/client/options/strategyLibrary.deprecated.ts",
  "archive/src/trading/options/strategies/catalog.deprecated.ts",
  "archive/src/shared/optionsStrategyVocabulary.deprecated.ts",
  "archive/src/services/researchStructureArms.deprecated.ts",
  "archive/src/trading/setupCatalogOptionsFamilies.deprecated.ts",
  "archive/src/supra/suprares/migration/generator/generate-options-catalog.deprecated.ts",
  "archive/src/supra/suprares/assets/options/strategies/long_call.deprecated.json",
  "archive/src/supra/suprares/assets/options/strategies/short_put.deprecated.json",
  "archive/public/strategies/long_call.deprecated.html",
  "archive/public/strategies/short_put.deprecated.html",
  "archive/src/server/routes/handlers/catalog.deprecated.ts",
  "archive/src/server/catalog.deprecated.ts",
  "archive/src/client/catalog/index.deprecated.ts",
] as const;

/**
 * Retired loser ids (owner Q1/Q2, 2026-12-10: no alias maps).
 * They must never appear as live ids in code or test fixtures;
 * content survives merged into the canonical entries.
 */
export const CATALOG_RETIRED_LOSER_IDS = ["short_put", "long_call"] as const;
