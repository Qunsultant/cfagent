/**
 * Deep-link catalog (#2776) — every left-nav node maps to a shareable URL.
 *
 * Follows the externalized-menu idiom (#2529 navConfig.ts, #2624
 * platformAdminConfig.ts): navigation is DATA, components stay layout-only.
 * To add or change a link, edit nav-config.json (issue #2977) — not
 * the nav components. Every node carries its own explicit `url` in the
 * registry (#7320 S1); this module only READS it and parses it into a
 * DeepLink. Nothing here derives an address from an id by convention.
 *
 * The catalog is keyed by nav-node key, not bare id: the top-level
 * `stock-screener-v2` item and the `screeners` sub-item under it are different
 * nodes with different links (?tab=stock-screener-v2 vs ?tab=stock-screener-v2&view=stocks).
 */
import {
  DEFAULT_LEFT_NAV_CONFIG,
  platformAdminSectionFromNavId,
  type LeftNavConfig,
  type NavMenuItemConfig,
  type NavSubMenuItemConfig,
} from "./navConfig";
import { navigateToTab } from "./router";
import { getRoute, type RouteId } from "./routes";
import { getRegisteredCopilots } from "./chat/copilotRegistry";
import { navConfigData } from "@supra/exp/config";
import {
  DEEP_LINK_ACTIONS,
  GENERATED_ACTION_URLS,
  GENERATED_NAV_URLS,
  type DeepLinkActionId,
  type DeepLinkActionTarget,
} from "./deepLinks.generated";

export type DeepLink =
  | { tab: RouteId; view?: string; params?: Record<string, string> }
  | { href: string; newTab?: boolean };

/**
 * The orphan table (#7320 S1): links with no tree node — the OODA nav
 * item (hardcoded in buildDefaultLeftNavConfig, not a route), the
 * autopilot sub-tabs, and the best-trade research link. Everything
 * else lives on its node as `url` in nav-config.json; this table holds
 * only what no node owns, so it can never drift from the registry.
 */
export const DEEP_LINK_OVERRIDES: Record<string, DeepLink> =
  navConfigData.deepLinks as unknown as Record<string, DeepLink>;

/** Catalog key for a nav node: bare id for top-level items, parent:id for subs. */
export function navNodeKey(parentId: string | null, id: string): string {
  return parentId ? `${parentId}:${id}` : id;
}

/** Parse a registry `url` into a DeepLink: a query address becomes
 *  {tab, view?, params?}; an absolute path becomes {href, newTab?}. */
export function deepLinkFromUrl(url: string, newTab?: boolean): DeepLink {
  if (url.startsWith("/")) {
    return newTab ? { href: url, newTab } : { href: url };
  }
  const params = new URLSearchParams(url.startsWith("?") ? url.slice(1) : url);
  const tab = params.get("tab") ?? "";
  const link: { tab: string; view?: string; params?: Record<string, string> } = {
    tab,
  };
  const view = params.get("view");
  if (view !== null) link.view = view;
  const rest: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    if (key !== "tab" && key !== "view") rest[key] = value;
  }
  if (Object.keys(rest).length > 0) link.params = rest;
  return link;
}

/**
 * Deep link for one nav node (#7320 S1): the node's own registry `url`
 * first, then an orphan override, then the explicit legacy
 * `platform-admin:<section>` mapping (#4585 — the router still parses
 * that form, so deep links resolve it the same way), then — only for a
 * node the registry does not know (a hand-built test config) — the id
 * as written, which renders the explicit unknown-route / unknown-view
 * state. An unknown id is never silently rewritten to autopilot.
 */
