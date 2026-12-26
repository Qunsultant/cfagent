/**
 * #7579 — SupraPub REST doors on the v2 Hono API, generated
 * from the one operations registry (@supra/pub/doors): each
 * operation's strict Zod schemas generate its route + OpenAPI
 * here and its MCP tool in registerSupraPubMcpTools, so the
 * surfaces cannot drift. No hand-written pub route in this file.
 *
 * #7884: query-input operations, the per-operation feature
 * gate (legacy route gate preserved, checked before auth as
 * the legacy chain did), and coded door errors rendered with
 * their HTTP status. `registerSupraPubRegistryRoutes` is the
 * one registrar — the v2 app registers every operation, the
 * tekhub worker registers the catalogue operation only
 * (internal composition; no hand duplicate, no wider
 * exposure).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import {
  SUPRAPUB_DOOR_OPERATIONS,
  SupraPubDoorError,
  supraPubFeatureEnabled,
  type SupraPubOperationCaller,
  type SupraPubDoorOperation,
} from "@supra/pub/doors";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { requestExecutionContext } from "@supra/sec/doors/apiRequestContext";
import { V2ErrorSchema } from "../schemas";

export interface SupraPubRegistryRouteOptions {
  /** Operations to register (default: the whole registry). */
  operations?: readonly SupraPubDoorOperation[];
  /**
   * Caller resolution. Default: the v2 caller middleware
   * state; absent caller answers 401 before the handler.
   * Tekhub passes its internal composition caller for the
   * catalogue operation only.
   */
  resolveCaller?: (c: never) => SupraPubOperationCaller | null | undefined;
}

export function registerSupraPubRegistryRoutes(
  app: OpenAPIHono<V2HonoEnv>,
  options: SupraPubRegistryRouteOptions = {},
): void {
  const operations = options.operations ?? SUPRAPUB_DOOR_OPERATIONS;
  for (const op of operations) {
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
          : op.inputLocation === "query"
            ? { request: { query: op.inputSchema as never } }
            : {}),
        responses: {
          200: {
            description: op.description,
            content: {
              "application/json": { schema: op.outputSchema },
            },
          },
          400: {
            description: "Invalid request",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
          401: {
            description: "Authentication required",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
          404: {
            description: "Not found or feature disabled",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
          409: {
            description: "Conflict",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
          500: {
            description: "Door unavailable",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
        },
      }),
      async (c) => {
        const caller = options.resolveCaller
          ? options.resolveCaller(c as never)
          : c.get("caller");
        // Legacy gate order: feature-disabled 404 before auth.
        if (
          !(await supraPubFeatureEnabled(
            c.env,
            op,
            caller
              ? {
                  userLogin: caller.userLogin,
                  principalKind: caller.principalKind,
                }
              : null,
          ))
        ) {
          return c.json(
            {
              ok: false as const,
              code: "FEATURE_DISABLED",
              error: `Feature '${op.featureFlag}' is disabled.`,
              details: { feature: op.featureFlag },
            },
            404,
          );
        }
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
        try {
          // The zod-openapi validator already consumed and
          // validated the body/query against op.inputSchema —
          // reading the raw body again throws "Body is unusable".
          const input =
            op.method === "post"
              ? c.req.valid("json" as never)
              : op.inputLocation === "query"
                ? c.req.valid("query" as never)
                : op.inputSchema.parse({});
          // #7890: thread the validated ExecutionContext carried
          // on the request into the door handler.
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
        } catch (err) {
          if (err instanceof SupraPubDoorError) {
            return c.json(
              { ok: false as const, code: err.code, error: err.message },
              err.status as never,
            );
          }
          throw err;
        }
      },
    );
  }
}

export function registerV2SupraPubRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  registerSupraPubRegistryRoutes(app);
}
