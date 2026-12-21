/**
 * Issue #6683 — the sector filter accepts sector-* ids (#5515).
 *
 * The Equity Hub's Sector select now submits the 11 GICS sector-* ids
 * (`sector-information-technology`, ...). The screener's sector check
 * compares against GICS display names ("Information Technology", ...),
 * so a sector-* id is resolved to its GICS name first — a legacy
 * display name passes through unchanged, so old filters keep working.
 */
import { describe, it, expect } from "vitest";
import { DynamicMarketScreener } from "../src/trading/screener";
import type { ScreenedStockItem } from "../src/types";

function makeItem(overrides: Partial<ScreenedStockItem> = {}): ScreenedStockItem {
  return {
    symbol: "TEST",
    companyName: "Test Co",
    lastPrice: 100,
    price: 100,
    change: 1,
    changePercent: 1,
    bid: 99,
    ask: 101,
    volume: 1_000_000,
    open: 99,
    high: 101,
    low: 98,
    timestamp: "2026-10-26T00:00:00.000Z",
    macdSignal: "MACD unavailable from listing feed",
    signal: "RANGE_BOUND",
    technicalSignal: "RSI neutral",
    momentumScore: 50,
    highlightReason: "Test Co market listing",
    ...overrides,
  } as ScreenedStockItem;
}

function screen(items: ScreenedStockItem[], filter: Record<string, unknown>) {
  return new DynamicMarketScreener(items).screenStocks(filter as never);
}

describe("#6683 sector filter accepts sector-* ids", () => {
  it("a sector-* id matches the stock whose sector is that GICS name", () => {
    const items = [
      makeItem({ symbol: "HLTH", companyName: "Health Corp", sector: "Health Care" }),
      makeItem({ symbol: "TECH", companyName: "Tech Corp", sector: "Information Technology" }),
      makeItem({ symbol: "ENRG", companyName: "Energy Corp", sector: "Energy" }),
    ];
    const health = screen(items, { sector: "sector-health-care" });
    expect(health.stocks.map((s) => s.symbol)).toEqual(["HLTH"]);
    const tech = screen(items, { sector: "sector-information-technology" });
    expect(tech.stocks.map((s) => s.symbol)).toEqual(["TECH"]);
    const energy = screen(items, { sector: "sector-energy" });
    expect(energy.stocks.map((s) => s.symbol)).toEqual(["ENRG"]);
  });

  it("a legacy display name still matches (backward compatible)", () => {
    const items = [
      makeItem({ symbol: "HLTH", companyName: "Health Corp", sector: "Health Care" }),
      makeItem({ symbol: "TECH", companyName: "Tech Corp", sector: "Information Technology" }),
    ];
    expect(screen(items, { sector: "Technology" }).stocks.map((s) => s.symbol)).toEqual(["TECH"]);
    expect(screen(items, { sector: "Health Care" }).stocks.map((s) => s.symbol)).toEqual(["HLTH"]);
  });

  it("ALL still means no sector filter", () => {
    const items = [
      makeItem({ symbol: "HLTH", companyName: "Health Corp", sector: "Health Care" }),
      makeItem({ symbol: "TECH", companyName: "Tech Corp", sector: "Information Technology" }),
    ];
    expect(screen(items, { sector: "ALL" }).stocks).toHaveLength(2);
  });
});
