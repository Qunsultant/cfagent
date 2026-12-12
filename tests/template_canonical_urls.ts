/**
 * Canonical URL per template-state route (issue #3837).
 *
 * ONE table, used by both conformance gates: the jsdom composed gate
 * (tests/template_composed_gate_4825.test.tsx) and the Playwright
 * rendered-page gate (e2e/rendered-conformance.spec.ts). A route's
 * canonical URL is the URL its template surface mounts at — the URL a
 * user lands on, and the URL both gates measure. A registry change
 * fails here instead of silently drifting either gate.
 *
 * Default: the route's own URL from nav-config.json (the URL registry,
 * SSOT until #7494 slice 2 inverts it). Overrides, each with the
 * reason the default is not the mounted URL:
 * - "risk-analysis": the route IS the order page's risk sub-tab; it
 *   mounts at /?tab=order&orderTab=risk, not at nav-config's
 *   ?tab=risk-analysis.
 * - "data-hub": the default data-providers view renders a NESTED Tabs
 *   inside DataProvidersPanel; pipeline-policy has no nested tabs, so
 *   the canonical mount has exactly one visible panel.
 * - "nav-settings": the default broker view renders the settings
 *   menu, which Chat wires with props the gates do not supply;
 *   navigation renders its Cards from props alone.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { templateRoutes } from "./template_route_tree";

const NAV_CONFIG = JSON.parse(
<<<<<<< origin/main
  readFileSync(join(__dirname, "..", "src", "supra", "supraexp", "config", "nav-config.json"), "utf8"),
=======
  readFileSync(join(__dirname, "..", "src", "supra", "supraexp", "config", "nav-config.json"), "utf8"),
>>>>>>> origin/fix/7534-supraexp-folder-v2
) as { routes: { id: string; url: string }[] };

const NAV_URL_BY_ID = new Map(NAV_CONFIG.routes.map((r) => [r.id, r.url]));

const CANONICAL_SEARCH_OVERRIDES: Record<string, string> = {
  "risk-analysis": "/?tab=order&orderTab=risk",
  "data-hub": "/?tab=data-hub&view=pipeline-policy",
  "nav-settings": "/?tab=nav-settings&view=navigation",
};

export function canonicalSearch(routeId: string): string {
  const override = CANONICAL_SEARCH_OVERRIDES[routeId];
  if (override) return override;
  const url = NAV_URL_BY_ID.get(routeId);
  if (!url) {
    throw new Error(`no nav-config URL for template route "${routeId}"`);
  }
  return url.startsWith("/") ? url : `/${url}`;
}

/** Every template-state route with its canonical URL, sorted by id. */
export function templateCanonicalUrls(): { id: string; search: string }[] {
  return templateRoutes().map(({ id }) => ({ id, search: canonicalSearch(id) }));
}
