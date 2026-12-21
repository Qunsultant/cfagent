/** v2 own entry, Fluent page only (#7838 owner 2026-12-19). */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
import { getRoute } from "../src/client/routes";
import { StockScreenerV2FluentSurface } from "@supra/exp";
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
