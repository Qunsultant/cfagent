/**
 * Issue #7835 — stock screener operations, defined ONCE
 * (SupraVia reference implementation; supravia-SW-2/3/5).
 *
 * SCREENER_OPERATIONS is the one definition per operation: the
 * REST route registration (registerScreenerRoutes), the OpenAPI
 * document, the MCP `run_stock_screen` tool schema (the command
 * carries RunStockScreenInputSchema from screenerSchemas.ts) and
 * the generated catalogue (screenerCatalogue) all derive from it.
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
import { handleMarketDataCompareScreenRoutes } from "../../../server/routes/handlers/marketDataResearch";
import { handleScreenerPresetRoutes } from "../../../server/routes/handlers/screenerPresets";
import { handleScreenerResearchRoutes } from "../../../server/routes/handlers/screenerResearch";
import { createScreenerDoors } from "./screenerDoors";
import { getScreenerConfig } from "../../../trading";
import type { ScreenerRunResult } from "../ports/screenerPorts";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  MarketScreenQuerySchema,
  PresetCreateRequestSchema,
  PresetCreateResponseSchema,
  PresetDeleteResponseSchema,
  PresetIdParamsSchema,
  PresetsListResponseSchema,
  RegenerateReportResponseSchema,
  RunStockScreenInputSchema,
  ScreenerErrorResponseSchema,
  ScreenerHistoryResponseSchema,
  ScreenerLatestResponseSchema,
  ScreenerLimitQuerySchema,
  ScreenerReportDownloadQuerySchema,
  ScreenerReportDownloadResponseSchema,
  ScreenerTasksResponseSchema,
  StockScreenRequestSchema,
  StockScreenResponseSchema,
} from "./screenerSchemas";

export type ScreenerOperationId =
  | "screen-run"
  | "screen-read"
  | "presets-list"
  | "presets-create"
  | "presets-delete"
  | "report-regenerate"
  | "report-pdf"
  | "report-xlsx"
  | "report-csv"
  | "latest"
  | "history"
  | "tasks";

export interface ScreenerOperation {
  id: ScreenerOperationId;
  method: "get" | "post" | "delete";
  path: string;
  summary: string;
  requestParams?: z.ZodTypeAny;
  requestQuery?: z.ZodTypeAny;
  requestBody?: z.ZodTypeAny;
  responseSchema: z.ZodTypeAny;
  /** Extra documented success status (201 create, 202 async screen). */
  successStatus?: 201 | 202;
  /** MCP tool generated from this operation, when it has one. */
  mcpTool?: string;
  mcpInputSchema?: z.ZodTypeAny;
  /** Binary answer: projection never touches the body. */
  binary?: boolean;
}

const asSchema = (s: unknown): z.ZodTypeAny => s as z.ZodTypeAny;

