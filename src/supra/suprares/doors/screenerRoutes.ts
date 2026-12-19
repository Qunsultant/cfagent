/**
 * Issue #7835 — stock screener operations, defined ONCE
 * (SupraVia reference implementation; supravia-SW-2/3/5).
 *
 * SCREENER_OPERATIONS is the one definition per operation: the
 * REST route registration (registerScreenerRoutes), the OpenAPI
 * document, the MCP tool schema (the command carries
 * ScreenerScreenRunInputSchema from screenerSchemas.ts) and the
 * generated catalogue (screenerCatalogue) all derive from it.
 * Every door name derives mechanically from the one registry
 * remainder (screenerNames.ts, owner-approved convention #7843):
 * API operation id = api_<remainder>, MCP tool =
 * mcp_<remainder> (identical remainder), route path = /api/v2/screener/ +
 * resource segments. No door name is hand-carried.
 * No domainBridge wrapper, no wrapBrokerScreener prefix dispatch
 * and no hand catalogue entry serves these 12 operations: the
 * door authenticates once (resolveApiCaller — identity never
 * comes from a caller header), audits at the door, dispatches to
 * the exact handler for the operation, and projects the JSON
 * response to the declared schema (undeclared fields stripped).
 *
 * Homes: screening/research is SupraRes. Report regenerate +
 * downloads ride this reference complete; report generation
 * itself is the SupraDoc boundary (flagged in the PR body, not
 * split). The broker-spelled screen operation is a distinct
 * SupraTap operation and is not defined here.
 */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { Env } from "../../../types";
import type { DomainHonoEnv } from "../../../api/v2/routes/domainBridge";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { unauthorizedJson } from "../../../server/routes/apiRefusals";
import { createWorkerAuditFn } from "../../../server/routes/workerApiDispatch";
import { runScreenerScreen } from "./screenerScreenDoor";
import {
  createScreenerPreset,
  deleteScreenerPreset,
  listScreenerPresets,
} from "./screenerPresetDoors";
import {
  downloadScreenerReport,
  regenerateScreenerReport,
  type ScreenerReportFormat,
} from "./screenerReportDoors";
import { createScreenerStorePort } from "../ports/screenerStorePort";
import { createScreenerDoors } from "./screenerDoors";
import {
  screenerMcpToolName,
  screenerApiOperationId,
  screenerRoutePath,
  SCREENER_OPERATION_ACCESS,
  SCREENER_OPERATION_METHODS,
  SCREENER_OPERATION_RESOURCES,
  type ResourceDecl,
  type ScreenerOperationAccess,
  type ScreenerOperationName,
} from "./screenerNames";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { registerOperationCatalogue } from "../../suprareg/catalogue/operations";
import {
  createFeatureDisabledResponse,
  isFeatureEnabled,
  matchFeatureForRoute,
} from "../../../config/featureFlags";
import {
  MarketScreenQuerySchema,
  PresetCreateRequestSchema,
  PresetCreateResponseSchema,
  PresetDeleteResponseSchema,
  PresetIdParamsSchema,
  PresetsListResponseSchema,
  RegenerateReportResponseSchema,
  ScreenerScreenRunInputSchema,
  ScreenerErrorResponseSchema,
  ScreenerEmptyInputSchema,
  ScreenerHistoryResponseSchema,
  ScreenerLatestResponseSchema,
  ScreenerLimitQuerySchema,
  ScreenerRunsQuerySchema,
  ScreenerReportDownloadQuerySchema,
  ScreenerReportDownloadResponseSchema,
  ScreenerTasksResponseSchema,
  StockScreenRequestSchema,
  StockScreenResponseSchema,
} from "./screenerSchemas";

/** The API operation id: api_ + registry remainder (screenerNames.ts). */
export type ScreenerOperationId = `api_${ScreenerOperationName}`;

export interface ScreenerOperation {
  /** The one registry remainder; api_/mcp_ door names derive from it. */
  name: ScreenerOperationName;
  /** Derived: api_ + remainder. */
  id: ScreenerOperationId;
  method: "get" | "post" | "delete";
  /** Derived: generated from the typed resource declaration. */
  path: string;
  /** Typed resource declaration the path is generated from (#7925). */
  resource: ResourceDecl;
  summary: string;
  requestParams?: z.ZodTypeAny;
  requestQuery?: z.ZodTypeAny;
  requestBody?: z.ZodTypeAny;
  responseSchema: z.ZodTypeAny;
  /** Extra documented success status (201 create, 202 async screen). */
  successStatus?: 201 | 202;
  /** Derived MCP tool name: every operation has an MCP door. */
  mcpTool: string;
  mcpInputSchema: z.ZodTypeAny;
  /** Persona/audience/scope from the one definition (#7949). */
  access: ScreenerOperationAccess;
  /** Direct handler binding from the definition — no switch dispatch. */
  handler: ScreenerOperationHandler;
  /** Binary answer: projection never touches the body. */
  binary?: boolean;
}

