/**
 * superseded-by: tests/supra/suprareg/component/index-list-catalog-defaults.generated.contract.small.i2.test.ts
 *
 * DEPRECATED — archived under #9170, titles ported into the
 * successor suite. Frozen archive copy.
 * Evidence record (#9170): approver CTO-mbshr (code owner,
 * automatic proof default, AB gate off); observation: successor
 * suite titles and assertions preserved verbatim and green in
 * the same PR battery; zero callers both ways verified by grep
 * over src, tests, scripts and config before archiving; manual
 * census decreases in the same PR; rollback is revert of the
 * PR, restoring the flat manual file and removing the mirrored
 * generated suite; successor consumed by CI test selection from
 * the mirrored path; no runtime surface changes; live proof
 * owed because deploys are paused and merged is not live.
 *
 * @deprecated Superseded by tests/supra/suprareg/component/index-list-catalog-defaults.generated.contract.small.i2.test.ts.
 */
/**
 * Issue #1819 — catalog + defaults membership, REAL modules, no mocks.
 *
 * Kept separate from resource_goals_scheduled_1819.test.ts because that
 * file mocks ../src/orchestrate for the ScheduledAgent harness; a mocked
 * import here would make this membership test pass vacuously.
 */
import { describe, it, expect } from "vitest";
import { DEFAULT_SCHEDULES } from "../src/schedule";
import { OPERATION_CATALOG } from "../src/orchestrate";

describe("catalog and defaults (real modules, no mocks)", () => {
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
      // Issue #4253 — daily-defaults directive: was hourly.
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
