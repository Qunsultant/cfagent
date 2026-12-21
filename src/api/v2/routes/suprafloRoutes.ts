/**
 * #7504 — SupraFlo async-jobs catalogue on the v2 Hono API. Same zod
 * schema as the MCP flo_async_jobs_catalogue tool (one implementation).
 *
 * #7793 — the api_flo_* JOB doors, generated from the one
 * operations registry (@supra/flo/doors): each operation's zod
 * schema generates its route + OpenAPI here and its mcp_flo_*
 * tool in registerSupraFloMcpTools, so the surfaces cannot
 * drift. No hand-written flo job route in this file; the
 * catalogue route above predates the registry and stays.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { SupraFloAsyncJobsCatalogueSchema, supraFloAsyncJobsCatalogue } from "@supra/flo";
import {
  SUPRAFLO_DOOR_OPERATIONS,
  executeSupraFloOperation,
  floEnvelope,
} from "@supra/flo/doors";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";
import { readDoorInput } from "./doorInput";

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

  for (const op of SUPRAFLO_DOOR_OPERATIONS) {
    app.openapi(
      createRoute({
        method: op.method,
        path: op.path,
        tags: ["SupraFlo"],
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
        const parsedInput = await readDoorInput(c.req.raw);
        if (parsedInput.ok === false) {
          return c.json({ ok: false as const, code: "invalid_json", error: parsedInput.error }, 400);
        }
        const parsed = op.inputSchema.safeParse(parsedInput.input);
        if (!parsed.success) {
          return c.json(
            { ok: false as const, code: "invalid_input", error: parsed.error.message },
            400,
          );
        }
        const data = await executeSupraFloOperation(op, parsed.data as Record<string, unknown>, {
          env: c.env,
          actingLogin: caller.userLogin,
          sessionId: caller.userLogin,
          audit: () => {},
        });
        return c.json(floEnvelope(op, data), 200);
      },
    );
  }
}
