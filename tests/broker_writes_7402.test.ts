/**
 * Issue #7402 (S2): the neutral account detail + write routes.
 *
 * What these tests defend:
 *   1. The SELECTED broker serves the detail/write; the registry is
 *      never asked for another broker.
 *   2. A broker that does not declare the capability is a coded 501
 *      naming that broker — not an empty detail, not a silent no-op.
 *   3. A declared capability the platform does not implement is the
 *      distinct not-implemented 501, never provider_unsupported.
 *   4. A null detail with a recorded error is a coded 502; a genuine
 *      not-found keeps the 404.
 *   5. The kill switch is authoritative on the server: OFF answers
 *      FEATURE_DISABLED without touching the broker at all.
 *
 * Harness follows tests/broker_reads_2853.test.ts: the handler is
 * called directly, the tenant broker is mocked at its single source,
 * and the platform is a spy on the registry.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const tenant = vi.hoisted(() => ({ broker: "alpaca" as "etrade" | "alpaca" | "public" | "tastytrade" }));

vi.mock("../src/services/tenantProviders", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/tenantProviders")>();
  return { ...actual, resolveTenantBroker: async () => tenant.broker };
});

import { handleBrokerWritesRoutes, type BrokerWritesRouteDeps } from "../src/server/routes/handlers/brokerWrites";
import { TradingPlatformRegistry } from "../src/trading/registry";

const BASE = "https://example.test/api";

function ctx(vars: Record<string, string> = { FEATURE_BROKER_PANEL_CONTRACT: "1" }): BrokerWritesRouteDeps {
  return {
    env: { APP_ENV: "TEST", ...vars } as any,
    getOrm: () => undefined,
    readSettingRaw: (key: string) => (key === "etrade:environment" ? "TEST" : null),
  };
}

function req(path: string, method = "GET", body?: unknown) {
  const url = new URL(`${BASE}${path}`);
  return {
    request: new Request(url.toString(), {
      method,
      ...(body !== undefined
        ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }
        : {}),
    }),
    url,
  };
}

const platform = {
  getAlertDetails: vi.fn(async (id: string | number) => ({
    id,
    createTime: 1780000000000,
    subject: "Fill",
    msgText: "Filled.",
  })),
  deleteAlert: vi.fn(async () => ({ success: true, message: "Deleted." })),
  getTransactionDetails: vi.fn(async (id: string) => ({
    transactionId: id,
    accountId: "a",
    transactionDate: 1780000000000,
    amount: -200,
    description: "FILL AAPL × 2 @ 100",
  })),
  createWatchlist: vi.fn(async (params: { name: string; symbols: string[] }) => ({
    watchlistId: "w1",
    name: params.name,
    symbols: params.symbols,
  })),
  saveWatchlist: vi.fn(async (params: { name: string; symbols: string[] }) => ({
    watchlistId: "w1",
    name: params.name,
    symbols: params.symbols,
  })),
  deleteWatchlist: vi.fn(async () => ({ success: true })),
  getLastError: vi.fn(() => undefined as string | undefined),
};

let getPlatform: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  tenant.broker = "etrade";
  vi.clearAllMocks();
  getPlatform = vi.spyOn(TradingPlatformRegistry, "getPlatform").mockImplementation(() => platform as any);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the writes do not capture other paths (#7402 S2)", () => {
  it("returns null for a path it does not own", async () => {
    const { request, url } = req("/portfolio/accounts");
    expect(await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid")).toBeNull();
    expect(getPlatform).not.toHaveBeenCalled();
  });

  it("returns null for the list read the reads handler owns", async () => {
    const { request, url } = req("/broker/watchlists");
    expect(await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid")).toBeNull();
    expect(getPlatform).not.toHaveBeenCalled();
  });

  it("returns null for a method it does not serve", async () => {
    const { request, url } = req("/broker/transactions/t1", "DELETE");
    expect(await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid")).toBeNull();
    expect(getPlatform).not.toHaveBeenCalled();
  });
});

describe("the selected broker serves the detail + write (#7402 S2)", () => {
  it("returns the selected broker's alert detail and names broker and environment", async () => {
    const { request, url } = req("/broker/alerts/7");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.broker).toBe("etrade");
    expect(body.alert.subject).toBe("Fill");
    expect(getPlatform.mock.calls[0][0]).toBe("etrade");
    expect(platform.getAlertDetails).toHaveBeenCalledWith("7");
  });

  it("deletes the alert and reports success", async () => {
    const { request, url } = req("/broker/alerts/7", "DELETE");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(200);
    expect((await res!.json()).success).toBe(true);
    expect(platform.deleteAlert).toHaveBeenCalledWith("7");
  });

  it("answers a failed delete with 400, not a silent success", async () => {
    platform.deleteAlert.mockResolvedValueOnce({ success: false, message: "Already gone." });
    const { request, url } = req("/broker/alerts/7", "DELETE");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(400);
    expect((await res!.json()).success).toBe(false);
  });

  it("returns the selected broker's transaction detail", async () => {
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/transactions/a1");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.broker).toBe("alpaca");
    expect(body.transaction.transactionId).toBe("a1");
    expect(getPlatform.mock.calls[0][0]).toBe("alpaca");
  });

  it("creates a watchlist and echoes the row", async () => {
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/watchlists", "POST", { name: "Core", symbols: ["AAPL"] });
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.broker).toBe("alpaca");
    expect(body.watchlist.name).toBe("Core");
    expect(platform.createWatchlist).toHaveBeenCalledWith({ name: "Core", symbols: ["AAPL"] });
  });

  it("saves a watchlist by name from the path", async () => {
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/watchlists/Core", "POST", { symbols: ["AAPL", "MSFT"] });
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(200);
    expect((await res!.json()).watchlist.symbols).toEqual(["AAPL", "MSFT"]);
    expect(platform.saveWatchlist).toHaveBeenCalledWith({ name: "Core", symbols: ["AAPL", "MSFT"] });
  });

  it("deletes a watchlist and reports success", async () => {
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/watchlists/w1", "DELETE");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(200);
    expect((await res!.json()).success).toBe(true);
    expect(platform.deleteWatchlist).toHaveBeenCalledWith("w1");
  });
});

describe("an undeclared capability is a coded 501 naming the broker (#7402 S2)", () => {
  it("refuses alert detail for a broker without alerts", async () => {
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/alerts/7");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(501);
    const body = await res!.json();
    expect(body.code).toBe("provider_unsupported");
    expect(body.broker).toBe("alpaca");
    expect(getPlatform).not.toHaveBeenCalled();
  });

  it("refuses transaction detail for a broker without account activity", async () => {
    tenant.broker = "tastytrade";
    const { request, url } = req("/broker/transactions/a1");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(501);
    expect((await res!.json()).broker).toBe("tastytrade");
    expect(getPlatform).not.toHaveBeenCalled();
  });

  it("refuses watchlist writes for a broker without watchlists", async () => {
    tenant.broker = "public";
    const { request, url } = req("/broker/watchlists", "POST", { name: "Core", symbols: ["AAPL"] });
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(501);
    expect((await res!.json()).broker).toBe("public");
    expect(getPlatform).not.toHaveBeenCalled();
  });
});

describe("a declared capability the platform omits is the not-implemented 501 (#7402 S2)", () => {
  it("answers BROKER_CAPABILITY_NOT_IMPLEMENTED for a missing detail method", async () => {
    getPlatform.mockImplementation(() => ({ ...platform, getAlertDetails: undefined }) as any);
    const { request, url } = req("/broker/alerts/7");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(501);
    const body = await res!.json();
    expect(body.code).toBe("BROKER_CAPABILITY_NOT_IMPLEMENTED");
    expect(body.broker).toBe("etrade");
  });

  it("answers BROKER_CAPABILITY_NOT_IMPLEMENTED for a missing write method", async () => {
    tenant.broker = "alpaca";
    getPlatform.mockImplementation(() => ({ ...platform, createWatchlist: undefined }) as any);
    const { request, url } = req("/broker/watchlists", "POST", { name: "Core", symbols: ["AAPL"] });
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(501);
    expect((await res!.json()).code).toBe("BROKER_CAPABILITY_NOT_IMPLEMENTED");
  });
});

describe("null details split genuine not-found from upstream failure (#7402 S2)", () => {
  it("answers 404 when the detail is null with no recorded error", async () => {
    platform.getAlertDetails.mockResolvedValueOnce(null);
    const { request, url } = req("/broker/alerts/7");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(404);
  });

  it("answers a coded 502 when the detail is null with a recorded error", async () => {
    platform.getAlertDetails.mockResolvedValueOnce(null);
    platform.getLastError.mockReturnValueOnce("the upstream session expired");
    const { request, url } = req("/broker/alerts/7");
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(502);
    const body = await res!.json();
    expect(body.code).toBe("BROKER_ALERT_DETAIL_FAILED");
    expect(body.broker).toBe("etrade");
  });

  it("answers a coded 502 when the platform throws", async () => {
    platform.createWatchlist.mockRejectedValueOnce(new Error("upstream refused"));
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/watchlists", "POST", { name: "Core", symbols: ["AAPL"] });
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(502);
    expect((await res!.json()).code).toBe("BROKER_WATCHLIST_CREATE_FAILED");
  });
});

describe("request validation (#7402 S2)", () => {
  it("answers 400 for a nameless watchlist create", async () => {
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/watchlists", "POST", { name: "   ", symbols: ["AAPL"] });
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(400);
    expect(platform.createWatchlist).not.toHaveBeenCalled();
  });

  it("answers 400 for a symbol-less watchlist save", async () => {
    tenant.broker = "alpaca";
    const { request, url } = req("/broker/watchlists/Core", "POST", { symbols: [] });
    const res = await handleBrokerWritesRoutes(undefined, undefined, ctx(), request, url, url.pathname, "sid");
    expect(res!.status).toBe(400);
    expect(platform.saveWatchlist).not.toHaveBeenCalled();
  });
});

describe("the neutral writes are wired (#7402 S2)", () => {
  it("serves the detail + write paths and gates them on the declared capabilities", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(__dirname, "../src/server/routes/handlers/brokerWrites.ts"), "utf8");
    expect(src).toContain('segmentAfter(path, "/broker/alerts")');
    expect(src).toContain('segmentAfter(path, "/broker/transactions")');
    expect(src).toContain('segmentAfter(path, "/broker/watchlists")');
    expect(src).toContain('brokerSupports(broker, "alerts")');
    expect(src).toContain('brokerSupports(broker, "accountActivity")');
    expect(src).toContain('brokerSupports(broker, "watchlists")');
    expect(src).toContain("platform.getAlertDetails(");
    expect(src).toContain("platform.deleteAlert(");
    expect(src).toContain("platform.getTransactionDetails(");
    expect(src).toContain("platform.createWatchlist(");
    expect(src).toContain("platform.saveWatchlist(");
    expect(src).toContain("platform.deleteWatchlist(");
  });
});

describe("the flag gate is authoritative (#7402 S2)", () => {
  it("answers FEATURE_DISABLED without touching the broker", async () => {
    const { request, url } = req("/broker/alerts/7");
    const res = await handleBrokerWritesRoutes(
      undefined,
      undefined,
      ctx({ FEATURE_BROKER_PANEL_CONTRACT: "0" }),
      request,
      url,
      url.pathname,
      "sid",
    );
    expect(res!.status).toBe(503);
    expect((await res!.json()).code).toBe("FEATURE_DISABLED");
    expect(getPlatform).not.toHaveBeenCalled();
  });
});