/** What a bound handler receives: identity already resolved + PDP-checked at the door. */
export interface ScreenerHandlerInput {
  request: Request;
  url: URL;
  subPath: string;
  userLogin: string;
  env: Env;
  audit: ReturnType<typeof createWorkerAuditFn>;
}

export type ScreenerOperationHandler = (
  ctx: ScreenerHandlerInput,
) => Promise<Response | null>;

type ScreenerOperationDef = Omit<
  ScreenerOperation,
  "id" | "method" | "path" | "resource" | "mcpTool" | "access"
>;

const asSchema = (s: unknown): z.ZodTypeAny => s as z.ZodTypeAny;


const screenHandler: ScreenerOperationHandler = (ctx) =>
  runScreenerScreen({ env: ctx.env, audit: ctx.audit }, ctx.request, ctx.url);

const presetsListHandler: ScreenerOperationHandler = (ctx) =>
  listScreenerPresets(createScreenerStorePort(ctx.env as never), ctx.userLogin);

const presetsCreateHandler: ScreenerOperationHandler = (ctx) =>
  createScreenerPreset(
    createScreenerStorePort(ctx.env as never),
    ctx.userLogin,
    ctx.request,
  );

const presetsDeleteHandler: ScreenerOperationHandler = (ctx) => {
  const id = decodeURIComponent(ctx.subPath.split("/").pop() ?? "");
  return deleteScreenerPreset(
    createScreenerStorePort(ctx.env as never),
    ctx.userLogin,
    id,
  );
};

const regenerateHandler: ScreenerOperationHandler = () =>
  regenerateScreenerReport();

function reportDownloadHandler(
  format: ScreenerReportFormat,
): ScreenerOperationHandler {
  return (ctx) =>
    downloadScreenerReport(
      format,
      createScreenerStorePort(ctx.env as never),
      ctx.userLogin,
      ctx.url,
    );
}

function doorReadHandler(
  read: (
    doors: ReturnType<typeof createScreenerDoors>,
    ctx: ScreenerHandlerInput,
    limit: number | undefined,
  ) => Promise<unknown>,
): ScreenerOperationHandler {
  return async (ctx) => {
    try {
      const doors = createScreenerDoors(ctx.env as never, {
        userLogin: ctx.userLogin,
      });
      const limitParam = ctx.url.searchParams.get("limit");
      const limit = limitParam ? Number(limitParam) : undefined;
      const result = await read(doors, ctx, limit);
      return Response.json({ ok: true, result });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = (err as { code?: unknown })?.code;
      return Response.json(
        { error: message, ...(typeof code === "string" ? { code } : {}) },
        { status: code === "SUPRADOC_NOT_CONFIGURED" ? 503 : 500 },
      );
    }
  };
}

const latestHandler = doorReadHandler((doors, ctx) =>
  doors.getLatest(ctx.userLogin),
);
const historyHandler = doorReadHandler((doors, ctx, limit) =>
  doors.getHistory(ctx.userLogin, limit),
);
const tasksHandler = doorReadHandler((doors, ctx, limit) =>
  doors.listScreenerTasks(ctx.userLogin, limit),
);

