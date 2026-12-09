/**
 * Issue #7402 (SW-54, the coded-failure way): every client fetch of a
 * broker read goes through the one routing rule in
 * `src/client/brokerEndpoints.ts`. A surface must ask the endpoint
 * selector, which sends E*TRADE only when the tenant's selected broker
 * is E*TRADE and the neutral route otherwise. A hardcoded legacy fetch
 * runs another broker's token check under this tenant's name — the
 * `fetchPositionSymbols` bypass this pin was written against.
 *
 * The pin scans the client tree for the seven routing-rule literals
 * (five reads + two screens). They may appear only where they are
 * defined, documented, or catalogued — never as a fetch in another
 * module. The E*TRADE-only account surfaces (alerts, transactions,
 * watchlists, remote orders) have no neutral equivalent, like
 * diagnostics, and are NOT in this set; a neutral equivalent for them
 * is a follow-up, not a violation.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { positionsEndpoint } from "../src/client/brokerEndpoints";

const CLIENT_DIR = "src/client";

/** Routing-rule endpoint literals: the five reads + the two screens. */
const ROUTING_ENDPOINTS = [
  "/api/etrade/positions",
  "/api/etrade/status",
  "/api/etrade/quote",
  "/api/etrade/accounts",
  "/api/etrade/diagnostics",
  "/api/etrade/screen",
  "/api/trading/options/screen",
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

  it("fetchPositionSymbols uses the selector, not the legacy route", () => {
    const accountApi = readFileSync("src/client/accountApi.ts", "utf8");
    expect(accountApi).toContain("positionsEndpoint()");
    expect(accountApi).not.toContain('"/api/etrade/positions"');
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
