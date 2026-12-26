/**
 * Issue #4626 (S1 of #4625): one canonical URL per surface — the five
 * dual-homed surfaces retire their standalone address onto the home
 * where their workflow lives, via legacyDualHomeRedirect (router.ts),
 * applied fourth in Chat.tsx applyRoute before the tab is adopted.
 *
 * Retirements (decided 2026-11-15 09:28 EST — all five follow one rule,
 * a surface lives where its workflow lives):
 * - screeners -> assets-hub (view=forex|futures|commodities|bonds carried;
 *   view=reports/goal-screen/review/track-record map to their own homes;
 *   view=schedules stays owned by legacySchedulesRedirect, which runs first)
 * - research -> equity-hub&view=research (researchTab carried)
 * - options-flows -> options&view=options-flows (flowsTab carried)
 * - risk-analysis -> order&orderTab=risk (riskTab carried)
 * - approvals -> order&orderTab=approvals (reverses #4538; supersedes
 *   #4573's additive framing — the sub-tab is now the only home)
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { legacyDualHomeRedirect, legacyMarketingHubRedirect, TAB_PARAM_OWNERS } from "../../../../src/client/router";
import { isTabFeatureEnabled } from "../../../../src/client/featureFlags";
import { mapTabToTradingSubTab } from "../../../../src/client/chat/types";
import { SURFACE_TAB_DEFS, surfaceTabHref } from "../../../../src/client/deepLinks";
import {
  expectedNavOrders,
  navEntryRoutes,
  registryRouteIds,
} from "../../../navRegistryDerived";

const ROOT = join(__dirname, "../../../..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const ALL_FLAGS = {
  screener: true,
  autopilot: true,
  trading_orders: true,
  options_research: true,
  options_flows: true,
};

describe("legacyDualHomeRedirect (#4626)", () => {
  it("retires ?tab=screeners onto the Assets Hub, carrying the asset view", () => {
    expect(legacyDualHomeRedirect("?tab=screeners")).toEqual({ tab: "assets-hub" });
    expect(legacyDualHomeRedirect("?tab=screeners&view=forex")).toEqual({
      tab: "assets-hub",
      view: "forex",
    });
    expect(legacyDualHomeRedirect("?tab=screeners&view=futures")).toEqual({
      tab: "assets-hub",
      view: "futures",
    });
    expect(legacyDualHomeRedirect("?tab=screeners&view=commodities")).toEqual({
      tab: "assets-hub",
      view: "commodities",
    });
    expect(legacyDualHomeRedirect("?tab=screeners&view=bonds")).toEqual({
      tab: "assets-hub",
      view: "bonds",
    });
    // The screenerTab alias carries the same views.
    expect(legacyDualHomeRedirect("?tab=screeners&screenerTab=bonds")).toEqual({
      tab: "assets-hub",
      view: "bonds",
    });
  });

  it("maps the retired screeners hub's other views to their own homes", () => {
    expect(legacyDualHomeRedirect("?tab=screeners&view=reports")).toEqual({
      tab: "reports",
    });
    expect(
      legacyDualHomeRedirect("?tab=screeners&view=reports&reportsTab=ideas"),
    ).toEqual({ tab: "reports", params: { reportsTab: "ideas" } });
    expect(legacyDualHomeRedirect("?tab=screeners&view=goal-screen")).toEqual({
      tab: "goal-screen",
    });
    expect(legacyDualHomeRedirect("?tab=screeners&view=review")).toEqual({
      tab: "review",
    });
    expect(legacyDualHomeRedirect("?tab=screeners&view=track-record")).toEqual({
      tab: "track-record",
    });
    // An unknown view falls back to the hub default, never a dead tab.
    expect(legacyDualHomeRedirect("?tab=screeners&view=bogus")).toEqual({
      tab: "assets-hub",
    });
  });

  it("leaves view=schedules to legacySchedulesRedirect, which runs first", () => {
    expect(legacyDualHomeRedirect("?tab=screeners&view=schedules")).toBeNull();
  });

  it("retires ?tab=research onto the Equity Hub research view, carrying researchTab", () => {
    expect(legacyDualHomeRedirect("?tab=research")).toEqual({
      tab: "equity-hub",
      view: "research",
    });
    expect(legacyDualHomeRedirect("?tab=research&researchTab=bars")).toEqual({
      tab: "equity-hub",
      view: "research",
      params: { researchTab: "bars" },
    });
  });

  it("retires ?tab=options-flows onto the nested Options hub view, carrying flowsTab", () => {
    expect(legacyDualHomeRedirect("?tab=options-flows")).toEqual({
      tab: "options",
      view: "options-flows",
    });
    expect(legacyDualHomeRedirect("?tab=options-flows&flowsTab=live")).toEqual({
      tab: "options",
      view: "options-flows",
      params: { flowsTab: "live" },
    });
  });

  it("retires ?tab=risk-analysis onto the order risk sub-tab, carrying riskTab", () => {
    expect(legacyDualHomeRedirect("?tab=risk-analysis")).toEqual({
      tab: "order",
      params: { orderTab: "risk" },
    });
    expect(legacyDualHomeRedirect("?tab=risk-analysis&riskTab=scenarios")).toEqual({
      tab: "order",
      params: { orderTab: "risk", riskTab: "scenarios" },
    });
  });

  it("retires ?tab=approvals onto the order approvals sub-tab", () => {
    expect(legacyDualHomeRedirect("?tab=approvals")).toEqual({
      tab: "order",
      params: { orderTab: "approvals" },
    });
  });

  it("leaves every canonical address alone", () => {
    for (const search of [
      "?tab=order",
      "?tab=order&orderTab=approvals",
      "?tab=order&orderTab=risk",
      "?tab=options&view=options-flows",
      "?tab=equity-hub&view=research",
      "?tab=assets-hub&view=forex",
      "?tab=autopilot",
      "?tab=reports",
    ]) {
      expect(legacyDualHomeRedirect(search)).toBeNull();
    }
  });
});

/**
 * Issue 4682: the three standalone marketing addresses retire onto
 * their Marketing Hub section — the same one-rule shape as #4626
 * (a surface lives where its workflow lives). The old standalone
 * form carried the inner tab in `view`; the new nested-param form
 * carries it in its own param; both map onto the nested param.
 */
