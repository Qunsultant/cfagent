/**
 * ScreenerResultsView (issue #261) — THE single results UI for screening.
 *
 * Used for both manual runs and scheduled runs. One backend (ScreenerAgent),
 * one frontend. Leads with what screening found (opportunities), not raw
 * listings. All columns sortable (click header to toggle asc/desc).
 *
 * Indicator methodology is broker-honest: computed from snapshot quotes
 * only. Range-based overbought/oversold is labeled as such — never as RSI.
 * RSI(14)/MACD/ATR(14) read the persisted Yahoo daily bars first (#3931:
 * the technicals job's stored copy, labelled as the source), with the live
 * Yahoo history fetch as the fallback when persisted data is absent or
 * stale; shown as "—" when unavailable rather than faked. Sentiment (#3932)
 * is the sourced news sentiment: the sentiment job's persisted Yahoo News
 * rows, LLM-classified, shown with their source; "—" when no persisted
 * copy covers the symbol. The price-derived day-action label rides in its
 * own "Day action" column and is never presented as sentiment.
 */

import { downloadScreenExport } from "@supra/doc/client";
import { Button, PageSection } from "../../../../../../client/components/ui";
import { GeneratedTableSection } from "../../../../generated";
import { EQUITY_REPORT_PRESENTATION } from "./reportPresentation";
import { RegeneratePdfButton } from "../../../../../../client/RegeneratePdfButton";

export interface StockTechnicalsData {
  rsi14: number | null;
  macdLine: number | null;
  macdSignalLine: number | null;
  macdHistogram: number | null;
  macdSignal: string | null;
  /** #3931 — Wilder ATR(14) from the same daily bars (persisted primary, live fallback). */
  atr14: number | null;
  gapPercent: number | null;
  gapDirection: "up" | "down" | "flat" | null;
  historyBars: number;
  historySource: string | null;
}

export interface FactorGradesData {
  value: string | null;
  momentum: string | null;
  growth: null;
  profitability: null;
  revisions: null;
  quantRating: string | null;
  valueScore: number | null;
  momentumScore: number | null;
  compositeScore: number | null;
  gradedFactors: string[];
}

export interface ScreenedIndicatorsData {
  /**
   * #3932 — the SOURCED news sentiment label (bullish / bearish /
   * neutral) from the persisted sentiment dataset, or null when
   * no persisted copy covers the symbol (rendered "—"). The
   * price-derived label is `dayAction`, never this field.
   */
  sentiment: string | null;
  /** #3932 — the price-derived day-action label (changePercent classified). */
  dayAction: string;
  /** #3932 — provenance of `sentiment` (the persisted-sentiment label), else null. */
  sentimentSource: string | null;
  directional: boolean;
  rangeZone: string;
  valueZone: string;
  screenScore: number;
  intradayPosition: number | null;
  rangePosition: number | null;
  summary: string;
}

export interface ScreenerResultData {
  timestamp: string;
  reportUrl?: string;
  /** Durable, per-run PDF key returned by ScreenerAgent. */
  pdfKey?: string;
  /** Issue #912: PDF generation status for error surfacing. */
  pdfStatus?: "generated" | "failed" | "skipped";
  pdfError?: string;
  /** Durable, per-run XLSX key returned by ScreenerAgent. */
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed" | "skipped";
  xlsxError?: string;
  xlsxUrl?: string;
  trigger: "manual" | "scheduled";
  sector: string;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  opportunities: Array<{
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
    indicators?: ScreenedIndicatorsData;
    factorGrades?: FactorGradesData;
    technicals?: StockTechnicalsData;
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
    indicators?: ScreenedIndicatorsData;
    factorGrades?: FactorGradesData;
    technicals?: StockTechnicalsData;
  }>;
  discoveryMessage?: string;
  /** Issue #462: qualification when the screen ran on a partial quote set. */
  partial?: {
    quotedCount: number;
    requestedCount: number;
    failedSymbols: string[];
    failureReasons: Record<string, number>;
  };
  /** Issue #816: quote pipeline trace for observability. */
  quoteTrace?: {
    traceId: string;
    symbolCount: number;
    batchCount: number;
    quotesReceived: number;
    quotesFailed: number;
    failuresByCategory: Record<string, number>;
    batches: Array<{
      batchIndex: number;
      symbolCount: number;
      httpStatus: number | null;
      quotesReceived: number;
      failures: Array<{ symbol: string; category: string; detail: string }>;
      durationMs: number;
    }>;
  };
  error?: string;
}

