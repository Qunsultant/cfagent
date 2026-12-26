/**
 * Issue #3721 revived (#8129 slice 6d-1) — declaration/steering legs
 * against the live composition: platformTurnTools
 * (computeStockCopilotMcpActivation + createPlatformCatalogTurnTools)
 * and the direct SupraRes Stock Copilot doors
 * (stockCopilotMcpTools). The archived suite
 * (archive/tests/stock_copilot_mcp_client_activation_3721.test.ts)
 * pinned the retired mesh MCP client; this revival pins the same
 * contract on its successor: the stock registration declares
 * mcpClient, activation is manifest-driven and stock-turn only, the
 * turn's usable set carries tool_openaimp_stock_copilot_* under the
 * NLQ gate, a call with no turn identity is refused before dispatch,
 * status executes attributed to the turn login, and steering rides
 * the activation only.
 */
import { describe, expect, it, vi } from "vitest";
import "../src/mcps/openaimp/commands";
import {
  chatNlqTurnGate,
  computeStockCopilotMcpActivation,
  createPlatformCatalogTurnTools,
  MESH_MCP_IDENTITY_REQUIRED,
  OPENAIMP_MCP_TOOL_PREFIX,
  STOCK_COPILOT_SOURCE_TAB,
} from "../src/services/platformTurnTools";
import { MCP_TOOLS } from "../src/mcps/openaimp/index";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { buildOrchestratorSystemPrompt } from "../src/agents/chatPrompt";
import { resolveAgentCapabilityManifest } from "../src/actors/capabilityManifest";
import { findCopilot } from "../src/client/chat/copilotRegistry";
import { FakeD1Database } from "./helpers/fakeD1";
import type { Env } from "../src/types";

const LOGIN = "alice";
const STOCK_COPILOT_TOOLS = [
  "stock_copilot_status",
  "stock_copilot_control",
  "stock_copilot_introspect",
  "stock_copilot_learnings",
  "stock_copilot_evaluate",
] as const;
const STOCK_KEYS = STOCK_COPILOT_TOOLS.map(
  (name) => `${OPENAIMP_MCP_TOOL_PREFIX}${name}`,
);

const PROMPT_BASE = {
  route: { agent: "trading", confidence: 0.9, reason: "activation suite" },
  memoryContext: "",
  vectorContext: "",
  optionsResearchContext: "",
  isAutoOptionsResearchRequest: false,
};

function turnTools(login: string | undefined, audits: unknown[] = []) {
  return createPlatformCatalogTurnTools({
    env: { AGENT_DB: new FakeD1Database() } as unknown as Env,
    orm: undefined,
    sessionId: "session-3721",
    actingLogin: () => login,
    audit: (type, agent, payload) => audits.push({ type, agent, payload }),
  }) as Record<
    string,
    { execute: (input: never, opts: never) => Promise<unknown> }
  >;
}

describe("issue #3721 — the Stock Copilot declaration (revived #8129)", () => {
  it("the stock registration declares mcpClient; general/options declare nothing", () => {
    expect(findCopilot("stock")?.capabilities).toContain("mcpClient");
    expect(findCopilot("general")?.capabilities ?? []).not.toContain("mcpClient");
    expect(findCopilot("options")?.capabilities ?? []).not.toContain("mcpClient");
  });

  it("the registration's sourceTab is the turn carrier the activation reads", () => {
    expect(findCopilot("stock")?.sourceTab).toBe(STOCK_COPILOT_SOURCE_TAB);
  });

  it("the class manifest resolves mcpClient enabled", () => {
    const m = resolveAgentCapabilityManifest("OrchestratorAgent");
    expect(m.capabilities.mcpClient.state).toBe("enabled");
  });

  it("the five tools are catalog tools via direct doors, never platform commands", () => {
    const catalog = MCP_TOOLS.map((t) => t.name);
    const factory = McpToolFactory.getAllTools().map((t) => t.name);
    for (const name of STOCK_COPILOT_TOOLS) {
      expect(catalog, `catalog carries ${name}`).toContain(name);
      expect(factory, `factory must not carry ${name}`).not.toContain(name);
    }
  });
});

