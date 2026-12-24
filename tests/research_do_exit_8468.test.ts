/**
 * #8468 — ResearchAgent DO exit: derived zero-DO proof.
 * Bindings derive from wrangler.jsonc; executor source must carry no
 * DO/Think/runAgentTool/storage surface.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const wrangler = readFileSync("wrangler.jsonc", "utf8");
const executor = readFileSync("src/supra/suprares/core/researchExecutor.ts", "utf8");
const publish = readFileSync("src/supra/suprapub/adapters/researchPublish.ts", "utf8");

describe("research DO exit (#8468)", () => {
  it("RESEARCH_AGENT binding is gone and v22 deletes the class", () => {
    expect(wrangler).not.toContain('"name": "RESEARCH_AGENT"');
    expect(wrangler).toContain('"tag": "v22", "deleted_classes": ["ResearchAgent"]');
  });
  it("executor is a plain Worker class: no PortThink, ctx.storage, onStart, tenant stub", () => {
    expect(executor).toContain("export class ResearchExecutor {");
    for (const banned of ["PortThink", "this.ctx", "RESEARCH_AGENT", "runAgentTool", "getTools", "override async onStart"]) {
      expect(executor).not.toContain(banned);
    }
    expect(executor).toContain("createR2CaptureBlobStorage");
    expect(executor).toContain("researchExecutorForLogin");
  });
  it("publish analyze leg is direct executor work, no agent tool", () => {
    expect(publish).not.toContain("deps.runAgentTool");
    expect(publish).toContain("agent.runResearch({");
    expect(publish).toContain('executionPath: ResearchExecutionPath = "executor"');
  });
});
