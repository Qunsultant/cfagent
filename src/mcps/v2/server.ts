/**
 * Unified v2 MCP server mounted via `@hono/mcp` (`StreamableHTTPTransport`)
 * + `@modelcontextprotocol/sdk` (`McpServer`) (#7347 / #7348 / #7349).
 *
 * Calls the exact same in-process domain services (`supraFloJobs.ts`,
 * `v2Config.ts`) as `/api/v2/*` REST routes — never calls REST over HTTP and
 * never executes async jobs on parallel `agent_mcp_jobs` / `mas_async_jobs`.
 */
import { StreamableHTTPTransport } from "@hono/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Context } from "hono";
import { z } from "zod";
import { getV2FoundationConfig } from "../../config/v2Config";
import {
  getSupraFloJobStatus,
  listSupraFloJobs,
  lookupSupraFloId,
  submitSupraFloJob,
} from "../../services/supraFloJobs";
import type { V2CallerState, V2HonoEnv } from "../../api/v2/authMiddleware";
import type { Env } from "../../types";

export interface V2McpToolMeta {
  name: string;
  scope: "mcp:read" | "mcp:write";
  executionMode: "sync" | "supraflo";
  description: string;
}

export const V2_MCP_TOOL_METADATA: readonly V2McpToolMeta[] = [
  {
    name: "v2_health",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Check v2 runtime health and bound capabilities.",
  },
  {
    name: "v2_whoami",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Return resolved caller identity and auth principal kind.",
  },
  {
    name: "v2_submit_job",
    scope: "mcp:write",
    executionMode: "supraflo",
    description: "Submit a discrete SupraFlo job (runs via DiscreteJobWorkflow or inline SupraFlo executor).",
  },
  {
    name: "v2_list_jobs",
    scope: "mcp:read",
    executionMode: "sync",
    description: "List SupraFlo run records from D1 job_run_records.",
  },
  {
    name: "v2_get_job_status",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Get status of a SupraFlo run by runId.",
  },
  {
    name: "v2_resolve_id",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Resolve a canonical run:, derived stage:/step:/event:, or alias ID via D1 mas_runs.",
  },
];

function jsonToolResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
  };
}

/** Build an `McpServer` bound to one authenticated request's `env` + `caller`. */
export function createV2McpServer(env: Env, caller: V2CallerState): McpServer {
  const cfg = getV2FoundationConfig();
  const server = new McpServer({
    name: cfg.mcpServerName,
    version: cfg.mcpServerVersion,
  });

  server.registerTool(
    "v2_health",
    {
      description: "Check v2 runtime health and bound capabilities.",
      inputSchema: z.object({}),
    },
    async () => {
      const hasWorkersGlobal = typeof (globalThis as Record<string, unknown>).WebSocketPair !== "undefined";
      const raw = env as unknown as Record<string, unknown> | undefined;
      return jsonToolResult({
        ok: true,
        service: cfg.mcpServerName,
        version: cfg.mcpServerVersion,
        runtime: hasWorkersGlobal ? "cloudflare-workers" : "node",
        bindings: {
          d1: Boolean(raw?.AGENT_DB),
          supraFloWorkflow: Boolean(raw?.DISCRETE_JOB_WORKFLOW),
        },
      });
    },
  );

  server.registerTool(
    "v2_whoami",
    {
      description: "Return resolved caller identity and auth principal kind.",
      inputSchema: z.object({}),
    },
    async () =>
      jsonToolResult({
        authenticated: true,
        userLogin: caller.userLogin,
        principalKind: caller.principalKind,
      }),
  );

  server.registerTool(
    "v2_submit_job",
    {
      description: "Submit a discrete SupraFlo job (never uses legacy waitUntil job tables).",
      inputSchema: z.object({
        job: z.string().min(1).describe("Registered SupraFlo discrete job id"),
        trigger: z.enum(["scheduled", "manual", "triggered", "copilot", "autopilot"]).optional(),
        scheduleId: z.string().min(1).optional(),
      }),
    },
    async (args) => {
      const result = await submitSupraFloJob({
        env,
        job: args.job,
        userLogin: caller.userLogin,
        trigger: args.trigger,
        scheduleId: args.scheduleId,
      });
      return jsonToolResult({ ok: true, ...result });
    },
  );

  server.registerTool(
    "v2_list_jobs",
    {
      description: "List SupraFlo run records from D1 job_run_records.",
      inputSchema: z.object({
        jobId: z.string().min(1).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
    },
    async (args) => {
      const out = await listSupraFloJobs({ env, jobId: args.jobId, limit: args.limit });
      return jsonToolResult({ ok: true, ...out });
    },
  );

  server.registerTool(
    "v2_get_job_status",
    {
      description: "Get status of a SupraFlo run by runId.",
      inputSchema: z.object({
        runId: z.string().min(1).describe("SupraFlo run:<time>-<counter> or workflow id"),
      }),
    },
    async (args) => {
      const out = await getSupraFloJobStatus({ env, runId: args.runId });
      return jsonToolResult({ ok: true, ...out });
    },
  );

  server.registerTool(
    "v2_resolve_id",
    {
      description: "Resolve a canonical run:, derived, or alias ID via D1 mas_runs.",
      inputSchema: z.object({
        id: z.string().min(1).describe("ID to resolve"),
      }),
    },
    async (args) => {
      const out = await lookupSupraFloId({ env, id: args.id });
      return jsonToolResult({ ok: true, ...out });
    },
  );

  return server;
}

/** Handle `/mcp/v2` Streamable HTTP requests inside Hono via `@hono/mcp`. */
export async function handleV2McpHonoRequest(c: Context<V2HonoEnv>): Promise<Response> {
  const caller = c.get("caller");
  if (!caller) {
    return c.json(
      { ok: false as const, code: "unauthenticated", error: "Authentication is required for /mcp/v2." },
      401,
    );
  }
  const server = createV2McpServer(c.env, caller);
  const transport = new StreamableHTTPTransport({ enableJsonResponse: true });
  await server.connect(transport);
  const response = await transport.handleRequest(c);
  return response ?? c.json({ ok: false as const, code: "mcp_unhandled", error: "Unhandled MCP request." }, 405);
}
