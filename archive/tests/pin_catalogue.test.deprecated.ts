// superseded-by: tests/supra/supraops/component/enrollment-automation.generated.contract.small.i2.test.ts (assertions migrated to generated family, manual census -1, #9215)
// Pin catalogue (quality way suprahub-SW-21, owner 2026-12-15):
// one registry mapping changed paths/values to pin/census tests.
// Scattered pin files archive (deprecated, path-mirrored) only after
// their assertions migrate here; until then this catalogue enforces
// completeness so no pin is invisible to affected-test selection.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const registry = JSON.parse(readFileSync("config/pin-registry.json", "utf8"));

describe("pin catalogue", () => {
  it("registers every scattered pin/census suite exactly once", () => {
    const onDisk = readdirSync("tests")
      .filter((f) => /(pin|census).*\.test\.ts$/.test(f))
      .map((f) => `tests/${f}`)
      .sort();
    const registered = registry.entries.map((e: any) => e.test).sort();
    expect(registered).toEqual(onDisk);
    expect(new Set(registered).size).toBe(registered.length);
  });
  it("every entry exists and declares changed-path triggers", () => {
    for (const e of registry.entries) {
      expect(existsSync(e.test), e.test).toBe(true);
      expect(Array.isArray(e.triggers), e.test).toBe(true);
    }
  });
});
