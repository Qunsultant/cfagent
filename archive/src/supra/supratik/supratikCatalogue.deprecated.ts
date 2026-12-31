// @deprecated superseded-by: src/supra/supratik/gateway/operations.ts (#7793)
/**
 * #7506 (fix) — SupraTik async-job alarm catalogue: one zod schema feeding BOTH
 * the v2 Hono API (@hono/zod-openapi) and the MCP tool (@hono/mcp),
 * so the surfaces cannot drift (SW-40 API/MCP generation way).
 * Standalone/light: importing this module never pulls the estate.
 */
import { z } from "zod";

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