/** The 12 stock-screener operations, defined once. */
export const SCREENER_OPERATIONS: readonly ScreenerOperation[] = [
  {
    id: "screen-run",
    method: "post",
    path: "/api/market-data/screen",
    summary: "Run a stock screener scan",
    requestBody: asSchema(StockScreenRequestSchema),
    responseSchema: asSchema(StockScreenResponseSchema),
    successStatus: 202,
    mcpTool: "run_stock_screen",
    mcpInputSchema: asSchema(RunStockScreenInputSchema),
  },
  {
    id: "screen-read",
    method: "get",
    path: "/api/market-data/screen",
    summary: "Run or read latest stock screener scan",
    requestQuery: asSchema(MarketScreenQuerySchema),
    responseSchema: asSchema(StockScreenResponseSchema),
  },
  {
    id: "presets-list",
    method: "get",
    path: "/api/screener/presets",
    summary: "List saved screener presets",
    responseSchema: asSchema(PresetsListResponseSchema),
  },
  {
    id: "presets-create",
    method: "post",
    path: "/api/screener/presets",
    summary: "Create a screener preset",
    // Partial at the route (auth-first): the handler authenticates
    // first (401) and enforces name/assetClass/criteria with its
    // own 400s. Schemas document; handlers enforce.
    requestBody: asSchema(PresetCreateRequestSchema.partial()),
    responseSchema: asSchema(PresetCreateResponseSchema),
    successStatus: 201,
  },
  {
    id: "presets-delete",
    method: "delete",
    path: "/api/screener/presets/{id}",
    summary: "Delete a screener preset",
    requestParams: asSchema(PresetIdParamsSchema),
    responseSchema: asSchema(PresetDeleteResponseSchema),
  },
  {
    id: "report-regenerate",
    method: "post",
    path: "/api/screener/report/regenerate",
    summary: "Regenerate screener PDF/XLSX report",
    responseSchema: asSchema(RegenerateReportResponseSchema),
  },
  {
    id: "report-pdf",
    method: "get",
    path: "/api/screener/report.pdf",
    summary: "Download screener PDF report",
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    id: "report-xlsx",
    method: "get",
    path: "/api/screener/report.xlsx",
    summary: "Download screener XLSX report",
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    id: "report-csv",
    method: "get",
    path: "/api/screener/report.csv",
    summary: "Download screener CSV report",
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    id: "latest",
    method: "get",
    path: "/api/screener/latest",
    summary: "Read latest screener run (SupraRes door, D1 run record)",
    responseSchema: asSchema(ScreenerLatestResponseSchema),
  },
  {
    id: "history",
    method: "get",
    path: "/api/screener/history",
    summary: "Read screener run history (SupraRes door, D1 run records)",
    requestQuery: asSchema(ScreenerLimitQuerySchema),
    responseSchema: asSchema(ScreenerHistoryResponseSchema),
  },
  {
    id: "tasks",
    method: "get",
    path: "/api/screener/tasks",
    summary: "List screener tasks (SupraRes door, D1 task ledger)",
    requestQuery: asSchema(ScreenerLimitQuerySchema),
    responseSchema: asSchema(ScreenerTasksResponseSchema),
  },
];

/** The generated catalogue: a view of the definitions, never hand-kept. */
export function screenerCatalogue() {
  return SCREENER_OPERATIONS.map((op) => ({
    id: op.id,
    capability: "suprares" as const,
    method: op.method.toUpperCase(),
    path: op.path,
    summary: op.summary,
    ...(op.mcpTool ? { mcpTool: op.mcpTool } : {}),
  }));
}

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

