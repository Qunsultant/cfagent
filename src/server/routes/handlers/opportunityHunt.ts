/**
 * Issue 6273 — Opportunity Hunt on-demand run (UX surface).
 *
 * POST /opportunity-hunt/run runs the hunt synchronously and returns the
 * full result (setups per symbol/strategy, scanned/skipped counts, asOf),
 * so the Equity Hub sub-tab can show the hunt's output instead of only
 * the one-line ledger descriptor the scheduled goal records.
 *
 * Reuse, not a new hunt: the run is `executeOpportunityHunt` over the
 * same persisted technicals bars the scheduled-agent handler reads
 * (same feed job, same stale rule, same named failures — a missing or
 * stale artifact fails as opportunity_hunt_no_bars, never an empty
 * "success"). The evaluator, the strategies, and the schedule are
 * untouched; this file only composes the existing loader blocks into a
 * run seam, exactly as the handler composes them. The loader wiring is
 * deliberately duplicated here rather than extracted: the handler is
 * frozen for this slice, so a shared loader is a follow-up, not part
 * of this change.
 *
 * Note: server.ts strips the /api prefix before forwarding, so the DO
 * sees /opportunity-hunt/run.
 *
 * Issue #6731 — DEPRECATED as a route (in place, never deleted): the
 * Worker Hono app (src/api/huntHonoApp.ts) serves the hunt API now,
 * and the Worker claims the hunt paths before the /api/* fallthrough,
 * so this handler no longer receives Worker traffic. It stays as the
 * frozen fallback for direct DO calls, and its loader helper
 * (loadHuntHoldings) stays the interim shared loader home — no new
 * features, refactoring only to migrate consumers off. Issue #6733
 * consolidated the bar loader into the one service
 * (loadHuntCloses, src/services/opportunityHunt.ts); this file
 * imports it rather than defining its own copy. The canonical row
 * this route wrote via storeReportStage (DO mas_reports) is retired:
 * the Worker report route writes the D1 row instead. See
 * docs/architecture/transition/deprecations.md (2026-11-29, #6731).
 */
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import { TradingPlatformRegistry, brokerSupports } from "../../../trading";
import { resolveTenantBroker } from "../../../services/tenantProviders";
import { isFeatureEnabled } from "../../../config/featureFlags";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  readBrokerEnvironmentStored,
  resolveBrokerEnvironmentFromSettings,
} from "./brokerEnvironment";
import type { SettingsReader } from "../../../data/settingsReadPorts";
import { BROKER_PANEL_CONTRACT_FLAG } from "./brokerReads";
import {
  buildHuntRunRecordInput,
  executeOpportunityHunt,
  loadHuntCloses,
  type HuntBarsMeta,
  type OpportunityHuntHoldingsStatus,
  type OpportunityHuntResult,
} from "../../../services/opportunityHunt";
import { jobRunRecorderFromEnv } from "../../../data/createJobRunRecordPorts";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { getReportPdf, r2OnlyBlobMetaStorage } from "../../../services/reportBlobStore";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/** The storage-key prefix for hunt report PDFs. The download route
 *  serves only keys with this prefix, so a hunt link can never
 *  read a screener/options/research blob (and vice versa). */
const OPPORTUNITY_HUNT_PDF_KEY_PREFIX = "report:pdf:opportunity-hunt:";

/**
 * Light shape check for a client-posted hunt result. The panel posts
 * the exact result its run returned, so the PDF renders the same
 * output the panel shows; a malformed body is refused (400) rather
 * than rendered into a report of invented data.
 */
function isOpportunityHuntResult(value: unknown): value is OpportunityHuntResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return (
    Array.isArray(r.setups) &&
    typeof r.scanned === "number" &&
    typeof r.skipped === "number" &&
    typeof r.asOf === "string" &&
    typeof r.summary === "string" &&
    !!r.holdingsStatus &&
    typeof r.holdingsStatus === "object" &&
    typeof (r.holdingsStatus as Record<string, unknown>).available === "boolean" &&
    !!r.seriesBySymbol &&
    typeof r.seriesBySymbol === "object"
  );
}

export interface OpportunityHuntRouteDeps {
  /** Worker env (AGENT_DB binds the feed dataset store). */
  env: unknown;
  /** Issue 6406 — the holdings read reuses the broker-reads blocks, so the route needs the same two. */
  getOrm: () => DatabaseORM | undefined;
  readSettingRaw: (key: string) => string | null | undefined;
  /** #7577 (f) — the D1 reader for the broker-environment key, supplied by the host. */
  readSettingRawD1?: SettingsReader;
}

