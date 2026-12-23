import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("login OOM bounded loads, minimal re-scope (#7916)", () => {
  it("startup switch is single-key, never listSettings load-all", () => {
    const s = read("src/supra/supraflo/core/startupGate.ts");
    expect(s).toContain('getSetting("global", "startupGate.enabled")');
    expect(s).not.toContain("listSettings");
    expect(s).not.toContain("heapUsedBytes");
  });
  it("definitions count is COUNT(*), list unchanged (no pagination)", () => {
    const s = read("src/data/d1JobPipelineAdapter.ts");
    expect(s).toContain("countDefinitions");
    expect(read("src/supra/supraflo/core/seeding/seedingJob.ts")).toContain("countDefinitions()");
  });
});
