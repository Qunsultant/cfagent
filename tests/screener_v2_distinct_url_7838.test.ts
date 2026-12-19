/**
 * #7838 follow-on (owner correction 2026-12-18): the new stock
 * screener (EquityHub) lives at its OWN distinct address
 * `?tab=stock-screener-v2` — the agreed additive page — never at
 * `?tab=stock-hub`. The old stock-hub address redirects onto the
 * distinct address preserving view/inner params; it does not render
 * EquityHub itself and no legacy StockHub surface is resurrected.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { legacyDualHomeRedirect, TAB_PARAM_OWNERS } from "../src/client/router";
import { mapTabToTradingSubTab } from "../src/client/chat/types";
import { getRoute } from "../src/client/routes";
import navConfig from "../src/supra/supraexp/config/nav-config.json";

describe("stock screener v2 distinct URL (#7838)", () => {
  it("registers stock-screener-v2 as the EquityHub route, not stock-hub", () => {
    const route = getRoute("stock-screener-v2");
    expect(route).toBeTruthy();
    expect(route?.url).toBe("?tab=stock-screener-v2");
    expect(getRoute("stock-hub")).toBeFalsy();
  });

  it("nav sub-menus and persona composition use the distinct address", () => {
    const subMenus = (navConfig as any).subMenus as Record<string, any[]>;
    expect(subMenus["stock-screener-v2"]).toBeTruthy();
    expect(subMenus["stock-hub"]).toBeUndefined();
    for (const item of subMenus["stock-screener-v2"]) {
      expect(item.url.startsWith("?tab=stock-screener-v2")).toBe(true);
    }
    const compositions = JSON.stringify((navConfig as any).personaCompositions ?? {});
    expect(compositions).toContain("stock-screener-v2");
    expect(compositions).not.toContain('"stock-hub"');
    expect(compositions).not.toContain("stock-hub:");
  });

  it("maps the distinct tab into the trading hub EquityHub sub-tab", () => {
    expect(mapTabToTradingSubTab("stock-screener-v2")).toBe("stock-screener-v2");
  });

  it("owns screener/research params under the distinct tab only", () => {
    expect(TAB_PARAM_OWNERS.screenerTab).toContain("stock-screener-v2");
    expect(TAB_PARAM_OWNERS.screenerTab).not.toContain("stock-hub");
    expect(TAB_PARAM_OWNERS.researchTab).toEqual(["stock-screener-v2"]);
  });

  it("redirects legacy stock-hub onto stock-screener-v2 preserving view", () => {
    expect(legacyDualHomeRedirect("?tab=stock-hub")).toEqual({
      tab: "stock-screener-v2",
    });
    expect(legacyDualHomeRedirect("?tab=stock-hub&view=research&researchTab=screener")).toEqual({
      tab: "stock-screener-v2",
      view: "research",
      params: { researchTab: "screener" },
    });
    expect(legacyDualHomeRedirect("?tab=research&researchTab=bars")).toEqual({
      tab: "stock-screener-v2",
      view: "research",
      params: { researchTab: "bars" },
    });
  });

  it("EquityHub surface files name the distinct address, never stock-hub as canonical", () => {
    for (const file of [
      "src/client/EquityHub.tsx",
      "src/supra/supraexp/composition/equityHubComposition.ts",
      "src/supra/supraexp/hubs/equityhub/index.ts",
    ]) {
      const text = readFileSync(file, "utf8");
      expect(text, file).toContain("stock-screener-v2");
      expect(text, file).not.toContain('registryTab: "stock-hub"');
      expect(text, file).not.toContain('routeId="stock-hub"');
      expect(text, file).not.toContain('registryId: "stock-hub"');
    }
  });
});
