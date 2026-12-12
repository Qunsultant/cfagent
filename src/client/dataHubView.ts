/**
 * Issue #4585 — the DataHub home: one address, sub-routes, and the
 * retirement of the duplicate addresses.
 *
 * Home: `?tab=data-hub`. Sub-route scheme, following the app's existing
 * `?tab=` + `?view=` deep-link pattern (`src/client/router.ts`
 * `parseViewFromSearch`):
 * `?tab=data-hub&view=data-providers|feeds|data-lifecycle|downloads|pipeline-policy`.
 *
 * - `view=data-providers` (default): the market-data provider provisioning
 *   lifecycle (`DataProvidersPanel`) plus the BYOK provider-credential cards
 *   (`AlpacaSignInCard` TEST + PROD) — moved here from Platform Admin.
 * - feeds left in #7523: jobs and runs live on Workflows (the old
 *   address redirects there, filtered to feeds).
 * - `view=data-lifecycle`: clean state, platform bootstrap & tenant
 *   bootstrap (`DataLifecyclePanel`) — moved here from Platform Admin.
 * - `view=downloads`: parameters & export (`DownloadsPanel`) — moved here
 *   from Platform Admin.
 * - `view=pipeline-policy`: retry budgets and notifications
 *   (`PipelinePolicyPanel`) — moved here from the settings menu (#6147 S3).
 *
 * Retired addresses (each maps to the home):
 * - `?tab=platform-admin&view=data-providers` → `?tab=data-hub&view=data-providers`.
 * - `?tab=platform-admin&view=data-lifecycle` → `?tab=data-hub&view=data-lifecycle`.
 * - `?tab=platform-admin&view=downloads` → `?tab=data-hub&view=downloads`.
 *
 * This module is pure: URLSearchParams in, values out. No window, no
 * fetch, no Cloudflare — the same hexagonal shape as the S1 primitives
 * (`src/services/consolidatedScheduling.ts`). The shell (`Chat.tsx`)
 * applies `legacyPlatformAdminHubRedirect` with a replace (never a push,
 * so back/forward never re-lands on a retired address).
 */

import { getDefaultView } from "./routes";
import { parseRawViewFromSearch, resolveView } from "./viewResolution";

/** The one DataHub home tab id. */
export const DATA_HUB_TAB = "data-hub";

/** The consolidated home's views. */
export type DataHubView = "data-providers" | "data-lifecycle" | "downloads" | "pipeline-policy";

export const DATA_HUB_VIEWS: readonly DataHubView[] = [
  "data-providers",
  "data-lifecycle",
  "downloads",
  "pipeline-policy",
];

export const DATA_HUB_VIEW_LABELS: Record<DataHubView, string> = {
  "data-providers": "Data Providers",
  "data-lifecycle": "Data Lifecycle",
  downloads: "Parameters & Export",
  "pipeline-policy": "Pipeline Policy",
};

export function isDataHubView(value: unknown): value is DataHubView {
  return (
    typeof value === "string" && (DATA_HUB_VIEWS as readonly string[]).includes(value)
  );
}

/**
 * Canonicalize a raw `?view=` value: an unknown or missing view falls
 * back to the route's registry defaultView. Never throws,
 * never returns an invalid view. Renderers must check the
 * parse result's `unknownView` first — a present-but-unknown value
 * resolves here for address resolution only.
 */
export function normalizeDataHubView(value: unknown): DataHubView {
  if (isDataHubView(value)) return value;
  // #7320 S1: the default comes from the registry (the route's
  // defaultView), not a literal here — the pin test proves the registry
  // carries one for this route.
  return getDefaultView(DATA_HUB_TAB) as DataHubView;
}

export interface DataHubDeepLink {
  view: DataHubView;
  /**
   * Present-but-unknown `?view=` value (#7320 S1); the home renders the
   * explicit unknown-view state while set. Null when the address is fine.
   */
  unknownView: string | null;
}

/** Parse the home's deep link out of a query string. */
export function parseDataHubDeepLink(search: string): DataHubDeepLink {
  return resolveView(
    getDefaultView(DATA_HUB_TAB) as DataHubView,
    isDataHubView,
    parseRawViewFromSearch(search),
  );
}
