/**
 * Generated mirrored suite (#8769 gateway): retired flat manual
 * test tests/bizcopilot_chips_4701.test.ts moved here title-preserved.
 */
/**
 * Issue #4701 / #7466 — every BizCopilot quick chip must send a prompt
 * the chat path can act on. The deterministic BizCopilot branches and
 * their parsers are deleted (#7466, Orchestrator extraction #7456);
 * chips now reach the LLM, which acts through the mcp_soc_manage_tenants /
 * manage_accounts / manage_channels MCP tools named in the prompt
 * steering. This pins both halves: chips exist with non-empty
 * prompts, and the steering names all three tools with the
 * ask-for-the-identifier rule, so a chip can never fall through to a
 * model that denies the capability exists.
 */
import { describe, it, expect } from "vitest";
import { findCopilot } from "../../../../src/client/chat/copilotRegistry";
import { buildOrchestratorSystemPrompt } from "../../../../src/agents/chatPrompt";

describe("BizCopilot quick chips (#4701, MCP path #7466)", () => {
  it("biz chips exist with non-empty prompts", () => {
    const biz = findCopilot("biz");
    expect(biz).toBeDefined();
    const chips = biz?.quickChips ?? [];
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip.prompt.trim().length, chip.label).toBeGreaterThan(0);
    }
  });

  it("prompt steering names all three BizCopilot MCP tools and the ask rule", () => {
    const prompt = buildOrchestratorSystemPrompt({
      route: { agent: "orchestrator", confidence: 1, reason: "test" },
      memoryContext: "",
      vectorContext: "",
    });
    for (const tool of [
      "tool_openaimp_mcp_soc_manage_tenants",
      "tool_openaimp_manage_accounts",
      "tool_openaimp_manage_channels",
    ]) {
      expect(prompt).toContain(`'${tool}'`);
    }
    expect(prompt).toContain("ask the user for it when it is missing");
  });
});