export function deepLinkForNavNode(parentId: string | null, id: string): DeepLink {
  if (parentId === null) {
    const route = getRoute(id);
    if (route) return deepLinkFromUrl(route.url);
  } else {
    const subMenus = navConfigData.subMenus as unknown as Record<
      string,
      { id?: unknown; url?: unknown; newTab?: unknown }[]
    >;
    const item = (subMenus[parentId] ?? []).find((entry) => entry.id === id);
    if (item && typeof item.url === "string") {
      return deepLinkFromUrl(item.url, item.newTab === true ? true : undefined);
    }
  }
  const keyed = DEEP_LINK_OVERRIDES[navNodeKey(parentId, id)];
  if (keyed) return keyed;
  if (parentId !== null) {
    const bare = DEEP_LINK_OVERRIDES[id];
    if (bare) return bare;
  }
  // Legacy form (#4585): `platform-admin:<section>` nav ids predate the
  // registry's explicit urls. Unvalidated, as before — an unknown
  // section renders the platform-admin unknown-view state. The bare
  // `platform-admin` id never reaches this branch: the registry lookup
  // above returns its bare url (`?tab=platform-admin`, no `view=ads`).
  const legacySection = platformAdminSectionFromNavId(id);
  if (legacySection) return { tab: "platform-admin", view: legacySection };
  // Bare sub-item id (#2776): the old table carried bare keys for
  // sub-items addressable without their parent (only sandbox-checkout
  // ever had one). A bare id matching exactly one sub-item resolves to
  // that item's registry url; an ambiguous id falls through to the
  // id-as-written fallback below.
  if (parentId === null) {
    const subMenus = navConfigData.subMenus as unknown as Record<
      string,
      { id?: unknown; url?: unknown; newTab?: unknown }[]
    >;
    const matches = Object.values(subMenus).flatMap((items) =>
      items.filter((entry) => entry.id === id && typeof entry.url === "string"),
    );
    if (matches.length === 1) {
      const only = matches[0];
      return deepLinkFromUrl(only.url as string, only.newTab === true ? true : undefined);
    }
  }
  if (parentId === null) return { tab: id };
  // A parented id that is itself a route falls through to its own page
  // (#2970: assets-hub:review resolves to the review route, not to a
  // view under the hub) — only a genuinely parent-owned id becomes a
  // view under the parent.
  const route = getRoute(id);
  if (route) return deepLinkFromUrl(route.url);
  return { tab: parentId, view: id };
}

/** URL string for a deep link: query form for tabs, absolute path otherwise. */
export function deepLinkHref(link: DeepLink): string {
  if ("href" in link) return link.href;
  const params = new URLSearchParams();
  params.set("tab", link.tab);
  if (link.view) params.set("view", link.view);
  if (link.params) {
    for (const [key, value] of Object.entries(link.params)) params.set(key, value);
  }
  return `?${params.toString()}`;
}

/** URL string for one nav node. */
export function deepLinkHrefForNavNode(parentId: string | null, id: string): string {
  const generated = (GENERATED_NAV_URLS as Record<string, string>)[navNodeKey(parentId, id)];
  return generated ?? deepLinkHref(deepLinkForNavNode(parentId, id));
}

/**
 * URL string for a route plus page-owned extra params (#7320 S1): the
 * `?tab=` part always comes from the route's registry `url`; the extra
 * params are the destination page's own params (TAB_PARAM_OWNERS), never
 * a second address. Pages link to a route's bare address with its
 * inner state through this — never by writing a `?tab=` literal.
 */
export function routeHref(routeId: string, extraParams?: Record<string, string>): string {
  const base = getRoute(routeId)?.url ?? `?tab=${routeId}`;
  if (!extraParams || Object.keys(extraParams).length === 0) return base;
  const params = new URLSearchParams(base.startsWith("?") ? base.slice(1) : base);
  for (const [key, value] of Object.entries(extraParams)) params.set(key, value);
  return `?${params.toString()}`;
}

/** Follow a deep link: SPA navigation for tabs, page navigation for hrefs. */
export function navigateToDeepLink(link: DeepLink): void {
  if (typeof window === "undefined") return;
  if ("href" in link) {
    if (link.newTab) window.open(link.href, "_blank", "noopener");
    else window.location.href = link.href;
    return;
  }
  navigateToTab(link.tab, link.view, link.params);
}

