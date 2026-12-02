/**
 * Issue #1980 — catalog + defaults membership, REAL modules, no
 * mocks (the resource_catalog_defaults_1819.test.ts pattern: a
 * mocked import here would make membership pass vacuously).
 */
import { describe, it, expect } from "vitest";
import { DEFAULT_SCHEDULES } from "../src/schedule";
import { OPERATION_CATALOG } from "../src/orchestrate";

describe("catalog and defaults (real modules, no mocks)", () => {
  it("OPERATION_CATALOG carries the two index refresh operations", () => {
    const entry = OPERATION_CATALOG.find((e) => e.agent === "index");
    expect(entry).toBeDefined();
    expect(entry!.operations).toEqual(["index.refresh_wikipedia", "index.refresh_holdings"]);
  });

  it("DEFAULT_SCHEDULES no longer carries the index refresh goals (#6799)", () => {
    const byId = new Map(DEFAULT_SCHEDULES.map((g) => [g.id, g]));
    expect(byId.get("index-refresh-wikipedia")).toBeUndefined();
    expect(byId.get("index-refresh-holdings")).toBeUndefined();
    // The refresh rides the feed job (group universe jobs +
    // hydration), not the goals list — seven built-ins remain.
    expect(DEFAULT_SCHEDULES).toHaveLength(7);
  });
});
