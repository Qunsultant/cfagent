import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { subscribeToRouteChanges } from "../../../client/router";
import { getDefaultView } from "../../../client/routes";

/**
 * Shared URL-synced-tabs behavior (#1804 S2, issue #2027): one behavior
 * for every tabbed surface, consumed by both the `Tabs` primitive and
 * `CapabilityNavBar` — the #1379 ScreenersHub pattern, generalized.
 *
 * - Read order: query `param`, query `aliases` in order (legacy params
 *   such as `screenerTab`, read-only), bare hash, hash `param`, hash
 *   `aliases` — mirroring ScreenersHub's `parseScreenerTabFromUrl`.
 * - Write: only `param` is ever written (aliases stay read-only, so a
 *   legacy param migrates to the canonical one on first change).
 * - Retention: every visited tab joins `visitedTabs`; panels render
 *   mounted-hidden for visited tabs (see `TabPanel retain` mode) so
 *   in-flight and finished work survives tab switches.
 * - Back/forward and left-nav navigation: a route subscription re-reads
 *   the URL and adopts it, covering both popstate and the "routechange"
 *   event navigateToTab dispatches after pushState (issue 2896: a
 *   popstate-only listener missed left-nav view changes entirely, so
 *   the URL moved but the tab stayed). A URL that names no tab adopts
 *   the default (issue #3978: back to the bare URL returns to the
 *   default tab instead of keeping the previous URL's tab).
 * - Default (#7320 S1): a route's default tab comes from the registry
 *   (`registryTab` — the route's `defaultView` in nav-config.json), not
 *   from a literal in the panel. A canonical `view` param that names a
 *   tab the surface does not know resolves to the default AND reports
 *   the raw value in `unknownView`, so the panel renders the explicit
 *   unknown-view state instead of silently landing on the default.
 *   Only the canonical param reports: an alias value that does not
 *   resolve is a stale bookmark and is treated as "no tab given".
 */
interface UseUrlSyncedTabsBaseOptions<T extends string> {
  /** Canonical query param, e.g. "view". */
  param: string;
  /** Legacy params, read in order, never written. */
  aliases?: string[];
  isValid: (value: unknown) => value is T;
  /** Prop override (e.g. a parent driving the tab): takes precedence at
   *  mount and is adopted whenever it changes — mirroring the hub's
   *  original mount effect, so a parent redirect always wins. */
  initialTab?: T | null;
  onTabChange?: (tab: T) => void;
}

export type UseUrlSyncedTabsOptions<T extends string> =
  | (UseUrlSyncedTabsBaseOptions<T> & {
      /** Route id whose registry `defaultView` is this surface's default. */
      registryTab: string;
      defaultTab?: T;
    })
  | (UseUrlSyncedTabsBaseOptions<T> & {
      registryTab?: undefined;
      defaultTab: T;
    });

export interface UseUrlSyncedTabsResult<T extends string> {
  activeTab: T;
  visitedTabs: ReadonlySet<T>;
  handleTabChange: (tab: string) => void;
  /** Reset the selection to the default WITHOUT writing the URL. */
  resetToDefault: () => void;
  /**
   * The raw value of the canonical param when it names a tab this
   * surface does not know (#7320 S1); null otherwise. Only the
   * canonical param reports — see readCanonicalRawFromHref: an alias
   * value that does not resolve is a stale bookmark, not an unknown
   * view. The panel renders the explicit unknown-view state while
   * this is set.
   */
  unknownView: string | null;
}

