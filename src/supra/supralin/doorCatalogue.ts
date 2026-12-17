/**
 * #7790 (Thin Orchestrator slice 4, #7456) — SupraLin door
 * catalogue: one zod schema feeding BOTH the v2 Hono API
 * (@hono/zod-openapi) and the MCP tools, so the surfaces cannot
 * drift (supravia-SW-2).
 */
import { z } from "zod";

export const SUPRALIN_API_ENDPOINTS: readonly string[] = [
  "GET /api/v2/lin/door",
  "POST /api/v2/lin/audit/event",
  "POST /api/v2/lin/reconcile/usage-events",
  "POST /api/v2/lin/reconcile/shard-jobs",
];

export const SUPRALIN_MCP_TOOLS: readonly string[] = [
  "lin_door_catalogue",
  "lin_record_audit_event",
  "lin_reconcile_usage_events",
  "lin_reconcile_shard_jobs",
];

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
