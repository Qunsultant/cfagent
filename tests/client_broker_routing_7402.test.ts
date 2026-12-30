/**
 * Issue #7402 (SW-54, the coded-failure way): every client fetch of a
 * broker read goes through the one routing rule in
 * `src/client/brokerEndpoints.ts`. A surface must ask the endpoint
 * selector, which sends E*TRADE only when the tenant's selected broker
 * is E*TRADE and the neutral route otherwise. A hardcoded legacy fetch
 * runs another broker's token check under this tenant's name — the
 * `fetchPositionSymbols` bypass this pin was written against.
 *
 * The pin scans the client tree for the twenty routing-rule literals
 * (five reads + two screens + four account list reads + five account
 * detail/write literals + four stored-options literals). They may appear only where they are defined,
 * documented, or catalogued — never as a fetch in another module. The
 * account detail/write literals are the legacy legs of the S2 selector
 * pairs: the detail literals carry the trailing slash where the list
 * literal shares the prefix, and the watchlist write literals are the
 * singular legacy paths, distinct from the plural list literal.
 * The S3 stored-options literals are the legacy legs of the S3 selector
 * pairs: the by-id and diff legs build on the list literal, so one
 * literal covers each surface.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  alertDetailsEndpoint,
  alertsEndpoint,
  createWatchlistEndpoint,
  deleteWatchlistEndpoint,
  discoveryRunEndpoint,
  discoveryRunsEndpoint,
  ivHistoryEndpoint,
  positionsEndpoint,
  profileEndpoint,
  profilesEndpoint,
  remoteOrdersEndpoint,
  saveWatchlistEndpoint,
  scanDiffEndpoint,
  scanRunEndpoint,
  scansEndpoint,
  transactionsEndpoint,
  transactionDetailsEndpoint,
  watchlistsEndpoint,
} from "../src/client/brokerEndpoints";

const CLIENT_DIR = "src/client";

/** Routing-rule endpoint literals: the five reads + the two screens + the four account list reads + the five account detail/write literals + the four stored-options literals (S3). */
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
  "/api/etrade/alerts/",
  "/api/etrade/transactions/",
  "/api/etrade/watchlist/create",
  "/api/etrade/watchlist/save-screen",
  "/api/etrade/watchlist/delete",
  "/api/etrade/options/iv-history",
  "/api/etrade/options/discovery-runs",
  "/api/etrade/options/scans",
  "/api/etrade/options/profiles",
] as const;

/**
 * Files allowed to carry a routing literal without fetching it: the
 * selector definitions, the payload-shape comment, the endpoint
 * catalogues, and the WorkflowsHub display string.
 */
