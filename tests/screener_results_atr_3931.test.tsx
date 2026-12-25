/** @vitest-environment jsdom */
/**
 * Issue #3931 (sub-issue of #3929) — the screener results view
 * reads RSI(14)/MACD/ATR(14) from the persisted technicals as its
 * primary source and renders ATR as its own column.
 *
 * Pins (#7838: the table is the generated Fluent section now —
 * EQUITY_REPORT_PRESENTATION orders/labels the columns, formatCell
 * renders values; provenance rides its own history-source column
 * instead of the old hand-built cell tooltip):
 * - The all-symbols table has ATR(14) and RSI(14) columns; the
 *   AAPL row renders the persisted ATR value exactly, with the
 *   persisted source named in its history-source cell.
 * - A row with no technicals renders "—" for ATR, never a zero.
 *
 * Harness follows tests/pdf_report_link_honesty.test.tsx:
 * react-dom/client in jsdom, direct component renders.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ScreenerResultsView, type ScreenerResultData } from "@supra/exp";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function screenRun(overrides: Partial<ScreenerResultData>): ScreenerResultData {
  return {
    timestamp: "2026-11-07T12:00:00.000Z",
    trigger: "manual",
    sector: "Technology",
    success: true,
    totalScanned: 2,
    matchedCount: 1,
    opportunities: [
      {
        symbol: "AAPL",
        companyName: "Apple Inc",
        signal: "bullish",
        momentumScore: 91,
        lastPrice: 110,
        changePercent: 1.5,
      },
    ],
    allStocks: [
      {
        symbol: "AAPL",
        companyName: "Apple Inc",
        signal: "bullish",
        momentumScore: 91,
        lastPrice: 110,
        changePercent: 1.5,
        rsi14: 100,
        source: "E*TRADE live",
        technicals: {
          rsi14: 100,
          macdLine: 6.5,
          macdSignalLine: 5.33,
          macdHistogram: 1.17,
          macdSignal: "Bullish MACD Crossover (Line > Signal)",
          atr14: 2,
          gapPercent: 1.25,
          gapDirection: "up",
          historyBars: 30,
          historySource: "Persisted Yahoo daily bars (as of 2026-11-07)",
        },
      },
      {
        symbol: "MSFT",
        companyName: "Microsoft Corp",
        signal: "neutral",
        momentumScore: 40,
        lastPrice: 210,
        changePercent: 0.5,
        rsi14: null,
        source: "E*TRADE live",
        technicals: {
          rsi14: null,
          macdLine: null,
          macdSignalLine: null,
          macdHistogram: null,
          macdSignal: null,
          atr14: null,
          gapPercent: null,
          gapDirection: null,
          historyBars: 0,
          historySource: null,
        },
      },
    ],
    discoveryMessage: "",
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(node);
  });
  await flush();
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root.unmount();
    });
  }
  container?.remove();
  vi.restoreAllMocks();
});

describe("ScreenerResultsView ATR column (#3931)", () => {
  /** The generated all-symbols table: header titles + row cell texts. */
  function allSymbolsTable() {
    const section = container.querySelector('[data-section-id="equityhub.all-symbols-table"]');
    expect(section).not.toBeNull();
    const headers = Array.from(section!.querySelectorAll('[role="columnheader"]')).map((h) =>
      (h.textContent ?? "").trim(),
    );
    const rows = Array.from(section!.querySelectorAll('[role="row"]'))
      .slice(1) // header row
      .map((row) =>
        Array.from(row.querySelectorAll('[role="gridcell"]')).map((c) =>
          (c.textContent ?? "").trim(),
        ),
      );
    return { headers, rows };
  }

  it("renders an ATR(14) column with the persisted value and source", async () => {
    await render(React.createElement(ScreenerResultsView, { result: screenRun({}) }));
    const { headers, rows } = allSymbolsTable();
    expect(headers).toContain("ATR(14)");
    expect(headers).toContain("RSI(14)");
    const atrIdx = headers.indexOf("ATR(14)");
    const sourceIdx = headers.indexOf("History Source");
    expect(sourceIdx).toBeGreaterThanOrEqual(0);
    const aapl = rows.find((r) => r[headers.indexOf("Symbol")] === "AAPL");
    expect(aapl).toBeDefined();
    // Persisted ATR 2 renders exactly (generated formatCell), and
    // the persisted source is named in the same row.
    expect(aapl![atrIdx]).toBe("2");
    expect(aapl![sourceIdx]).toBe("Persisted Yahoo daily bars (as of 2026-11-07)");
  });

  it("renders — for ATR when history is unavailable, never a zero", async () => {
    await render(React.createElement(ScreenerResultsView, { result: screenRun({}) }));
    const { headers, rows } = allSymbolsTable();
    const atrIdx = headers.indexOf("ATR(14)");
    const msft = rows.find((r) => r[headers.indexOf("Symbol")] === "MSFT");
    expect(msft).toBeDefined();
    expect(msft![atrIdx]).toBe("—");
  });
});
