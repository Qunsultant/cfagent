/**
 * #7631 — suprahub composition routes to platform workers. One
 * public entry; workers internal. Path-routed contract call to the
 * tekhub worker's SupraPub door, resolved from the externalized
 * registry (config/platform-workers.json).
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { callPlatformDoor } from "../../../platforms/suprahub/contractClient";
import { SupraPubDoorCatalogueSchema } from "@supra/pub/doors";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2PlatformRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/platforms/tekhub/pub/door",
      tags: ["SupraHub platforms"],
      summary: "SupraPub door catalogue served by the tekhub platform worker",
      responses: {
        200: {
          description: "SupraPub delivery door catalogue from tekhub",
          content: { "application/json": { schema: SupraPubDoorCatalogueSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
        502: {
          description: "Platform worker unreachable",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) {
        return c.json(
          { ok: false as const, code: "unauthenticated", error: "Authentication required." },
          401,
        );
      }
      try {
        const env = (c.env ?? {}) as unknown as Record<string, string | undefined>;
        const { status, body } = await callPlatformDoor("tekhub", "SupraPub", env);
        if (status !== 200) {
          return c.json(
            { ok: false as const, code: "platform_worker_error", error: `tekhub responded ${status}` },
            502,
          );
        }
        return c.json(SupraPubDoorCatalogueSchema.parse(body), 200);
      } catch (err) {
        return c.json(
          {
            ok: false as const,
            code: "platform_worker_unreachable",
            error: err instanceof Error ? err.message : String(err),
          },
          502,
        );
      }
    },
  );
}
