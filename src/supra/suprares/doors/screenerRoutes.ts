/**
 * Issue #7835 — stock screener operations, defined ONCE
 * (SupraVia reference implementation; supravia-SW-2/3/5).
 *
 * SCREENER_OPERATIONS is the one definition per operation: the
 * REST route registration (registerScreenerRoutes), the OpenAPI
 * document, the generated MCP `mcp_screener_*` tools, the
 * catalogue derivation in SupraReg OPERATION_CATALOGUE
 * and the generated typed client all derive from it. Every door
 * name derives mechanically from the one registry remainder
 * (screenerNames.ts, owner-approved convention #7843): API
 * operation id = api_<remainder>, MCP tool = mcp_<remainder>
 * (identical remainder), route path generated from the typed
 * resource declaration under /api/v2/screener (plural
 * collections, reports:regenerate, reports.pdf, runs?view=latest).
 * Persona/audience/scope are declared once in the definition
 * (SCREENER_OPERATION_ACCESS, #7949) and enforced by the PDP at
 * both doors — no second access table anywhere.
 *
 * Direct consumption: caller -> generated door -> SupraRes
 * service (core/screenerService.ts, #7838). The door
 * authenticates once (resolveApiCaller — identity never comes
 * from a caller header), classifies the caller's persona and
 * enforces the declared access, audits at the door, executes
 * the typed service method directly — (input, userLogin), no
 * Request/path/header crosses into the service — and projects
 * the JSON response to the declared schema (undeclared fields
 * stripped). No domainBridge wrapper, no prefix dispatch, no
 * legacy dispatch and no hand catalogue entry serves these 13
 * operations.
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
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import {
  defineDoor,
  type DoorDeclaration,
  type DoorSchema,
} from "@supra/via/doors";
import { declareToolScope, resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { unauthorizedJson } from "../../../server/routes/apiRefusals";
import { createWorkerAuditFn } from "../../../server/routes/workerApiDispatch";
import {
  createScreenerService,
  ScreenerServiceError,
  type ScreenerService,
} from "../core/screenerService";
import {
  classifyScreenerCaller,
  personaMeetsAudience,
  SCREENER_AUDIENCE_FORBIDDEN,
  type ScreenerCaller,
} from "./screenerPersona";
import type { PersonaId } from "../../supraset/core/personaSettings";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  createFeatureDisabledResponse,
  isFeatureEnabled,
  matchFeatureForRoute,
} from "../../../config/featureFlags";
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
import {
  MarketScreenQuerySchema,
  PresetCreateRequestPartialSchema,
  PresetCreateResponseSchema,
  PresetDeleteResponseSchema,
  PresetIdParamsSchema,
  PresetsListResponseSchema,
  RegenerateReportResponseSchema,
  ScreenerScreenRunInputSchema,
  ScreenerErrorResponseSchema,
  ScreenerHistoryResponseSchema,
  ScreenerLatestResponseSchema,
  ScreenerRunIdParamsSchema,
  ScreenerRunLookupResponseSchema,
  ScreenerLimitQuerySchema,
  ScreenerRunsQuerySchema,
  ScreenerReportDownloadQuerySchema,
  ScreenerReportDownloadResponseSchema,
  ScreenerTasksResponseSchema,
  StockScreenRequestSchema,
  StockScreenResponseSchema,
} from "./screenerSchemas";

const asSchema = (s: unknown): z.ZodTypeAny => s as z.ZodTypeAny;

/** The API operation id: api_ + registry remainder (screenerNames.ts). */
export type ScreenerOperationId = `api_${ScreenerOperationName}`;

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

/** Context the gateway hands the named screener service entry. */
export interface ScreenerServiceContext {
  env: Env;
  userLogin: string;
  audit: ReturnType<typeof createWorkerAuditFn>;
  deps: ScreenerDoorDeps;
}

export type ScreenerDoorDefinition = DoorDeclaration<
  ScreenerOperationInput,
  Response,
  ScreenerServiceContext
>;

type ScreenerExecute = (
  service: ScreenerService,
  input: ScreenerOperationInput,
  userLogin: string,
) => Promise<Response>;

const downloadResponse = (download: {
  bytes: Uint8Array;
  contentType: string;
  fileName: string;
}): Response =>
  new Response(download.bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": download.contentType,
      "Content-Disposition": `attachment; filename="${download.fileName}"`,
      "Content-Length": String(download.bytes.length),
    },
  });

/**
 * Declare one screener operation through the ONE definition
 * (#8578): identity/method/resource/path/permission derive from
 * the screenerNames registry tables, schema + named service are
 * declared here once. No parallel ScreenerOperation definition
 * shape — SCREENER_OPERATIONS below is a derived view.
 */
