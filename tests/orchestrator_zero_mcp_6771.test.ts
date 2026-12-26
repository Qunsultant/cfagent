// @vitest-environment node
/**
 * Issue #6771 (Epic #6765, Slice 4 — FS-7 Agentic capabilities):
 * Verifies OrchestratorAgent, AiSearchAgent, and DO route/job modules have
 * zero MCP route handlers, zero `this.mcp` client discovery, and zero
 * `RemoteMcpClient` usage, while chat turns still receive `tool_openaimp_*`
 * catalog tools in-process via `createPlatformCatalogTurnTools`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PLATFORM_MCP_TOOLS } from "../src/mcps/openaimp/commands";
import {
  createPlatformCatalogTurnTools,
  OPENAIMP_MCP_TOOL_PREFIX,
} from "../src/services/platformTurnTools";
import type { Env } from "../src/types";

describe("DO MCP removal (#6771)", () => {
  it("removes this.mcp, waitForMcpConnections, ensureMeshMcpDiscovery, and meshMcpClient from OrchestratorAgent", () => {
    const src = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    expect(src).not.toContain("waitForMcpConnections");
    expect(src).not.toContain("ensureMeshMcpDiscovery");
    expect(src).not.toContain("meshMcpClient");
    expect(src).not.toContain("this.mcp");
  });

  it("removes /mcp route handling and src/mcps/ imports from mcpChatNlq.ts and asyncJobs.ts", () => {
    const mcpChatNlq = readFileSync("src/server/routes/handlers/mcpChatNlq.ts", "utf8");
    const asyncJobs = readFileSync("src/supra/supraflo/core/asyncJobs.ts", "utf8");
    expect(mcpChatNlq).not.toContain("handleOpenaimpMcpHttpRequest");
    expect(mcpChatNlq).not.toMatch(/from\s+["'][^"']*mcps\//);
    expect(asyncJobs).not.toMatch(/from\s+["'][^"']*mcps\//);
  });

  it("removes RemoteMcpClient and AI_SEARCH_MCP_ENDPOINT fallback from AiSearchAgent paths", () => {
    const aiSearchPaths = readFileSync("src/agents/aiSearchPaths.ts", "utf8");
    expect(aiSearchPaths).not.toMatch(/from\s+["'][^"']*mcpClient/);
    expect(aiSearchPaths).not.toContain("RemoteMcpClient.callTool");
    expect(aiSearchPaths).not.toContain("env.AI_SEARCH_MCP_ENDPOINT");
  });

  it("provides tool_openaimp_* catalog tools in-process for chat turns without this.mcp", async () => {
    const tools = createPlatformCatalogTurnTools(
      {
        env: {} as Env,
        orm: undefined,
        sessionId: "turn-session",
        actingLogin: () => undefined,
        audit: () => {},
      },
      PLATFORM_MCP_TOOLS,
    ) as Record<string, { execute: (input: never, opts: never) => Promise<unknown> }>;

    expect(tools[`${OPENAIMP_MCP_TOOL_PREFIX}list_database_tables`]).toBeDefined();
    expect(tools[`${OPENAIMP_MCP_TOOL_PREFIX}stock_copilot_status`]).toBeDefined();

    await expect(
      tools[`${OPENAIMP_MCP_TOOL_PREFIX}list_database_tables`].execute(
        {} as never,
        { toolCallId: "c1", messages: [] } as never,
      ),
    ).rejects.toMatchObject({
      code: "FAILURE_MCP_PERMISSION_DENIED",
      context: { detail: expect.stringContaining("MESH_MCP_IDENTITY_REQUIRED") },
    });
  });
});
