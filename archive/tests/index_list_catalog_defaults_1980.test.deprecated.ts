/**
 * superseded-by: tests/supra/suprareg/component/index-list-catalog-defaults.generated.contract.small.i2.test.ts
 *
 * DEPRECATED — archived under #9170. Successor consumed in
 * the same PR; zero callers. Frozen archive copy.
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
