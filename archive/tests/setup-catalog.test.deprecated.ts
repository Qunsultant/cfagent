/**
 * superseded-by: tests/supra/suprareg/component/index-list-catalog-defaults.generated.contract.small.i2.test.ts
 *
 * DEPRECATED — archived under #9170, titles ported into the
 * successor suite. Evidence record: approver CTO-mbshr;
 * observation: successor titles green in same PR battery;
 * zero callers verified by grep. Frozen archive copy.
 *
 * @deprecated Superseded by tests/supra/suprareg/component/index-list-catalog-defaults.generated.contract.small.i2.test.ts.
 */
import { describe, it, expect } from "vitest";
import { listSetups, getSetup } from "../src/supra/suprares/seeds/setups";

/**
 * #435: market setup catalog.
 */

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
