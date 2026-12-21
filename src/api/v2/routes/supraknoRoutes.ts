import { readDoorInput } from "./doorInput";
/**
 * #7793 — SupraKno REST doors on the v2 Hono API, generated from
 * the one operations registry (@supra/kno): each operation's Zod
 * schemas generate its api_kno_* route + OpenAPI here and its
 * mcp_kno_* tool in registerSupraKnoMcpTools, so the surfaces
 * cannot drift. No hand-written kno route in this file. The
 * verified caller login rides into the core (report discipline,
 * #2246); it is never read from the request body.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SUPRAKNO_DOOR_OPERATIONS } from "@supra/kno";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraKnoRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  for (const op of SUPRAKNO_DOOR_OPERATIONS) {
    app.openapi(
      createRoute({
        method: op.method,
        path: op.path,
        tags: ["SupraKno"],
        summary: op.description,
        request: {
          body: {
            content: {
              "application/json": { schema: op.inputSchema },
            },
          },
        },
        responses: {
          200: {
            description: op.description,
            content: {
              "application/json": { schema: op.outputSchema },
            },
          },
          400: { description: "Invalid input", content: { "application/json": { schema: V2ErrorSchema } } },
          401: {
            description: "Authentication required",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
        },
      }),
      async (c) => {
        const caller = c.get("caller");
        if (!caller) {
          return c.json(
            {
              ok: false as const,
              code: "unauthenticated",
              error: "Authentication required.",
            },
            401,
          );
        }
        const parsedInput = await readDoorInput(c.req.raw);
        if (parsedInput.ok === false) return c.json({ ok: false as const, code: "invalid_json", error: parsedInput.error }, 400);
        const input = op.inputSchema.parse(parsedInput.input);
        const output = op.outputSchema.parse(
          await op.handler(c.env, input as Record<string, unknown>, caller.userLogin),
        );
        return c.json(output, 200);
      },
    );
  }
}
