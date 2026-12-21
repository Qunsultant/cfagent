/**
 * @deprecated Superseded by the SupraRes screener service (src/supra/suprares/core/screenerService.ts reportDownload/reportRegenerate) behind the generated doors in screenerRoutes.ts (#7949 merge reconciliation,
 * 2026-12-18). Archived path-mirrored per gitops §22; zero callers
 * in src at archive time; never imported, never built.
 */
/**
 * Issue #7949 — screener report doors (SupraRes capability home).
 *
 * The report download + regenerate handler logic moved here from
 * the legacy screenerResearch handler module: the door binds
 * directly to these functions, bindings arrive only through the
 * SupraRes store port, and no Durable Object is in the path.
 * Downloads serve from R2 by the storage key the D1 canonical
 * row carries (#7131). Regeneration answers 501 with a named
 * reason: the DO report pipeline is retired and no workflow
 * regeneration exists yet (the Worker-door behaviour, preserved).
 */
import { screenerRunResultFromReportBody } from "../../../services/runSummaries";
import { resolveCanonicalReportBody } from "../../../services/scheduledReports";
import { projectedReportHit } from "../../../services/runLedgerReads";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { getScreenerConfig } from "../../../trading";
import { createAuditReportAdapter } from "../../../data/createAuditReportPorts";
import { createBlobStore, type BlobStoreEnv } from "../../../services/blobStoreR2Adapter";
import { r2KeyForStorageKey } from "../../../services/reportBlobStore";
import type { ScreenerStorePort } from "../ports/screenerStorePort";
import { BusinessError } from "../../../outcomes/outcomeAspects";

interface D1ScreenRun {
  timestamp: string;
  pdfKey?: string;
  reportUrl?: string;
  pdfStatus?: "generated" | "failed" | "skipped";
  pdfError?: string;
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed" | "skipped";
  xlsxError?: string;
  /** Issue #1346 — the CSV key (not rendered by the Stock Hub; the report.csv route reads it). */
  csvKey?: string;
  trigger?: "manual" | "scheduled";
  universe?: string;
  sector: string;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  partial?: {
    quotedCount: number;
    requestedCount: number;
    failedSymbols: string[];
    failureReasons: Record<string, number>;
  };
  opportunities: Array<{
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
  }>;
  allStocks?: Array<{
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
    rsi14: number | null;
    source: string;
  }>;
  error?: string;
}

/**
 * Issue #7146 — resolve one D1 canonical row's body. Pointer rows
 * (body "" + bodyR2Key, the storeReportAtGenerationWithR2 shape)
 * resolve from R2 through the one access point (the same pattern
 * runLedgerReads uses for the Runs list); inline rows use their
 * stored body. A missing/unreadable body resolves to "" so the
 * caller skips the row, never a fabricated run.
 */
async function resolveScreenerRowBody(
  env: Record<string, any>,
  row: import("../../../data/auditReportPorts").CanonicalReportRow,
): Promise<string> {
  if (!row.bodyR2Key) return row.body;
  try {
    return (
      (await resolveCanonicalReportBody(
        env as { REPORTS_BUCKET?: R2Bucket },
        projectedReportHit(row),
      )) ?? ""
    );
  } catch {
    return "";
  }
}

/**
 * Issue #7146 — map one D1 canonical PARENT screener row (the
 * JobPipelineWorkflow collation body) to the Stock Hub's run shape.
 * The parent body carries no `timestamp` (createdAt is a store
 * parameter, not a body field), so the run's timestamp is the row's
 * createdAtMs; the universe/totalScanned/opportunityCount/format
 * keys ride the parent body. Returns null when the body is not a
 * parent collation (no parentJobId). Opportunities ride the child
 * rows and are merged by the caller (see latestScreenerRunsFromD1).
 */
