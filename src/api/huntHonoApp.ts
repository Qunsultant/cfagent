/**
 * Issue #6731 — Opportunity Hunt API on Hono in the Worker.
 *
 * The hunt's API surface moves out of the OrchestratorAgent DO into the
 * Worker (DO is agent-only; every API endpoint lives outside it). Three
 * routes, same contract as the DO route they supersede
 * (src/server/routes/handlers/opportunityHunt.ts, now deprecated as a route):
 *
 *   POST /api/opportunity-hunt/run — sync-inline run, same response
 *     shape as today ({ ok: true, ...OpportunityHuntResult }).
 *   POST /api/opportunity-hunt/report — report from the panel's
 *     result; the canonical row goes to D1 (agent_reports) via the
 *     shared D1 writer, never to the DO mas_reports store.
 *   GET  /api/opportunity-hunt/report.pdf?key= — PDF download.
 *
 * The dispatch seam: the hunt is shaped as the catalog job definition
 * `opportunity-hunt` (feed → evaluate → generate → deliver,
 * src/config/jobDefinitionCatalog.ts). The request may ask for
 * executionMode "async", but async has NO executor in this phase — it
 * is refused with a coded 501, never queued into the DO async-job
 * path. Absent executionMode means sync (the definition's delivery).
 *
 * Reuse, not a new hunt: the one hunt service
 * (src/services/opportunityHunt.ts) and its one bar loader
 * (loadHuntCloses, same module — issue #6733 consolidated the
 * loaders there; the DO route's loadHuntHoldings stays the interim
 * home for holdings), the unified report pipeline
 * (runReportPipeline), and the Worker entry's AGENT_DB D1 binding.
 * No new evaluator, no new report builder, no new store.
 *
 * Auth: resolveApiCaller (src/server/resolveApiCaller.ts) — the same
 * session-first, tenant-bound-service-token-second resolution as the
 * /api/* fallthrough. A missing caller is 401 before any validation,
 * the same order the DO route enforced (login check before body).
 *
 * Errors keep the hunt surface's own shape ({ ok: false, code,
 * error }) — chanfana validation errors included: fromHono runs with
 * passthroughErrors so they reach the app's onError, which maps them
 * to the repo shape (report body failures keep the DO route's
 * `invalid_hunt_result` code). The chanfana doc routes are disabled
 * (openapi/docs/redoc urls null) — the spec is served by the worker's
 * own GET /openapi.json, merged from the chanfana document
 * (huntOpenApiDocument, below).
 */
import { Hono, type Context, type Next } from "hono";
import { fromHono, MultiException, OpenAPIRoute } from "chanfana";
import { Scalar } from "@scalar/hono-api-reference";
import { z } from "zod";
import type { Env } from "../types";
import { resolveApiCaller } from "../server/resolveApiCaller";
import { loadHuntHoldings } from "../server/routes/handlers/opportunityHunt";
import {
  buildHuntRunRecordInput,
  executeOpportunityHunt,
  loadHuntCloses,
  type HuntBarsMeta,
  type OpportunityHuntResult,
} from "../services/opportunityHunt";
import { jobRunRecorderFromEnv } from "../data/createJobRunRecordPorts";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import { createStructuredLogger } from "../observability/structuredLogger";
import { getReportPdf, r2OnlyBlobMetaStorage } from "../services/reportBlobStore";
import { runReportPipeline } from "../services/unifiedReportPipeline";
import { storeReportAtGeneration } from "../services/scheduledReports";
import {
  OpportunityHuntErrorSchema,
  OpportunityHuntReportPdfQuerySchema,
  OpportunityHuntReportRequestSchema,
  OpportunityHuntReportResponseSchema,
  OpportunityHuntRunRequestSchema,
  OpportunityHuntRunResponseSchema,
} from "./opportunityHuntSchemas";

