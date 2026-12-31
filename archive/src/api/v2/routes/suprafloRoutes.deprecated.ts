/** @deprecated superseded-by: src/supra/supraflo/operations.ts async_jobs_catalogue generated operation (#8141). Zero callers: app.ts registration removed, MCP flo_async_jobs_catalogue replaced by mcp_flo_async_jobs_catalogue. */
/**
 * #7504 — SupraFlo async-jobs catalogue on the v2 Hono API. Same zod
 * schema as the MCP flo_async_jobs_catalogue tool (one implementation).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SupraFloAsyncJobsCatalogueSchema, supraFloAsyncJobsCatalogue } from "@supra/flo";
import type { V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraFloRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/flo/async-jobs",
      tags: ["SupraFlo"],
      summary: "SupraFlo async-jobs catalogue (estate operations, API + MCP surfaces)",
      responses: {
        200: {
          description: "SupraFlo async-jobs catalogue",
          content: { "application/json": { schema: SupraFloAsyncJobsCatalogueSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    (c) => {
      if (!c.get("caller")) {
        return c.json(
          { ok: false as const, code: "unauthenticated", error: "Authentication required." },
          401,
        );
      }
      return c.json(supraFloAsyncJobsCatalogue(), 200);
    },
  );
}
