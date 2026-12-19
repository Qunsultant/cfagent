/**
 * Equity Hub split (issue #2896).
 *
 * The screener page held everything. The stock-specific tabs move to
 * their own page, Equity Hub, with exactly three tabs — and the stock
 * screener menu keeps its three sub-menus, repointed at the Hub, each
 * linked to its own tab. The old hub loses both stocks tabs; its
 * default becomes options. One home per tab: nothing is duplicated.
 *
 * Issue #2954: the options tab leaves the old hub for its own copy
 * hub, so the old hub's default becomes forex, not options.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROUTES, hasNavEntry, getRoute } from "../src/client/routes";
import { SUB_MENU_CONFIGS } from "../src/client/navConfig";
import { NAV_ICON_MAP } from "../src/client/components/NavigationMenu";
import {
  deepLinkForNavNode,
  deepLinkHrefForNavNode,
} from "../src/client/deepLinks";
import { mapTabToTradingSubTab } from "../src/client/chat/types";
import {
  EQUITYHUB_TABS,
  isValidEquityHubTab,
} from "../src/client/EquityHub";
import {
  SCREENER_HUB_TABS,
  isValidScreenerTab,
} from "../src/client/ScreenersHub";

const oldHubSrc = readFileSync(join(__dirname, "../src/client/ScreenersHub.tsx"), "utf8");
const stockHubSrc = readFileSync(join(__dirname, "../src/client/EquityHub.tsx"), "utf8");
const tradingHubSrc = readFileSync(join(__dirname, "../src/client/TradeHub.tsx"), "utf8");

describe("Equity Hub split (#2896)", () => {
  it("adds a stock-screener-v2 route with a nav entry and drops the screeners nav entry", () => {
    const hub = getRoute("stock-screener-v2");
    expect(hub).toBeDefined();
    expect(hasNavEntry(hub!)).toBe(true);
    expect(hub!.navEntry!.label).toBe("Equity Hub");
    expect(hub!.navEntry!.badge).toBe("Stocks");
    expect(NAV_ICON_MAP[hub!.icon]).toBeDefined();
    const old = getRoute("screeners");
    expect(old).toBeDefined();
    expect(hasNavEntry(old!)).toBe(false);
    // Issue #2974 removes the Research & Dual Feed nav entry: 32 → 31.
    // Issue #4574 retires the queues nav entry (Queues merges into
    // Schedules): 31 → 30.
    // #4575 merged audit + NLQ into the one Audit & Vault entry: 30 → 29.
    // Issue #4585 adds the DataHub and SecurityHub nav entries: 29 → 31.
    // #4626 retires the Approvals + Options Flows nav entries: 31 → 29.
    // Issue 4682 retires the referrals, ads, and social nav entries
    // into the one Marketing Hub entry: 29 → 27.
    // Issue #5169 adds the Observability nav entry: 27 → 28.
    expect(ROUTES.filter(hasNavEntry)).toHaveLength(28);
  });

  it("defines the Hub tab set: stocks, new-screen (+run-screen alias), research (+ patterns, presets #2954, opportunity-hunt #6273)", () => {
    expect([...EQUITYHUB_TABS]).toEqual(["stocks", "new-screen", "run-screen", "research", "patterns", "opportunity-hunt", "presets"]);
    expect(isValidEquityHubTab("stocks")).toBe(true);
    expect(isValidEquityHubTab("research")).toBe(true);
    expect(isValidEquityHubTab("opportunity-hunt")).toBe(true);
    expect(isValidEquityHubTab("options")).toBe(false);
  });

  it("keeps the stock screener menu's sub-menus, repointed at Hub tabs (+ patterns, presets #2954, opportunity-hunt #6273)", () => {
    const subs = SUB_MENU_CONFIGS["stock-screener-v2"];
    expect(subs).toBeDefined();
    expect(subs.map((s) => s.id)).toEqual(["screeners", "new-screen", "research", "patterns", "opportunity-hunt", "presets"]);
    for (const sub of subs) {
      expect(sub.description.length).toBeGreaterThan(0);
      expect(NAV_ICON_MAP[sub.icon!]).toBeDefined();
    }
    expect(deepLinkForNavNode("stock-screener-v2", "screeners")).toEqual({
      tab: "stock-screener-v2",
      view: "stocks",
    });
    expect(deepLinkHrefForNavNode("stock-screener-v2", "screeners")).toBe(
      "?tab=stock-screener-v2&view=stocks",
    );
    expect(deepLinkForNavNode("stock-screener-v2", "new-screen")).toEqual({
      tab: "stock-screener-v2",
      view: "new-screen",
    });
    expect(deepLinkForNavNode("stock-screener-v2", "research")).toEqual({
      tab: "stock-screener-v2",
      view: "research",
    });
    expect(deepLinkForNavNode("stock-screener-v2", "opportunity-hunt")).toEqual({
      tab: "stock-screener-v2",
      view: "opportunity-hunt",
    });
    expect(deepLinkHrefForNavNode("stock-screener-v2", "opportunity-hunt")).toBe(
      "?tab=stock-screener-v2&view=opportunity-hunt",
    );
    expect(SUB_MENU_CONFIGS["screeners"]).toBeUndefined();
  });

  it("removes both stocks tabs from the old hub and defaults it to forex (#2954)", () => {
    expect((SCREENER_HUB_TABS as readonly string[])).not.toContain("stocks");
    expect((SCREENER_HUB_TABS as readonly string[])).not.toContain("new-screen");
    expect((SCREENER_HUB_TABS as readonly string[])).not.toContain("run-screen");
    expect(isValidScreenerTab("stocks")).toBe(false);
    expect(oldHubSrc).not.toContain('id="screener-tabpanel-stocks"');
    expect(oldHubSrc).not.toContain('id="screener-tabpanel-new-screen"');
    // #7320 S1: the default comes from the registry now — the hub
    // names its route and the registry's defaultView is "forex"
    // (pinned by tests/nav_registry_7320.test.ts).
    expect(oldHubSrc).toContain('registryTab: "assets-hub"');
  });

  it("renders all three Hub tabs in the EquityHub copy", () => {
    expect(stockHubSrc).toContain('tabId="stocks"');
    expect(stockHubSrc).toContain('tabId="new-screen"');
    expect(stockHubSrc).toContain('idBase="cap"');
    expect(stockHubSrc).toContain("<Tabs");
    expect(stockHubSrc).toContain("<MarketDataResearchHub");
  });

  it("routes ?tab=stock-screener-v2 through the trading hub's stock-screener-v2 subtab", () => {
    expect(mapTabToTradingSubTab("stock-screener-v2")).toBe("stock-screener-v2");
    expect(tradingHubSrc).toContain('effectiveSubTab === "stock-screener-v2"');
  });
});
