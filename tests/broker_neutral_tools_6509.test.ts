// @vitest-environment node
/**
 * Issue #6509 — generic capabilities are steered at neutral MCP tools.
 *
 * Pins:
 * - 6509-P01 every neutral tool exists in the MCP factory and has a scope;
 * - 6509-P02 every broker (E*TRADE, Alpaca, Public, Tastytrade) resolves
 *   quote/preview/orders/cancel to the neutral tools; only direct execution
 *   stays the broker's own tool;
 * - 6509-P03 every broker-named generic tool maps to a neutral capability;
 * - 6509-P04 the chat prompt has no isEtrade/isPublic branch and no
 *   broker-named generic tool literals;
 * - 6509-P05 the Stock Copilot steering names the neutral tools and keeps the
 *   broker's own execution tool.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { SUPRAMKT_DOOR_OPERATIONS } from "../src/supra/supramkt";
import {
  BROKER_TOOL_TO_GENERIC_CAPABILITY,
  NEUTRAL_BROKER_TOOL_NAMES,
  neutralBrokerToolName,
} from "../src/shared/brokerToolNames";
import { resolvePromptBrokerTools } from "../src/agents/chatPrompt";
import { buildStockCopilotMcpSteering } from "../src/agents/prompts/stockCopilotPrompt";
import type { StockCopilotPromptCapability } from "../src/agents/prompts/stockCopilotPrompt";

describe("neutral broker tools (issue 6509)", () => {
  it("P01: every neutral tool exists and is permissioned", () => {
    const mktNames = new Set(SUPRAMKT_DOOR_OPERATIONS.map((op) => op.mcpName));
    for (const name of Object.values(NEUTRAL_BROKER_TOOL_NAMES)) {
      // #7793: neutral market/broker tools are direct SupraMkt
      // doors; the remaining neutral reads stay factory tools.
      expect(
        McpToolFactory.getTool(name) ?? (mktNames.has(name) ? name : undefined),
        name,
      ).toBeDefined();
      expect(resolveToolScope(name), name).toBeTruthy();
    }
  });

  it("P02: every broker resolves generic capabilities to neutral tools", () => {
    const cases = [
      ["etrade", "tool_openaimp_mcp_mkt_etrade_execute_order"],
      ["alpaca", "tool_openaimp_mcp_mkt_alpaca_place_order"],
      ["public", "tool_openaimp_mcp_mkt_public_place_order"],
      ["tastytrade", "tool_openaimp_mcp_mkt_broker_order_create"],
    ] as const;
    for (const [broker, executeTool] of cases) {
      const resolved = resolvePromptBrokerTools({ activeBroker: broker });
      expect(resolved.quoteTool, broker).toBe("tool_openaimp_mcp_mkt_market_data_get_quote");
      expect(resolved.previewTool, broker).toBe("tool_openaimp_mcp_mkt_broker_order_preview");
      expect(resolved.ordersTool, broker).toBe("tool_openaimp_mcp_mkt_broker_orders_list");
      expect(resolved.cancelBracketTool, broker).toBe("tool_openaimp_mcp_mkt_broker_order_cancel");
      expect(resolved.executeTool, broker).toBe(executeTool);
    }
  });

  it("P03: every broker-named generic tool maps to a neutral capability", () => {
    for (const [tool, capability] of Object.entries(BROKER_TOOL_TO_GENERIC_CAPABILITY)) {
      expect(neutralBrokerToolName(tool)).toBe(NEUTRAL_BROKER_TOOL_NAMES[capability]);
    }
    expect(neutralBrokerToolName("mcp_mkt_etrade_execute_order")).toBe("mcp_mkt_etrade_execute_order");
    expect(neutralBrokerToolName(null)).toBeNull();
  });

  it("P04: the chat prompt has no broker branch for generic tools", () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, "../src/agents/chatPrompt.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/isEtrade|isPublic/);
    expect(source).not.toMatch(/tool_openaimp_etrade_(get_quote|preview_order|orders|cancel_order)/);
    expect(source).not.toMatch(/tool_openaimp_alpaca_(get_quote|preview_order|orders|cancel_bracket_ladder)/);
  });

  it("P05: steering names neutral tools and the broker's own execution tool", () => {
    const etrade: StockCopilotPromptCapability = {
      brokerId: "etrade",
      brokerLabel: "E*TRADE",
      mode: "paper",
      environment: "TEST",
      tools: {
        quote: "mcp_mkt_etrade_get_quote",
        preview: "mcp_mkt_etrade_preview_order",
        place: "mcp_mkt_etrade_execute_order",
        orders: "mcp_mkt_etrade_orders",
        cancel: "mcp_mkt_etrade_cancel_order",
      },
      bracketOrders: "preview",
      percentBrackets: false,
    };
    const steering = buildStockCopilotMcpSteering(etrade);
    expect(steering).toContain("tool_openaimp_mcp_mkt_market_data_get_quote");
    expect(steering).toContain("tool_openaimp_mcp_mkt_broker_order_preview");
    expect(steering).toContain("tool_openaimp_mcp_mkt_broker_orders_list");
    expect(steering).toContain("tool_openaimp_mcp_mkt_broker_order_cancel");
    expect(steering).toContain("tool_openaimp_mcp_mkt_etrade_execute_order");
    expect(steering).not.toContain("tool_openaimp_mcp_mkt_etrade_preview_order");
  });

  it("P06: a new broker-named generic tool cannot appear unclassified", () => {
    const dir = path.resolve(__dirname, "../src/supra/supramkt/core");
    const names = new Set<string>();
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith(".ts")) continue;
      const text = fs.readFileSync(path.join(dir, entry), "utf8");
      for (const match of text.matchAll(/readonly name = "([^"]+)"/g)) names.add(match[1]);
    }
    const generic = [...names].filter((name) =>
      /^(etrade|alpaca|public)_(get_quote|get_positions|positions|account|preview_order|orders|cancel.*)$/.test(name),
    );
    const unclassified = generic.filter((name) => !(`mcp_mkt_${name}` in BROKER_TOOL_TO_GENERIC_CAPABILITY));
    expect(unclassified).toEqual([]);
  });
});