/**
 * Issue 6406 — the tenant's holdings for the exit evaluation, from the
 * tenant's selected broker (never a named broker, never a silent fallback).
 *
 * This is the broker-reads route's own composition (`brokerReads.ts`),
 * reused verbatim: the `broker_panel_contract` flag gates the read, the
 * tenant's broker serves it, a broker without the positions capability is
 * refused by name, and a failed read is a coded reason. Any of those
 * states returns an empty holdings map with the reason attached — the
 * hunt then runs flat (entries only) and the panel states the reason,
 * instead of silently dropping exits or failing a working entry hunt.
 * Only long equity positions with a known cost basis feed the evaluator:
 * options and shorts are not the hunt's long-only universe, and an
 * unknown cost basis is not an entry price.
 */
export async function loadHuntHoldings(
  request: Request,
  deps: OpportunityHuntRouteDeps,
): Promise<{
  holdings: ReadonlyMap<string, number>;
  status: OpportunityHuntHoldingsStatus;
}> {
  const unavailable = (
    reason: string,
    broker?: string,
  ): {
    holdings: ReadonlyMap<string, number>;
    status: OpportunityHuntHoldingsStatus;
  } => ({
    holdings: new Map<string, number>(),
    status: {
      available: false,
      ...(broker ? { broker } : {}),
      reason,
    },
  });
  try {
    if (!(await isFeatureEnabled(deps.env as Env, BROKER_PANEL_CONTRACT_FLAG))) {
      return unavailable(
        "FEATURE_DISABLED: the broker positions read is disabled",
      );
    }
    const broker = await resolveTenantBroker(deps.env);
    if (!brokerSupports(broker, "positions")) {
      return unavailable(
        `provider_unsupported: ${broker} does not expose positions`,
        broker,
      );
    }
    const userLogin = request.headers.get("x-user-login") || "";
    // #7577 (f): the stored env comes from D1 when the host supplies the
    // D1 reader; the sync resolver is fed the awaited value.
    const storedEnv = await readBrokerEnvironmentStored(deps);
    const environment = resolveBrokerEnvironmentFromSettings(
      (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
      deps.env as Partial<Env>,
    );
    const platform = TradingPlatformRegistry.getPlatform(
      broker,
      deps.env as Env,
      deps.getOrm(),
      userLogin,
      environment,
    );
    if (typeof platform.getPositions !== "function") {
      return unavailable(
        `BROKER_CAPABILITY_NOT_IMPLEMENTED: ${broker} positions`,
        broker,
      );
    }
    const { positions } = await platform.getPositions();
    const holdings = new Map<string, number>();
    for (const position of positions ?? []) {
      if (position.securityType === "OPTN") continue;
      if (position.positionType === "SHORT") continue;
      if (position.costBasisKnown === false) continue;
      const entry = Number(position.pricePaid);
      if (!Number.isFinite(entry) || entry <= 0) continue;
      holdings.set(String(position.symbol).toUpperCase(), entry);
    }
    return { holdings, status: { available: true, broker } };
  } catch (err) {
    return unavailable(
      `BROKER_POSITIONS_FAILED: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * @deprecated Issue #6731 — superseded by the Worker Hono app
 * (src/api/huntHonoApp.ts). Frozen: no new features, no behavior
 * changes. The storeReportStage call below is the retired DO canonical
 * write (mas_reports); the Worker report route writes the D1 row
 * instead.
 */
export async function handleOpportunityHuntRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: OpportunityHuntRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  // Issue 6273: on-demand hunt run for the Equity Hub sub-tab.
  if (path.endsWith("/opportunity-hunt/run") && request.method === "POST") {
    // Issue #6734 — the frozen fallback still records its runs
    // (same shape as the Worker route): a direct DO call that
    // left no trace would break the "every hunt run writes one
    // ledger row" KPI the same way the Worker route did before
    // this slice. No behavior change to the hunt itself — the
    // record + logs are the only additions.
    const userLogin = request.headers.get("x-user-login") || undefined;
    // Issue #6734 — deps.env is unknown (the route seam carries
    // it untyped); the sink + recorder take the optional-key env
    // shape, so the cast names the keys they read, nothing more.
    const env = deps.env as {
      AGENT_DB?: unknown;
      IAAA_TENANT_ID?: unknown;
      PLATFORM_ID?: unknown;
      OBSERVABILITY?: unknown;
      OTEL_DESTINATION_ANALYTICS_ENGINE_ENABLED?: unknown;
      OTEL_DESTINATION_CONSOLE_ENABLED?: unknown;
    };
    const logger = createStructuredLogger(
      createObservabilitySink(env),
      {
        component: "opportunity-hunt",
        ...(userLogin ? { actorId: userLogin } : {}),
      },
    );
    const recorder = jobRunRecorderFromEnv(env);
    const started = new Date().toISOString();
    try {
      const now = new Date();
      // Issue 6406 — the tenant's holdings ride into the evaluation so exit
      // signals can fire; an unavailable holdings read degrades to entries
      // only with the reason attached, never a silent drop or a failed hunt.
      const { holdings, status: holdingsStatus } = await loadHuntHoldings(
        request,
        deps,
      );
      try {
        const { result, bars } = await executeOpportunityHunt({
          now: () => now,
          trigger: "manual",
          loadCloses: () => loadHuntCloses(deps.env, now),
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
              ...(userLogin !== undefined ? { userId: userLogin } : {}),
            }),
            system: "worker-api",
          });
        } catch (recordErr) {
          const recordMessage =
            recordErr instanceof Error ? recordErr.message : String(recordErr);
          return Response.json(
            {
              ok: false,
              code: "opportunity_hunt_record_failed",
              error: `opportunity_hunt_record_failed: ${recordMessage}`,
            },
            { status: 500 },
          );
        }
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
              ...(userLogin !== undefined ? { userId: userLogin } : {}),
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
        return Response.json({ ok: false, code, error: message }, { status: 500 });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = message.split(":")[0] || "opportunity_hunt_failed";
      return Response.json({ ok: false, code, error: message }, { status: 500 });
    }
  }

  // Issue 6403: generate the hunt's downloadable report (PDF) from
  // the panel's current result, through the unified report pipeline.
  // The result rides in the request body — the PDF renders the exact
  // result the panel shows, so the two cannot drift apart (a fresh
  // server-side re-run could differ if the bars moved). The pipeline
  // stores the PDF via the ReportAssetAgent; the canonical row is
  // written through the shared storeReportStage seam. A generation
  // failure is a 502 with the error, never a fabricated link.
  if (path.endsWith("/opportunity-hunt/report") && request.method === "POST") {
    try {
      const userLogin = request.headers.get("x-user-login") || "";
      if (!userLogin) {
        return Response.json(
          { ok: false, code: "unauthenticated", error: "A user login is required to generate a hunt report." },
          { status: 401 },
        );
      }
      const body = (await request.json().catch(() => null)) as { result?: unknown } | null;
      const result = body?.result;
      if (!isOpportunityHuntResult(result)) {
        return Response.json(
          { ok: false, code: "invalid_hunt_result", error: "The request body must carry a hunt result (OpportunityHuntResult)." },
          { status: 400 },
        );
      }
      const { runReportPipeline, storeReportStage } = await import(
        "../../../services/unifiedReportPipeline"
      );
      const timestamp = result.asOf;
      const pipelineResult = await runReportPipeline(
        deps.env as { REPORTS_BUCKET?: unknown; REPORT_ASSET_AGENT?: unknown },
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
        return Response.json(
          {
            ok: false,
            code: "report_generation_failed",
            error: pipelineResult.pdfError || "The hunt report could not be generated.",
          },
          { status: 502 },
        );
      }
      const generationId = pipelineResult.generationId;
      const stored = await storeReportStage(deps.getOrm() as never, {
        runId: `opportunity-hunt:manual:${result.asOf}`,
        generationId,
        title: `Opportunity Hunt report — ${result.asOf.slice(0, 10)}`,
        source: "opportunity-hunt",
        summary: result.summary,
        body: result,
        createdAt: new Date().toISOString(),
        userLogin,
      });
      void stored; // A missing canonical row never fails a report that already generated.
      return Response.json({
        ok: true,
        pdfKey: pipelineResult.pdfKey,
        generationId,
        reportUrl: `/api/opportunity-hunt/report.pdf?key=${encodeURIComponent(pipelineResult.pdfKey)}`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return Response.json({ ok: false, code: "opportunity_hunt_report_failed", error: message }, { status: 500 });
    }
  }

  // Issue 6403: download a generated hunt report PDF. Serves only
  // hunt-namespaced keys, from the R2 report blob store (#6935 S1).
  if (path.endsWith("/opportunity-hunt/report.pdf") && request.method === "GET") {
    try {
      const key = url.searchParams.get("key");
      if (!key) {
        return Response.json({ ok: false, code: "missing_key", error: "A report key is required." }, { status: 400 });
      }
      if (!key.startsWith(OPPORTUNITY_HUNT_PDF_KEY_PREFIX)) {
        return Response.json({ ok: false, code: "invalid_key", error: "This endpoint serves Opportunity Hunt reports only." }, { status: 400 });
      }
      const userLogin = request.headers.get("x-user-login") || "";
      if (!userLogin) {
        return Response.json({ ok: false, code: "unauthenticated", error: "A user login is required to download a hunt report." }, { status: 401 });
      }
      // Issue #6935 S1 (D31): serve the bytes from R2 directly via
      // getReportPdf with the R2-only meta shim — no
      // ReportAssetAgent DO stub. PDF bytes, keys and the download
      // URL shape are unchanged.
      const pdf = await getReportPdf(
        deps.env as { REPORTS_BUCKET?: R2Bucket },
        r2OnlyBlobMetaStorage as never,
        key,
      );
      if (!pdf) {
        return Response.json({ ok: false, code: "report_not_found", error: "No Opportunity Hunt report found for this key." }, { status: 404 });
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
      return Response.json({ ok: false, code: "opportunity_hunt_report_download_failed", error: message }, { status: 500 });
    }
  }

  return null;
}
