/**
 * #7469 — SupraVia door catalogue on the v2 Hono API. Same zod
 * schema as the MCP via_door_catalogue tool (one implementation).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SupraViaDoorCatalogueSchema, supraViaDoorCatalogue } from "../../../supra/supravia/doors/operations";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraViaRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/via/door",
      tags: ["SupraVia"],
      summary: "SupraVia HTTP door catalogue (dispatch groups, API + MCP surfaces)",
      responses: {
        200: {
          description: "SupraVia door catalogue",
          content: { "application/json": { schema: SupraViaDoorCatalogueSchema } },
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
      return c.json(supraViaDoorCatalogue(), 200);
    },
  );
}
