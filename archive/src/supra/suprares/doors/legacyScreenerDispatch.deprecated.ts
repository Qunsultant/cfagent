/**
 * @deprecated Superseded by the generated SupraRes doors (src/supra/suprares/doors/screenerRoutes.ts) at /api/v2/screener/* — legacy paths retired, no aliases (#7949 merge reconciliation,
 * 2026-12-18). Archived path-mirrored per gitops §22; zero callers
 * in src at archive time; never imported, never built.
 */
/**
 * Issue #7838 — legacy screener paths onto the SupraRes service.
 *
 * The remaining handler callers (routeDispatch inside the DO,
 * brokerScreenerWorkerApi in the Worker) no longer invoke the
 * retired handler branches: they hand the legacy path here and
 * this adapter translates transport (method/path/query/body)
 * into the typed service input, with identity as the caller's
 * resolved userLogin parameter. The service itself never sees
 * a Request, path, or header.
 *
 * Legacy response shapes are preserved at this boundary
 * (/screener/latest's {count,runs,latest,historyLimit}); the
 * v2 doors answer the one {ok:true,result} envelope instead.
 */
import {
  ScreenerServiceError,
  type ScreenerService,
} from "../core/screenerService";

function errorResponse(err: unknown): Response {
  if (err instanceof ScreenerServiceError) {
    return Response.json(err.toBody(), { status: err.status });
  }
  const message = err instanceof Error ? err.message : String(err);
  return Response.json({ error: message }, { status: 500 });
}

function unauthenticated(): Response {
  return Response.json(
    { success: false, error: "An authenticated E*TRADE account is required." },
    { status: 401 },
  );
}

export async function handleLegacyScreenerServicePath(
  service: ScreenerService,
  request: Request,
  path: string,
  userLogin: string,
  historyLimit: number,
  options?: {
    screenUserLogin?: string;
    /** Which legacy family this delegation owns (dispatch order). */
    scope?: "presets" | "screen" | "reports";
  },
): Promise<Response | null> {
  const inScope = (family: "presets" | "screen" | "reports") =>
    !options?.scope || options.scope === family;
  const url = new URL(request.url);
  const query = Object.fromEntries(url.searchParams.entries());
  try {
    if (inScope("presets") && path.endsWith("/screener/presets") && request.method === "GET") {
      return Response.json(await service.presetsList({}, userLogin));
    }
    if (inScope("presets") && path.endsWith("/screener/presets") && request.method === "POST") {
      const body: unknown = await request.json().catch(() => undefined);
      if (body === undefined) {
        return Response.json(
          { error: "Request body must be valid JSON." },
          { status: 400 },
        );
      }
      return Response.json(
        await service.presetsCreate(body as Record<string, unknown>, userLogin),
        { status: 201 },
      );
    }
    if (inScope("presets") && path.includes("/screener/presets/") && request.method === "DELETE") {
      const id = decodeURIComponent(path.split("/screener/presets/")[1] ?? "");
      return Response.json(await service.presetsDelete({ id }, userLogin));
    }
    if (inScope("reports") && path.endsWith("/screener/latest") && request.method === "GET") {
      if (!userLogin) return unauthenticated();
      const runs = await service.history({}, userLogin);
      return Response.json({
        count: runs.length,
        runs,
        latest: runs[0] ?? null,
        historyLimit,
        timestamp: new Date().toISOString(),
      });
    }
    if (inScope("reports") && path.endsWith("/screener/report/regenerate") && request.method === "POST") {
      if (!userLogin) return unauthenticated();
      const outcome = await service.reportRegenerate({}, userLogin);
      return Response.json(outcome.body, { status: outcome.status });
    }
    const downloadFormat = !inScope("reports")
      ? null
      : path.endsWith("/screener/report.pdf")
      ? "pdf"
      : path.endsWith("/screener/report.xlsx")
        ? "xlsx"
        : path.endsWith("/screener/report.csv")
          ? "csv"
          : null;
    if (downloadFormat && request.method === "GET") {
      if (!userLogin) return unauthenticated();
      const download =
        downloadFormat === "pdf"
          ? await service.reportPdf({ key: query.key }, userLogin)
          : downloadFormat === "xlsx"
            ? await service.reportXlsx({ key: query.key }, userLogin)
            : await service.reportCsv({ key: query.key }, userLogin);
      return new Response(download.bytes as unknown as BodyInit, {
        headers: {
          "Content-Type": download.contentType,
          "Content-Disposition": `attachment; filename="${download.fileName}"`,
          "Content-Length": String(download.bytes.length),
        },
      });
    }
    if (
      inScope("screen") &&
      (path.endsWith("/market-data/screen") ||
        path.endsWith("/foss/screen") ||
        path.endsWith("/yfinance/screen")) &&
      (request.method === "POST" || request.method === "GET")
    ) {
      const screenLogin = options?.screenUserLogin ?? userLogin;
      if (request.method === "GET") {
        const outcome = await service.screenRead(query, screenLogin);
        return Response.json(outcome.body, { status: outcome.status });
      }
      const body: unknown = await request.json().catch(() => ({}));
      const outcome = await service.screenRun(
        { filters: (body ?? {}) as Record<string, unknown> },
        screenLogin,
      );
      return Response.json(outcome.body, { status: outcome.status });
    }
  } catch (err) {
    return errorResponse(err);
  }
  return null;
}

/** Deps the routeDispatch delegations pass (identity resolved there). */
export interface LegacyScreenerServiceRouteDeps {
  service: ScreenerService;
  identity: string;
  historyLimit: number;
  screenUserLogin?: string;
}

function scoped(
  scope: "presets" | "screen" | "reports",
  deps: LegacyScreenerServiceRouteDeps,
  request: Request,
  path: string,
): Promise<Response | null> {
  return handleLegacyScreenerServicePath(
    deps.service,
    request,
    path,
    deps.identity,
    deps.historyLimit,
    { scope, screenUserLogin: deps.screenUserLogin },
  );
}

/** Presets delegation at the retired handler's dispatch position. */
export async function handleScreenerPresetServiceRoutes(
  _execution: unknown,
  _universal: unknown,
  deps: LegacyScreenerServiceRouteDeps,
  request: Request,
  _url: URL,
  path: string,
  _sessionId: string,
): Promise<Response | null> {
  return scoped("presets", deps, request, path);
}

/** Market-data screen delegation at the retired branch's position. */
export async function handleMarketDataScreenServiceRoutes(
  _execution: unknown,
  _universal: unknown,
  deps: LegacyScreenerServiceRouteDeps,
  request: Request,
  _url: URL,
  path: string,
  _sessionId: string,
): Promise<Response | null> {
  return scoped("screen", deps, request, path);
}

/** Latest/report delegation at the retired branches' position. */
export async function handleScreenerReportServiceRoutes(
  _execution: unknown,
  _universal: unknown,
  deps: LegacyScreenerServiceRouteDeps,
  request: Request,
  _url: URL,
  path: string,
  _sessionId: string,
): Promise<Response | null> {
  return scoped("reports", deps, request, path);
}
