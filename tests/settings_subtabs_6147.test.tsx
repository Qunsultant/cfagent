/** @vitest-environment jsdom */
/**
 * Issue #6147 (S4, item 9) — Settings page sub-tabs per area.
 *
 * The page no longer stacks every section: five sub-tabs with their own
 * URLs (`?tab=nav-settings&view=<id>`), only the active sub-tab
 * renders. Mapping (plan §1.9, as merged by #6938 item 1): Broker
 * (which also carries the Environment & Connection controls — mode,
 * sync, connection status, binding selector; the retired
 * `view=environment` deep link falls back to Broker), Data provider,
 * Display (Preferences & Interface minus Pipeline — Pipeline left
 * the menu entirely in S3; Ads & Partner Deals goes in Display),
 * Ticker, Navigation (Presets + Visible tabs).
 *
 * Render harness follows tests/settings_menu_core_6147.test.tsx
 * (NavSettingsPage, page variant, server render — no effects run;
 * the view comes from window.location.search at render time, so the
 * harness pushStates the URL it wants before rendering).
 */
import { describe, it, expect } from "vitest";
import React from "react";
import ReactDOMServer from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { NavSettingsPage } from "../src/client/NavSettingsPage";
import { BrokerDynamicMenu } from "../src/client/BrokerDynamicMenu";
import {
  NAV_SETTINGS_VIEWS,
  NAV_SETTINGS_VIEW_LABELS,
  isNavSettingsView,
  normalizeNavSettingsView,
  parseNavSettingsDeepLink,
} from "../src/client/navSettingsView";
import { leftNavConfigIds } from "../src/client/navPresets";

const MENU_SRC = fs.readFileSync(
  path.resolve(process.cwd(), "src/client/BrokerDynamicMenu.tsx"),
  "utf8",
);

function renderPage(search = "/?tab=nav-settings"): string {
  window.history.pushState(null, "", search);
  return ReactDOMServer.renderToString(
    <NavSettingsPage
      visibleTabs={Object.fromEntries(
        leftNavConfigIds().map((id) => [id, true]),
      )}
      activePreset="alltabs"
      onToggleTabVisibility={() => {}}
      onApplyPreset={() => {}}
      settingsMenuProps={{
        userLogin: "OpenAIMP",
        activeEnv: "TEST",
      }}
    />,
  );
}

function stripLabels(html: string): string[] {
  return [...html.matchAll(/<span class="ui-tab-label">([^<]+)<\/span>/g)].map(
    (m) => m[1],
  );
}

