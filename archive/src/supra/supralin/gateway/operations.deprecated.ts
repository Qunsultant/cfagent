// superseded-by: src/supra/supralin/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7827 item 6 / #7829 — SupraLin gateway operations: the ONE explicit
 * method+path definition of every SupraLin gateway (the pub/sec/tik
 * operations pattern). The REST routes
 * (src/api/v2/routes/supralinRoutes.ts), the MCP tool registration
 * (mcp/reconcileTools.ts), the v2 MCP metadata, and the gateway
 * catalogue are all generated/derived from this table — the former
 * gatewayCatalogue.ts literal lists are archived zero-caller.
 * Handlers stay direct capability functions; this table carries
 * only the gateway contract (name, method, path, scope, schema).
 */
import { z } from "zod";
import { DetailedBusinessError } from "../../../outcomes/outcomeAspects";
import {
  SupraLinAuditEventWriteSchema,
  SupraLinEmptyInputSchema,
  SupraLinShardReconcileWriteSchema,
  SupraLinUsageReconcileWriteSchema,
} from "../config/reconcileSchemas";

export interface SupraLinGatewayOperation {
  /** MCP tool name (lin_*). */
  name: string;
  description: string;
  scope: "mcp:read" | "mcp:write";
  method: "get" | "post";
  /** Explicit REST path (/api/v2/lin/*). */
  path: string;
  summary: string;
  inputSchema: z.ZodTypeAny;
}

export const SUPRALIN_GATEWAY_OPERATIONS: readonly SupraLinGatewayOperation[] = [
  {
    name: "lin_gateway_catalogue",
    description: "SupraLin gateway catalogue (reconciles + audit estate, API + MCP surfaces).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/lin/gateway",
    summary: "SupraLin gateway catalogue (reconciles + audit estate, API + MCP surfaces)",
    inputSchema: SupraLinEmptyInputSchema,
  },
  {
    name: "lin_record_audit_event",
    description: "Record one audit event in D1 mas_events through the SupraLin audit gateway (platform-admin only; fail-closed when AGENT_DB is unbound).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/lin/audit/event",
    summary: "Record one audit event in D1 mas_events (platform-admin only; fail-closed when AGENT_DB is unbound)",
    inputSchema: SupraLinAuditEventWriteSchema,
  },
  {
    name: "lin_reconcile_usage_events",
    description: "Reconcile usage events Worker-side over the D1 primary store (platform-admin only; unbound AGENT_DB is a named refusal).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/lin/reconcile/usage-events",
    summary: "Reconcile usage events Worker-side over the D1 primary store (platform-admin only; unbound AGENT_DB is a named refusal)",
    inputSchema: SupraLinUsageReconcileWriteSchema,
  },
  {
    name: "lin_reconcile_shard_jobs",
    description: "Reconcile terminal rails jobs into the shard-job projection (platform-admin only; fail-closed when AGENT_DB is unbound).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/lin/reconcile/shard-jobs",
    summary: "Reconcile terminal rails jobs into the shard-job projection (platform-admin only; fail-closed when AGENT_DB is unbound)",
    inputSchema: SupraLinShardReconcileWriteSchema,
  },
];

export function supraLinOperation(name: string): SupraLinGatewayOperation {
  const op = SUPRALIN_GATEWAY_OPERATIONS.find((o) => o.name === name);
  if (!op) throw new DetailedBusinessError("FAILURE_UNEXPECTED_ERROR", `SUPRALIN_OPERATION_UNKNOWN: ${name}`);
  return op;
}

/** API endpoints derived from the operations table — never hand-listed. */
export const SUPRALIN_API_ENDPOINTS: readonly string[] = SUPRALIN_GATEWAY_OPERATIONS.map(
  (op) => `${op.method.toUpperCase()} ${op.path}`,
);

/** MCP tools derived from the operations table — never hand-listed. */
export const SUPRALIN_MCP_TOOLS: readonly string[] = SUPRALIN_GATEWAY_OPERATIONS.map(
  (op) => op.name,
);

/** v2 MCP metadata derived from the operations table. */
export const SUPRALIN_MCP_TOOL_METADATA = SUPRALIN_GATEWAY_OPERATIONS.map((op) => ({
  name: op.name,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

export const SupraLinGatewayCatalogueSchema = z.object({
  capability: z.literal("supralin"),
  alias: z.literal("@supra/lin"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  apiEndpoints: z.array(z.string()),
  mcpTools: z.array(z.string()),
}).strict();
export type SupraLinGatewayCatalogue = z.infer<typeof SupraLinGatewayCatalogueSchema>;

/** Catalogue derived from the operations table. */
export function supraLinGatewayCatalogue(): SupraLinGatewayCatalogue {
  return SupraLinGatewayCatalogueSchema.parse({
    capability: "supralin",
    alias: "@supra/lin",
    surfaces: ["api", "mcp"],
    apiEndpoints: [...SUPRALIN_API_ENDPOINTS],
    mcpTools: [...SUPRALIN_MCP_TOOLS],
  });
}
