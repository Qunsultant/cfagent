/**
 * #7793 payment slice — call-proving tests for direct SupraPay
 * registration: operations registered from the SupraPay home,
 * handlers invoked, API + MCP share the one schema, and the
 * command registry no longer serves these tools.
 */
import { describe, expect, it } from "vitest";
import {
  SUPRAPAY_DOOR_OPERATIONS,
  SUPRAPAY_MCP_TOOL_METADATA,
  executeSupraPayApiOperation,
  executeSupraPayTool,
  payOperationByServedName,
  registerSupraPayMcpTools,
} from "@supra/pay";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { GENERATED_PAY_TOOLS, MCP_TOOLS } from "../src/mcps/openaimp/index";
import { resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";

const SERVED = [
  "draft_payment",
  "confirm_payment_draft",
  "get_payment_gateways",
  "get_transactions",
  "paid_options_screener",
  "paid_market_research",
  "agentic_wallet_status",
  "check_payment_budget",
  "get_payment_budget",
  "get_payments_overview",
];

describe("SupraPay direct doors (#7793)", () => {
  it("registers exactly the ten payment operations with api_pay_* names and kept served names", () => {
    expect(SUPRAPAY_DOOR_OPERATIONS.map((op) => op.mcpName).sort()).toEqual([...SERVED].sort());
    for (const op of SUPRAPAY_DOOR_OPERATIONS) {
      expect(op.apiName).toBe(`api_pay_${op.operation}`);
      expect(op.path).toBe(`/api/v2/pay/${op.apiName}`);
      expect(op.scope).toBe("mcp:payments");
      expect(resolveToolScope(op.mcpName)).toBe("mcp:payments");
    }
    expect(SUPRAPAY_MCP_TOOL_METADATA.map((m) => m.name).sort()).toEqual([...SERVED].sort());
  });

  it("the command registry no longer serves them; the catalogue does", () => {
    for (const name of SERVED) {
      expect(McpToolFactory.getTool(name), name).toBeUndefined();
    }
    expect(GENERATED_PAY_TOOLS.map((t) => t.name).sort()).toEqual([...SERVED].sort());
    const catalogNames = MCP_TOOLS.map((t) => t.name);
    for (const name of SERVED) expect(catalogNames).toContain(name);
    expect(new Set(catalogNames).size).toBe(catalogNames.length);
  });

  it("registerSupraPayMcpTools registers each tool directly and the handler executes", async () => {
    const registered = new Map<string, { config: any; handler: (args: unknown) => Promise<any> }>();
    const fakeServer = {
      registerTool: (name: string, config: any, handler: any) => registered.set(name, { config, handler }),
    };
    registerSupraPayMcpTools(fakeServer as never, {} as never, {
      userLogin: "alice",
      principalKind: "session",
    });
    expect([...registered.keys()].sort()).toEqual([...SERVED].sort());
    const gateways = registered.get("get_payment_gateways")!;
    // Same schema object on the MCP door as in the operations array.
    expect(gateways.config.inputSchema).toBe(payOperationByServedName("get_payment_gateways")!.inputSchema);
    const out = await gateways.handler({});
    const data = JSON.parse(out.content[0].text);
    expect(data).toHaveProperty("gateways");
    expect(data.userDid).toBeTruthy();
  });

  it("API door executes the same operation/schema and envelopes the result", async () => {
    const op = payOperationByServedName("get_payment_gateways")!;
    const out = await executeSupraPayApiOperation(op, {} as never, { userLogin: "alice", principalKind: "session" }, {});
    expect(out.operation).toBe("get_payment_gateways");
    expect(out.apiName).toBe("api_pay_get_payment_gateways");
    expect(out.mcpName).toBe("get_payment_gateways");
    expect(out.data).toHaveProperty("gateways");
    // One schema: invalid input is refused on the API door exactly
    // as the MCP door's schema parse refuses it.
    const budget = payOperationByServedName("check_payment_budget")!;
    await expect(
      executeSupraPayApiOperation(budget, {} as never, { userLogin: "alice", principalKind: "session" }, { operation: "x" }),
    ).rejects.toThrow();
    expect(() => budget.inputSchema.parse({ operation: "x" })).toThrow();
  });

  it("executeSupraPayTool runs the mcp:payments gate (unknown principal denied)", async () => {
    await expect(
      executeSupraPayTool("get_payment_gateways", {}, {
        env: {} as never,
        sessionId: "alice",
        principal: { kind: "unknown", login: null },
        audit: () => {},
      }),
    ).rejects.toThrow();
    const ok = await executeSupraPayTool("get_payment_gateways", {}, {
      env: {} as never,
      sessionId: "alice",
      principal: { kind: "system", login: null },
      audit: () => {},
    });
    expect(ok).toHaveProperty("gateways");
  });
});
