import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("login OOM bounded loads (#7916)", () => {
  it("liveness short-circuits before breaker/context work", () => {
    const s = read("src/server.ts");
    expect(s.indexOf("isStartupGateLivenessPath(earlyPath)")).toBeLessThan(s.indexOf("ensureBreakerDurability(env)"));
  });
  it("startup switch is single-key, never listSettings load-all", () => {
    const s = read("src/supra/supraflo/core/startupGate.ts");
    expect(s).toContain('getSetting("global", "startupGate.enabled")');
    expect(s).not.toContain("listSettings");
    expect(s).toContain("heapUsedBytes");
  });
  it("definitions list is keyset-paginated, count is COUNT(*)", () => {
    const s = read("src/data/d1JobPipelineAdapter.ts");
    expect(s).toContain(".limit(100)");
    expect(s).toContain("countDefinitions");
    expect(read("src/supra/supraflo/core/seeding/seedingJob.ts")).toContain("countDefinitions()");
  });
});
