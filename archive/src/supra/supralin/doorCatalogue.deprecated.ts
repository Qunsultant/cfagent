/**
 * @deprecated Superseded by SupraLin doors/operations.ts + SupraReg capabilityBindings (#7827 item 6 / #7829, 2026-12-18).
 * Archived path-mirrored per gitops §22 / deprecation lifecycle;
 * zero callers both ways (no imports of this module remain in src/
 * or tests/, and it calls nothing). Never a fallback or bridge.
 */
/**
 * #7790 (Thin Orchestrator slice 4, #7456) — SupraLin door
 * catalogue: one zod schema feeding BOTH the v2 Hono API
 * (@hono/zod-openapi) and the MCP tools, so the surfaces cannot
 * drift (supravia-SW-2).
 */
import { z } from "zod";
import { defineOperation, type OperationDeclaration } from "../suprareg/catalogue/operations";

/**
 * #7793: the SupraLin operation declarations — one definition per
 * operation in the SupraReg declaration shape, so the operations
 * auto-appear in OPERATION_CATALOGUE (@supra/reg/operations).
 * Actual MCP names are the legacy lin_* family; canonical
 * api_lin_/mcp_lin_ names derive in defineOperation.
 * Endpoint/tool lists below derive from these declarations.
 */
const linOp = (
  operation: string,
  method: "get" | "post",
  path: string,
  description: string,
): OperationDeclaration =>
  defineOperation({
    capability: "supralin",
    slug: "lin",
    operation,
    apiName: `lin_${operation}`,
    mcpName: `lin_${operation}`,
    scope: method === "get" ? "read" : "write",
    method,
    path,
    description,
    source: "supralin/doorCatalogue.ts:SUPRALIN_DOOR_OPERATIONS",
  });

export const SUPRALIN_DOOR_OPERATIONS: readonly OperationDeclaration[] = [
  linOp(
    "door_catalogue",
    "get",
    "/api/v2/lin/door",
    "SupraLin door catalogue (reconciles + audit estate, API + MCP surfaces).",
  ),
  linOp(
    "record_audit_event",
    "post",
    "/api/v2/lin/audit/event",
    "Record one audit event in D1 mas_events through the SupraLin audit door (platform-admin only).",
  ),
  linOp(
    "reconcile_usage_events",
    "post",
    "/api/v2/lin/reconcile/usage-events",
    "Reconcile usage events Worker-side over the D1 primary store (platform-admin only).",
  ),
  linOp(
    "reconcile_shard_jobs",
    "post",
    "/api/v2/lin/reconcile/shard-jobs",
    "Reconcile terminal rails jobs into the shard-job projection (platform-admin only).",
  ),
];

export const SUPRALIN_API_ENDPOINTS: readonly string[] = SUPRALIN_DOOR_OPERATIONS.map(
  (op) => `${op.method.toUpperCase()} ${op.path}`,
);

export const SUPRALIN_MCP_TOOLS: readonly string[] = SUPRALIN_DOOR_OPERATIONS.map(
  (op) => op.mcpName,
);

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

export function supraLinDoorCatalogue(): SupraLinDoorCatalogue {
  return SupraLinDoorCatalogueSchema.parse({
    capability: "supralin",
    alias: "@supra/lin",
    surfaces: ["api", "mcp"],
    apiEndpoints: [...SUPRALIN_API_ENDPOINTS],
    mcpTools: [...SUPRALIN_MCP_TOOLS],
  });
}

/** SupraReg registry entry (name -> module binding). */
export const SUPRALIN_REGISTRY_ENTRY = {
  name: "supralin",
  alias: "@supra/lin",
  module: "src/supra/supralin/index.ts",
  surfaces: ["api", "mcp"],
} as const;
