import { readDoorInput } from "./doorInput";
/**
 * #7579 — SupraPub REST doors on the v2 Hono API, generated
 * from the one operations registry (@supra/pub/doors): each
 * operation's strict Zod schemas generate its route + OpenAPI
 * here and its MCP tool in registerSupraPubMcpTools, so the
 * surfaces cannot drift. No hand-written pub route in this file.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SUPRAPUB_DOOR_OPERATIONS } from "@supra/pub/doors";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { requestExecutionContext } from "@supra/sec/doors/apiRequestContext";
import { V2ErrorSchema } from "../schemas";

export function registerV2SupraPubRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  for (const op of SUPRAPUB_DOOR_OPERATIONS) {
    app.openapi(
      createRoute({
        method: op.method,
        path: op.path,
        tags: ["SupraPub"],
        summary: op.description,
        ...(op.method === "post"
          ? {
              request: {
                body: {
                  content: {
                    "application/json": { schema: op.inputSchema },
                  },
                },
              },
            }
          : {}),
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
        // #7890 slice C: thread the validated ExecutionContext
        // carried on the request (resolved once at the fetch
        // boundary, @supra/sec apiRequestContext) into the door
        // handler — tenant/principal from the context, never
        // re-resolved from the login. Absent/denied outcomes
        // carry no context (observe-mode boundary contract).
        const carried = requestExecutionContext(c.req.raw);
        const executionContext =
          carried?.outcome === "resolved" ? carried.context : undefined;
        const output = op.outputSchema.parse(
          await op.handler(c.env, input, {
            userLogin: caller.userLogin,
            principalKind: caller.principalKind,
            ...(executionContext ? { executionContext } : {}),
          }),
        );
        return c.json(output, 200);
      },
    );
  }
}
