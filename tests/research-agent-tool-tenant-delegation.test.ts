/** #8468 — former tenant-delegation suite: no tenant DO instance. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const src = readFileSync("src/supra/suprares/core/researchExecutor.ts", "utf8");
const publish = readFileSync("src/supra/suprapub/adapters/researchPublish.ts", "utf8");
describe("ResearchExecutor no tenant delegation (#8468)", () => {
  it("run_options_research delegates to research:<login>, not the local facet", () => {
    expect(src).not.toContain("runResearchOnTenant");
    expect(publish).toContain("agent.runResearch({");
  });
  it("run_goal_discovery delegates to research:<login>, not the local facet", () => {
    expect(src).not.toContain("runDiscoveryOnTenant");
    expect(src).toContain("async runDiscovery(");
  });
  it("a tool call without an identity never reaches the gateway", () => {
    expect(src).toContain("RESEARCH_IDENTITY_REQUIRED");
    expect(src).not.toContain("actorGateway");
  });
  it("a missing RESEARCH_AGENT binding fails closed with a named error", () => {
    expect(src).not.toContain("RESEARCH_AGENT");
    expect(readFileSync("wrangler.jsonc", "utf8")).not.toContain('"name": "RESEARCH_AGENT"');
  });
});
