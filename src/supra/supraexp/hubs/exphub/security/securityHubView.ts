/**
 * Issue #4585 — the SecurityHub home: one address, sub-routes, and the
 * retirement of the duplicate addresses.
 *
 * Home: `?tab=security-hub`. Sub-route scheme, following the app's existing
 * `?tab=` + `?view=` deep-link pattern (`src/client/router.ts`
 * `parseViewFromSearch`):
 * `?tab=security-hub&view=iaaa-admin|users|admin-access|profile|pdp|pep|pip|pap`.
 *
 * - `view=iaaa-admin` (default): read-only memberships, genesis & audit
 *   (`IaaaAdminPanel`) — moved here from Platform Admin.
 * - `view=users`: user profiles, tenant memberships & account linkage
 *   (`UserAdminPanel`) — moved here from Platform Admin.
 * - `view=admin-access`: request admin access from the platform owner
 *   (`AdminAccessSection`) — moved here from Platform Admin, with its
 *   request state.
 * - `view=profile`: the signed-in user's profile (`ProfileSection`,
 *   display name + phone) — surfaced here; it was mounted only in the
 *   onboarding screen before.
 * - `view=pdp`: the Policy Decision Point's live state (`PdpPanel`,
 *   issue #4651) — active snapshot + source, policy-source resolution,
 *   and the frozen obligations, read-only.
 * - `view=pep`: the Policy Enforcement Point's live state (`PepPanel`,
 *   issue #4653) — gated-route inventory, enforcement state, and the
 *   recent-decisions record (none yet — honest empty state), read-only.
 * - `view=pip`: the Policy Information Point's live state (`PipPanel`,
 *   issue #4655) — attribute schema, sources, and the signed-in
 *   user's own attributes, read-only.
 * - `view=pap`: the Policy Administration Point (`PolicyProposalsPanel`,
 *   issue 4658) — the approval-gated policy-proposal editor moved
 *   here from the IAAA Admin Overview (issue #2838 endpoints);
 *   the frozen obligations stay read-only, never edited here.
 *
 * Retired addresses (each maps to the home):
 * - `?tab=platform-admin&view=iaaa-admin` → `?tab=security-hub&view=iaaa-admin`.
 * - `?tab=platform-admin&view=users` → `?tab=security-hub&view=users`.
 * - `?tab=platform-admin&view=admin-access` → `?tab=security-hub&view=admin-access`.
 *
 * This module is pure: URLSearchParams in, values out. No window, no
 * fetch, no Cloudflare — the same hexagonal shape as the S1 primitives
 * (`src/services/consolidatedScheduling.ts`). The shell (`Chat.tsx`)
 * applies `legacyPlatformAdminHubRedirect` with a replace (never a push,
 * so back/forward never re-lands on a retired address).
 */

import { getDefaultView } from "../../../../../client/routes";
import { parseRawViewFromSearch, resolveView } from "../../../../../client/viewResolution";

/** The one SecurityHub home tab id. */
export const SECURITY_HUB_TAB = "security-hub";

/** The consolidated home's views. */
export type SecurityHubView = "iaaa-admin" | "users" | "admin-access" | "profile" | "pdp" | "pep" | "pip" | "pap";

export const SECURITY_HUB_VIEWS: readonly SecurityHubView[] = [
  "iaaa-admin",
  "users",
  "admin-access",
  "profile",
  "pdp",
  "pep",
  "pip",
  "pap",
];

export const SECURITY_HUB_VIEW_LABELS: Record<SecurityHubView, string> = {
  "iaaa-admin": "IAAA Admin",
  users: "Users",
  "admin-access": "Admin Access",
  profile: "Profile",
  pdp: "PDP",
  pep: "PEP",
  pip: "PIP",
  pap: "PAP",
};

export function isSecurityHubView(value: unknown): value is SecurityHubView {
  return (
    typeof value === "string" &&
    (SECURITY_HUB_VIEWS as readonly string[]).includes(value)
  );
}

/**
 * Canonicalize a raw `?view=` value: an unknown or missing view falls
 * back to the route's registry defaultView. Never throws,
 * never returns an invalid view. Renderers must check the
 * parse result's `unknownView` first — a present-but-unknown value
 * resolves here for address resolution only.
 */
export function normalizeSecurityHubView(value: unknown): SecurityHubView {
  if (isSecurityHubView(value)) return value;
  // #7320 S1: the default comes from the registry (the route's
  // defaultView), not a literal here — the pin test proves the registry
  // carries one for this route.
  return getDefaultView(SECURITY_HUB_TAB) as SecurityHubView;
}

export interface SecurityHubDeepLink {
  view: SecurityHubView;
  /**
   * Present-but-unknown `?view=` value (#7320 S1); the home renders the
   * explicit unknown-view state while set. Null when the address is fine.
   */
  unknownView: string | null;
}

/** Parse the home's deep link out of a query string. */
export function parseSecurityHubDeepLink(search: string): SecurityHubDeepLink {
  return resolveView(
    getDefaultView(SECURITY_HUB_TAB) as SecurityHubView,
    isSecurityHubView,
    parseRawViewFromSearch(search),
  );
}