describe("legacyMarketingHubRedirect (issue 4682)", () => {
  it("retires ?tab=ads onto the hub ads section, carrying the inner tab", () => {
    expect(legacyMarketingHubRedirect("?tab=ads")).toEqual({
      tab: "marketing-hub",
      view: "ads",
    });
    expect(legacyMarketingHubRedirect("?tab=ads&view=submit")).toEqual({
      tab: "marketing-hub",
      view: "ads",
      params: { adsTab: "submit" },
    });
    expect(legacyMarketingHubRedirect("?tab=ads&adsTab=submit")).toEqual({
      tab: "marketing-hub",
      view: "ads",
      params: { adsTab: "submit" },
    });
    expect(legacyMarketingHubRedirect("?tab=ads&view=bogus")).toEqual({
      tab: "marketing-hub",
      view: "ads",
    });
  });

  it("retires ?tab=referrals onto the hub referrals section, carrying the inner tab", () => {
    expect(legacyMarketingHubRedirect("?tab=referrals")).toEqual({
      tab: "marketing-hub",
      view: "referrals",
    });
    expect(legacyMarketingHubRedirect("?tab=referrals&view=activity")).toEqual({
      tab: "marketing-hub",
      view: "referrals",
      params: { referralsTab: "activity" },
    });
    expect(legacyMarketingHubRedirect("?tab=referrals&referralsTab=links")).toEqual({
      tab: "marketing-hub",
      view: "referrals",
      params: { referralsTab: "links" },
    });
    expect(legacyMarketingHubRedirect("?tab=referrals&view=bogus")).toEqual({
      tab: "marketing-hub",
      view: "referrals",
    });
  });

  it("retires ?tab=social onto the hub social section, carrying the inner tab", () => {
    expect(legacyMarketingHubRedirect("?tab=social")).toEqual({
      tab: "marketing-hub",
      view: "social",
    });
    expect(legacyMarketingHubRedirect("?tab=social&view=posts")).toEqual({
      tab: "marketing-hub",
      view: "social",
      params: { socialTab: "posts" },
    });
    expect(legacyMarketingHubRedirect("?tab=social&socialTab=tokens")).toEqual({
      tab: "marketing-hub",
      view: "social",
      params: { socialTab: "tokens" },
    });
    expect(legacyMarketingHubRedirect("?tab=social&view=bogus")).toEqual({
      tab: "marketing-hub",
      view: "social",
    });
  });

  it("leaves every canonical address alone", () => {
    for (const search of [
      "?tab=marketing-hub",
      "?tab=marketing-hub&view=ads&adsTab=submit",
      "?tab=marketing-hub&view=referrals&referralsTab=activity",
      "?tab=marketing-hub&view=social&socialTab=posts",
      "?tab=product-hub",
      "?tab=revenue",
    ]) {
      expect(legacyMarketingHubRedirect(search)).toBeNull();
    }
  });
});

