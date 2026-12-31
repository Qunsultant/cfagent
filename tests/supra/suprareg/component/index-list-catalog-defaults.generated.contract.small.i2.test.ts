/**
 * Issue #1980 — catalog + defaults membership, REAL modules, no
 * Retired manual tests tests/index_list_catalog_defaults_1980.test.ts
 * tests/resource_catalog_defaults_1819.test.ts and
 * tests/setup-catalog.test.ts (titles ported)
 * renamed into this generated mirrored suite under #9170,
 * titles and assertions preserved verbatim.
 * mocks (the resource_catalog_defaults_1819.test.ts pattern: a
 * mocked import here would make membership pass vacuously).
 */
import { describe, it, expect } from "vitest";
import { DEFAULT_SCHEDULES } from "../../../../src/schedule";
import { OPERATION_CATALOG } from "../../../../src/orchestrate";
import { getSetup, listSetups } from "../../../../src/supra/suprares/seeds/setups";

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

  it("OPERATION_CATALOG carries the three resource operations", () => {
    const entry = OPERATION_CATALOG.find((e) => e.agent === "resource");
    expect(entry).toBeDefined();
    expect(entry!.operations).toEqual([
      "resource.rollup_daily",
      "resource.cap_alert",
      "resource.dashboard_comparison",
    ]);
  });

  it("DEFAULT_SCHEDULES carries the three resource goals with UTC cadences", () => {
    const byId = new Map(DEFAULT_SCHEDULES.map((g) => [g.id, g]));
    expect(byId.get("resource-daily-rollup")).toMatchObject({
      cron: "30 1 * * *",
      timeZone: "UTC",
      operation: "resource.rollup_daily",
      enabled: true,
    });
    expect(byId.get("resource-cap-alert")).toMatchObject({
      cron: "0 0 * * *",
      timeZone: "UTC",
      operation: "resource.cap_alert",
      enabled: true,
    });
    expect(byId.get("resource-dashboard-comparison")).toMatchObject({
      cron: "0 2 * * *",
      timeZone: "UTC",
      operation: "resource.dashboard_comparison",
      enabled: true,
    });
  });
});

describe("#435 setup catalog", () => {
  it("ships the stock families (options families dissolved into the catalog, #7543)", () => {
    const setups = listSetups();
    expect(setups.map((s) => s.id).sort()).toEqual(["pullback_reversion", "trend_breakout"].sort());
  });

  it("every setup has a signature, paired strategies, and risk notes", () => {
    for (const s of listSetups()) {
      expect(s.signature.description.length).toBeGreaterThan(0);
      expect(s.signature.indicators.length).toBeGreaterThan(0);
      expect(s.pairedStrategies.length).toBeGreaterThan(0);
      expect(s.riskNotes.length).toBeGreaterThan(0);
    }
  });

  it("getSetup returns null for unknown ids", () => {
    expect(getSetup("nope" as any)).toBeNull();
    expect(getSetup("trend_breakout")?.label).toContain("Trend");
  });
});
