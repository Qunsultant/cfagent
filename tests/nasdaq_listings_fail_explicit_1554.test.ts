import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAllUsStockListings, __resetLastGoodListings } from "../src/services/nasdaqListings";
import { __resetQuoteCache } from "../src/services/quoteCache";
import { __resetDefaultBreakerRegistry } from "../src/breakers/createBreakerPorts";
import { getCuratedStockListings } from "../src/config/curatedStockUniverse";

/**
 * Issue #1554 (parent #913) originally required fail-explicit: no
 * provenance field meant substituted rows were indistinguishable from
 * live rows. Issue #7838 (owner report 2026-12-18) supersedes the
 * hard failure now that every row carries provenance: a failed or
 * empty live feed serves a LABELED curated catalogue (never silent,
 * never cached as live), so the screen proceeds with the source
 * named. Full pin: tests/nasdaq_listings_labeled_fallback_7838.test.ts.
 */
describe("Nasdaq listings fail-explicit (#1554, parent #913)", () => {
  // Issue #1745: the nasdaq breaker is shared per isolate, and this
  // file runs several failure cases before its success control —
  // without a reset the tripped breaker would (correctly) reject
  // the control. Resetting test state, not production behavior.
  beforeEach(() => { __resetQuoteCache(); __resetLastGoodListings(); __resetDefaultBreakerRegistry(); });

  it("serves labeled curated rows on live-feed failure, never as live", async () => {
    const fetcher = vi.fn(async () => { throw new Error("network down"); });
    const listings = await fetchAllUsStockListings(fetcher as typeof fetch, { retryDelayMs: 1 });
    expect(listings.length).toBeGreaterThan(0);
    expect(listings.every((l) => l.provenance?.source === "curated-catalogue")).toBe(true);
    // Fallback is never cached as live under nasdaq:listings:all: a
    // second call retries the feed and labels again.
    __resetQuoteCache();
    const again = await fetchAllUsStockListings(fetcher as typeof fetch, { retryDelayMs: 1 });
    expect(again.every((l) => l.provenance?.source === "curated-catalogue")).toBe(true);
  });

  it("serves labeled curated rows on a non-OK live response", async () => {
    const fetcher = vi.fn(async () => new Response("blocked", { status: 500 }));
    const listings = await fetchAllUsStockListings(fetcher as typeof fetch, { retryDelayMs: 1 });
    expect(listings.length).toBeGreaterThan(0);
    expect(listings[0].provenance?.source).toBe("curated-catalogue");
    expect(listings[0].provenance?.reason).toMatch(/HTTP 500/);
  });

  it("serves labeled curated rows on an empty live result", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      data: { totalrecords: 0, table: { rows: [] } },
    }), { status: 200 }));
    const listings = await fetchAllUsStockListings(fetcher as typeof fetch, { retryDelayMs: 1 });
    expect(listings.length).toBe(getCuratedStockListings().length);
    expect(listings.every((l) => l.provenance?.source === "curated-catalogue")).toBe(true);
  });

  it("control: a live success still returns live rows", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const exchange = url.searchParams.get("exchange");
      const rowsByExchange: Record<string, unknown[]> = {
        nasdaq: [{ symbol: "abc", name: "Alpha Corp", lastsale: "$25.50", netchange: "1.25", pctchange: "5.15%", marketCap: "25000000000" }],
        nyse: [{ symbol: "xyz", name: "Xray Inc", lastsale: "$80.00", netchange: "-2.00", pctchange: "-2.44%", marketCap: "80000000000" }],
        amex: [{ symbol: "etf", name: "Example ETF", lastsale: "$40.00", netchange: "0.10", pctchange: "0.25%", marketCap: "1000000000" }],
      };
      return new Response(JSON.stringify({
        data: {
          totalrecords: rowsByExchange[exchange || ""]?.length || 0,
          table: { rows: rowsByExchange[exchange || ""] || [] },
        },
      }), { status: 200 });
    });
    const listings = await fetchAllUsStockListings(fetcher as typeof fetch);
    expect(listings.map((l) => l.symbol)).toEqual(["ABC", "XYZ", "ETF"]);
  });
});