describe("retired params narrow to their canonical owner (#4626)", () => {
  it("researchTab is owned by equity-hub only", () => {
    expect(TAB_PARAM_OWNERS.researchTab).toEqual(["equity-hub"]);
  });

  it("riskTab is owned by order only", () => {
    expect(TAB_PARAM_OWNERS.riskTab).toEqual(["order"]);
  });
});

describe("feature gate follows the canonical home (#4626)", () => {
  it("assets-hub is gated by the screener flag, like screeners was", () => {
    expect(isTabFeatureEnabled("assets-hub", ALL_FLAGS)).toBe(true);
    expect(isTabFeatureEnabled("assets-hub", { ...ALL_FLAGS, screener: false })).toBe(
      false,
    );
  });
});

describe("hub sub-tab mapping follows the canonical home (#4626)", () => {
  it("maps the retired screeners tab onto assets-hub", () => {
    expect(mapTabToTradingSubTab("screeners")).toBe("assets-hub");
    expect(mapTabToTradingSubTab("assets-hub")).toBe("assets-hub");
    expect(mapTabToTradingSubTab("stock-screener-v2")).toBe("stock-screener-v2");
  });
});

describe("deep-link surfaces follow the canonical home (#4626)", () => {
  it("screeners-hub lives on assets-hub", () => {
    const def = SURFACE_TAB_DEFS.find((d) => d.surface === "screeners-hub")!;
    expect(def.page).toBe("assets-hub");
    expect(surfaceTabHref(def, "forex")).toBe("?tab=assets-hub&view=forex");
  });

  it("research-panel lives on equity-hub under view=research", () => {
    const def = SURFACE_TAB_DEFS.find((d) => d.surface === "research-panel")!;
    expect(def.page).toBe("equity-hub");
    expect(def.pageView).toBe("research");
    expect(surfaceTabHref(def, "screener")).toBe(
      "?tab=equity-hub&view=research&researchTab=screener",
    );
  });

  it("options-flows lives on options under view=options-flows", () => {
    const def = SURFACE_TAB_DEFS.find((d) => d.surface === "options-flows")!;
    expect(def.page).toBe("options");
    expect(def.pageView).toBe("options-flows");
    expect(surfaceTabHref(def, "live")).toBe(
      "?tab=options&view=options-flows&flowsTab=live",
    );
  });

  it("the order surface still carries the approvals + risk sub-tabs", () => {
    const def = SURFACE_TAB_DEFS.find((d) => d.surface === "order")!;
    expect(def.values).toContain("approvals");
    expect(def.values).toContain("risk");
    expect(surfaceTabHref(def, "approvals")).toBe("?tab=order&orderTab=approvals");
    expect(surfaceTabHref(def, "risk")).toBe("?tab=order&orderTab=risk");
  });

  it("the risk-analysis surface stays host-dependent: it is the modal's tabs", () => {
    const def = SURFACE_TAB_DEFS.find((d) => d.surface === "risk-analysis")!;
    expect(def.page).toBeNull();
    expect(def.param).toBe("riskTab");
  });
});

