import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchAllUsStockListings,
  listingProvenanceLabel,
  __resetLastGoodListings,
} from "../src/services/nasdaqListings";
import { __resetQuoteCache } from "../src/services/quoteCache";
import { __resetDefaultBreakerRegistry } from "../src/breakers/createBreakerPorts";
import { resolveUniverseSymbols } from "../src/trading/stockQuoteSource";
import { NeutralMarketScreener } from "../src/trading/neutralMarketScreener";

/**
 * Issue #7838, owner report 2026-12-18: the current screen hard-failed
 * with "The NASDAQ100 universe could not be resolved (Live Nasdaq
 * listings feed failed: ... timed out ...; no static universe was
 * substituted.)". The generated screen must not do that: bounded
 * retry, then a labeled last-good universe, then a labeled curated
 * catalogue — provenance on every row, never silent substitution,
 * never a hard failure while a labeled universe exists. This
 * supersedes #1554's fail-explicit rule, whose premise (no provenance
 * field) no longer holds.
 */
const liveRow = {
  symbol: "NVDA",
  name: "NVIDIA Corporation",
  lastsale: "$129.00",
  netchange: "1.00",
  pctchange: "0.78%",
  marketCap: "3170000000000",
  sector: "Technology",
};
const liveFetcher = async () =>
  new Response(
    JSON.stringify({ data: { totalrecords: 1, table: { rows: [liveRow] } } }),
    { status: 200 },
  );
const timeoutFetcher = async () => {
  throw new Error("The operation was aborted due to timeout");
};

describe("Nasdaq listings labeled fallback (#7838)", () => {
  beforeEach(() => {
    __resetQuoteCache();
    __resetLastGoodListings();
    __resetDefaultBreakerRegistry();
  });

  it("retries a timed-out page and then serves live rows", async () => {
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls <= 3) throw new Error("The operation was aborted due to timeout");
      return liveFetcher();
    };
    const listings = await fetchAllUsStockListings(flaky as typeof fetch, {
      retryDelayMs: 1,
    });
    expect(listings.some((l) => l.symbol === "NVDA")).toBe(true);
    expect(listings[0].provenance?.source).toBe("live");
    expect(calls).toBeGreaterThan(3);
  });

  it("planted timeout, cold start: resolves labeled curated catalogue, NASDAQ100 proceeds", async () => {
    vi.stubGlobal("fetch", timeoutFetcher);
    try {
      const resolved = await resolveUniverseSymbols("NASDAQ100", 25);
      expect(resolved.symbols.length).toBeGreaterThan(0);
      expect(resolved.provenanceLabel).toMatch(/curated index-membership catalogue/);
      expect(resolved.provenanceLabel).toMatch(/timed out/);
      expect(resolved.listings[0].provenance?.source).toBe("curated-catalogue");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("planted timeout after a live sweep: serves labeled last-good universe", async () => {
    const live = await fetchAllUsStockListings(liveFetcher as typeof fetch);
    expect(live[0].provenance?.source).toBe("live");
    __resetQuoteCache();
    __resetDefaultBreakerRegistry();
    const listings = await fetchAllUsStockListings(timeoutFetcher as typeof fetch, {
      retryDelayMs: 1,
    });
    expect(listings.map((l) => l.symbol)).toContain("NVDA");
    expect(listings[0].provenance?.source).toBe("last-good-cache");
    expect(listingProvenanceLabel(listings)).toMatch(/last-good listings cached as of/);
  });

  it("neutral screen proceeds on the labeled universe instead of no_universe", async () => {
    vi.stubGlobal("fetch", timeoutFetcher);
    try {
      const screener = new NeutralMarketScreener({
        quoteSource: {
          getQuote: async (symbol: string) =>
            ({
              symbol,
              lastPrice: 100,
              bid: 99,
              ask: 101,
              change: 1,
              changePercent: 1,
              volume: 1000000,
            }) as never,
        },
      });
      const result = await screener.screenMarkets({ universe: "NASDAQ100" });
      expect(result.status).not.toBe("no_universe");
      expect(result.totalScanned).toBeGreaterThan(0);
      expect(result.filterSummary).toMatch(/curated index-membership catalogue/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
