/**
 * Issue #7402 (S2): the account detail + write calls go neutral.
 *
 * The six calls run through the selector family, and the neutral
 * envelopes are unwrapped in `brokerPortfolio.ts` — the legacy direct
 * shape and the neutral `{ broker, environment, <key> }` envelope both
 * land as the same detail or row. The delete's `success` sits top-level
 * in both shapes, so it needs no unwrap.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  resetTenantProvidersStateForTest,
  setTenantProvidersStateForTest,
} from "../src/client/tenantProviders";
import {
  alertDetailsFromPayload,
  transactionDetailsFromPayload,
} from "../src/client/brokerPortfolio";
import {
  createWatchlist,
  deleteAlert,
  deleteWatchlist,
  fetchAlertDetails,
  fetchTransactionDetails,
  saveScreenAsWatchlist,
} from "../src/client/accountApi";

const { mockFetch } = vi.hoisted(() => ({ mockFetch: vi.fn() }));
vi.mock("../src/client/apiFetch", () => ({ apiFetch: mockFetch }));

function jsonResponse(payload: unknown, ok = true) {
  return { ok, json: async () => payload };
}

beforeEach(() => {
  mockFetch.mockReset();
  resetTenantProvidersStateForTest();
});

afterEach(() => {
  resetTenantProvidersStateForTest();
});

describe("detail unwraps (#7402 S2)", () => {
  it("alertDetailsFromPayload reads the neutral envelope and the legacy direct shape", () => {
    const row = { id: 1, createTime: 1700000000000, subject: "Fill", msgText: "Filled." };
    expect(alertDetailsFromPayload({ broker: "alpaca", environment: "paper", alert: row })).toEqual(row);
    expect(alertDetailsFromPayload(row)).toEqual(row);
    expect(alertDetailsFromPayload({})).toBeNull();
    expect(alertDetailsFromPayload({ broker: "alpaca", environment: "paper" })).toBeNull();
    expect(alertDetailsFromPayload(null)).toBeNull();
  });

  it("transactionDetailsFromPayload reads the neutral envelope and the legacy direct shape", () => {
    const row = { transactionId: "t1", accountId: "a", transactionDate: 1700000000000, amount: 5, description: "d" };
    expect(transactionDetailsFromPayload({ broker: "alpaca", environment: "paper", transaction: row })).toEqual(row);
    expect(transactionDetailsFromPayload(row)).toEqual(row);
    expect(transactionDetailsFromPayload({})).toBeNull();
    expect(transactionDetailsFromPayload(null)).toBeNull();
  });
});

describe("account detail + write fetches through the selectors (#7402 S2)", () => {
  it("fetchAlertDetails calls the neutral route for a non-etrade tenant and normalizes createTime", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        broker: "alpaca",
        environment: "paper",
        alert: { id: 1, createTime: 1700000000, subject: "Fill", msgText: "Filled." },
      }),
    );
    const details = await fetchAlertDetails("paper", 1);
    expect(mockFetch).toHaveBeenCalledWith("/api/broker/alerts/1", expect.objectContaining({ headers: { "x-environment": "paper" } }));
    expect(details.createTime).toBe(1700000000000);
    expect(details.subject).toBe("Fill");
  });

  it("fetchAlertDetails keeps the legacy route for an etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "etrade" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ id: 1, createTime: 1700000000000, subject: "Fill", msgText: "Filled." }),
    );
    const details = await fetchAlertDetails("paper", 1);
    expect(mockFetch).toHaveBeenCalledWith("/api/etrade/alerts/1", expect.anything());
    expect(details.subject).toBe("Fill");
  });

  it("deleteAlert calls the neutral route for a non-etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(jsonResponse({ broker: "alpaca", environment: "paper", success: true }));
    const result = await deleteAlert("paper", 1);
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/broker/alerts/1",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(result.success).toBe(true);
  });

  it("fetchTransactionDetails calls the neutral route for a non-etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        broker: "alpaca",
        environment: "paper",
        transaction: { transactionId: "a1", accountId: "", transactionDate: 1700000000000, amount: -200, description: "FILL AAPL × 2 @ 100" },
      }),
    );
    const details = await fetchTransactionDetails("paper", "a1");
    expect(mockFetch).toHaveBeenCalledWith("/api/broker/transactions/a1", expect.anything());
    expect(details.description).toBe("FILL AAPL × 2 @ 100");
  });

  it("fetchTransactionDetails keeps the legacy route for an etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "etrade" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ transactionId: "t1", accountId: "a", transactionDate: 1700000000000, amount: 5, description: "d" }),
    );
    const details = await fetchTransactionDetails("paper", "t1");
    expect(mockFetch).toHaveBeenCalledWith("/api/etrade/transactions/t1", expect.anything());
    expect(details.transactionId).toBe("t1");
  });

  it("createWatchlist calls the neutral route for a non-etrade tenant and unwraps the row", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        broker: "alpaca",
        environment: "paper",
        watchlist: { watchlistId: "w1", name: "Core", symbols: ["AAPL"] },
      }),
    );
    const created = (await createWatchlist("paper", "Core", ["AAPL"])) as { watchlistId: string };
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/broker/watchlists",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Core", symbols: ["AAPL"] }) }),
    );
    expect(created.watchlistId).toBe("w1");
  });

  it("createWatchlist keeps the legacy route for an etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "etrade" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ success: true, watchlistId: "w1", name: "Core", symbols: ["AAPL"], source: "etrade_api" }),
    );
    await createWatchlist("paper", "Core", ["AAPL"]);
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/etrade/watchlist/create",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("saveScreenAsWatchlist addresses the neutral save by name for a non-etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        broker: "alpaca",
        environment: "paper",
        watchlist: { watchlistId: "w1", name: "Core", symbols: ["AAPL", "MSFT"] },
      }),
    );
    const saved = (await saveScreenAsWatchlist("paper", "Core", ["AAPL", "MSFT"])) as { symbols: string[] };
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/broker/watchlists/Core",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Core", symbols: ["AAPL", "MSFT"] }) }),
    );
    expect(saved.symbols).toEqual(["AAPL", "MSFT"]);
  });

  it("saveScreenAsWatchlist keeps the legacy route for an etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "etrade" });
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ success: true, watchlistId: "w1", name: "Core", symbolCount: 1, symbols: ["AAPL"] }),
    );
    await saveScreenAsWatchlist("paper", "Core", ["AAPL"]);
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/etrade/watchlist/save-screen",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("deleteWatchlist calls the neutral route for a non-etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "alpaca" });
    mockFetch.mockResolvedValueOnce(jsonResponse({ broker: "alpaca", environment: "paper", success: true }));
    const result = await deleteWatchlist("paper", "w1");
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/broker/watchlists/w1",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(result.success).toBe(true);
  });

  it("deleteWatchlist keeps the legacy route for an etrade tenant", async () => {
    setTenantProvidersStateForTest({ brokerId: "etrade" });
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true, deletedId: "w1" }));
    const result = await deleteWatchlist("paper", "w1");
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/etrade/watchlist/delete?id=w1",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(result.success).toBe(true);
  });
});