describe("admin-products surface follows the nested pattern (#4689)", () => {
  it("lives on product-hub under view=admin-products with its own adminTab param", () => {
    const def = SURFACE_TAB_DEFS.find((d) => d.surface === "admin-products")!;
    expect(def.page).toBe("product-hub");
    expect(def.pageView).toBe("admin-products");
    expect(def.param).toBe("adminTab");
    expect(def.values).toEqual(["products", "create-product", "create-version"]);
    expect(surfaceTabHref(def, "create-product")).toBe(
      "?tab=product-hub&view=admin-products&adminTab=create-product",
    );
    expect(surfaceTabHref(def, "create-version")).toBe(
      "?tab=product-hub&view=admin-products&adminTab=create-version",
    );
    expect(surfaceTabHref(def, "products")).toBe(
      "?tab=product-hub&view=admin-products&adminTab=products",
    );
  });

  it("adminTab is owned by product-hub only", () => {
    expect(TAB_PARAM_OWNERS.adminTab).toEqual(["product-hub"]);
  });
});

describe("retired mounts and links are gone from the sources (#4626)", () => {
  it("Chat.tsx applies the dual-home redirect and mounts no retired page", () => {
    const chat = read("src/client/Chat.tsx");
    expect(chat).toContain("legacyDualHomeRedirect(window.location.search)");
    expect(chat).not.toContain("    approvals: (");
    expect(chat).not.toContain('    "options-flows": (');
    expect(chat).not.toContain('    "risk-analysis": (');
    expect(chat).not.toContain("    research: (");
    // The screener-first fallback lands on the Assets Hub now.
    expect(chat).not.toContain('return "screeners"');
    expect(chat).toContain('return "assets-hub"');
  });

  it("the trading hub renders no screeners sub-tab", () => {
    const hub = read("src/client/TradeHub.tsx");
    expect(hub).not.toContain('effectiveSubTab === "screeners"');
    expect(hub).not.toContain('screeners: "Multi-Asset Screeners"');
    expect(hub).not.toContain('| "screeners"');
  });

  it("every ?tab=approvals link re-points to the approvals sub-tab", () => {
    // #7320 S1: no `?tab=` literals in src/client — the links go through
    // routeHref("order", { orderTab: "approvals" }), which renders exactly
    // this address; the literal itself lives only in the registry pin.
    const ticket = read("src/client/OrderTicketPanel.tsx");
    expect(ticket).toContain('routeHref("order", { orderTab: "approvals" })');
    expect(ticket).not.toContain('href="?tab=approvals"');
    expect(ticket).not.toContain("Open the full Approvals page");
    const queues = read("src/client/QueuesPage.tsx");
    expect(queues).toContain('routeHref("order", { orderTab: "approvals" })');
    expect(queues).not.toContain('href="?tab=approvals"');
  });
});

describe("nav-config keeps the retired routes, drops their nav entries (#4626)", () => {
  it("all five retired ids stay as routes; approvals + options-flows lose their nav entries", () => {
    const data = JSON.parse(read("src/supra/supraexp/config/nav-config.json")) as {
      routes: { id: string; navEntry?: unknown }[];
    };
    // #7838: route count derives from the registry; ids unique.
    expect(data.routes.map((r) => r.id)).toEqual(registryRouteIds);
    expect(new Set(data.routes.map((r) => r.id)).size).toBe(data.routes.length);
    const byId = new Map(data.routes.map((r) => [r.id, r]));
    for (const id of ["screeners", "research", "options-flows", "risk-analysis", "approvals"]) {
      expect(byId.has(id)).toBe(true);
    }
    expect(byId.get("approvals")!.navEntry).toBeUndefined();
    expect(byId.get("options-flows")!.navEntry).toBeUndefined();
    // The retired nav entries keep their route metadata: the
    // options-flows icon stays "Flows" on the route row.
    expect(byId.get("options-flows")!.icon).toBe("Flows");
    expect(byId.get("approvals")!.icon).toBe("Approvals");
    // research, risk-analysis and screeners never had one.
    expect(byId.get("research")!.navEntry).toBeUndefined();
    expect(byId.get("risk-analysis")!.navEntry).toBeUndefined();
    expect(byId.get("screeners")!.navEntry).toBeUndefined();
    const orders = data.routes
      .filter((r) => r.navEntry)
      .map((r) => (r.navEntry as { navOrder: number }).navOrder);
    expect(orders).toHaveLength(navEntryRoutes.length);
    expect([...orders].sort((a, b) => a - b)).toEqual(expectedNavOrders());
  });
});

