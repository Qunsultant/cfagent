/**
 * Issue #8033 — standardized SupraRes structure pin for this slice:
 * src/supra/suprares/{core,ports,adapters,doors,seeds,index.ts}
 * exist; non-standard folders are dispositioned (assets/components/
 * taxonomy = catalogue content, migration = generator, per barrel
 * doc); moved-in deterministic code lives in core with delegate-only
 * remainders outside Supra.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const root = "src/supra/suprares";
describe("#8033 SupraRes structure", () => {
  it("standard folders + barrel exist", () => {
    for (const dir of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(`${root}/${dir}`), dir).toBe(true);
    }
    expect(existsSync(`${root}/index.ts`)).toBe(true);
    expect(existsSync(`${root}/core/index.ts`)).toBe(true);
  });
  it("moved-in code lives in core; outside remainders delegate only", () => {
    expect(existsSync(`${root}/core/optionsRunHistory.ts`)).toBe(true);
    expect(existsSync(`${root}/core/reportFormatStatus.ts`)).toBe(true);
    for (const delegate of ["src/agents/optionsRuns.ts", "src/services/stockReportFormatStatus.ts"]) {
      const text = readFileSync(delegate, "utf8");
      expect(text).toContain("delegate only");
      expect(text).not.toMatch(/export (async )?function/);
    }
  });
  it("options latest handler delegates to SupraRes collation", () => {
    const text = readFileSync("src/server/routes/handlers/etradeOptionsRuns.ts", "utf8");
    expect(text).toContain("latestOptionsRunHistory");
    expect(text).not.toContain("readOptionsRuns");
  });
});
