/**
 * Issue #2098 (as moved by #2100, refined by #2108) — one quotes feed,
 * through the typed client (since #7390 slice 2).
 *
 * #2098 pinned the two quotes consumers to the apiFetch import. #2100
 * moved the feed lifecycle into src/client/quotes/quotesService.ts, so
 * the pin moves with it: the service is the only place that touches the
 * quotes feed endpoints, and it binds the REST fallback to the typed
 * client (#7390 slice 2). Rule #71 — a 202 async-job stub must resolve,
 * never reach the UI — does not bind here: GET /api/market/quotes
 * answers 200 only (verified: no 202 path in handleMarketQuotesHttp
 * or the quotes route handler), so there is no receipt for the typed
 * client to poll. The consumers must contain no socket, no poller, and
 * no feed fetch — they render what useMarketQuotes returns. #2108 adds
 * one narrow exception: the tape may call the source-setting endpoint
 * (/api/market/quotes/source) — a setting, never a feed fetch — so the
 * pin forbids the feed URLs, not the endpoint.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const service = "src/client/quotes/quotesService.ts";
const consumers = [
  "src/client/components/MarketTickerTape.tsx",
  "src/client/components/StockSearchBar.tsx",
];

describe("single quotes feed through the typed client (#2098, #2100)", () => {
  it("the service binds its REST fallback to the typed-client import", () => {
    const src = readFileSync(join(here, "..", service), "utf8");
    expect(src).toContain('import { platformApiClient } from "../src/client/v2/apiClient"');
    expect(src).toContain('platformApiClient.GET("/api/market/quotes"');
    expect(src).not.toContain("globalThis.fetch");
    expect(src).not.toContain("window.fetch");
  });

  it.each(consumers)("%s renders via useMarketQuotes", (file) => {
    const src = readFileSync(join(here, "..", file), "utf8");
    expect(src).toContain('useMarketQuotes } from "../src/client/quotes/useMarketQuotes"');
  });

  it.each(consumers)("%s owns no socket, poller, or feed fetch", (file) => {
    const src = readFileSync(join(here, "..", file), "utf8");
    expect(src).not.toContain("new WebSocket");
    expect(src).not.toContain("/api/market/quotes?");
    expect(src).not.toContain("/api/market/quotes/ws");
    expect(src).not.toContain("setInterval");
  });

  it("the quote source setting lives in the panel, not the tape (#2689)", () => {
    const panel = readFileSync(join(here, "..", "src/client/BrokerDynamicMenu.tsx"), "utf8");
    expect(panel).toContain('"/api/market/quotes/source"');
    expect(panel).toContain('aria-label="Quote source"');
    const tape = readFileSync(join(here, "..", "src/client/components/MarketTickerTape.tsx"), "utf8");
    expect(tape).not.toContain('"/api/market/quotes/source"');
  });
});
