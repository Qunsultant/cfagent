/**
 * #7793 records/data slice — call-proving pin for the SupraRec
 * direct doors. The nine operations that ran as
 * PlatformCommandRegistry commands (list_database_tables,
 * query_table_data, manage_session_memory, get_audit_events,
 * agentdb.chain.status, agentdb.jobs.history,
 * agentdb.audit.history, agentdb.reports.list, agentdb.trace.get)
 * now execute only through the one SupraRec operations registry:
 * api_rec_* / mcp_rec_* from the same schema, registered directly
 * on the MCP server and generated into the v2 API routes.
 * Naming a door is not proof — these tests invoke the handlers.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import { readFileSync } from "node:fs";
import {
  SUPRAREC_DOOR_CATALOGUE,
  SUPRAREC_DOOR_OPERATIONS,
  SUPRAREC_MCP_TOOL_METADATA,
  executeSupraRecOperation,
  isSupraRecTool,
  registerSupraRecMcpTools,
  supraRecApiNameFor,
  supraRecMcpNameFor,
} from "@supra/rec";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { MCP_TOOLS, executeMCPTool } from "../src/mcps/openaimp/index";
import { V2_MCP_TOOL_METADATA } from "../src/mcps/v2/server";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../src/config/asyncJobModes";

const OLD_NAMES = [
  "list_database_tables",
  "query_table_data",
  "manage_session_memory",
  "get_audit_events",
  "agentdb.chain.status",
  "agentdb.jobs.history",
  "agentdb.audit.history",
  "agentdb.reports.list",
  "agentdb.trace.get",
];

function fakeOrm() {
  const memory = new Map<string, { key: string; value: string; updatedAt: string }>();
  return {
    listTables: () => [{ name: "mas_categories", rowCount: 1, columns: [] }],
    getTableData: (tableName: string) => ({ tableName, rows: [{ id: 1 }], total: 1 }),
    memory: {
      findMany: () => [...memory.values()],
      findById: (key: string) => memory.get(key),
      create: (row: { key: string; value: string; updatedAt: string }) => {
        memory.set(row.key, row);
        return row;
      },
      update: (key: string, patch: { value: string; updatedAt: string }) => {
        const row = { key, ...patch };
        memory.set(key, row);
        return row;
      },
      delete: (key: string) => memory.delete(key),
      clear: () => memory.clear(),
    },
  } as never;
}

describe("SupraRec direct doors (#7793)", () => {
  it("one registry: 9 operations, identical api_rec_/mcp_rec_ remainder, derived catalogue+metadata", () => {
    expect(SUPRAREC_DOOR_OPERATIONS).toHaveLength(9);
    for (const op of SUPRAREC_DOOR_OPERATIONS) {
      expect(op.apiName).toBe(supraRecApiNameFor(op.operation));
      expect(op.mcpName).toBe(supraRecMcpNameFor(op.operation));
      expect(op.apiName.replace("api_rec_", "")).toBe(op.mcpName.replace("mcp_rec_", ""));
      expect(op.path).toBe("/api/v2/rec/" + op.apiName);
      expect(isSupraRecTool(op.mcpName)).toBe(true);
      // Scope preserved from the retired command, static declaration renamed.
      expect(MCP_TOOL_SCOPES[op.mcpName]).toBe(op.scope);
    }
    expect(SUPRAREC_DOOR_CATALOGUE.map((o) => o.mcpName)).toEqual(
      SUPRAREC_DOOR_OPERATIONS.map((o) => o.mcpName),
    );
    expect(SUPRAREC_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      SUPRAREC_DOOR_OPERATIONS.map((o) => o.mcpName),
    );
    // Derived metadata is composed into the v2 MCP server catalogue.
    for (const meta of SUPRAREC_MCP_TOOL_METADATA) {
      expect(V2_MCP_TOOL_METADATA).toContainEqual(meta);
    }
    // Admin scope is not flattened to read.
    expect(MCP_TOOL_SCOPES["mcp_rec_list_database_tables"]).toBe("mcp:admin");
    expect(MCP_TOOL_SCOPES["mcp_rec_query_table_data"]).toBe("mcp:admin");
    expect(MCP_TOOL_SCOPES["mcp_rec_get_audit_events"]).toBe("mcp:admin");
    expect(MCP_TOOL_SCOPES["mcp_rec_manage_session_memory"]).toBe("mcp:write");
    // AgentDB reads stay synchronous under their door names.
    for (const op of SUPRAREC_DOOR_OPERATIONS.filter((o) => o.operation.startsWith("agentdb_"))) {
      expect(isSynchronousMcpTool(op.mcpName), op.mcpName).toBe(true);
    }
  });

  it("no command remains: old names and door names are absent from the registry, present in the MCP catalog", () => {
    for (const old of OLD_NAMES) {
      expect(McpToolFactory.getTool(old), old).toBeUndefined();
      expect(MCP_TOOLS.map((t) => t.name)).not.toContain(old);
    }
    for (const op of SUPRAREC_DOOR_OPERATIONS) {
      expect(McpToolFactory.getTool(op.mcpName), op.mcpName).toBeUndefined();
      expect(MCP_TOOLS.map((t) => t.name)).toContain(op.mcpName);
    }
  });

  it("door handlers actually execute the moved core (tables, query gate, memory)", async () => {
    const orm = fakeOrm();
    const audit = vi.fn();
    const tables = (await executeSupraRecOperation(
      "mcp_rec_list_database_tables",
      {},
      { env: {} as never, orm, sessionId: "s1", audit },
    )) as { count: number; tables: Array<{ name: string }> };
    expect(tables.tables[0].name).toBe("mas_categories");

    const rows = (await executeSupraRecOperation(
      "mcp_rec_query_table_data",
      { tableName: "mas_categories" },
      { env: {} as never, orm, sessionId: "s1", audit },
    )) as { total: number };
    expect(rows.total).toBe(1);
    await expect(
      executeSupraRecOperation(
        "mcp_rec_query_table_data",
        { tableName: "mas_settings" },
        { env: {} as never, orm, sessionId: "s1", audit },
      ),
    ).rejects.toThrow(/not in ALLOWED_QUERY_TABLES/);

    const remembered = (await executeSupraRecOperation(
      "mcp_rec_manage_session_memory",
      { action: "remember", key: "k1", value: "v1" },
      { env: {} as never, orm, sessionId: "s1", audit },
    )) as { stored: boolean };
    expect(remembered.stored).toBe(true);
    expect(audit).toHaveBeenCalledWith("memory.remembered", "memory", { key: "k1", value: "v1" });
    const listed = (await executeSupraRecOperation(
      "mcp_rec_manage_session_memory",
      { action: "list" },
      { env: {} as never, orm, sessionId: "s1", audit },
    )) as { count: number };
    expect(listed.count).toBe(1);
  });

  it("AgentDB door dispatch reaches the projection reads (unavailable store, trace shape)", async () => {
    await expect(
      executeSupraRecOperation(
        "mcp_rec_agentdb_chain_status",
        { chainId: "c1" },
        { env: {} as never, sessionId: "s1", audit: vi.fn() },
      ),
    ).rejects.toThrow(/unavailable/);
    await expect(
      executeSupraRecOperation(
        "mcp_rec_agentdb_trace_get",
        { traceId: "not-a-trace" },
        { env: {} as never, sessionId: "s1", audit: vi.fn() },
      ),
    ).rejects.toThrow(/W3C trace id/);
    // Schema is the one schema: a missing chainId never reaches the core.
    await expect(
      executeSupraRecOperation(
        "mcp_rec_agentdb_jobs_history",
        {},
        { env: {} as never, sessionId: "s1", audit: vi.fn() },
      ),
    ).rejects.toThrow();
  });

  it("registerSupraRecMcpTools registers all 9 directly and the tool handler executes", async () => {
    const registered = new Map<string, (args: unknown) => Promise<any>>();
    const server = {
      registerTool: (name: string, _cfg: unknown, handler: (args: unknown) => Promise<any>) => {
        registered.set(name, handler);
      },
    };
    registerSupraRecMcpTools(server as never, { AGENT_DB: {} } as never, { userLogin: "tester" });
    expect([...registered.keys()].sort()).toEqual(
      SUPRAREC_DOOR_OPERATIONS.map((o) => o.mcpName).sort(),
    );
    const out = await registered.get("mcp_rec_list_database_tables")!({});
    const payload = JSON.parse(out.content[0].text);
    expect(payload.apiName).toBe("api_rec_list_database_tables");
    expect(payload.mcpName).toBe("mcp_rec_list_database_tables");
    expect(payload.data.count).toBeGreaterThan(0);
  });

  it("openaimp executeMCPTool dispatches the door (chat-turn discovery surface), gated", async () => {
    const out = (await executeMCPTool(
      "mcp_rec_list_database_tables",
      {},
      {
        env: {} as never,
        orm: fakeOrm(),
        sessionId: "s1",
        audit: vi.fn(),
      },
    )) as { tables: Array<{ name: string }> };
    expect(out.tables[0].name).toBe("mas_categories");
  });

  it("API routes generate from the same array; agent adapter has no factory import", () => {
    const routes = readFileSync("src/api/v2/routes/suprarecRoutes.ts", "utf8");
    expect(routes).toContain("for (const op of SUPRAREC_DOOR_OPERATIONS)");
    const app = readFileSync("src/api/v2/app.ts", "utf8");
    expect(app).toContain("registerV2SupraRecRoutes(app)");
    const adapter = readFileSync("src/agents/mcpAdapter.ts", "utf8");
    expect(adapter).not.toMatch(/import\s*\{[^}]*McpToolFactory/);
    expect(adapter).toContain("mcp_rec_manage_session_memory");
    const commands = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    expect(commands).not.toContain("agentDbReadCommands");
    const turnTools = readFileSync("src/services/platformTurnTools.ts", "utf8");
    expect(turnTools).toContain("SUPRAREC_DOOR_OPERATIONS");
    expect(turnTools).toContain("executeSupraRecOperation");
  });
});