/** The 12 stock-screener operations, defined once by registry remainder. */
const SCREENER_OPERATION_DEFS: readonly ScreenerOperationDef[] = [
  {
    name: "screener_screen_run",
    summary: "Run a stock screener scan",
    requestBody: asSchema(StockScreenRequestSchema),
    responseSchema: asSchema(StockScreenResponseSchema),
    successStatus: 202,
    handler: screenHandler,
    mcpInputSchema: asSchema(ScreenerScreenRunInputSchema),
  },
  {
    name: "screener_screen_read",
    summary: "Run or read latest stock screener scan",
    handler: screenHandler,
    mcpInputSchema: asSchema(MarketScreenQuerySchema),
    requestQuery: asSchema(MarketScreenQuerySchema),
    responseSchema: asSchema(StockScreenResponseSchema),
  },
  {
    name: "screener_presets_list",
    summary: "List saved screener presets",
    handler: presetsListHandler,
    mcpInputSchema: asSchema(ScreenerEmptyInputSchema),
    responseSchema: asSchema(PresetsListResponseSchema),
  },
  {
    name: "screener_presets_create",
    summary: "Create a screener preset",
    handler: presetsCreateHandler,
    mcpInputSchema: asSchema(PresetCreateRequestSchema.partial()),
    // Partial at the route (auth-first): the handler authenticates
    // first (401) and enforces name/assetClass/criteria with its
    // own 400s. Schemas document; handlers enforce.
    requestBody: asSchema(PresetCreateRequestSchema.partial()),
    responseSchema: asSchema(PresetCreateResponseSchema),
    successStatus: 201,
  },
  {
    name: "screener_presets_delete",
    summary: "Delete a screener preset",
    handler: presetsDeleteHandler,
    mcpInputSchema: asSchema(PresetIdParamsSchema),
    requestParams: asSchema(PresetIdParamsSchema),
    responseSchema: asSchema(PresetDeleteResponseSchema),
  },
  {
    name: "screener_report_regenerate_run",
    summary: "Regenerate screener PDF/XLSX report",
    handler: regenerateHandler,
    mcpInputSchema: asSchema(ScreenerEmptyInputSchema),
    responseSchema: asSchema(RegenerateReportResponseSchema),
  },
  {
    name: "screener_report_pdf_download",
    summary: "Download screener PDF report",
    handler: reportDownloadHandler("pdf"),
    mcpInputSchema: asSchema(ScreenerReportDownloadQuerySchema),
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    name: "screener_report_xlsx_download",
    summary: "Download screener XLSX report",
    handler: reportDownloadHandler("xlsx"),
    mcpInputSchema: asSchema(ScreenerReportDownloadQuerySchema),
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    name: "screener_report_csv_download",
    summary: "Download screener CSV report",
    handler: reportDownloadHandler("csv"),
    mcpInputSchema: asSchema(ScreenerReportDownloadQuerySchema),
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    name: "screener_latest_read",
    summary: "Read latest screener run (?view=latest on the runs collection)",
    handler: latestHandler,
    mcpInputSchema: asSchema(ScreenerEmptyInputSchema),
    requestQuery: asSchema(ScreenerRunsQuerySchema),
    responseSchema: asSchema(ScreenerLatestResponseSchema),
  },
  {
    name: "screener_history_list",
    summary: "List screener runs (SupraRes door, D1 run records)",
    handler: historyHandler,
    mcpInputSchema: asSchema(ScreenerLimitQuerySchema),
    requestQuery: asSchema(ScreenerRunsQuerySchema),
    responseSchema: asSchema(ScreenerHistoryResponseSchema),
  },
  {
    name: "screener_tasks_list",
    summary: "List screener tasks (SupraRes door, D1 task ledger)",
    handler: tasksHandler,
    mcpInputSchema: asSchema(ScreenerLimitQuerySchema),
    requestQuery: asSchema(ScreenerLimitQuerySchema),
    responseSchema: asSchema(ScreenerTasksResponseSchema),
  },
];

/** Operations with every door name derived from the registry remainder. */
export const SCREENER_OPERATIONS: readonly ScreenerOperation[] =
  SCREENER_OPERATION_DEFS.map((def) => ({
    ...def,
    method: SCREENER_OPERATION_METHODS[def.name],
    id: screenerApiOperationId(def.name),
    resource: SCREENER_OPERATION_RESOURCES[def.name],
    access: SCREENER_OPERATION_ACCESS[def.name],
    path: screenerRoutePath(def.name),
    mcpTool: screenerMcpToolName(def.name),
  }));

/** The generated catalogue: a view of the definitions, never hand-kept. */
export function screenerCatalogue() {
  return SCREENER_OPERATIONS.map((op) => ({
    id: op.id,
    name: op.name,
    capability: "suprares" as const,
    method: op.method.toUpperCase(),
    path: op.path,
    resource: op.resource,
    summary: op.summary,
    mcpTool: op.mcpTool,
    persona: op.access.persona,
    audience: op.access.audience,
    scope: op.access.scope,
    ...(op.resource.view ? { view: op.resource.view } : {}),
  }));
}

// Registered in SupraReg and served in the catalogue payload
// (#7949) — generated from the definitions above, never hand-kept.
registerOperationCatalogue("suprares", screenerCatalogue());

function operationById(id: ScreenerOperationId): ScreenerOperation {
  const op = SCREENER_OPERATIONS.find((o) => o.id === id);
  if (!op) throw new BusinessError("FAILURE_SCREENER_OPERATION_UNKNOWN", { operation: id });
  return op;
}

