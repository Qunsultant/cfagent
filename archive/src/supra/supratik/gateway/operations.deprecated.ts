// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
import { declareToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { z } from "zod";
import type { Env } from "../../../types";
import { supraTikGatewayExecutor } from "./executor";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/**
 * SupraTik one-schema gateway registry (#7853). SSOT for both gateway:
 * api_tik_<operation> (Hono/OpenAPI) and mcp_tik_<operation> (MCP tool)
 * share the identical remainder, generated from this one registry.
 * Naming convention designated in supravia-supraway.md under #7843.
 * No legacy handler, alias, fallback, or command/interaction layer:
 * UX consumes the API directly, MCP clients consume the tool directly.
 */
export const SUPRATIK_SLUG = "tik" as const;
export const apiNameFor = (operation: string) => "api_tik_" + operation;
export const mcpNameFor = (operation: string) => "mcp_tik_" + operation;

export const tikScheduleRecordSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("schedule"),
  state: z.enum(["active", "paused", "deleted"]),
  operation: z.string().min(1),
  cron: z.string().min(1).optional(),
  timezone: z.string().min(1).default("UTC"),
  budgetCents: z.number().int().nonnegative().optional(),
  executionMode: z.enum(["automatic", "approval_required", "manual"]).default("automatic"),
  subDailyOptIn: z.boolean().default(false),
  provenance: z.record(z.string(), z.unknown()).optional(),
  builtinSeed: z.boolean().default(false),
  tenantId: z.string().optional(),
  ownerLogin: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type TikScheduleRecord = z.infer<typeof tikScheduleRecordSchema>;

export const tikGoalRecordSchema = z.object({
  id: z.string().min(1),
  state: z.enum(["active", "paused", "deleted"]),
  title: z.string().min(1),
  objective: z.string().min(1),
  scheduleId: z.string().min(1).optional(),
  operation: z.string().min(1),
  budgetCents: z.number().int().nonnegative().optional(),
  executionMode: z.enum(["automatic", "approval_required", "manual"]).default("approval_required"),
  subDailyOptIn: z.boolean().default(false),
  provenance: z.record(z.string(), z.unknown()).optional(),
  builtinSeed: z.boolean().default(false),
  tenantId: z.string().optional(),
  ownerLogin: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type TikGoalRecord = z.infer<typeof tikGoalRecordSchema>;

export const tikEmptyInputSchema = z.object({}).strict();
export const tikIdInputSchema = z.object({ id: z.string().min(1), reason: z.string().optional() });
export const tikListInputSchema = z.object({ ownerLogin: z.string().optional(), tenantId: z.string().optional(), limit: z.number().int().min(1).max(200).default(50), state: z.string().optional() });
export const tikScheduleInputSchema = z.object({ id: z.string().min(1).optional(), operation: z.string().min(1), cron: z.string().min(1).optional(), timezone: z.string().min(1).default("UTC"), budgetCents: z.number().int().nonnegative().optional(), executionMode: z.enum(["automatic", "approval_required", "manual"]).default("automatic"), subDailyOptIn: z.boolean().default(false), provenance: z.record(z.string(), z.unknown()).optional(), builtinSeed: z.boolean().default(false), tenantId: z.string().optional(), ownerLogin: z.string().optional() });
export const tikGoalInputSchema = z.object({ id: z.string().min(1).optional(), title: z.string().min(1), objective: z.string().min(1), scheduleId: z.string().min(1).optional(), operation: z.string().min(1), budgetCents: z.number().int().nonnegative().optional(), executionMode: z.enum(["automatic", "approval_required", "manual"]).default("approval_required"), subDailyOptIn: z.boolean().default(false), provenance: z.record(z.string(), z.unknown()).optional(), builtinSeed: z.boolean().default(false), tenantId: z.string().optional(), ownerLogin: z.string().optional() });
export const tikCronInputSchema = z.object({ cron: z.string().min(1), timezone: z.string().min(1).default("UTC"), at: z.string().optional(), count: z.number().int().min(1).max(50).default(5) });
export const tikOutputSchema = z.object({ operation: z.string(), apiName: z.string(), mcpName: z.string(), data: z.unknown() });
export type TikOutput = z.infer<typeof tikOutputSchema>;

export interface TikGatewayOperation {
  capability: "supratik";
  slug: "tik";
  operation: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: "read" | "write";
  method: "get" | "post" | "put" | "delete";
  path: string;
  source: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: typeof tikOutputSchema;
  handler: (env: Env, input: Record<string, unknown>) => Promise<TikOutput>;
}

const envelope = (operation: string, data: unknown): TikOutput => ({ operation, apiName: apiNameFor(operation), mcpName: mcpNameFor(operation), data });

/**
 * Execution seam: the host injects the SupraTik store executor once.
 * Gateways never call legacy handlers; unconfigured execution fails loud.
 * SupraReg registers this catalogue, SupraWho supplies tenant/owner in
 * input, SupraSec enforces scope at the API/MCP hosts, SupraSet holds
 * gateway configuration. See PR #7853 capability audit.
 */
export type TikGatewayExecutor = (operation: string, env: Env, input: Record<string, unknown>) => Promise<unknown>;
let executor: TikGatewayExecutor | undefined = supraTikGatewayExecutor;
export function configureSupraTikGatewayExecutor(next: TikGatewayExecutor): void { executor = next; }
async function execute(operation: string, env: Env, input: Record<string, unknown>): Promise<TikOutput> {
  if (operation === "catalogue") return envelope(operation, SUPRATIK_OPERATION_LIST);
  if (operation === "health") return envelope(operation, { status: "ok", operations: SUPRATIK_GATEWAY_OPERATIONS.length });
  if (!executor) return envelope(operation, { error: "executor_not_configured", operation });
  return envelope(operation, await executor(operation, env, input));
}
function define(operation: string, description: string, scope: "read" | "write", method: TikGatewayOperation["method"], inputSchema: z.ZodTypeAny): TikGatewayOperation {
  return { capability: "supratik", slug: "tik", operation, apiName: apiNameFor(operation), mcpName: mcpNameFor(operation), description, scope, method, path: "/api/v2/tik/" + apiNameFor(operation), source: "supratik/gateway/operations.ts:SUPRATIK_GATEWAY_OPERATIONS", inputSchema, outputSchema: tikOutputSchema, handler: (env, input) => execute(operation, env, input) };
}
const tikBulkInputSchema = z.object({ verb: z.enum(["pause", "resume", "trigger"]), scope: z.record(z.string(), z.unknown()).optional() }).strict();
const tikWorkflowStageInputSchema = z.object({ jobId: z.string().min(1), nodePath: z.string().min(1), scheduleType: z.enum(["cron", "interval"]), cron: z.string().optional(), intervalSeconds: z.number().positive().optional(), reason: z.string().optional() }).strict();
const tikSystemTriggerInputSchema = z.object({ route: z.string().min(1), body: z.record(z.string(), z.unknown()).optional() }).strict();
export const SUPRATIK_GATEWAY_OPERATIONS: TikGatewayOperation[] = [
  define("schedule_create", "SupraTik schedule create", "write", "post", tikScheduleInputSchema),
  define("schedule_list", "SupraTik schedule list", "read", "get", tikListInputSchema),
  define("schedule_get", "SupraTik schedule get", "read", "get", tikIdInputSchema),
  define("schedule_update", "SupraTik schedule update", "write", "put", tikScheduleInputSchema),
  define("schedule_delete", "SupraTik schedule delete", "write", "delete", tikIdInputSchema),
  define("schedule_pause", "SupraTik schedule pause", "write", "post", tikIdInputSchema),
  define("schedule_resume", "SupraTik schedule resume", "write", "post", tikIdInputSchema),
  define("schedule_run_now", "SupraTik schedule run now", "write", "post", tikIdInputSchema),
  define("schedule_preview", "SupraTik schedule preview", "read", "post", tikCronInputSchema),
  define("schedule_validate_cron", "SupraTik schedule validate cron", "read", "post", tikCronInputSchema),
  define("schedule_occurrences", "SupraTik schedule occurrences", "read", "post", tikCronInputSchema),
  define("schedule_clone", "SupraTik schedule clone", "write", "post", tikIdInputSchema),
  define("goal_create", "SupraTik goal create", "write", "post", tikGoalInputSchema),
  define("goal_list", "SupraTik goal list", "read", "get", tikListInputSchema),
  define("goal_get", "SupraTik goal get", "read", "get", tikIdInputSchema),
  define("goal_update", "SupraTik goal update", "write", "put", tikGoalInputSchema),
  define("goal_delete", "SupraTik goal delete", "write", "delete", tikIdInputSchema),
  define("goal_pause", "SupraTik goal pause", "write", "post", tikIdInputSchema),
  define("goal_resume", "SupraTik goal resume", "write", "post", tikIdInputSchema),
  define("goal_run_now", "SupraTik goal run now", "write", "post", tikIdInputSchema),
  define("run_list", "SupraTik run list", "read", "get", tikListInputSchema),
  define("run_get", "SupraTik run get", "read", "get", tikIdInputSchema),
  define("run_cancel", "SupraTik run cancel", "write", "post", tikIdInputSchema),
  define("run_retry", "SupraTik run retry", "write", "post", tikIdInputSchema),
  define("run_logs", "SupraTik run logs", "read", "get", tikIdInputSchema),
  define("run_artifacts", "SupraTik run artifacts", "read", "get", tikIdInputSchema),
  define("approval_list", "SupraTik approval list", "read", "get", tikListInputSchema),
  define("approval_get", "SupraTik approval get", "read", "get", tikIdInputSchema),
  define("approval_approve", "SupraTik approval approve", "write", "post", tikIdInputSchema),
  define("approval_reject", "SupraTik approval reject", "write", "post", tikIdInputSchema),
  define("schedule_tick_list", "List schedule ticks", "read", "get", tikEmptyInputSchema),
  define("schedule_bulk_action", "Bulk pause, resume or trigger schedules in scope", "write", "post", tikBulkInputSchema),
  define("schedule_cancel_all", "Cancel all schedules", "write", "post", z.object({ confirm: z.boolean().optional() }).strict()),
  define("schedule_cancel", "Cancel a schedule", "write", "post", tikIdInputSchema),
  define("schedule_operation_list", "List schedule operations catalogue", "read", "get", tikEmptyInputSchema),
  define("goal_builtin_list", "List builtin goals", "read", "get", tikEmptyInputSchema),
  define("system_list", "List schedule systems", "read", "get", tikEmptyInputSchema),
  define("callback_list", "List creatable schedule callbacks", "read", "get", tikEmptyInputSchema),
  define("workflow_stage_create", "Create a workflow stage schedule", "write", "post", tikWorkflowStageInputSchema),
  define("system_trigger", "Trigger a system job", "write", "post", tikSystemTriggerInputSchema),
  define("schedule_flags_get", "Get schedule channel flags", "read", "get", tikEmptyInputSchema),
  define("schedule_flags_update", "Update schedule channel flag", "write", "post", z.object({ flag: z.string().min(1), enabled: z.boolean() }).strict()),
  define("schedule_controls_get", "Get schedule controls", "read", "get", tikEmptyInputSchema),
  define("schedule_controls_update", "Update schedule controls", "write", "post", z.object({ minIntervalSeconds: z.number().nullable().optional(), firingEnabled: z.boolean().nullable().optional(), startPaused: z.boolean().nullable().optional(), firingRateAlertThreshold: z.number().nullable().optional(), firingRateAlertWindowMinutes: z.number().nullable().optional(), missedScheduleGraceMinutes: z.number().nullable().optional() }).strict()),
  define("catalogue", "SupraTik catalogue", "read", "get", tikEmptyInputSchema),
  define("health", "SupraTik health", "read", "get", tikEmptyInputSchema),
  define("tick_evaluate", "SupraTik tick evaluate", "write", "post", tikCronInputSchema),
  define("retire_async_job_alarms", "SupraTik retire async job alarms", "write", "post", tikEmptyInputSchema),
];

export const SUPRATIK_OPERATION_LIST = SUPRATIK_GATEWAY_OPERATIONS.map((op) => ({ operation: op.operation, apiName: op.apiName, mcpName: op.mcpName, method: op.method, path: op.path, scope: op.scope, description: op.description }));

export const SUPRATIK_MCP_TOOL_METADATA = SUPRATIK_GATEWAY_OPERATIONS.map((op) => ({ name: op.mcpName, scope: (op.scope === "write" ? "mcp:write" : "mcp:read") as "mcp:read" | "mcp:write", executionMode: "sync" as const, description: op.description }));

export function registerSupraTikMcpTools(server: McpServer, env: Env): void {
  for (const op of SUPRATIK_GATEWAY_OPERATIONS) { declareToolScope(op.mcpName, op.scope === "write" ? "mcp:write" : "mcp:read");
    server.registerTool(op.mcpName, { description: op.description, inputSchema: op.inputSchema }, async (args: unknown) => {
      const input = op.inputSchema.parse(args ?? {}) as Record<string, unknown>;
      const output = op.outputSchema.parse(await op.handler(env, input));
      return { content: [{ type: "text" as const, text: JSON.stringify(output) }] };
    });
  }
}

/**
 * #7506 — SupraTik async-job alarm operations (moved here from
 * supratikCatalogue.ts, #7793: no catalogue file between a
 * definition and its gateway).
 */
/** #7506: async-job alarm operations in the SupraTik home (scheduling lives here only). */
export const SUPRATIK_ASYNC_JOB_ALARM_OPERATIONS: readonly string[] = [
  "retireAsyncJobAlarms",
];

export const SupraTikAsyncJobAlarmCatalogueSchema = z.object({
  capability: z.literal("supratik"),
  alias: z.literal("@supra/tik"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  operations: z.array(z.string()),
  operationCount: z.number(),
});
export type SupraTikAsyncJobAlarmCatalogue = z.infer<typeof SupraTikAsyncJobAlarmCatalogueSchema>;

export function supraTikAsyncJobAlarmCatalogue(): SupraTikAsyncJobAlarmCatalogue {
  return SupraTikAsyncJobAlarmCatalogueSchema.parse({
    capability: "supratik",
    alias: "@supra/tik",
    surfaces: ["api", "mcp"],
    operations: [...SUPRATIK_ASYNC_JOB_ALARM_OPERATIONS],
    operationCount: SUPRATIK_ASYNC_JOB_ALARM_OPERATIONS.length,
  });
}

/** SupraReg registry entry (name -> module binding, SW-45 proposed). */
export const SUPRATIK_REGISTRY_ENTRY = {
  name: "supratik",
  alias: "@supra/tik",
  module: "src/supra/supratik/index.ts",
  surfaces: ["api", "mcp"],
} as const;
