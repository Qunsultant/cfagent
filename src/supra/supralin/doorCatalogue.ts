/**
 * #7827 item 6 / #8523 — SupraLin operation catalogue: the ONE
 * explicit method+path definition of every SupraLin operation.
 * No new hand-built doors: this table lives in the capability
 * catalogue home (not doors/), and the REST routes, MCP tool
 * registration, v2 MCP metadata, door catalogue, and SupraReg
 * operation declarations are all derived from it. Handlers stay
 * direct capability functions; this table carries only the
 * operation contract (name, method, path, scope, schema).
 */
import { z } from "zod";
import { DetailedBusinessError } from "../../outcomes/outcomeAspects";
import {
  SupraLinAuditEventWriteSchema,
  SupraLinEmptyInputSchema,
  SupraLinShardReconcileWriteSchema,
  SupraLinUsageReconcileWriteSchema,
} from "./config/reconcileSchemas";
import { projectOperation, type OperationDeclaration } from "../suprareg/catalogue/operations";

export interface SupraLinDoorOperation {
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

export const SUPRALIN_DOOR_OPERATIONS: readonly SupraLinDoorOperation[] = [
  {
    name: "lin_door_catalogue",
    description: "SupraLin door catalogue (reconciles + audit estate, API + MCP surfaces).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/lin/door",
    summary: "SupraLin door catalogue (reconciles + audit estate, API + MCP surfaces)",
    inputSchema: SupraLinEmptyInputSchema,
  },
  {
    name: "lin_record_audit_event",
    description:
      "Record one audit event in D1 mas_events through the SupraLin audit door (platform-admin only; fail-closed when AGENT_DB is unbound).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/lin/audit/event",
    summary:
      "Record one audit event in D1 mas_events (platform-admin only; fail-closed when AGENT_DB is unbound)",
    inputSchema: SupraLinAuditEventWriteSchema,
  },
  {
    name: "lin_reconcile_usage_events",
    description:
      "Reconcile usage events Worker-side over the D1 primary store (platform-admin only; unbound AGENT_DB is a named refusal).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/lin/reconcile/usage-events",
    summary:
      "Reconcile usage events Worker-side over the D1 primary store (platform-admin only; unbound AGENT_DB is a named refusal)",
    inputSchema: SupraLinUsageReconcileWriteSchema,
  },
  {
    name: "lin_reconcile_shard_jobs",
    description:
      "Reconcile terminal rails jobs into the shard-job projection (platform-admin only; fail-closed when AGENT_DB is unbound).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/lin/reconcile/shard-jobs",
    summary:
      "Reconcile terminal rails jobs into the shard-job projection (platform-admin only; fail-closed when AGENT_DB is unbound)",
    inputSchema: SupraLinShardReconcileWriteSchema,
  },
];

export function supraLinOperation(name: string): SupraLinDoorOperation {
  const op = SUPRALIN_DOOR_OPERATIONS.find((o) => o.name === name);
  if (!op)
    throw new DetailedBusinessError(
      "FAILURE_UNEXPECTED_ERROR",
      `SUPRALIN_OPERATION_UNKNOWN: ${name}`,
    );
  return op;
}

/** API endpoints derived from the operations table — never hand-listed. */
export const SUPRALIN_API_ENDPOINTS: readonly string[] = SUPRALIN_DOOR_OPERATIONS.map(
  (op) => `${op.method.toUpperCase()} ${op.path}`,
);

/** MCP tools derived from the operations table — never hand-listed. */
export const SUPRALIN_MCP_TOOLS: readonly string[] = SUPRALIN_DOOR_OPERATIONS.map((op) => op.name);

/** v2 MCP metadata derived from the operations table. */
export const SUPRALIN_MCP_TOOL_METADATA = SUPRALIN_DOOR_OPERATIONS.map((op) => ({
  name: op.name,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

export const SupraLinDoorCatalogueSchema = z
  .object({
    capability: z.literal("supralin"),
    alias: z.literal("@supra/lin"),
    surfaces: z.array(z.enum(["api", "mcp"])),
    apiEndpoints: z.array(z.string()),
    mcpTools: z.array(z.string()),
  })
  .strict();
export type SupraLinDoorCatalogue = z.infer<typeof SupraLinDoorCatalogueSchema>;

/** Catalogue derived from the operations table. */
export function supraLinDoorCatalogue(): SupraLinDoorCatalogue {
  return SupraLinDoorCatalogueSchema.parse({
    capability: "supralin",
    alias: "@supra/lin",
    surfaces: ["api", "mcp"],
    apiEndpoints: [...SUPRALIN_API_ENDPOINTS],
    mcpTools: [...SUPRALIN_MCP_TOOLS],
  });
}

/**
 * #7793 operation declarations derived from the one operations
 * table above (never a second hand-listed copy), so the operations
 * auto-appear in OPERATION_CATALOGUE (@supra/reg/operations).
 */
export const SUPRALIN_OPERATION_DECLARATIONS: readonly OperationDeclaration[] =
  SUPRALIN_DOOR_OPERATIONS.map((op) =>
    projectOperation({
      capability: "supralin",
      slug: "lin",
      operation: op.name.replace(/^lin_/, ""),
      apiName: op.name,
      mcpName: op.name,
      scope: op.scope === "mcp:read" ? "read" : "write",
      method: op.method,
      path: op.path,
      description: op.description,
      source: "supralin/doorCatalogue.ts:SUPRALIN_DOOR_OPERATIONS",
    }),
  );

/** SupraReg registry entry (name -> module binding). */
export const SUPRALIN_REGISTRY_ENTRY = {
  name: "supralin",
  alias: "@supra/lin",
  module: "src/supra/supralin/index.ts",
  surfaces: ["api", "mcp"],
} as const;
