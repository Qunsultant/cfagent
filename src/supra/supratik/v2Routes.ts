/**
 * #7853 / #8575 — SupraTik REST surface on the v2 Hono API,
 * generated from the one operation definitions (@supra/tik) through
 * the one Hono middleware gateway (#8769): each definition
 * generates its route + OpenAPI here and its MCP tool in
 * registerSupraTikMcpTools, so the surfaces cannot drift. The
 * middleware chain owns error format, audit, user/tenant/broker
 * checks, limits/rate limit and validation once; this module
 * keeps only the definitions plus its transport/error ports.
 * No hand-written tik route in this file.
 */
import type { OpenAPIHono } from "@hono/zod-openapi";
import { SUPRATIK_OPERATIONS } from "@supra/tik";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { registerApiOperations } from "@supra/via/gateway";
import { V2ErrorSchema } from "../../api/v2/schemas";
import { readOperationInput } from "@supra/via/gateway";

export function registerV2SupraTikRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  registerApiOperations(app, SUPRATIK_OPERATIONS, {
    tags: ["SupraTik"],
    errorSchema: V2ErrorSchema,
    readInput: readOperationInput,
  });
}