function screenerDoor(
  name: ScreenerOperationName,
  summary: string,
  schema: DoorSchema<ScreenerOperationInput, unknown>,
  serviceName: string,
  execute: ScreenerExecute,
): ScreenerDoorDefinition {
  const access = SCREENER_OPERATION_ACCESS[name];
  return defineDoor<ScreenerOperationInput, Response, ScreenerServiceContext>({
    capability: "suprares",
    slug: "screener",
    operation: name.slice("screener_".length),
    resource: SCREENER_OPERATION_RESOURCES[name],
    method: SCREENER_OPERATION_METHODS[name],
    path: screenerRoutePath(name),
    description: summary,
    schema: schema as DoorSchema<ScreenerOperationInput, Response>,
    permission: {
      scope: access.scope,
      mode: "session",
      hitl: "none",
      persona: access.persona,
      audience: access.audience,
    },
    service: {
      name: serviceName,
      execute: async (input, ctx) => {
        const service = ctx.deps.service ?? createScreenerService(ctx.env, { audit: ctx.audit });
        return execute(service, input, ctx.userLogin);
      },
    },
    execution: "sync",
    audit: { event: screenerApiOperationId(name) },
    source: "suprares/doors/screenerRoutes.ts:SCREENER_DOOR_DEFINITIONS",
  }) as ScreenerDoorDefinition;
}

