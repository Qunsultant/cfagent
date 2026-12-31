/**
 * #7469 — SupraVia gateway catalogue on the v2 Hono API. Same zod
 * schema as the MCP via_gateway_catalogue tool (one implementation).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SupraViaGatewayCatalogueSchema, supraViaGatewayCatalogue } from "@supra/via";
import type { V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraViaRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/via/gateway",
      tags: ["SupraVia"],
      summary: "SupraVia HTTP gateway catalogue (dispatch groups, API + MCP surfaces)",
      responses: {
        200: {
          description: "SupraVia gateway catalogue",
          content: { "application/json": { schema: SupraViaGatewayCatalogueSchema } },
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
      return c.json(supraViaGatewayCatalogue(), 200);
    },
  );
}
