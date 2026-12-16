/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSec door catalogue:
 * one zod schema feeding BOTH the v2 Hono API (@hono/zod-openapi)
 * and the MCP tools (@hono/mcp), so the surfaces cannot drift
 * (SW-40 API/MCP generation way).
 */
import { z } from "zod";

/** #7577: the SupraSec API endpoints (the moved security settings estate). */
export const SUPRASEC_API_ENDPOINTS: readonly string[] = [
  "GET /api/v2/sec/door",
  "GET /api/v2/sec/idp-profile/config",
  "POST /api/v2/sec/idp-profile/config",
  "GET /api/v2/sec/governance/halt",
  "POST /api/v2/sec/governance/halt",
];

/** #7577: the SupraSec MCP tools (same schemas as the API). */
export const SUPRASEC_MCP_TOOLS: readonly string[] = [
  "sec_door_catalogue",
  "sec_get_idp_profile_config",
  "sec_write_idp_profile_config",
  "sec_get_governed_halt",
  "sec_write_governed_halt",
];

export const SupraSecDoorCatalogueSchema = z.object({
  capability: z.literal("suprasec"),
  alias: z.literal("@supra/sec"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  apiEndpoints: z.array(z.string()),
  mcpTools: z.array(z.string()),
}).strict();
export type SupraSecDoorCatalogue = z.infer<typeof SupraSecDoorCatalogueSchema>;

export function supraSecDoorCatalogue(): SupraSecDoorCatalogue {
  return SupraSecDoorCatalogueSchema.parse({
    capability: "suprasec",
    alias: "@supra/sec",
    surfaces: ["api", "mcp"],
    apiEndpoints: [...SUPRASEC_API_ENDPOINTS],
    mcpTools: [...SUPRASEC_MCP_TOOLS],
  });
}

/** SupraReg registry entry (name -> module binding, SW-45 proposed). */
export const SUPRASEC_REGISTRY_ENTRY = {
  name: "suprasec",
  alias: "@supra/sec",
  module: "src/supra/suprasec/index.ts",
  surfaces: ["api", "mcp"],
} as const;