const ALLOWED_FILES = new Set([
  "src/client/brokerEndpoints.ts",
  "src/client/brokerPortfolio.ts",
  "src/supra/supraexp/hubs/exphub/security/iaaaEndpointCatalog.ts",
  "archive/src/client/mcpEndpointsData.deprecated.ts",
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
    expect(positionsEndpoint("alpaca")).toBe("/api/v2/broker/positions");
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

  it("routes the account detail + write calls through the selectors (S2)", () => {
    expect(alertDetailsEndpoint(7, "etrade")).toBe("/api/etrade/alerts/7");
    expect(alertDetailsEndpoint(7, "alpaca")).toBe("/api/broker/alerts/7");
    expect(transactionDetailsEndpoint("t1", "etrade")).toBe("/api/etrade/transactions/t1");
    expect(transactionDetailsEndpoint("t1", "alpaca")).toBe("/api/broker/transactions/t1");
    expect(createWatchlistEndpoint("etrade")).toBe("/api/etrade/watchlist/create");
    expect(createWatchlistEndpoint("alpaca")).toBe("/api/broker/watchlists");
    expect(saveWatchlistEndpoint("Core", "etrade")).toBe("/api/etrade/watchlist/save-screen");
    expect(saveWatchlistEndpoint("Core", "alpaca")).toBe("/api/broker/watchlists/Core");
    expect(deleteWatchlistEndpoint("w1", "etrade")).toBe("/api/etrade/watchlist/delete?id=w1");
    expect(deleteWatchlistEndpoint("w1", "alpaca")).toBe("/api/broker/watchlists/w1");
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

  it("the account detail + write calls use the selectors, not the legacy routes (S2)", () => {
    const accountApi = readFileSync("src/client/accountApi.ts", "utf8");
    expect(accountApi).toContain("alertDetailsEndpoint(");
    expect(accountApi).not.toContain("/api/etrade/alerts/");
    expect(accountApi).toContain("transactionDetailsEndpoint(");
    expect(accountApi).not.toContain("/api/etrade/transactions/");
    expect(accountApi).toContain("createWatchlistEndpoint()");
    expect(accountApi).not.toContain("/api/etrade/watchlist/create");
    expect(accountApi).toContain("saveWatchlistEndpoint(");
    expect(accountApi).not.toContain("/api/etrade/watchlist/save-screen");
    expect(accountApi).toContain("deleteWatchlistEndpoint(");
    expect(accountApi).not.toContain("/api/etrade/watchlist/delete");
  });

  it("routes the stored options reads through the selectors (S3)", () => {
    expect(ivHistoryEndpoint("etrade")).toBe("/api/etrade/options/iv-history");
    expect(ivHistoryEndpoint("alpaca")).toBe("/api/broker/options/iv-history");
    expect(discoveryRunsEndpoint("etrade")).toBe("/api/etrade/options/discovery-runs");
    expect(discoveryRunsEndpoint("alpaca")).toBe("/api/broker/options/discovery-runs");
    expect(discoveryRunEndpoint("d1", "etrade")).toBe("/api/etrade/options/discovery-runs/d1");
    expect(discoveryRunEndpoint("d1", "alpaca")).toBe("/api/broker/options/discovery-runs/d1");
    expect(scansEndpoint("etrade")).toBe("/api/etrade/options/scans");
    expect(scansEndpoint("alpaca")).toBe("/api/broker/options/scans");
    expect(scanRunEndpoint("s1", "etrade")).toBe("/api/etrade/options/scans/s1");
    expect(scanRunEndpoint("s1", "alpaca")).toBe("/api/broker/options/scans/s1");
    expect(scanDiffEndpoint("a", "b", "etrade")).toBe("/api/etrade/options/scans/diff?from=a&to=b");
    expect(scanDiffEndpoint("a", "b", "alpaca")).toBe("/api/broker/options/scans/diff?from=a&to=b");
    expect(profilesEndpoint("etrade")).toBe("/api/etrade/options/profiles");
    expect(profilesEndpoint("alpaca")).toBe("/api/broker/options/profiles");
    expect(profileEndpoint("p1", "etrade")).toBe("/api/etrade/options/profiles/p1");
    expect(profileEndpoint("p1", "alpaca")).toBe("/api/broker/options/profiles/p1");
  });

  it("the stored options reads use the selectors, not the legacy routes (S3)", () => {
    const ivPanel = readFileSync("src/client/IvHistoryPanel.tsx", "utf8");
    expect(ivPanel).toContain("ivHistoryEndpoint()");
    expect(ivPanel).not.toContain("/api/etrade/options/iv-history");
    const discovery = readFileSync("src/client/discoveryApi.ts", "utf8");
    expect(discovery).toContain("discoveryRunsEndpoint()");
    expect(discovery).toContain("discoveryRunEndpoint(");
    expect(discovery).not.toContain("/api/etrade/options/discovery-runs");
    const scanner = readFileSync("src/client/scannerApi.ts", "utf8");
    expect(scanner).toContain("scansEndpoint()");
    expect(scanner).toContain("scanRunEndpoint(");
    expect(scanner).toContain("scanDiffEndpoint(");
    expect(scanner).not.toContain("/api/etrade/options/scans");
    // The profile reads go through the selectors; the writes stay on the
    // legacy path (the neutral alias is GET-only) via the named const
    // from brokerEndpoints.ts — never a copied literal.
    expect(scanner).toContain("profilesEndpoint()");
    expect(scanner).toContain("profileEndpoint(");
    expect(scanner).toContain("LEGACY_PROFILES_ENDPOINT");
    expect(scanner).not.toContain("/api/etrade/options/profiles");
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
