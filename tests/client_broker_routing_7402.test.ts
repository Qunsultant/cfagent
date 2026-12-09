/**
 * Issue #7402 (SW-54, the coded-failure way): every client fetch of a
 * broker read goes through the one routing rule in
 * `src/client/brokerEndpoints.ts`. A surface must ask the endpoint
 * selector, which sends E*TRADE only when the tenant's selected broker
 * is E*TRADE and the neutral route otherwise. A hardcoded legacy fetch
 * runs another broker's token check under this tenant's name — the
 * `fetchPositionSymbols` bypass this pin was written against.
 *
 * The pin scans the client tree for the eleven routing-rule literals
 * (five reads + two screens + four account list reads). They may appear
 * only where they are defined, documented, or catalogued — never as a
 * fetch in another module. The account list literals are list-specific
 * on purpose: the detail/write surfaces (alert details, transaction
 * details, watchlist create/save/delete) are S2, not S1, and their
 * literals must not trip this pin — so the list literals carry the
 * `?count=` qualifier where the detail literal shares the prefix, and
 * the watchlists literal is the plural list path, not the singular
 * detail path.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  alertsEndpoint,
  positionsEndpoint,
  remoteOrdersEndpoint,
  transactionsEndpoint,
  watchlistsEndpoint,
} from "../src/client/brokerEndpoints";

const CLIENT_DIR = "src/client";

/** Routing-rule endpoint literals: the five reads + the two screens + the four account list reads. */
const ROUTING_ENDPOINTS = [
  "/api/etrade/positions",
  "/api/etrade/status",
  "/api/etrade/quote",
  "/api/etrade/accounts",
  "/api/etrade/diagnostics",
  "/api/etrade/screen",
  "/api/trading/options/screen",
  "/api/etrade/alerts?count=",
  "/api/etrade/transactions?count=",
  "/api/etrade/watchlists",
  "/api/etrade/orders/remote?count=",
] as const;

/**
 * Files allowed to carry a routing literal without fetching it: the
 * selector definitions, the payload-shape comment, the endpoint
 * catalogues, and the WorkflowsHub display string.
 */
const ALLOWED_FILES = new Set([
  "src/client/brokerEndpoints.ts",
  "src/client/brokerPortfolio.ts",
  "src/client/iaaaEndpointCatalog.ts",
  "src/client/mcpEndpointsData.deprecated.ts",
  "src/client/restEndpointOverlay.ts",
  "src/client/restEndpointsData.ts",
  "src/client/WorkflowsHub.tsx",
]);

function clientFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...clientFiles(path));
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
}

describe("client broker routing (#7402)", () => {
  it("routes positions through the selector", () => {
    expect(positionsEndpoint("etrade")).toBe("/api/etrade/positions");
    expect(positionsEndpoint("alpaca")).toBe("/api/broker/positions");
  });

  it("routes the account list reads through the selectors (S1)", () => {
    expect(alertsEndpoint("etrade")).toBe("/api/etrade/alerts?count=50");
    expect(alertsEndpoint("alpaca")).toBe("/api/broker/alerts");
    expect(transactionsEndpoint("etrade")).toBe("/api/etrade/transactions?count=50&sortOrder=DESC");
    expect(transactionsEndpoint("alpaca")).toBe("/api/broker/activities");
    expect(watchlistsEndpoint("etrade")).toBe("/api/etrade/watchlists");
    expect(watchlistsEndpoint("alpaca")).toBe("/api/broker/watchlists");
    expect(remoteOrdersEndpoint("etrade")).toBe("/api/etrade/orders/remote?count=50");
    expect(remoteOrdersEndpoint("alpaca")).toBe("/api/broker/orders/history?status=all");
  });

  it("fetchPositionSymbols uses the selector, not the legacy route", () => {
    const accountApi = readFileSync("src/client/accountApi.ts", "utf8");
    expect(accountApi).toContain("positionsEndpoint()");
    expect(accountApi).not.toContain('"/api/etrade/positions"');
  });

  it("the account list reads use the selectors, not the legacy routes (S1)", () => {
    const accountApi = readFileSync("src/client/accountApi.ts", "utf8");
    expect(accountApi).toContain("alertsEndpoint()");
    expect(accountApi).not.toContain("/api/etrade/alerts?count=");
    expect(accountApi).toContain("transactionsEndpoint()");
    expect(accountApi).not.toContain("/api/etrade/transactions?count=");
    expect(accountApi).toContain("watchlistsEndpoint()");
    expect(accountApi).not.toContain("/api/etrade/watchlists");
    expect(accountApi).toContain("remoteOrdersEndpoint()");
    expect(accountApi).not.toContain("/api/etrade/orders/remote?count=");
  });

  it("the tape carries no routing literal", () => {
    const tape = readFileSync("src/client/components/MarketTickerTape.tsx", "utf8");
    for (const endpoint of ROUTING_ENDPOINTS) {
      expect(tape, `tape fetches ${endpoint}`).not.toContain(endpoint);
    }
  });

  it("no client module outside the allowlist carries a routing literal", () => {
    const offenders: string[] = [];
    for (const file of clientFiles(CLIENT_DIR)) {
      const text = readFileSync(file, "utf8");
      if (ROUTING_ENDPOINTS.some((endpoint) => text.includes(endpoint)) && !ALLOWED_FILES.has(file)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
