import { readDoorInput } from "./doorInput";
/**
 * #7793 — SupraRSI REST doors on the v2 Hono API, generated from
 * the one operations registry (@supra/rsi): each operation's Zod
 * schema generates its route + OpenAPI here and its MCP tool in
 * registerSupraRsiMcpTools, so the surfaces cannot drift. The
 * verified caller is threaded into the handler; identity is never
 * read from the request body. No hand-written rsi route here.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SUPRARSI_DOOR_OPERATIONS } from "@supra/rsi";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraRsiRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  for (const op of SUPRARSI_DOOR_OPERATIONS) {
    app.openapi(
      createRoute({
        method: op.method,
        path: op.path,
        tags: ["SupraRSI"],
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
        const parsedInput = await readDoorInput(c.req.raw); if (parsedInput.ok === false) return c.json({ ok: false as const, code: "invalid_json", error: parsedInput.error }, 400); const input = op.inputSchema.parse(parsedInput.input);
        const output = op.outputSchema.parse(
          await op.handler(c.env, input as Record<string, unknown>, caller),
        );
        return c.json(output, 200);
      },
    );
  }
}
