/**
 * #7793 — SupraSoc REST doors on the v2 Hono API, generated from
 * the one operations registry (@supra/soc): each operation's Zod
 * schemas generate its api_soc_* route + OpenAPI here and its
 * mcp_soc_* MCP tool in registerSupraSocBizMcpTools, so the surfaces
 * cannot drift. No hand-written soc route in this file.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SUPRASOC_DOOR_OPERATIONS } from "@supra/soc";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraSocRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  for (const op of SUPRASOC_DOOR_OPERATIONS) {
    app.openapi(
      createRoute({
        method: op.method,
        path: op.path,
        tags: ["SupraSoc"],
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
        const caller = c.get("caller");
        if (!caller) {
          return c.json(
            { ok: false as const, code: "unauthenticated", error: "Authentication required." },
            401,
          );
        }
        // The zod-openapi validator already consumed + validated
        // the JSON body; re-reading c.req.raw would throw.
        const input = op.inputSchema.parse(
          (c.req as { valid: (target: string) => unknown }).valid("json") ?? {},
        );
        const { createWorkerAuditFn } = await import(
          "../../../server/routes/workerApiDispatch"
        );
        const output = op.outputSchema.parse(
          await op.handler(input as Record<string, unknown>, {
            env: c.env,
            sessionId: caller.userLogin,
            actingLogin: () => caller.userLogin,
            audit: createWorkerAuditFn(c.env, caller.userLogin),
          }),
        );
        return c.json(output, 200);
      },
    );
  }
}
