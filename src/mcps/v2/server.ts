/**
 * Unified v2 MCP server mounted via `@hono/mcp` (`StreamableHTTPTransport`)
 * + `@modelcontextprotocol/sdk` (`McpServer`) (#7347 / #7348 / #7349).
 *
 * Calls the exact same in-process domain services (`supraFloJobs.ts`,
 * `v2Config.ts`) as `/api/v2/*` REST routes — never calls REST over HTTP and
 * never executes async jobs on parallel `agent_mcp_jobs` / `mas_async_jobs`.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Context } from "hono";
import { z } from "zod";
import { serveMcpOnHonoContext } from "./mcpHonoBridge";
import { getV2FoundationConfig } from "../../config/v2Config";
import {
  getSupraFloJobStatus,
  listSupraFloJobs,
  lookupSupraFloId,
  submitSupraFloJob,
} from "../../supra/supraflo/doors/supraFloJobs";
import type { V2CallerState, V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import type { Env } from "../../types";
import type { McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import { supraViaDoorCatalogue } from "../../supra/supravia/doorCatalogue";
import { supraFloAsyncJobsCatalogue } from "@supra/flo";
import { SUPRAPUB_MCP_TOOL_METADATA, registerSupraPubMcpTools } from "@supra/pub/doors";
import { SUPRARSI_BROWSER_MCP_TOOL_METADATA, registerSupraRsiBrowserMcpTools } from "../../supra/suprarsi/doors/browserToolMcpTools";
import {
  SupraSetDoorRefusal,
  SupraSetSettingsFamilySchema,
  createSupraSetSettingsStore,
  readSupraSetSettings,
  writeSupraSetSettings,
} from "@supra/set";
import { registerSupraSetMcpTools } from "@supra/set";
import { registerSupraTikMcpTools, SUPRATIK_MCP_TOOL_METADATA } from "@supra/tik";
import { registerSupraTapMcpTools, SUPRATAP_MCP_TOOL_METADATA } from "@supra/tap/doors";
import { registerSupraSocMcpTools, SUPRASOC_MCP_TOOL_METADATA } from "@supra/soc";
import {
  SUPRASEC_MCP_TOOL_METADATA,
  registerSupraSecMcpTools,
} from "@supra/sec";
import { registerSupraLinMcpTools } from "@supra/lin";
import { registerScreenerMcpTools, SCREENER_MCP_TOOL_METADATA } from "../../supra/suprares/doors/screenerRoutes";
import {
  registerOptionsCopilotMcpTools,
  OPTIONS_COPILOT_MCP_TOOL_METADATA,
} from "../../supra/suprares/doors/optionsCopilotMcpTools";
import {
  registerStockCopilotMcpTools,
  STOCK_COPILOT_MCP_TOOL_METADATA,
} from "../../supra/suprares/doors/stockCopilotMcpTools";
import { registerSupraSocBizMcpTools, SUPRASOC_BIZ_MCP_TOOL_METADATA } from "@supra/soc";
import { registerOptionsMcpTools, OPTIONS_MCP_TOOL_METADATA } from "../../supra/suprares/doors/optionsRoutes";
import {
  registerTradingMcpTools,
  TRADING_MCP_TOOL_METADATA,
} from "@supra/exe";
import {
  registerSupraDocMcpTools,
  SUPRADOC_MCP_TOOL_METADATA,
} from "@supra/doc";

export interface V2McpToolMeta {
  name: string;
  scope: McpScope;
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
    name: "via_door_catalogue",
    scope: "mcp:read",
    executionMode: "sync",
    description: "SupraVia HTTP door catalogue (dispatch groups, API + MCP surfaces).",
  },
  // SupraPub pub_* metadata derived from the operations registry.
  ...SUPRAPUB_MCP_TOOL_METADATA,
  // SupraSec mcp_sec_* metadata derived from its operations registry (#7780).
  ...SUPRASEC_MCP_TOOL_METADATA, ...SUPRATIK_MCP_TOOL_METADATA, ...SUPRATAP_MCP_TOOL_METADATA, ...SCREENER_MCP_TOOL_METADATA, ...OPTIONS_MCP_TOOL_METADATA,
  // SupraRes Options Copilot tools direct-registered from the
  // capability home (#8127 — never platform commands).
  ...OPTIONS_COPILOT_MCP_TOOL_METADATA,
  // SupraRes Stock Copilot tools direct-registered from the
  // capability home (#8129 6d-1 — never platform commands).
  ...STOCK_COPILOT_MCP_TOOL_METADATA,
  ...TRADING_MCP_TOOL_METADATA,
  ...SUPRADOC_MCP_TOOL_METADATA,
  ...SUPRARSI_BROWSER_MCP_TOOL_METADATA,
  // SupraSoc BizCopilot manage_accounts/manage_channels metadata
  // derived from its operations registry (#7466; mcp:admin gate in
  // SupraSec, metadata scope is the v2 read/write axis).
  ...SUPRASOC_MCP_TOOL_METADATA,
  ...OPTIONS_MCP_TOOL_METADATA,
  ...SUPRASOC_BIZ_MCP_TOOL_METADATA,
  {
    name: "flo_async_jobs_catalogue",
    scope: "mcp:read",
    executionMode: "sync",
    description: "SupraFlo async-jobs catalogue (estate operations, API + MCP surfaces).",
  },
  {
    name: "set_settings_read",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Read a SupraSet settings family (stored values, recorded defaults, key list).",
  },
  {
    name: "set_settings_write",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Write a SupraSet settings family batch (validated by name; refused batch writes nothing).",
  },
  {
    name: "set_door_catalogue",
    scope: "mcp:read",
    executionMode: "sync",
    description: "SupraSet door catalogue (settings estate, API + MCP surfaces).",
  },
  {
    name: "set_get_setting",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Read one global managed setting from D1 mas_settings (null when absent).",
  },
  {
    name: "set_write_setting",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Write one global managed setting (platform-admin only).",
  },
  {
    name: "set_get_copilot_setting",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Read one per-login stock-copilot setting (own login, or platform admin).",
  },
  {
    name: "set_write_copilot_setting",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Write one per-login stock-copilot setting (own login, or platform admin).",
  },
  {
    name: "set_get_report_dispatch_hitl",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Read the report-dispatch HITL flag (default ON).",
  },
  {
    name: "set_write_report_dispatch_hitl",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Set the report-dispatch HITL flag (platform-admin only).",
  },
  {
    name: "set_get_report_confirmation_ttl",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Read the report-confirmation TTL in ms (default 24h).",
  },
  {
    name: "set_write_report_confirmation_ttl",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Set the report-confirmation TTL in ms (platform-admin only).",
  },
  {
    name: "set_get_research_config",
    scope: "mcp:read",
    executionMode: "sync",
    description: "Read the effective research config (stored overrides over defaults).",
  },
  {
    name: "set_write_research_config",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Write a research-config patch (platform-admin only).",
  },
  {
    name: "set_notify_settings_changed",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Deliver a settings-change notification (fact only — the subscriber re-resolves the selection).",
  },
  {
    name: "lin_door_catalogue",
    scope: "mcp:read",
    executionMode: "sync",
    description: "SupraLin door catalogue (reconciles + audit estate, API + MCP surfaces).",
  },
  {
    name: "lin_record_audit_event",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Record one audit event in D1 mas_events through the SupraLin audit door (platform-admin only).",
  },
  {
    name: "lin_reconcile_usage_events",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Reconcile usage events Worker-side over the D1 primary store (platform-admin only).",
  },
  {
    name: "lin_reconcile_shard_jobs",
    scope: "mcp:write",
    executionMode: "sync",
    description: "Reconcile terminal rails jobs into the shard-job projection (platform-admin only).",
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
    "via_door_catalogue",
    {
      description: "SupraVia HTTP door catalogue (dispatch groups, API + MCP surfaces).",
      inputSchema: z.object({}),
    },
    async () => jsonToolResult({ ok: true, ...supraViaDoorCatalogue() }),
  );

  // SupraPub pub_* tools generated from the operations registry.
  registerSupraPubMcpTools(server, env, caller);
  // SupraTik mcp_tik_* tools generated from the one-schema registry (#7853).
  registerSupraTikMcpTools(server, env);
  // SupraTap mcp_tap_* tools generated from the one Zod door definition (#8045).
  registerSupraTapMcpTools(server, env);
  // SupraSoc mcp_soc_* tools generated from the one-schema registry (#7793).
  registerSupraSocBizMcpTools(server, env, caller);

  server.registerTool(
    "flo_async_jobs_catalogue",
    {
      description: "SupraFlo async-jobs catalogue (estate operations, API + MCP surfaces).",
      inputSchema: z.object({}),
    },
    async () => jsonToolResult({ ok: true, ...supraFloAsyncJobsCatalogue() }),
  );

  server.registerTool(
    "set_settings_read",
    {
      description: "Read a SupraSet settings family (stored values, recorded defaults, key list).",
      inputSchema: z.object({ family: SupraSetSettingsFamilySchema }),
    },
    async ({ family }) => {
      if (!env.AGENT_DB) {
        return jsonToolResult({ ok: false, code: "settings_unavailable", error: "SupraSet settings unavailable: AGENT_DB is not bound." });
      }
      const store = createSupraSetSettingsStore(env.AGENT_DB);
      return jsonToolResult({ ok: true, ...(await readSupraSetSettings(store, caller.userLogin, family)) });
    },
  );

  server.registerTool(
    "set_settings_write",
    {
      description: "Write a SupraSet settings family batch (validated by name; refused batch writes nothing).",
      inputSchema: z.object({
        family: SupraSetSettingsFamilySchema,
        settings: z.record(z.string(), z.string()),
      }),
    },
    async ({ family, settings }) => {
      if (!env.AGENT_DB) {
        return jsonToolResult({ ok: false, code: "settings_unavailable", error: "SupraSet settings unavailable: AGENT_DB is not bound." });
      }
      const store = createSupraSetSettingsStore(env.AGENT_DB);
      try {
        return jsonToolResult({ ok: true, ...(await writeSupraSetSettings(store, caller.userLogin, family, settings)) });
      } catch (err) {
        if (err instanceof SupraSetDoorRefusal) {
          return jsonToolResult({ ok: false, code: err.code, error: err.message });
        }
        throw err;
      }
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

  // #7577 (Thin Orchestrator slice 3) — SupraSet + SupraSec tools
  // (same zod schemas as the v2 Hono API — one schema, two surfaces).
  registerSupraSetMcpTools(server, env, caller);
  registerSupraSecMcpTools(server, env, caller);
  registerSupraLinMcpTools(server, env, caller);
  // mcp_screener_* generated from the one screener registry (#7838).
  registerScreenerMcpTools(server, env, caller);
  registerOptionsCopilotMcpTools(server, env, caller);
  registerStockCopilotMcpTools(server, env, caller);
  registerTradingMcpTools(server, env, caller);
  registerSupraDocMcpTools(server, env, caller);
  registerSupraRsiBrowserMcpTools(server, env, caller);
  // SupraSoc BizCopilot tools direct-registered from the capability
  // home (#7466, #7793 — never platform commands).
  registerSupraSocMcpTools(server, env, caller);
  // mcp_options_* generated from the one options registry (#8031).
  registerOptionsMcpTools(server, env, caller);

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

/** Register all PlatformCommandRegistry / McpToolFactory domain tools onto `/mcp/v2`. */
export async function registerLegacyMcpToolsOnV2Server(
  server: McpServer,
  env: Env,
  caller: V2CallerState,
  excludedNames: Set<string> = NATIVE_V2_TOOL_NAMES,
): Promise<number> {
  const [
    { McpToolFactory },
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
    import("../../supra/supraflo/doors/supraFloJobs"),
    import("../../supra/supraflo/core/asyncJobModes"),
  ]);

  // Resources/prompts: same definitions + reader the legacy server
  // serves (src/mcps/openaimp/handler.ts) — registered on the v2
  // server so every catalogued resource/prompt performs on /mcp/v2
  // (#8534). Dynamic import keeps the heavy legacy graph out of the
  // native v2 module load, exactly like the tool registration below.
  const { MCP_RESOURCES, MCP_PROMPTS, readMCPResource } = await import("../openaimp/index");
  for (const resource of MCP_RESOURCES) {
    server.registerResource(
      resource.name,
      resource.uri,
      { description: resource.description, mimeType: resource.mimeType },
      async (uri) => {
        const read = await readMCPResource(uri.href, { env, sessionId: caller.userLogin });
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: read.mimeType ?? resource.mimeType ?? "application/json",
              text: read.text,
            },
          ],
        };
      },
    );
  }
  for (const prompt of MCP_PROMPTS) {
    const argsSchema: Record<string, z.ZodTypeAny> = {};
    for (const arg of prompt.arguments ?? []) {
      argsSchema[arg.name] = arg.required ? z.string() : z.string().optional();
    }
    server.registerPrompt(
      prompt.name,
      { description: prompt.description, argsSchema },
      async () => ({
        description: prompt.description,
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `Execute workflow for prompt template: ${prompt.name}.`,
            },
          },
        ],
      }),
    );
  }

  let count = 0;
  for (const cmd of McpToolFactory.getAllTools()) {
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

/**
 * Unified discovery catalog spanning `/mcp/v2` and `/mcp/scanner`
 * (#8534). The tool/resource/prompt lists are derived from the
 * ACTUAL registered server — an in-process MCP client lists what
 * `createV2McpServer` + legacy registration really serve — so the
 * Explorer catalogue can never advertise an endpoint that does not
 * perform, and never hide one that does. One registry truth, one
 * shape ({server, tools, resources, prompts}); legacy per-surface
 * fields are retired (#7800). Legacy registration
 * failure is surfaced as `legacyRegistrationError` and its tools
 * are simply absent — never advertised-but-uncallable.
 */
export async function buildUnifiedV2McpCatalog(env?: Env, caller?: V2CallerState) {
  const cfg = getV2FoundationConfig();
  const effectiveCaller: V2CallerState =
    caller ?? ({ userLogin: "catalog", principalKind: "session" } as V2CallerState);
  const server = createV2McpServer(env as Env, effectiveCaller);
  let legacyRegistrationError: string | null = null;
  try {
    await registerLegacyMcpToolsOnV2Server(server, env as Env, effectiveCaller);
  } catch (err) {
    legacyRegistrationError = err instanceof Error ? err.message : String(err);
  }

  const [{ Client }, { InMemoryTransport }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"),
    import("@modelcontextprotocol/sdk/inMemory.js"),
  ]);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "cfagent-catalog", version: cfg.mcpServerVersion });
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  try {
    const [toolsResult, resourcesResult, promptsResult] = await Promise.all([
      client.listTools(),
      client.listResources().catch(() => ({ resources: [] })),
      client.listPrompts().catch(() => ({ prompts: [] })),
    ]);
    const scopeByName = new Map<string, string>(
      V2_MCP_TOOL_METADATA.map((t) => [t.name, t.scope]),
    );
    try {
      const { buildMcpCatalog } = await import("../openaimp/catalog");
      for (const tool of buildMcpCatalog().tools) {
        if (tool.scope && !scopeByName.has(tool.name)) scopeByName.set(tool.name, tool.scope);
      }
    } catch {
      // Scope is catalogue grouping only; absence never hides a tool.
    }
    const tools = toolsResult.tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: {
        type: "object" as const,
        properties: (tool.inputSchema?.properties ?? {}) as Record<string, unknown>,
        ...(tool.inputSchema?.required ? { required: tool.inputSchema.required } : {}),
      },
      scope: scopeByName.get(tool.name) ?? null,
    }));
    const resources = resourcesResult.resources.map((resource) => ({
      uri: resource.uri,
      name: resource.name,
      description: resource.description ?? "",
      mimeType: resource.mimeType ?? "application/json",
    }));
    const prompts = promptsResult.prompts.map((prompt) => ({
      name: prompt.name,
      description: prompt.description ?? "",
      arguments: (prompt.arguments ?? []).map((arg) => ({
        name: arg.name,
        description: arg.description ?? "",
        required: arg.required ?? false,
      })),
    }));
    // Issue #7800: ONE catalogue shape — server/tools/resources/
    // prompts (+ legacyRegistrationError). Legacy per-surface fields
    // (endpoints/v2Tools/platformTools/scannerTools/totalTools) are
    // retired, no dual shape/alias; scanner tools fold into tools.
    const scannerTools = SCANNER_MCP_TOOL_METADATA.filter(
      (t) => !tools.some((tool) => tool.name === t.name),
    ).map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: { type: "object" as const, properties: {} },
      scope: null,
    }));
    return {
      server: {
        name: cfg.mcpServerName,
        title: cfg.mcpServerName,
        version: cfg.mcpServerVersion,
        protocolVersion: cfg.mcpProtocolVersion,
      },
      tools: [...tools, ...scannerTools],
      resources,
      prompts,
      legacyRegistrationError,
    };
  } finally {
    await client.close().catch(() => {});
    await server.close().catch(() => {});
  }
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
  } catch (err) {
    // Native v2 tools still serve; the catalog derives from the
    // registered server and surfaces this error instead of
    // advertising uncallable legacy tools (#8534).
    console.error("mcp/v2 legacy registration failed", err);
  }
  const response = await serveMcpOnHonoContext(server, c, { enableJsonResponse: true });
  return response ?? c.json({ ok: false as const, code: "mcp_unhandled", error: "Unhandled MCP request." }, 405);
}