// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
/**
 * Issue #7835 — stock screener operations, defined ONCE
 * (SupraVia reference implementation; supravia-SW-2/3/5).
 *
 * SCREENER_OPERATIONS is the one definition per operation: the
 * REST route registration (registerScreenerRoutes), the OpenAPI
 * document, the generated MCP `mcp_screener_*` tools and
 * the generated catalogue (screenerCatalogue) all derive from it.
 * No domainBridge wrapper, no wrapBrokerScreener prefix dispatch
 * and no hand catalogue entry serves these 13 operations: the
 * gateway authenticates once (resolveApiCaller — identity never
 * comes from a caller header), audits at the gateway, executes the operation service directly, and projects the JSON
 * response to the declared schema (undeclared fields stripped).
 *
 * Homes: screening/research is SupraRes. Report regenerate +
 * downloads ride this reference complete; report generation
 * itself is the SupraDoc boundary (flagged in the PR body, not
 * split). The broker-spelled screen operation is a distinct
 * SupraTap operation and is not defined here.
 */
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Context } from "hono";
import type { Env } from "../../../types";
import type { DomainHonoEnv } from "../../../api/v2/routes/domainBridge";
import { resolveApiCaller } from "@supra/sec/gateway/resolveApiCaller";
import { declareToolScope, resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { unauthorizedJson } from "../../../server/routes/apiRefusals";
import { createWorkerAuditFn } from "../../../server/routes/workerApiDispatch";
import {
  createScreenerService,
  ScreenerServiceError,
  type ScreenerService,
} from "../core/screenerService";
import {
  audienceRefusalBody,
  classifyScreenerCaller,
  minimumPersonaForSurface,
  personaMeetsAudience,
  type ScreenerCaller,
} from "./screenerPersona";
import type { PersonaId } from "../../supraset/core/personaSettings";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  SCREENER_OPERATION_RESOURCES,
  screenerApiOperationId,
  screenerMcpToolName,
  screenerRoutePath,
  type ResourceDecl,
  type ScreenerOperationName,
} from "./screenerNames";
import {
  MarketScreenQuerySchema,
  PresetCreateRequestPartialSchema,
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
  ScreenerRunIdParamsSchema,
  ScreenerRunLookupResponseSchema,
  ScreenerReportDownloadQuerySchema,
  ScreenerReportDownloadResponseSchema,
  ScreenerTasksResponseSchema,
  StockScreenRequestSchema,
  StockScreenResponseSchema,
} from "./screenerSchemas";

export type ScreenerOperationId =
  | "screen_run"
  | "screen_read"
  | "presets_list"
  | "presets_create"
  | "presets_delete"
  | "report_regenerate"
  | "report_pdf"
  | "report_xlsx"
  | "report_csv"
  | "latest"
  | "run_read"
  | "history"
  | "tasks";

export const SCREENER_SLUG = "screener" as const;
export const screenerApiName = (operation: string) => `api_screener_${operation}`;
export const screenerMcpName = (operation: string) => `mcp_screener_${operation}`;
export interface ScreenerOperation {
  capability: "suprares";
  slug: "screener";
  /** Operation remainder (name without the screener_ prefix). */
  operation: string;
  description: string;
  source: string;
  inputSchema?: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  id: ScreenerOperationId;
  /** Remainder name in the one registry (screenerNames.ts). */
  name: ScreenerOperationName;
  /** Typed resource declaration; path is generated from it (#7925). */
  resource: ResourceDecl;
  operationId: string;
  apiName: string;
  mcpName: string;
  /** Nav surface whose persona composition governs this gateway. */
  surface: string;
  /** Derived from surface via personaCompositions; never literal. */
  audience: PersonaId;
  scope: "read" | "write";
  method: "get" | "post" | "delete";
  path: string;
  summary: string;
  requestParams?: z.ZodTypeAny;
  requestQuery?: z.ZodTypeAny;
  requestBody?: z.ZodTypeAny;
  responseSchema: z.ZodTypeAny;
  /** Extra documented success status (201 create, 202 async screen). */
  successStatus?: 201 | 202;
  mcpInputSchema?: z.ZodTypeAny;
  /** Binary answer: projection never touches the body. */
  binary?: boolean;
}

const asSchema = (s: unknown): z.ZodTypeAny => s as z.ZodTypeAny;

/** Audience derivation: lowest persona composition containing the surface (fail closed admin). */
function audienceForSurface(surface: string): PersonaId {
  return minimumPersonaForSurface(surface) ?? "admin";
}

