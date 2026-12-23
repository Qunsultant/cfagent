/**
 * Issue #8031 — options screener operations, defined ONCE in
 * SupraRes doors (mirrors the #7835 stock-screener reference).
 * OPTIONS_OPERATIONS generates the REST route registration, the
 * OpenAPI document entries, the MCP mcp_options_* tools and the
 * catalogue. Execution delegates to the existing options engine
 * handler (legacy path /trading/options/screen) — no new screening logic lives here
 * or in src/services, src/agents, src/server/routes; this door
 * authenticates once (resolveApiCaller, identity never from a
 * caller header), refuses unknown operations by name, and
 * carries the verified login to the engine.
 *
 * Boundaries: CLO #7793 registry migration owns other
 * capabilities' doors; CIO #8009 owns SupraRes core convergence;
 * CTO #8024 owns vocabulary. This file owns options door
 * definitions only. Legacy route keeps serving existing UI
 * consumers until cutover (archive only with zero-caller proof).
 */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Context } from "hono";
import type { Env } from "../../../types";
import type { DomainHonoEnv } from "../../../api/v2/routes/domainBridge";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { declareToolScope, resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { unauthorizedJson } from "../../../server/routes/apiRefusals";
import { handleEtradeOptionsRoutes } from "../../../server/routes/handlers/etradeOptions";
import type { ScreenerCaller } from "./screenerPersona";
import {
  OPTIONS_OPERATION_RESOURCES,
  OPTIONS_OPERATION_SCOPES,
  optionsApiOperationId,
  optionsMcpToolName,
  optionsRoutePath,
  type OptionsOperationName,
  type ResourceDecl,
} from "./optionsNames";
import {
  OptionsErrorResponseSchema,
  OptionsScreenBodySchema,
  OptionsScreenQuerySchema,
  OptionsScreenResponseSchema,
} from "./optionsSchemas";

export type OptionsOperationId = "screen_run" | "screen_read";

export interface OptionsOperation {
  // Uniform operation-definition fields (#7793): declared once here
  // in the capability door home so scripts/generate-operations.mjs
  // reads this definition directly and generates API/MCP/OpenAPI/
  // client/SupraReg registration with parity — a new operation is
  // never indexed into the shrink-only legacy census.
  capability: string;
  slug: string;
  source: string;
  operation: string;
  description: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  id: OptionsOperationId;
  name: OptionsOperationName;
  resource: ResourceDecl;
  operationId: string;
  apiName: string;
  mcpName: string;
  scope: "read" | "write";
  method: "get" | "post";
  path: string;
  summary: string;
  requestQuery?: z.ZodTypeAny;
  requestBody?: z.ZodTypeAny;
  responseSchema: z.ZodTypeAny;
}

const asSchema = (s: unknown): z.ZodTypeAny => s as z.ZodTypeAny;

export const OPTIONS_OPERATIONS: readonly OptionsOperation[] = [
  {
    capability: "suprares",
    slug: "options",
    source: "suprares/doors/optionsRoutes.ts:OPTIONS_OPERATIONS",
    operation: "screen_run",
    description: "Run an options contract screen",
    inputSchema: asSchema(OptionsScreenBodySchema.partial()),
    outputSchema: asSchema(OptionsScreenResponseSchema),
    id: "screen_run",
    name: "options_screen_run",
    resource: OPTIONS_OPERATION_RESOURCES["options_screen_run"],
    operationId: "suprares:op:options_screen_run",
    apiName: optionsApiOperationId("options_screen_run"),
    mcpName: optionsMcpToolName("options_screen_run"),
    scope: OPTIONS_OPERATION_SCOPES["options_screen_run"],
    method: "post",
    path: optionsRoutePath("options_screen_run"),
    summary: "Run an options contract screen",
    requestBody: asSchema(OptionsScreenBodySchema.partial()),
    responseSchema: asSchema(OptionsScreenResponseSchema),
  },
  {
    capability: "suprares",
    slug: "options",
    source: "suprares/doors/optionsRoutes.ts:OPTIONS_OPERATIONS",
    operation: "screen_read",
    description: "Screen option contracts by query",
    inputSchema: asSchema(OptionsScreenQuerySchema),
    outputSchema: asSchema(OptionsScreenResponseSchema),
    id: "screen_read",
    name: "options_screen_read",
    resource: OPTIONS_OPERATION_RESOURCES["options_screen_read"],
    operationId: "suprares:op:options_screen_read",
    apiName: optionsApiOperationId("options_screen_read"),
    mcpName: optionsMcpToolName("options_screen_read"),
    scope: OPTIONS_OPERATION_SCOPES["options_screen_read"],
    method: "get",
    path: optionsRoutePath("options_screen_read"),
    summary: "Screen option contracts by query",
    requestQuery: asSchema(OptionsScreenQuerySchema),
    responseSchema: asSchema(OptionsScreenResponseSchema),
  },
];

/** Generated catalogue: a view of the definitions, never hand-kept. */
export function optionsCatalogue() {
  return OPTIONS_OPERATIONS.map((op) => ({
    id: op.id,
    capability: "suprares" as const,
    method: op.method.toUpperCase(),
    path: op.path,
    summary: op.summary,
    operationId: op.operationId,
    name: op.name,
    resource: op.resource,
    apiName: op.apiName,
    mcpName: op.mcpName,
    scope: op.scope,
  }));
}

export interface OptionsDoorDeps {
  /** Test seam: legacy engine handler (production delegates below). */
  executeLegacy?: (request: Request, path: string, env: Env) => Promise<Response | null>;
}

export async function executeOptionsOperation(
  id: OptionsOperationId,
  request: Request,
  env: Env,
  _executionWaiter?: (promise: Promise<unknown>) => void,
  resolvedCaller?: ScreenerCaller,
  deps: OptionsDoorDeps = {},
): Promise<Response> {
  const op = OPTIONS_OPERATIONS.find((o) => o.id === id);
  if (!op) {
    return Response.json(
      { error: `Unknown options operation: ${String(id)}`, code: "FAILURE_OPTIONS_OPERATION_UNKNOWN" },
      { status: 404 },
    );
  }
  const caller = resolvedCaller ?? (await resolveApiCaller(request, env));
  if (!caller) return unauthorizedJson();

  // Delegate to the existing options engine handler on its
  // legacy path, carrying the door-verified login. The engine,
  // its validation (parseOptionsScreenRequest) and delivery are
  // unchanged — one engine, generated doors in front of it.
  const url = new URL(request.url);
  const legacyUrl = new URL(url.toString());
  legacyUrl.pathname = "/trading/options/screen";
  const headers = new Headers(request.headers);
  headers.set("x-user-login", caller.userLogin);
  const legacyRequest = new Request(legacyUrl.toString(), {
    method: op.method.toUpperCase(),
    headers,
    body: op.method === "post" ? await request.text() : undefined,
  });
  const executeLegacy =
    deps.executeLegacy ??
    ((req: Request, path: string, e: Env) =>
      handleEtradeOptionsRoutes(
        undefined,
        undefined,
        { env: e } as never,
        req,
        new URL(req.url),
        path,
        caller.userLogin,
      ));
  const res = await executeLegacy(legacyRequest, "/trading/options/screen", env);
  if (!res) {
    return Response.json(
      { error: "Options screen handler did not match", code: "FAILURE_OPTIONS_HANDLER_UNMATCHED" },
      { status: 502 },
    );
  }
  return res;
}

const TAG = "Market data & screens";

export function registerOptionsRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  for (const op of OPTIONS_OPERATIONS) {
    const requestSection: Record<string, unknown> = {};
    if (op.requestQuery) requestSection.query = op.requestQuery;
    if (op.requestBody) {
      requestSection.body = {
        required: false,
        content: { "application/json": { schema: op.requestBody } },
      };
    }
    const routeDef = createRoute({
      operationId: op.apiName,
      method: op.method,
      path: op.path,
      tags: [TAG],
      summary: op.summary,
      description: op.summary,
      ...(Object.keys(requestSection).length > 0
        ? { request: requestSection as never }
        : {}),
      responses: {
        200: {
          description: `${op.summary} response`,
          content: { "application/json": { schema: op.responseSchema } },
        },
        400: {
          description: "Validation or request error",
          content: { "application/json": { schema: asSchema(OptionsErrorResponseSchema) } },
        },
        401: {
          description: "Unauthorized",
          content: { "application/json": { schema: asSchema(OptionsErrorResponseSchema) } },
        },
        404: {
          description: "Unknown operation",
          content: { "application/json": { schema: asSchema(OptionsErrorResponseSchema) } },
        },
      },
    });
    app.openapi(routeDef as never, (async (c: Context<DomainHonoEnv>) => {
      const waiter = (p: Promise<unknown>) => {
        try {
          c.executionCtx.waitUntil(p);
        } catch {
          // No ExecutionContext in direct unit tests.
        }
      };
      const snapshot = c.get("rawSnapshot");
      const req = snapshot && !snapshot.bodyUsed ? snapshot : c.req.raw;
      return executeOptionsOperation(op.id, req as Request, c.env, waiter);
    }) as never);
  }
}

