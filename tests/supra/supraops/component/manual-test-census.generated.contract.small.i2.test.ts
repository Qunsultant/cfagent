/**
 * Generated contract (#8606): manual-vs-generated census derives
 * from the tree — totals partition exactly, capability homes sum
 * to mapped, no hand list.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const censusPath = path.resolve(__dirname, "../../../../scripts/ci/manual_test_census.py");

describe("manual test census (#8606)", () => {
  it("partitions total and maps capability homes", () => {
    const out = JSON.parse(execFileSync("python3", [censusPath, "HEAD"], { encoding: "utf-8" }));
    expect(out.generated + out.manual).toBe(out.total);
    expect(out.mapped + out.unmapped).toBe(out.total);
    const homes = Object.values(out.by_capability) as Array<{
      generated: number;
      manual: number;
    }>;
    expect(homes.reduce((n, h) => n + h.generated + h.manual, 0)).toBe(out.mapped);
    expect(out.by_capability.supraops).toBeDefined();
  });
});
