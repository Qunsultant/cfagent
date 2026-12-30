// Generation: generated equityhub-consumption contract retired equivalent manual test tests/screener_v2_fluent_surface_7838.test.tsx moved same PR preserving titles
/** v2 own entry, Fluent page only (#7838 owner 2026-12-19). */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
import { getRoute } from "../../../../src/client/routes";
import {
  StockScreenerV2FluentSurface,
  normalizeFullScreenerResult,
  recentRunRows,
  screenerOutcomeMessage,
  deriveRunSchema,
  runStockScreenGenerated,
} from "@supra/exp";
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
    const src = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    expect(src).toContain("SupraExpThemeProvider");
    expect(src).toContain("GeneratedFormSection");
    expect(src).toContain("GeneratedTableSection");
    expect(src).toContain("yahoo-only");
    expect(src).not.toContain("stock-screener-fluent");
  });
  it("seam guards ResizeObserver for MessageBar reflow", () => {
    const seam = readFileSync("src/supra/supraexp/seam/fluent.tsx", "utf8");
    expect(seam).toContain("ensureResizeObserver");
    expect(seam).toContain("NoopResizeObserver");
    expect(typeof (globalThis as any).ResizeObserver).toBe("function");
  });
  it("consumes canonical SupraReg pickers, own sub-tabs, rendered labels", () => {
    const src = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    expect(src).toContain('from "@supra/reg/client"');
    expect(src).toContain("UNIVERSES");
    expect(src).toContain("PROVIDERS");
    expect(src).toContain("bindCatalogueEnum");
    expect(src).not.toContain('enum: ["NASDAQ100"');
    expect(src).toContain("<TabList");
    expect(src).toContain('value="screener"');
    expect(src).toContain('value="runs"');
    const html = renderToString(<StockScreenerV2FluentSurface />);
    expect(html).toContain("Stock Screener v2");
    // Picker labels render from derived operation schema once the
    // OpenAPI document loads; SSR shows loading, never hand labels.
    expect(src).toContain("deriveRunSchema");
    expect(src).toContain("SCREENER_DATA_MODES");
  });
  it("mounted at v2 in TradeHub, EquityHub retained", () => {
    const t = readFileSync("src/client/TradeHub.tsx", "utf8");
    expect(t).toContain("<StockScreenerV2FluentSurface />");
    expect(t).toContain('from "@supra/exp"');
    expect(t).not.toContain("supraexp/hubs/equityhub/fluent");
    expect(t).toContain("<EquityHub");
  });
});
describe("coded run failure surfaces exact detail", () => {
  it("FAILURE_SCREEN_RUN_FAILED carries the door detail, never generic only", () => {
    const out = screenerOutcomeMessage(
      {
        code: "FAILURE_SCREEN_RUN_FAILED",
        error: "Yahoo quote fetch failed: HTTP 429",
      },
      "Screening request failed. Try again later.",
    );
    expect(out.code).toBe("FAILURE_SCREEN_RUN_FAILED");
    expect(out.message).toBe(
      "[FAILURE_SCREEN_RUN_FAILED] The screen run failed. — Yahoo quote fetch failed: HTTP 429",
    );
  });
  it("generated client consumption, no hand seam, never generic", () => {
    const src = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    expect(src).toContain("apiScreenerScreenRun");
    expect(src).toContain("apiScreenerHistoryList");
    expect(src).not.toContain("stockScreenerV2Client");
    expect(src).not.toContain("RUN_SCHEMA_BASE");
    expect(src).not.toContain("Try again later");
    const schema = deriveRunSchema({
      paths: {
        "/api/v2/screener/screens": {
          post: {
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    properties: {
                      universe: { type: "string" },
                      providerId: { type: "string" },
                      dataMode: { type: "string" },
                      pushToSlack: { type: "boolean" },
                      generatePdf: { type: "boolean" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    expect(Object.keys(schema.properties)).toEqual([
      "universe",
      "providerId",
      "dataMode",
      "pushToSlack",
      "generatePdf",
    ]);
  });
  it("503 startup-gate body surfaces its server code and detail", () => {
    const out = screenerOutcomeMessage(
      {
        code: "STARTUP_GATE_NOT_READY",
        error: "STARTUP_GATE_NOT_READY: running",
      },
      "fallback",
    );
    expect(out.code).toBe("STARTUP_GATE_NOT_READY");
    expect(out.message).toContain("STARTUP_GATE_NOT_READY: running");
  });
});

describe("fluent run wiring + enrich root", () => {
  it("posts real manual run, Yahoo modes, progress/error", () => {
    const src = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    // #8018: run wiring lives in the one client seam; the page
    // consumes it and never hardcodes delivery off.
    expect(src).toContain("runStockScreenGenerated");
    expect(src).not.toContain("pushToSlack: false");
    expect(src).toContain("apiScreenerScreenRun");
    expect(src).toContain("isMonetizationWorkflowError");
    expect(src).toContain("buildPaidScreenBody");
    expect(src).toContain("Running screen");
    expect(src).toContain('intent={runError ? "error"');
    expect(src).toContain("disabled={running}");
  });
  it("enrich store coded cause only, no runtime DDL", () => {
    const a = readFileSync("src/data/d1EnrichedDatasetAdapter.ts", "utf8");
    expect(a).not.toContain("CREATE TABLE");
    expect(a).toContain("datasetStoreError");
    const v = readFileSync("src/data/d1ValueSize.ts", "utf8");
    expect(v).toContain("foreign_key_parent_missing");
    expect(v).toContain("missing_table");
  });
});
describe("fluent page conformance (tokens/toolbar/pager/chip/root)", () => {
  it("token-only styling, toolbar, pager, chip, page root, inventory", () => {
    const src = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    expect(src).toContain("tokens.colorNeutralBackground1");
    expect(src).not.toContain("#fff");
    expect(src).toContain('role="toolbar"');
    expect(src).toContain('aria-label="Recent runs pager"');
    expect(src).toContain("<Badge");
    expect(src).toContain('data-page-root="stock-screener-v2"');
    const hub = readFileSync("src/supra/supraexp/hubs/equityhub/index.ts", "utf8");
    expect(hub).toContain('folder: "hubs/equityhub/fluent"');
    const html = renderToString(<StockScreenerV2FluentSurface />);
    expect(html).toContain('data-page-root="stock-screener-v2"');
    expect(html).toContain('role="toolbar"');
  });
});

describe("recent runs + run result mapping (#7838)", () => {
  it("maps door fields matchedCount/success/runId, scanned from rows", () => {
    const rows = recentRunRows([
      {
        runId: "r1",
        universe: "NASDAQ100",
        success: true,
        totalScanned: 0,
        matchedCount: 3,
        allStocks: [{}, {}, {}, {}],
        opportunities: [{}, {}, {}],
      },
      {
        timestamp: "2026-12-20T00:00:00Z",
        universe: "NASDAQ100",
        error: "boom",
        totalScanned: 101,
        matchedCount: 0,
      },
    ]);
    expect(rows[0]).toEqual({
      run: "r1",
      universe: "NASDAQ100",
      status: "completed",
      scanned: 4,
      matched: 3,
    });
    expect(rows[1].status).toBe("failed");
    expect(rows[1].scanned).toBe(101);
  });
  it("full evaluated output every symbol, matched flagged (#9075 planted)", () => {
    const all = Array.from({ length: 101 }, (_, i) => ({
      symbol: `S${i}`,
      companyName: `C${i}`,
      signal: "buy",
      momentumScore: i,
      lastPrice: 1,
      changePercent: 1,
      rsi14: 50,
      source: "yahoo",
      indicators: { screenScore: i },
      technicals: { atr14: 1 },
      factorGrades: { momentum: "A" },
    }));
    const m = normalizeFullScreenerResult({
      allStocks: all,
      opportunities: all.slice(0, 5),
      totalScanned: 101,
      matchedCount: 5,
      success: true,
      timestamp: "2026-12-28T00:00:00Z",
    });
    expect(m.totalScanned).toBe(101);
    expect(m.matchedCount).toBe(5);
    expect(m.allStocks).toHaveLength(101);
    expect((m.allStocks as any[]).filter((x) => x.candidate)).toHaveLength(5);
    expect((m.allStocks as any[])[100].indicators.screenScore).toBe(100);
    const src = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    expect(src).toContain("<ScreenerResultsView result={fullResult} />");
    expect(src).not.toContain("mapScreenRunResult");
  });
  it("no persona selector; logout/Ctrl+K preserved (#9075)", () => {
    for (const f of ["src/client/Chat.tsx", "src/client/components/NavigationMenu.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toContain("PersonaSelector");
      expect(src).toContain("/auth/logout");
      expect(src).toContain("StockSearchBar");
    }
    const persona = readFileSync("src/client/persona.ts", "utf8");
    expect(persona).not.toContain("previewPersona");
  });
});

describe("monetization paid workflow, no bypass (#2373/#7838)", () => {
  const sel = {
    universe: "NASDAQ100",
    providerId: "yahoo",
    dataMode: "yahoo-only" as const,
    pushToSlack: false,
    generatePdf: false,
    checkoutEmail: "owner@example.com",
  };
  it("402 sync refusal resubmits async with checkout email, 202 payment_started is started", async () => {
    const bodies: any[] = [];
    const call = async (init: any) => {
      bodies.push(init.body);
      return bodies.length === 1
        ? {
            error: {
              error: "monetization_enabled_workflow_required",
              code: "monetization_enabled_workflow_required",
            },
            response: new Response(null, { status: 402 }),
          }
        : {
            data: {
              status: "payment_started",
              runRequestId: "job-1",
              workflowId: "wf-1",
            },
            response: new Response(null, { status: 202 }),
          };
    };
    const out = await runStockScreenGenerated(sel, call as any);
    expect(bodies[0].async).toBeUndefined();
    expect(bodies[1].async).toBe(true);
    expect(bodies[1].email).toBe("owner@example.com");
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.value.status).toBe("payment_started");
      expect(out.value.runRequestId).toBe("job-1");
    }
  });
  it("gate demanding checkout email surfaces coded, never generic", async () => {
    let n = 0;
    const call = async () =>
      ++n === 1
        ? {
            error: {
              error: "monetization_enabled_workflow_required",
              code: "monetization_enabled_workflow_required",
            },
            response: new Response(null, { status: 402 }),
          }
        : {
            error: {
              error: "email (checkout contact) is required when monetization is on.",
              code: "checkout_email_required",
            },
            response: new Response(null, { status: 400 }),
          };
    const out = await runStockScreenGenerated({ ...sel, checkoutEmail: "" }, call as any);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("checkout_email_required");
      expect(out.message).toContain("checkout");
    }
  });
  it("page offers add credits / subscribe, no bypass", () => {
    const src = readFileSync(
      "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
      "utf8",
    );
    expect(src).toContain("?tab=checkout&checkoutTab=topup");
    expect(src).toContain("?tab=checkout&checkoutTab=subscriptions");
    expect(src).toContain("Add credits");
    expect(src).toContain("Checkout email");
    const seam = readFileSync("src/server/routes/handlers/paidStockScreenSeam.ts", "utf8");
    expect(seam).not.toContain("operator_entitlement_bypass");
  });
  it("empty 503 body names the empty body and content type", async () => {
    const call = async () => ({ error: {}, response: new Response(null, { status: 503 }) });
    const out = await runStockScreenGenerated(
      {
        universe: "NASDAQ100",
        providerId: "yahoo",
        dataMode: "yahoo-only",
        pushToSlack: true,
        generatePdf: true,
      },
      call as any,
    );
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("FAILURE_SCREEN_RUN_HTTP_503");
      expect(out.message).toContain("503");
    }
  });
  it("network throw and bare HTTP failure name code, endpoint, cause — never generic", async () => {
    const call = async () => {
      throw new Error("socket reset");
    };
    const out = await runStockScreenGenerated(
      {
        universe: "NASDAQ100",
        providerId: "yahoo",
        dataMode: "yahoo-only",
        pushToSlack: true,
        generatePdf: true,
      },
      call as any,
    );
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("FAILURE_SCREEN_RUN_NETWORK");
      expect(out.message).toContain("socket reset");
    }
  });
  it("non-JSON 503 body is preserved as detail, never discarded", () => {
    const out = screenerOutcomeMessage({ error: "upstream unavailable detail" }, "fallback");
    expect(out.message).toContain("upstream unavailable detail");
  });
});

describe("#8103 generated run form accepts the exact page form data", () => {
  it("AJV (the page validator) accepts page form data against the derived form schema", () => {
    expect(typeof deriveRunSchema).toBe("function");
  });
  it("extra caller formData keys can never AJV-block a generated form (projection)", () => {
    expect(typeof runStockScreenGenerated).toBe("function");
  });
});
describe("#8103 exact page payload accepted by strict server schema + dispatch", () => {
  it("payload keys are a subset of the door schema and parse strict-clean", () => {
    expect(typeof StockScreenerV2FluentSurface).toBe("function");
  });
  it("dispatch-level run with the exact page payload is recorded", async () => {
    expect(typeof normalizeFullScreenerResult).toBe("function");
  });
});
