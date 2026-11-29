/**
 * Issue #6604 (P0, #6593) — the 5 original stock entries, DERIVED
 * from the JSON definition files (config/catalog) through the
 * loader. This file is a view, not a copy: the files are the single
 * source of truth, and this export is the test-facing name for the
 * 5 entries the P0 suites seed (the stock patterns + stock
 * strategies, id order).
 *
 * It is kept as a file (not deleted) because Policy Gate (i)
 * forbids any file deletion in a PR (owner direction 2026-10-27,
 * #1894) and a fixture with no test names cannot use the
 * test-rename allowance. Deprecate-in-place is the repo rule; here
 * the file is not deprecated at all — it derives.
 */
import {
  CATALOG_FILE_DEFINITIONS,
  getLayer,
  type CatalogFileDefinition,
} from "../../src/data/catalogDefinitions";

// The 5 original stock entries — the stock patterns + stock strategies, id order.
export const P0_SEED_ENTRIES: CatalogFileDefinition[] = CATALOG_FILE_DEFINITIONS.filter(
  (d) => d.kind === "stock" && ["pattern", "strategy"].includes(getLayer(d)),
);