function screenRunFromParentReportRow(
  row: import("../../../data/auditReportPorts").CanonicalReportRow,
  body: string,
): D1ScreenRun | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const b = parsed as Record<string, unknown>;
  if (typeof b.parentJobId !== "string" || !b.parentJobId) return null;
  const timestamp = new Date(row.createdAtMs).toISOString();
  const universe =
    typeof b.universe === "string" && b.universe ? b.universe : undefined;
  const totalScanned = typeof b.totalScanned === "number" ? b.totalScanned : 0;
  const opportunityCount =
    typeof b.opportunityCount === "number" ? b.opportunityCount : 0;
  const pdfKey =
    typeof b.pdfKey === "string" && b.pdfKey ? b.pdfKey : undefined;
  const xlsxKey =
    typeof b.xlsxKey === "string" && b.xlsxKey ? b.xlsxKey : undefined;
  const csvKey =
    typeof b.csvKey === "string" && b.csvKey ? b.csvKey : undefined;
  const trigger =
    b.trigger === "manual" || b.trigger === "scheduled" ? b.trigger : undefined;
  const success = b.success === true;
  const pdfStatus: D1ScreenRun["pdfStatus"] = pdfKey
    ? "generated"
    : typeof b.pdfStatus === "string" &&
        (b.pdfStatus === "generated" || b.pdfStatus === "failed" || b.pdfStatus === "skipped")
      ? b.pdfStatus
      : success
        ? "skipped"
        : "failed";
  const xlsxStatus: D1ScreenRun["xlsxStatus"] = xlsxKey
    ? "generated"
    : typeof b.xlsxStatus === "string" &&
        (b.xlsxStatus === "generated" || b.xlsxStatus === "failed" || b.xlsxStatus === "skipped")
      ? b.xlsxStatus
      : success
        ? "skipped"
        : "failed";
  return {
    timestamp,
    ...(pdfKey
      ? {
          pdfKey,
          reportUrl: `/api/v2/screener/reports.pdf?key=${encodeURIComponent(pdfKey)}`,
        }
      : {}),
    pdfStatus,
    ...(typeof b.pdfError === "string" && b.pdfError ? { pdfError: b.pdfError } : {}),
    ...(xlsxKey ? { xlsxKey } : {}),
    xlsxStatus,
    ...(typeof b.xlsxError === "string" && b.xlsxError ? { xlsxError: b.xlsxError } : {}),
    ...(csvKey ? { csvKey } : {}),
    ...(trigger ? { trigger } : {}),
    ...(universe ? { universe } : {}),
    sector: "ALL",
    success,
    totalScanned,
    matchedCount: opportunityCount,
    opportunities: [],
    ...(typeof b.error === "string" && b.error ? { error: b.error } : {}),
  };
}

/**
 * Issue #7146 — the child shard opportunities for one parent run.
 * The parent body names its child report ids; each child row's body
 * is a per-shard ScreenerRunResult carrying the opportunities array.
 * A child that cannot be read or parsed contributes nothing — the
 * parent still appears with its counts.
 */
async function childOpportunitiesForParent(
  env: Record<string, any>,
  adapter: NonNullable<ReturnType<typeof createAuditReportAdapter>>,
  tenantId: string,
  parentBody: string,
): Promise<D1ScreenRun["opportunities"]> {
  let childReportIds: string[] = [];
  try {
    const parsed = JSON.parse(parentBody) as { childReportIds?: unknown };
    if (Array.isArray(parsed.childReportIds)) {
      childReportIds = parsed.childReportIds.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      );
    }
  } catch {
    return [];
  }
  const opportunities: D1ScreenRun["opportunities"] = [];
  for (const reportId of childReportIds) {
    try {
      const child = await adapter.latestReport(tenantId, reportId);
      if (!child) continue;
      const body = await resolveScreenerRowBody(env, child);
      const result = screenerRunResultFromReportBody(body);
      if (!result || !Array.isArray(result.opportunities)) continue;
      for (const o of result.opportunities) {
        opportunities.push({
          symbol: typeof o.symbol === "string" ? o.symbol : "",
          companyName: typeof o.companyName === "string" ? o.companyName : "",
          signal: typeof o.signal === "string" ? o.signal : "",
          momentumScore: typeof o.momentumScore === "number" ? o.momentumScore : 0,
          lastPrice: typeof o.lastPrice === "number" ? o.lastPrice : 0,
          changePercent: typeof o.changePercent === "number" ? o.changePercent : 0,
        });
      }
    } catch {
      // One unreadable child never hides the parent run.
      continue;
    }
  }
  return opportunities;
}

/**
 * Issue #7131 — map one D1 canonical screener row to the Stock Hub's
 * run shape. Returns null when the row's body is not a screener
 * result (the row is skipped, never a fabricated run). The run id is
 * the canonical `screener:<timestamp>` (see runSummaries.ts).
 * Issue #7146 — `body` is the RESOLVED body (R2 pointers resolved
 * by the caller); it defaults to the row's stored body.
 */
