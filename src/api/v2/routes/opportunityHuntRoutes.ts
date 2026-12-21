/**
 * Modular `@hono/zod-openapi` Opportunity Hunt routes (#6731 / #7350).
 *
 * Replaces `chanfana` `OpenAPIRoute` classes with standard `createRoute`
 * definitions calling the existing shared domain services directly.
 */
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import type { Env } from "../../../types";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { loadHuntHoldings } from "../../../server/routes/handlers/opportunityHunt";
import {
  buildHuntRunRecordInput,
  executeOpportunityHunt,
  loadHuntCloses,
  type HuntBarsMeta,
  type OpportunityHuntResult,
} from "../../../services/opportunityHunt";
import { huntPlatformContextFor } from "@supra/res/doors";
import { jobRunRecorderFromEnv } from "../../../data/createJobRunRecordPorts";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { getReportPdf, r2OnlyBlobMetaStorage } from "../../../services/reportBlobStore";
import { runReportPipeline } from "../../../services/unifiedReportPipeline";
import { storeReportAtGeneration } from "../../../services/scheduledReports";
import {
  OpportunityHuntErrorSchema,
  OpportunityHuntReportPdfQuerySchema,
  OpportunityHuntReportRequestSchema,
  OpportunityHuntReportResponseSchema,
  OpportunityHuntRunRequestSchema,
  OpportunityHuntRunResponseSchema,
} from "../../opportunityHuntSchemas";

const OPPORTUNITY_HUNT_PDF_KEY_PREFIX = "report:pdf:opportunity-hunt:";
const HUNT_REPORT_SOURCE = "opportunity-hunt";

export type HuntCaller = NonNullable<Awaited<ReturnType<typeof resolveApiCaller>>>;

export type HuntHonoEnv = {
  Bindings: Env;
  Variables: {
    huntCaller?: HuntCaller;
  };
};

export const huntJsonError = (code: string, error: string, status: number): Response =>
  Response.json({ ok: false, code, error }, { status });

function workerHuntContext(env: unknown): {
  env: unknown;
  getOrm: () => undefined;
  readSettingRaw: () => null;
} {
  return {
    env,
    getOrm: () => undefined,
    readSettingRaw: () => null,
  };
}

/** Auth gate running before route validation so unauthenticated callers always get 401 first. */
export const requireHuntCallerMiddleware: MiddlewareHandler<HuntHonoEnv> = async (c, next) => {
  const caller = await resolveApiCaller(c.req.raw, c.env);
  if (!caller) {
    return huntJsonError(
      "unauthenticated",
      "A user login is required to access the Opportunity Hunt API.",
      401,
    );
  }
  c.set("huntCaller", caller);
  return next();
};

const huntRunRoute = createRoute({
  method: "post",
  path: "/api/opportunity-hunt/run",
  tags: ["Opportunity Hunt"],
  summary: "Run the Opportunity Hunt synchronously",
  description:
    "Runs the hunt over the persisted technicals bars and returns the full result (setups per symbol/strategy, scanned/skipped counts, asOf). Sync-inline; an explicit async executionMode is refused (501) — async has no executor in this phase.",
  request: {
    body: {
      required: false,
      content: {
        "application/json": { schema: OpportunityHuntRunRequestSchema as never },
      },
    },
  },
  responses: {
    200: {
      description: "The hunt result.",
      content: { "application/json": { schema: OpportunityHuntRunResponseSchema } },
    },
    400: {
      description: "Malformed run request.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    401: {
      description: "No authenticated caller.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    500: {
      description: "The hunt failed (coded, e.g. opportunity_hunt_no_bars).",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    501: {
      description: "Async execution requested; no executor in this phase.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
  },
});

const huntReportRoute = createRoute({
  method: "post",
  path: "/api/opportunity-hunt/report",
  tags: ["Opportunity Hunt"],
  summary: "Generate the hunt's downloadable report (PDF)",
  description:
    "Generates the hunt's report (PDF) from the panel's current result through the unified report pipeline. The result rides in the request body so the PDF renders the exact output the panel shows. The canonical row is written to D1 (agent_reports), never to the DO store.",
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: OpportunityHuntReportRequestSchema },
      },
    },
  },
  responses: {
    200: {
      description: "The report's storage key, generation id, and download URL.",
      content: { "application/json": { schema: OpportunityHuntReportResponseSchema } },
    },
    400: {
      description: "Malformed hunt result.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    401: {
      description: "No authenticated caller.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    500: {
      description: "The report failed.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    502: {
      description: "The report could not be generated.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
  },
});

