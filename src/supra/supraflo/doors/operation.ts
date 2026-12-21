import { z } from "zod";
import type { Env } from "../../../types";
import type { JobListScopedModes } from "../../../config/asyncJobModes";

/**
 * SupraFlo one-schema door operation (#7793). SSOT for both doors:
 * api_flo_<operation> (Hono/OpenAPI) and mcp_flo_<operation> (MCP
 * tool) share the identical remainder, generated from the one
 * registry in ./operations — the SupraTik doors/operations.ts
 * pattern transposed to the engine home. The operation remainder
 * is the retired PlatformCommandRegistry command name verbatim
 * (get_async_job -> mcp_flo_get_async_job), so the mapping is
 * exact and auditable; no alias, fallback, or command layer
 * remains. SupraFlo is the engine: MCP invocation executes the
 * handler directly in-process and NEVER routes through the
 * SupraFlo MCP job wrapper (submitSupraFloMcpJob) — the
 * "supraflo" executionMode classification below marks only the
 * operations whose handler itself submits/runs a job
 * (run_*_job, run_pipeline_chain, trigger_scheduled_goal);
 * every other operation is synchronous.
 */
export const SUPRAFLO_SLUG = "flo" as const;
export const floApiNameFor = (operation: string) => "api_flo_" + operation;
export const floMcpNameFor = (operation: string) => "mcp_flo_" + operation;

/**
 * The door call context, supplied by the composing surface
 * (v2 MCP server, v2 API routes, openaimp catalog dispatch,
 * chat-turn tools) — never by tool arguments. Identity rides
 * actingLogin only; identity-gated handlers fail closed without
 * it, exactly as the retired commands did. getJob/listJobs/
 * storage are the chat-turn carriers when the surface has them;
 * absent carriers fall back to the owner-scoped D1 reads in the
 * async-job handlers, never to a fabricated record.
 */
export interface FloDoorContext {
  env: Env;
  actingLogin?: string;
  sessionId?: string;
  audit: (type: string, agent: string, payload: Record<string, unknown>) => void;
  getJob?: (jobId: string) => unknown | Promise<unknown>;
  listJobs?: () => unknown[] | Promise<unknown[]>;
  storage?: { sql?: unknown };
  traceparent?: string;
  scopedJobListModes?: JobListScopedModes;
}

export interface FloDoorOperation {
  operation: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: "read" | "write";
  method: "get" | "post";
  path: string;
  executionMode: "sync" | "supraflo";
  inputSchema: z.ZodTypeAny;
  outputSchema: typeof floOutputSchema;
  handler: (input: never, ctx: FloDoorContext) => Promise<unknown>;
}

/** One output envelope for both generated doors (the tik pattern):
 * data is the handler's own record — the retired command's return
 * value verbatim. Catalog/turn dispatch returns data unwrapped,
 * preserving the chat surface's established result shape. */
export const floOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type FloOutput = z.infer<typeof floOutputSchema>;

export function defineFloOperation<I>(def: {
  operation: string;
  description: string;
  scope: "read" | "write";
  executionMode?: "sync" | "supraflo";
  inputSchema: z.ZodType<I>;
  handler: (input: I, ctx: FloDoorContext) => Promise<unknown>;
}): FloDoorOperation {
  return {
    operation: def.operation,
    apiName: floApiNameFor(def.operation),
    mcpName: floMcpNameFor(def.operation),
    description: def.description,
    scope: def.scope,
    method: def.scope === "read" ? "get" : "post",
    path: "/api/v2/flo/" + floApiNameFor(def.operation),
    executionMode: def.executionMode ?? "sync",
    inputSchema: def.inputSchema as z.ZodTypeAny,
    outputSchema: floOutputSchema,
    handler: def.handler as FloDoorOperation["handler"],
  };
}