function screenRunFromReportRow(
  row: import("../../../data/auditReportPorts").CanonicalReportRow,
  body: string = row.body,
): D1ScreenRun | null {
  const parsed = screenerRunResultFromReportBody(body);
  if (!parsed) return null;
  const success = parsed.success === true;
  const pdfKey =
    typeof parsed.pdfKey === "string" && parsed.pdfKey ? parsed.pdfKey : undefined;
  const xlsxKey =
    typeof parsed.xlsxKey === "string" && parsed.xlsxKey ? parsed.xlsxKey : undefined;
  const csvKey =
    typeof parsed.csvKey === "string" && parsed.csvKey ? parsed.csvKey : undefined;
  const trigger =
    parsed.trigger === "manual" || parsed.trigger === "scheduled" ? parsed.trigger : undefined;
  const opportunities = Array.isArray(parsed.opportunities)
    ? parsed.opportunities.map((o) => ({
        symbol: typeof o.symbol === "string" ? o.symbol : "",
        companyName: typeof o.companyName === "string" ? o.companyName : "",
        signal: typeof o.signal === "string" ? o.signal : "",
        momentumScore: typeof o.momentumScore === "number" ? o.momentumScore : 0,
        lastPrice: typeof o.lastPrice === "number" ? o.lastPrice : 0,
        changePercent: typeof o.changePercent === "number" ? o.changePercent : 0,
      }))
    : [];
  const allStocks = Array.isArray(parsed.allStocks)
    ? parsed.allStocks.map((s) => ({
        symbol: typeof s.symbol === "string" ? s.symbol : "",
        companyName: typeof s.companyName === "string" ? s.companyName : "",
        signal: typeof s.signal === "string" ? s.signal : "",
        momentumScore: typeof s.momentumScore === "number" ? s.momentumScore : 0,
        lastPrice: typeof s.lastPrice === "number" ? s.lastPrice : 0,
        changePercent: typeof s.changePercent === "number" ? s.changePercent : 0,
        rsi14: typeof s.rsi14 === "number" ? s.rsi14 : null,
        source: typeof s.source === "string" ? s.source : "",
      }))
    : undefined;
  return {
    timestamp: parsed.timestamp,
    ...(pdfKey ? { pdfKey } : {}),
    ...(pdfKey
      ? { reportUrl: `/api/v2/screener/reports.pdf?key=${encodeURIComponent(pdfKey)}` }
      : {}),
    pdfStatus: pdfKey ? "generated" : parsed.pdfStatus ?? (success ? "skipped" : "failed"),
    ...(parsed.pdfError ? { pdfError: parsed.pdfError } : {}),
    ...(xlsxKey ? { xlsxKey } : {}),
    xlsxStatus: xlsxKey ? "generated" : parsed.xlsxStatus ?? (success ? "skipped" : "failed"),
    ...(parsed.xlsxError ? { xlsxError: parsed.xlsxError } : {}),
    ...(csvKey ? { csvKey } : {}),
    ...(trigger ? { trigger } : {}),
    ...(typeof parsed.universe === "string" && parsed.universe ? { universe: parsed.universe } : {}),
    sector: typeof parsed.sector === "string" && parsed.sector ? parsed.sector : "ALL",
    success,
    totalScanned: typeof parsed.totalScanned === "number" ? parsed.totalScanned : 0,
    matchedCount: typeof parsed.matchedCount === "number" ? parsed.matchedCount : 0,
    ...(parsed.partial ? { partial: parsed.partial } : {}),
    opportunities,
    ...(allStocks ? { allStocks } : {}),
    ...(typeof parsed.error === "string" && parsed.error ? { error: parsed.error } : {}),
  };
}

/**
 * Issue #7131 — the latest screener runs from the D1 canonical rows
 * (source "screener", the SupraRec D1 ledger), newest first. An
 * unbound AGENT_DB is a coded 503 (the ledger is unavailable), never
 * a TypeError 500 and never a silent empty history.
 */
