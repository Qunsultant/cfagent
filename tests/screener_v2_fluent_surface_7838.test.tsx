/** v2 own entry, Fluent page only (#7838 owner 2026-12-19). */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
import { getRoute } from "../src/client/routes";
import { StockScreenerV2FluentSurface, mapRecentRunRows, mapScreenRunResult, screenerOutcomeMessage, runStockScreen, listStockScreenerRuns, networkFailure, httpFallback } from "@supra/exp";
// No per-test ResizeObserver stub: the seam guard must cover jsdom.
describe("stock-screener-v2 Fluent surface", () => {
  it("only v2 URL, no fluent tab", () => {
    expect(getRoute("stock-screener-v2")?.url).toBe("?tab=stock-screener-v2");
    expect(getRoute("stock-screener-fluent")).toBeFalsy();
  });
  it("renders Fluent markers + Yahoo", () => {
    const html = renderToString(<StockScreenerV2FluentSurface />);
    expect(html).toContain('data-fluent-surface="true"');
    expect(html).toContain("fui-");
    const src = readFileSync("src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx","utf8");
    expect(src).toContain("SupraExpThemeProvider"); expect(src).toContain("GeneratedFormSection");
    expect(src).toContain("GeneratedTableSection"); expect(src).toContain("yahoo-only");
    expect(src).not.toContain("stock-screener-fluent");
  });
  it("seam guards ResizeObserver for MessageBar reflow", () => {
    const seam = readFileSync("src/supra/supraexp/seam/fluent.tsx","utf8");
    expect(seam).toContain("ensureResizeObserver");
    expect(seam).toContain("NoopResizeObserver");
    expect(typeof (globalThis as any).ResizeObserver).toBe("function");
  });
  it("consumes canonical SupraReg pickers, own sub-tabs, rendered labels", () => {
    const src = readFileSync("src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx","utf8");
    expect(src).toContain('from "@supra/reg/client"');
    expect(src).toContain("UNIVERSES"); expect(src).toContain("PROVIDERS");
    expect(src).toContain("bindCatalogueEnum");
    expect(src).not.toContain('enum: ["NASDAQ100"');
    expect(src).toContain("<TabList"); expect(src).toContain('value="screener"'); expect(src).toContain('value="runs"');
    const html = renderToString(<StockScreenerV2FluentSurface />);
    expect(html).toContain("Stock Screener v2");
    expect(html).toContain("Nasdaq-100"); expect(html).toContain("Yahoo Finance");
    expect(html).toContain("Yahoo only (no broker)");
  });
  it("mounted at v2 in TradeHub, EquityHub retained", () => {
    const t = readFileSync("src/client/TradeHub.tsx","utf8");
    expect(t).toContain("<StockScreenerV2FluentSurface />");
    expect(t).toContain('from "@supra/exp"');
    expect(t).not.toContain("supraexp/hubs/equityhub/fluent");
    expect(t).toContain("<EquityHub");
  });
});
describe("coded run failure surfaces exact detail", () => {
  it("FAILURE_SCREEN_RUN_FAILED carries the door detail, never generic only", () => {
    const out = screenerOutcomeMessage(
      { code: "FAILURE_SCREEN_RUN_FAILED", error: "Yahoo quote fetch failed: HTTP 429" },
      "Screening request failed. Try again later.",
    );
    expect(out.code).toBe("FAILURE_SCREEN_RUN_FAILED");
    expect(out.message).toBe(
      "[FAILURE_SCREEN_RUN_FAILED] The screen run failed. — Yahoo quote fetch failed: HTTP 429",
    );
  });
  it("network throw and bare HTTP failure name code, endpoint, cause — never generic", () => {
    const net = networkFailure("/api/v2/screener/run", new TypeError("Failed to fetch"));
    expect(net.code).toBe("FAILURE_SCREEN_RUN_NETWORK");
    expect(net.message).toContain("/api/v2/screener/run");
    expect(net.message).toContain("TypeError: Failed to fetch");
    expect(httpFallback("/api/v2/screener/run", 502)).toContain("[FAILURE_SCREEN_RUN_HTTP_502]");
    const seam = readFileSync("src/supra/supraexp/hubs/equityhub/fluent/stockScreenerV2Client.ts","utf8");
    expect(seam).not.toContain("Try again later");
  });
  it("503 startup-gate body surfaces its server code and detail", async () => {
    const sel = { universe: "NASDAQ100", providerId: "yahoo", dataMode: "yahoo-only" as const, pushToSlack: false, generatePdf: false };
    const fetchFn = async () => new Response(
      JSON.stringify({ ok: false, code: "STARTUP_GATE_NOT_READY", state: "running", error: "STARTUP_GATE_NOT_READY: running" }),
      { status: 503, headers: { "content-type": "application/json" } },
    );
    const out = await runStockScreen(sel, fetchFn as any);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("STARTUP_GATE_NOT_READY");
      expect(out.message).toContain("STARTUP_GATE_NOT_READY: running");
      expect(out.message).not.toContain("no coded detail");
    }
  });
  it("non-JSON 503 body is preserved as detail, never discarded", async () => {
    const sel = { universe: "NASDAQ100", providerId: "yahoo", dataMode: "yahoo-only" as const, pushToSlack: false, generatePdf: false };
    const fetchFn = async () => new Response("Service Unavailable: worker restarting", {
      status: 503, headers: { "content-type": "text/plain" },
    });
    const out = await runStockScreen(sel, fetchFn as any);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("FAILURE_SCREEN_RUN_HTTP_503");
      expect(out.message).toContain("worker restarting");
      expect(out.message).not.toContain("no coded detail");
    }
  });
  it("empty 503 body names the empty body and content type", async () => {
    const fetchFn = async () => new Response("", {
      status: 503, headers: { "content-type": "text/html" },
    });
    const out = await listStockScreenerRuns(fetchFn as any);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("FAILURE_SCREEN_RUNS_HTTP_503");
      expect(out.message).toContain("empty response body");
      expect(out.message).toContain("text/html");
      expect(out.message).not.toContain("no coded detail");
    }
  });
});

