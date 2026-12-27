// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
/**
 * #7790/#7793 — SupraLin operation definitions: the ONE definition
 * per operation in this home. scripts/generate-operations.mjs
 * reads SUPRALIN_DOOR_OPERATIONS directly and generates the API
 * door, MCP tool, OpenAPI operation, typed client and SupraReg
 * seed row — no catalogue file, no declaration aggregation, no
 * adapter between definition and generation. Actual surface
 * names are the legacy lin_* family; canonical api_lin_/mcp_lin_
 * names derive from slug + operation in the generator.
 * Endpoint/tool lists below derive from these definitions.
 */
import { z } from "zod";

export interface SupraLinDoorOperation {
  capability: "supralin";
  slug: "lin";
  operation: string;
  apiName: string;
  mcpName: string;
  scope: "read" | "write";
  method: "get" | "post";
  path: string;
  description: string;
  source: string;
}

const linOp = (
  operation: string,
  method: "get" | "post",
  path: string,
  description: string,
): SupraLinDoorOperation => ({
  capability: "supralin",
  slug: "lin",
  operation,
  apiName: `lin_${operation}`,
  mcpName: `lin_${operation}`,
  scope: method === "get" ? "read" : "write",
  method,
  path,
  description,
  source: "supralin/doors/operations.ts:SUPRALIN_DOOR_OPERATIONS",
});

export const SUPRALIN_DOOR_OPERATIONS: readonly SupraLinDoorOperation[] = [
  linOp("door_catalogue", "get", "/api/v2/lin/door", "SupraLin door catalogue (reconciles + audit estate, API + MCP surfaces)."),
  linOp("record_audit_event", "post", "/api/v2/lin/audit/event", "Record one audit event in D1 mas_events through the SupraLin audit door (platform-admin only)."),
  linOp("reconcile_usage_events", "post", "/api/v2/lin/reconcile/usage-events", "Reconcile usage events Worker-side over the D1 primary store (platform-admin only)."),
  linOp("reconcile_shard_jobs", "post", "/api/v2/lin/reconcile/shard-jobs", "Reconcile terminal rails jobs into the shard-job projection (platform-admin only)."),
];

export const SUPRALIN_API_ENDPOINTS: readonly string[] =
  SUPRALIN_DOOR_OPERATIONS.map((op) => `${op.method.toUpperCase()} ${op.path}`);

export const SUPRALIN_MCP_TOOLS: readonly string[] =
  SUPRALIN_DOOR_OPERATIONS.map((op) => op.mcpName);

export const SupraLinDoorCatalogueSchema = z.object({
  capability: z.literal("supralin"),
  alias: z.literal("@supra/lin"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  apiEndpoints: z.array(z.string()),
  mcpTools: z.array(z.string()),
}).strict();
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

