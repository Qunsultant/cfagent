/** @vitest-environment jsdom */
/**
 * #6248 — the Assets Hub registry + binding tabs are REMOVED (they were
 * #6147 S2). Both views mounted the same AccountBindingSelector; the
 * "registry" view still carried the Bind Account form, so it was a
 * binding surface too. Broker binding is done in Settings only now —
 * the hub keeps its four asset-class tabs, and the retired deep-links
 * fall back to the default forex tab.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  ScreenersHub,
  SCREENER_HUB_TABS,
  isValidScreenerTab,
} from "../src/client/ScreenersHub";
import {
  DEFAULT_LEFT_NAV_CONFIG,
  findNavItemConfig,
  isNavItemOrSubItemActive,
} from "../src/client/navConfig";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("#6248 — Assets Hub registry + binding tabs removed (were #6147 S2)", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    window.history.replaceState(null, "", "/screeners");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ bindings: [], registry: undefined }),
      })) as unknown as typeof fetch,
    );
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    root = null;
    container = null;
    vi.restoreAllMocks();
  });

  it("SCREENER_HUB_TABS carries the four asset classes only; registry/binding are invalid tabs", () => {
    expect([...SCREENER_HUB_TABS]).toEqual(["forex", "futures", "commodities", "bonds"]);
    expect(isValidScreenerTab("registry")).toBe(false);
    expect(isValidScreenerTab("binding")).toBe(false);
    expect(isValidScreenerTab("forex")).toBe(true);
    expect(isValidScreenerTab("nope")).toBe(false);
    expect(isValidScreenerTab(undefined)).toBe(false);
  });

  it("deep-links ?view=binding select the Forex tab and render the unknown-view notice (no binding panel)", async () => {
    window.history.replaceState(null, "", "/screeners?view=binding");

    await act(async () => {
      root?.render(<ScreenersHub activeEnv="TEST" />);
    });

    const activeTab = container?.querySelector('.capability-tab-btn[aria-selected="true"]');
    expect(activeTab).not.toBeNull();
    expect(activeTab?.textContent).toContain("Forex");

    expect(container?.textContent).toContain("Unknown view");
    expect(container?.querySelector('[role="tabpanel"]')).toBeNull();
    expect(container?.querySelector("#screener-tabpanel-registry")).toBeNull();
    expect(container?.querySelector("#screener-tabpanel-binding")).toBeNull();
    expect(container?.textContent).not.toContain("Account & Asset-Class Binding");
    expect(container?.textContent).not.toContain("Bind Account");
  });

  it("clicking tabs round-trips the URL among the asset views only", async () => {
    const pushStateSpy = vi.spyOn(window.history, "pushState");

    await act(async () => {
      root?.render(<ScreenersHub activeEnv="TEST" />);
    });

    const buttons = Array.from(container?.querySelectorAll(".capability-tab-btn") || []);
    expect(buttons).toHaveLength(4);
    const bondsBtn = buttons.find((b) => b.textContent?.includes("Bonds")) as HTMLButtonElement;
    expect(bondsBtn).toBeDefined();
    await act(async () => {
      bondsBtn.click();
    });
    expect(String(pushStateSpy.mock.calls[pushStateSpy.mock.calls.length - 1][2])).toContain(
      "view=bonds",
    );
    expect(container?.querySelector("#screener-tabpanel-bonds")?.hasAttribute("hidden")).toBe(false);
  });

  it("composition: one tablist, four tabs, zero tabpanels for an unknown view (notice-instead)", async () => {
    window.history.replaceState(null, "", "/screeners?view=binding");

    await act(async () => {
      root?.render(<ScreenersHub activeEnv="TEST" />);
    });

    expect(container?.querySelectorAll('[role="tablist"]').length).toBe(1);
    expect(container?.querySelectorAll(".capability-tab-btn").length).toBe(4);
    expect(container?.querySelectorAll('[role="tabpanel"]').length).toBe(0);
    expect(container?.textContent).toContain("Unknown view");
  });

  it("#4681: the hub still activates on the forex views; registry/binding sub-items are gone", () => {
    const item = findNavItemConfig(DEFAULT_LEFT_NAV_CONFIG, "assets-hub");
    expect(item).toBeDefined();
    expect(item!.subItems!.map((sub) => sub.id)).toEqual([
      "forex",
      "futures",
      "commodities",
      "bonds",
    ]);
    // The hub still activates on its live views, including the legacy
    // ?tab=screeners address (the view-match list).
    window.history.replaceState(null, "", "/?tab=assets-hub&view=forex");
    expect(isNavItemOrSubItemActive(item!, "assets-hub")).toBe(true);
    window.history.replaceState(null, "", "/?tab=screeners&view=forex");
    expect(isNavItemOrSubItemActive(item!, "screeners")).toBe(true);
  });
});
