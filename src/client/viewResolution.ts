/**
 * View resolution (#7320 S1) — the one shared `?view=` resolver.
 *
 * Pure: strings in, values out. No window, no fetch, no router, no
 * registry import — the caller supplies the default view (from the
 * registry's `defaultView` via `getDefaultView`) and its own
 * vocabulary, so the pure view modules (notably schedulesHomeView,
 * whose S2-P13 pin forbids a `./router` import) can resolve views
 * without dragging the router in. Every tabbed surface resolves its
 * view through this one function instead of its own fallback chain.
 */

export type ResolvedView<T extends string> = {
  view: T;
  /** Present-but-unknown `?view=` value; null when the address is fine. */
  unknownView: string | null;
};

/**
 * Resolve a raw `?view=` value against a route's views (#7320 S1):
 * absent means the route's default view (the bare URL addresses it);
 * present and valid means itself; present but invalid means the default
 * view AND the raw value in `unknownView`, so the renderer shows the
 * explicit unknown-view state instead of silently landing on the
 * default. The default is never applied silently to a present-but-
 * unknown value — the caller must check `unknownView` first.
 */
export function resolveView<T extends string>(
  defaultView: T,
  isValid: (value: unknown) => value is T,
  rawView: string | null,
): ResolvedView<T> {
  if (rawView === null) return { view: defaultView, unknownView: null };
  if (isValid(rawView)) return { view: rawView, unknownView: null };
  return { view: defaultView, unknownView: rawView };
}

/**
 * Raw view id carried by a query string (#7320 S1): the `?view=` value
 * as written, or null when the URL names no view. Unlike
 * `parseViewFromSearch` this does no validation — the caller validates
 * through `resolveView`, so a present-but-unknown value survives to
 * render the unknown-view state instead of being silently dropped.
 */
export function parseRawViewFromSearch(search: string): string | null {
  return new URLSearchParams(search).get("view");
}
