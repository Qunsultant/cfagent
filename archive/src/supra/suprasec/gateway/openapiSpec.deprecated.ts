/**
 * @deprecated Superseded by `src/api/v2/platformApp.ts` (`getPlatformOpenApiDocument()`).
 * Archived 2026-12-15 (#7706, SupraVia #7677) from `src/supra/suprasec/gateway/openapiSpec.ts`
 * (bridge generator's conformed home on latest main): one spec surface, legacy surfaces
 * retired outright, zero consumers in src/. Lossless archive — do not import.
 */
/**
 * @deprecated Superseded by `src/api/v2/platformApp.ts` (`getPlatformOpenApiDocument()`,
 * #7347 / #7352 Wave 3C), which generates the full OpenAPI 3.1 schema surface across
 * all 11 API domains and `/api/v2/*` directly from `@hono/zod-openapi` routes with zero
 * `"not yet specified"` gaps. Retained temporarily as a compatibility bridge for `/openapi.json`.
 *
 * OpenAPI spec (issue #1024 Phase 1 — no framework change; Scalar docs
 * since #6801, Swagger retired).
 *
 * Generates an OpenAPI 3.x document from the IAAA-UI API catalog
 * (src/client/iaaaEndpointCatalog.ts), which is static code knowledge
 * derived by reading src/server.ts. The hand-rolled router stays; this
 * module only DESCRIBES it.
 *
 * Honesty rule (same as the catalog): GENERATED schemas exist for
 * the pilot set (GET /api/v2/me, GET /health + /health alias,
 * GET /api/v2/sec/iaaa/overview) AND for the stock set (issue #2860 Factor
 * 13: POST/GET /api/market-data/screen, GET /api/reports,
 * GET /api/reports/{id}, POST /api/reports/replay, the
 * /api/screener/presets CRUD, GET /api/screener/report.pdf|xlsx|csv,
 * POST /api/screener/report/regenerate) — generated from the single
 * zod registry in src/api/routeSchemas.ts (issue #7056 G2), shapes
 * read from the handlers and frozen by
 * tests/route_schemas_7056.test.ts. Every other path carries an
 * explicit "schema: not yet specified (spike pilot coverage)"
 * marker — never an invented request/response schema. WebSocket
 * routes are listed with an x-transport marker and no invented REST
 * operation.
 *
 * Issue #5610 (G-8) — the CBO set: the commercial + platform catalog
 * routes carry GENERATED schemas, from the shared registry
 * (`src/api/commercialSchemas.ts`), never hand-written here. The
 * `payments-agentic` wildcard entry is skipped (per-route items
 * replace it); the `premium` wildcard stays (out of scope for #5610).
 * Per-route authorization is NOT documented per operation — the
 * handlers own authorization; the spec carries shapes (request
 * bodies / query params / response fields) plus the family-standard
 * error responses (400/401/403/404/405). The two non-session gates
 * are noted on their operations: the Stripe billing webhook
 * (signature-gated) and lifecycle unsubscribe (token-gated).
 *
 * Stock-set boundary: the stock set covers the canonical stock
 * routes above. The AgentDB projection read GET /api/reports/list
 * and the operator seed POST /api/reports/seed-canonical stay
 * marked not-yet-specified (projection / operator surfaces, not
 * the canonical stock-programme routes); the goal spec remains a
 * record, not an executable API path (G7 dated decision — goal
 * execution stays goal-owned).
 *
 * Layering note (spike provisional): this server-side module imports
 * a client-side catalog. The catalog module itself imports only pure
 * data (src/client/iaaaEndpointCatalog.ts has no component or CSS
 * imports), so the worker bundle is unaffected — but the #1024 design
 * should give the catalog a shared home instead of a client import.
 *
 * Version: package.json ("1.0.0") — the repo's version marker.
 * Servers: the production origin from wrangler.jsonc routes.
 */

import { API_ENDPOINT_CATALOG, type ApiEndpointEntry } from "../../../client/iaaaEndpointCatalog";
import { COMMERCIAL_ROUTES, type CommercialRoute } from "../../../data/commercialUrlCatalog";
import { PLATFORM_ROUTES, type PlatformRoute } from "../../../data/platformUrlCatalog";
import { cboSchemasFor, zodSchemaToJsonSchema } from "../../../api/commercialSchemas";
import { routeComponentSchemas } from "../../../api/routeSchemas";
import { huntOpenApiDocument } from "../../../api/huntHonoApp";
import { contractOpenApiDocument } from "../../../api/honoAdapter";

