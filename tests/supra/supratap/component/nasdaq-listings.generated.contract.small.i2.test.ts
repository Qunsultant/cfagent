/**
 * Generated mirrored contract (#8621): retired flat manual test
 * tests/nasdaq_listings.test.ts moved into the mirrored generated
 * suite preserving its titles on generated equivalence (#8643).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAllUsStockListings } from "@supra/tap";
import { __resetQuoteCache } from "../../../../src/services/quoteCache";

describe("dynamic all-exchange stock listings", () => {
  // #411: fetchAllUsStockListings is cached in memory; each case stubs its
  // own fetcher, so every case must start from a cold cache.
  beforeEach(() => { __resetQuoteCache(); });
  it("loads and normalizes Nasdaq, NYSE, and AMEX rows without a static ticker universe", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const exchange = url.searchParams.get("exchange");
      const rowsByExchange: Record<string, unknown[]> = {
        nasdaq: [{ symbol: "abc", name: "Alpha Corp Common Stock", lastsale: "$25.50", netchange: "1.25", pctchange: "5.15%", marketCap: "25,000,000,000" }],
        nyse: [{ symbol: "xyz", name: "Xray Inc Common Stock", lastsale: "$80.00", netchange: "-2.00", pctchange: "-2.44%", marketCap: "80,000,000,000" }],
        amex: [{ symbol: "etf", name: "Example ETF", lastsale: "$40.00", netchange: "0.10", pctchange: "0.25%", marketCap: "1,000,000,000" }],
      };
      return new Response(JSON.stringify({
        data: {
          totalrecords: rowsByExchange[exchange || ""]?.length || 0,
          table: { rows: rowsByExchange[exchange || ""] || [] },
        },
      }), { status: 200 });
    });

    const listings = await fetchAllUsStockListings(fetcher as typeof fetch);

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(listings.map((listing) => listing.symbol)).toEqual(["ABC", "XYZ", "ETF"]);
    expect(listings.map((listing) => listing.exchange)).toEqual(["nasdaq", "nyse", "amex"]);
    expect(listings[0].lastPrice).toBe(25.5);
    expect(listings[0].changePercent).toBe(5.15);
    expect(listings[0].marketCap).toBe(25_000_000_000);
  });

  it("skips invalid symbols but retains valid membership rows without a last sale", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      data: {
        totalrecords: 2,
        table: { rows: [
          { symbol: "", name: "Missing symbol", lastsale: "$10.00" },
          { symbol: "ZERO", name: "No current price", lastsale: "-" },
        ] },
      },
    }), { status: 200 }));

    const listings = await fetchAllUsStockListings(fetcher as typeof fetch);
    expect(listings.map((listing) => listing.symbol)).toEqual(["ZERO"]);
    expect(listings[0].lastPrice).toBeUndefined();
  });
});

/** Consolidated verbatim from retired flat manual test tests/nasdaq_listings_cache.test.ts, titles preserved. */
/**
 * Issue #411 — the Nasdaq listings fetch (one paged sweep per exchange for
 * the full US universe) is cached for 5 minutes in memory instead of being
 * re-run on every screener pass.
 */
let fetcherCalls = 0;
const row = {
  symbol: "NVDA",
  name: "NVIDIA Corporation",
  lastsale: "$129.00",
  netchange: "1.00",
  pctchange: "0.78%",
  marketCap: "3170000000000",
  sector: "Technology",
};
const fetcher = async () => {
  fetcherCalls += 1;
  return {
    ok: true,
    status: 200,
    json: async () => ({ data: { totalrecords: "1", table: { rows: [row] } } }),
  } as unknown as Response;
};

describe("Nasdaq listings cache (#411)", () => {
  beforeEach(() => {
    __resetQuoteCache();
    fetcherCalls = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    __resetQuoteCache();
  });

  it("serves repeat sweeps from the cache instead of refetching", async () => {
    const first = await fetchAllUsStockListings(fetcher as any);
    const afterFirst = fetcherCalls;
    expect(afterFirst).toBeGreaterThan(0);
    expect(first.some((l) => l.symbol === "NVDA")).toBe(true);
    const second = await fetchAllUsStockListings(fetcher as any);
    expect(second).toEqual(first);
    expect(fetcherCalls).toBe(afterFirst);
  });

  it("refetches after the 5-minute TTL", async () => {
    await fetchAllUsStockListings(fetcher as any);
    const afterFirst = fetcherCalls;
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await fetchAllUsStockListings(fetcher as any);
    expect(fetcherCalls).toBeGreaterThan(afterFirst);
  });
});