/** The 13 stock-screener operations, each defined ONCE (#8578). */
export const SCREENER_DOOR_DEFINITIONS: readonly ScreenerDoorDefinition[] = [
  screenerDoor(
    "screener_screen_run",
    "Run a stock screener scan",
    {
      input: {
        body: asSchema(StockScreenRequestSchema),
        // MCP envelope genuinely differs from the REST body
        // (filters envelope vs flat filter object) — declared
        // inside the same one definition, never a second shape.
        tool: asSchema(ScreenerScreenRunInputSchema) as z.ZodType<ScreenerOperationInput>,
      },
      output: asSchema(StockScreenResponseSchema),
      successStatus: 202,
    },
    "screenerService.screenRun",
    async (service, input, userLogin) => {
      const outcome = await service.screenRun(
        input as import("../core/screenerService").ScreenRunInput,
        userLogin,
      );
      return Response.json(outcome.body, { status: outcome.status });
    },
  ),
  screenerDoor(
    "screener_screen_read",
    "Run or read latest stock screener scan",
    {
      input: { query: asSchema(MarketScreenQuerySchema) },
      output: asSchema(StockScreenResponseSchema),
    },
    "screenerService.screenRead",
    async (service, input, userLogin) => {
      const outcome = await service.screenRead(
        input as import("../core/screenerService").ScreenReadInput,
        userLogin,
      );
      return Response.json(outcome.body, { status: outcome.status });
    },
  ),
  screenerDoor(
    "screener_presets_list",
    "List saved screener presets",
    { input: {}, output: asSchema(PresetsListResponseSchema) },
    "screenerService.presetsList",
    async (service, _input, userLogin) =>
      Response.json(await service.presetsList({}, userLogin)),
  ),
  screenerDoor(
    "screener_presets_create",
    "Create a screener preset",
    {
      // Partial at the route (auth-first): the door authenticates
      // first (401) and the service enforces name/assetClass/
      // criteria with its own 400s. Schemas document; service enforces.
      input: { body: asSchema(PresetCreateRequestPartialSchema) },
      output: asSchema(PresetCreateResponseSchema),
      successStatus: 201,
    },
    "screenerService.presetsCreate",
    async (service, input, userLogin) =>
      Response.json(
        await service.presetsCreate(
          input as import("../core/screenerService").PresetCreateInput,
          userLogin,
        ),
        { status: 201 },
      ),
  ),
  screenerDoor(
    "screener_presets_delete",
    "Delete a screener preset",
    {
      input: { params: asSchema(PresetIdParamsSchema) },
      output: asSchema(PresetDeleteResponseSchema),
    },
    "screenerService.presetsDelete",
    async (service, input, userLogin) =>
      Response.json(await service.presetsDelete(input as { id: string }, userLogin)),
  ),
  screenerDoor(
    "screener_report_regenerate_run",
    "Regenerate screener PDF/XLSX report",
    { input: {}, output: asSchema(RegenerateReportResponseSchema) },
    "screenerService.reportRegenerate",
    async (service, _input, userLogin) => {
      const outcome = await service.reportRegenerate({}, userLogin);
      return Response.json(outcome.body, { status: outcome.status });
    },
  ),
  screenerDoor(
    "screener_report_pdf_download",
    "Download screener PDF report",
    {
      input: { query: asSchema(ScreenerReportDownloadQuerySchema) },
      output: asSchema(ScreenerReportDownloadResponseSchema),
      binary: true,
    },
    "screenerService.reportPdf",
    async (service, input, userLogin) =>
      downloadResponse(await service.reportPdf(input as { key?: string }, userLogin)),
  ),
  screenerDoor(
    "screener_report_xlsx_download",
    "Download screener XLSX report",
    {
      input: { query: asSchema(ScreenerReportDownloadQuerySchema) },
      output: asSchema(ScreenerReportDownloadResponseSchema),
      binary: true,
    },
    "screenerService.reportXlsx",
    async (service, input, userLogin) =>
      downloadResponse(await service.reportXlsx(input as { key?: string }, userLogin)),
  ),
  screenerDoor(
    "screener_report_csv_download",
    "Download screener CSV report",
    {
      input: { query: asSchema(ScreenerReportDownloadQuerySchema) },
      output: asSchema(ScreenerReportDownloadResponseSchema),
      binary: true,
    },
    "screenerService.reportCsv",
    async (service, input, userLogin) =>
      downloadResponse(await service.reportCsv(input as { key?: string }, userLogin)),
  ),
  screenerDoor(
    "screener_latest_read",
    "Read latest screener run (?view=latest on the runs collection)",
    {
      input: { query: asSchema(ScreenerRunsQuerySchema) },
      output: asSchema(ScreenerLatestResponseSchema),
    },
    "screenerService.latest",
    async (service, _input, userLogin) =>
      Response.json({ ok: true, result: await service.latest({}, userLogin) }),
  ),
  screenerDoor(
    "screener_run_read",
    "Read one screener run by id: status, stages, error, results (ledger)",
    {
      input: { params: asSchema(ScreenerRunIdParamsSchema) },
      output: asSchema(ScreenerRunLookupResponseSchema),
    },
    "screenerService.runRead",
    async (service, input, userLogin) =>
      Response.json({
        ok: true,
        result: await service.runRead(input as { runId: string }, userLogin),
      }),
  ),
  screenerDoor(
    "screener_history_list",
    "List screener runs (SupraRes door, D1 run records)",
    {
      input: { query: asSchema(ScreenerRunsQuerySchema) },
      output: asSchema(ScreenerHistoryResponseSchema),
    },
    "screenerService.history",
    async (service, input, userLogin) =>
      Response.json({
        ok: true,
        result: await service.history(input as { limit?: number }, userLogin),
      }),
  ),
  screenerDoor(
    "screener_tasks_list",
    "List screener tasks (SupraRes door, D1 task ledger)",
    {
      input: { query: asSchema(ScreenerLimitQuerySchema) },
      output: asSchema(ScreenerTasksResponseSchema),
    },
    "screenerService.tasks",
    async (service, input, userLogin) =>
      Response.json({
        ok: true,
        result: await service.tasks(input as { limit?: number }, userLogin),
      }),
  ),
];

/**
 * Derived operations view for existing consumers (REST registrar,
 * catalogue adapter, MCP catalog) — computed from the one
 * definitions above, never hand-kept. mcpInputSchema is the
 * definition's derived MCP input schema.
 */
export interface ScreenerOperation {
  name: ScreenerOperationName;
  id: ScreenerOperationId;
  method: "get" | "post" | "delete";
  path: string;
  resource: ResourceDecl;
  summary: string;
  requestParams?: z.ZodTypeAny;
  requestQuery?: z.ZodTypeAny;
  requestBody?: z.ZodTypeAny;
  responseSchema: z.ZodTypeAny;
  successStatus?: 201 | 202;
  mcpTool: string;
  mcpInputSchema: z.ZodTypeAny;
  access: ScreenerOperationAccess;
  binary?: boolean;
  definition: ScreenerDoorDefinition;
}

