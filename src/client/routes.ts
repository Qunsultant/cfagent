/**
 * Route table (#1804 S1, issue #1808) — the single source of truth for
 * navigation. The table data lives in nav-config.json (issue #2977);
 * every left-nav page registers ONCE there; the nav items,
 * breadcrumbs, active states, and visibility defaults are all derived
 * from this table (see NavigationMenu.tsx and Chat.tsx).
 *
 * Shape of an entry:
 * - `id` is the tab id carried in the URL (`?tab=<id>`). All 42 ids Chat
 *   has ever used are entries, including the six legacy/alias ids
 *   (trading, orders, scanner, reports, schedules, options) that never
 *   render as nav items but still land on a page. Issue #2596 added
 *   the 33rd id, "options-screener", as a real nav entry (navOrder 26).
 *   Platform Admin was added as the 34th id (navOrder 27) as a real page.
 *   Products was added as the 35th id (navOrder 28) as a real page.
 *   Billing was added as the 36th id (navOrder 29) as a real page.
 *   Issue #4530 retired the Products route into the Product Hub, which
 *   took its navOrder 28 slot as the 37th id. Issue #4574 retired the
 *   Queues route into the Schedules home (dead-letter-queue view);
 *   navOrders 12..30 shift down one, keeping 0..29 across the 30 nav
 *   entries; the route count is 43. Issue #4575 retired the two
 *   top-level ids `audit` and `nlq` into the one "Audit & Vault" route
 *   (`?tab=audit-vault&view=audit|nlq`), which took the audit slot;
 *   navOrders 21..29 shift down one, keeping 0..28 across the 29 nav
 *   entries; the route count is 42. Issue 4682 retired the three
 *   marketing nav entries (referrals, ads, social) into the one
 *   Marketing Hub route (`?tab=marketing-hub`), which took the
 *   referrals slot at navOrder 10; navOrders 13..28 shift down two,
 *   keeping 0..26 across the 27 nav entries; the route count is 45.
 *   Issue #5169 added the 46th id, "observability", as a real nav
 *   entry (navOrder 27) — the OTel R2 archive file browser; navOrders
 *   0..27 across the 28 nav entries.
 * - `navEntry` is present only for the 28 entries that render in the nav.
 *   Its `navOrder` reproduces the historical sidebar/top-strip order, so
 *   deriving NAVIGATION_ITEMS from this table changes nothing visible.
 * - `navGroup` is the nav entry highlighted when this tab is active. It
 *   replaces `isTabActive`'s hand-coded groups: trading highlights
 *   autopilot, orders highlights order, and the four hub children
 *   highlight screeners.
 * - `crumb` is the breadcrumb label, which differs from the nav label on
 *   13 entries (e.g. nav "Autopilot Control" vs crumb "Autopilot").
 *
 * The retention flag IS in this table since #2077: trading ids carry
 * `retain: true` and chat/types.ts derives TRADING_TABS from it, so the
 * hub's retained set cannot drift from the route table (see #388).
 * The component map itself lives as TAB_CONTENT in Chat.tsx (#2077):
 * the six stateful inline tabs still own Chat-local state, so their
 * content definitions stay with that state until they are extracted
 * into components; the switch over them is already one table-keyed
 * lookup pinned against this table. The table stays sorted
 * alphabetically by id so concurrent additions land at different
 * positions instead of one prepend anchor (the CHANGELOG lesson).
 */
import { navConfigData } from "@supra/exp/config";

export type RouteCategory =
  "Execution" | "Intelligence" | "Playbooks" | "Platform" | "Billing" | "Marketing";

export type RouteBadgeType = "pro" | "live" | "ai" | "mcp" | "new" | "neutral";

/**
 * Which surface renders the route (#7320 S1): `template` (PageTemplate),
 * `shell` (PageShell), `hub` (renders inside a hub's PageShell wrapper),
 * or `exception` (not a page — e.g. chat — with `surfaceReason` naming
 * why the template does not apply). The register lives in
 * nav-config.json, one field per route; this type is the shape of that
 * field. The conformance test reads the registry, it does not own the
 * list.
 */
export type RouteSurface = "template" | "shell" | "hub" | "exception";

/**
 * Which persona composition a surface belongs to (#7838): `consumer`
 * (paid/non-paid end users), `tenant` (tenant admins), `platform`
 * (platform operators), or `admin` (platform admins). The register
 * lives in nav-config.json — every route, sub-menu item, synthetic
 * nav item, and deep-link surface carries one — and the persona
 * compositions there list, per audience, the availability ids that
 * audience's menu contains (see navConfig.ts PERSONA_COMPOSITIONS).
 * Audience is a composition fact, not an authorization gate.
 */
export type SurfaceAudience = "consumer" | "tenant" | "platform" | "admin";

export interface NavEntryMeta {
  label: string;
  shortLabel: string;
  /** Display order in the nav (0-based, unique across nav entries). */
  navOrder: number;
  defaultVisible: boolean;
  badge?: string;
  badgeType?: RouteBadgeType;
}