/**
 * Response projection: parse the handler's JSON answer through
 * the operation's declared schema (or the generic error
 * envelope), stripping every undeclared field. If a stored
 * payload no longer matches its declared shape, projection
 * still strips to the declared top-level keys — it never passes
 * an undeclared field through.
 */
export function projectScreenerResponse(id: ScreenerOperationId, body: unknown): unknown {
  const op = operationById(id);
  if (op.binary) return body;
  const declared = op.responseSchema.safeParse(body);
  if (declared.success) return declared.data;
  const error = ScreenerErrorResponseSchema.safeParse(body);
  if (error.success) return error.data;
  if (body !== null && typeof body === "object" && !Array.isArray(body)) {
    const shape = (op.responseSchema as { shape?: Record<string, unknown> }).shape;
    if (shape) {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(shape)) {
        if (key in (body as Record<string, unknown>)) {
          out[key] = (body as Record<string, unknown>)[key];
        }
      }
      return out;
    }
  }
  return body;
}

async function projectResponse(id: ScreenerOperationId, res: Response): Promise<Response> {
  const op = operationById(id);
  if (op.binary) return res;
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return res;
  const body: unknown = await res.clone().json().catch(() => undefined);
  if (body === undefined) return res;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(projectScreenerResponse(id, body)), {
    status: res.status,
    headers,
  });
}

/**
 * The screener door: authenticate once, audit, dispatch to the
 * operation's exact handler, project the answer. Identity is
 * the verified caller (session or service token); caller
 * identity headers are deleted and re-stamped server-side.
 */
export async function dispatchScreenerOperation(
  id: ScreenerOperationId,
  request: Request,
  env: Env,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response> {
  const op = operationById(id);
  // Issue #1806: a disabled feature is unreachable (404
  // FEATURE_DISABLED) — the door enforces it before dispatch,
  // as the prefix router did before these paths were doors.
  const gatedFeature = matchFeatureForRoute(op.path);
  if (gatedFeature && !(await isFeatureEnabled(env, gatedFeature))) {
    return createFeatureDisabledResponse(gatedFeature, 404);
  }
  const caller = await resolveApiCaller(request, env);
  if (!caller) return unauthorizedJson();
  const { userLogin, principalKind } = caller;
  // PDP at the door (#7949): persona/audience/scope are declared
  // in the one definition; a principal kind outside the declared
  // audience is refused by name, identical on REST and MCP.
  if (!op.access.audience.includes(principalKind)) {
    return Response.json(
      {
        ok: false,
        code: "FORBIDDEN_AUDIENCE",
        error: `Operation ${id} does not admit ${principalKind} callers.`,
      },
      { status: 403 },
    );
  }
  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  audit(id, "research", {
    operation: id,
    method: op.method.toUpperCase(),
    path: op.path,
    resource: op.resource,
    principalKind,
    persona: op.access.persona,
    scope: op.access.scope,
  });

  const url = new URL(request.url);
  const subPath = url.pathname.replace(/^\/api/, "") || "/";
  const targetUrl = new URL(subPath + url.search, "https://worker.internal");
  const normalized = request.bodyUsed
    ? new Request(targetUrl, { method: request.method, headers: request.headers })
    : new Request(targetUrl, request);
  normalized.headers.delete("x-user-login");
  normalized.headers.delete("x-principal-kind");
  normalized.headers.set("x-user-login", userLogin);
  normalized.headers.set("x-principal-kind", principalKind);
  const normalizedUrl = new URL(normalized.url);

  const res = await op.handler({
    request: normalized,
    url: normalizedUrl,
    subPath,
    userLogin,
    env,
    audit,
  });
  if (!res) {
    return projectResponse(
      id,
      Response.json({ error: "Not found" }, { status: 404 }),
    );
  }
  return projectResponse(id, res);
}

const TAG = "Market data & screens";

/**
 * Register every screener operation on the domain app, generated
 * from SCREENER_OPERATIONS. The app's raw-snapshot middleware
 * preserves the unread body for the door; validation errors
 * never pre-empt the door's auth-first answer (the app's
 * defaultHook swallows them, schemas document, handlers
 * enforce).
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
      content: { "application/json": { schema: asSchema(ScreenerErrorResponseSchema) } },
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
      const view = new URL((req as Request).url).searchParams.get("view");
      const viewOp = SCREENER_OPERATIONS.find(
        (o) => o.method === op.method && o.path === op.path && o.resource.view === view,
      );
      return dispatchScreenerOperation(
        viewOp && view ? viewOp.id : op.id,
        req as Request,
        c.env,
        waiter,
      );
    }) as never);
  }
}