export const SCREENER_OPERATIONS: readonly ScreenerOperation[] =
  SCREENER_DOOR_DEFINITIONS.map((definition) => {
    const name = `screener_${definition.operation}` as ScreenerOperationName;
    const access = SCREENER_OPERATION_ACCESS[name];
    return {
      name,
      id: definition.operationId as ScreenerOperationId,
      method: definition.method as ScreenerOperation["method"],
      path: definition.path,
      resource: definition.resource as ResourceDecl,
      summary: definition.description,
      ...(definition.schema.input.params
        ? { requestParams: definition.schema.input.params }
        : {}),
      ...(definition.schema.input.query
        ? { requestQuery: definition.schema.input.query }
        : {}),
      ...(definition.schema.input.body
        ? { requestBody: definition.schema.input.body }
        : {}),
      responseSchema: definition.schema.output as z.ZodTypeAny,
      ...(definition.schema.successStatus
        ? { successStatus: definition.schema.successStatus }
        : {}),
      mcpTool: definition.mcpName,
      mcpInputSchema: definition.inputSchema,
      access,
      ...(definition.schema.binary ? { binary: true } : {}),
      definition,
    };
  });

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

function operationById(id: ScreenerOperationId): ScreenerOperation {
  const op = SCREENER_OPERATIONS.find((o) => o.id === id);
  if (!op) throw new BusinessError("FAILURE_SCREENER_OPERATION_UNKNOWN", { operation: id });
  return op;
}

/**
 * Response projection: parse the service's JSON answer through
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
    body !== null &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    typeof (body as Record<string, unknown>).error === "string"
  ) {
    const error = ScreenerErrorResponseSchema.safeParse(body);
    if (error.success) return error.data;
  }
  const declared = op.responseSchema.safeParse(body);
  if (declared.success) {
    // A failed run's body carries its error beside the declared
    // fields (502 idiom) — the error survives projection.
    if (
      body !== null &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      typeof (body as Record<string, unknown>).error === "string" &&
      declared.data !== null &&
      typeof declared.data === "object"
    ) {
      const src = body as Record<string, unknown>;
      const errorFields = ScreenerErrorResponseSchema.safeParse(src);
      return {
        ...(declared.data as Record<string, unknown>),
        ...(errorFields.success ? errorFields.data : { error: src.error }),
      };
    }
    return declared.data;
  }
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
  const body: unknown = await res
    .clone()
    .json()
    .catch(() => undefined);
  if (body === undefined) return res;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(projectScreenerResponse(id, body)), {
    status: res.status,
    headers,
  });
}

export interface ScreenerDoorDeps {
  /** Test seam: the service (production builds it from env). */
  service?: ScreenerService;
  /** Test seam: persona classification. */
  classifyCaller?: (env: Env, caller: ScreenerCaller) => Promise<PersonaId | null>;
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



/**
 * The screener door: feature gate, authenticate once, then
 * execute the operation from its typed input. Identity is the
 * verified caller (session, service token or MCP credential);
 * caller identity headers never cross into the service.
 */
export async function executeScreenerOperation(
  id: ScreenerOperationId,
  request: Request,
  env: Env,
  executionWaiter?: (promise: Promise<unknown>) => void,
  resolvedCaller?: ScreenerCaller,
  deps: ScreenerDoorDeps = {},
): Promise<Response> {
  const op = operationById(id);
  // Issue #1806: a disabled feature is unreachable (404
  // FEATURE_DISABLED) — the door enforces it before dispatch,
  // as the prefix router did before these paths were doors.
  const gatedFeature = matchFeatureForRoute(op.path);
  if (gatedFeature && !(await isFeatureEnabled(env, gatedFeature))) {
    return createFeatureDisabledResponse(gatedFeature, 404);
  }
  const caller = resolvedCaller ?? (await resolveApiCaller(request, env));
  if (!caller) return unauthorizedJson();
  const url = new URL(request.url);
  const query = Object.fromEntries(url.searchParams.entries());
  let input: ScreenerOperationInput;
  try {
    switch (op.name) {
      case "screener_screen_run":
        input = { filters: await readJsonBody(request, { allowEmpty: true }) };
        break;
      case "screener_screen_read":
        input = query;
        break;
      case "screener_presets_create":
        input = await readJsonBody(request);
        break;
      case "screener_presets_delete":
        input = { id: decodeURIComponent(url.pathname.split("/").pop() ?? "") };
        break;
      case "screener_report_pdf_download":
      case "screener_report_xlsx_download":
      case "screener_report_csv_download":
        input = { key: query.key };
        break;
      case "screener_run_read":
        input = { runId: decodeURIComponent(url.pathname.split("/").pop() ?? "") };
        break;
      case "screener_history_list":
      case "screener_tasks_list":
        input = { limit: query.limit ? Number(query.limit) : undefined };
        break;
      default:
        input = {};
    }
  } catch (err) {
    if (err instanceof ScreenerServiceError) {
      return projectResponse(id, Response.json(err.toBody(), { status: err.status }));
    }
    throw err;
  }
  return executeScreenerInput(id, input, env, executionWaiter, caller, deps);
}

