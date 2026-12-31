// superseded-by: src/mcps/v2/server.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Unified v2 MCP server mounted via `@hono/mcp` (`StreamableHTTPTransport`)
 * + `@modelcontextprotocol/sdk` (`McpServer`) (#7347 / #7348 / #7349).
 *
 * Calls the exact same in-process domain services (`supraFloJobs.ts`,
 * `v2Config.ts`) as `/api/v2/*` REST routes — never calls REST over HTTP and
 * never executes async jobs on parallel `agent_mcp_jobs` / `mas_async_jobs`.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DetailedBusinessError } from "../../outcomes/outcomeAspects";
import type { Context } from "hono";
import { z } from "zod";
import { serveMcpOnHonoContext } from "./mcpHonoBridge";
import { getV2FoundationConfig } from "../../config/v2Config";
import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import {
  getSupraFloJobStatus,
  listSupraFloJobs,
  lookupSupraFloId,
  submitSupraFloJob,
} from "../../services/supraFloJobs";
import type { V2CallerState, V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import type { Env } from "../../types";
import { supraViaGatewayCatalogue } from "@supra/via";
import { supraFloAsyncJobsCatalogue } from "@supra/flo";
import { SUPRAPUB_MCP_TOOL_METADATA, registerSupraPubMcpTools } from "@supra/pub/gateway";
import {
  SupraSetGatewayRefusal,
  SupraSetSettingsFamilySchema,
  createSupraSetSettingsStore,
  readSupraSetSettings,
  writeSupraSetSettings,
} from "@supra/set";
import {
  registerSupraSetMcpTools,
  SUPRASET_MCP_TOOL_METADATA,
  SUPRASET_SETTINGS_FAMILY_OPERATIONS,
} from "@supra/set";
import { registerSupraTikMcpTools, SUPRATIK_MCP_TOOL_METADATA } from "@supra/tik";
import { registerSupraTapMcpTools, SUPRATAP_MCP_TOOL_METADATA } from "@supra/tap/gateway";
import {
  SUPRASEC_MCP_TOOL_METADATA,
  registerSupraSecMcpTools,
} from "@supra/sec";
import { registerSupraLinMcpTools, SUPRALIN_MCP_TOOL_METADATA } from "@supra/lin";
import { registerScreenerMcpTools, SCREENER_MCP_TOOL_METADATA } from "../../supra/suprares/gateway/screenerRoutes";
import { registerSupraSocMcpTools, SUPRASOC_MCP_TOOL_METADATA } from "@supra/soc";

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
    name: "via_gateway_catalogue",
    scope: "mcp:read",
    executionMode: "sync",
    description: "SupraVia HTTP gateway catalogue (dispatch groups, API + MCP surfaces).",
  },
  // SupraPub pub_* metadata derived from the operations registry.
  ...SUPRAPUB_MCP_TOOL_METADATA,
  // SupraSec mcp_sec_* metadata derived from its operations registry (#7780).
  ...SUPRASEC_MCP_TOOL_METADATA, ...SUPRATIK_MCP_TOOL_METADATA, ...SUPRATAP_MCP_TOOL_METADATA, ...SCREENER_MCP_TOOL_METADATA,
  // SupraSoc BizCopilot manage_accounts/manage_channels metadata
  // derived from its operations registry (#7466; mcp:admin gate in
  // SupraSec, metadata scope is the v2 read/write axis).
  ...SUPRASOC_MCP_TOOL_METADATA,
  {
    name: "flo_async_jobs_catalogue",
    scope: "mcp:read",
    executionMode: "sync",
    description: "SupraFlo async-jobs catalogue (estate operations, API + MCP surfaces).",
  },
  // SupraSet set_* metadata derived from its operations table (#7829).
  ...SUPRASET_MCP_TOOL_METADATA,
  // SupraLin lin_* metadata derived from its operations table (#7829).
  ...SUPRALIN_MCP_TOOL_METADATA,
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
    "via_gateway_catalogue",
    {
      description: "SupraVia HTTP gateway catalogue (dispatch groups, API + MCP surfaces).",
      inputSchema: z.object({}),
    },
    async () => jsonToolResult({ ok: true, ...supraViaGatewayCatalogue() }),
  );

  // SupraPub pub_* tools generated from the operations registry.
  registerSupraPubMcpTools(server, env, caller);
  // SupraTik mcp_tik_* tools generated from the one-schema registry (#7853).
  registerSupraTikMcpTools(server, env);
  // SupraTap mcp_tap_* tools generated from the one Zod gateway definition (#8045).
  registerSupraTapMcpTools(server, env);

  server.registerTool(
    "flo_async_jobs_catalogue",
    {
      description: "SupraFlo async-jobs catalogue (estate operations, API + MCP surfaces).",
      inputSchema: z.object({}),
    },
    async () => jsonToolResult({ ok: true, ...supraFloAsyncJobsCatalogue() }),
  );

  // SupraSet family gateway generated from the operations table (#7829).
  {
    const familyHandlers: Record<string, (args: any) => Promise<any>> = {
      set_settings_read: async ({ family }) => {
        const agentDb = resolveAgentDbBinding(env);
        if (!agentDb) {
          return jsonToolResult({ ok: false, code: "settings_unavailable", error: "SupraSet settings unavailable: AGENT_DB is not bound." });
        }
        const store = createSupraSetSettingsStore(agentDb);
        return jsonToolResult({ ok: true, ...(await readSupraSetSettings(store, caller.userLogin, family)) });
      },
      set_settings_write: async ({ family, settings }) => {
        const agentDb = resolveAgentDbBinding(env);
        if (!agentDb) {
          return jsonToolResult({ ok: false, code: "settings_unavailable", error: "SupraSet settings unavailable: AGENT_DB is not bound." });
        }
        const store = createSupraSetSettingsStore(agentDb);
        try {
          return jsonToolResult({ ok: true, ...(await writeSupraSetSettings(store, caller.userLogin, family, settings)) });
        } catch (err) {
          if (err instanceof SupraSetGatewayRefusal) {
            return jsonToolResult({ ok: false, code: err.code, error: err.message });
          }
          throw err;
        }
      },
    };
    for (const op of SUPRASET_SETTINGS_FAMILY_OPERATIONS) {
      const handler = familyHandlers[op.name];
      if (!handler) throw new DetailedBusinessError("FAILURE_UNEXPECTED_ERROR", `GATEWAY_HANDLER_MISSING: ${op.name}`);
      server.registerTool(
        op.name,
        { description: op.description, inputSchema: op.inputSchema },
        handler,
      );
    }
  }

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

  // #7577 (Thin Orchestrator slice 3) — SupraSet + SupraSec tools
  // (same zod schemas as the v2 Hono API — one schema, two surfaces).
  registerSupraSetMcpTools(server, env, caller);
  registerSupraSecMcpTools(server, env, caller);
  registerSupraLinMcpTools(server, env, caller);
  // mcp_screener_* generated from the one screener registry (#7838).
  registerScreenerMcpTools(server, env, caller);
  // SupraSoc BizCopilot tools direct-registered from the capability
  // home (#7466, #7793 — never platform commands).
  registerSupraSocMcpTools(server, env, caller);

  return server;
}