/** The storage-key prefix for hunt report PDFs (same gate as the DO route). */
const OPPORTUNITY_HUNT_PDF_KEY_PREFIX = "report:pdf:opportunity-hunt:";

/** The D1 writer's provenance: the hunt report's canonical row source. */
const HUNT_REPORT_SOURCE = "opportunity-hunt";

/** The Scalar docs page path for the hunt's API (issue #6732). */
const HUNT_SCALAR_DOCS_PATH = "/api/opportunity-hunt/docs";

/** The Scalar page + spec title for the hunt's API docs (issue #6732). */
const HUNT_SCALAR_TITLE = "Opportunity Hunt API";

/**
 * The cached chanfana document (huntOpenApiDocument, below). Declared
 * here, with the other module state, because the Scalar mount (issue
 * #6732) builds its document at registration time — before this
 * file's later declarations run — so a `let` declared below would
 * still be in its temporal dead zone when the mount reads it.
 */
let cachedDocument: HuntOpenApiDocument | null = null;

export type HuntAppContext = Context<{ Bindings: Env }>;

const huntError = (code: string, error: string, status: number): Response =>
  Response.json({ ok: false, code, error }, { status });

/**
 * The validation-failure code per route, so a chanfana 400 keeps the
 * DO route's code: a malformed report body is `invalid_hunt_result`
 * (the DO route's 400), anything else is `invalid_request`.
 */
function validationCodeFor(path: string): string {
  return path.endsWith("/opportunity-hunt/report")
    ? "invalid_hunt_result"
    : "invalid_request";
}

function firstValidationMessage(err: unknown): string | null {
  if (err instanceof MultiException) {
    const first = (err.errors as unknown[] | undefined)?.[0];
    if (first instanceof Error) return first.message;
    return null;
  }
  if (err instanceof z.ZodError) return err.issues[0]?.message ?? null;
  return null;
}

/**
 * Map a chanfana validation error (passthroughErrors) to the hunt
 * surface's error shape. Anything else is an unexpected failure.
 */
function mapHuntError(err: unknown, path: string): Response {
  const validationMessage = firstValidationMessage(err);
  if (validationMessage !== null) {
    return huntError(validationCodeFor(path), validationMessage, 400);
  }
  if (
    err &&
    typeof err === "object" &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number" &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    const status = (err as { status: number }).status;
    return huntError(
      status === 401 ? "unauthenticated" : "opportunity_hunt_failed",
      (err as { message: string }).message,
      status,
    );
  }
  const message = err instanceof Error ? err.message : String(err);
  return huntError("opportunity_hunt_failed", message, 500);
}

/** The run's loader context in the Worker: no ORM, no DO settings. */
function workerHuntContext(env: unknown): {
  env: unknown;
  getOrm: () => undefined;
  readSettingRaw: () => null;
} {
  return {
    env,
    getOrm: () => undefined,
    // No DO settings reader exists in the Worker: the broker
    // environment falls back to the deployment default
    // (resolveBrokerEnvironmentFromSettings), the correct default
    // for READS. A stored broker-environment setting is honoured
    // on the DO path only; the holdings read already degrades
    // gracefully (entries-only + coded reason) if anything about
    // the broker read fails, so this never fails a hunt.
    readSettingRaw: () => null,
  };
}

