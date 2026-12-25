import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
describe("supraflo home slice2 #7948", () => {
  it("stage contract lives in capability home, not workflows", () => {
    for (const f of ["stageMessage", "stageRuntimeIds", "stageRunnerPlan", "stageRunnerCheckpoint"]) {
      expect(existsSync(`src/supra/supraflo/core/${f}.ts`)).toBe(true);
      expect(existsSync(`src/workflows/${f}.ts`)).toBe(false);
    }
    expect(existsSync("src/supra/supraflo/ports/stageRunnerPorts.ts")).toBe(true);
    expect(existsSync("src/workflows/stageRunnerPorts.ts")).toBe(false);
  });
});