function readRawTabFromHref(href: string, param: string, aliases: string[]): string | null {
  try {
    const url = new URL(href, "http://localhost");
    const query = url.searchParams.get(param);
    if (query !== null) return query;
    for (const alias of aliases) {
      const value = url.searchParams.get(alias);
      if (value !== null) return value;
    }
    const hash = url.hash.replace(/^#/, "");
    if (hash) {
      const hashParams = new URLSearchParams(hash);
      const hashValue = hashParams.get(param);
      if (hashValue !== null) return hashValue;
      for (const alias of aliases) {
        const value = hashParams.get(alias);
        if (value !== null) return value;
      }
      // A bare hash names a tab directly (no `param=` wrapper).
      if (!hash.includes("=")) return hash;
    }
  } catch {
    // Malformed URL, ignore
  }
  return null;
}

/**
 * The raw value of the CANONICAL param only (query `param`, then hash
 * `param`) — no aliases, no bare hash. Only a value read here can
 * report as an unknown view: the canonical param is the registry
 * grammar's view address, so a value it names that the surface does
 * not know is an explicit unknown view. An alias value that does not
 * resolve is a stale bookmark, not an unknown view — it is treated as
 * "no tab given" (the pre-#7320 behavior). This matters because the
 * `tab` alias collides with the route param: on a canonical URL
 * `/?tab=<route-id>` the alias reads the route id, which is never a
 * valid view — reporting it would show the unknown state on the
 * route's own landing URL (OptionsHub / ScreenersHub / EquityHub all
 * carry the `tab` alias, preserved by the #2892 retention register).
 */
function readCanonicalRawFromHref(href: string, param: string): string | null {
  try {
    const url = new URL(href, "http://localhost");
    const query = url.searchParams.get(param);
    if (query !== null) return query;
    const hash = url.hash.replace(/^#/, "");
    if (hash) {
      const hashValue = new URLSearchParams(hash).get(param);
      if (hashValue !== null) return hashValue;
    }
  } catch {
    // Malformed URL, ignore
  }
  return null;
}

function readTabFromHref<T extends string>(
  href: string,
  param: string,
  aliases: string[],
  isValid: (value: unknown) => value is T,
): T | null {
  const raw = readRawTabFromHref(href, param, aliases);
  return raw !== null && isValid(raw) ? raw : null;
}

export function useUrlSyncedTabs<T extends string>(
  options: UseUrlSyncedTabsOptions<T>,
): UseUrlSyncedTabsResult<T> {
  const { param, aliases = [], isValid, initialTab = null, onTabChange } = options;
  const aliasKey = aliases.join(",");
  // #7320 S1: the default comes from the registry when the caller names
  // its route; a route without a defaultView is a programming error —
  // fail loud at mount instead of landing on an undefined tab.
  const defaultTab = useMemo<T>(() => {
    if (options.registryTab) {
      const fromRegistry = getDefaultView(options.registryTab);
      if (fromRegistry === undefined) {
        throw new Error(
          `useUrlSyncedTabs: route "${options.registryTab}" has no defaultView in the registry (nav-config.json)`,
        );
      }
      return fromRegistry as T;
    }
    if (options.defaultTab === undefined) {
      throw new Error("useUrlSyncedTabs: pass registryTab or defaultTab");
    }
    return options.defaultTab;
  }, [options.registryTab, options.defaultTab]);
  const readFromLocation = useCallback((): T | null => {
    if (typeof window === "undefined") return null;
    return readTabFromHref(window.location.href, param, aliases, isValid);
  }, [param, aliasKey]);
  const readCanonicalRawFromLocation = useCallback((): string | null => {
    if (typeof window === "undefined") return null;
    return readCanonicalRawFromHref(window.location.href, param);
  }, [param]);

  const initialResolvedTab = useMemo<T>(() => {
    if (initialTab && isValid(initialTab)) return initialTab;
    const fromUrl = readFromLocation();
    if (fromUrl) return fromUrl;
    return defaultTab;
  }, [initialTab, isValid, readFromLocation, defaultTab]);
  const initialUnknownView = useMemo<string | null>(() => {
    if (initialTab && isValid(initialTab)) return null;
    const raw = readCanonicalRawFromLocation();
    if (raw !== null && !isValid(raw)) return raw;
    return null;
  }, [initialTab, isValid, readCanonicalRawFromLocation]);

  const [activeTab, setActiveTab] = useState<T>(initialResolvedTab);
  const [unknownView, setUnknownView] = useState<string | null>(initialUnknownView);
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<T>>(
    () => new Set([initialResolvedTab]),
  );

  // Adopt the prop only when it CHANGES — never on tab clicks. (An effect
  // keyed on activeTab would fight every user tab change by resetting to
  // the prop; the original hub effect was keyed on the prop alone.)
  const prevInitialTabRef = useRef<T | null>(initialTab);
  useEffect(() => {
    if (initialTab && isValid(initialTab) && initialTab !== prevInitialTabRef.current) {
      prevInitialTabRef.current = initialTab;
      setActiveTab(initialTab);
      setUnknownView(null);
      setVisitedTabs((prev) => new Set(prev).add(initialTab));
    }
  }, [initialTab, isValid]);

  const handleTabChange = useCallback(
    (newTabId: string) => {
      if (!isValid(newTabId)) return;
      setActiveTab(newTabId);
      setUnknownView(null);
      setVisitedTabs((prev) => new Set(prev).add(newTabId));
      onTabChange?.(newTabId);

      if (typeof window !== "undefined" && window.history) {
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.get(param) !== newTabId) {
            url.searchParams.set(param, newTabId);
            window.history.pushState(null, "", url.toString());
          }
        } catch {
          // Safe fallback for environments with restricted history
        }
      }
    },
    [isValid, onTabChange, param],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleRouteSync = () => {
      const tabFromUrl = readFromLocation();
      const rawFromUrl = readCanonicalRawFromLocation();
      if (tabFromUrl && tabFromUrl !== activeTab) {
        setActiveTab(tabFromUrl);
        setUnknownView(null);
        setVisitedTabs((prev) => new Set(prev).add(tabFromUrl));
        onTabChange?.(tabFromUrl);
      } else if (rawFromUrl !== null && !tabFromUrl) {
        // #7320 S1: the canonical param names a tab this surface does
        // not know — resolve to the default AND report the raw value,
        // so the panel renders the explicit unknown-view state.
        if (activeTab !== defaultTab) {
          setActiveTab(defaultTab);
          setVisitedTabs((prev) => new Set(prev).add(defaultTab));
          onTabChange?.(defaultTab);
        }
        if (unknownView !== rawFromUrl) setUnknownView(rawFromUrl);
      } else if (!tabFromUrl && activeTab !== defaultTab) {
        // #3978: back/forward to a URL that names no tab (the param
        // was never written, or was dropped by a tab change) adopts
        // the default — the tab the bare URL addresses — instead of
        // keeping the tab the previous URL named.
        setActiveTab(defaultTab);
        setUnknownView(null);
        setVisitedTabs((prev) => new Set(prev).add(defaultTab));
        onTabChange?.(defaultTab);
      } else if (!tabFromUrl && unknownView !== null) {
        setUnknownView(null);
      }
    };
    // popstate alone misses navigateToTab: it pushStates and dispatches
    // "routechange" instead, so a left-nav view change never reached the
    // hub (URL moved, tab stayed). subscribeToRouteChanges covers both.
    return subscribeToRouteChanges(handleRouteSync);
  }, [
    activeTab,
    defaultTab,
    onTabChange,
    readFromLocation,
    readCanonicalRawFromLocation,
    unknownView,
  ]);

  // Reset the selection to the default WITHOUT writing the URL.
  // A nested section calls this when its host stops showing it (its
  // TabPanel is hidden but retained), so a stale in-memory selection
  // never resurfaces on the next visit — the host's own URL write
  // (or the lack of the param) is the source of truth.
  const resetToDefault = useCallback(() => {
    setActiveTab((current) => (current === defaultTab ? current : defaultTab));
    setUnknownView(null);
    setVisitedTabs((prev) => (prev.has(defaultTab) ? prev : new Set(prev).add(defaultTab)));
  }, [defaultTab]);

  return {
    activeTab,
    visitedTabs,
    handleTabChange,
    resetToDefault,
    unknownView,
  };
}