describe("fluent run wiring + enrich root", () => {
  it("posts real manual run, Yahoo modes, progress/error", () => {
    const src = readFileSync("src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx","utf8");
    // #8018: run wiring lives in the one client seam; the page
    // consumes it and never hardcodes delivery off.
    const seam = readFileSync("src/supra/supraexp/hubs/equityhub/fluent/stockScreenerV2Client.ts","utf8");
    expect(src).toContain("runStockScreen"); expect(src).not.toContain("pushToSlack: false");
    expect(seam).toContain("getScreeningProviders"); expect(seam).toContain('method: "POST"');
    expect(seam).toContain("yahoo-finance"); expect(seam).toContain("selected-broker");
    expect(src).toContain("Running screen"); expect(src).toContain('intent={runError ? "error"');
    expect(src).toContain("disabled={running}");
  });
  it("enrich store coded cause only, no runtime DDL", () => {
    const a = readFileSync("src/data/d1EnrichedDatasetAdapter.ts","utf8");
    expect(a).not.toContain("CREATE TABLE"); expect(a).toContain("datasetStoreError");
    const v = readFileSync("src/data/d1ValueSize.ts","utf8");
    expect(v).toContain("foreign_key_parent_missing"); expect(v).toContain("missing_table");
  });
});
describe("fluent page conformance (tokens/toolbar/pager/chip/root)", () => {
  it("token-only styling, toolbar, pager, chip, page root, inventory", () => {
    const src = readFileSync("src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx","utf8");
    expect(src).toContain("tokens.colorNeutralBackground1"); expect(src).not.toContain("#fff");
    expect(src).toContain('role="toolbar"'); expect(src).toContain('aria-label="Recent runs pager"');
    expect(src).toContain("<Badge"); expect(src).toContain('data-page-root="stock-screener-v2"');
    const hub = readFileSync("src/supra/supraexp/hubs/equityhub/index.ts","utf8");
    expect(hub).toContain('folder: "hubs/equityhub/fluent"');
    const html = renderToString(<StockScreenerV2FluentSurface />);
    expect(html).toContain('data-page-root="stock-screener-v2"'); expect(html).toContain('role="toolbar"');
  });
});

