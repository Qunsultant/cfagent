/**
 * #7853 / #8575 — SupraTik REST surface on the v2 Hono API,
 * generated from the one operations registry (@supra/tik) through
 * the one SupraVia gateway registrar (@supra/via/doors): each
 * operation's strict Zod schemas generate its route + OpenAPI
 * here and its MCP tool in registerSupraTikMcpTools, so the
 * surfaces cannot drift. Route construction, caller-presence
 * authentication, door-input reading, error shaping, and
 * input/output parsing are owned once by the registrar; this
 * module keeps only the registry plus its transport/error ports.
 * No hand-written tik route in this file.
 */
import type { OpenAPIHono } from "@hono/zod-openapi";
import { SUPRATIK_DOOR_OPERATIONS } from "@supra/tik";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { registerGatewayOperations } from "@supra/via/doors";
import { V2ErrorSchema } from "../schemas";
import { readDoorInput } from "@supra/via/doors";

export function registerV2SupraTikRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  registerGatewayOperations(app, SUPRATIK_DOOR_OPERATIONS, {
    tags: ["SupraTik"],
    errorSchema: V2ErrorSchema,
    readInput: readDoorInput,
  });
}
