/**
 * SupraRec one-schema door registry (#7793), following the SupraTik
 * doors/operations.ts pattern: api_rec_<operation> (Hono/OpenAPI)
 * and mcp_rec_<operation> (MCP tool) share the identical remainder,
 * generated from this one registry. Slug: `rec`.
 *
 * These nine operations moved off PlatformCommandRegistry — the
 * records/data commands list_database_tables, query_table_data,
 * manage_session_memory, get_audit_events (commands.ts +
 * platformDomainCommands.ts bootstrap registrations) and the
 * AgentDB projection reads agentdb.chain.status,
 * agentdb.jobs.history, agentdb.audit.history,
 * agentdb.reports.list, agentdb.trace.get
 * (agentDbReadCommands.ts, archived path-mirrored). No command,
 * registry entry, alias or fallback remains: the MCP server
 * registers these tools directly from this home, the v2 API routes
 * generate from the same array, and in-process consumers (REST
 * bridge routes, the agent memory helpers, the queued mcp.tool
 * executor) call executeSupraRecOperation — the door, never a
 * command.
 *
 * Scope is preserved from the retired commands, not flattened to
 * read/write: schema introspection, table query and audit events
 * stay mcp:admin; session memory stays mcp:write; AgentDB reads
 * stay mcp:read (static declarations in mcpPermissionPorts,
 * renamed with the tools).
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  declareToolScope,
  resolveToolScope,
  type McpScope,
} from "@supra/sec/authz/mcpPermissionPorts";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import {
  executeGetAuditEvents,
  executeListDatabaseTables,
  executeManageSessionMemory,
  executeQueryTableData,
} from "../core/recordsData";
import {
  auditHistoryForMcp,
  chainStatusForMcp,
  jobsHistoryForMcp,
  reportsListForMcp,
  traceForMcp,
} from "../core/agentDbReads";

export const SUPRAREC_SLUG = "rec" as const;
export const supraRecApiNameFor = (operation: string) => "api_rec_" + operation;
export const supraRecMcpNameFor = (operation: string) => "mcp_rec_" + operation;

export const recEmptyInputSchema = z.object({});
export const recQueryTableDataInputSchema = z.object({
  tableName: z.string().min(1).describe("Table name to query (e.g. mas_categories)"),
  search: z.string().optional().describe("Optional search keyword"),
  limit: z.number().optional().default(50).describe("Maximum records to return"),
  offset: z.number().optional().default(0).describe("Offset for pagination"),
});
export const recManageSessionMemoryInputSchema = z.object({
  action: z.enum(["list", "remember", "delete", "clear"]).describe("Memory action"),
  key: z.string().optional().describe("Memory key"),
  value: z.string().optional().describe("Memory value fact"),
  mode: z.string().optional().describe("MEMORY_READ_MODE run override, list only"),
});
export const recGetAuditEventsInputSchema = z.object({
  limit: z.number().optional().default(50).describe("Maximum events to return"),
  type: z.string().optional().describe("Exact event type to match"),
  agent: z.string().optional().describe("Exact agent to match"),
  before: z.string().optional().describe("Exclusive upper bound (ISO timestamp)"),
  after: z.string().optional().describe("Exclusive lower bound (ISO timestamp)"),
});
export const recChainIdInputSchema = z.object({
  chainId: z.string().min(1).describe("The persisted chain identity"),
});
export const recReportsListInputSchema = z.object({
  reportId: z.string().min(1).optional().describe("Optional canonical report id"),
});
export const recTraceGetInputSchema = z.object({
  traceId: z.string().min(1).describe("The W3C trace id (32 lowercase hex)"),
});
export const recOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type RecOutput = z.infer<typeof recOutputSchema>;

/**
 * Door execution context: the carriers the moved core reads
 * (session scoping, audit, ORM-or-D1, memory-read mode carriers,
 * the schema-admin unlisted-table flag). Hosts supply what they
 * hold; absent carriers keep the core's existing defaults/refusals.
 */
export interface RecDoorContext {
  // Hosts may hold only env carriers (MEMORY_READ_MODE / AGENT_DB);
  // the core reads env defensively and refuses coded when a needed
  // binding is absent, so env is not required to be a full Env.
  env?: unknown;
  sessionId?: string;
  audit?: McpToolContext["audit"];
  orm?: McpToolContext["orm"];
  scopedMemoryModes?: McpToolContext["scopedMemoryModes"];
  allowUnlistedTables?: boolean;
}

