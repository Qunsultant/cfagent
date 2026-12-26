/**
 * Issue #8031 — options door schemas: the ONE existing options
 * screen schemas, re-exported from their current home so the
 * generated route/MCP/OpenAPI surfaces share exactly the schema
 * the legacy route documents. No second schema definition.
 */
export {
  OptionsScreenBodySchema,
  OptionsScreenQuerySchema,
  OptionsScreenResponseSchema,
} from "../../../api/v2/domainSchemas";
import { z } from "@hono/zod-openapi";

export const OptionsErrorResponseSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
});
