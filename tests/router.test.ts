/**
 * Query-param router contract (#1804 S1, issue #1808; param scoping #3238):
 * the tab lives in `?tab=<id>` and is passed through raw — an unknown id
 * renders the explicit unknown-tab state, never a silent autopilot
 * fallback (#7320 S1) — and a URL carries only its own page's params:
 * when the tab changes, params the destination does not own are
 * dropped. Pure functions only — no window needed.
 */
import { describe, it, expect } from "vitest";
import { parseTabFromSearch, buildSearchWithTab } from "../src/client/router";

describe("router query params", () => {
  it("reads the tab from ?tab=", () => {
    expect(parseTabFromSearch("?tab=social")).toBe("social");
    expect(parseTabFromSearch("?tab=scanner")).toBe("scanner");
    expect(parseTabFromSearch("?tab=orders")).toBe("orders");
  });

  it("passes unknown or missing tabs through raw — no autopilot fallback (#7320)", () => {
    expect(parseTabFromSearch("?tab=bogus")).toBe("bogus");
    expect(parseTabFromSearch("")).toBeNull();
    expect(parseTabFromSearch("?screenerTab=scanner")).toBeNull();
  });

  it("sets ?tab= while keeping only the destination's own params (#3238)", () => {
    expect(buildSearchWithTab("", "social")).toBe("?tab=social");
    expect(buildSearchWithTab("?screenerTab=scanner", "stock-screener-v2")).toBe("?screenerTab=scanner&tab=stock-screener-v2");
    // The old #1804 preserve-everything behavior was the leak: a
    // screener param followed the user to an unrelated page.
    expect(buildSearchWithTab("?tab=autopilot&screenerTab=scanner", "social")).toBe(
      "?tab=social",
    );
  });
});
