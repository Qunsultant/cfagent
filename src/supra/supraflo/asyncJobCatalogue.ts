/**
 * #7504 — SupraFlo async-jobs catalogue: one zod schema feeding BOTH
 * the v2 Hono API (@hono/zod-openapi) and the MCP tool (@hono/mcp),
 * so the surfaces cannot drift (SW-40 API/MCP generation way).
 * Standalone/light: importing this module never pulls the estate.
 */
import { z } from "zod";

/** #7504: async-job estate operations in the SupraFlo home. */
export const SUPRAFLO_ASYNC_JOB_OPERATIONS: readonly string[] = [
  "submitAsyncJob",
  "recoverQueuedAsyncJobs",
  "recoverStaleRunningAsyncJobs",
  "getAsyncJob",
  "listAsyncJobs",
  "executeAsyncJob",
  "sweepStaleAsyncJobs",
  "scheduleScreenerFollowups",
  "retryAsyncJob",
  "retryFailedChainJobs",
  "retireAsyncJobAlarms",
];

export const SupraFloAsyncJobsCatalogueSchema = z.object({
  capability: z.literal("supraflo"),
  alias: z.literal("@supra/flo"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  operations: z.array(z.string()),
  operationCount: z.number(),
});
export type SupraFloAsyncJobsCatalogue = z.infer<typeof SupraFloAsyncJobsCatalogueSchema>;

export function supraFloAsyncJobsCatalogue(): SupraFloAsyncJobsCatalogue {
  return SupraFloAsyncJobsCatalogueSchema.parse({
    capability: "supraflo",
    alias: "@supra/flo",
    surfaces: ["api", "mcp"],
    operations: [...SUPRAFLO_ASYNC_JOB_OPERATIONS],
    operationCount: SUPRAFLO_ASYNC_JOB_OPERATIONS.length,
  });
}

/** SupraReg registry entries (name -> module binding, SW-45 proposed). */
export const SUPRAFLO_REGISTRY_ENTRY = {
  name: "supraflo",
  alias: "@supra/flo",
  module: "src/supra/supraflo/index.ts",
  surfaces: ["api", "mcp"],
} as const;

export const SUPRAQUE_REGISTRY_ENTRY = {
  name: "supraque",
  alias: "@supra/que",
  module: "src/supra/supraque/webhookDelivery.ts",
  surfaces: ["api", "mcp"],
} as const;

export const SUPRAREC_REGISTRY_ENTRY = {
  name: "suprarec",
  alias: "@supra/rec",
  module: "src/supra/supraflo/asyncJobCatalogue.ts",
  surfaces: ["api", "mcp"],
} as const;
