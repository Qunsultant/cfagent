/**
 * #7793 BIZ/TENANT slice — call-proving pin for the SupraSoc
 * direct doors. The five retired registry commands
 * (manage_categories / manage_referrals / manage_external_ads /
 * get_revenue_summary / manage_tenants) are generated from the one
 * SUPRASOC_DOOR_OPERATIONS array: api_soc_* REST routes and
 * mcp_soc_* MCP tools, registered directly from the SupraSoc home
 * (BizHub; slug soc — SupraSub is FinHub billing servicing and no
 * "biz" home exists). Proof is in code: every surface below is
 * actually invoked, not merely named.
 */
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { OpenAPIHono } from "@hono/zod-openapi";
import {
  SUPRASOC_DOOR_OPERATIONS,
  SUPRASOC_MCP_TOOL_METADATA,
  registerSupraSocMcpTools,
  socApiNameFor,
  socMcpNameFor,
} from "@supra/soc";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { MCP_TOOLS, executeMCPTool } from "../src/mcps/openaimp";
import { V2_MCP_TOOL_METADATA } from "../src/mcps/v2/server";
import { registerV2SupraSocRoutes } from "../src/api/v2/routes/suprasocRoutes";
import { resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { DatabaseORM } from "../src/orm";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";

const EXPECTED = [
  ["manage_categories", "mcp:write"],
  ["manage_referrals", "mcp:write"],
  ["manage_external_ads", "mcp:write"],
  ["get_revenue_summary", "mcp:admin"],
  ["manage_tenants", "mcp:admin"],
] as const;

function ctx() {
  const orm = new DatabaseORM(new MockSqlStorage());
  const audit = vi.fn();
  return {
    orm,
    audit,
    context: {
      env: { AGENT_DB: new MockD1Database() },
      orm,
      sessionId: "sess-7793",
      actingLogin: () => "op@example.com",
      audit,
    } as never,
  };
}

describe("#7793 SupraSoc direct doors", () => {
  it("one operations array derives api_soc_/mcp_soc_ names, paths, scopes", () => {
    expect(SUPRASOC_DOOR_OPERATIONS.map((op) => [op.operation, op.scope])).toEqual(
      EXPECTED.map(([operation, scope]) => [operation, scope]),
    );
    for (const op of SUPRASOC_DOOR_OPERATIONS) {
      expect(op.apiName).toBe(socApiNameFor(op.operation));
      expect(op.mcpName).toBe(socMcpNameFor(op.operation));
      expect(op.path).toBe(`/api/v2/soc/${op.apiName}`);
      expect(resolveToolScope(op.mcpName) ?? op.scope).toBe(op.scope);
    }
    expect(SUPRASOC_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      EXPECTED.map(([operation]) => socMcpNameFor(operation)),
    );
    expect(V2_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      expect.arrayContaining(EXPECTED.map(([operation]) => socMcpNameFor(operation))),
    );
  });

  it("registry holds none of the five; openaimp catalog carries the direct tools", () => {
    for (const [operation] of EXPECTED) {
      expect(McpToolFactory.getTool(operation)).toBeUndefined();
      expect(McpToolFactory.getTool(socMcpNameFor(operation))).toBeUndefined();
      expect(MCP_TOOLS.map((t) => t.name)).toContain(socMcpNameFor(operation));
    }
    const commandsSrc = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    expect(commandsSrc).not.toContain("ManageCategoriesCommand");
    expect(commandsSrc).not.toContain("ManageTenantsCommand");
    expect(existsSync("src/mcps/openaimp/bizCopilotTenantCommands.ts")).toBe(false);
    expect(existsSync("archive/src/mcps/openaimp/bizCopilotTenantCommands.ts")).toBe(true);
  });

  it("executeMCPTool dispatches directly to the core (categories + revenue + tenants)", async () => {
    const { context, audit } = ctx();
    const created = await executeMCPTool(
      "mcp_soc_manage_categories",
      { action: "create", name: "Dev Tools" },
      context,
    );
    expect(created.success).toBe(true);
    expect(created.category.name).toBe("Dev Tools");
    expect(audit).toHaveBeenCalledWith(
      "category.created",
      "orchestrator",
      expect.objectContaining({ name: "Dev Tools" }),
    );

    const revenue = await executeMCPTool("mcp_soc_get_revenue_summary", {}, context);
    expect(revenue).toHaveProperty("grossRevenue");

    const referral = await executeMCPTool(
      "mcp_soc_manage_referrals",
      { action: "create", title: "T", url: "https://x.example" },
      context,
    );
    expect(referral.success).toBe(true);

    const ad = await executeMCPTool(
      "mcp_soc_manage_external_ads",
      { action: "create", title: "Ad", targetUrl: "https://ad.example" },
      context,
    );
    expect(ad.success).toBe(true);

    // Tenants: no acting login fails closed inside the executor (401
    // outcome), proving the door reached the tenant core.
    const { context: anon } = ctx();
    const outcome = await executeMCPTool(
      "mcp_soc_manage_tenants",
      { action: "list" },
      { ...(anon as object), actingLogin: undefined } as never,
    );
    expect(String(outcome)).toContain('"status":401');
  });

  it("registerSupraSocMcpTools registers all five on an MCP server and calls through", async () => {
    const registered = new Map<string, (args: unknown) => Promise<unknown>>();
    const fakeServer = {
      registerTool: (name: string, _cfg: unknown, handler: never) => {
        registered.set(name, handler);
      },
    };
    registerSupraSocMcpTools(fakeServer as never, { AGENT_DB: new MockD1Database() } as never, {
      userLogin: "op@example.com",
      principalKind: "session",
    });
    expect([...registered.keys()].sort()).toEqual(
      EXPECTED.map(([operation]) => socMcpNameFor(operation)).sort(),
    );
    const result = (await registered.get("mcp_soc_manage_categories")!({
      action: "list",
    })) as { content: Array<{ text: string }> };
    const output = JSON.parse(result.content[0].text);
    expect(output.operation).toBe("manage_categories");
    expect(output.apiName).toBe("api_soc_manage_categories");
    expect(output.data).toHaveProperty("categories");
  });

  it("API routes generated from the same array answer api_soc_* calls", async () => {
    const app = new OpenAPIHono();
    app.use("*", async (c, next) => {
      c.set("caller" as never, { userLogin: "op@example.com", principalKind: "session" } as never);
      await next();
    });
    registerV2SupraSocRoutes(app as never);
    const res = await app.request(
      "/api/v2/soc/api_soc_manage_categories",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "list" }),
      },
      { AGENT_DB: new MockD1Database() } as never,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.operation).toBe("manage_categories");
    expect(body.mcpName).toBe("mcp_soc_manage_categories");
    expect(body.data).toHaveProperty("categories");
  });
});