export const OPENAPI_NOT_SPECIFIED = "schema: not yet specified (spike pilot coverage)";

/** Pilot endpoints with hand-written schemas (shapes read from the handlers). */
const PILOT_PATHS = new Set(["/api/v2/me", "/health", "/api/health", "/api/v2/sec/iaaa/overview"]);

/** Catalog auth kinds that require the session cookie for the operation. */
const SESSION_AUTH = new Set(["session", "session-or-apikey", "platform-admin"]);

type Operation = Record<string, unknown>;
type PathItem = Record<string, unknown>;

const errorResponse = {
  description: "Error (the handler returns { error: string }).",
  content: {
    "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
  },
};

function operationFor(entry: ApiEndpointEntry, path: string): Operation {
  const isPilot = PILOT_PATHS.has(path);
  const base: Operation = {
    description: entry.authNote,
  };
  if (entry.method === "ANY" && isPilot) {
    // The handler does not restrict the method (catalog method: ANY).
    // GET is the documented contract: /health is fetched with GET by
    // scripts/qa/qa-smoke.mjs, and /api/v2/me is read with a browser GET by
    // the owner (activation flow). No other method is claimed.
    base.description +=
      "\n\nNote: the handler does not restrict the method (catalog method: ANY); " +
      "GET is the documented contract.";
  }
  if (SESSION_AUTH.has(entry.auth)) {
    base.security = [{ sessionCookie: [] }];
  }
  if (isPilot) {
    base.responses = pilotResponses(entry, path);
    return base;
  }
  base.description = `${entry.authNote}\n\n${OPENAPI_NOT_SPECIFIED}`;
  base.responses = {
    "200": {
      description: "Response schema not yet specified (spike pilot coverage).",
    },
  };
  return base;
}

function pilotResponses(entry: ApiEndpointEntry, path: string): Record<string, unknown> {
  if (path === "/api/v2/me") {
    return {
      "200": {
        description:
          "Caller session status. Unauthenticated callers get { authenticated: false } " +
          "with HTTP 200 (this handler does not 401). login/name/avatar are present " +
          "only when authenticated; internalUserId only for wired sessions.",
        content: {
          "application/json": { schema: { $ref: "#/components/schemas/MeResponse" } },
        },
      },
    };
  }
  if (path === "/health" || path === "/api/health") {
    return {
      "200": {
        description: "Public worker health (no session required).",
        content: {
          "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } },
        },
      },
    };
  }
  if (path === "/api/v2/sec/iaaa/overview") {
    return {
      "200": {
        description:
          "Caller memberships, tenant genesis status, and recent tenant audit events. " +
          "Only a live platform-admin membership returns 200.",
        content: {
          "application/json": { schema: { $ref: "#/components/schemas/IaaaOverviewResponse" } },
        },
      },
      "401": errorResponse,
      "403": errorResponse,
      "405": errorResponse,
      "500": errorResponse,
    };
  }
  return {
    "200": { description: "Response schema not yet specified (spike pilot coverage)." },
  };
}

function methodsFor(entry: ApiEndpointEntry, path: string): string[] {
  // Pilot ANY endpoints get their documented GET contract (see
  // operationFor). Non-pilot ANY endpoints keep a description-only
  // path item — no operation is invented for them.
  if (entry.method === "ANY" && PILOT_PATHS.has(path)) return ["get"];
  switch (entry.method) {
    case "GET":
      return ["get"];
    case "POST":
      return ["post"];
    case "DELETE":
      return ["delete"];
    case "GET|POST":
      return ["get", "post"];
    default:
      return [];
  }
}

/**
 * Issue #2860 (Factor 13, API-First) — hand-written schemas for the
 * stock routes, beyond the pilot set. Shapes are read from the
 * handlers (not invented): market-data screen from
 * src/server/routes/handlers/marketDataResearch.ts, reports list/detail/
 * replay from src/server/routes/handlers/reports.ts, presets from
 * src/server/routes/handlers/screenerPresets.ts, report artifacts +
 * regenerate from src/server/routes/handlers/screenerResearch.ts.
 * The stock routes are NOT in the IAAA-UI catalog (the spec's
 * generator source), so they are declared here explicitly, like the
 * /openapi.json + /api/docs spike routes below — never silently
 * merged into the catalog. Auth: every stock operation requires
 * the caller's login (x-user-login header, else the session id);
 * the two list/detail reads scope by the login when present and
 * fall back to legacy unfiltered reads when it is absent (#584
 * EP-003), which the descriptions say plainly.
 */
