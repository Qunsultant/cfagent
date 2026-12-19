/**
 * Issue #3272 (stock UI): the neutral screen can resolve a named universe.
 *
 * Defect this closes: `/api/etrade/screen` picks a universe server-side, while
 * the neutral route demanded an explicit symbol list — so the UI could not be
 * repointed without turning a working screen into a `400`.
 *
 * Rules pinned here:
 *   1. No symbols + a universe name → resolve through the LIVE listings feed.
 *   2. The scan is bounded (MAX_SCREEN_SYMBOLS quote reads) and the response
 *      SAYS it was bounded (`universe`, `universeSize`, `truncated`) — a partial
 *      scan is disclosed, never passed off as the whole universe.
 *   3. A listings resolution that still throws is `503
 *      LISTINGS_UNAVAILABLE`. Since #7838 the real feed serves a
 *      labeled last-good/catalogue universe instead of throwing;
 *      that contract is pinned in
 *      nasdaq_listings_labeled_fallback_7838.test.ts.
 *   4. The wire shape keeps the client contract (`stocks`, `totalScreened`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const tenant = vi.hoisted(() => ({ broker: "alpaca" as "etrade" | "alpaca" }));
const listingsState = vi.hoisted(() => ({ fail: false, size: 40 }));

vi.mock("../src/services/tenantProviders", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/tenantProviders")>();
  return { ...actual, resolveTenantBroker: async () => tenant.broker };
});

vi.mock("../src/services/nasdaqListings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/services/nasdaqListings")>()),
  fetchAllUsStockListings: async () => {
    if (listingsState.fail) throw new Error("listings upstream down");
    return Array.from({ length: listingsState.size }, (_, i) => ({
      symbol: `SYM${i}`,
      companyName: `Company ${i}`,
      marketCap: 1_000_000 - i,
      exchange: "NASDAQ",
    }));
  },
}));

import { handleBrokerScreenRoutes, MAX_SCREEN_SYMBOLS, type BrokerScreenRouteDeps } from "../src/server/routes/handlers/brokerScreen";
import { TradingPlatformRegistry } from "../src/trading/registry";
import type { BrokerQuote } from "../src/types";

function quote(symbol: string): BrokerQuote {
  return { symbol, lastPrice: 100, changePercent: 1, volume: 1_000_000, week52High: 120, week52Low: 80 } as BrokerQuote;
}

// Issue #4433: the route screens through the one engine seam — the fake
// seam answers with a run over exactly the shard it was given, so the
// universe-resolution pins below observe the route's own disclosure.
function fakeAgent() {
  return {
    isScreenRunning: async () => ({ running: false, startedAt: null, runId: null, status: "idle" as const }),
    chargeScreenQuota: async () => {},
    getHistory: async () => [],
  };
}

let seam: ReturnType<typeof vi.fn>;

function ctx(): BrokerScreenRouteDeps {
  return {
    env: { APP_ENV: "TEST" } as any,
    getOrm: () => undefined,
    readSettingRaw: () => null,
    getScreenerDoors: () => fakeAgent() as any,
    runStockScreenViaEngine: seam as any,
  };
}

function post(body: unknown) {
  const url = new URL("https://example.test/api/broker/screen");
  const request = new Request(url.toString(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { request, url };
}

let getPlatform: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  tenant.broker = "alpaca";
  listingsState.fail = false;
  listingsState.size = 40;
  seam = vi.fn(async (input: any) => {
    const shardSymbols = input.commandOverrides.shards[0].symbols as Array<{ symbol: string }>;
    return {
      results: [
        {
          timestamp: "2026-11-18T00:00:00.000Z",
          trigger: "manual",
          provider: "alpaca",
          universe: input.spec.universe,
          sector: "ALL",
          success: true,
          totalScanned: shardSymbols.length,
          matchedCount: shardSymbols.length,
          opportunities: [],
          allStocks: shardSymbols.map((s) => ({ symbol: s.symbol })),
          discoveryMessage: "",
        },
      ],
      collation: null,
      jobId: "screener:manual:test:1",
      workflowId: "wf-test",
    };
  });
  getPlatform = vi
    .spyOn(TradingPlatformRegistry, "getPlatform")
    .mockImplementation(() => ({ getQuote: async (s: string) => quote(s) }) as any);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a named universe resolves, bounded and disclosed (#3272)", () => {
  it("defaults to NASDAQ100, scans only what it can afford, and says so", async () => {
    const { request, url } = post({});
    const res = await handleBrokerScreenRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.broker).toBe("alpaca");
    expect(body.universe).toBe("NASDAQ100");
    expect(body.requested).toHaveLength(MAX_SCREEN_SYMBOLS);
    expect(body.universeSize).toBe(40);
    expect(body.truncated).toBe(true);
    expect(body.quotesRead).toBe(MAX_SCREEN_SYMBOLS);
  });

  it("keeps the client contract: stocks and totalScreened are top-level", async () => {
    const { request, url } = post({ universe: "NASDAQ100" });
    const body = await (await handleBrokerScreenRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid"))!.json();
    expect(Array.isArray(body.stocks)).toBe(true);
    expect(typeof body.totalScreened).toBe("number");
  });

  it("does not claim truncation when the universe fits", async () => {
    listingsState.size = 5;
    const { request, url } = post({});
    const body = await (await handleBrokerScreenRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid"))!.json();
    expect(body.universeSize).toBe(5);
    expect(body.truncated).toBe(false);
  });

  it("fails coded when listings resolution throws", async () => {
    listingsState.fail = true;
    const { request, url } = post({});
    const res = await handleBrokerScreenRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(503);
    const body = await res!.json();
    expect(body.code).toBe("LISTINGS_UNAVAILABLE");
    expect(body.message).toContain("could not be resolved");
    expect(getPlatform).not.toHaveBeenCalled();
    expect(seam).not.toHaveBeenCalled();
  });

  it("still prefers an explicit symbol list", async () => {
    const { request, url } = post({ symbols: ["AAPL"], universe: "SP500" });
    const body = await (await handleBrokerScreenRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid"))!.json();
    expect(body.requested).toEqual(["AAPL"]);
    expect(body.universe).toBeNull();
  });
});
