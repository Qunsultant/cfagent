/**
 * Canonical URL per template-state route (issue #3837).
 *
 * ONE table, used by both conformance gates: the jsdom composed gate
 * (tests/template_composed_gate_4825.test.tsx) and the Playwright
 * rendered-page gate (tests/supra/supraivv/playwright/specs/rendered-conformance.spec.ts). A route's
 * canonical URL is the URL its template surface mounts at — the URL a
 * user lands on, and the URL both gates measure. A registry change
 * fails here instead of silently drifting either gate.
 *
 * Default: the route's own URL from nav-config.json (the URL registry,
 * SSOT until #7494 slice 2 inverts it). Overrides — each with the
 * reason the default is not the mounted URL — are externalized in
 * the one CI config home, config/ci/quality-gates.json
 * `ci.playwright.urlOverrides` (#8168), shared with the generated
 * Playwright route universe.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { templateRoutes } from "./template_route_tree";

const NAV_CONFIG = JSON.parse(
  readFileSync(
    join(__dirname, "..", "src", "supra", "supraexp", "config", "nav-config.json"),
    "utf8",
  ),
) as { routes: { id: string; url: string }[] };

const NAV_URL_BY_ID = new Map(NAV_CONFIG.routes.map((r) => [r.id, r.url]));

const CANONICAL_SEARCH_OVERRIDES: Record<string, string> = Object.fromEntries(
  Object.entries(
    (
      JSON.parse(
        readFileSync(join(__dirname, "..", "config", "ci", "quality-gates.json"), "utf8"),
      ) as {
        ci: { playwright: { urlOverrides: Record<string, { url: string }> } };
      }
    ).ci.playwright.urlOverrides,
  ).map(([id, o]) => [id, o.url]),
);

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