function screenRunView(run: ScreenerRunResult) {
  return {
    timestamp: run.timestamp,
    ...(run.pdfKey ? { pdfKey: run.pdfKey, reportUrl: `/api/screener/report.pdf?key=${encodeURIComponent(run.pdfKey)}` } : {}),
    ...(run.pdfStatus ? { pdfStatus: run.pdfStatus } : {}),
    ...(run.pdfError ? { pdfError: run.pdfError } : {}),
    ...(run.xlsxKey ? { xlsxKey: run.xlsxKey } : {}),
    ...(run.xlsxStatus ? { xlsxStatus: run.xlsxStatus } : {}),
    ...(run.xlsxError ? { xlsxError: run.xlsxError } : {}),
    ...(run.csvKey ? { csvKey: run.csvKey } : {}),
    ...(run.csvStatus ? { csvStatus: run.csvStatus } : {}),
    ...(run.csvError ? { csvError: run.csvError } : {}),
    ...(run.trigger === "manual" || run.trigger === "scheduled" ? { trigger: run.trigger } : {}),
    ...(run.universe ? { universe: run.universe } : {}),
    sector: typeof run.sector === "string" && run.sector ? run.sector : "ALL",
    success: run.success === true,
    totalScanned: typeof run.totalScanned === "number" ? run.totalScanned : 0,
    matchedCount: typeof run.matchedCount === "number" ? run.matchedCount : 0,
    ...(run.partial ? { partial: run.partial } : {}),
    opportunities: (Array.isArray(run.opportunities) ? run.opportunities : []).map((o) => ({
      symbol: typeof o.symbol === "string" ? o.symbol : "",
      companyName: typeof o.companyName === "string" ? o.companyName : "",
      signal: typeof o.signal === "string" ? o.signal : "",
      momentumScore: typeof o.momentumScore === "number" ? o.momentumScore : 0,
      lastPrice: typeof o.lastPrice === "number" ? o.lastPrice : 0,
      changePercent: typeof o.changePercent === "number" ? o.changePercent : 0,
    })),
    ...(Array.isArray(run.allStocks) && run.allStocks.length > 0 ? { allStocks: run.allStocks.map((stock) => ({
      symbol: typeof stock.symbol === "string" ? stock.symbol : "",
      companyName: typeof stock.companyName === "string" ? stock.companyName : "",
      signal: typeof stock.signal === "string" ? stock.signal : "",
      momentumScore: typeof stock.momentumScore === "number" ? stock.momentumScore : 0,
      lastPrice: typeof stock.lastPrice === "number" ? stock.lastPrice : 0,
      changePercent: typeof stock.changePercent === "number" ? stock.changePercent : 0,
      rsi14: typeof stock.rsi14 === "number" ? stock.rsi14 : null,
      source: typeof stock.source === "string" ? stock.source : "",
    })) } : {}),
    ...(run.error ? { error: run.error } : {}),
  };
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
  const caller = await resolveApiCaller(request, env);
  if (!caller) return unauthorizedJson();
  const { userLogin, principalKind } = caller;
  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  audit(`screener.${id}`, "research", {
    operation: id,
    method: op.method.toUpperCase(),
    path: op.path,
    principalKind,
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

  let res: Response | null;
  switch (id) {
    case "screen-run":
    case "screen-read":
      res = await handleMarketDataCompareScreenRoutes(
        undefined,
        undefined,
        { env, audit },
        normalized,
        normalizedUrl,
        "/market-data/screen",
        userLogin,
      );
      break;
    case "presets-list":
    case "presets-create":
    case "presets-delete":
      res = await handleScreenerPresetRoutes(
        undefined,
        undefined,
        { db: (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB },
        normalized,
        normalizedUrl,
        subPath,
        userLogin,
      );
      break;
    case "report-regenerate":
    case "report-pdf":
    case "report-xlsx":
    case "report-csv":
      res = await handleScreenerResearchRoutes(
        undefined,
        undefined,
        { env },
        normalized,
        normalizedUrl,
        subPath,
        userLogin,
      );
      break;
    case "latest":
    case "history":
    case "tasks": {
      try {
        const doors = createScreenerDoors(env as never, { userLogin });
        const limitParam = url.searchParams.get("limit");
        const limit = limitParam ? Number(limitParam) : undefined;
        if (id === "tasks") {
          res = Response.json({ ok: true, result: await doors.listScreenerTasks(userLogin, limit) });
        } else {
          const historyLimit = getScreenerConfig(env as never).acquisition.historyLimit;
          const wanted = id === "history" && limit !== undefined && Number.isFinite(limit)
            ? Math.max(1, Math.min(Math.floor(limit), historyLimit)) : historyLimit;
          const runs = (await doors.getHistory(userLogin, wanted)).map(screenRunView);
          res = Response.json({ count: runs.length, runs, latest: runs[0] ?? null, historyLimit, timestamp: new Date().toISOString() });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: unknown })?.code;
        res = Response.json(
          { error: message, ...(typeof code === "string" ? { code } : {}) },
          { status: code === "SUPRADOC_NOT_CONFIGURED" ? 503 : 500 },
        );
      }
      break;
    }
  }
  if (!res) {
    res = Response.json({ error: "Not found" }, { status: 404 });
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
  for (const op of SCREENER_OPERATIONS) {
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
      return dispatchScreenerOperation(op.id, req as Request, c.env, waiter);
    }) as never);
  }
}
