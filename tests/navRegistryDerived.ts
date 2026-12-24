/**
 * Derived nav-registry expectations (#7838).
 *
 * The registry (`src/supra/supraexp/config/nav-config.json`, loaded
 * here through the `@supra/exp` barrel as `navConfigData`) is the one
 * home of routes, nav entries, sub-menus, deep-link surfaces, and
 * persona compositions. Count pins that hand-write its sizes
 * (routes 47 → 48, nav entries 28 → 29, …) break on every lane that
 * adds an entry and prove nothing the registry does not already say.
 * Per the #3116 precedent in tests/nav_config_data_2977.test.ts, the
 * signal is shape: uniqueness, contiguity, ordering, and equality
 * between two representations (registry vs. loader vs. built nav).
 *
 * Suites import these derivations instead of hand numbers: adding a
 * route/entry/sub-item/surface then needs no count edits anywhere,
 * while a duplicate id, a gap in navOrder, a reordered neighbour, or
 * a loader drifting from the registry still fails.
 */
import { navConfigData } from "@supra/exp";
import { PERSONA_COMPOSITIONS } from "../src/client/navConfig";

export interface RegistryRoute {
  id: string;
  surface?: string;
  audience?: string;
  defaultView?: unknown;
  navEntry?: { navOrder: number; label?: string };
  [key: string]: unknown;
}

export interface RegistrySubItem {
  id: string;
  url?: string;
  audience?: string;
  [key: string]: unknown;
}

export const registryRoutes = navConfigData.routes as unknown as RegistryRoute[];
export const registryRouteIds: string[] = registryRoutes.map((r) => r.id);

/** Routes carrying a nav entry, in display (navOrder) order. */
export const navEntryRoutes: RegistryRoute[] = registryRoutes
  .filter((r) => r.navEntry)
  .sort((a, b) => a.navEntry!.navOrder - b.navEntry!.navOrder);
export const navEntryIdsInOrder: string[] = navEntryRoutes.map((r) => r.id);

/** The contiguous 0..n-1 run the navOrders must form, n derived. */
export function expectedNavOrders(): number[] {
  return Array.from({ length: navEntryRoutes.length }, (_, i) => i);
}

/** Display-order neighbours of a nav entry (undefined at the ends). */
export function navNeighbours(id: string): {
  prev: string | undefined;
  next: string | undefined;
} {
  const index = navEntryIdsInOrder.indexOf(id);
  return {
    prev: index > 0 ? navEntryIdsInOrder[index - 1] : undefined,
    next:
      index >= 0 && index + 1 < navEntryIdsInOrder.length
        ? navEntryIdsInOrder[index + 1]
        : undefined,
  };
}

export const registrySubMenus = navConfigData.subMenus as unknown as Record<
  string,
  RegistrySubItem[]
>;
export const subMenuGroupIds: string[] = Object.keys(registrySubMenus);
export const registrySubItems: { parent: string; item: RegistrySubItem }[] =
  Object.entries(registrySubMenus).flatMap(([parent, items]) =>
    items.map((item) => ({ parent, item })),
  );

export interface RegistryDeepLinkSurface {
  surface: string;
  page: string | null;
  values: string[];
  audience?: string;
  [key: string]: unknown;
}

export const registryDeepLinkSurfaces =
  navConfigData.deepLinkSurfaces as unknown as RegistryDeepLinkSurface[];
export const deepLinkValueCount: number = registryDeepLinkSurfaces.reduce(
  (total, surface) => total + surface.values.length,
  0,
);

/** Surface-kind (template/shell/hub/exception) counts over routes. */
export function surfaceKindCounts(
  routes: readonly { surface?: string }[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const route of routes) {
    const kind = String(route.surface);
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}

/** Derived by audience rule (SW-23); no hand composition lists. */
export const registryPersonaCompositions = PERSONA_COMPOSITIONS as Record<
  string,
  string[]
>;

/** Top-level (non sub-item) availability ids of one persona composition. */
export function personaCompositionTopIds(audience: string): string[] {
  return (registryPersonaCompositions[audience] ?? []).filter(
    (id) => !id.includes(":"),
  );
}