const NATIVE_V2_TOOL_NAMES = new Set(V2_MCP_TOOL_METADATA.map((t) => t.name));

export const SCANNER_MCP_TOOL_METADATA: readonly {
  name: string;
  endpoint: string;
  pricing: string;
  description: string;
}[] = [
  {
    name: "screen_options",
    endpoint: "/mcp/scanner",
    pricing: "x402 USDC",
    description: "Institutional options screener with Delta, Gamma, Theta, and IV percentile.",
  },
  {
    name: "scanner_status",
    endpoint: "/mcp/scanner",
    pricing: "free",
    description: "Check options scanner availability, pricing, and wallet config.",
  },
  {
    name: "get_scan_job",
    endpoint: "/mcp/scanner",
    pricing: "free",
    description: "Get the status or completed result of a paid asynchronous options scan.",
  },
  {
    name: "list_scan_jobs",
    endpoint: "/mcp/scanner",
    pricing: "free",
    description: "List recent paid options scans scoped to receipt token or account.",
  },
];

/** Register all PLATFORM_MCP_TOOLS domain tools onto `/mcp/v2` (#7829 explicit array). */
export async function registerLegacyMcpToolsOnV2Server(
  server: McpServer,
  env: Env,
  caller: V2CallerState,
  excludedNames: Set<string> = NATIVE_V2_TOOL_NAMES,
): Promise<number> {
  const [
    { PLATFORM_MCP_TOOLS },
    { executeMCPTool },
    { establishMcpToolContext },
    { createProductionMcpPermissionPort },
    { createObservabilitySink },
    { resolveIaaaTenant },
    { newAsyncJobId },
    { submitSupraFloMcpJob },
    { isSynchronousMcpTool },
  ] = await Promise.all([
    import("../openaimp/commands"),
    import("../openaimp/index"),
    import("@supra/sec"),
    import("@supra/sec/authz/mcpPermissionPorts"),
    import("../../observability/createObservabilityPorts"),
    import("@supra/sec"),
    import("../../services/executionTreeIds"),
    import("../../services/supraFloJobs"),
    import("../../config/asyncJobModes"),
  ]);

  let count = 0;
  for (const cmd of PLATFORM_MCP_TOOLS) {
    if (excludedNames.has(cmd.name)) continue;
    const rawSchema = cmd.zodSchema as unknown;
    const isZodObj =
      rawSchema &&
      typeof rawSchema === "object" &&
      ("shape" in rawSchema || ("_zod" in rawSchema && "safeParse" in rawSchema));
    const inputSchema = isZodObj ? (rawSchema as never) : z.object({}).passthrough();

    const handler = async (args: Record<string, unknown>) => {
      const principalKind = caller.principalKind === "session" ? ("session" as const) : ("api-key" as const);
      const principal = { kind: principalKind, login: caller.userLogin };
      const { outcome, refusal, resolveRoles } = await establishMcpToolContext(
        { principal, sessionId: caller.userLogin },
        env,
      );
      if (refusal) {
        throw new Error(await refusal.text());
      }
      const executionContext = outcome.outcome === "resolved" ? outcome.context : undefined;
      const permissionPort = resolveRoles
        ? createProductionMcpPermissionPort({ resolveRoles })
        : undefined;
      const permissionDecisionSink = createObservabilitySink(env);
      const runSync = () =>
        executeMCPTool(cmd.name, args ?? {}, {
          env,
          sessionId: caller.userLogin,
          principal,
          actingLogin: () => caller.userLogin,
          ...(executionContext ? { executionContext } : {}),
          ...(permissionPort ? { permissionPort } : {}),
          permissionDecisionSink,
          audit: () => {},
        });

      const rawEnv = env as unknown as { AGENT_DB?: unknown } | undefined;
      if (!isSynchronousMcpTool(cmd.name) && rawEnv?.AGENT_DB) {
        const tenantId = resolveIaaaTenant(env) || "global";
        const jobId = newAsyncJobId();
        const queued = await submitSupraFloMcpJob({
          env,
          jobId,
          ownerLogin: caller.userLogin,
          tenantId,
          capability: cmd.name,
          toolName: cmd.name,
          payload: { toolName: cmd.name, arguments: args ?? {} },
          traceparent: null,
          runner: runSync,
        });
        return jsonToolResult(queued);
      }

      const result = await runSync();
      return jsonToolResult(result);
    };

    try {
      server.registerTool(cmd.name, { description: cmd.description, inputSchema }, handler as never);
    } catch {
      server.registerTool(
        cmd.name,
        { description: cmd.description, inputSchema: z.object({}).passthrough() },
        handler as never,
      );
    }
    count++;
  }
  return count;
}

