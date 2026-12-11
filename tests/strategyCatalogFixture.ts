/**
 * Test fixture (#7543): canonical client definitions derived from
 * the catalog file definitions through the cached-view mapper —
 * the same mapping the client applies to D1 entries. No
 * hard-coded strategy list in tests either.
 */
import { listFileDefinitions } from "../src/data/catalogDefinitions";
import {
  catalogEntryToStrategyDefinition,
  type StrategyDefinition,
} from "../src/client/catalog";
import type { CatalogEntry } from "../src/data/catalogPorts";

export const STRATEGY_LIBRARY: StrategyDefinition[] = listFileDefinitions(
  "strategy",
  "options",
).map((file) =>
  catalogEntryToStrategyDefinition({
    ...file,
    status: "active",
    version: 1,
    createdAt: "2026-12-11T00:00:00.000Z",
    updatedAt: "2026-12-11T00:00:00.000Z",
  } as CatalogEntry),
);
