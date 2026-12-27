/**
 * SupraRes screener doors: REST route + MCP tool registration
 * generated from the one operation definition set
 * (core/screenerOperations.ts). Registration only — operation
 * definitions, execution, and projection live in core so
 * non-door consumers (chat turn tools) consume them without
 * importing a door module.
 */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { ScreenerCaller } from "../core/screenerPersona";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DomainHonoEnv } from "../../../api/v2/routes/domainBridge";
import {
  declareToolScope,
  resolveToolScope,
} from "@supra/sec/authz/mcpPermissionPorts";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import type { Env } from "../../../types";
import {
  SCREENER_OPERATIONS,
  executeScreenerInput,
  executeScreenerOperation,
  mcpInputToScreenerInput,
  type ScreenerOperationId,
} from "../core/screenerOperations";
import { ScreenerErrorResponseSchema } from "../core/screenerSchemas";

export {
  SCREENER_DOOR_DEFINITIONS,
  SCREENER_OPERATIONS,
  executeScreenerInput,
  executeScreenerOperation,
  mcpInputToScreenerInput,
  projectScreenerResponse,
  screenerCatalogue,
  type ScreenerDoorDefinition,
  type ScreenerDoorDeps,
  type ScreenerOperation,
  type ScreenerOperationId,
  type ScreenerOperationInput,
  type ScreenerServiceContext,
} from "../core/screenerOperations";

/**
 * Authenticated dispatch pin (#7949): the REST door entry —
 * same implementation as executeScreenerOperation with the
 * caller resolved at the boundary, never from a header. The
 * door binds the resolver; core consumes it as a port.
 */
export async function dispatchScreenerOperation(
  id: ScreenerOperationId,
  request: Request,
  env: Env,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response> {
  return executeScreenerOperation(
    id,
    request,
    env,
    executionWaiter,
    undefined,
    {
      resolveCaller: resolveApiCaller,
    },
  );
}

const asSchema = (s: unknown): z.ZodTypeAny => s as z.ZodTypeAny;

const TAG = "Market data & screens";

/**
 * Register every screener operation on the domain app, generated
 * from SCREENER_OPERATIONS. The app's raw-snapshot middleware
 * preserves the unread body for the door; validation errors
 * never pre-empt the door's auth-first answer (the app's
 * defaultHook swallows them, schemas document, service enforces).
 */
export function registerScreenerRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const registered = new Set<string>();
  for (const op of SCREENER_OPERATIONS) {
    // Latest and history share GET /runs (view is a query): the
    // route registers once, dispatch selects the operation by
    // the declared view value.
    if (op.resource.view) continue;
    const routeKey = `${op.method} ${op.path}`;
    if (registered.has(routeKey)) continue;
    registered.add(routeKey);
    const requestSection: Record<string, unknown> = {};
    if (op.requestParams) requestSection.params = op.requestParams;
    if (op.requestQuery) requestSection.query = op.requestQuery;
    if (op.requestBody) {
      requestSection.body = {
        required: false,
        content: { "application/json": { schema: op.requestBody } },
      };
    }
    const success = {
      description: `${op.summary} response`,
      content: { "application/json": { schema: op.responseSchema } },
    };
    const error = (description: string) => ({
      description,
      content: {
        "application/json": { schema: asSchema(ScreenerErrorResponseSchema) },
      },
    });
    const routeDef = createRoute({
      method: op.method,
      path: op.path,
      operationId: op.id,
      tags: [TAG],
      summary: op.summary,
      description: op.summary,
      ...(Object.keys(requestSection).length > 0
        ? { request: requestSection as never }
        : {}),
      responses: {
        200: success,
        ...(op.successStatus ? { [op.successStatus]: success } : {}),
        400: error("Validation or request error"),
        401: error("Unauthorized"),
        403: error("Forbidden"),
      },
    });
    app.openapi(
      routeDef as never,
      (async (c: Context<DomainHonoEnv>) => {
        const waiter = (p: Promise<unknown>) => {
          try {
            c.executionCtx.waitUntil(p);
          } catch {
            // No ExecutionContext in direct unit tests.
          }
        };
        const snapshot = c.get("rawSnapshot");
        const req = snapshot && !snapshot.bodyUsed ? snapshot : c.req.raw;
        const view = new URL((req as Request).url).searchParams.get("view");
        const viewOp = SCREENER_OPERATIONS.find(
          (o) =>
            o.method === op.method &&
            o.path === op.path &&
            o.resource.view === view,
        );
        return dispatchScreenerOperation(
          viewOp && view ? viewOp.id : op.id,
          req as Request,
          c.env,
          waiter,
        );
      }) as never,
    );
  }
}

