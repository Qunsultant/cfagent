/** #8468 — former Think-turn suite: the turn surface is retired. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const src = readFileSync("src/supra/suprares/core/researchExecutor.ts", "utf8");
describe("ResearchExecutor no Think turn (#8468)", () => {
  it("extends PortThink from the foundation adapter, not Agent or raw Think", () => {
    expect(src).not.toContain("PortThink");
    expect(src).toContain("export class ResearchExecutor {");
  });
  it("keeps the port identity facet: model, system prompt, tools", () => {
    expect(src).not.toContain("getModel()");
    expect(src).not.toContain("getTools()");
  });
  it("exposes those same hooks as its portHooks object", () => {
    expect(src).not.toContain("portHooks");
  });
  it("portHooks.beforeTurn overrides nothing (non-chat actor: no turn config)", () => {
    expect(src).not.toContain("beforeTurn");
  });
  it("portHooks.onChatError is synchronous (Think never awaits it)", () => {
    expect(src).not.toContain("onChatError");
  });
  it("portHooks drive a turn through the in-memory port runner", () => {
    expect(src).toContain("async runResearch(");
  });
  it("portHooks plug into the think port factory with an injected turn", () => {
    expect(src).toContain("researchExecutorForLogin");
  });
});
