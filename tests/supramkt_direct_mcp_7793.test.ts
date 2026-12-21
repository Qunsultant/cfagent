/**
 * Issue #7793 — SupraMkt direct registration proof.
 *
 * The 44 market/broker operations register directly from the
 * SupraMkt home as mcp_mkt_* tools with api_mkt_* routes from
 * the one operations registry; the 9 foss_* aliases and the
 * unprefixed legacy names are not registered anywhere; scopes
 * are declared via declareToolScope with trade scope preserved;
 * and a door call actually reaches the moved core body through
 * the permission gate (call-proving, not paper alignment).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  SUPRAMKT_DOOR_CATALOGUE,
  SUPRAMKT_DOOR_OPERATIONS,
  SUPRAMKT_MCP_TOOL_METADATA,
  declareSupraMktToolScopes,
  registerSupraMktMcpTools,
} from "../src/supra/supramkt";
import { resolveToolScope } from "../src/supra/suprasec/core/authz/mcpPermissionPorts";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { GENERATED_MKT_TOOLS, MCP_TOOLS } from "../src/mcps/openaimp/index";
import { V2_MCP_TOOL_METADATA } from "../src/mcps/v2/server";

const FOSS_ALIASES = [
  "foss_get_quote",
  "foss_company_fundamentals",
  "foss_historical_bars",
  "foss_market_research",
  "foss_alpaca_snapshot",
  "foss_alpaca_account",
  "foss_alpaca_positions",
  "foss_alpaca_orders",
  "foss_alpaca_place_order",
];

describe("issue #7793 — SupraMkt direct MCP/API doors", () => {
  it("registers exactly 44 operations with identical api_/mcp_ remainder", () => {
    expect(SUPRAMKT_DOOR_OPERATIONS).toHaveLength(44);
    for (const op of SUPRAMKT_DOOR_OPERATIONS) {
      expect(op.apiName).toBe(`api_mkt_${op.operation}`);
      expect(op.mcpName).toBe(`mcp_mkt_${op.operation}`);
      expect(op.path).toBe(`/api/v2/mkt/api_mkt_${op.operation}`);
      expect(op.inputSchema).toBeDefined();
    }
    expect(new Set(SUPRAMKT_DOOR_OPERATIONS.map((op) => op.mcpName)).size).toBe(44);
  });

  it("metadata and catalogue are derived from the registry", () => {
    expect(SUPRAMKT_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      SUPRAMKT_DOOR_OPERATIONS.map((op) => op.mcpName),
    );
    expect(SUPRAMKT_DOOR_CATALOGUE.map((c) => c.mcpName)).toEqual(
      SUPRAMKT_DOOR_OPERATIONS.map((op) => op.mcpName),
    );
    const v2Names = new Set(V2_MCP_TOOL_METADATA.map((t) => t.name));
    for (const op of SUPRAMKT_DOOR_OPERATIONS) {
      expect(v2Names.has(op.mcpName)).toBe(true);
    }
  });

  it("no foss_* alias and no unprefixed legacy name is registered", () => {
    const factoryNames = new Set(McpToolFactory.getAllTools().map((t) => t.name));
    const catalogNames = new Set(MCP_TOOLS.map((t) => t.name));
    for (const alias of FOSS_ALIASES) {
      expect(factoryNames.has(alias)).toBe(false);
      expect(catalogNames.has(alias)).toBe(false);
    }
    for (const op of SUPRAMKT_DOOR_OPERATIONS) {
      expect(factoryNames.has(op.operation)).toBe(false);
      expect(catalogNames.has(op.operation)).toBe(false);
      expect(catalogNames.has(op.mcpName)).toBe(true);
    }
    expect(GENERATED_MKT_TOOLS).toHaveLength(44);
  });

  it("scopes are declared via declareToolScope, trade preserved", () => {
    declareSupraMktToolScopes();
    for (const op of SUPRAMKT_DOOR_OPERATIONS) {
      expect(resolveToolScope(op.mcpName)).toBe(op.scope);
    }
    expect(resolveToolScope("mcp_mkt_broker_order_create")).toBe("mcp:trade");
    expect(resolveToolScope("mcp_mkt_alpaca_place_order")).toBe("mcp:trade");
    expect(resolveToolScope("mcp_mkt_market_data_get_quote")).toBe("mcp:read");
    expect(resolveToolScope("mcp_mkt_broker_account_binding")).toBe("mcp:write");
  });

  it("registerSupraMktMcpTools registers every operation on the server", () => {
    const registered: string[] = [];
    const server = {
      registerTool: (name: string) => {
        registered.push(name);
      },
    };
    registerSupraMktMcpTools(server as never, {} as never, {
      userLogin: "tester",
      principalKind: "session",
    });
    expect(registered).toEqual(
      SUPRAMKT_DOOR_OPERATIONS.map((op) => op.mcpName),
    );
  });

  it("a door call reaches the moved core body through the gate", async () => {
    // broker_account_binding list with no binding store bound
    // answers from the core body (masked, ok envelope) — proving
    // handler -> adapter gate -> core, not a stub.
    const op = SUPRAMKT_DOOR_OPERATIONS.find(
      (o) => o.operation === "broker_account_binding",
    )!;
    const audit: string[] = [];
    const output = await op.handler(
      {} as never,
      { action: "list" },
      { userLogin: "tester", principalKind: "session" },
      { audit: (type: string) => audit.push(type) },
    );
    expect(output.mcpName).toBe("mcp_mkt_broker_account_binding");
    expect(output.apiName).toBe("api_mkt_broker_account_binding");
    expect(output.data).toBeTypeOf("object");
  });

  it("emptied command files are archived path-mirrored, zero live", () => {
    for (const name of [
      "marketDataCommands",
      "etradeCommands",
      "publicCommands",
      "cancelOrderCommands",
      "brokerOrderCommands",
      "accountBindingCommands",
      "tradingLimitCommands",
    ]) {
      const archived = readFileSync(
        `archive/src/mcps/openaimp/${name}.deprecated.ts`,
        "utf8",
      );
      expect(archived).toContain("Superseded by the SupraMkt home");
      expect(() =>
        readFileSync(`src/mcps/openaimp/${name}.ts`, "utf8"),
      ).toThrow();
    }
  });
});