export const STOCK_SPEC_PATHS = new Set([
  "/api/market-data/screen",
  "/api/reports",
  "/api/reports/{id}",
  "/api/reports/replay",
  "/api/screener/presets",
  "/api/screener/presets/{id}",
  "/api/screener/report.pdf",
  "/api/screener/report.xlsx",
  "/api/screener/report.csv",
  "/api/screener/report/regenerate",
]);

const stockSecurity = [{ sessionCookie: [] }];

function stockOperation(
  description: string,
  responses: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Operation {
  return { description, security: stockSecurity, responses, ...extra };
}

/** Hand-written path items for the stock set. */
export function stockPaths(): Record<string, PathItem> {
  return {
    "/api/market-data/screen": {
      description:
        "Run a stock screen over a named universe through the research screener (Yahoo feed). GET takes the filters as query parameters; POST takes them as a JSON body. Requires the caller's login (x-user-login); 401 without it.",
      get: stockOperation(
        "Run a stock screen (GET — filters as query parameters). A universe of ALL shards across universes. async=1 enqueues a workflow run (202) instead of screening synchronously.",
        {
          "200": {
            description: "Synchronous screen result, or the sharded result when universe=ALL.",
            content: {
              "application/json": {
                schema: {
                  oneOf: [
                    { $ref: "#/components/schemas/StockScreenResponse" },
                    { $ref: "#/components/schemas/ShardedScreenResponse" },
                  ],
                },
              },
            },
          },
          "202": {
            description: "Async screen accepted — the workflow run was enqueued.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/WorkflowAcceptedResponse" },
              },
            },
          },
          "400": errorResponse,
          "401": errorResponse,
          "429": {
            description: "Already running (retryable, names the in-flight run) or quota exceeded.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AlreadyRunningResponse" },
              },
            },
          },
          "502": errorResponse,
          "500": errorResponse,
        },
        {
          parameters: [
            {
              name: "sector",
              in: "query",
              schema: { type: "string" },
              description: "Sector filter (ALL when absent).",
            },
            {
              name: "search",
              in: "query",
              schema: { type: "string" },
              description: "Symbol/name search text.",
            },
            {
              name: "universe",
              in: "query",
              schema: {
                type: "string",
                description:
                  "Universe id (NASDAQ100, SP500, SP100, RUSSELL2000, TECH, ETF, LEV_ETF, ALL).",
              },
            },
            { name: "minRsi", in: "query", schema: { type: "number" } },
            { name: "maxRsi", in: "query", schema: { type: "number" } },
            { name: "maxPeRatio", in: "query", schema: { type: "number" } },
            { name: "gainersOnly", in: "query", schema: { type: "boolean" } },
            { name: "losersOnly", in: "query", schema: { type: "boolean" } },
            {
              name: "async",
              in: "query",
              schema: { type: "string", enum: ["1"] },
              description: "1 enqueues the screen as a workflow run (202).",
            },
          ],
        },
      ),
      post: stockOperation(
        "Run a stock screen (POST — filters as a JSON body). The body IS the filter object; `async: true` enqueues a workflow run (202). `screenMode`/`screenIntent` are the #2530 dual-mode admission fields: non-deterministic mode requires the SCREENER_ND_MODE gate and a non-blank intent, else 400.",
        {
          "200": {
            description: "Synchronous screen result, or the sharded result when universe=ALL.",
            content: {
              "application/json": {
                schema: {
                  oneOf: [
                    { $ref: "#/components/schemas/StockScreenResponse" },
                    { $ref: "#/components/schemas/ShardedScreenResponse" },
                  ],
                },
              },
            },
          },
          "202": {
            description: "Async screen accepted — the workflow run was enqueued.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/WorkflowAcceptedResponse" },
              },
            },
          },
          "400": errorResponse,
          "401": errorResponse,
          "429": {
            description: "Already running (retryable, names the in-flight run) or quota exceeded.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AlreadyRunningResponse" },
              },
            },
          },
          "502": errorResponse,
          "500": errorResponse,
        },
        {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/StockScreenRequest" } },
            },
          },
        },
      ),
    },
    "/api/reports": {
      description:
        "List the caller's persisted canonical reports (mas_reports), newest first. Tenant scoping from the caller's login (#584 EP-003): strict when the login is known, legacy unfiltered when it is not.",
      get: stockOperation(
        "List persisted reports. ?q= token search, ?source= screener|options_scanner|iv_collection filter, ?limit= 1..100 (default 50).",
        {
          "200": {
            description: "Report list (metadata only — bodies stay in the canonical store).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ReportsListResponse" } },
            },
          },
          "500": errorResponse,
        },
        {
          parameters: [
            {
              name: "q",
              in: "query",
              schema: { type: "string" },
              description: "Token search over title/summary/body.",
            },
            {
              name: "source",
              in: "query",
              schema: { type: "string" },
              description: "Source filter (screener, options_scanner, iv_collection).",
            },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
            },
          ],
        },
      ),
    },
    "/api/reports/{id}": {
      description:
        "One persisted report by canonical row id, owner-scoped (#584 EP-003: hidden from another owner when the caller login is known).",
      get: stockOperation(
        "Report detail, including the stored body (attachmentBase64 blanked when present).",
        {
          "200": {
            description: "The stored report with its body.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ReportDetailResponse" } },
            },
          },
          "404": errorResponse,
          "500": errorResponse,
        },
        {
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" },
              description: "Canonical mas_reports row id.",
            },
          ],
        },
      ),
    },
    "/api/reports/replay": {
      description:
        "Replay one persisted report from stored data only (#2863): the same report from any given day, zero live re-fetch, no re-charge, provenance to the original run. Requires the caller's login; a report the caller does not own is 404, never a leak.",
      post: stockOperation(
        "Replay a report. Lookup keys, in order: reportId (exact canonical row id, owner-scoped), runId / generationId (stored run_id, owner-scoped), symbol (newest stored research report for that symbol).",
        {
          "200": {
            description: "Replay envelope (stock-screen or research), with replay provenance.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ReplayResponse" } },
            },
          },
          "400": errorResponse,
          "401": errorResponse,
          "404": {
            description: "Report not found or not owned by the caller.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
          "422": {
            description:
              "Persisted body is not replayable (no full set) — loud failure, never a fabricated report.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
          "500": errorResponse,
        },
        {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ReplayRequest" } },
            },
          },
        },
      ),
    },
    "/api/screener/presets": {
      description:
        "The caller's stored screener presets (per-user DO/SQLite, mas_screener_presets). Criteria are validated by the same strict parsers the run path uses, so a stored preset can never hold criteria a run would reject.",
      get: stockOperation("List the caller's presets.", {
        "200": {
          description: "The caller's presets.",
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/PresetsListResponse" } },
          },
        },
        "500": errorResponse,
      }),
      post: stockOperation(
        "Create a preset (201). Validates name (<=100 chars), asset class, and criteria; unknown fields are rejected, never silently dropped.",
        {
          "201": {
            description: "The created preset.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/PresetCreateResponse" } },
            },
          },
          "400": errorResponse,
          "500": errorResponse,
        },
        {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/PresetCreateRequest" } },
            },
          },
        },
      ),
    },
    "/api/screener/presets/{id}": {
      description:
        "Delete one of the caller's presets. Deleting another user's id returns 404, the same as missing — no existence oracle.",
      delete: stockOperation(
        "Delete an own preset.",
        {
          "200": {
            description: "Deletion confirmation.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/PresetDeleteResponse" } },
            },
          },
          "404": errorResponse,
          "500": errorResponse,
        },
        {
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" },
              description: "Preset id.",
            },
          ],
        },
      ),
    },
    "/api/screener/report.pdf": {
      description:
        "Downloadable PDF report of the latest screener run (or ?key= for a stored run's PDF). Requires the owner's login.",
      get: stockOperation(
        "PDF bytes as an attachment download; 404 JSON when no report is available yet.",
        {
          "200": {
            description:
              "PDF bytes (Content-Type application/pdf, Content-Disposition attachment).",
            content: { "application/pdf": { schema: { type: "string", format: "binary" } } },
          },
          "401": errorResponse,
          "404": errorResponse,
          "500": errorResponse,
        },
        {
          parameters: [
            {
              name: "key",
              in: "query",
              schema: { type: "string" },
              description: "Stored artifact key; absent serves the latest run's PDF.",
            },
          ],
        },
      ),
    },
    "/api/screener/report.xlsx": {
      description:
        "Downloadable XLSX report of the screener run (multi-tab: Screened Stocks + Formulas & Methodology). Requires the owner's login.",
      get: stockOperation(
        "XLSX bytes as an attachment download; 404 JSON when no report is available yet.",
        {
          "200": {
            description:
              "XLSX bytes (Content-Type application/vnd.openxmlformats-officedocument.spreadsheetml.sheet).",
            content: {
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
                schema: { type: "string", format: "binary" },
              },
            },
          },
          "401": errorResponse,
          "404": errorResponse,
          "500": errorResponse,
        },
        {
          parameters: [
            {
              name: "key",
              in: "query",
              schema: { type: "string" },
              description: "Stored artifact key; absent serves the latest run's XLSX.",
            },
          ],
        },
      ),
    },
    "/api/screener/report.csv": {
      description:
        "Downloadable CSV report of the screener run (mirrors the XLSX route; the key must be screener:csv:-namespaced, so this route cannot serve a PDF/XLSX blob as CSV). Requires the owner's login.",
      get: stockOperation(
        "CSV bytes as an attachment download; 404 JSON when no report is available yet.",
        {
          "200": {
            description: "CSV bytes (Content-Type text/csv).",
            content: { "text/csv": { schema: { type: "string", format: "binary" } } },
          },
          "401": errorResponse,
          "404": errorResponse,
          "500": errorResponse,
        },
        {
          parameters: [
            {
              name: "key",
              in: "query",
              schema: { type: "string" },
              description: "Stored artifact key; absent serves the latest run's CSV.",
            },
          ],
        },
      ),
    },
    "/api/screener/report/regenerate": {
      description:
        "Regenerate the latest run's PDF (#1278: the recovery path for a run whose PDF generation failed). No re-screen — the ScreenerAgent re-runs the report pipeline for its stored latest run.",
      post: stockOperation(
        "Regenerate the latest run's PDF. 200 when generated, 502 when regeneration itself failed, 404 when there is no run to regenerate.",
        {
          "200": {
            description: "Regeneration outcome (generated).",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/RegenerateReportResponse" },
              },
            },
          },
          "401": errorResponse,
          "404": errorResponse,
          "502": {
            description: "Regeneration failed.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/RegenerateReportResponse" },
              },
            },
          },
          "500": errorResponse,
        },
      ),
    },
  };
}

