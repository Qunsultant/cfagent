/**
 * #8045 / #8599 — SupraTap REST surface on the v2 Hono API,
 * generated from the one operations registry (@supra/tap/doors)
 * through the one SupraVia gateway registrar (@supra/via/doors):
 * the operation's strict Zod schemas generate its route + OpenAPI
 * here and its MCP tool in registerSupraTapMcpTools, so the
 * surfaces cannot drift. Route construction, caller-presence
 * authentication, door-input reading, error shaping, and
 * input/output parsing are owned once by the registrar (#8575,
 * SupraTik first consumer); this module keeps only the registry
 * plus its transport/error ports. The registry handler is typed
 * by its own input schema, so the consumer adapts it at the
 * gateway boundary (Adapter): the registrar has already parsed
 * the input with that same schema before dispatch, so the
 * adaptation re-types the parsed value and changes no behavior.
 * No hand-written tap route in this file.
 */
import type { OpenAPIHono } from "@hono/zod-openapi";
import { SUPRATAP_DOOR_OPERATIONS } from "@supra/tap/doors";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { registerGatewayOperations } from "@supra/via/doors";
import { V2ErrorSchema } from "../schemas";
import { readDoorInput } from "./doorInput";

export function registerV2SupraTapRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  registerGatewayOperations(
    app,
    SUPRATAP_DOOR_OPERATIONS.map((op) => ({
      ...op,
      handler: (
        env: Parameters<typeof op.handler>[0],
        input: Record<string, unknown>,
      ) => op.handler(env, input as Parameters<typeof op.handler>[1]),
    })),
    {
      tags: ["SupraTap"],
      errorSchema: V2ErrorSchema,
      readInput: readDoorInput,
    },
  );
}
