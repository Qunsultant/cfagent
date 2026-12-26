/**
 * #7838 owner correction 2026-12-19: Stock Screener v2 is its OWN
 * sub-menu entry + sub-tab at `?tab=stock-screener-v2`, Fluent page
 * only. Original EquityHub/EquityHub untouched at its own
 * `?tab=equity-hub` entry — separate label, route, sub-menu.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { legacyDualHomeRedirect, TAB_PARAM_OWNERS } from "../src/client/router";
import { mapTabToTradingSubTab } from "../src/client/chat/types";
import { getRoute } from "../src/client/routes";
import { navConfigData as navConfig } from "@supra/exp";
import { PERSONA_COMPOSITIONS, buildDefaultLeftNavConfig } from "../src/client/navConfig";

describe("stock screener v2 own sub-menu/sub-tab (#7838)", () => {
  it("registers separate routes/labels: Equity Hub vs Stock Screener v2", () => {
    const v2 = getRoute("stock-screener-v2") as any;
    const hub = getRoute("equity-hub") as any;
    expect(v2?.url).toBe("?tab=stock-screener-v2");
    expect(v2?.crumb).toBe("Stock Screener v2");
    expect(v2?.navEntry?.label).toBe("Stock Screener v2");
    expect(hub?.url).toBe("?tab=equity-hub");
    expect(hub?.crumb).toBe("Equity Hub");
    expect(hub?.navEntry?.label).toBe("Equity Hub");
  });

  it("left nav carries both entries, each with its own sub-menu", () => {
    const items = buildDefaultLeftNavConfig().sections.flatMap((s) => s.items);
    const v2 = items.find((i) => i.id === "stock-screener-v2");
    const hub = items.find((i) => i.id === "equity-hub");
    expect(v2?.label).toBe("Stock Screener v2");
    expect(hub?.label).toBe("Equity Hub");
    expect(v2?.subItems?.map((s) => s.id)).toEqual(["screener", "runs"]);
    for (const s of v2?.subItems ?? []) expect(s.url).toContain("?tab=stock-screener-v2");
    expect(hub?.subItems?.length).toBeGreaterThan(0);
    for (const s of hub?.subItems ?? []) expect(s.url).toContain("?tab=equity-hub");
    const compositions = JSON.stringify(PERSONA_COMPOSITIONS);
    expect(compositions).toContain('"stock-screener-v2:screener"');
    expect(compositions).toContain('"equity-hub:research"');
  });

  it("maps each tab to its own trading sub-tab; no equity-hub redirect", () => {
    expect(mapTabToTradingSubTab("stock-screener-v2")).toBe("stock-screener-v2");
    expect(mapTabToTradingSubTab("equity-hub")).toBe("equity-hub");
    expect(legacyDualHomeRedirect("?tab=equity-hub")).toBeNull();
    expect(legacyDualHomeRedirect("?tab=equity-hub&view=research")).toBeNull();
    expect(legacyDualHomeRedirect("?tab=research&researchTab=bars")).toEqual({
      tab: "equity-hub",
      view: "research",
      params: { researchTab: "bars" },
    });
  });

  it("original owns screener/research params; v2 does not", () => {
    expect(TAB_PARAM_OWNERS.screenerTab).toContain("equity-hub");
    expect(TAB_PARAM_OWNERS.screenerTab).not.toContain("stock-screener-v2");
    expect(TAB_PARAM_OWNERS.researchTab).toEqual(["equity-hub"]);
  });

  it("TradeHub renders Fluent only at v2, EquityHub only at equity-hub", () => {
    const tradeHub = readFileSync("src/client/TradeHub.tsx", "utf8");
    expect(tradeHub).toContain(
      '{effectiveSubTab === "stock-screener-v2" && renderStockScreenerV2()}',
    );
    expect(tradeHub).toContain('{effectiveSubTab === "equity-hub" && renderEquityHub()}');
    expect(tradeHub).toContain('"stock-screener-v2": "Stock Screener v2"');
    const equity = readFileSync("src/client/EquityHub.tsx", "utf8");
    expect(equity).toContain('registryTab: "equity-hub"');
    expect(equity).not.toContain("stock-screener-v2");
  });
});