export function ScreenerResultsView({
  result,
}: {
  result: ScreenerResultData;
}) {
  const triggerLabel =
    result.trigger === "manual" ? "Manual Screen" : "Autonomous Screen";
  // Issue #126 (PR-D): only THIS run's PDF — its own reportUrl, else
  // its per-run pdfKey (#297). When neither exists (this run's PDF
  // generation failed, or a failed run), there is NO PDF link: the
  // previous keyless fallback ("/api/v2/screener/reports.pdf" with no
  // key) serves the LATEST run's PDF, so the viewed run silently
  // downloaded a different run's report.
  const reportUrl =
    result.reportUrl ||
    (result.pdfKey
      ? `/api/v2/screener/reports.pdf?key=${encodeURIComponent(result.pdfKey)}`
      : undefined);
  const xlsxUrl =
    result.xlsxUrl ||
    (result.xlsxKey
      ? `/api/v2/screener/reports.xlsx?key=${encodeURIComponent(result.xlsxKey)}`
      : result.pdfKey
        ? `/api/v2/screener/reports.xlsx?key=${encodeURIComponent(result.pdfKey)}`
        : undefined);

  // Issue #125 (PR-B) / #126: result-set downloads of THIS run (the one
  // being viewed), beside the PDF report. A failed run produced no
  // result set, so it offers none; partial runs export with their #462
  // qualification carried into the file (see runExport.ts).

  return (
    <PageSection>
      <div>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: "var(--space-2)",
            flexWrap: "wrap",
            marginBottom: "0.5rem",
          }}
        >
          {result.success && (
            <>
              <Button
                variant="secondary"
                tone="subtle"
                size="sm"
                onClick={() => downloadScreenExport(result, "standouts")}
                title="Download this run's standout opportunities as CSV"
              >
                ⬇ CSV standouts
              </Button>
              {(result.allStocks?.length ?? 0) > 0 && (
                <Button
                  variant="secondary"
                  tone="subtle"
                  size="sm"
                  onClick={() => downloadScreenExport(result, "all-stocks")}
                  title="Download every symbol this run scanned as CSV"
                >
                  ⬇ CSV all screened
                </Button>
              )}
              <Button
                variant="secondary"
                tone="subtle"
                size="sm"
                onClick={() => downloadScreenExport(result, "run-json")}
                title="Download this run's full result as JSON"
              >
                ⬇ JSON run
              </Button>
            </>
          )}
          {reportUrl && (
            <a
              href={reportUrl}
              download
              style={{
                fontSize: "var(--font-size-body-sm)",
                padding: "var(--space-1-5) var(--space-3)",
                borderRadius: "4px",
                border: "1px solid var(--color-accent)",
                color: "var(--color-accent)",
                textDecoration: "none",
              }}
            >
              📄 Download PDF report
            </a>
          )}
          {xlsxUrl && (
            <a
              href={xlsxUrl}
              download
              style={{
                fontSize: "var(--font-size-body-sm)",
                padding: "var(--space-1-5) var(--space-3)",
                borderRadius: "4px",
                border: "1px solid var(--color-accent)",
                color: "var(--color-accent)",
                textDecoration: "none",
              }}
            >
              📊 Download XLSX report
            </a>
          )}
          {/* Issue #912 / #1793: surface PDF generation status and offer recovery action */}
          {!reportUrl && result.pdfStatus === "failed" && (
            <span
              title={result.pdfError || "PDF generation failed"}
              style={{
                fontSize: "var(--font-size-body-sm)",
                padding: "var(--space-1-5) var(--space-3)",
                borderRadius: "4px",
                border: "1px solid var(--color-danger)",
                color: "var(--color-danger)",
                display: "inline-flex",
                alignItems: "center",
                gap: "var(--space-1-5)",
              }}
            >
              ⚠️ PDF failed:{" "}
              {result.pdfError ? result.pdfError.slice(0, 50) : "unknown error"}
              <RegeneratePdfButton />
            </span>
          )}
          {!reportUrl && !result.pdfStatus && result.success && (
            <span
              title="PDF report was not generated for this run"
              style={{
                fontSize: "var(--font-size-body-sm)",
                padding: "var(--space-1-5) var(--space-3)",
                borderRadius: "4px",
                border: "1px dashed var(--color-border-subtle)",
                color: "var(--color-text-muted)",
                display: "inline-flex",
                alignItems: "center",
                gap: "var(--space-1-5)",
              }}
            >
              ⚠️ PDF unavailable
              <RegeneratePdfButton />
            </span>
          )}
        </div>
        <div
          style={{ fontSize: "var(--font-size-body)", marginBottom: "0.5rem" }}
        >
          {/* Issue #421: no sector claim when none was selected ("ALL"). */}
          <strong>{triggerLabel}</strong>
          {result.sector && result.sector !== "ALL" && (
            <>
              {" "}
              • <strong>{result.sector}</strong> sector
            </>
          )}{" "}
          • {result.totalScanned.toLocaleString()} scanned •{" "}
          {result.matchedCount} matched •{" "}
          <span style={{ color: "var(--color-text-muted)" }}>
            {new Date(result.timestamp).toLocaleString()}
          </span>
          {!result.success && (
            <span
              style={{ color: "var(--color-danger)", marginLeft: "0.5rem" }}
            >
              ⚠️ Failed: {result.error || "Broker unavailable"}
            </span>
          )}
        </div>

        {result.success && result.partial && (
          <div
            style={{
              fontSize: "var(--font-size-body)",
              color: "var(--color-warning-text)",
              padding: "var(--space-3)",
              border: "1px solid var(--color-warning-border)",
              borderRadius: "4px",
              marginBottom: "0.5rem",
            }}
          >
            ⚠️ Partial screen — qualified results: {result.partial.quotedCount}{" "}
            of {result.partial.requestedCount} symbols quoted;{" "}
            {result.partial.failedSymbols.length} unavailable (
            {result.partial.failedSymbols.slice(0, 5).join(", ")}
            {result.partial.failedSymbols.length > 5 ? "…" : ""}). Results cover
            the quoted subset only; no fallback data substituted.
          </div>
        )}

        {/* Issue #816: Quote Pipeline trace section */}
        {result.quoteTrace && (
          <details
            style={{
              fontSize: "var(--font-size-body)",
              border: "1px solid var(--color-border-subtle)",
              borderRadius: "4px",
              padding: "var(--space-3)",
              marginBottom: "0.5rem",
              background: "var(--color-surface-sunken)",
            }}
          >
            <summary
              style={{
                cursor: "pointer",
                fontWeight: 700,
                color: "var(--color-text-primary)",
              }}
            >
              🔍 Quote Pipeline: {result.quoteTrace.quotesReceived} of{" "}
              {result.quoteTrace.symbolCount} quoted
              {result.quoteTrace.quotesFailed > 0 && (
                <span
                  style={{
                    color: "var(--color-warning)",
                    marginLeft: "0.5rem",
                  }}
                >
                  ({result.quoteTrace.quotesFailed} failed)
                </span>
              )}
              {result.quoteTrace.quotesReceived === 0 && (
                <span
                  style={{
                    color: "var(--color-warning)",
                    marginLeft: "0.5rem",
                    fontWeight: 500,
                  }}
                >
                  • Off-market hours (live feed closed)
                </span>
              )}
            </summary>
            <div
              style={{
                marginTop: "0.5rem",
                fontSize: "var(--font-size-body-sm)",
                color: "var(--color-text-muted)",
              }}
            >
              {result.quoteTrace.quotesReceived === 0 && (
                <div
                  style={{
                    marginBottom: "0.4rem",
                    color: "var(--color-warning)",
                  }}
                >
                  ℹ️ 0 quotes received — Live quotes are unavailable outside
                  market hours or when the exchange feed is closed.
                </div>
              )}
              <div>
                Trace ID: <code>{result.quoteTrace.traceId}</code>
              </div>
              <div>
                Batches: {result.quoteTrace.batchCount} · Received:{" "}
                {result.quoteTrace.quotesReceived} · Failed:{" "}
                {result.quoteTrace.quotesFailed}
              </div>
              {Object.entries(result.quoteTrace.failuresByCategory).filter(
                ([_, v]) => v > 0,
              ).length > 0 && (
                <div style={{ marginTop: "0.25rem" }}>
                  Failures by category:{" "}
                  {Object.entries(result.quoteTrace.failuresByCategory)
                    .filter(([_, v]) => v > 0)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(", ")}
                </div>
              )}
            </div>
          </details>
        )}

        {!result.success ? (
          <div
            style={{
              fontSize: "var(--font-size-body)",
              color: "var(--color-danger)",
              padding: "var(--space-3)",
              border: "1px solid var(--color-danger)",
              borderRadius: "4px",
            }}
          >
            {result.error ||
              "Broker unavailable — no market data. No fallback data substituted."}
          </div>
        ) : (
          <>
            {result.opportunities.length > 0 ? (
              <GeneratedTableSection
                sectionId="equityhub.opportunities-table"
                ariaLabel="Standout opportunities"
                rowSchema={null}
                rows={
                  result.opportunities as unknown as Array<
                    Record<string, unknown>
                  >
                }
                presentation={EQUITY_REPORT_PRESENTATION}
                emptyText="No standout opportunities in this run."
              />
            ) : (
              <div
                style={{
                  fontSize: "var(--font-size-body)",
                  color: "var(--color-text-muted)",
                }}
              >
                {result.matchedCount > 0
                  ? `[FAILURE_SCREEN_RESULT_INCOMPLETE] ${result.matchedCount} matched of ${result.totalScanned} scanned, but no evaluated symbol rows were returned.`
                  : "No standout opportunities in this run."}
              </div>
            )}

            {(result.allStocks?.length ?? 0) > 0 && (
              <details open style={{ marginTop: "0.75rem" }}>
                <summary
                  style={{
                    fontSize: "var(--font-size-body)",
                    cursor: "pointer",
                    color: "var(--color-accent)",
                  }}
                >
                  All {result.allStocks!.length} screened symbols (click column
                  headers to sort)
                </summary>
                <div
                  style={{
                    marginTop: "0.5rem",
                    overflowX: "auto",
                    maxHeight: 480,
                    overflowY: "auto",
                    border: "1px solid var(--color-border-subtle)",
                    borderRadius: 6,
                    background: "var(--color-surface-raised)",
                  }}
                >
                  <GeneratedTableSection
                    sectionId="equityhub.all-symbols-table"
                    ariaLabel="All screened symbols"
                    rowSchema={null}
                    rows={
                      (result.allStocks ?? []) as unknown as Array<
                        Record<string, unknown>
                      >
                    }
                    presentation={EQUITY_REPORT_PRESENTATION}
                    emptyText="No screened symbols in this run."
                  />
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </PageSection>
  );
}