export interface RouteDef {
  id: string;
  /**
   * Retained in the always-mounted trading hub (hidden when inactive),
   * instead of a TAB_CONTENT entry (#2077). The hub owns these ids'
   * sub-tab mapping; the table is the single source of truth for the set.
   */
  retain?: boolean;
  /**
   * Retained shell page (#2149): rendered from SHELL_CONTENT mounted-hidden
   * when inactive, instead of a TAB_CONTENT entry. Deliberately NOT `retain`:
   * TRADING_TABS derives from `retain`, so a `retain` flag here would route
   * the page to the trading hub. Shell retention is the same mounted-hidden
   * idea, applied to standalone pages.
   */
  shellRetain?: boolean;
  /** Nav entry highlighted when this tab is active. */
  navGroup: string;
  /** Breadcrumb label. */
  crumb: string;
  category: RouteCategory;
  /** Persona composition this route belongs to (#7838); every registry route carries one. */
  audience: SurfaceAudience;
  /** NavIcons key, resolved by NavigationMenu. */
  icon: string;
  description: string;
  /** Present only for entries that render in the nav. */
  navEntry?: NavEntryMeta;
  /**
   * The route's canonical address (#7320 S1): the one URL that names
   * this route, e.g. `?tab=schedules`. Every sub-menu item and link
   * carries its own `url` in the same registry; no address is derived
   * by convention anywhere in the client.
   */
  url: string;
  /** Which surface renders the route (template | shell | hub | exception). */
  surface: RouteSurface;
  /** Why the route has its surface (for `exception`, why the template does not apply). */
  surfaceReason: string;
  /** Component file rendering the route, when the register names one. */
  surfaceFile?: string;
  /** Wave that migrates the route to PageTemplate, when one is planned. */
  surfaceWave?: string;
  /**
   * The view the bare route URL addresses (#7320 S1): `?tab=schedules`
   * is the `list` view. Only routes with `?view=` sub-views carry one;
   * a view the URL names that is not a view of this route renders the
   * explicit unknown-view state instead of falling back here.
   */
  defaultView?: string;
}

export type Route = RouteDef & ({ navEntry: NavEntryMeta } | { navEntry?: undefined });

/**
 * Route table data lives in nav-config.json (issue #2977). This module
 * loads it and derives the route helpers; edit the data file, not this
 * module, to add, rename, reorder, or hide a route.
 */
export const ROUTES: Route[] = navConfigData.routes as unknown as Route[];

export type RouteId = Route["id"];

const ROUTE_MAP: ReadonlyMap<string, Route> = new Map(ROUTES.map((r) => [r.id, r]));

/**
 * Type guard for entries that render in the nav. (Needed because the
 * table is a literal union: members without navEntry lack the property
 * entirely, so a plain `r.navEntry !== undefined` does not typecheck.)
 */
export function hasNavEntry(r: Route): r is Extract<Route, { navEntry: NavEntryMeta }> {
  return "navEntry" in r;
}

export function getRoute(id: string): Route | undefined {
  return ROUTE_MAP.get(id);
}

/**
 * Resolve a tab id against the registry (#7320 S1): a known id resolves
 * to itself; an unknown or missing id resolves to null. There is no
 * silent fallback to autopilot — the caller renders the explicit
 * unknown-route state. (The bare URL, with no tab at all, is the one
 * case that still lands on the default tab, and that decision lives in
 * Chat, not here.)
 */
export function resolveRouteId(id: string): RouteId | null {
  return ROUTE_MAP.has(id) ? (id as RouteId) : null;
}

/** The route's canonical address from the registry, or undefined when the id is unknown. */
export function getRouteUrl(id: string): string | undefined {
  return getRoute(id)?.url;
}

/** The route's audience from the registry, or undefined when the id is unknown. */
export function getRouteAudience(id: string): SurfaceAudience | undefined {
  return getRoute(id)?.audience;
}

/** The route's surface from the registry, or undefined when the id is unknown. */
export function getRouteSurface(id: string): RouteSurface | undefined {
  return getRoute(id)?.surface;
}

/** The view the route's bare URL addresses, or undefined when the route has no views. */
export function getDefaultView(id: string): string | undefined {
  return getRoute(id)?.defaultView;
}

/** Breadcrumb label for a tab; unknown ids read as "Revenue" (the historical ternary default). */
export function getCrumb(id: string): string {
  return getRoute(id)?.crumb ?? "Revenue";
}

/** Nav entry highlighted when `id` is active (alias ids highlight their group). */
export function getNavGroup(id: string): string {
  return getRoute(id)?.navGroup ?? "autopilot";
}

/** Visibility defaults, derived: every nav entry defaults to visible. */
export const DEFAULT_VISIBLE_NAV_TABS: Record<string, boolean> = Object.fromEntries(
  ROUTES.filter(hasNavEntry).map((r) => [r.id, r.navEntry.defaultVisible]),
);
