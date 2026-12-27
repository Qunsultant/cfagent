// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
/**
 * #7577/#7793 — SupraSet operation definitions: the ONE definition
 * per operation in this home. scripts/generate-operations.mjs
 * reads SUPRASET_DOOR_OPERATIONS directly and generates the API
 * door, MCP tool, OpenAPI operation, typed client and SupraReg
 * seed row — no catalogue file, no declaration aggregation, no
 * adapter between definition and generation. Actual surface
 * names are the legacy set_* family; canonical api_set_/mcp_set_
 * names derive from slug + operation in the generator.
 * Endpoint/tool lists below derive from these definitions.
 */
import { z } from "zod";

export interface SupraSetDoorOperation {
  capability: "supraset";
  slug: "set";
  operation: string;
  apiName: string;
  mcpName: string;
  scope: "read" | "write";
  method: "get" | "post";
  path: string;
  description: string;
  source: string;
}

const setOp = (
  operation: string,
  method: "get" | "post",
  path: string,
  description: string,
): SupraSetDoorOperation => ({
  capability: "supraset",
  slug: "set",
  operation,
  apiName: `set_${operation}`,
  mcpName: `set_${operation}`,
  scope: method === "get" ? "read" : "write",
  method,
  path,
  description,
  source: "supraset/doors/operations.ts:SUPRASET_DOOR_OPERATIONS",
});

export const SUPRASET_DOOR_OPERATIONS: readonly SupraSetDoorOperation[] = [
  setOp("door_catalogue", "get", "/api/v2/set/door", "SupraSet door catalogue (settings estate, API + MCP surfaces)."),
  setOp("get_setting", "get", "/api/v2/set/managed-settings/{key}", "Read one global managed setting from D1 mas_settings (null when absent)."),
  setOp("write_setting", "post", "/api/v2/set/managed-settings", "Write one global managed setting (platform-admin only)."),
  setOp("get_copilot_setting", "get", "/api/v2/set/copilot/{login}/settings/{key}", "Read one per-login stock-copilot setting (own login, or platform admin)."),
  setOp("write_copilot_setting", "post", "/api/v2/set/copilot/{login}/settings", "Write one per-login stock-copilot setting (own login, or platform admin)."),
  setOp("get_report_dispatch_hitl", "get", "/api/v2/set/report-dispatch/hitl", "Read the report-dispatch HITL flag (default ON)."),
  setOp("write_report_dispatch_hitl", "post", "/api/v2/set/report-dispatch/hitl", "Set the report-dispatch HITL flag (platform-admin only)."),
  setOp("get_report_confirmation_ttl", "get", "/api/v2/set/report-confirmation/ttl", "Read the report-confirmation TTL in ms (default 24h)."),
  setOp("write_report_confirmation_ttl", "post", "/api/v2/set/report-confirmation/ttl", "Set the report-confirmation TTL in ms (platform-admin only)."),
  setOp("get_research_config", "get", "/api/v2/set/research-config", "Read the effective research config (stored overrides over defaults)."),
  setOp("write_research_config", "post", "/api/v2/set/research-config", "Write a research-config patch (platform-admin only)."),
  setOp("notify_settings_changed", "post", "/api/v2/set/settings-changed", "Deliver a settings-change notification (fact only — the subscriber re-resolves the selection)."),
];

/** #7577: the SupraSet API endpoints, derived from the definitions. */
export const SUPRASET_API_ENDPOINTS: readonly string[] =
  SUPRASET_DOOR_OPERATIONS.map((op) => `${op.method.toUpperCase()} ${op.path}`);

/** #7577: the SupraSet MCP tools, derived from the definitions. */
export const SUPRASET_MCP_TOOLS: readonly string[] =
  SUPRASET_DOOR_OPERATIONS.map((op) => op.mcpName);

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