describe("nav-config keeps the retired marketing routes, drops their nav entries (issue 4682)", () => {
  it("ads, referrals, and social stay as routes, lose navEntry + shellRetain, keep their icons", () => {
    const data = JSON.parse(read("src/supra/supraexp/config/nav-config.json")) as {
      routes: { id: string; icon: string; navEntry?: unknown; shellRetain?: boolean }[];
    };
    const byId = new Map(data.routes.map((r) => [r.id, r]));
    for (const id of ["ads", "referrals", "social"]) {
      expect(byId.has(id)).toBe(true);
      expect(byId.get(id)!.navEntry).toBeUndefined();
      expect(byId.get(id)!.shellRetain).toBeUndefined();
    }
    expect(byId.get("ads")!.icon).toBe("Ads");
    expect(byId.get("referrals")!.icon).toBe("Referrals");
    expect(byId.get("social")!.icon).toBe("Social");
    // The hub carries the retain flag now; payments and revenue keep theirs.
    expect(byId.get("marketing-hub")!.shellRetain).toBe(true);
    expect(byId.get("payments")!.shellRetain).toBe(true);
    expect(byId.get("revenue")!.shellRetain).toBe(true);
  });
});
/** @vitest-environment jsdom */
/**
 * Issue #4576 — platform-wide distinct URLs (audit follow-up).
 *
 * Pins the four fixes this slice ships and the two decisions it records:
 *  1. the MorningDigest "View queue" button lands on the reports panel
 *     (`?tab=reports`), and the reports-panel surface definition says so;
 *  2. the nested flows and research sub-tabs get their own params
 *     (`flowsTab`, `researchTab`), so an inner tab never overwrites the hub
 *     tab it is nested inside — the two hooks can write side by side;
 *  3. the orphaned `planned` keys are gone, while the live `assets-hub`
 *     keys stay; the bare `sandbox` key is gone with them (issue 4630
 *     supersedes the #2972 bookmark contract) and the checkout sub-item
 *     keeps the canonical `sandbox-checkout` address;
 *  4. the platform-admin and checkout surfaces cover the tabs that had no
 *     catalog entry.
 *
 * Issue #4629 (S4 of #4625) reverses the recorded `section` decision
 * below: the param is now owned by the schedules home (scoped to
 * ["schedules"]), which preserves the drop-on-tab-change behavior while
 * making the section surfaces addressable.
 */
import { describe, it, expect } from "vitest";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { navConfigData as navData } from "@supra/exp";
import { TAB_PARAM_OWNERS } from "../../../../src/client/router";
import { DEEP_LINK_OVERRIDES, SURFACE_TAB_DEFS, deepLinkForNavNode } from "../../../../src/client/deepLinks";
import { useUrlSyncedTabs } from "../../../../src/client/useUrlSyncedTabs";
import { isValidFlowSubTab } from "../../../../src/client/options/flows/OptionsFlowsHub";
import { isValidResearchSubTab } from "../../../../src/client/MarketDataResearchHub";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const surfaces = navData.deepLinkSurfaces as {
  surface: string;
  page: string | null;
  pageView?: string;
  param: string;
  values: string[];
}[];

function surface(name: string) {
  const found = surfaces.find((s) => s.surface === name);
  if (!found) throw new Error(`surface ${name} missing`);
  return found;
}

describe("reports panel address (#4576)", () => {
  it("puts the panel on the reports route, not under the screeners hub", () => {
    const def = surface("reports-panel");
    expect(def.page).toBe("reports");
    expect(def.pageView).toBeUndefined();
    expect(def.param).toBe("reportsTab");
    expect(def.values).toEqual(["reports", "ideas", "track", "supradoc"]);
  });

  it("gives the MorningDigest button that address", () => {
    // Source pin: the button used to navigate to `?tab=screeners&view=reports`,
    // which renders the Forex screener. The reports panel renders on the
    // `reports` route, so the handler names that route and nothing else.
    const src = readFileSync(resolve(__dirname, "../../../../src/client/EquityHub.tsx"), "utf8");
    expect(src).toContain('onViewQueue={() => navigateToTab("reports")}');
    expect(src).not.toContain('navigateToTab("screeners", "reports")');
  });
});