describe("issue #3721 — activation resolution (manifest-driven, stock turns only)", () => {
  it("a stock-copilot turn with the declaration in place is active", () => {
    expect(
      computeStockCopilotMcpActivation({
        sourceTab: STOCK_COPILOT_SOURCE_TAB,
        env: {},
      }),
    ).toEqual({ active: true, state: "enabled" });
  });

  it("general and options turns are not activated", () => {
    for (const sourceTab of ["Chat & Agents", "Broker · Auto Options Research", undefined]) {
      expect(
        computeStockCopilotMcpActivation({ sourceTab, env: {} }).active,
        `sourceTab ${String(sourceTab)}`,
      ).toBe(false);
    }
  });

  it("withdrawing the declaration through the machinery's own override withdraws the activation", () => {
    expect(
      computeStockCopilotMcpActivation({
        sourceTab: STOCK_COPILOT_SOURCE_TAB,
        env: { AGENT_CAPABILITIES_DISABLED: "OrchestratorAgent:mcpClient" },
      }),
    ).toEqual({ active: false, state: "disabled-by-config" });
  });
});

describe("issue #3721 — a stock turn discovers and invokes the copilot's tools", () => {
  it("the turn tool set carries all five tools under their SDK keys", () => {
    const tools = turnTools(LOGIN);
    for (const key of STOCK_KEYS) {
      expect(tools[key], `turn tool ${key}`).toBeDefined();
    }
  });

  it("the usable set under the NLQ gate keeps the copilot tools", () => {
    const names = Object.keys(turnTools(LOGIN));
    const gate = chatNlqTurnGate({
      toolNames: names,
      context: { env: {} },
      audit: () => {},
    });
    const usable = gate.activeTools ?? names;
    for (const key of STOCK_KEYS) {
      expect(usable, `usable ${key}`).toContain(key);
    }
    expect(usable).not.toContain(`${OPENAIMP_MCP_TOOL_PREFIX}execute_nlq`);
  });

  it("stock_copilot_status executes attributed to the turn's login", async () => {
    const audits: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const tools = turnTools(LOGIN, audits as never);
    const result = (await tools[
      `${OPENAIMP_MCP_TOOL_PREFIX}stock_copilot_status`
    ].execute({} as never, { toolCallId: "call-3721-1", messages: [] } as never)) as {
      status?: unknown;
      userLogin?: unknown;
    };
    expect(result.status).toBeDefined();
    expect(result.userLogin).toBe(LOGIN);
    const auditRow = audits.find((a) => a.type === "stock_copilot_status");
    expect(auditRow?.payload.actingLogin).toBe(LOGIN);
  });

  it("a call with no turn identity is refused before dispatch", async () => {
    const tools = turnTools(undefined);
    await expect(
      tools[`${OPENAIMP_MCP_TOOL_PREFIX}stock_copilot_status`].execute(
        {} as never,
        { toolCallId: "call-3721-2", messages: [] } as never,
      ),
    ).rejects.toMatchObject({ code: "FAILURE_MCP_PERMISSION_DENIED", context: { detail: expect.stringContaining(MESH_MCP_IDENTITY_REQUIRED) } });
  });
});

describe("issue #3721 — stock steering rides the activation, and only the activation", () => {
  it("an activated stock turn's prompt names the copilot's tools verbatim", () => {
    const prompt = buildOrchestratorSystemPrompt({
      ...PROMPT_BASE,
      stockCopilotMcpActive: true,
    } as never);
    for (const key of STOCK_KEYS) {
      expect(prompt, `prompt names ${key}`).toContain(key);
    }
  });

  it("without the activation the prompt is byte-identical to today's", () => {
    const base = buildOrchestratorSystemPrompt(PROMPT_BASE as never);
    const flaggedOff = buildOrchestratorSystemPrompt({
      ...PROMPT_BASE,
      stockCopilotMcpActive: false,
    } as never);
    expect(flaggedOff).toBe(base);
    expect(base).not.toContain("tool_openaimp_stock_copilot_status");
  });

  it("the full loop: resolver state drives the steering a stock turn gets", () => {
    const on = computeStockCopilotMcpActivation({
      sourceTab: STOCK_COPILOT_SOURCE_TAB,
      env: {},
    });
    const off = computeStockCopilotMcpActivation({
      sourceTab: STOCK_COPILOT_SOURCE_TAB,
      env: { AGENT_CAPABILITIES_DISABLED: "OrchestratorAgent:mcpClient" },
    });
    const onPrompt = buildOrchestratorSystemPrompt({
      ...PROMPT_BASE,
      stockCopilotMcpActive: on.active,
    } as never);
    const offPrompt = buildOrchestratorSystemPrompt({
      ...PROMPT_BASE,
      stockCopilotMcpActive: off.active,
    } as never);
    expect(onPrompt).toContain("tool_openaimp_stock_copilot_control");
    expect(offPrompt).not.toContain("tool_openaimp_stock_copilot_control");
  });
});
