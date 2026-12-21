/**
 * #7793 — SupraRSI direct-door pin (call-proving).
 *
 * The 13 former command-registry operations (cloudflareAgentCommands
 * minus AI Search, goalChainCommands, researchJobCommands) are
 * direct SupraRSI doors: one operations registry generates the
 * mcp_rsi_* MCP tools (registerSupraRsiMcpTools, composed in
 * src/mcps/v2/server.ts) and the api_rsi_* v2 routes
 * (registerV2SupraRsiRoutes) from the same array. This pin proves
 * the calls, not the names: registration captures 13 tools, route
 * registration captures the same 13 paths, and handlers execute the
 * moved core operations (quant backtest computes, goal compile
 * compiles, research config refuses without a caller identity and
 * serves with one). Registry baseline 166 -> 153 is pinned in
 * tests/command_registry_deprecation_pin_7793.test.ts.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  SUPRARSI_DOOR_OPERATIONS,
  SUPRARSI_MCP_TOOL_METADATA,
  registerSupraRsiMcpTools,
} from "@supra/rsi";
import { registerV2SupraRsiRoutes } from "../src/api/v2/routes/suprarsiRoutes";
import { resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";

const EXPECTED_LEGACY = [
  "browser_inspect_page",
  "browser_screenshot",
  "dispatch_trading_webhook",
  "run_sandbox_command",
  "run_quant_backtest",
  "think_trade_validation",
  "execute_durable_twap",
  "goal.compile",
  "goal.schedule",
  "chain.run",
  "run_research_job",
  "research_config",
  "define_pipeline_chain",
];

describe("#7793 SupraRSI direct doors", () => {
  it("registry carries exactly the 13 migrated operations, derived names", () => {
    expect(SUPRARSI_DOOR_OPERATIONS.map((op) => op.legacyName)).toEqual(
      EXPECTED_LEGACY,
    );
    for (const op of SUPRARSI_DOOR_OPERATIONS) {
      const remainder = op.legacyName.replace(/\./g, "_");
      expect(op.mcpName).toBe(`mcp_rsi_${remainder}`);
      expect(op.apiName).toBe(`api_rsi_${remainder}`);
      expect(op.path).toBe(`/api/v2/rsi/api_rsi_${remainder}`);
      expect(op.method).toBe("post");
    }
    expect(SUPRARSI_MCP_TOOL_METADATA.map((m) => m.name)).toEqual(
      SUPRARSI_DOOR_OPERATIONS.map((op) => op.mcpName),
    );
  });

  it("MCP registration registers all 13 tools with carried-over scopes", () => {
    const registered: Array<{ name: string; handler: Function }> = [];
    const server = {
      registerTool: (name: string, _cfg: unknown, handler: Function) =>
        registered.push({ name, handler }),
    };
    registerSupraRsiMcpTools(server as never, {} as never, {
      userLogin: "pin-user",
    });
    expect(registered.map((r) => r.name)).toEqual(
      SUPRARSI_DOOR_OPERATIONS.map((op) => op.mcpName),
    );
    // Scopes carried over from the retired static declarations.
    expect(resolveToolScope("mcp_rsi_browser_inspect_page")).toBe("mcp:read");
    expect(resolveToolScope("mcp_rsi_execute_durable_twap")).toBe("mcp:trade");
    expect(resolveToolScope("mcp_rsi_chain_run")).toBe("mcp:execute");
    expect(resolveToolScope("mcp_rsi_run_research_job")).toBe("mcp:write");
  });

  it("API routes are generated from the same operations array", () => {
    const paths: string[] = [];
    const app = {
      openapi: (route: { path: string }) => paths.push(route.path),
    };
    registerV2SupraRsiRoutes(app as never);
    expect(paths).toEqual(SUPRARSI_DOOR_OPERATIONS.map((op) => op.path));
  });

  it("handlers execute the moved core operations (call-proving)", async () => {
    const byLegacy = new Map(
      SUPRARSI_DOOR_OPERATIONS.map((op) => [op.legacyName, op]),
    );
    const caller = { userLogin: "pin-user" };

    const backtest = await byLegacy
      .get("run_quant_backtest")!
      .handler({} as never, { symbol: "NVDA" }, caller);
    expect(backtest.mcpName).toBe("mcp_rsi_run_quant_backtest");
    expect((backtest.data as { dataSource?: string }).dataSource).toBe(
      "synthetic",
    );

    const compiled = await byLegacy
      .get("goal.compile")!
      .handler(
        {} as never,
        { goal: "screen stocks and deliver a report", budgetCents: 100 },
        caller,
      );
    expect(compiled.data).toHaveProperty("recognized");

    // Identity-gated: no caller -> coded refusal, never a fabricated run.
    await expect(
      byLegacy
        .get("research_config")!
        .handler({} as never, { action: "get" }, null),
    ).rejects.toThrow();
    const config = await byLegacy
      .get("research_config")!
      .handler({} as never, { action: "get" }, caller);
    expect(config.data).toBeTypeOf("object");
  });

  it("no parallel registry path survives for the 13", () => {
    const commands = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    for (const legacy of EXPECTED_LEGACY) {
      expect(commands).not.toContain(`"${legacy}"`);
    }
    // AI Search stays on the registry (not RSI).
    expect(commands).toContain("AISearchFinancialDocsCommand");
    expect(commands).toContain("AISearchAgentSearchCommand");
    const server = readFileSync("src/mcps/v2/server.ts", "utf8");
    expect(server).toContain("registerSupraRsiMcpTools(server, env, caller)");
    expect(server).toContain("...SUPRARSI_MCP_TOOL_METADATA");
    const app = readFileSync("src/api/v2/app.ts", "utf8");
    expect(app).toContain("registerV2SupraRsiRoutes(app)");
  });
});