describe("Issue #6147 (S4) — settings sub-tabs", () => {
  it("6147-S4-P21: the view registry lists the five sub-tabs in order, with labels", () => {
    expect([...NAV_SETTINGS_VIEWS]).toEqual([
      "broker",
      "data-provider",
      "display",
      "ticker",
      "navigation",
    ]);
    expect(NAV_SETTINGS_VIEW_LABELS).toEqual({
      broker: "Broker",
      "data-provider": "Data provider",
      display: "Display",
      ticker: "Ticker",
      navigation: "Navigation",
    });
    expect(isNavSettingsView("broker")).toBe(true);
    // #6938: the Environment view retired — it is no longer a view,
    // and its deep link falls back to Broker like any unknown view.
    expect(isNavSettingsView("environment")).toBe(false);
    expect(isNavSettingsView("pipeline-policy")).toBe(false);
    expect(isNavSettingsView("nope")).toBe(false);
    expect(normalizeNavSettingsView("ticker")).toBe("ticker");
    expect(normalizeNavSettingsView("environment")).toBe("broker");
    expect(normalizeNavSettingsView("nope")).toBe("broker");
    expect(normalizeNavSettingsView(undefined)).toBe("broker");
    expect(parseNavSettingsDeepLink("?tab=nav-settings&view=display")).toEqual({
      view: "display",
      unknownView: null,
    });
    expect(parseNavSettingsDeepLink("?tab=nav-settings")).toEqual({
      view: "broker",
      unknownView: null,
    });
    expect(parseNavSettingsDeepLink("?tab=nav-settings&view=nope")).toEqual({
      view: "broker",
      // #7320 S1: the fallback is kept, but it is no longer silent.
      unknownView: "nope",
    });
  });

  it("6147-S4-P22: the page renders a tablist with all five tabs, in registry order", () => {
    const html = renderPage();
    expect(html).toContain('role="tablist"');
    expect(stripLabels(html)).toEqual([
      "Broker",
      "Data provider",
      "Display",
      "Ticker",
      "Navigation",
    ]);
  });

  it("6147-S4-P23: only the active sub-tab renders — default is Broker, which also carries Environment & Connection", () => {
    const html = renderPage();
    // Broker section (and the persistent header) render…
    expect(html).toContain("broker-select-pills");
    expect(html).toContain("broker-brand-title");
    // …and since #6938 the Broker view also renders the merged
    // Environment & Connection controls (mode, sync, connection,
    // binding selector) directly below the Broker section…
    expect(html).toContain("<span>Environment &amp; Connection</span>");
    expect(html).toContain("account-binding-selector");
    // …nothing else does.
    expect(html).not.toContain("<span>Data provider</span>");
    expect(html).not.toContain("<span>Preferences &amp; Interface</span>");
    expect(html).not.toContain("ticker-tape-section");
    expect(html).not.toContain("Navigation presets");
    expect(html).not.toContain("Visible tabs");
  });

  it("6147-S4-P24: each sub-tab renders its own section and no other", () => {
    // #7320 S1 notice-instead: the retired `view=environment` deep
    // link no longer renders the Broker page. The resolver still maps
    // it to Broker (P21) as the notice's "Go to" target, but the page
    // renders only the UnknownView notice, never default content.
    const env = renderPage("/?tab=nav-settings&view=environment");
    expect(env).toContain("Unknown view");
    expect(env).toContain("environment");
    expect(env).toContain('role="tablist"');
    expect(env).not.toContain("broker-select-pills");
    expect(env).not.toContain("<span>Environment &amp; Connection</span>");
    expect(env).not.toContain("account-binding-selector");
    expect(env).not.toContain("broker-brand-title");
    expect(env).not.toContain("<span>Data provider</span>");
    expect(env).not.toContain('role="tabpanel"');

    const data = renderPage("/?tab=nav-settings&view=data-provider");
    expect(data).toContain("data-provider-select-pills");
    expect(data).not.toContain("broker-select-pills");
    expect(data).not.toContain("<span>Preferences &amp; Interface</span>");

    const display = renderPage("/?tab=nav-settings&view=display");
    expect(display).toContain("<span>Preferences &amp; Interface</span>");
    expect(display).toContain("broker-brand-title");
    expect(display).not.toContain("broker-select-pills");
    expect(display).not.toContain("ticker-tape-section");

    const ticker = renderPage("/?tab=nav-settings&view=ticker");
    expect(ticker).toContain("ticker-tape-section");
    expect(ticker).not.toContain("broker-select-pills");
    expect(ticker).not.toContain("<span>Preferences &amp; Interface</span>");

    const nav = renderPage("/?tab=nav-settings&view=navigation");
    expect(nav).toContain("Navigation presets");
    expect(nav).toContain("Visible tabs");
    // The Navigation tab is the page's own sections, not the menu.
    expect(nav).not.toContain("broker-dynamic-menu-page");
    expect(nav).not.toContain("broker-select-pills");
  });

  it("6147-S4-P25: an unknown view renders only the UnknownView notice, never the Broker page", () => {
    // #7320 S1 notice-instead: unknown view, no default content.
    const html = renderPage("/?tab=nav-settings&view=nope");
    expect(html).toContain("Unknown view");
    expect(html).toContain("nope");
    expect(html).toContain('role="tablist"');
    expect(html).not.toContain("broker-select-pills");
    expect(html).not.toContain("Navigation presets");
    expect(html).not.toContain('role="tabpanel"');
  });

  it("6147-S4-P26: the floating menu is unchanged — all sections stack", () => {
    window.history.pushState(null, "", "/?tab=nav-settings");
    const html = ReactDOMServer.renderToString(
      <BrokerDynamicMenu
        initialOpen
        userLogin="OpenAIMP"
        activeEnv="TEST"
      />,
    );
    expect(html).toContain("broker-select-pills");
    expect(html).toContain("<span>Environment &amp; Connection</span>");
    expect(html).toContain("<span>Data provider</span>");
    expect(html).toContain("<span>Preferences &amp; Interface</span>");
    expect(html).toContain("ticker-tape-section");
    expect(html).toContain("Open Navigation Settings");
  });

  it("6147-S4-P27: the binding badge's Change goes to the Broker tab in page variant", () => {
    // #6938 merged the binding selector into the Broker view, so the
    // header badge navigates to Broker (not Environment) from any
    // other sub-tab — and scrolls when already on Broker. The
    // floating menu still scrolls (all sections are in the DOM there).
    expect(MENU_SRC).toContain('navigateToTab("nav-settings", "broker")');
    expect(MENU_SRC).not.toContain(
      'navigateToTab("nav-settings", "environment")',
    );
    const html = renderPage();
    expect(html).toContain(
      'title="Change the active account binding in Settings"',
    );
  });
});