type ScreenerOperationDefinitionInput = Omit<
  ScreenerOperation,
  | "capability"
  | "slug"
  | "operation"
  | "description"
  | "source"
  | "inputSchema"
  | "outputSchema"
>;

/** The stock-screener operations, defined once. */
const SCREENER_OPERATION_INPUTS: readonly ScreenerOperationDefinitionInput[] = [
  {
    id: "screen_run",
    name: "screener_screen_run",
    resource: SCREENER_OPERATION_RESOURCES["screener_screen_run"],
    operationId: "suprares:op:screen_run",
    apiName: screenerApiOperationId("screener_screen_run"),
    mcpName: screenerMcpToolName("screener_screen_run"),
    surface: "stock-screener-v2:screener",
    audience: audienceForSurface("stock-screener-v2:screener"),
    scope: "write",
    method: "post",
    path: screenerRoutePath("screener_screen_run"),
    summary: "Run a stock screener scan",
    requestBody: asSchema(StockScreenRequestSchema),
    responseSchema: asSchema(StockScreenResponseSchema),
    successStatus: 202,
    
    mcpInputSchema: asSchema(RunStockScreenInputSchema),
  },
  {
    id: "screen_read",
    name: "screener_screen_read",
    resource: SCREENER_OPERATION_RESOURCES["screener_screen_read"],
    operationId: "suprares:op:screen_read",
    apiName: screenerApiOperationId("screener_screen_read"),
    mcpName: screenerMcpToolName("screener_screen_read"),
    surface: "stock-screener-v2:screener",
    audience: audienceForSurface("stock-screener-v2:screener"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_screen_read"),
    summary: "Run or read latest stock screener scan",
    requestQuery: asSchema(MarketScreenQuerySchema),
    responseSchema: asSchema(StockScreenResponseSchema),
  },
  {
    id: "presets_list",
    name: "screener_presets_list",
    resource: SCREENER_OPERATION_RESOURCES["screener_presets_list"],
    operationId: "suprares:op:presets_list",
    apiName: screenerApiOperationId("screener_presets_list"),
    mcpName: screenerMcpToolName("screener_presets_list"),
    surface: "stock-hub:presets",
    audience: audienceForSurface("stock-hub:presets"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_presets_list"),
    summary: "List saved screener presets",
    responseSchema: asSchema(PresetsListResponseSchema),
  },
  {
    id: "presets_create",
    name: "screener_presets_create",
    resource: SCREENER_OPERATION_RESOURCES["screener_presets_create"],
    operationId: "suprares:op:presets_create",
    apiName: screenerApiOperationId("screener_presets_create"),
    mcpName: screenerMcpToolName("screener_presets_create"),
    surface: "stock-hub:presets",
    audience: audienceForSurface("stock-hub:presets"),
    scope: "write",
    method: "post",
    path: screenerRoutePath("screener_presets_create"),
    summary: "Create a screener preset",
    // Partial at the route (auth-first): the handler authenticates
    // first (401) and enforces name/assetClass/criteria with its
    // own 400s. Schemas document; handlers enforce.
    requestBody: asSchema(PresetCreateRequestPartialSchema),
    responseSchema: asSchema(PresetCreateResponseSchema),
    successStatus: 201,
  },
  {
    id: "presets_delete",
    name: "screener_presets_delete",
    resource: SCREENER_OPERATION_RESOURCES["screener_presets_delete"],
    operationId: "suprares:op:presets_delete",
    apiName: screenerApiOperationId("screener_presets_delete"),
    mcpName: screenerMcpToolName("screener_presets_delete"),
    surface: "stock-hub:presets",
    audience: audienceForSurface("stock-hub:presets"),
    scope: "write",
    method: "delete",
    path: screenerRoutePath("screener_presets_delete"),
    summary: "Delete a screener preset",
    requestParams: asSchema(PresetIdParamsSchema),
    responseSchema: asSchema(PresetDeleteResponseSchema),
  },
  {
    id: "report_regenerate",
    name: "screener_report_regenerate_run",
    resource: SCREENER_OPERATION_RESOURCES["screener_report_regenerate_run"],
    operationId: "suprares:op:report_regenerate",
    apiName: screenerApiOperationId("screener_report_regenerate_run"),
    mcpName: screenerMcpToolName("screener_report_regenerate_run"),
    surface: "stock-screener-v2:runs",
    audience: audienceForSurface("stock-screener-v2:runs"),
    scope: "write",
    method: "post",
    path: screenerRoutePath("screener_report_regenerate_run"),
    summary: "Regenerate screener PDF/XLSX report",
    responseSchema: asSchema(RegenerateReportResponseSchema),
  },
  {
    id: "report_pdf",
    name: "screener_report_pdf_download",
    resource: SCREENER_OPERATION_RESOURCES["screener_report_pdf_download"],
    operationId: "suprares:op:report_pdf",
    apiName: screenerApiOperationId("screener_report_pdf_download"),
    mcpName: screenerMcpToolName("screener_report_pdf_download"),
    surface: "stock-screener-v2:runs",
    audience: audienceForSurface("stock-screener-v2:runs"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_report_pdf_download"),
    summary: "Download screener PDF report",
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    id: "report_xlsx",
    name: "screener_report_xlsx_download",
    resource: SCREENER_OPERATION_RESOURCES["screener_report_xlsx_download"],
    operationId: "suprares:op:report_xlsx",
    apiName: screenerApiOperationId("screener_report_xlsx_download"),
    mcpName: screenerMcpToolName("screener_report_xlsx_download"),
    surface: "stock-screener-v2:runs",
    audience: audienceForSurface("stock-screener-v2:runs"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_report_xlsx_download"),
    summary: "Download screener XLSX report",
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    id: "report_csv",
    name: "screener_report_csv_download",
    resource: SCREENER_OPERATION_RESOURCES["screener_report_csv_download"],
    operationId: "suprares:op:report_csv",
    apiName: screenerApiOperationId("screener_report_csv_download"),
    mcpName: screenerMcpToolName("screener_report_csv_download"),
    surface: "stock-screener-v2:runs",
    audience: audienceForSurface("stock-screener-v2:runs"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_report_csv_download"),
    summary: "Download screener CSV report",
    requestQuery: asSchema(ScreenerReportDownloadQuerySchema),
    responseSchema: asSchema(ScreenerReportDownloadResponseSchema),
    binary: true,
  },
  {
    id: "latest",
    name: "screener_latest_read",
    resource: SCREENER_OPERATION_RESOURCES["screener_latest_read"],
    operationId: "suprares:op:latest",
    apiName: screenerApiOperationId("screener_latest_read"),
    mcpName: screenerMcpToolName("screener_latest_read"),
    surface: "stock-screener-v2:runs",
    audience: audienceForSurface("stock-screener-v2:runs"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_latest_read"),
    summary: "Read latest screener run (SupraRes gateway, D1 run record)",
    responseSchema: asSchema(ScreenerLatestResponseSchema),
  },
  {
    id: "run_read",
    name: "screener_run_read",
    resource: SCREENER_OPERATION_RESOURCES["screener_run_read"],
    operationId: "suprares:op:run_read",
    apiName: screenerApiOperationId("screener_run_read"),
    mcpName: screenerMcpToolName("screener_run_read"),
    surface: "stock-screener-v2:runs",
    audience: audienceForSurface("stock-screener-v2:runs"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_run_read"),
    summary: "Read one screener run by id: status, stages, error, results (ledger)",
    requestParams: asSchema(ScreenerRunIdParamsSchema),
    responseSchema: asSchema(ScreenerRunLookupResponseSchema),
  },
  {
    id: "history",
    name: "screener_history_list",
    resource: SCREENER_OPERATION_RESOURCES["screener_history_list"],
    operationId: "suprares:op:history",
    apiName: screenerApiOperationId("screener_history_list"),
    mcpName: screenerMcpToolName("screener_history_list"),
    surface: "stock-screener-v2:runs",
    audience: audienceForSurface("stock-screener-v2:runs"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_history_list"),
    summary: "Read screener run history (SupraRes gateway, D1 run records)",
    requestQuery: asSchema(ScreenerLimitQuerySchema),
    responseSchema: asSchema(ScreenerHistoryResponseSchema),
  },
  {
    id: "tasks",
    name: "screener_tasks_list",
    resource: SCREENER_OPERATION_RESOURCES["screener_tasks_list"],
    operationId: "suprares:op:tasks",
    apiName: screenerApiOperationId("screener_tasks_list"),
    mcpName: screenerMcpToolName("screener_tasks_list"),
    surface: "schedules:list",
    audience: audienceForSurface("schedules:list"),
    scope: "read",
    method: "get",
    path: screenerRoutePath("screener_tasks_list"),
    summary: "List screener tasks (SupraRes gateway, D1 task ledger)",
    requestQuery: asSchema(ScreenerLimitQuerySchema),
    responseSchema: asSchema(ScreenerTasksResponseSchema),
  },
];

/**
 * The one definitions, uniform fields derived in-home at
 * construction (#7793): scripts/generate-operations.mjs reads
 * SCREENER_OPERATIONS directly — no catalogue file, no
 * declaration aggregation, no adapter.
 */
export const SCREENER_OPERATIONS: readonly ScreenerOperation[] =
  SCREENER_OPERATION_INPUTS.map((op) => ({
    ...op,
    capability: "suprares" as const,
    slug: "screener" as const,
    operation: op.name.replace(/^screener_/, ""),
    description: op.summary,
    source: "suprares/gateway/screenerRoutes.ts:SCREENER_OPERATIONS",
    inputSchema:
      op.mcpInputSchema ?? op.requestBody ?? op.requestQuery ?? op.requestParams,
    outputSchema: op.responseSchema,
  }));

/** A view of the definitions, never hand-kept. */
export function screenerCatalogue() {
  return SCREENER_OPERATIONS.map((op) => ({
    id: op.id,
    capability: "suprares" as const,
    method: op.method.toUpperCase(),
    path: op.path,
    summary: op.summary,
    operationId: op.operationId, name: op.name, resource: op.resource, apiName: op.apiName, mcpName: op.mcpName, surface: op.surface, audience: op.audience, scope: op.scope,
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
  // Error envelope first: an all-optional success schema would
  // otherwise swallow {error, code} and strip the code.
  if (
    body !== null && typeof body === "object" && !Array.isArray(body) &&
    typeof (body as Record<string, unknown>).error === "string" &&
    typeof (body as Record<string, unknown>).code === "string"
  ) {
    const error = ScreenerErrorResponseSchema.safeParse(body);
    if (error.success) return error.data;
  }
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
 * Direct consumption: caller -> generated gateway -> SupraRes
 * service. Authenticate once (SupraSec), classify the caller's
 * persona and enforce the operation's audience minimum, audit
 * (SupraAud), execute the typed service method directly —
 * (input, userLogin), no Request/path/header crosses into the
 * service — and project the answer to the declared schema.
 * No intermediary layer between caller and service.
 */
export interface ScreenerGatewayDeps {
  /** Test seam: the service (production builds it from env). */
  service?: ScreenerService;
  /** Test seam: persona classification. */
  classifyCaller?: (
    env: Env,
    caller: ScreenerCaller,
  ) => Promise<PersonaId | null>;
}

async function readJsonBody(
  request: Request,
  options?: { allowEmpty?: boolean },
): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => undefined);
  if (body === undefined) {
    // screen_run historically ran the default screen on an
    // absent/unparseable body; presets_create refuses by name.
    if (options?.allowEmpty) return {};
    throw new ScreenerServiceError(400, "Request body must be valid JSON.");
  }
  return (body ?? {}) as Record<string, unknown>;
}

/** The typed service input per operation — transport already stripped. */
export type ScreenerOperationInput =
  | import("../core/screenerService").ScreenRunInput
  | import("../core/screenerService").ScreenReadInput
  | import("../core/screenerService").PresetCreateInput
  | { id: string }
  | { runId: string }
  | { key?: string }
  | { limit?: number }
  | Record<string, never>;

export async function executeScreenerOperation(
  id: ScreenerOperationId,
  request: Request,
  env: Env,
  executionWaiter?: (promise: Promise<unknown>) => void,
  resolvedCaller?: ScreenerCaller,
  deps: ScreenerGatewayDeps = {},
): Promise<Response> {
  const caller = resolvedCaller ?? (await resolveApiCaller(request, env));
  if (!caller) return unauthorizedJson();
  const url = new URL(request.url);
  const query = Object.fromEntries(url.searchParams.entries());
  let input: ScreenerOperationInput;
  try {
    switch (id) {
      case "screen_run":
        input = { filters: await readJsonBody(request, { allowEmpty: true }) };
        break;
      case "screen_read":
        input = query;
        break;
      case "presets_create":
        input = await readJsonBody(request);
        break;
      case "presets_delete":
        input = { id: decodeURIComponent(url.pathname.split("/").pop() ?? "") };
        break;
      case "run_read":
        input = { runId: decodeURIComponent(url.pathname.split("/").pop() ?? "") };
        break;
      case "report_pdf":
      case "report_xlsx":
      case "report_csv":
        input = { key: query.key };
        break;
      case "history":
      case "tasks":
        input = { limit: query.limit ? Number(query.limit) : undefined };
        break;
      default:
        input = {};
    }
  } catch (err) {
    if (err instanceof ScreenerServiceError) {
      return projectResponse(
        id,
        Response.json(err.toBody(), { status: err.status }),
      );
    }
    throw err;
  }
  return executeScreenerInput(id, input, env, executionWaiter, caller, deps);
}

/**
 * Execute one operation from its typed input: persona/audience
 * check, audit, direct service call, schema projection. The
 * REST gateway and the generated MCP tools both land here — MCP
 * input is translated to the same typed input, never dropped
 * and never re-wrapped in a fabricated Request.
 */
export async function executeScreenerInput(
  id: ScreenerOperationId,
  input: ScreenerOperationInput,
  env: Env,
  executionWaiter: ((promise: Promise<unknown>) => void) | undefined,
  caller: ScreenerCaller,
  deps: ScreenerGatewayDeps = {},
): Promise<Response> {
  const op = operationById(id);
  const { userLogin, principalKind } = caller;

  const persona = await (deps.classifyCaller ?? classifyScreenerCaller)(env, caller);
  if (!personaMeetsAudience(persona, op.audience)) {
    return Response.json(audienceRefusalBody(op.apiName, op.audience, persona), {
      status: 403,
    });
  }

  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  audit(`screener.${id}`, "research", {
    operation: id,
    method: op.method.toUpperCase(),
    path: op.path,
    principalKind,
    persona,
  });

  const service = deps.service ?? createScreenerService(env, { audit });

  let res: Response;
  try {
    switch (id) {
      case "screen_run": {
        const outcome = await service.screenRun(
          input as import("../core/screenerService").ScreenRunInput,
          userLogin,
        );
        res = Response.json(outcome.body, { status: outcome.status });
        break;
      }
      case "screen_read": {
        const outcome = await service.screenRead(
          input as import("../core/screenerService").ScreenReadInput,
          userLogin,
        );
        res = Response.json(outcome.body, { status: outcome.status });
        break;
      }
      case "presets_list":
        res = Response.json(await service.presetsList({}, userLogin));
        break;
      case "presets_create":
        res = Response.json(
          await service.presetsCreate(
            input as import("../core/screenerService").PresetCreateInput,
            userLogin,
          ),
          { status: 201 },
        );
        break;
      case "presets_delete":
        res = Response.json(
          await service.presetsDelete(input as { id: string }, userLogin),
        );
        break;
      case "report_regenerate": {
        const outcome = await service.reportRegenerate({}, userLogin);
        res = Response.json(outcome.body, { status: outcome.status });
        break;
      }
      case "report_pdf":
      case "report_xlsx":
      case "report_csv": {
        const downloadInput = input as { key?: string };
        const download =
          id === "report_pdf"
            ? await service.reportPdf(downloadInput, userLogin)
            : id === "report_xlsx"
              ? await service.reportXlsx(downloadInput, userLogin)
              : await service.reportCsv(downloadInput, userLogin);
        res = new Response(download.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": download.contentType,
            "Content-Disposition": `attachment; filename="${download.fileName}"`,
            "Content-Length": String(download.bytes.length),
          },
        });
        break;
      }
      case "latest":
        res = Response.json({
          ok: true,
          result: await service.latest({}, userLogin),
        });
        break;
      case "run_read":
        res = Response.json({
          ok: true,
          result: await service.runRead(input as { runId: string }, userLogin),
        });
        break;
      case "history":
        res = Response.json({
          ok: true,
          result: await service.history(input as { limit?: number }, userLogin),
        });
        break;
      case "tasks":
        res = Response.json({
          ok: true,
          result: await service.tasks(input as { limit?: number }, userLogin),
        });
        break;
    }
  } catch (err) {
    if (err instanceof ScreenerServiceError) {
      res = Response.json(err.toBody(), { status: err.status });
    } else {
      const message = err instanceof Error ? err.message : String(err);
      // #8018: never a codeless 500 — the page surfaces catalogued
      // codes by name; a generic failure names itself too.
      res = Response.json({ error: message, code: "FAILURE_UNEXPECTED_ERROR" }, { status: 500 });
    }
  }
  return projectResponse(id, res);
}

/**
 * MCP input translation: the generated tool's input becomes the
 * same typed service input the REST gateway builds. screen_run's
 * filters/presetId/executionMode/receiptEmail/screenMode/
 * screenIntent/universe are carried through and honored by the
 * service — never dropped in translation.
 */
export function mcpInputToScreenerInput(
  id: ScreenerOperationId,
  input: Record<string, unknown>,
): ScreenerOperationInput {
  switch (id) {
    case "screen_run":
      return {
        universe: input.universe as string | undefined,
        filters: input.filters as Record<string, unknown> | undefined,
        presetId: input.presetId as string | undefined,
        executionMode: input.executionMode as
          | import("../core/screenerService").ScreenRunInput["executionMode"]
          | undefined,
        receiptEmail: input.receiptEmail as string | undefined,
        screenMode: input.screenMode as
          | "deterministic"
          | "non-deterministic"
          | undefined,
        screenIntent: input.screenIntent as string | undefined,
      };
    case "screen_read":
      return Object.fromEntries(
        Object.entries(input).map(([k, v]) => [k, String(v)]),
      );
    case "presets_create":
      return input;
    case "presets_delete":
      return { id: String(input.id ?? "") };
    case "run_read":
      return { runId: String(input.runId ?? "") };
    case "report_pdf":
    case "report_xlsx":
    case "report_csv":
      return { key: input.key as string | undefined };
    case "history":
    case "tasks":
      return {
        limit: input.limit !== undefined ? Number(input.limit) : undefined,
      };
    default:
      return {};
  }
}

const TAG = "Market data & screens";

/**
 * Register every screener operation on the domain app, generated
 * from SCREENER_OPERATIONS. The app's raw-snapshot middleware
 * preserves the unread body for the gateway; validation errors
 * never pre-empt the gateway's auth-first answer (the app's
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
        200: success,
        ...(op.successStatus ? { [op.successStatus]: success } : {}),
        400: error("Validation or request error"),
        401: error("Unauthorized"),
        403: error("Forbidden"),
        404: error("Not found"),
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
      return executeScreenerOperation(op.id, req as Request, c.env, waiter);
    }) as never);
  }
}

/** SupraReg registry entry: operations registered mechanically from this definition. */
export const SUPRARES_SCREENER_REGISTRY_ENTRY = {
  name: "screener", alias: "@supra/res", module: "src/supra/suprares/gateway/screenerRoutes.ts",
  surfaces: ["api", "mcp"], operations: SCREENER_OPERATIONS.map((op) => op.operationId),
} as const;

export const SCREENER_MCP_TOOL_METADATA = SCREENER_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: (op.scope === "write" ? "mcp:write" : "mcp:read") as "mcp:read" | "mcp:write",
  executionMode: "sync" as const,
  description: op.summary,
  inputSchema: z.toJSONSchema(
    (op.mcpInputSchema ?? op.requestBody ?? op.requestQuery ?? op.requestParams ?? z.strictObject({})) as never,
  ) as Record<string, unknown>,
}));

/**
 * Generated MCP tools: caller -> mcp_screener_<operation> -> same
 * SupraRes service as the v2 API gateway. Caller resolved once at the
 * MCP boundary; input translated to the typed service input; no
 * command layer, no fabricated Request, no intermediary.
 */
export function registerScreenerMcpTools(
  server: McpServer,
  env: Env,
  caller: ScreenerCaller,
): void {
  for (const op of SCREENER_OPERATIONS) {
    // Static scope declarations are immutable; declare only when
    // the tool has no scope yet.
    if (!resolveToolScope(op.mcpName)) {
      declareToolScope(op.mcpName, op.scope === "write" ? "mcp:write" : "mcp:read");
    }
    const inputSchema = op.mcpInputSchema ?? op.requestBody ?? op.requestQuery ?? op.requestParams ?? z.strictObject({});
    server.registerTool(op.mcpName, { description: op.summary, inputSchema }, async (args: unknown) => {
      const input = (inputSchema as z.ZodTypeAny).parse(args ?? {}) as Record<string, unknown>;
      const res = await executeScreenerInput(
        op.id,
        mcpInputToScreenerInput(op.id, input),
        env,
        undefined,
        caller,
      );
      const text = await res.text();
      let body: unknown = text;
      try { body = JSON.parse(text); } catch { /* binary downloads surface status */ }
      const value = op.binary ? { httpStatus: res.status, contentType: res.headers.get("content-type") } : body;
      return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
    });
  }
}

