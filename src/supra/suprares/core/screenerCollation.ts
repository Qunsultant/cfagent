/**
 * Issue #7838 — the ONE screener run read (#7146 parent/child
 * collation), extracted whole from screenerResearch.ts into the
 * SupraRes service home. latest and history both answer from
 * this collation; no second latest/history read exists.
 *
 * Parent collation rows (JobPipelineWorkflow bodies naming
 * childReportIds) are runs whose opportunities merge from their
 * child shard rows; standalone result rows are runs unless a
 * parent references them as shards. Bodies resolve from R2 where
 * they are pointers; an unreadable row is skipped, never
 * fabricated.
 */
import { createAuditReportAdapter } from "../../../data/createAuditReportPorts";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { screenerRunResultFromReportBody } from "../../../services/runSummaries";
import { resolveCanonicalReportBody } from "../../../services/scheduledReports";
import { projectedReportHit } from "../../../services/runLedgerReads";
import { createBlobStore, type BlobStoreEnv } from "../../../services/blobStoreR2Adapter";
import { r2KeyForStorageKey } from "@supra/doc/storage";
import { resolveStockReportFormatStatus, type StockReportFormatStatus } from "@supra/doc/client";
import { readOptionsRuns } from "./optionsRunHistory";
import { getScreenerConfig } from "../../../trading";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "suprares/screenerCollation",
});

/**
 * Issue #7131 — the Equity Hub's run shape, as the D1 canonical rows
 * carry it. Mirrors the client's ScreenRun (src/client/EquityHub.tsx):
 * the response is JSON, so the shape is declared here, not imported
 * from the client. A field the stored body never carried stays
 * absent (never invented); the client renders the absence.
 */
