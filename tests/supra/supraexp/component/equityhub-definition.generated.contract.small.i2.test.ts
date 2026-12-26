// Generation: generated equityhub-definition contract retired equivalent manual test tests/ux_stock_hub_2896.test.ts deleted same PR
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
import { ROUTES, hasNavEntry, getRoute } from "../../../../src/client/routes";
import { navEntryIdsInOrder } from "../../../navRegistryDerived";
import { SUB_MENU_CONFIGS } from "../../../../src/client/navConfig";
import { NAV_ICON_MAP } from "../../../../src/client/components/NavigationMenu";
import {
  deepLinkForNavNode,
  deepLinkHrefForNavNode,
} from "../../../../src/client/deepLinks";
import { mapTabToTradingSubTab } from "../../../../src/client/chat/types";
import {
  EQUITYHUB_TABS,
  isValidEquityHubTab,
} from "../../../../src/client/EquityHub";
import {
  SCREENER_HUB_TABS,
  isValidScreenerTab,
} from "../../../../src/client/ScreenersHub";

const oldHubSrc = readFileSync(join(__dirname, "../../../../src/client/ScreenersHub.tsx"), "utf8");
const equityHubSrc = readFileSync(join(__dirname, "../../../../src/client/EquityHub.tsx"), "utf8");
const tradingHubSrc = readFileSync(join(__dirname, "../../../../src/client/TradeHub.tsx"), "utf8");

describe("Equity Hub split (#2896)", () => {
  it("adds a stock-screener-v2 route with a nav entry and drops the screeners nav entry", () => {
    const hub = getRoute("equity-hub");
    expect(hub).toBeDefined();
    expect(hasNavEntry(hub!)).toBe(true);
    expect(hub!.navEntry!.label).toBe("Equity Hub");
    expect(hub!.navEntry!.badge).toBe("Stocks");
    expect(NAV_ICON_MAP[hub!.icon]).toBeDefined();
    const old = getRoute("screeners");
    expect(old).toBeDefined();
    expect(hasNavEntry(old!)).toBe(false);
    // #7838: nav-entry set/order derive from the registry.
    expect(
      ROUTES.filter(hasNavEntry)
        .sort((a, b) => a.navEntry!.navOrder - b.navEntry!.navOrder)
        .map((r) => r.id),
    ).toEqual(navEntryIdsInOrder);
  });

  it("defines the Hub tab set: stocks, new-screen (+run-screen alias), research (+ patterns, presets #2954, opportunity-hunt #6273)", () => {
    expect([...EQUITYHUB_TABS]).toEqual(["stocks", "new-screen", "run-screen", "research", "patterns", "opportunity-hunt", "presets"]);
    expect(isValidEquityHubTab("stocks")).toBe(true);
    expect(isValidEquityHubTab("research")).toBe(true);
    expect(isValidEquityHubTab("opportunity-hunt")).toBe(true);
    expect(isValidEquityHubTab("options")).toBe(false);
  });

  it("keeps the stock screener menu's sub-menus, repointed at Hub tabs (+ patterns, presets #2954, opportunity-hunt #6273)", () => {
    const subs = SUB_MENU_CONFIGS["equity-hub"];
    expect(subs).toBeDefined();
    expect(subs.map((s) => s.id)).toEqual(["screeners", "new-screen", "research", "patterns", "opportunity-hunt", "presets"]);
    for (const sub of subs) {
      expect(sub.description.length).toBeGreaterThan(0);
      expect(NAV_ICON_MAP[sub.icon!]).toBeDefined();
    }
    expect(deepLinkForNavNode("equity-hub", "screeners")).toEqual({
      tab: "equity-hub",
      view: "stocks",
    });
    expect(deepLinkHrefForNavNode("equity-hub", "screeners")).toBe(
      "?tab=equity-hub&view=stocks&nav=equity-hub%3Ascreeners",
    );
    expect(deepLinkForNavNode("equity-hub", "new-screen")).toEqual({
      tab: "equity-hub",
      view: "new-screen",
    });
    expect(deepLinkForNavNode("equity-hub", "research")).toEqual({
      tab: "equity-hub",
      view: "research",
    });
    expect(deepLinkForNavNode("equity-hub", "opportunity-hunt")).toEqual({
      tab: "equity-hub",
      view: "opportunity-hunt",
    });
    expect(deepLinkHrefForNavNode("equity-hub", "opportunity-hunt")).toBe(
      "?tab=equity-hub&view=opportunity-hunt&nav=equity-hub%3Aopportunity-hunt",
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
    expect(equityHubSrc).toContain('tabId="stocks"');
    expect(equityHubSrc).toContain('tabId="new-screen"');
    expect(equityHubSrc).toContain('idBase="cap"');
    expect(equityHubSrc).toContain("<Tabs");
    expect(equityHubSrc).toContain("<MarketDataResearchHub");
  });

  it("routes ?tab=stock-screener-v2 through the trading hub's stock-screener-v2 subtab", () => {
    expect(mapTabToTradingSubTab("stock-screener-v2")).toBe("stock-screener-v2");
    expect(tradingHubSrc).toContain('effectiveSubTab === "stock-screener-v2"');
  });
});

import { EQUITYHUB_DEFINITION } from "../../../../src/supra/supraexp/hubs/equityhub/equityhubDefinition";
describe("EquityHub definition (#8823)", () => {
  it("one definition: identity, routes, audience", () => {
    expect(EQUITYHUB_DEFINITION.identity.slug).toBe("equity-hub");
    expect(EQUITYHUB_DEFINITION.routes.original).toBe("?tab=equity-hub");
    expect(EQUITYHUB_DEFINITION.routes.generatedV2).toBe("?tab=stock-screener-v2");
    expect(EQUITYHUB_DEFINITION.audience).toBe("consumer");
  });
  it("114 sections, ctrlK derived", () => {
    expect(EQUITYHUB_DEFINITION.sections.length).toBe(114);
    expect(EQUITYHUB_DEFINITION.ctrlK.length).toBeGreaterThan(0);
  });
});
