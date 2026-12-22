import { readDoorInput } from "./doorInput";
/**
 * #8045 — SupraTap REST door generated from the one Zod definition
 * (@supra/tap/doors): api_tap_index_list_refresh route + OpenAPI
 * here, mcp_tap_index_list_refresh tool in registerSupraTapMcpTools.
 * No hand-written tap route, no command layer.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SUPRATAP_DOOR_OPERATIONS } from "@supra/tap/doors";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraTapRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  for (const op of SUPRATAP_DOOR_OPERATIONS) {
    app.openapi(
      createRoute({
        method: op.method,
        path: op.path,
        tags: ["SupraTap"],
        summary: op.description,
        request: {
          body: { content: { "application/json": { schema: op.inputSchema } } },
        },
        responses: {
          200: {
            description: op.description,
            content: { "application/json": { schema: op.outputSchema } },
          },
          400: { description: "Invalid input", content: { "application/json": { schema: V2ErrorSchema } } },
          401: {
            description: "Authentication required",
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
        const parsedInput = await readDoorInput(c.req.raw);
        if (parsedInput.ok === false)
          return c.json({ ok: false as const, code: "invalid_json", error: parsedInput.error }, 400);
        const input = op.inputSchema.parse(parsedInput.input);
        const output = op.outputSchema.parse(await op.handler(c.env, input));
        return c.json(output, 200);
      },
    );
  }
}