describe("nested sub-tab params (#4576)", () => {
  it("registers the two inner params with their hosts", () => {
    // Issue #4626: the standalone hosts are retired, so each param is
    // owned by its nested home only.
    expect(TAB_PARAM_OWNERS.flowsTab).toEqual(["options"]);
    expect(TAB_PARAM_OWNERS.researchTab).toEqual(["equity-hub"]);
    // Issue #4629 (S4 of #4625): `section` is owned by the schedules
    // home — scoped to ["schedules"] it still drops on a tab change,
    // and the section surfaces are addressable through the registry.
    expect(TAB_PARAM_OWNERS.section).toEqual(["schedules"]);
    // #7320 S1: the data-providers panel lives under data-hub
    // (DataHubHome, view data-providers), so `providerTab` is owned
    // by data-hub, not the retired platform-admin address.
    expect(TAB_PARAM_OWNERS.providerTab).toEqual(["data-hub"]);
    // Issue 4682: the Marketing Hub's three nested section params,
    // owned by the hub only — the same shape as flowsTab/researchTab.
    expect(TAB_PARAM_OWNERS.adsTab).toEqual(["marketing-hub"]);
    expect(TAB_PARAM_OWNERS.referralsTab).toEqual(["marketing-hub"]);
    expect(TAB_PARAM_OWNERS.socialTab).toEqual(["marketing-hub"]);
  });

  it("publishes a surface per panel, with the panel's own values", () => {
    expect(surface("options-flows")).toMatchObject({
      page: "options",
      pageView: "options-flows",
      param: "flowsTab",
      values: ["summary", "live", "historical", "news", "congress", "insider"],
    });
    expect(surface("research-panel")).toMatchObject({
      page: "equity-hub",
      pageView: "research",
      param: "researchTab",
      values: ["screener", "report", "quoting", "fundamentals", "bars", "snapshot", "compare"],
    });
    // Issue 4682: the three retired marketing surfaces now live on
    // the Marketing Hub with their own nested param per surface.
    // (Surface values stay in the file's alphabetical order.)
    expect(surface("ads")).toMatchObject({
      page: "marketing-hub",
      pageView: "ads",
      param: "adsTab",
      values: ["offers", "submit"],
    });
    expect(surface("referrals")).toMatchObject({
      page: "marketing-hub",
      pageView: "referrals",
      param: "referralsTab",
      values: ["activity", "community", "links", "share"],
    });
    expect(surface("social")).toMatchObject({
      page: "marketing-hub",
      pageView: "social",
      param: "socialTab",
      values: ["approvals", "brief", "goal", "posts", "tokens"],
    });
    expect(surface("marketing-hub")).toMatchObject({
      page: "marketing-hub",
      param: "view",
      values: ["referrals", "ads", "social"],
    });
  });

  it("lets the hub tab and the inner tab live in the URL together", async () => {
    // The bug: both hooks wrote `view`, so the inner tab overwrote the hub tab
    // and a reload fell back to the hub's default view. With distinct params
    // both writes survive.
    window.history.pushState({}, "", "/?tab=options&view=options-flows");

    function Harness() {
      const outer = useUrlSyncedTabs({
        param: "view",
        isValid: (v): v is "strategy-scanner" | "options-flows" =>
          v === "strategy-scanner" || v === "options-flows",
        defaultTab: "strategy-scanner" as const,
      });
      const inner = useUrlSyncedTabs({
        param: "flowsTab",
        isValid: isValidFlowSubTab,
        defaultTab: "summary" as const,
      });
      return (
        <>
          <button id="outer" onClick={() => outer.handleTabChange("options-flows")}>
            outer
          </button>
          <button id="inner" onClick={() => inner.handleTabChange("news")}>
            inner
          </button>
          <span id="state">{`${outer.activeTab}/${inner.activeTab}`}</span>
        </>
      );
    }

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(React.createElement(Harness)));

    await act(async () => (host.querySelector("#inner") as HTMLButtonElement).click());
    const url = new URL(window.location.href);
    expect(url.searchParams.get("view")).toBe("options-flows");
    expect(url.searchParams.get("flowsTab")).toBe("news");

    await act(async () => root.unmount());
    host.remove();
  });

  it("keeps both validators honest about their own vocabularies", () => {
    expect(isValidFlowSubTab("news")).toBe(true);
    expect(isValidFlowSubTab("report")).toBe(false);
    expect(isValidResearchSubTab("report")).toBe(true);
    expect(isValidResearchSubTab("news")).toBe(false);
  });
});

