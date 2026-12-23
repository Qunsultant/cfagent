/**
 * #7577/#7780 — SupraSec v2 Hono API, generated from the one
 * operations registry (doors/operations.ts): each operation's
 * derived API path + CFO-standard API door name
 * (`api_sec_<operation>`, the OpenAPI operationId; the immutable
 * registry operationId stays the consumer binding in the door
 * catalogue) + one zod schema pair
 * generate its route here and its MCP tool in
 * registerSupraSecMcpTools, both calling the same direct service
 * handler. No hand-written sec settings route, no literal path.
 * Writes are platform-admin only; tenant server-resolved.
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { V2HonoEnv } from "./callerMiddleware";
import { isV2PlatformAdmin } from "./callerMiddleware";
import { V2ErrorSchema } from "../../../api/v2/schemas";
import type { Env } from "../../../types";
import {
  SUPRASEC_DOOR_OPERATIONS,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
} from "./operations";

const FORBIDDEN_BODY = {
  ok: false as const,
  code: "forbidden",
  error: "This operation requires platform-admin membership.",
};
const UNAUTHENTICATED_BODY = {
  ok: false as const,
  code: "unauthenticated",
  error: "Authentication required.",
};

export function registerV2SupraSecRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  for (const op of SUPRASEC_DOOR_OPERATIONS) {
    if (!op.handler) continue; // route operations register via their registrar (#7877)
    app.openapi(
      createRoute({
        method: op.method,
        path: deriveSupraSecApiPath(op.name),
        operationId: deriveSupraSecApiName(op.name),
        tags: ["SupraSec"],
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
          400: {
            description: "The write was refused — nothing was written",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
          401: {
            description: "Authentication required",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
          403: {
            description: "Platform-admin membership required",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
          503: {
            description: "D1 settings store is not bound",
            content: { "application/json": { schema: V2ErrorSchema } },
          },
        },
      }),
      async (c) => {
        if (!c.get("caller")) return c.json(UNAUTHENTICATED_BODY, 401);
        if (
          op.access === "platform-admin" &&
          !(await isV2PlatformAdmin(
            c.env as Env,
            c.get("caller")?.session?.internalUserId,
          ))
        ) {
          return c.json(FORBIDDEN_BODY, 403);
        }
        const input =
          op.method === "post" ? c.req.valid("json" as never) : {};
        const result = await op.handler!(c.env as Env, input);
        if (!result.ok) {
          return c.json(
            { ok: false as const, code: result.code, error: result.error },
            result.httpStatus,
          );
        }
        return c.json(result.value as never, 200);
      },
    );
  }
}