export interface D1ScreenRun {
  timestamp: string;
  pdfKey?: string;
  reportUrl?: string;
  pdfStatus?: "generated" | "failed" | "skipped";
  pdfError?: string;
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed" | "skipped";
  xlsxError?: string;
  /** Issue #1346 — the CSV key (not rendered by the Equity Hub; the report.csv route reads it). */
  csvKey?: string;
  csvStatus?: StockReportFormatStatus;
  csvError?: string;
  /** Issue #8033 — which InvHub screen kind produced this run. */
  kind?: RunHistoryKind;
  /** Options run fields preserved for existing consumers. */
  symbols?: string[];
  thesis?: string;
  summary?: string;
  withTrades?: number;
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
    [key: string]: unknown;
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
  }>;
  allStocks?: Array<{
    [key: string]: unknown;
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

/** Issue #8033 — the InvHub screen kinds sharing this collation. */
export type RunHistoryKind = "stock" | "options" | "goal";

/** Canonical ledger sources per kind (SupraRec rows). */
export const RUN_HISTORY_SOURCES: Record<RunHistoryKind, string[]> = {
  stock: ["screener"],
  goal: ["goal_screen"],
  options: ["options_scanner", "options_strategy"],
};

/**
 * Issue #8033 — honest artifact status through the ONE SupraDoc
 * status vocabulary (`resolveStockReportFormatStatus`, consumed
 * via @supra/doc/client; SupraDoc owns the vocabulary — no
 * SupraRes copy). "generated" only with a stored key: a recorded
 * "generated" without a key is the #7146 named failure ("failed"
 * + ARTIFACT_KEY_MISSING at the mapper), never generated/missing.
 */
function honestStatus(
  key: string | undefined,
  recorded: unknown,
  success: boolean,
): StockReportFormatStatus {
  if (key) return "generated";
  if (recorded === "generated") return "failed";
  return resolveStockReportFormatStatus({
    key: null,
    status: typeof recorded === "string" ? recorded : null,
    runFailed: !success,
  });
}

/**
 * PDF/XLSX on D1ScreenRun keep the run-result vocabulary
 * (generated/failed/skipped): the shared resolver's
 * missing/never-attempted read as skipped on a successful run
 * (preserving the stock parent/standalone defaults), failed
 * otherwise. Same mapping runSummaries applies.
 */
function honestRunStatus(
  key: string | undefined,
  recorded: unknown,
  success: boolean,
): D1ScreenRun["pdfStatus"] {
  const resolved = honestStatus(key, recorded, success);
  return resolved === "missing" || resolved === "never-attempted"
    ? success
      ? "skipped"
      : "failed"
    : resolved;
}

/** Named error for a recorded "generated" with no stored key (#7146). */
function artifactKeyMissingError(
  format: "pdf" | "xlsx" | "csv",
  key: string | undefined,
  recorded: unknown,
  recordedError: unknown,
): string | undefined {
  if (typeof recordedError === "string" && recordedError) return recordedError;
  return !key && recorded === "generated"
    ? `ARTIFACT_KEY_MISSING: the ${format} artifact has no stored artifact key.`
    : undefined;
}

/**
 * Issue #7146 — resolve one D1 canonical row's body. Pointer rows
 * (body "" + bodyR2Key, the storeReportAtGenerationWithR2 shape)
 * resolve from R2 through the one access point (the same pattern
 * runLedgerReads uses for the Runs list); inline rows use their
 * stored body. A missing/unreadable body resolves to "" so the
 * caller skips the row, never a fabricated run.
 */
async function screenerRowBody(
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
 * JobPipelineWorkflow collation body) to the Equity Hub's run shape.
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
  const universe = typeof b.universe === "string" && b.universe ? b.universe : undefined;
  const totalScanned = typeof b.totalScanned === "number" ? b.totalScanned : 0;
  const opportunityCount = typeof b.opportunityCount === "number" ? b.opportunityCount : 0;
  const pdfKey = typeof b.pdfKey === "string" && b.pdfKey ? b.pdfKey : undefined;
  const xlsxKey = typeof b.xlsxKey === "string" && b.xlsxKey ? b.xlsxKey : undefined;
  const csvKey = typeof b.csvKey === "string" && b.csvKey ? b.csvKey : undefined;
  const trigger = b.trigger === "manual" || b.trigger === "scheduled" ? b.trigger : undefined;
  const success = b.success === true;
  // #7146/#8033 artifact honesty via the SupraDoc vocabulary:
  // "generated" only with a stored key, for every kind/format.
  const pdfStatus = honestRunStatus(pdfKey, b.pdfStatus, success);
  const xlsxStatus = honestRunStatus(xlsxKey, b.xlsxStatus, success);
  const csvStatus = honestStatus(csvKey, b.csvStatus, success);
  const pdfError = artifactKeyMissingError("pdf", pdfKey, b.pdfStatus, b.pdfError);
  const xlsxError = artifactKeyMissingError("xlsx", xlsxKey, b.xlsxStatus, b.xlsxError);
  const csvError = artifactKeyMissingError("csv", csvKey, b.csvStatus, b.csvError);
  return {
    timestamp,
    ...(pdfKey
      ? {
          pdfKey,
          reportUrl: `/api/v2/screener/reports.pdf?key=${encodeURIComponent(pdfKey)}`,
        }
      : {}),
    pdfStatus,
    ...(pdfError ? { pdfError } : {}),
    ...(xlsxKey ? { xlsxKey } : {}),
    xlsxStatus,
    ...(xlsxError ? { xlsxError } : {}),
    ...(csvKey ? { csvKey } : {}),
    csvStatus,
    ...(csvError ? { csvError } : {}),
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
export interface ChildRunRows {
  opportunities: D1ScreenRun["opportunities"];
  allStocks: NonNullable<D1ScreenRun["allStocks"]>;
}

async function childOpportunitiesForParent(
  env: Record<string, any>,
  adapter: NonNullable<ReturnType<typeof createAuditReportAdapter>>,
  tenantId: string,
  parentBody: string,
): Promise<ChildRunRows> {
  let childReportIds: string[] = [];
  try {
    const parsed = JSON.parse(parentBody) as { childReportIds?: unknown };
    if (Array.isArray(parsed.childReportIds)) {
      childReportIds = parsed.childReportIds.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      );
    }
  } catch {
    return { opportunities: [], allStocks: [] };
  }
  const opportunities: D1ScreenRun["opportunities"] = [];
  const allStocks: NonNullable<D1ScreenRun["allStocks"]> = [];
  for (const reportId of childReportIds) {
    try {
      const child = await adapter.latestReport(tenantId, reportId);
      if (!child) continue;
      const body = await screenerRowBody(env, child);
      const result = screenerRunResultFromReportBody(body);
      if (!result) {
        // Never silent: an unparseable child body (e.g. legacy
        // truncated JSON) drops every evaluated row it carried.
        structuredLog.error("screenerCollation.child_body_unparseable", {
          message: `[FAILURE_SCREEN_CHILD_BODY_UNPARSEABLE] Child report ${reportId} body (${body.length} chars) did not parse as a screener run result; its evaluated rows cannot render.`,
          reportId,
          bodyChars: body.length,
        });
        continue;
      }
      // Lossless (#9096 live defect): every evaluated symbol with
      // ranking/scoring/criteria/patterns/signals/indicators/
      // strategies rides through verbatim; only the typed core
      // fields are normalized. Stripping to six fields is what
      // made scanned 101 / matched 5 render with no results.
      for (const o of Array.isArray(result.opportunities) ? result.opportunities : []) {
        opportunities.push({
          ...(o as unknown as Record<string, unknown>),
          symbol: typeof o.symbol === "string" ? o.symbol : "",
          companyName: typeof o.companyName === "string" ? o.companyName : "",
          signal: typeof o.signal === "string" ? o.signal : "",
          momentumScore: typeof o.momentumScore === "number" ? o.momentumScore : 0,
          lastPrice: typeof o.lastPrice === "number" ? o.lastPrice : 0,
          changePercent: typeof o.changePercent === "number" ? o.changePercent : 0,
        });
      }
      for (const st of Array.isArray(result.allStocks) ? result.allStocks : []) {
        allStocks.push({
          ...(st as unknown as Record<string, unknown>),
          symbol: typeof st.symbol === "string" ? st.symbol : "",
          companyName: typeof st.companyName === "string" ? st.companyName : "",
          signal: typeof st.signal === "string" ? st.signal : "",
          momentumScore: typeof st.momentumScore === "number" ? st.momentumScore : 0,
          lastPrice: typeof st.lastPrice === "number" ? st.lastPrice : 0,
          changePercent: typeof st.changePercent === "number" ? st.changePercent : 0,
          rsi14: typeof st.rsi14 === "number" ? st.rsi14 : null,
          source: typeof st.source === "string" ? st.source : "",
        });
      }
    } catch (err) {
      // One unreadable child never hides the parent run, and
      // never silently: name the exact failure.
      structuredLog.error("screenerCollation.child_read_failed", {
        message: `[FAILURE_SCREEN_CHILD_READ] Child report ${reportId} could not be read: ${err instanceof Error ? err.message : String(err)}`,
        reportId,
        error: err instanceof Error ? err.message : String(err),
      });
      continue;
    }
  }
  return { opportunities, allStocks };
}

/**
 * Issue #7131 — map one D1 canonical screener row to the Equity Hub's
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
  const pdfKey = typeof parsed.pdfKey === "string" && parsed.pdfKey ? parsed.pdfKey : undefined;
  const xlsxKey = typeof parsed.xlsxKey === "string" && parsed.xlsxKey ? parsed.xlsxKey : undefined;
  const csvKey = typeof parsed.csvKey === "string" && parsed.csvKey ? parsed.csvKey : undefined;
  const trigger =
    parsed.trigger === "manual" || parsed.trigger === "scheduled" ? parsed.trigger : undefined;
  const opportunities = Array.isArray(parsed.opportunities)
    ? parsed.opportunities.map((o) => ({
        ...(o as unknown as Record<string, unknown>),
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
        ...(s as unknown as Record<string, unknown>),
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
  const pdfError = artifactKeyMissingError("pdf", pdfKey, parsed.pdfStatus, parsed.pdfError);
  const xlsxError = artifactKeyMissingError("xlsx", xlsxKey, parsed.xlsxStatus, parsed.xlsxError);
  const csvRecorded = (parsed as unknown as unknown as Record<string, unknown>).csvStatus;
  const csvError = artifactKeyMissingError(
    "csv",
    csvKey,
    csvRecorded,
    (parsed as unknown as unknown as Record<string, unknown>).csvError,
  );
  return {
    timestamp: parsed.timestamp,
    ...(pdfKey ? { pdfKey } : {}),
    ...(pdfKey
      ? {
          reportUrl: `/api/v2/screener/reports.pdf?key=${encodeURIComponent(pdfKey)}`,
        }
      : {}),
    pdfStatus: honestRunStatus(pdfKey, parsed.pdfStatus, success),
    ...(pdfError ? { pdfError } : {}),
    ...(xlsxKey ? { xlsxKey } : {}),
    xlsxStatus: honestRunStatus(xlsxKey, parsed.xlsxStatus, success),
    ...(xlsxError ? { xlsxError } : {}),
    ...(csvKey ? { csvKey } : {}),
    csvStatus: honestStatus(csvKey, csvRecorded, success),
    ...(csvError ? { csvError } : {}),
    ...(trigger ? { trigger } : {}),
    ...(typeof parsed.universe === "string" && parsed.universe
      ? { universe: parsed.universe }
      : {}),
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
export async function latestScreenerRunsFromD1(
  env: Record<string, any>,
  userLogin: string,
  limit?: number,
): Promise<D1ScreenRun[]> {
  return latestRunHistoryFromD1(env, userLogin, "stock", limit);
}

/**
 * Issue #8033 — latest/history for any InvHub screen kind from
 * the canonical D1 ledger, through the one collation. Options
 * reads its two canonical sources; goal reads goal_screen
 * parents/standalone rows; stock is unchanged.
 */
export async function latestRunHistoryFromD1(
  env: Record<string, any>,
  userLogin: string,
  kind: RunHistoryKind,
  limit?: number,
): Promise<D1ScreenRun[]> {
  const adapter = createAuditReportAdapter(env as unknown as { AGENT_DB?: unknown });
  if (!adapter) {
    throw new BusinessError("Screener run ledger unavailable: AGENT_DB is not bound");
  }
  const tenantId = resolveIaaaTenant(env as { IAAA_TENANT_ID?: string } | null | undefined);
  const historyLimit = getScreenerConfig(env).acquisition.historyLimit;
  const effectiveLimit =
    limit === undefined
      ? historyLimit
      : Math.max(1, Math.min(Math.floor(limit) || historyLimit, historyLimit));
  // Issue #7146 — fetch wider than the 20-run window: parent rows
  // and their child shard rows share the source, so 20 rows may hold
  // fewer than 20 runs. Bodies resolve from R2 where they are
  // pointers (see screenerRowBody); a row whose body cannot
  // be resolved or parsed is skipped, never a fabricated run.
  const rowSets = await Promise.all(
    RUN_HISTORY_SOURCES[kind].map((source) =>
      adapter.listReports(tenantId, { userLogin, limit: 40, source }),
    ),
  );
  const rows = rowSets.flat().sort((a, b) => b.createdAtMs - a.createdAtMs);
  const resolved = await Promise.all(
    rows.map(async (row) => ({ row, body: await screenerRowBody(env, row) })),
  );
  return collateRunHistory(
    kind,
    resolved,
    (parentBody) => childOpportunitiesForParent(env, adapter, tenantId, parentBody),
    effectiveLimit,
  );
}

/** One canonical row with its resolved body — the collation input. */
export interface ResolvedScreenerRow {
  row: import("../../../data/auditReportPorts").CanonicalReportRow;
  body: string;
}

/**
 * Issue #7146 — the parent/child collation itself, pure over the
 * resolved rows plus the child-opportunities lookup: parents are
 * runs with child opportunities merged, referenced shards are not
 * runs, unreferenced result rows are standalone runs, newest
 * first within the limit.
 */
export async function collateScreenerRuns(
  resolved: ResolvedScreenerRow[],
  fetchChildOpportunities: (
    parentBody: string,
  ) => Promise<D1ScreenRun["opportunities"] | ChildRunRows>,
  limit: number,
): Promise<D1ScreenRun[]> {
  return collateRunHistory("stock", resolved, fetchChildOpportunities, limit);
}

/** Issue #8033 — the one collation, generalized by run kind. */
export async function collateRunHistory(
  kind: RunHistoryKind,
  resolved: ResolvedScreenerRow[],
  fetchChildOpportunities: (
    parentBody: string,
  ) => Promise<D1ScreenRun["opportunities"] | ChildRunRows>,
  limit: number,
): Promise<D1ScreenRun[]> {
  // Partition: parent collation rows are runs; per-shard result rows
  // are either a run's children (referenced by a parent's
  // childReportIds) or standalone runs (old DO runs, never a child).
  const childIds = new Set<string>();
  const parents: Array<{
    row: ResolvedScreenerRow["row"];
    body: string;
    run: D1ScreenRun;
  }> = [];
  const standalone: ResolvedScreenerRow[] = [];
  for (const item of resolved) {
    const parentRun = screenRunFromParentReportRow(item.row, item.body);
    if (parentRun) {
      parents.push({ row: item.row, body: item.body, run: parentRun });
      try {
        const parsedBody = JSON.parse(item.body) as {
          childReportIds?: unknown;
        };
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
    if (standaloneRunFromRow(kind, item.row, item.body)) standalone.push(item);
  }
  const runs: Array<{ run: D1ScreenRun; atMs: number }> = [];
  for (const parent of parents) {
    const childRows = await fetchChildOpportunities(parent.body);
    const opportunities = Array.isArray(childRows) ? childRows : childRows.opportunities;
    const childAll = Array.isArray(childRows) ? [] : childRows.allStocks;
    parent.run.kind = kind;
    parent.run.opportunities = opportunities;
    if (childAll.length > 0) {
      const matched = new Set(opportunities.map((o) => o.symbol));
      const bySymbol = new Map<string, (typeof childAll)[number]>();
      for (const row of childAll) if (!bySymbol.has(row.symbol)) bySymbol.set(row.symbol, row);
      parent.run.allStocks = [...bySymbol.values()].map((row) => ({
        ...row,
        candidate: matched.has(row.symbol),
        matched: matched.has(row.symbol),
      }));
      if (parent.run.allStocks.length > parent.run.totalScanned)
        parent.run.totalScanned = parent.run.allStocks.length;
    }
    if (opportunities.length > parent.run.matchedCount) {
      parent.run.matchedCount = opportunities.length;
    }
    runs.push({ run: parent.run, atMs: parent.row.createdAtMs });
  }
  for (const item of standalone) {
    // A result row referenced by a parent is a shard, not a run.
    if (childIds.has(item.row.reportId)) continue;
    const run = standaloneRunFromRow(kind, item.row, item.body);
    if (run) runs.push({ run, atMs: item.row.createdAtMs });
  }
  // Newest first, within the configured Equity Hub history window.
  runs.sort((a, b) => b.atMs - a.atMs);
  return runs.slice(0, limit).map((entry) => entry.run);
}

/**
 * Issue #8033 — standalone (non-parent) canonical row per kind.
 * Stock reuses the screener result mapper; goal reads body.result
 * (hits are the opportunities); options reads scanner
 * opportunities or strategy ranked/bestTrade rows. Unreadable or
 * foreign bodies return null — skipped, never fabricated.
 */
function standaloneRunFromRow(
  kind: RunHistoryKind,
  row: ResolvedScreenerRow["row"],
  body: string,
): D1ScreenRun | null {
  if (kind === "stock") {
    const run = screenRunFromReportRow(row, body);
    return run ? { ...run, kind } : null;
  }
  let parsed: Record<string, unknown>;
  try {
    const value = JSON.parse(body) as unknown;
    if (!value || typeof value !== "object") return null;
    parsed = value as Record<string, unknown>;
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const num = (v: unknown) => (typeof v === "number" ? v : 0);
  const artifact = (success: boolean, src: Record<string, unknown>) => {
    const pdfKey = str(src.pdfKey);
    const xlsxKey = str(src.xlsxKey);
    const csvKey = str(src.csvKey);
    const pdfError = artifactKeyMissingError("pdf", pdfKey, src.pdfStatus, src.pdfError);
    const xlsxError = artifactKeyMissingError("xlsx", xlsxKey, src.xlsxStatus, src.xlsxError);
    const csvError = artifactKeyMissingError("csv", csvKey, src.csvStatus, src.csvError);
    return {
      ...(pdfKey ? { pdfKey } : {}),
      pdfStatus: honestRunStatus(pdfKey, src.pdfStatus, success),
      ...(pdfError ? { pdfError } : {}),
      ...(xlsxKey ? { xlsxKey } : {}),
      xlsxStatus: honestRunStatus(xlsxKey, src.xlsxStatus, success),
      ...(xlsxError ? { xlsxError } : {}),
      ...(csvKey ? { csvKey } : {}),
      csvStatus: honestStatus(csvKey, src.csvStatus, success),
      ...(csvError ? { csvError } : {}),
    };
  };
  const toOpp = (o: Record<string, unknown>, fallbackSymbol?: string) => ({
    symbol: str(o.symbol) ?? fallbackSymbol ?? "",
    companyName: str(o.companyName) ?? str(o.name) ?? str(o.symbol) ?? fallbackSymbol ?? "",
    signal: str(o.signal) ?? str(o.strategy) ?? "",
    momentumScore: num(o.momentumScore ?? o.score),
    lastPrice: num(o.lastPrice),
    changePercent: num(o.changePercent),
  });
  if (kind === "goal") {
    const result = parsed.result;
    if (!result || typeof result !== "object") {
      // A goal shard row carrying a screener result is a standalone run.
      const run = screenRunFromReportRow(row, body);
      return run ? { ...run, kind } : null;
    }
    const r = result as Record<string, unknown>;
    const counts = (r.counts ?? {}) as Record<string, unknown>;
    const hits = Array.isArray(r.hits) ? (r.hits as Array<Record<string, unknown>>) : [];
    const success = r.status === "complete" || r.status === "partial";
    return {
      kind,
      timestamp: str(r.completedAt) ?? new Date(row.createdAtMs).toISOString(),
      ...artifact(success, { ...parsed, ...r }),
      sector: "ALL",
      success,
      totalScanned: num(counts.stocksScanned) + num(counts.optionsUnderlyingsScanned),
      matchedCount: num(counts.hits) || hits.length,
      opportunities: hits.map((h) => toOpp(h)),
      ...(str(r.error) ? { error: str(r.error) } : {}),
    };
  }
  // options
  const ranked = Array.isArray(parsed.ranked)
    ? (parsed.ranked as Array<Record<string, unknown>>)
    : [];
  const opps = Array.isArray(parsed.opportunities)
    ? (parsed.opportunities as Array<Record<string, unknown>>)
    : ranked;
  const best =
    parsed.bestTrade && typeof parsed.bestTrade === "object"
      ? [parsed.bestTrade as Record<string, unknown>]
      : [];
  const opportunities = (opps.length > 0 ? opps : best).map((o) => toOpp(o, str(parsed.symbol)));
  if (!str(parsed.timestamp) && opportunities.length === 0 && parsed.success === undefined) {
    return null;
  }
  const success = parsed.success === true;
  const symbols = Array.isArray(parsed.symbols) ? parsed.symbols : [];
  return {
    kind,
    timestamp: str(parsed.timestamp) ?? new Date(row.createdAtMs).toISOString(),
    ...artifact(success, parsed),
    ...(str(parsed.reportUrl) ? { reportUrl: str(parsed.reportUrl) } : {}),
    sector: str(parsed.sector) ?? "ALL",
    success,
    ...(Array.isArray(parsed.symbols)
      ? {
          symbols: parsed.symbols.filter((x): x is string => typeof x === "string"),
        }
      : str(parsed.symbol)
        ? { symbols: [str(parsed.symbol)!] }
        : {}),
    ...(str(parsed.thesis) ? { thesis: str(parsed.thesis) } : {}),
    ...(str(parsed.summary) ? { summary: str(parsed.summary) } : {}),
    withTrades: num(parsed.withTrades) || opportunities.length,
    totalScanned: num(parsed.totalScanned) || symbols.length || (str(parsed.symbol) ? 1 : 0),
    matchedCount: num(parsed.withTrades) || opportunities.length,
    opportunities,
    ...(str(parsed.error) ? { error: str(parsed.error) } : {}),
  };
}

/**
 * Issue #7131 — read one report blob (PDF/XLSX) from R2 by its
 * storage key (the pdfKey/xlsxKey the canonical body carries).
 * Returns null when R2 is unbound or the key is not stored — never
 * the DO blob store.
 */
export async function reportBlobFromR2(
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

/**
 * Issue #8033 — options latest/history: canonical collated runs
 * first; legacy DO-storage rows (options:last_runs, pre-canonical
 * autonomous runs) absorbed only when their timestamp is not
 * already canonical, with honest artifact status. One read
 * surface, no duplicate runs. Retiring the legacy writer cache
 * is a named follow-on, not claimed here.
 */
export async function latestOptionsRunHistory(
  env: Record<string, any>,
  userLogin: string,
  legacyStorage: unknown,
  limit?: number,
): Promise<D1ScreenRun[]> {
  let canonical: D1ScreenRun[] = [];
  try {
    canonical = await latestRunHistoryFromD1(env, userLogin, "options", limit);
  } catch (err) {
    // Ledger unbound: legacy rows still answer.
    if (!/AGENT_DB is not bound/.test(err instanceof Error ? err.message : String(err))) throw err;
  }
  const seen = new Set(canonical.map((r) => r.timestamp));
  const legacy = (await readOptionsRuns(legacyStorage))
    .filter((r) => !seen.has(r.timestamp))
    .map((r): D1ScreenRun => ({
      kind: "options",
      timestamp: r.timestamp,
      pdfStatus: honestRunStatus(r.pdfKey ?? undefined, undefined, r.success),
      ...(r.pdfKey ? { pdfKey: r.pdfKey } : {}),
      xlsxStatus: honestRunStatus(r.xlsxKey ?? undefined, undefined, r.success),
      ...(r.xlsxKey ? { xlsxKey: r.xlsxKey } : {}),
      csvStatus: honestStatus(r.csvKey ?? undefined, undefined, r.success),
      ...(r.csvKey ? { csvKey: r.csvKey } : {}),
      ...(r.reportUrl ? { reportUrl: r.reportUrl } : {}),
      sector: "ALL",
      symbols: r.symbols ?? [],
      thesis: r.thesis,
      summary: r.summary,
      withTrades: r.withTrades,
      success: r.success,
      totalScanned: r.symbols?.length ?? 0,
      matchedCount: r.withTrades ?? 0,
      opportunities: (Array.isArray(r.opportunities) ? r.opportunities : []).map((o) => {
        const rec = (o ?? {}) as Record<string, unknown>;
        return {
          symbol: typeof rec.symbol === "string" ? rec.symbol : "",
          companyName: typeof rec.companyName === "string" ? rec.companyName : "",
          signal:
            typeof rec.signal === "string"
              ? rec.signal
              : typeof rec.strategy === "string"
                ? rec.strategy
                : "",
          momentumScore: typeof rec.momentumScore === "number" ? rec.momentumScore : 0,
          lastPrice: typeof rec.lastPrice === "number" ? rec.lastPrice : 0,
          changePercent: typeof rec.changePercent === "number" ? rec.changePercent : 0,
        };
      }),
      ...(r.error ? { error: r.error } : {}),
    }));
  return [...canonical, ...legacy]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, limit ?? 20);
}
