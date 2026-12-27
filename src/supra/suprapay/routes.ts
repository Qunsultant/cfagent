/**
 * SupraPay REST surface on the v2 Hono API, generated from the one
 * operation definitions (@supra/pay) through the one Hono
 * middleware gateway (#8769): each definition generates its
 * api_pay_<operation> route + OpenAPI here and its MCP tool in
 * registerSupraPayMcpTools, so the surfaces cannot drift. No
 * hand-written pay route in this file.
 */
import type { OpenAPIHono } from "@hono/zod-openapi";
import { SUPRAPAY_OPERATIONS } from "./operations";
import type { Env } from "../../types";
import type { GatewayCaller } from "@supra/via/gateway";

type V2HonoEnv = { Bindings: Env; Variables: { caller: GatewayCaller | null } };
import { registerApiOperations } from "@supra/via/gateway";
import { V2ErrorSchema } from "../../api/v2/schemas";
import { readDoorInput } from "../../api/v2/routes/doorInput";

export function registerV2SupraPayRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  registerApiOperations(app, SUPRAPAY_OPERATIONS, {
    tags: ["SupraPay"],
    errorSchema: V2ErrorSchema,
    readInput: readDoorInput,
  });
}
