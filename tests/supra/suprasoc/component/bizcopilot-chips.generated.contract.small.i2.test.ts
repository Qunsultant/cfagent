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

// Capability residency (#7665): suprasoc consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("suprasoc capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/suprasoc/core/bizService.ts",
      "src/supra/suprasoc/doors/bizCopilotMcpTools.ts",
    ];
    expectResidency7665(consumers.length).toBeGreaterThan(0);
    for (const file of consumers) {
      const text = readResidencyFile7665(file, "utf8");
      expectResidency7665(
        /supra(obs|pri|brk)\//.test(text) || /@supra\/(obs|pri|brk)/.test(text),
        file,
      ).toBe(true);
      expectResidency7665(text.includes("src/observability/"), file).toBe(false);
      expectResidency7665(text.includes("src/telemetry/"), file).toBe(false);
      expectResidency7665(text.includes("src/privacy/"), file).toBe(false);
      expectResidency7665(text.includes("src/breakers/"), file).toBe(false);
    }
  });
});
