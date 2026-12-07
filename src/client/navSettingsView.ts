/**
 * Issue #6147 S4 — the Settings page: one address, sub-routes.
 *
 * Home: `?tab=nav-settings`. Sub-route scheme, following the app's
 * existing `?tab=` + `?view=` deep-link pattern (`src/client/router.ts`
 * `parseViewFromSearch`, same idiom as `dataHubView.ts`):
 * `?tab=nav-settings&view=broker|data-provider|display|ticker|navigation`.
 *
 * - `view=broker` (default): the broker picker (BrokerDynamicMenu
 *   Broker Selection section) plus the Environment & Connection
 *   controls — mode toggle, sync, connect, and the account &
 *   asset-class binding selector (merged into Broker in #6938; the
 *   retired `view=environment` deep link falls back to `broker`).
 * - `view=data-provider`: the data-source picker.
 * - `view=display`: Preferences & Interface minus Pipeline — theme,
 *   layout, font scale, policy mode, auto-refresh, report
 *   confirmations, Ads & Partner Deals. (Pipeline policy is NOT a
 *   Settings sub-tab: it left the menu entirely in S3, for Data Hub.)
 * - `view=ticker`: Market Data & Ticker Tape controls.
 * - `view=navigation`: navigation presets + visible-tabs pills
 *   (NavSettingsPage's own sections).
 *
 * This module is pure: URLSearchParams in, values out. No window, no
 * fetch, no Cloudflare — the same hexagonal shape as `dataHubView.ts`.
 */

import { getDefaultView } from "./routes";
import { parseRawViewFromSearch, resolveView } from "./viewResolution";

/** The one Settings home tab id. */
export const NAV_SETTINGS_TAB = "nav-settings";

/** The Settings home's views, in strip order. */
export type NavSettingsView =
  | "broker"
  | "data-provider"
  | "display"
  | "ticker"
  | "navigation";

export const NAV_SETTINGS_VIEWS: readonly NavSettingsView[] = [
  "broker",
  "data-provider",
  "display",
  "ticker",
  "navigation",
];

export const NAV_SETTINGS_VIEW_LABELS: Record<NavSettingsView, string> = {
  broker: "Broker",
  "data-provider": "Data provider",
  display: "Display",
  ticker: "Ticker",
  navigation: "Navigation",
};

export function isNavSettingsView(value: unknown): value is NavSettingsView {
  return (
    typeof value === "string" &&
    (NAV_SETTINGS_VIEWS as readonly string[]).includes(value)
  );
}

/**
 * Canonicalize a raw `?view=` value: an unknown or missing view falls
 * back to the route's registry defaultView. Never throws,
 * never returns an invalid view. Renderers must check the
 * parse result's `unknownView` first — a present-but-unknown value
 * resolves here for address resolution only.
 * (The retired `view=environment` deep link falls back here too —
 * #6938 merged Environment & Connection into the Broker view.)
 */
export function normalizeNavSettingsView(value: unknown): NavSettingsView {
  if (isNavSettingsView(value)) return value;
  // #7320 S1: the default comes from the registry (the route's
  // defaultView), not a literal here — the pin test proves the registry
  // carries one for this route.
  return getDefaultView(NAV_SETTINGS_TAB) as NavSettingsView;
}

export interface NavSettingsDeepLink {
  view: NavSettingsView;
  /**
   * Present-but-unknown `?view=` value (#7320 S1); the home renders the
   * explicit unknown-view state while set. Null when the address is fine.
   */
  unknownView: string | null;
}

/** Parse the home's deep link out of a query string. */
export function parseNavSettingsDeepLink(
  search: string,
): NavSettingsDeepLink {
  return resolveView(
    getDefaultView(NAV_SETTINGS_TAB) as NavSettingsView,
    isNavSettingsView,
    parseRawViewFromSearch(search),
  );
}