export type { DeepLinkActionId } from "./deepLinks.generated";

/**
 * Deep link for one generated action id (#7494): the id resolves through
 * the generated catalog (registry data, never a hand-written URL) and the
 * existing surfaceTabHref shape, so an action's address is built the same
 * way as every surface tab's. Extra params are the destination's own
 * state (e.g. `schedule=<id>` pre-selects one schedule on trigger-now).
 */
export function actionLink(id: DeepLinkActionId, extraParams?: Record<string, string>): DeepLink {
  const target: DeepLinkActionTarget = DEEP_LINK_ACTIONS[id];
  const base = deepLinkFromUrl(
    surfaceTabHref(
      {
        surface: target.surface,
        page: target.page as RouteId,
        pageView: target.pageView,
        param: target.param,
        values: [target.value],
      },
      target.value,
    ),
  );
  if (!extraParams || Object.keys(extraParams).length === 0) return base;
  if ("href" in base) return base;
  return { ...base, params: { ...(base.params ?? {}), ...extraParams } };
}

/** URL string for one generated action id, plus extra params (#7494). */
export function actionHref(id: DeepLinkActionId, extraParams?: Record<string, string>): string {
  const generated = (GENERATED_ACTION_URLS as Record<string, string>)[id];
  if (!generated) return deepLinkHref(actionLink(id, extraParams));
  if (!extraParams || Object.keys(extraParams).length === 0) return generated;
  const params = new URLSearchParams(generated.slice(1));
  for (const [k, v] of Object.entries(extraParams)) params.set(k, v);
  return `?${params.toString()}`;
}

export interface DeepLinkCatalogEntry {
  parentId: string | null;
  id: string;
  key: string;
  link: DeepLink;
  href: string;
}

type NavNodeLike = {
  id: string;
  subItems?: NavSubMenuItemConfig[] | NavMenuItemConfig["subItems"];
};

/** A nav node with sub-items whose id is not a route at all has no
 *  destination: it is a menu, not a link. Both nav surfaces render such
 *  a parent as a toggle-only button (LeftNavBar renders no href for it;
 *  NavigationMenu's top-strip entry toggles without navigating), because
 *  there is no page to land on and the catalog fallback (autopilot)
 *  would be a wrong link. Issue 4630: the sandbox parent is the only
 *  such node today — its bare deep-link key is gone, and its checkout
 *  sub-item (`sandbox-checkout`) is the address. */
export function isDestinationLessMenuParent(id: string, hasSubItems: boolean): boolean {
  return hasSubItems && getRoute(id) === undefined;
}

/** Every linkable node in a nav config, each with its resolved deep link.
 *  Destination-less menu parents carry no entry (see
 *  isDestinationLessMenuParent); their sub-items still walk below. */
export function buildDeepLinkCatalog(
  config: LeftNavConfig = DEFAULT_LEFT_NAV_CONFIG,
): DeepLinkCatalogEntry[] {
  const entries: DeepLinkCatalogEntry[] = [];
  const walk = (parentId: string | null, nodes: NavNodeLike[]) => {
    for (const node of nodes) {
      const hasSubItems = (node.subItems?.length ?? 0) > 0;
      if (!isDestinationLessMenuParent(node.id, hasSubItems)) {
        const link = deepLinkForNavNode(parentId, node.id);
        const key = navNodeKey(parentId, node.id);
        const baseHref = deepLinkHref(link);
        entries.push({
          parentId,
          id: node.id,
          key,
          link,
          href: `${baseHref}${baseHref.includes("?") ? "&" : "?"}nav=${encodeURIComponent(key)}`,
        });
      }
      if (hasSubItems) {
        walk(node.id, node.subItems as NavNodeLike[]);
      }
    }
  };
  for (const section of config.sections) {
    walk(null, section.items);
  }
  return entries;
}

