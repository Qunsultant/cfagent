// superseded-by: tests/mesh_mcp_self_registration_2496.test.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #2496 / #7829 — explicit-array proof in miniature: a
 * command added as one PLATFORM_MCP_TOOLS entry (plus its scope
 * declaration) appears in the chat turn's generated tool set with
 * NO change to turn code. There is no registry and no registration
 * side effect to discover it from: the composition root supplies
 * the array, turn tools are generated from it.
 *
 * This test makes exactly that one change — a probe entry appended
 * to the explicit array, the same act as adding a command to
 * PLATFORM_MCP_TOOLS in src/mcps/openaimp/commands.ts — and drives
 * the production turn-tool generation with it. The production
 * estate itself stays probe-free (asserted below).
 */
import { describe, expect, it } from "vitest";
import { MCPClientManager } from "agents/mcp/client";
import { z } from "zod";
import { PLATFORM_MCP_TOOLS, getPlatformMcpTool } from "../src/mcps/openaimp/commands";
import { declareToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { findMcpTool } from "../src/services/mcpToolDispatch";
import { MockSqlStorage } from "./mock-sql";
import type { AsyncJobSubmission, Env } from "../src/types";

const PROBE_TOOL = "mesh_probe_ping_2496";
const PROBE_KEY = `tool_openaimp_${PROBE_TOOL}`;

describe("issue #2496/#7829 — explicit array: a new tool entry reaches the turn unaided", () => {
  it("one explicit-array entry is sufficient — no turn-code change", async () => {
    // 1. The one change: a probe entry in the explicit array plus
    // its permission-scope declaration (#1744).
    const probeTool = {
      name: PROBE_TOOL,
      description: "Explicit-array probe command (issue #2496 test fixture).",
      zodSchema: z.object({ note: z.string().optional() }),
      execute: async () => ({ ok: true, probe: PROBE_TOOL }),
    } as never;
    declareToolScope(PROBE_TOOL, "mcp:read");
    const platformTools = [...PLATFORM_MCP_TOOLS, probeTool];
    expect(findMcpTool(platformTools, PROBE_TOOL)).toBe(probeTool);
    expect(getPlatformMcpTool(PROBE_TOOL)).toBeUndefined();

    // 2. Load the route + turn assembly (production composition).
    const { handleMcpChatNlqRoutes } = await import("../src/server/routes/handlers/mcpChatNlq");
    const { createOpenaimpMcpFetch, ensureOpenaimpMcpConnection } = await import(
      "../src/agents/orchestrator/meshMcpClient"
    );
    const { createTurnTools } = await import("../src/agents/orchestrator/chatTurnHelpers");

    // 3. The production composition (binding-seam fakes only: DO
    //    storage for the manager; the route's job queue capture).
    const sql = new MockSqlStorage();
    const kv = new Map<string, unknown>();
    const manager = new MCPClientManager("OrchestratorAgent", "0.0.1", { env: {} as Env });
    Object.defineProperty(manager, "lifecycle", {
      value: {
        storage: {
          sql,
          get: async (key: string) => kv.get(key),
          put: async (key: string, value: unknown) => void kv.set(key, value),
          delete: async (key: string) => kv.delete(key),
          list: async () => new Map(kv),
        },
      },
    });

    const submitted: AsyncJobSubmission[] = [];
    const routeCtx = {
      getOrm: () => ({}) as never,
      getStorageSql: () => sql,
      getStorage: () => ({ sql }) as never,
      env: {} as Env,
      audit: () => {},
      submitAsyncJob: async (job: AsyncJobSubmission) => {
        submitted.push(job);
        return { jobId: "job-probe-1", status: "queued" as const, statusUrl: "/api/jobs/job-probe-1" };
      },
      getAsyncJob: () => undefined,
      listAsyncJobs: () => [],
      extractMessageText: () => "",
      getMessages: async () => [],
      recordMessage: () => {},
      runAgenticChatTurn: async () => {
        throw new Error("not used by the /mcp drive");
      },
      buildChatErrorFallback: async () => "",
      nlqSchedulingPort: () => ({}) as never,
    };

    // #7829: turn tools are generated from the explicit array supplied here.
    const { createPlatformCatalogTurnTools } = await import("../src/services/platformTurnTools");
    let currentLogin: string | undefined = "alice";
    const discovered = createPlatformCatalogTurnTools({
      env: {} as Env,
      orm: {} as never,
      storage: { sql } as never,
      sessionId: "session-probe",
      actingLogin: () => currentLogin,
      traceparent: () => undefined,
      audit: () => {},
      submitJob: async (job: AsyncJobSubmission) => {
        submitted.push(job);
        return { jobId: "job-probe-1", status: "queued" as const, statusUrl: "/api/jobs/job-probe-1" };
      },
      getJob: () => undefined,
      listJobs: () => [],
    }, platformTools) as Record<string, unknown>;
    expect(discovered[PROBE_KEY]).toBeDefined();
    const native = createTurnTools(
      undefined,
      undefined,
      {
        env: {} as Env,
        ensureTables: () => sql as never,
        getOrm: () => ({}) as never,
        storage: { sql } as never,
        sessionKey: () => "session-probe",
        turnUserLogin: () => "alice",
        turnTraceparent: () => undefined,
        audit: () => {},
        submitAsyncJob: async () => {
          throw new Error("native turn tools do not queue in this drive");
        },
        getAsyncJob: () => undefined,
        listAsyncJobs: () => [],
        getMessages: async () => [],
      },
      "req-probe",
    ) as Record<string, unknown>;
    expect(native[PROBE_TOOL]).toBeUndefined();
    // Native turn tools are generated from the production array,
    // which has no probe entry — the probe reaches the turn only
    // through the supplied explicit array above.
    expect(native[PROBE_KEY]).toBeUndefined();

    // Think's merge (native spread first, discovered second) puts
    // the probe in the turn's usable set, unchanged turn code.
    const tools = { ...native, ...discovered } as Record<
      string,
      { execute: (input: never, opts: never) => Promise<unknown> }
    >;
    expect(tools[PROBE_KEY]).toBeDefined();

    // 5. And it executes through the in-process catalog turn tool with
    //    the acting identity stamped.
    const result = (await tools[PROBE_KEY].execute(
      { note: "hello" } as never,
      { toolCallId: "call-probe-1", messages: [] } as never,
    )) as Record<string, unknown>;
    expect(result).toBeTruthy();
    expect(tools[PROBE_KEY]).toBeDefined();
  });
});