async function latestScreenerRunsFromD1(
  env: Record<string, any>,
  userLogin: string,
): Promise<D1ScreenRun[]> {
  const adapter = createAuditReportAdapter(env as unknown as { AGENT_DB?: unknown });
  if (!adapter) {
    throw new BusinessError("FAILURE_SCREENER_LEDGER_UNAVAILABLE", {
      reason: "AGENT_DB is not bound",
    });
  }
  const tenantId = resolveIaaaTenant(env as { IAAA_TENANT_ID?: string } | null | undefined);
  const historyLimit = getScreenerConfig(env).acquisition.historyLimit;
  // Issue #7146 — fetch wider than the 20-run window: parent rows
  // and their child shard rows share the source, so 20 rows may hold
  // fewer than 20 runs. Bodies resolve from R2 where they are
  // pointers (see resolveScreenerRowBody); a row whose body cannot
  // be resolved or parsed is skipped, never a fabricated run.
  const rows = await adapter.listReports(tenantId, {
    userLogin,
    limit: 40,
    source: "screener",
  });
  const resolved = await Promise.all(
    rows.map(async (row) => ({ row, body: await resolveScreenerRowBody(env, row) })),
  );
  // Partition: parent collation rows are runs; per-shard result rows
  // are either a run's children (referenced by a parent's
  // childReportIds) or standalone runs (old DO runs, never a child).
  const childIds = new Set<string>();
  const parents: Array<{
    row: (typeof resolved)[number]["row"];
    body: string;
    run: D1ScreenRun;
  }> = [];
  const standalone: Array<{ row: (typeof resolved)[number]["row"]; body: string }> = [];
  for (const item of resolved) {
    const parentRun = screenRunFromParentReportRow(item.row, item.body);
    if (parentRun) {
      parents.push({ row: item.row, body: item.body, run: parentRun });
      try {
        const parsedBody = JSON.parse(item.body) as { childReportIds?: unknown };
        if (Array.isArray(parsedBody.childReportIds)) {
          for (const id of parsedBody.childReportIds) {
            if (typeof id === "string" && id) childIds.add(id);
          }
        }
      } catch {
        // No child linkage on this parent; its opportunities stay empty.
      }
      continue;
    }
    if (screenerRunResultFromReportBody(item.body)) standalone.push(item);
  }
  const runs: Array<{ run: D1ScreenRun; atMs: number }> = [];
  for (const parent of parents) {
    const opportunities = await childOpportunitiesForParent(
      env,
      adapter,
      tenantId,
      parent.body,
    );
    parent.run.opportunities = opportunities;
    if (opportunities.length > parent.run.matchedCount) {
      parent.run.matchedCount = opportunities.length;
    }
    runs.push({ run: parent.run, atMs: parent.row.createdAtMs });
  }
  for (const item of standalone) {
    // A result row referenced by a parent is a shard, not a run.
    if (childIds.has(item.row.reportId)) continue;
    const run = screenRunFromReportRow(item.row, item.body);
    if (run) runs.push({ run, atMs: item.row.createdAtMs });
  }
  // Newest first, within the configured Stock Hub history window.
  runs.sort((a, b) => b.atMs - a.atMs);
  return runs.slice(0, historyLimit).map((entry) => entry.run);
}

/**
 * Issue #7131 — read one report blob (PDF/XLSX) from R2 by its
 * storage key (the pdfKey/xlsxKey the canonical body carries).
 * Returns null when R2 is unbound or the key is not stored — never
 * the DO blob store.
 */
async function reportBlobFromR2(
  env: Record<string, any>,
  key: string,
  fallbackExt: "pdf" | "xlsx" | "csv",
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  const store = createBlobStore(env as unknown as BlobStoreEnv);
  if (!store) return null;
  const obj = await store.get(r2KeyForStorageKey(key)).catch(() => null);
  if (!obj) return null;
  const fileName =
    obj.customMetadata?.fileName || `${key.split(":").pop() || "report"}.${fallbackExt}`;
  return { bytes: obj.bytes, fileName };
}


const REPORT_FORMATS = {
  pdf: { contentType: "application/pdf", keyField: "pdfKey", label: "screener report" },
  xlsx: {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    keyField: "xlsxKey",
    label: "screener XLSX report",
  },
  csv: { contentType: "text/csv", keyField: "csvKey", label: "screener CSV report" },
} as const;

export type ScreenerReportFormat = keyof typeof REPORT_FORMATS;

/** Download one screener report representation (pdf/xlsx/csv). */
export async function downloadScreenerReport(
  format: ScreenerReportFormat,
  store: ScreenerStorePort,
  userLogin: string,
  url: URL,
): Promise<Response> {
  const spec = REPORT_FORMATS[format];
  try {
    let key = url.searchParams.get("key") ?? undefined;
    if (!key) {
      const runs = await latestScreenerRunsFromD1(store.env, userLogin);
      key = runs[0]?.[spec.keyField];
    }
    const blob = key ? await reportBlobFromR2(store.env, key, format) : null;
    if (!blob) {
      return Response.json(
        { error: `No ${spec.label} available yet` },
        { status: 404 },
      );
    }
    return new Response(blob.bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": spec.contentType,
        "Content-Disposition": `attachment; filename="${blob.fileName}"`,
        "Content-Length": String(blob.bytes.length),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : undefined;
    return Response.json(
      { error: message || `Failed to load ${format.toUpperCase()} report` },
      { status: 500 },
    );
  }
}

/** Regenerate the latest run's report (named 501 until workflow regeneration exists). */
export async function regenerateScreenerReport(): Promise<Response> {
  return Response.json(
    {
      error:
        "Report regeneration is unavailable: the DO report pipeline is retired and no workflow regeneration exists yet.",
    },
    { status: 501 },
  );
}
