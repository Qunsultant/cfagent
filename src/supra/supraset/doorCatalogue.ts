/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSet door catalogue:
 * one zod schema feeding BOTH the v2 Hono API (@hono/zod-openapi)
 * and the MCP tools (@hono/mcp), so the surfaces cannot drift
 * (SW-40 API/MCP generation way).
 */
import { z } from "zod";

/** #7577: the SupraSet API endpoints (the moved settings estate). */
export const SUPRASET_API_ENDPOINTS: readonly string[] = [
  "GET /api/v2/set/door",
  "GET /api/v2/set/managed-settings/{key}",
  "POST /api/v2/set/managed-settings",
  "GET /api/v2/set/copilot/{login}/settings/{key}",
  "POST /api/v2/set/copilot/{login}/settings",
  "GET /api/v2/set/report-dispatch/hitl",
  "POST /api/v2/set/report-dispatch/hitl",
  "GET /api/v2/set/report-confirmation/ttl",
  "POST /api/v2/set/report-confirmation/ttl",
  "GET /api/v2/set/research-config",
  "POST /api/v2/set/research-config",
  "POST /api/v2/set/settings-changed",
];

/** #7577: the SupraSet MCP tools (same schemas as the API). */
export const SUPRASET_MCP_TOOLS: readonly string[] = [
  "set_door_catalogue",
  "set_get_setting",
  "set_write_setting",
  "set_get_copilot_setting",
  "set_write_copilot_setting",
  "set_get_report_dispatch_hitl",
  "set_write_report_dispatch_hitl",
  "set_get_report_confirmation_ttl",
  "set_write_report_confirmation_ttl",
  "set_get_research_config",
  "set_write_research_config",
  "set_notify_settings_changed",
];

export const SupraSetDoorCatalogueSchema = z.object({
  capability: z.literal("supraset"),
  alias: z.literal("@supra/set"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  apiEndpoints: z.array(z.string()),
  mcpTools: z.array(z.string()),
}).strict();
export type SupraSetDoorCatalogue = z.infer<typeof SupraSetDoorCatalogueSchema>;

export function supraSetDoorCatalogue(): SupraSetDoorCatalogue {
  return SupraSetDoorCatalogueSchema.parse({
    capability: "supraset",
    alias: "@supra/set",
    surfaces: ["api", "mcp"],
    apiEndpoints: [...SUPRASET_API_ENDPOINTS],
    mcpTools: [...SUPRASET_MCP_TOOLS],
  });
}

/** SupraReg registry entry (name -> module binding, SW-45 proposed). */
export const SUPRASET_REGISTRY_ENTRY = {
  name: "supraset",
  alias: "@supra/set",
  module: "src/supra/supraset/index.ts",
  surfaces: ["api", "mcp"],
} as const;