describe("deep-link hygiene (#4576)", () => {
  it("the retired Planned keys are gone (bookmark contract superseded, issue 4630)", () => {
    // The audit called these orphaned; the #2972 contract retained them
    // so an old bookmark still landed on its view. Issue 4630 removes
    // them as duplicates of the assets-hub:* keys — the canonical keys
    // are the only addresses. The live assets-hub keys stay.
    for (const key of ["planned", "planned:forex", "planned:futures", "planned:commodities", "planned:bonds"]) {
      expect(DEEP_LINK_OVERRIDES[key]).toBeUndefined();
    }
    for (const key of ["assets-hub:forex", "assets-hub:futures", "assets-hub:commodities", "assets-hub:bonds"]) {
      // #7320 S1: the live assets-hub keys resolve from the registry
      // (their sub-menu items carry explicit urls), not the override table.
      const [parent, id] = key.split(":");
      expect(deepLinkForNavNode(parent, id)).toEqual({ tab: "assets-hub", view: id });
    }
  });

  it("the bare sandbox key is gone; only sandbox-checkout resolves (issue 4630)", () => {
    // The bare key duplicated sandbox-checkout. The sandbox parent is a
    // toggle-only menu in both nav surfaces, so resolving it falls
    // through to the unknown-id fallback — never a rendered link. Its
    // checkout sub-item keeps the canonical address.
    expect(DEEP_LINK_OVERRIDES["sandbox"]).toBeUndefined();
    // #7320 S1: no silent autopilot fallback — the destination-less
    // parent resolves to the id as written and renders the explicit
    // unknown-tab state; it is never a rendered link.
    expect(deepLinkForNavNode(null, "sandbox")).toEqual({ tab: "sandbox" });
    expect(deepLinkForNavNode("sandbox", "sandbox-checkout")).toEqual({
      href: "/checkout/sandbox",
      newTab: true,
    });
  });
});

describe("catalog coverage (#4576)", () => {
  it("names every Platform Admin section in the admin surfaces", () => {
    const adminIds = (navData.platformAdminSections as { items: { id: string }[] }[])[0].items.map((i) => i.id);
    const values = surface("platform-admin").values;
    // free-runs/products leave Platform Admin in #4575 (the product hub owns
    // them), so they are not required here whichever branch lands first.
    for (const id of adminIds) {
      if (id === "free-runs" || id === "products") continue;
      expect(values).toContain(id);
    }
    // Issue #4585 moved six sections into the DataHub and SecurityHub hubs;
    // every section keeps a surface entry, now across the three surfaces.
    const hubValues = [
      ...surface("data-hub").values,
      ...surface("security-hub").values,
    ];
    for (const id of ["data-providers", "data-lifecycle", "downloads"]) {
      expect(hubValues).toContain(id);
      expect(surface("data-hub").values).toContain(id);
    }
    for (const id of ["iaaa-admin", "users", "admin-access"]) {
      expect(hubValues).toContain(id);
      expect(surface("security-hub").values).toContain(id);
    }
    // The sections that had no surface entry before #4576.
    for (const id of ["users", "data-lifecycle", "engine-tuning", "downloads"]) {
      expect([...values, ...hubValues]).toContain(id);
    }
  });

  it("covers the checkout topup and the equity-hub run-screen / v2 screener tabs", () => {
    expect(surface("checkout").values).toContain("topup");
    expect(surface("equity-hub").values).toContain("run-screen");
    expect(surface("stock-screener-v2").values).toEqual(["screener", "runs"]);
  });

  it("keeps every surface value addressable and every page a route", () => {
    const routeIds = new Set((navData.routes as { id: string }[]).map((r) => r.id));
    for (const def of SURFACE_TAB_DEFS) {
      expect(def.values.length).toBeGreaterThan(0);
      if (def.page !== null) expect(routeIds.has(def.page)).toBe(true);
    }
  });
});