/** Unified discovery catalog spanning `/mcp/v2`, `/mcp`, and `/mcp/scanner`. */
export async function buildUnifiedV2McpCatalog() {
  let platformTools: Array<{ name: string; description: string; inputSchema: unknown; scope: string | null }> = [];
  let resources: unknown[] = [];
  let prompts: unknown[] = [];
  try {
    const { buildMcpCatalog } = await import("../openaimp/catalog");
    const cat = buildMcpCatalog();
    platformTools = cat.tools;
    resources = cat.resources;
    prompts = cat.prompts;
  } catch {
    // Pure Node environment without Worker runtime dependencies returns core v2 + scanner tools.
  }

  return {
    endpoints: [
      { path: "/mcp/v2", transport: "Streamable HTTP (@hono/mcp)", auth: "session | api-key | service-token | v2-jwt", mode: "unified-v2" },
      { path: "/mcp/scanner", transport: "Streamable HTTP (@hono/mcp)", auth: "public + x402", mode: "paid-scanner" },
    ],
    v2Tools: V2_MCP_TOOL_METADATA,
    platformTools,
    scannerTools: SCANNER_MCP_TOOL_METADATA,
    resources,
    prompts,
    totalTools: V2_MCP_TOOL_METADATA.length + platformTools.length + SCANNER_MCP_TOOL_METADATA.length,
  };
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
  try {
    await registerLegacyMcpToolsOnV2Server(server, c.env, caller);
  } catch {
    // Pure Node runtimes without Cloudflare Workers bindings serve native v2_* tools only.
  }
  const response = await serveMcpOnHonoContext(server, c, { enableJsonResponse: true });
  return response ?? c.json({ ok: false as const, code: "mcp_unhandled", error: "Unhandled MCP request." }, 405);
}