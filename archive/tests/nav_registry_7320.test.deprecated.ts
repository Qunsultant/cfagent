// superseded-by: tests/supra/suprareg/component/nav-surfaces.generated.contract.small.i2.test.ts (preserved assertions generated from this archive copy by scripts/generate/generate-preserved-contract-tests.mjs, #9096)
/**
 * Issue #7320 — navigation-registry pins (SW-51, PROPOSED): the
 * registry (`src/supra/supraexp/config/nav-config.json`) is the one home of every
 * URL. Every route, sub-menu item, and platform-admin section item
 * carries an explicit `url`; every route carries a `surface`
 * (template | shell | hub | exception) with its reason; the typed
 * ROUTES table, the router, and the deep links all read the registry
 * — nothing derives a URL by convention, and no `?tab=` / `?view=`
 * string literal lives outside the registry layer.
 *
 * The deepLinks section holds orphans only: keys no route or
 * sub-menu item names (the 8 below). A key the registry can already
 * address is a gap, not an override.
 *
 * Scope note: the literal scan covers `src/client` only. The same
 * strings still live outside the client — agent prompt prose
 * (`src/agents/prompts/stockCopilotPrompt.ts`, model-facing copy),
 * service-composed links (`src/services/providerUxLinks.ts`,
 * `bizCopilot*.ts`, `productAccess.ts`, `productMarketing.ts`), and
 * server OAuth/callback redirects (`src/supra/suprasec/doors/authHandlers.ts`,
 * `messaging.ts`, `trading.ts`) — each a named follow-up, not a
 * silent exclusion: converting them means teaching the prompt, the
 * service link maps, or the OAuth return paths to read the registry,
 * which is its own slice.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { TAB_PARAM_OWNERS } from "../../src/client/router";
import { ROUTES } from "../../src/client/routes";
import {
  registryRouteIds,
  registrySubItems,
  surfaceKindCounts,
} from "../../tests/navRegistryDerived";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT = join(ROOT, "src", "client");

function readJson(rel: string): any {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
}

const navConfig = readJson("src/supra/supraexp/config/nav-config.json");
const routes: any[] = navConfig.routes;
const routeById = new Map<string, any>(routes.map((r: any) => [r.id, r]));
const subItems: Array<{ parent: string; item: any }> = Object.entries(navConfig.subMenus).flatMap(
  ([parent, items]: [string, any]) => (items as any[]).map((item) => ({ parent, item })),
);
const sectionItems: any[] = (navConfig.platformAdminSections as any[]).flatMap((s: any) => s.items);

describe("registry: every entry carries an explicit url (#7320)", () => {
  it("every route's url is exactly ?tab=<its own id>", () => {
    // #7838: count derives from the registry; the loader table must
    // carry exactly the registry ids, unique and in registry order.
    expect(routes.map((r: any) => r.id)).toEqual(registryRouteIds);
    expect(ROUTES.map((r) => r.id)).toEqual(registryRouteIds);
    expect(new Set(registryRouteIds).size).toBe(registryRouteIds.length);
    for (const route of routes) {
      expect(typeof route.url).toBe("string");
      expect(route.url).toBe(`?tab=${route.id}`);
    }
  });

  it("every sub-menu item carries a url (a ?tab= address, or a new-tab path)", () => {
    expect(subItems).toHaveLength(registrySubItems.length);
    expect(
      new Set(subItems.map(({ parent, item }) => `${parent}:${item.id}`)).size,
    ).toBe(subItems.length);
    for (const { parent, item } of subItems) {
      expect(typeof item.url).toBe("string");
      const isTabAddress = item.url.startsWith("?tab=");
      // The one path URL: the sandbox checkout opens in a new tab.
      const isNewTabPath = item.url.startsWith("/") && item.newTab === true;
      expect(
        isTabAddress || isNewTabPath,
        `${parent}:${item.id} url ${JSON.stringify(item.url)}`,
      ).toBe(true);
    }
  });

  it("every platform-admin section item carries a url", () => {
    expect(sectionItems.length).toBe(9);
    for (const item of sectionItems) {
      expect(typeof item.url).toBe("string");
      expect(item.url.startsWith("?tab=platform-admin&view=")).toBe(true);
    }
  });
});

describe("registry: urls are unique where they must be (#7320)", () => {
  it("route urls are unique", () => {
    expect(new Set(routes.map((r: any) => r.url)).size).toBe(routes.length);
  });

  it("sub-item urls are unique among themselves", () => {
    const urls = subItems.map(({ item }) => item.url);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("a sub-item url matching a route url is exactly that route's bare url", () => {
    const routeUrlToId = new Map(routes.map((r: any) => [r.url, r.id]));
    for (const { item } of subItems) {
      if (!routeUrlToId.has(item.url)) continue;
      // #7523: the schedules "runs" sub-item points at the Workflows
      // ledger route — the one ledger lives there now.
      if (item.id === "runs") {
        expect(routeUrlToId.get(item.url)).toBe("workflow-runs");
        continue;
      }
      expect(item.id).toBe(routeUrlToId.get(item.url));
    }
  });
});

describe("registry: surface register (#7320)", () => {
  it("every route carries a valid surface and a reason", () => {
    for (const route of routes) {
      expect(["template", "shell", "hub", "exception"]).toContain(route.surface);
      expect(typeof route.surfaceReason).toBe("string");
      expect(route.surfaceReason.length).toBeGreaterThan(0);
    }
  });

  it("surface counts match the register (derived, kinds exhaustive)", () => {
    const counts = surfaceKindCounts(routes);
    // Registry file and loader table classify identically; every route
    // is counted once; the four kinds are exactly the register's.
    expect(counts).toEqual(surfaceKindCounts(ROUTES as { surface?: string }[]));
    expect(Object.keys(counts).sort()).toEqual(
      ["exception", "hub", "shell", "template"],
    );
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(routes.length);
    for (const kind of Object.keys(counts)) expect(counts[kind]).toBeGreaterThan(0);
    // The one exception surface is a semantic invariant, not a size pin.
    expect(counts.exception).toBe(1);
  });
});

describe("registry: default views (#7320)", () => {
  it("every route with view-bearing sub-items has a defaultView naming one of those views", () => {
    const viewsByRoute = new Map<string, Set<string>>();
    for (const { item } of subItems) {
      const match = /^\?tab=([^&]+)&view=([^&]+)/.exec(item.url);
      if (!match) continue;
      const [, routeId, view] = match;
      if (!viewsByRoute.has(routeId)) viewsByRoute.set(routeId, new Set());
      viewsByRoute.get(routeId)!.add(view);
    }
    // Derived: exactly the routes whose sub-items carry views, and
    // every such route is a registry route (checked per-route below).
    expect(viewsByRoute.size).toBeGreaterThan(0);
    for (const routeId of viewsByRoute.keys()) {
      expect(registryRouteIds).toContain(routeId);
    }
    for (const [routeId, views] of viewsByRoute) {
      const route = routeById.get(routeId);
      expect(route, `route ${routeId}`).toBeDefined();
      expect(typeof route.defaultView).toBe("string");
      expect(views.has(route.defaultView), `${routeId} defaultView ${route.defaultView}`).toBe(true);
    }
  });

  it("defaultView routes derive from the registry and match the loader", () => {
    const withDefault = routes.filter(
      (r: any) => typeof r.defaultView === "string",
    );
    expect(withDefault.length).toBeGreaterThan(0);
    for (const route of withDefault) {
      expect(route.defaultView.length, route.id).toBeGreaterThan(0);
    }
    // Loader and registry agree on which routes carry a defaultView,
    // and on the value each carries.
    expect(
      withDefault.map((r: any) => [r.id, r.defaultView]),
    ).toEqual(
      ROUTES.filter((r: any) => typeof r.defaultView === "string").map(
        (r: any) => [r.id, r.defaultView],
      ),
    );
  });
});

describe("registry: deepLinks holds orphans only (#7320)", () => {
  it("exactly the 8 orphan keys, none addressable from a route or sub-menu item", () => {
    const keys = Object.keys(navConfig.deepLinks).sort();
    expect(keys).toEqual([
      "autopilot:actions",
      "autopilot:job-outcomes",
      "autopilot:limits",
      "autopilot:performance",
      "autopilot:policy-decisions",
      "autopilot:status",
      "ooda",
      "options-screener:best-trade",
    ]);
    const addressable = new Set<string>([
      ...routes.map((r: any) => r.id),
      ...subItems.map(({ parent, item }) => `${parent}:${item.id}`),
      ...subItems.map(({ item }) => item.id),
    ]);
    for (const key of keys) expect(addressable.has(key)).toBe(false);
  });
});

describe("registry: TAB_PARAM_OWNERS names routes only (#7320)", () => {
  it("every param owner is a route id", () => {
    for (const [param, owners] of Object.entries(TAB_PARAM_OWNERS)) {
      expect(owners.length, `param ${param}`).toBeGreaterThan(0);
      for (const owner of owners as readonly string[]) {
        expect(routeById.has(owner), `param ${param} owner ${owner}`).toBe(true);
      }
    }
  });
});

describe("registry: no ?tab= / ?view= literals outside the registry layer (#7320)", () => {
  const EXEMPT = new Set(["routes.ts", "router.ts", "deepLinks.ts", "nav-config.json"]);

  function stripComments(text: string): string {
    const withoutBlocks = text.replace(/\/\*.*?\*\//gs, "");
    return withoutBlocks
      .split("\n")
      .map((line) => line.replace(/(^|[^:"'])\s*\/\/.*$/, "$1"))
      .join("\n");
  }

  function* tsFiles(dir: string): Generator<string> {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) yield* tsFiles(path);
      else if (/\.(ts|tsx)$/.test(entry)) yield path;
    }
  }

  it("no literal survives in src/client outside routes.ts, router.ts, deepLinks.ts, nav-config.json", () => {
    const hits: string[] = [];
    for (const path of tsFiles(CLIENT)) {
      if (EXEMPT.has(path.split("/").pop()!)) continue;
      const code = stripComments(readFileSync(path, "utf8"));
      code.split("\n").forEach((line, i) => {
        if (line.includes("?tab=") || line.includes("?view=")) {
          hits.push(`${path.replace(`${ROOT}/`, "")}:${i + 1}: ${line.trim().slice(0, 120)}`);
        }
      });
    }
    expect(hits).toEqual([]);
  });
});
