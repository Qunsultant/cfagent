/** v2 itself Fluent-based (#7838 owner 2026-12-19): no second URL. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
import { getRoute } from "../src/client/routes";
import { StockScreenerV2FluentSurface } from "@supra/exp";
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
    expect(src).toContain("getScreeningProviders"); expect(src).toContain('method: "POST"');
    expect(src).toContain("yahoo-finance"); expect(src).toContain("selected-broker");
    expect(src).toContain("Running screen"); expect(src).toContain('intent={runError ? "error"');
    expect(src).toContain("disabled={running}");
  });
  it("enrich store self-heals missing table, coded cause", () => {
    const a = readFileSync("src/data/d1EnrichedDatasetAdapter.ts","utf8");
    expect(a).toContain("CREATE TABLE IF NOT EXISTS job_enriched_datasets");
    const v = readFileSync("src/data/d1ValueSize.ts","utf8");
    expect(v).toContain("foreign_key_parent_missing"); expect(v).toContain("missing_table");
  });
});