/**
 * Issue #5610 (G-8) — CBO path items generated from the shared schemas
 * registry. One operation per (catalog entry, method); the spec path is
 * the canonical `/api` path with `:param` segments as `{param}` OpenAPI
 * path parameters. GET operations carry the request schema's fields as
 * query parameters; POST/PATCH/PUT carry it as the request body. The
 * success response carries the response schema; every operation also
 * carries the family-standard coded error responses (400/401/403/404/405).
 * `cboSchemasFor` throws when the registry has no entry — a catalog route
 * without schemas fails the build, never ships un-schematized.
 */
function specPathFor(bare: string): string {
  return `/api${bare.replace(/:([A-Za-z]+)/g, "{$1}")}`;
}

/** Operations whose handlers do not gate on the session (description note + no session security). */
const NON_SESSION_OPERATIONS: Record<string, string> = {
  "commercial:billingWebhook:POST":
    "Stripe-signature gated (no session): the handler verifies the Stripe webhook signature.",
  "commercial:lifecycleUnsubscribe:POST":
    "Token gated (no session): the handler verifies the signed unsubscribe token.",
};

function catalogOperation(
  catalog: "commercial" | "platform",
  route: CommercialRoute | PlatformRoute,
  method: string,
): Operation {
  const schemas = cboSchemasFor(catalog, route.id, method);
  const requestJson = zodSchemaToJsonSchema(schemas.request);
  const responseJson = zodSchemaToJsonSchema(schemas.response);
  const nonSessionNote = NON_SESSION_OPERATIONS[`${catalog}:${route.id}:${method}`];
  const operation: Operation = {
    description:
      `CBO route (${catalog} catalog, issue #5610). Generated from the shared ` +
      `request/response schemas — the spec carries shapes; authorization lives in the handler.` +
      (nonSessionNote ? ` ${nonSessionNote}` : ""),
    ...(nonSessionNote ? {} : { security: [{ sessionCookie: [] }] }),
  };
  const parameters: Array<Record<string, unknown>> = (route.params ?? []).map((param) => ({
    name: param.name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  if (method === "GET") {
    // GET: the request schema is the query schema.
    const properties = (requestJson.properties ?? {}) as Record<string, Record<string, unknown>>;
    const required = new Set((requestJson.required ?? []) as string[]);
    for (const [name, schema] of Object.entries(properties)) {
      parameters.push({
        name,
        in: "query",
        required: required.has(name),
        schema,
      });
    }
  } else {
    const required = ((requestJson.required ?? []) as string[]).length > 0;
    operation.requestBody = {
      required,
      content: { "application/json": { schema: requestJson } },
    };
  }
  if (parameters.length > 0) operation.parameters = parameters;
  const success = String(schemas.successStatus ?? 200);
  operation.responses = {
    [success]: {
      description: "Success response (shape from the shared schemas registry).",
      content: { "application/json": { schema: responseJson } },
    },
    "400": errorResponse,
    "401": errorResponse,
    "403": errorResponse,
    "404": errorResponse,
    "405": errorResponse,
  };
  return operation;
}

/**
 * Issue #6731 — the hunt set: chanfana-generated path items for the
 * three Opportunity Hunt routes, from the zod schemas in
 * src/api/opportunityHuntSchemas.ts. The hunt is the second specified
 * set after the stock set: the catalog carries the hunt entries (so
 * the catalog-coverage test still sees them), and these items
 * overwrite the catalog-generated "not yet specified" operations with
 * real request/response schemas — the same overwrite pattern as
 * stockPaths, above. Each operation's description leads with its
 * catalog entry's gating note (the coverage test pins the authNote's
 * first 24 chars); the path-item description names the generator so
 * the marker rule can tell specified from unspecified.
 */
export function huntPaths(): Record<string, PathItem> {
  const doc = huntOpenApiDocument();
  const out: Record<string, PathItem> = {};
  // Issue #7056 (G2): the gate is gone — the chanfana app defines
  // only hunt routes, so the whole document IS the hunt set. The hunt
  // was defined 3x (chanfana app, catalogue A, HUNT_SPEC_PATHS); now
  // it is 2x (chanfana app + catalogue A).
  for (const p of Object.keys(doc.paths)) {
    const item = (doc.paths[p] ?? {}) as PathItem;
    const entry = API_ENDPOINT_CATALOG.find((e) => e.path === p);
    const authNote = entry?.authNote ?? "Requires an authenticated session.";
    const next: PathItem = { ...item };
    for (const method of ["get", "post", "delete"]) {
      const op = next[method] as Operation | undefined;
      if (!op) continue;
      next[method] = {
        ...op,
        description: `${authNote}\n\n${(op.description as string) ?? ""}`,
      };
    }
    next.description = `${authNote}\n\nSchemas generated by @hono/zod-openapi from the zod schemas in src/api/opportunityHuntSchemas.ts (issue #6731 / #7350).`;
    out[p] = next;
  }
  return out;
}

/**
 * Issue #7056 (G2) — derived, not maintained: the hunt paths are
 * whatever the chanfana document carries. Tests that pin the three
 * paths import this set; a fourth chanfana route lands here
 * automatically (and the pin tests will say so).
 */
export const HUNT_SPEC_PATHS = new Set(Object.keys(huntPaths()));

/**
 * Issue #1024 P2 — derived, not maintained: the contract paths are
 * whatever the adapter's chanfana document carries. Tests that pin
 * the mounted paths import this set; a second contract route lands
 * here automatically (and the pin tests will say so).
 */
export const CONTRACT_SPEC_PATHS = new Set(Object.keys(contractPaths()));

/**
 * Issue #1024 P2 — the contract set is chanfana-generated
 * (contractPaths, above), the same overwrite pattern as huntPaths:
 * each operation's description leads with its catalog entry's gating
 * note (the coverage test pins the authNote's first 24 chars); the
 * path-item description names the generator so the marker rule can
 * tell specified from unspecified. Components are NOT taken from the
 * adapter document — the zod registry (`src/api/routeSchemas.ts`)
 * stays the one source for component schemas; a route definition's
 * response schema must be a registry key, so the merged `$ref`
 * always resolves to the registry's component.
 */
export function contractPaths(): Record<string, PathItem> {
  const doc = contractOpenApiDocument();
  const out: Record<string, PathItem> = {};
  for (const p of Object.keys(doc.paths)) {
    const item = (doc.paths[p] ?? {}) as PathItem;
    const entry = API_ENDPOINT_CATALOG.find((e) => e.path === p);
    const authNote = entry?.authNote ?? "Requires an authenticated session.";
    const next: PathItem = { ...item };
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      const op = next[method] as Operation | undefined;
      if (!op) continue;
      next[method] = {
        ...op,
        description: `${authNote}\n\n${(op.description as string) ?? ""}`,
      };
    }
    next.description = `${authNote}\n\nSchemas generated by @hono/zod-openapi from the zod schemas in src/api/routeSchemas.ts (issue #1024 P2 / #7350, the API adapter contract).`;
    out[p] = next;
  }
  return out;
}

/**
 * Build the full OpenAPI document. Pure function of the catalog (plus
 * the two spike routes, which the catalog predates and therefore does
 * not contain — they are added explicitly, with their real behavior).
 */
export function buildOpenApiSpec(): Record<string, unknown> {
  const paths: Record<string, PathItem> = {};

  for (const entry of API_ENDPOINT_CATALOG) {
    if (entry.kind === "catchall" || entry.kind === "static") continue;
    // Issue #5610 (G-8): the payments-agentic wildcard is replaced by
    // per-route items generated from the catalogs below — the wildcard
    // path item (`/api/payments/agentic/*`) is not emitted.
    if (entry.id === "payments-agentic") continue;
    const urls = [entry.path, ...entry.aliases];
    if (entry.kind === "websocket") {
      for (const url of urls) {
        paths[url] = {
          description:
            `${entry.authNote}\n\nTransport: WebSocket upgrade (not a REST operation).` +
            `\n\n${OPENAPI_NOT_SPECIFIED}`,
          "x-transport": "websocket",
        };
      }
      continue;
    }
    for (const url of urls) {
      // Merge, never overwrite: two catalog entries can share one path
      // (e.g. GET + POST /api/schedule/goals, list + mint /api/v2/sec/api-keys).
      // Each operation keeps its own entry's gating note.
      const item: PathItem = paths[url] ?? {};
      const methods = methodsFor(entry, url);
      for (const method of methods) {
        item[method] = operationFor(entry, url);
      }
      if (methods.length === 0 && !item.description) {
        item.description = `${entry.authNote}\n\n${OPENAPI_NOT_SPECIFIED}`;
      } else if (!item.description && methods.length > 0) {
        // Path-item description mirrors the first operation's description,
        // so the not-yet-specified marker is visible at path level too.
        item.description = (item[methods[0]] as Operation).description as string;
      }
      paths[url] = item;
    }
  }

  // Issue #5610 (G-8): the CBO set, generated from the shared schemas
  // registry — one path item per catalog operation (99 commercial +
  // 21 platform operations). The `premium` wildcard above stays (out of
  // scope); no path here collides with a catalog or stock path.
  for (const route of COMMERCIAL_ROUTES) {
    const path = specPathFor(route.bare);
    const item: PathItem = paths[path] ?? {};
    for (const method of route.methods) {
      item[method.toLowerCase()] = catalogOperation("commercial", route, method);
    }
    item.description = "CBO commercial routes (catalog #5610).";
    paths[path] = item;
  }
  for (const route of PLATFORM_ROUTES) {
    const path = specPathFor(route.bare);
    const item: PathItem = paths[path] ?? {};
    for (const method of route.methods) {
      item[method.toLowerCase()] = catalogOperation("platform", route, method);
    }
    item.description = "CBO platform routes (catalog #5610).";
    paths[path] = item;
  }

  // Issue #2860 (Factor 13): the stock set is declared explicitly
  // (stockPaths, above) — the catalog carries no stock routes, so
  // nothing here collides with a catalog entry; a future catalog
  // entry for one of these paths must reuse these schemas, not
  // re-declare them.
  for (const [p, item] of Object.entries(stockPaths())) {
    paths[p] = item;
  }

  // Issue #6731: the hunt set is chanfana-generated (huntPaths,
  // above) — the catalog DOES carry the hunt entries, so these items
  // overwrite the catalog-generated "not yet specified" operations
  // with real schemas; a future catalog change to a hunt path must
  // reuse these schemas, not re-declare them.
  for (const [p, item] of Object.entries(huntPaths())) {
    paths[p] = item;
  }

  // Issue #1024 P2: the contract set is chanfana-generated
  // (contractPaths, above) — the catalog DOES carry the /api/v2/me
  // entry, so this item overwrites the catalog-generated pilot
  // operation with the adapter's real schema; a future catalog
  // change to a contract path must reuse these schemas, not
  // re-declare them.
  for (const [p, item] of Object.entries(contractPaths())) {
    paths[p] = item;
  }

  // Spike routes themselves (issue #1024 Phase 1). Provisional gating:
  // both require an authenticated session (see the route comments in
  // src/server.ts) — the docs-exposure design decision is still open.
  // The operation descriptions lead with the catalog authNote so the
  // spec stays generated from the catalog, not hand-diverged from it.
  const specEntry = API_ENDPOINT_CATALOG.find((e) => e.path === "/openapi.json");
  const docsEntry = API_ENDPOINT_CATALOG.find((e) => e.path === "/api/docs");
  paths["/openapi.json"] = {
    description:
      "This generated OpenAPI document as JSON. Requires an authenticated session " +
      "(provisional spike gating; the #1024 docs-exposure decision is still open).",
    get: {
      description: `${specEntry?.authNote ?? "Requires an authenticated session."}\n\nReturns this OpenAPI document.`,
      security: [{ sessionCookie: [] }],
      responses: {
        "200": {
          description: "The generated OpenAPI document.",
          content: { "application/json": { schema: { type: "object" } } },
        },
        "401": errorResponse,
        "405": errorResponse,
      },
    },
  };
  paths["/api/docs"] = {
    description:
      "Scalar API Reference page for browsing the API against /openapi.json. Requires an " +
      "authenticated session (provisional spike gating; the #1024 docs-exposure " +
      "decision is still open).",
    get: {
      description: `${docsEntry?.authNote ?? "Requires an authenticated session."}\n\nServes the Scalar API Reference page.`,
      security: [{ sessionCookie: [] }],
      responses: {
        "200": {
          description:
            "Scalar API Reference page (rendered by @scalar/hono-api-reference from the generated spec).",
          content: { "text/html": { schema: { type: "string" } } },
        },
        "401": errorResponse,
        "405": errorResponse,
      },
    },
  };

  return {
    openapi: "3.0.3",
    info: {
      title: "ai-search-agent",
      version: "1.0.0",
      description:
        "OpenAPI spec (issue #1024 Phase 1; Scalar docs since #6801). Spec generated from the " +
        "IAAA-UI API catalog; generated schemas cover the pilot set " +
        "(/api/v2/me, /health, /api/v2/sec/iaaa/overview) and the stock set " +
        "(#2860 Factor 13: /api/market-data/screen, /api/reports, " +
        "/api/reports/{id}, /api/reports/replay, /api/screener/presets, " +
        "/api/screener/report.pdf|xlsx|csv, /api/screener/report/regenerate) " +
        "from the zod registry in src/api/routeSchemas.ts (#7056 G2). " +
        "The hunt set (issue #6731 / #7350) is generated by @hono/zod-openapi from the zod schemas in src/api/opportunityHuntSchemas.ts " +
        "(POST /api/opportunity-hunt/run, POST /api/opportunity-hunt/report, GET /api/opportunity-hunt/report.pdf). " +
        "The CBO set (issue #5610) is generated from the shared request/response " +
        "schemas registry (commercial + platform catalogs) — one operation per " +
        "catalog operation, replacing the payments-agentic wildcard. " +
        "Every other path is marked not yet specified — the marker, not an invented schema, is the honest state.",
    },
    servers: [{ url: "https://agent.openaimp.com" }],
    paths,
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "session_id",
          description:
            "Worker session cookie (src/supra/suprasec/core/sessions/session.ts COOKIE_NAME). " +
            "Same-origin try-it requests from the Scalar docs page carry it automatically " +
            "(the page renders the spec inline).",
        },
      },
      schemas: {
        ...routeComponentSchemas(),
        // Issue #6731 — the chanfana-generated component schemas for
        // the hunt set (empty while the zod schemas carry no
        // .openapi() names — the operations inline their schemas).
        ...(huntOpenApiDocument().components?.schemas ?? {}),
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: { error: { type: "string" } },
        },
      },
    },
  };
}
