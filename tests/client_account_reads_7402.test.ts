/**
 * Issue #7402 (S1): the account list reads go neutral.
 *
 * The four list fetches run through the selector family, and the neutral
 * envelopes are unwrapped in `brokerPortfolio.ts` — the legacy envelope
 * (`{ count, <key> }`) and the neutral envelope
 * (`{ broker, environment, <key> }`) both land as rows, and a top-level
 * array is accepted too. Transactions are the exception: the neutral
 * leg returns activities in the broker's own vocabulary, so the client
 * maps them onto transaction rows (decision D3) instead of a new server
 * route.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  resetTenantProvidersStateForTest,
  setTenantProvidersStateForTest,
} from "../src/client/tenantProviders";
import {
  activitiesFromPayload,
  alertsFromPayload,
  remoteOrdersFromPayload,
  transactionsFromPayload,
  watchlistsFromPayload,
} from "../src/client/brokerPortfolio";
import {
  activityToTransaction,
  fetchAlerts,
  fetchRemoteOrders,
  fetchTransactions,
  fetchWatchlists,
} from "../src/client/accountApi";

const { mockFetch } = vi.hoisted(() => ({ mockFetch: vi.fn() }));
vi.mock("../src/client/apiFetch", () => ({ apiFetch: mockFetch }));

function jsonResponse(payload: unknown) {
  return { ok: true, json: async () => payload };
}

beforeEach(() => {
  mockFetch.mockReset();
  resetTenantProvidersStateForTest();
});

afterEach(() => {
  resetTenantProvidersStateForTest();
});

describe("account list unwraps (#7402 S1)", () => {
  it("alertsFromPayload reads the neutral envelope, the legacy envelope, and a bare array", () => {
    const row = { id: 1, createTime: 1700000000000, subject: "Fill", status: "UNREAD" };
    expect(alertsFromPayload({ broker: "alpaca", environment: "paper", alerts: [row] })).toEqual([row]);
    expect(alertsFromPayload({ count: 1, alerts: [row] })).toEqual([row]);
    expect(alertsFromPayload([row])).toEqual([row]);
    expect(alertsFromPayload({})).toEqual([]);
    expect(alertsFromPayload(null)).toEqual([]);
  });

  it("watchlistsFromPayload reads the neutral envelope, the legacy envelope, and a bare array", () => {
    const row = { watchlistId: "w1", name: "Core", symbols: ["AAPL"] };
    expect(watchlistsFromPayload({ broker: "alpaca", environment: "paper", watchlists: [row] })).toEqual([row]);
    expect(watchlistsFromPayload({ count: 1, watchlists: [row] })).toEqual([row]);
    expect(watchlistsFromPayload([row])).toEqual([row]);
    expect(watchlistsFromPayload({})).toEqual([]);
    expect(watchlistsFromPayload("nope")).toEqual([]);
  });

  it("remoteOrdersFromPayload reads the neutral envelope, the legacy envelope, and a bare array", () => {
    const row = { orderId: "o1", orderType: "market", status: "OPEN" };
    expect(remoteOrdersFromPayload({ broker: "alpaca", environment: "paper", status: "all", orders: [row] })).toEqual([row]);
    expect(remoteOrdersFromPayload({ count: 1, orders: [row] })).toEqual([row]);
    expect(remoteOrdersFromPayload([row])).toEqual([row]);
    expect(remoteOrdersFromPayload({})).toEqual([]);
  });

  it("activitiesFromPayload reads the neutral envelope and a bare array", () => {
    const row = { activityId: "a1", activityType: "FILL", activityDate: 1700000000000 };
    expect(activitiesFromPayload({ broker: "alpaca", environment: "paper", activities: [row] })).toEqual([row]);
    expect(activitiesFromPayload([row])).toEqual([row]);
    expect(activitiesFromPayload({})).toEqual([]);
    expect(activitiesFromPayload(null)).toEqual([]);
  });

  it("transactionsFromPayload reads only the legacy envelope", () => {
    const row = { transactionId: "t1", accountId: "a", transactionDate: 1700000000000, amount: 5, description: "d", transactionType: "FILL" };
    expect(transactionsFromPayload({ count: 1, transactions: [row] })).toEqual([row]);
    expect(transactionsFromPayload({ broker: "alpaca", environment: "paper", activities: [] })).toEqual([]);
  });
});

describe("activityToTransaction (#7402 S1, D3)", () => {
  it("maps a fill onto the transaction row the panel renders", () => {
    const row = activityToTransaction({
      activityId: "a1",
      activityType: "FILL",
      activityDate: 1700000000000,
      symbol: "AAPL",
      quantity: 10,
      price: 150.25,
      netAmount: -1502.5,
    });
    expect(row.transactionId).toBe("a1");
    expect(row.transactionType).toBe("FILL");
    expect(row.transactionDate).toBe(1700000000000);
    expect(row.amount).toBe(-1502.5);
    expect(row.description).toBe("FILL AAPL × 10 @ 150.25");
    // The neutral read carries no account id and the panel never renders
    // it — empty, never invented.
    expect(row.accountId).toBe("");
  });

  it("normalizes a seconds-scale date and defaults a missing amount to zero", () => {
    const row = activityToTransaction({ activityId: "a2", activityType: "DIV", activityDate: 1700000000 });
    expect(row.transactionDate).toBe(1700000000000);
    expect(row.amount).toBe(0);
    expect(row.description).toBe("DIV");
  });
});

describe("account list fetches through the selectors (#7402 S1)", () => {
  it("fetchAlerts calls the neutral route for a non-etrade tenant and normalizes createTime", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ broker: "alpaca", environment: "paper", alerts: [{ id: 1, createTime: 1700000000, subject: "Fill", status: "UNREAD" }] }),
    );
    const data = await fetchAlerts("paper");
    expect(mockFetch).toHaveBeenCalledWith("/api/broker/alerts", expect.objectContaining({ headers: { "x-environment": "paper" } }));
    expect(data.count).toBe(1);
    expect(data.alerts[0].createTime).toBe(1700000000000);
  });

  it("fetchAlerts keeps the legacy route for an etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "etrade" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ count: 1, alerts: [{ id: 1, createTime: 1700000000000, subject: "Fill", status: "UNREAD" }] }),
    );
    const data = await fetchAlerts("paper");
    expect(mockFetch).toHaveBeenCalledWith("/api/etrade/alerts?count=50", expect.anything());
    expect(data.alerts).toHaveLength(1);
  });

  it("fetchTransactions maps neutral activities onto transaction rows, newest first", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        broker: "alpaca",
        environment: "paper",
        activities: [
          { activityId: "old", activityType: "DIV", activityDate: 1699000000000, symbol: "MSFT", netAmount: 12.5 },
          { activityId: "new", activityType: "FILL", activityDate: 1700000000000, symbol: "AAPL", quantity: 2, price: 100, netAmount: -200 },
        ],
      }),
    );
    const data = await fetchTransactions("paper");
    expect(mockFetch).toHaveBeenCalledWith("/api/broker/activities", expect.anything());
    expect(data.count).toBe(2);
    expect(data.transactions.map((t) => t.transactionId)).toEqual(["new", "old"]);
    expect(data.transactions[0].description).toBe("FILL AAPL × 2 @ 100");
    expect(data.transactions[1].amount).toBe(12.5);
  });

  it("fetchTransactions keeps the legacy rows as-is for an etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "etrade" });
    const row = { transactionId: "t1", accountId: "a", transactionDate: 1700000000000, amount: 5, description: "d", transactionType: "FILL" };
    mockFetch.mockResolvedValueOnce(jsonResponse({ count: 1, transactions: [row] }));
    const data = await fetchTransactions("paper");
    expect(mockFetch).toHaveBeenCalledWith("/api/etrade/transactions?count=50&sortOrder=DESC", expect.anything());
    expect(data.transactions).toEqual([row]);
  });

  it("fetchWatchlists calls the neutral route for a non-etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ broker: "alpaca", environment: "paper", watchlists: [{ watchlistId: "w1", name: "Core", symbols: ["AAPL"] }] }),
    );
    const data = await fetchWatchlists("paper");
    expect(mockFetch).toHaveBeenCalledWith("/api/broker/watchlists", expect.anything());
    expect(data.watchlists).toHaveLength(1);
  });

  it("fetchRemoteOrders calls the neutral history route for a non-etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ broker: "alpaca", environment: "paper", status: "all", orders: [{ orderId: "o1", orderType: "market", status: "OPEN" }] }),
    );
    const data = await fetchRemoteOrders("paper");
    expect(mockFetch).toHaveBeenCalledWith("/api/broker/orders/history?status=all", expect.anything());
    expect(data.orders).toHaveLength(1);
  });
});