export interface RecDoorOperation {
  operation: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: McpScope;
  method: "get" | "post";
  path: string;
  inputSchema: z.ZodType<Record<string, unknown>>;
  outputSchema: typeof recOutputSchema;
  handler: (
    env: Env,
    input: Record<string, unknown>,
    context?: RecDoorContext,
  ) => Promise<RecOutput>;
}

const envelope = (operation: string, data: unknown): RecOutput => ({
  operation,
  apiName: supraRecApiNameFor(operation),
  mcpName: supraRecMcpNameFor(operation),
  data,
});

function toolContext(env: Env, context?: RecDoorContext): McpToolContext {
  return {
    env,
    orm: context?.orm,
    sessionId: context?.sessionId ?? "",
    audit: context?.audit ?? (() => {}),
    scopedMemoryModes: context?.scopedMemoryModes,
    ...(context?.allowUnlistedTables ? { allowUnlistedTables: true } : {}),
  } as McpToolContext;
}

type RawExecutor = (
  env: Env,
  input: Record<string, unknown>,
  context?: RecDoorContext,
) => Promise<unknown>;

const RAW_EXECUTORS: Record<string, RawExecutor> = {
  list_database_tables: (env, input, context) =>
    executeListDatabaseTables(input, toolContext(env, context)),
  query_table_data: (env, input, context) =>
    executeQueryTableData(
      input as { tableName: string; search?: string; limit?: number; offset?: number },
      toolContext(env, context),
    ),
  manage_session_memory: (env, input, context) =>
    executeManageSessionMemory(input, toolContext(env, context)),
  get_audit_events: (env, input, context) =>
    executeGetAuditEvents(
      input as { limit?: number; type?: string; agent?: string; before?: string; after?: string },
      toolContext(env, context),
    ),
  // AgentDB reads keep their audit event types from the command era
  // (event types are record vocabulary, not tool names).
  agentdb_chain_status: async (env, input, context) => {
    const result = await chainStatusForMcp(env, String(input.chainId));
    context?.audit?.("agentdb.chain.status", "mcp", {
      chainId: input.chainId,
      projected: result.projected,
    });
    return result;
  },
  agentdb_jobs_history: async (env, input, context) => {
    const result = await jobsHistoryForMcp(env, String(input.chainId));
    context?.audit?.("agentdb.jobs.history", "mcp", {
      chainId: input.chainId,
      jobs: result.jobs.length,
    });
    return result;
  },
  agentdb_audit_history: async (env, input, context) => {
    const result = await auditHistoryForMcp(env, String(input.chainId));
    context?.audit?.("agentdb.audit.history", "mcp", {
      chainId: input.chainId,
      events: result.events.length,
    });
    return result;
  },
  agentdb_reports_list: async (env, input, context) => {
    const reportId =
      typeof input.reportId === "string" && input.reportId.trim() !== ""
        ? input.reportId
        : null;
    const result = await reportsListForMcp(env, reportId);
    context?.audit?.("agentdb.reports.list", "mcp", {
      reportId,
      reports: result.reports.length,
    });
    return result;
  },
  agentdb_trace_get: async (env, input, context) => {
    const result = await traceForMcp(env, String(input.traceId));
    context?.audit?.("agentdb.trace.get", "mcp", {
      traceId: result.traceId,
      complete: result.complete,
      hops: result.hops.length,
      breaks: result.breaks.length,
    });
    return result;
  },
};

function define(
  operation: string,
  description: string,
  scope: McpScope,
  method: RecDoorOperation["method"],
  inputSchema: z.ZodType<Record<string, unknown>>,
): RecDoorOperation {
  return {
    operation,
    apiName: supraRecApiNameFor(operation),
    mcpName: supraRecMcpNameFor(operation),
    description,
    scope,
    method,
    path: "/api/v2/rec/" + supraRecApiNameFor(operation),
    inputSchema,
    outputSchema: recOutputSchema,
    handler: async (env, input, context) =>
      envelope(operation, await RAW_EXECUTORS[operation](env, input, context)),
  };
}