/**
 * Authenticated dispatch pin (#7949): the REST door entry —
 * same implementation as executeScreenerOperation with the
 * caller resolved at the boundary, never from a header.
 */
export async function dispatchScreenerOperation(
  id: ScreenerOperationId,
  request: Request,
  env: Env,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response> {
  return executeScreenerOperation(id, request, env, executionWaiter);
}

/**
 * Execute one operation from its typed input: persona/audience
 * PDP from the one definition, audit, direct service call,
 * schema projection. The REST door and the generated MCP tools
 * both land here — MCP input is translated to the same typed
 * input, never dropped and never re-wrapped in a fabricated
 * Request.
 */
export async function executeScreenerInput(
  id: ScreenerOperationId,
  input: ScreenerOperationInput,
  env: Env,
  executionWaiter: ((promise: Promise<unknown>) => void) | undefined,
  caller: ScreenerCaller,
  deps: ScreenerDoorDeps = {},
): Promise<Response> {
  const op = operationById(id);
  const { userLogin, principalKind } = caller;

  // PDP at the door (#7949): persona/audience/scope are declared
  // in the one definition; a principal kind outside the declared
  // audience, or a persona below the declared minimum, is
  // refused by name, identical on REST and MCP.
  if (!(op.access.audience as readonly string[]).includes(principalKind)) {
    return Response.json(
      {
        error: `Forbidden: operation ${op.id} does not admit ${principalKind} callers.`,
        code: SCREENER_AUDIENCE_FORBIDDEN,
      },
      { status: 403 },
    );
  }
  const persona = await (deps.classifyCaller ?? classifyScreenerCaller)(env, caller);
  if (!personaMeetsAudience(persona, op.access.persona)) {
    return Response.json(
      {
        error: `Forbidden: operation ${op.id} requires the ${op.access.persona} audience; the caller's persona is ${persona ?? "unclassified"}.`,
        code: SCREENER_AUDIENCE_FORBIDDEN,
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
    persona,
    scope: op.access.scope,
  });

  let res: Response;
  try {
    // Dispatch through the one definition's named service entry.
    res = await op.definition.service.execute(input, { env, userLogin, audit, deps });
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
 * same typed service input the REST door builds. screen_run's
 * filters/presetId/executionMode/receiptEmail/screenMode/
 * screenIntent/universe are carried through and honored by the
 * service — never dropped in translation.
 */
export function mcpInputToScreenerInput(
  id: ScreenerOperationId,
  input: Record<string, unknown>,
): ScreenerOperationInput {
  const op = operationById(id);
  switch (op.name) {
    case "screener_screen_run":
      return {
        universe: input.universe as string | undefined,
        filters: input.filters as Record<string, unknown> | undefined,
        presetId: input.presetId as string | undefined,
        executionMode: input.executionMode as
          import("../core/screenerService").ScreenRunInput["executionMode"] | undefined,
        receiptEmail: input.receiptEmail as string | undefined,
        screenMode: input.screenMode as "deterministic" | "non-deterministic" | undefined,
        screenIntent: input.screenIntent as string | undefined,
      };
    case "screener_screen_read":
      return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, String(v)]));
    case "screener_presets_create":
      return input;
    case "screener_presets_delete":
      return { id: String(input.id ?? "") };
    case "screener_run_read":
      return { runId: String(input.runId ?? "") };
    case "screener_report_pdf_download":
    case "screener_report_xlsx_download":
    case "screener_report_csv_download":
      return { key: input.key as string | undefined };
    case "screener_history_list":
    case "screener_tasks_list":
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
      content: { "application/json": { schema: asSchema(ScreenerErrorResponseSchema) } },
    });
    const routeDef = createRoute({
      method: op.method,
      path: op.path,
      operationId: op.id,
      tags: [TAG],
      summary: op.summary,
      description: op.summary,
      ...(Object.keys(requestSection).length > 0 ? { request: requestSection as never } : {}),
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
          (o) => o.method === op.method && o.path === op.path && o.resource.view === view,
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

export const SCREENER_MCP_TOOL_METADATA = SCREENER_OPERATIONS.map((op) => ({
  name: op.mcpTool,
  scope: op.access.scope,
  executionMode: "sync" as const,
  description: op.summary,
  inputSchema: z.toJSONSchema(op.mcpInputSchema as never) as Record<string, unknown>,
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
        try {
          body = JSON.parse(text);
        } catch {
          /* binary downloads surface status */
        }
        const value = op.binary
          ? { httpStatus: res.status, contentType: res.headers.get("content-type") }
          : body;
        return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
      },
    );
  }
}