class HuntRunRoute extends OpenAPIRoute {
  schema = {
    tags: ["Opportunity Hunt"],
    summary: "Run the Opportunity Hunt synchronously",
    description:
      "Runs the hunt over the persisted technicals bars and returns the full result (setups per symbol/strategy, scanned/skipped counts, asOf). Sync-inline; an explicit async executionMode is refused (501) — async has no executor in this phase.",
    request: {
      body: {
        content: {
          "application/json": { schema: OpportunityHuntRunRequestSchema },
        },
      },
    },
    responses: {
      "200": {
        description: "The hunt result.",
        content: {
          "application/json": { schema: OpportunityHuntRunResponseSchema },
        },
      },
      "400": {
        description: "Malformed run request.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "401": {
        description: "No authenticated caller.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "500": {
        description: "The hunt failed (coded, e.g. opportunity_hunt_no_bars).",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "501": {
        description: "Async execution requested; no executor in this phase.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
    },
  };

  async handle(c: HuntAppContext): Promise<Response> {
    const caller = await resolveApiCaller(c.req.raw, c.env);
    if (!caller) {
      return huntError(
        "unauthenticated",
        "A user login is required to run the Opportunity Hunt.",
        401,
      );
    }
    // The holdings read keys off x-user-login — the same header the
    // /api/* fallthrough sets from the verified session for DO-forwarded
    // requests. This route is an explicit Worker route, so the fallthrough
    // never runs for it: the verified login must travel on a request the
    // holdings read can see. The incoming request's headers are immutable
    // in the Workers runtime — mutating them throws "Can't modify immutable
    // headers" (issue #7047 Part 2) — so stamp the login on a fresh request
    // built from the incoming request's URL, method, and headers, with NO
    // body: the clone is only ever read for its headers, and building it
    // without a body leaves the original request's body untouched for
    // validation. (A plain new Request(c.req.raw) would move the body off
    // the original in some runtimes, so validation would see no body.)
    const stamped = new Request(c.req.raw.url, {
      method: c.req.raw.method,
      headers: new Headers(c.req.raw.headers),
    });
    stamped.headers.set("x-user-login", caller.userLogin);
    const data = await this.getValidatedData<typeof this.schema>();
    const executionMode = data.body?.executionMode ?? "sync";
    if (executionMode === "async") {
      return huntError(
        "async_execution_unavailable",
        "Async Opportunity Hunt execution has no executor in this phase; run synchronously (executionMode \"sync\").",
        501,
      );
    }
    try {
      const now = new Date();
      const started = now.toISOString();
      const ctx = workerHuntContext(c.env);
      // Issue #6734 — the run record + the structured logs. The
      // logger is the codebase-wide seam (createObservabilitySink
      // never returns null — unbound it falls back to console, and
      // the logger never fails the caller); the recorder is the D1
      // recorder when AGENT_DB is bound, fail-closed otherwise (a
      // record-write failure fails the request rather than letting
      // a successful hunt vanish from the ledger — the #6102
      // fail-closed rule for blocking writes).
      const logger = createStructuredLogger(createObservabilitySink(c.env), {
        component: "opportunity-hunt",
        actorId: caller.userLogin,
      });
      const recorder = jobRunRecorderFromEnv(c.env);
      const { holdings, status: holdingsStatus } = await loadHuntHoldings(
        stamped,
        ctx,
      );
      try {
        const { result, bars } = await executeOpportunityHunt({
          now: () => now,
          trigger: "manual",
          loadCloses: () => loadHuntCloses(ctx.env, now),
          holdings,
          holdingsStatus,
          logger,
        });
        try {
          await recorder.recordRun({
            ...buildHuntRunRecordInput({
              result,
              bars,
              started,
              finished: new Date().toISOString(),
              triggeredBy: "manual",
              userId: caller.userLogin,
            }),
            system: "worker-api",
          });
        } catch (recordErr) {
          // The hunt succeeded; the record write failed. Fail
          // closed: the request fails with the named record error
          // rather than returning a success the ledger cannot
          // account for. This return stays inside the inner try so
          // the outer catch does not mislabel it a hunt failure.
          const recordMessage =
            recordErr instanceof Error ? recordErr.message : String(recordErr);
          return huntError(
            "opportunity_hunt_record_failed",
            `opportunity_hunt_record_failed: ${recordMessage}`,
            500,
          );
        }
        return Response.json({ ok: true, ...result });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const code = message.split(":")[0] || "opportunity_hunt_failed";
        // The hunt failed — the failure itself gets a record (the
        // record is what makes a failed run investigable after the
        // fact; the bars metadata rides the thrown error, so a
        // stale-bars failure still names what was stale). A
        // record-write failure here is logged, never masks the
        // original error.
        try {
          await recorder.recordRun({
            ...buildHuntRunRecordInput({
              result: null,
              bars:
                (err as { bars?: HuntBarsMeta }).bars ?? null,
              started,
              finished: new Date().toISOString(),
              triggeredBy: "manual",
              userId: caller.userLogin,
              error: message,
            }),
            system: "worker-api",
          });
        } catch (recordErr) {
          const recordMessage =
            recordErr instanceof Error ? recordErr.message : String(recordErr);
          logger.error(
            "opportunity_hunt.record_failed",
            { trigger: "manual", error: recordMessage },
            { errorCode: "opportunity_hunt_record_failed" },
          );
        }
        return huntError(code, message, 500);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = message.split(":")[0] || "opportunity_hunt_failed";
      return huntError(code, message, 500);
    }
  }
}

class HuntReportRoute extends OpenAPIRoute {
  schema = {
    tags: ["Opportunity Hunt"],
    summary: "Generate the hunt's downloadable report (PDF)",
    description:
      "Generates the hunt's report (PDF) from the panel's current result through the unified report pipeline. The result rides in the request body so the PDF renders the exact output the panel shows. The canonical row is written to D1 (agent_reports), never to the DO store.",
    request: {
      body: {
        content: {
          "application/json": { schema: OpportunityHuntReportRequestSchema },
        },
      },
    },
    responses: {
      "200": {
        description: "The report's storage key, generation id, and download URL.",
        content: {
          "application/json": { schema: OpportunityHuntReportResponseSchema },
        },
      },
      "400": {
        description: "Malformed hunt result.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "401": {
        description: "No authenticated caller.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "500": {
        description: "The report failed.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "502": {
        description: "The report could not be generated.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
    },
  };

  async handle(c: HuntAppContext): Promise<Response> {
    const caller = await resolveApiCaller(c.req.raw, c.env);
    if (!caller) {
      return huntError(
        "unauthenticated",
        "A user login is required to generate a hunt report.",
        401,
      );
    }
    const data = await this.getValidatedData<typeof this.schema>();
    const result = data.body?.result as OpportunityHuntResult | undefined;
    if (!result) {
      return huntError(
        "invalid_hunt_result",
        "The request body must carry a hunt result (OpportunityHuntResult).",
        400,
      );
    }
    try {
      const userLogin = caller.userLogin;
      const timestamp = result.asOf;
      const pipelineResult = await runReportPipeline(
        c.env as { REPORTS_BUCKET?: unknown; REPORT_ASSET_AGENT?: unknown },
        null as unknown as {
          put: (key: string, value: unknown) => Promise<void>;
          get: (key: string) => Promise<unknown>;
        },
        {
          type: "opportunity-hunt",
          trigger: "manual",
          result,
          userLogin,
          title: `Opportunity Hunt report — ${result.asOf.slice(0, 10)}`,
          summary: result.summary,
          timestamp,
        },
      );
      if (pipelineResult.pdfStatus !== "generated") {
        return huntError(
          "report_generation_failed",
          pipelineResult.pdfError || "The hunt report could not be generated.",
          502,
        );
      }
      const generationId = pipelineResult.generationId;
      // Issue #6731 — the canonical row moves to D1: the shared D1
      // writer (idempotent on generationId, never throws) replaces
      // the DO storeReportStage call. A missing canonical row never
      // fails a report that already generated.
      // SupraDoc (#7152): the one writer (storeReportAtGeneration)
      // replaces the retired R2-body spelling — both delegate to
      // the same D1 store; the row now carries the body inline
      // (≤200k chars, the shared cap) instead of an R2 pointer,
      // and reads resolve both shapes.
      const stored = await storeReportAtGeneration({
        runId: `opportunity-hunt:manual:${result.asOf}`,
        generationId,
        userLogin,
        title: `Opportunity Hunt report — ${result.asOf.slice(0, 10)}`,
        source: HUNT_REPORT_SOURCE,
        summary: result.summary,
        body: result,
        createdAt: new Date().toISOString(),
      }, c.env);
      void stored;
      return Response.json({
        ok: true,
        pdfKey: pipelineResult.pdfKey,
        generationId,
        reportUrl: `/api/opportunity-hunt/report.pdf?key=${encodeURIComponent(pipelineResult.pdfKey)}`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return huntError("opportunity_hunt_report_failed", message, 500);
    }
  }
}

class HuntReportPdfRoute extends OpenAPIRoute {
  schema = {
    tags: ["Opportunity Hunt"],
    summary: "Download a generated hunt report PDF",
    description:
      "Serves only hunt-namespaced keys, from the R2 report blob store.",
    request: {
      query: OpportunityHuntReportPdfQuerySchema,
    },
    responses: {
      "200": {
        description: "The hunt report PDF bytes.",
        content: {
          "application/pdf": {
            schema: { type: "string", format: "binary" } as const,
          },
        },
      },
      "400": {
        description: "Missing or out-of-namespace key.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "401": {
        description: "No authenticated caller.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "404": {
        description: "No hunt report found for this key.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
      "500": {
        description: "The download failed.",
        content: {
          "application/json": { schema: OpportunityHuntErrorSchema },
        },
      },
    },
  };

  async handle(c: HuntAppContext): Promise<Response> {
    const caller = await resolveApiCaller(c.req.raw, c.env);
    if (!caller) {
      return huntError(
        "unauthenticated",
        "A user login is required to download a hunt report.",
        401,
      );
    }
    const data = await this.getValidatedData<typeof this.schema>();
    const key = data.query?.key;
    if (!key) {
      return huntError("missing_key", "A report key is required.", 400);
    }
    if (!key.startsWith(OPPORTUNITY_HUNT_PDF_KEY_PREFIX)) {
      return huntError(
        "invalid_key",
        "This endpoint serves Opportunity Hunt reports only.",
        400,
      );
    }
    try {
      // Issue #6935 S1 (D30): serve the bytes from R2 directly via
      // getReportPdf with the R2-only meta shim — no
      // ReportAssetAgent DO stub. The PDF was stored in R2 by
      // putReportPdf, so the direct-R2 fallback serves it by key.
      // PDF bytes, keys and the download URL shape are unchanged.
      const pdf = await getReportPdf(
        c.env as { REPORTS_BUCKET?: R2Bucket },
        r2OnlyBlobMetaStorage as never,
        key,
      );
      if (!pdf) {
        return huntError(
          "report_not_found",
          "No Opportunity Hunt report found for this key.",
          404,
        );
      }
      return new Response(pdf.bytes as unknown as BodyInit, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
          "Content-Length": String(pdf.bytes.length),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return huntError(
        "opportunity_hunt_report_download_failed",
        message,
        500,
      );
    }
  }
}

const rawApp = new Hono<{ Bindings: Env }>();
rawApp.onError((err, c) => mapHuntError(err, c.req.path));
rawApp.notFound((c) =>
  c.json(
    {
      ok: false,
      code: "route_not_found",
      error: `No Opportunity Hunt route for ${c.req.path}.`,
    },
    404,
  ),
);

/**
 * The hunt app: chanfana fromHono, doc routes disabled (the worker's
 * own GET /openapi.json serves the merged spec), OpenAPI 3.0 (the
 * worker spec's version), validation errors passed through to the
 * app's onError so they keep the hunt surface's error shape.
 */
const huntApp = fromHono(rawApp, {
  openapi_url: null,
  docs_url: null,
  redoc_url: null,
  openapiVersion: "3",
  passthroughErrors: true,
});
huntApp.post("/api/opportunity-hunt/run", HuntRunRoute);
huntApp.post("/api/opportunity-hunt/report", HuntReportRoute);
huntApp.get("/api/opportunity-hunt/report.pdf", HuntReportPdfRoute);

/**
 * The Scalar docs page gate (issue #6732): the same caller
 * resolution as the hunt routes — a missing caller is 401 before
 * any docs work, and a non-GET method is 405 (the /api/docs
 * branch's order: auth first, then method). Scalar serves the
 * public spec only; it exposes no credential and changes no
 * authorization.
 */
async function huntDocsGate(
  c: HuntAppContext,
  next: Next,
): Promise<Response | void> {
  const caller = await resolveApiCaller(c.req.raw, c.env);
  if (!caller) {
    return huntError(
      "unauthenticated",
      "A user login is required to view the Opportunity Hunt API docs.",
      401,
    );
  }
  if (c.req.method !== "GET") {
    return huntError(
      "method_not_allowed",
      "The Opportunity Hunt API docs accept GET only.",
      405,
    );
  }
  await next();
}

/**
 * The Scalar docs page (issue #6732): one mount on the Hono app,
 * scoped to the hunt's routes — the page renders the hunt's
 * chanfana document inline (huntScalarDocument), so it documents
 * the hunt's routes and nothing else. The Worker mount claims the
 * path before the generic /api/* fallthrough, exactly like the
 * hunt's API routes; the platform-wide Swagger UI is retired by
 * #6801 (Scalar serves /api/docs now).
 *
 * The gate is registered with `use`, not on the GET route: Hono
 * matches path + method, so a POST to a GET-only route would hit
 * the app's notFound (404) before a route-level gate ever ran. The
 * path middleware runs for every method, so the gate answers 401 /
 * 405 itself and only GET reaches the Scalar handler.
 */
huntApp.use(HUNT_SCALAR_DOCS_PATH, huntDocsGate);
huntApp.get(
  HUNT_SCALAR_DOCS_PATH,
  Scalar({
    spec: { content: huntScalarDocument() },
    pageTitle: HUNT_SCALAR_TITLE,
  }),
);

/**
 * The Worker mount: claims the hunt paths before the generic /api/*
 * fallthrough to the DO (wired in src/server/routes/core.ts).
 * Returns null for non-hunt paths so the dispatch falls through.
 */
export async function handleHuntApiRoutes(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  if (!path.startsWith("/api/opportunity-hunt/")) return null;
  return huntApp.fetch(request, env);
}

export interface HuntOpenApiDocument {
  paths: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, unknown> };
}

/**
 * The chanfana-generated OpenAPI document for the hunt routes
 * (paths + component schemas), merged into the worker's own spec by
 * src/security/openapiSpec.ts (huntPaths). Cached: the document is
 * pure schema generation, identical on every call.
 */
export function huntOpenApiDocument(): HuntOpenApiDocument {
  if (!cachedDocument) {
    const doc = huntApp.schema as unknown as {
      paths?: Record<string, Record<string, unknown>>;
      components?: { schemas?: Record<string, unknown> };
    };
    cachedDocument = {
      paths: doc.paths ?? {},
      ...(doc.components?.schemas
        ? { components: { schemas: doc.components.schemas } }
        : {}),
    };
  }
  return cachedDocument;
}

/**
 * The Scalar document for the hunt's API (issue #6732): the chanfana
 * document slice 1 registers (huntOpenApiDocument) with the OpenAPI
 * version chanfana emits (3.0.3 — the same version as the worker's
 * merged spec) and a hunt-scoped info block. Hunt routes only — no
 * other route is documented here.
 */
export function huntScalarDocument(): Record<string, unknown> {
  const doc = huntOpenApiDocument();
  return {
    openapi: "3.0.3",
    info: { title: HUNT_SCALAR_TITLE, version: "1.0.0" },
    paths: doc.paths,
    ...(doc.components ? { components: doc.components } : {}),
  };
}
