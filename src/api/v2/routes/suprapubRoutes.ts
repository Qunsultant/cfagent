/**
 * #7579 — SupraPub door catalogue on the v2 Hono API. Same Zod
 * schema as the MCP pub_door_catalogue tool (one implementation),
 * consuming the merged SupraVia door-catalogue pattern (#7469).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import {
  SupraPubDoorCatalogueSchema,
  SupraPubEmailChannelSchema,
  supraPubDoorCatalogue,
  supraPubEmailChannel,
} from "@supra/pub/doors";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraPubRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/pub/door",
      tags: ["SupraPub"],
      summary: "SupraPub delivery door catalogue (channels, API + MCP surfaces)",
      responses: {
        200: {
          description: "SupraPub delivery door catalogue",
          content: { "application/json": { schema: SupraPubDoorCatalogueSchema } },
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
      return c.json(supraPubDoorCatalogue(), 200);
    },
  );
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/pub/email",
      tags: ["SupraPub"],
      summary: "SupraPub email channel descriptor (configured transports, API + MCP surfaces)",
      responses: {
        200: {
          description: "SupraPub email channel descriptor",
          content: { "application/json": { schema: SupraPubEmailChannelSchema } },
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
      return c.json(supraPubEmailChannel(c.env), 200);
    },
  );
}