export const SUPRAREC_DOOR_OPERATIONS: RecDoorOperation[] = [
  define(
    "list_database_tables",
    "Introspect relational SQLite database schema, table definitions, row counts, and column metadata via DatabaseORM.",
    "mcp:admin",
    "get",
    recEmptyInputSchema,
  ),
  define(
    "query_table_data",
    "Query rows from allow-listed SQLite tables (mas_categories, mas_referrals, mas_ads, mas_external_ads, mas_reports, mas_watchlists, mas_learnings, mas_jobs, mas_async_jobs, mas_job_outcomes) with optional filtering and pagination via ORM.",
    "mcp:admin",
    "get",
    recQueryTableDataInputSchema,
  ),
  define(
    "manage_session_memory",
    "Read, persist, or clear persistent grounding session facts stored in mas_memory SQLite key-value store.",
    "mcp:write",
    "post",
    recManageSessionMemoryInputSchema,
  ),
  define(
    "get_audit_events",
    "Query real-time observability events stream (routing decisions, judge evaluations, payment lifecycle, errors) from mas_events.",
    "mcp:admin",
    "get",
    recGetAuditEventsInputSchema,
  ),
  define(
    "agentdb_chain_status",
    "Read a chain's projected status from AgentDB (latest chain + schedule rows, projection only — never durable-object state). Read-only: it writes nothing. The tenant is resolved from the caller's environment, never from arguments. Projection reads may lag one transition.",
    "mcp:read",
    "get",
    recChainIdInputSchema,
  ),
  define(
    "agentdb_jobs_history",
    "List a chain's projected shard jobs from AgentDB (latest row per job, newest first, projection only — never durable-object state). Read-only: it writes nothing. The tenant is resolved from the caller's environment, never from arguments. Projection reads may lag one transition.",
    "mcp:read",
    "get",
    recChainIdInputSchema,
  ),
  define(
    "agentdb_audit_history",
    "List a chain's projected audit events from AgentDB (one row per lifecycle event, newest first, projection only — never durable-object state). Read-only: it writes nothing. The tenant is resolved from the caller's environment, never from arguments. Projection reads may lag one transition.",
    "mcp:read",
    "get",
    recChainIdInputSchema,
  ),
  define(
    "agentdb_reports_list",
    "List canonical reports from AgentDB (latest row per report, newest first; with reportId, that one report — projection only, never durable-object state). Read-only: it writes nothing, and report bodies are never included (the durable object holds the full copy). The tenant is resolved from the caller's environment, never from arguments. Projection reads may lag one transition.",
    "mcp:read",
    "get",
    recReportsListInputSchema,
  ),
  define(
    "agentdb_trace_get",
    "Assemble one mesh trace from AgentDB by its W3C trace id: the ordered hops a request left across the chat turn, mesh doors, async jobs, workflow starts/steps, projections, and A2A calls, with named breaks when the chain is incomplete. Read-only: it writes nothing. The tenant is resolved from the caller's environment, never from arguments; hops recorded under another tenant are excluded.",
    "mcp:read",
    "get",
    recTraceGetInputSchema,
  ),
];

export const SUPRAREC_DOOR_CATALOGUE = SUPRAREC_DOOR_OPERATIONS.map((op) => ({
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  method: op.method,
  path: op.path,
  scope: op.scope,
  description: op.description,
}));

export const SUPRAREC_MCP_TOOL_METADATA = SUPRAREC_DOOR_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

export function findSupraRecOperation(
  name: string,
): RecDoorOperation | undefined {
  return SUPRAREC_DOOR_OPERATIONS.find(
    (op) => op.mcpName === name || op.operation === name || op.apiName === name,
  );
}

export function isSupraRecTool(name: string): boolean {
  return SUPRAREC_DOOR_OPERATIONS.some((op) => op.mcpName === name);
}

/**
 * The door for in-process consumers: parse with the operation's one
 * schema, execute the core, return the raw result (the MCP/API
 * envelope is added by those hosts). Permission gating stays with
 * the host, exactly as the command gate did.
 */
export async function executeSupraRecOperation(
  name: string,
  input: Record<string, unknown>,
  context: RecDoorContext,
): Promise<unknown> {
  const op = findSupraRecOperation(name);
  if (!op) throw new BusinessError(`SupraRec operation '${name}' is not registered`);
  const parsed = op.inputSchema.parse(input ?? {}) as Record<string, unknown>;
  return RAW_EXECUTORS[op.operation](context.env as Env, parsed, context);
}

export function registerSupraRecMcpTools(
  server: McpServer,
  env: Env,
  caller?: { userLogin: string } | null,
): void {
  for (const op of SUPRAREC_DOOR_OPERATIONS) {
    if (!resolveToolScope(op.mcpName)) declareToolScope(op.mcpName, op.scope);
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const input = op.inputSchema.parse(args ?? {}) as Record<string, unknown>;
        const output = op.outputSchema.parse(
          await op.handler(env, input, { sessionId: caller?.userLogin ?? "" }),
        );
        return { content: [{ type: "text" as const, text: JSON.stringify(output) }] };
      },
    );
  }
}