/** SupraReg registry entry: operations registered mechanically from this definition. */
export const SUPRARES_SCREENER_REGISTRY_ENTRY = {
  name: "screener",
  alias: "@supra/res",
  module: "src/supra/suprares/doors/screenerRoutes.ts",
  surfaces: ["api", "mcp"],
  operations: SCREENER_OPERATIONS.map((op) => op.id),
} as const;

/**
 * Uniform generation registry (#8823): projection of the one
 * SCREENER_DOOR_DEFINITIONS into the CTO pipeline shape, so
 * generate-operations emits API+MCP+OpenAPI+client+SupraReg seed
 * parity for EquityHub screener operations. Derived, never
 * hand-kept; source names this file:export per generator rule.
 */
export const SCREENER_DOOR_OPERATIONS = SCREENER_OPERATIONS.map((op) => ({
  capability: "suprares" as const,
  slug: "screener" as const,
  operation: op.definition.operation,
  apiName: op.definition.apiName,
  mcpName: op.definition.mcpName,
  source: "suprares/doors/screenerRoutes.ts:SCREENER_DOOR_OPERATIONS" as const,
  description: op.summary,
  scope: op.access.scope,
  method: op.method,
  path: op.path,
  inputSchema: op.mcpInputSchema,
  outputSchema: op.responseSchema,
  permission: op.definition.permission,
  resource: op.resource,
  definition: op.definition,
}));

export const SCREENER_MCP_TOOL_METADATA = SCREENER_OPERATIONS.map((op) => ({
  name: op.mcpTool,
  scope: op.access.scope,
  executionMode: "sync" as const,
  description: op.summary,
  inputSchema: z.toJSONSchema(op.mcpInputSchema as never) as Record<
    string,
    unknown
  >,
}));

/**
 * Generated MCP tools: caller -> mcp_screener_<operation> -> same
 * SupraRes service as the v2 API door. Caller resolved once at the
 * MCP boundary; input translated to the typed service input; no
 * command layer, no fabricated Request, no intermediary. Scope
 * derives from the one definition's access declaration.
 */
export function registerScreenerMcpTools(
  server: McpServer,
  env: Env,
  caller: ScreenerCaller,
): void {
  for (const op of SCREENER_OPERATIONS) {
    // Static scope declarations are immutable; declare only when
    // the tool has no scope yet.
    if (!resolveToolScope(op.mcpTool)) {
      declareToolScope(op.mcpTool, op.access.scope);
    }
    const inputSchema = op.mcpInputSchema;
    server.registerTool(
      op.mcpTool,
      { description: op.summary, inputSchema },
      async (args: unknown) => {
        const input = (inputSchema as z.ZodTypeAny).parse(args ?? {}) as Record<
          string,
          unknown
        >;
        const res = await executeScreenerInput(
          op.id,
          mcpInputToScreenerInput(op.id, input),
          env,
          undefined,
          caller,
        );
        const text = await res.text();
        let body: unknown = text;
        try {
          body = JSON.parse(text);
        } catch {
          /* binary downloads surface status */
        }
        const value = op.binary
          ? {
              httpStatus: res.status,
              contentType: res.headers.get("content-type"),
            }
          : body;
        return {
          content: [{ type: "text" as const, text: JSON.stringify(value) }],
        };
      },
    );
  }
}