/** SupraReg registry entry: derived mechanically from the definition. */
export const SUPRARES_OPTIONS_REGISTRY_ENTRY = {
  name: "options",
  alias: "@supra/res",
  module: "src/supra/suprares/doors/optionsRoutes.ts",
  surfaces: ["api", "mcp"],
  operations: OPTIONS_OPERATIONS.map((op) => op.operationId),
} as const;

export const OPTIONS_MCP_TOOL_METADATA = OPTIONS_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: (op.scope === "write" ? "mcp:write" : "mcp:read") as "mcp:read" | "mcp:write",
  executionMode: "sync" as const,
  description: op.summary,
  inputSchema: z.toJSONSchema(
    (op.requestBody ?? op.requestQuery ?? z.strictObject({})) as never,
  ) as Record<string, unknown>,
}));

/** Generated MCP tools: same operation, same engine as the REST door. */
export function registerOptionsMcpTools(
  server: McpServer,
  env: Env,
  caller: ScreenerCaller,
): void {
  for (const op of OPTIONS_OPERATIONS) {
    if (!resolveToolScope(op.mcpName)) {
      declareToolScope(op.mcpName, op.scope === "write" ? "mcp:write" : "mcp:read");
    }
    const inputSchema = op.requestBody ?? op.requestQuery ?? z.strictObject({});
    server.registerTool(op.mcpName, { description: op.summary, inputSchema }, async (args: unknown) => {
      const input = (inputSchema as z.ZodTypeAny).parse(args ?? {}) as Record<string, unknown>;
      const url = new URL(`https://options-door.invalid${op.path}`);
      let request: Request;
      if (op.method === "get") {
        for (const [k, v] of Object.entries(input)) {
          if (v !== undefined) url.searchParams.set(k, String(v));
        }
        request = new Request(url.toString(), { method: "GET" });
      } else {
        request = new Request(url.toString(), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        });
      }
      const res = await executeOptionsOperation(op.id, request, env, undefined, caller);
      const text = await res.text();
      let body: unknown = text;
      try {
        body = JSON.parse(text);
      } catch {
        /* surface raw text */
      }
      return { content: [{ type: "text" as const, text: JSON.stringify(body) }] };
    });
  }
}