const huntReportPdfRoute = createRoute({
  method: "get",
  path: "/api/opportunity-hunt/report.pdf",
  tags: ["Opportunity Hunt"],
  summary: "Download a generated hunt report PDF",
  description: "Serves only hunt-namespaced keys, from the R2 report blob store.",
  request: {
    query: OpportunityHuntReportPdfQuerySchema,
  },
  responses: {
    200: {
      description: "The hunt report PDF bytes.",
      content: { "application/pdf": { schema: { type: "string", format: "binary" } as never } },
    },
    400: {
      description: "Missing or out-of-namespace key.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    401: {
      description: "No authenticated caller.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    404: {
      description: "No hunt report found for this key.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
    500: {
      description: "The download failed.",
      content: { "application/json": { schema: OpportunityHuntErrorSchema } },
    },
  },
});

export function registerOpportunityHuntRoutes(app: OpenAPIHono<HuntHonoEnv>): void {
  // Register /run on OpenAPI spec + accept optional empty POST body gracefully.
  app.openAPIRegistry.registerPath(huntRunRoute);
  app.post("/api/opportunity-hunt/run", requireHuntCallerMiddleware, async (c) => {
    const caller = c.get("huntCaller")!;
    const stamped = new Request(c.req.raw.url, {
      method: c.req.raw.method,
      headers: new Headers(c.req.raw.headers),
    });
    stamped.headers.set("x-user-login", caller.userLogin);

    let rawBody: unknown;
    const rawText = await c.req.text();
    if (rawText.trim().length > 0) {
      try {
        rawBody = JSON.parse(rawText);
      } catch {
        return huntJsonError("invalid_request", "Request body must be valid JSON.", 400);
      }
    }
    const parsedBody = OpportunityHuntRunRequestSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return huntJsonError(
        "invalid_request",
        parsedBody.error.issues[0]?.message ?? "Invalid run request.",
        400,
      );
    }

    const executionMode = parsedBody.data?.executionMode ?? "sync";
    if (executionMode === "async") {
      return huntJsonError(
        "async_execution_unavailable",
        "Async Opportunity Hunt execution has no executor in this phase; run synchronously (executionMode \"sync\").",
        501,
      );
    }

    try {
      const now = new Date();
      const started = now.toISOString();
      const ctx = workerHuntContext(c.env);
      const logger = createStructuredLogger(createObservabilitySink(c.env), {
        component: "opportunity-hunt",
        actorId: caller.userLogin,
      });
      const recorder = jobRunRecorderFromEnv(c.env);
      // #7743: hunt consumes the one PlatformContext/catalogue
      // (SupraRes home); this route delegates only.
      const huntSelection = huntPlatformContextFor({ userLogin: caller.userLogin });
      const { holdings, status: holdingsStatus } = await loadHuntHoldings(stamped, ctx);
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
          const recordMessage =
            recordErr instanceof Error ? recordErr.message : String(recordErr);
          return huntJsonError(
            "opportunity_hunt_record_failed",
            `opportunity_hunt_record_failed: ${recordMessage}`,
            500,
          );
        }
        logger.info("opportunity_hunt.platform_context", {
          serviceId: huntSelection.platformContext.identity.serviceId,
          universeId: huntSelection.universeId,
          providerIds: huntSelection.platformContext.providers.map((x) => x.providerId),
        });
        return Response.json({ ok: true, ...result });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const code = message.split(":")[0] || "opportunity_hunt_failed";
        try {
          await recorder.recordRun({
            ...buildHuntRunRecordInput({
              result: null,
              bars: (err as { bars?: HuntBarsMeta }).bars ?? null,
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
        return huntJsonError(code, message, 500);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = message.split(":")[0] || "opportunity_hunt_failed";
      return huntJsonError(code, message, 500);
    }
  });

  app.use("/api/opportunity-hunt/report", requireHuntCallerMiddleware);
  app.openapi(huntReportRoute, async (c) => {
    const caller = c.get("huntCaller")!;
    const body = c.req.valid("json");
    const result = body.result as OpportunityHuntResult;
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
        return c.json(
          {
            ok: false as const,
            code: "report_generation_failed",
            error: pipelineResult.pdfError || "The hunt report could not be generated.",
          },
          502,
        );
      }
      const generationId = pipelineResult.generationId;
      await storeReportAtGeneration(
        {
          runId: `opportunity-hunt:manual:${result.asOf}`,
          generationId,
          userLogin,
          title: `Opportunity Hunt report — ${result.asOf.slice(0, 10)}`,
          source: HUNT_REPORT_SOURCE,
          summary: result.summary,
          body: result,
          createdAt: new Date().toISOString(),
        },
        c.env,
      );
      return c.json(
        {
          ok: true as const,
          pdfKey: pipelineResult.pdfKey,
          generationId,
          reportUrl: `/api/opportunity-hunt/report.pdf?key=${encodeURIComponent(pipelineResult.pdfKey)}`,
        },
        200,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return c.json(
        { ok: false as const, code: "opportunity_hunt_report_failed", error: message },
        500,
      );
    }
  });

  app.use("/api/opportunity-hunt/report.pdf", requireHuntCallerMiddleware);
  app.openapi(huntReportPdfRoute, async (c) => {
    const query = c.req.valid("query");
    const key = query.key;
    if (!key) {
      return c.json({ ok: false as const, code: "missing_key", error: "A report key is required." }, 400);
    }
    if (!key.startsWith(OPPORTUNITY_HUNT_PDF_KEY_PREFIX)) {
      return c.json(
        { ok: false as const, code: "invalid_key", error: "This endpoint serves Opportunity Hunt reports only." },
        400,
      );
    }
    try {
      const pdf = await getReportPdf(
        c.env as { REPORTS_BUCKET?: R2Bucket },
        r2OnlyBlobMetaStorage as never,
        key,
      );
      if (!pdf) {
        return c.json(
          { ok: false as const, code: "report_not_found", error: "No Opportunity Hunt report found for this key." },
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
      return c.json(
        { ok: false as const, code: "opportunity_hunt_report_download_failed", error: message },
        500,
      );
    }
  });
}