/** The default catalog, built from the default left-nav config. */
export const DEEP_LINK_CATALOG: DeepLinkCatalogEntry[] = buildDeepLinkCatalog();

// ---------------------------------------------------------------------------
// In-page tab surfaces (#2776, expanded scope: nothing is excluded).
//
// A surface tab link is page + param + value. The canonical param is `view`
// wherever the surface already syncs through it (the established
// useUrlSyncedTabs convention); surfaces wired by this issue get a distinct
// `<surface>Tab` param so they can never collide with an outer tab system
// on the same page (Iaaa inside the admin page, Reports inside the hub).
// Keys are (surface, param, value) — never a bare tab id — so `ads` on
// RevenueTab, `ads` as a route, and AdsTab's own tabs never collide.
// ---------------------------------------------------------------------------

export interface SurfaceTabDef {
  /** Surface id, e.g. "payments", "iaaa-admin", "risk-analysis". */
  surface: string;
  /** Host page tab; null when host-dependent (modals open from many pages). */
  page: RouteId | null;
  /** Host page's view value when the surface lives under a view. */
  pageView?: string;
  /** Canonical query param for this surface's tabs. */
  param: string;
  /** Every tab id on the surface. */
  values: readonly string[];
}

/**
 * The editable surface-tab data. Already-synced surfaces keep their
 * existing param (`view`); newly wired surfaces get a distinct param.
 * The modal surface has no fixed page: its href is built with the host
 * page at link time (see surfaceTabHref).
 */
export const SURFACE_TAB_DEFS: SurfaceTabDef[] =
  navConfigData.deepLinkSurfaces as unknown as SurfaceTabDef[];

/**
 * Issue #4629 (S4 of #4625) — the chat copilot surface, generated from
 * the registry at runtime. The copilot tabs derive from
 * `getRegisteredCopilots()` (AgentChatTabContent.tsx), so the surface
 * reads the same registry: a new registration gets its URL automatically,
 * with no catalog edit. The registry module carries only type imports,
 * so this import cannot cycle back through the nav (verified: no value
 * imports in copilotRegistry.ts).
 */
export function chatSurfaceTabDef(): SurfaceTabDef {
  return {
    surface: "chat",
    page: "chat",
    param: "view",
    values: getRegisteredCopilots().map((copilot) => copilot.id),
  };
}

/** Every surface-tab def: the static catalog plus the registry-generated chat surface. */
export function getSurfaceTabDefs(): SurfaceTabDef[] {
  return [...SURFACE_TAB_DEFS, chatSurfaceTabDef()];
}

export interface SurfaceTabEntry {
  surface: string;
  page: RouteId | null;
  pageView?: string;
  param: string;
  value: string;
  key: string;
  href: string;
}

/** Href for one surface tab. Host-dependent surfaces need their page. */
export function surfaceTabHref(def: SurfaceTabDef, value: string, pageOverride?: RouteId): string {
  const page = pageOverride ?? def.page;
  const params = new URLSearchParams();
  if (page) params.set("tab", page);
  if (def.pageView) params.set("view", def.pageView);
  params.set(def.param, value);
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

/** Every surface tab, each with its href (host pages filled in where fixed). */
export function buildSurfaceTabCatalog(): SurfaceTabEntry[] {
  const entries: SurfaceTabEntry[] = [];
  for (const def of getSurfaceTabDefs()) {
    for (const value of def.values) {
      entries.push({
        surface: def.surface,
        page: def.page,
        pageView: def.pageView,
        param: def.param,
        value,
        key: `${def.surface}:${def.param}:${value}`,
        href: surfaceTabHref(def, value),
      });
    }
  }
  return entries;
}

export const SURFACE_TAB_CATALOG: SurfaceTabEntry[] = buildSurfaceTabCatalog();