describe("recent runs + run result mapping (#7838)", () => {
  it("maps door fields matchedCount/success/runId, scanned from rows", () => {
    const rows = mapRecentRunRows([
      { runId: "r1", universe: "NASDAQ100", success: true, totalScanned: 0, matchedCount: 3, allStocks: [{}, {}, {}, {}], opportunities: [{}, {}, {}] },
      { timestamp: "2026-12-20T00:00:00Z", universe: "NASDAQ100", error: "boom", totalScanned: 101, matchedCount: 0 },
    ]);
    expect(rows[0]).toEqual({ run: "r1", universe: "NASDAQ100", status: "completed", scanned: 4, matched: 3 });
    expect(rows[1].status).toBe("failed"); expect(rows[1].scanned).toBe(101);
  });
  it("maps run response stocks/results alias + counts", () => {
    const m = mapScreenRunResult({ results: [{ symbol: "NVDA", companyName: "NVIDIA", momentumScore: 9 }], totalScanned: 101, matchedCount: 1 });
    expect(m.scanned).toBe(101); expect(m.matched).toBe(1); expect(m.rows[0].symbol).toBe("NVDA");
  });
});

describe("monetization paid workflow, no bypass (#2373/#7838)", () => {
  const sel = { universe: "NASDAQ100", providerId: "yahoo", dataMode: "yahoo-only" as const, pushToSlack: false, generatePdf: false, checkoutEmail: "owner@example.com" };
  it("402 sync refusal resubmits async with checkout email, 202 payment_started is started", async () => {
    const bodies: any[] = [];
    const fetchFn = async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? new Response(JSON.stringify({ error: "monetization_enabled_workflow_required", code: "monetization_enabled_workflow_required" }), { status: 402 })
        : new Response(JSON.stringify({ status: "payment_started", runRequestId: "job-1", workflowId: "wf-1" }), { status: 202 });
    };
    const out = await runStockScreen(sel, fetchFn as any);
    expect(bodies[0].async).toBeUndefined();
    expect(bodies[1].async).toBe(true);
    expect(bodies[1].email).toBe("owner@example.com");
    expect(out.ok).toBe(true);
    if (out.ok) { expect(out.value.status).toBe("payment_started"); expect(out.value.runRequestId).toBe("job-1"); }
  });
  it("gate demanding checkout email surfaces coded, never generic", async () => {
    let n = 0;
    const fetchFn = async () => (++n === 1
      ? new Response(JSON.stringify({ error: "monetization_enabled_workflow_required", code: "monetization_enabled_workflow_required" }), { status: 402 })
      : new Response(JSON.stringify({ error: "email (checkout contact) is required when monetization is on.", code: "checkout_email_required" }), { status: 400 }));
    const out = await runStockScreen({ ...sel, checkoutEmail: "" }, fetchFn as any);
    expect(out.ok).toBe(false);
    if (!out.ok) { expect(out.code).toBe("checkout_email_required"); expect(out.message).toContain("checkout"); }
  });
  it("page offers add credits / subscribe, no bypass", () => {
    const src = readFileSync("src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx", "utf8");
    expect(src).toContain("?tab=checkout&checkoutTab=topup");
    expect(src).toContain("?tab=checkout&checkoutTab=subscriptions");
    expect(src).toContain("Add credits"); expect(src).toContain("Checkout email");
    const seam = readFileSync("src/server/routes/handlers/paidStockScreenSeam.ts", "utf8");
    expect(seam).not.toContain("operator_entitlement_bypass");
  });
});
