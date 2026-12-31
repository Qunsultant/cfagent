// @vitest-environment node
/**
 * Derived invariant (SW-23): every deepLinkSurface value in the one
 * nav-config definition has a NAV_SURFACES catalogue entry, and ids
 * are unique. Generated grammar; no literal counts.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateCtrlKIndexSource,
  generateNavSurfacesSource,
  navSurfaceEntries,
} from "../../../../scripts/generate/generate-ctrlk-index.mjs";
import { CTRL_K_NAV_INDEX } from "../../../../src/client/ctrlKIndex.generated";
import { pickerEntries } from "../../../../src/supra/suprareg/catalogue/index";
import { TAB_PARAM_OWNERS } from "../../../../src/client/router";
import { ROUTES } from "../../../../src/client/routes";
import {
  registryRouteIds,
  registrySubItems,
  surfaceKindCounts,
} from "../../../../tests/navRegistryDerived";
import { NAV_SURFACES } from "../../../../src/supra/suprareg/catalogue/navSurfaces.generated";
import navConfig from "../../../../src/supra/supraexp/config/nav-config.json";

describe("nav surfaces catalogue", () => {
  it("ids are unique", () => {
    const ids = NAV_SURFACES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("every deepLinkSurface value is catalogued", () => {
    const ids = new Set(NAV_SURFACES.map((e) => e.id));
    for (const s of navConfig.deepLinkSurfaces as Array<{
      surface: string;
      page?: string;
      pageView?: string;
      param: string;
      values: string[];
    }>) {
      for (const v of s.values) {
        const tab = s.page ?? s.surface;
        const hit = NAV_SURFACES.some(
          (e) =>
            e.tab === tab &&
            (s.param === "view"
              ? e.view === v
              : (e.view ?? "") === (s.pageView ?? "") &&
                e.params?.[s.param] === v),
        );
        expect(hit, `${s.surface}:${s.param}=${v}`).toBe(true);
        expect(ids.size).toBeGreaterThan(0);
      }
    }
  });
});

// Preserved assertions from tests/ctrlk_generated_7947.test.ts (#9096, policy (i) rename allowance)
/**
 * Issue #7947 — Ctrl+K generated from SupraReg, drift-gated every PR.
 *
 * One definition: nav-config.json (routes with navEntry +
 * syntheticNavItems) -> SupraReg navSurface registration
 * (navSurfaces.generated.ts) -> Ctrl+K index
 * (ctrlKIndex.generated.ts), both by `npm run ctrlk:gen`
 * (scripts/generate/generate-ctrlk-index.mjs). This suite fails the PR build
 * if either generated file is stale, if generation is not
 * deterministic, if a planted registry change does not change the
 * output (stale detection), or if the palette hand-lists entries
 * again. Counts are derived from the registry, never hand-pinned.
 */

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("Ctrl+K generated from SupraReg (#7947)", () => {
  it("generated files match the registry (drift gate, every PR)", () => {
    expect(
      read("src/supra/suprareg/catalogue/navSurfaces.generated.ts"),
      "SUPRAREG_NAV_SURFACES_STALE — run `npm run ctrlk:gen`",
    ).toBe(generateNavSurfacesSource(navConfig));
    expect(
      read("src/client/ctrlKIndex.generated.ts"),
      "CTRLK_INDEX_STALE — run `npm run ctrlk:gen`",
    ).toBe(generateCtrlKIndexSource(navConfig));
  });

  it("generation is deterministic", () => {
    expect(generateCtrlKIndexSource(navConfig)).toBe(
      generateCtrlKIndexSource(navConfig),
    );
    expect(generateNavSurfacesSource(navConfig)).toBe(
      generateNavSurfacesSource(navConfig),
    );
  });

  it("planted registry change changes output (stale is detectable)", () => {
    const planted = JSON.parse(JSON.stringify(navConfig));
    planted.routes.find(
      (r: { navEntry?: unknown }) => r.navEntry,
    ).navEntry.label = "PLANTED LABEL";
    expect(generateCtrlKIndexSource(planted)).not.toBe(
      generateCtrlKIndexSource(navConfig),
    );
    expect(generateNavSurfacesSource(planted)).not.toBe(
      generateNavSurfacesSource(navConfig),
    );
  });

  it("every Ctrl+K entry is registered in SupraReg, and vice versa (derived)", () => {
    const regIds = NAV_SURFACES.map((e) => e.id).sort();
    const ctrlkIds = CTRL_K_NAV_INDEX.map((e) => e.id).sort();
    expect(ctrlkIds).toEqual(regIds);
    expect(
      pickerEntries("navSurface")
        .map((e) => e.id)
        .sort(),
    ).toEqual(regIds);
    // Derived from the registry itself: nav routes + unique synthetics.
    expect(NAV_SURFACES).toHaveLength(navSurfaceEntries(navConfig).length);
    expect(new Set(regIds).size).toBe(regIds.length);
  });

  it("retired hand-list ids are gone; current surfaces are present", () => {
    const ids = CTRL_K_NAV_INDEX.map((e) => e.id);
    expect(ids).not.toContain("nlq");
    expect(ids).not.toContain("audit");
    expect(ids).toContain("stock-screener-v2");
    expect(ids).toContain("stock-hub");
    expect(ids).toContain("schedules");
  });

  it("ALL surfaces: every sub-menu item and deep-link value is present (derived)", () => {
    const addresses = new Set(
      CTRL_K_NAV_INDEX.map(
        (e) => `${e.tab}|${e.view ?? ""}|${JSON.stringify(e.params ?? {})}`,
      ),
    );
    // Every sub-menu item address from the registry.
    for (const [parentId, items] of Object.entries(navConfig.subMenus) as [
      string,
      { url: string }[],
    ][]) {
      for (const item of items) {
        if (!item.url.startsWith("?")) {
          expect(
            addresses.has(`${parentId}||${JSON.stringify({ href: item.url })}`),
            `sub-menu ${item.url}`,
          ).toBe(true);
          continue;
        }
        const params = new URLSearchParams(item.url.slice(1));
        const extra: Record<string, string> = {};
        for (const [k, v] of params)
          if (k !== "tab" && k !== "view") extra[k] = v;
        const key = `${params.get("tab")}|${params.get("view") ?? ""}|${JSON.stringify(extra)}`;
        expect(addresses.has(key), `sub-menu ${item.url}`).toBe(true);
      }
    }
    // Every deep-link surface value address.
    for (const surface of navConfig.deepLinkSurfaces) {
      for (const value of surface.values) {
        const tab = surface.page ?? surface.surface;
        const key =
          surface.param === "view"
            ? `${tab}|${value}|{}`
            : `${tab}|${surface.pageView ?? ""}|${JSON.stringify({ [surface.param]: value })}`;
        expect(addresses.has(key), `deep ${surface.surface}:${value}`).toBe(
          true,
        );
      }
    }
    const kinds = new Set(CTRL_K_NAV_INDEX.map((e) => e.surfaceKind));
    expect(kinds).toEqual(new Set(["top", "sub", "deep"]));
  });

  it("personas derived: consumer subset of admin, every entry classified", () => {
    for (const e of CTRL_K_NAV_INDEX) {
      expect(e.personas.length, e.id).toBeGreaterThan(0);
      expect(e.personas, e.id).toContain("admin");
    }
    const consumer = CTRL_K_NAV_INDEX.filter((e) =>
      e.personas.includes("consumer"),
    );
    expect(consumer.length).toBeLessThan(CTRL_K_NAV_INDEX.length);
    expect(consumer.map((e) => e.id)).toContain("stock-screener-v2");
    expect(consumer.map((e) => e.id)).not.toContain("platform-admin");
    expect(consumer.map((e) => e.id)).not.toContain("schedules");
  });

  it("CI/CD generates: prebuild and pretest run the generator", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.build).toContain("gen:check");
    expect(pkg.scripts["gen:check"]).toContain("generate-ctrlk-index");
    expect(pkg.scripts.pretest).toContain("generate-ctrlk-index");
  });

  it("generated entries carry id only, no ?tab= url literal (#7320 census)", () => {
    for (const rel of [
      "src/client/ctrlKIndex.generated.ts",
      "src/supra/suprareg/catalogue/navSurfaces.generated.ts",
    ]) {
      expect(read(rel), rel).not.toContain("?tab=");
      expect(read(rel), rel).not.toContain("?view=");
    }
    for (const e of CTRL_K_NAV_INDEX) expect(e).not.toHaveProperty("url");
    for (const e of NAV_SURFACES) expect(e).not.toHaveProperty("url");
  });

  it("palette consumes the generated index only (no hand list)", () => {
    const palette = read("src/client/components/StockSearchBar.tsx");
    expect(palette).toContain("CTRL_K_NAV_INDEX");
    expect(palette).not.toContain("NAV_SHORTCUTS");
    for (const e of CTRL_K_NAV_INDEX) {
      expect(palette, `hand-listed label ${e.label}`).not.toContain(
        `label: "${e.label}"`,
      );
    }
  });
});

// Preserved assertions from tests/nav_registry_7320.test.ts (#9096, policy (i) rename allowance)

const ROOT2 = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const CLIENT = join(ROOT2, "src", "client");

function readJson(rel: string): any {
  return JSON.parse(readFileSync(join(ROOT2, rel), "utf8"));
}

const navConfig2 = readJson("src/supra/supraexp/config/nav-config.json");
const routes: any[] = navConfig2.routes;
const routeById = new Map<string, any>(routes.map((r: any) => [r.id, r]));
const subItems: Array<{ parent: string; item: any }> = Object.entries(
  navConfig2.subMenus,
).flatMap(([parent, items]: [string, any]) =>
  (items as any[]).map((item) => ({ parent, item })),
);
const sectionItems: any[] = (navConfig2.platformAdminSections as any[]).flatMap(
  (s: any) => s.items,
);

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
      expect(["template", "shell", "hub", "exception"]).toContain(
        route.surface,
      );
      expect(typeof route.surfaceReason).toBe("string");
      expect(route.surfaceReason.length).toBeGreaterThan(0);
    }
  });

  it("surface counts match the register (derived, kinds exhaustive)", () => {
    const counts = surfaceKindCounts(routes);
    // Registry file and loader table classify identically; every route
    // is counted once; the four kinds are exactly the register's.
    expect(counts).toEqual(surfaceKindCounts(ROUTES as { surface?: string }[]));
    expect(Object.keys(counts).sort()).toEqual([
      "exception",
      "hub",
      "shell",
      "template",
    ]);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(
      routes.length,
    );
    for (const kind of Object.keys(counts))
      expect(counts[kind]).toBeGreaterThan(0);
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
      expect(
        views.has(route.defaultView),
        `${routeId} defaultView ${route.defaultView}`,
      ).toBe(true);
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
    expect(withDefault.map((r: any) => [r.id, r.defaultView])).toEqual(
      ROUTES.filter((r: any) => typeof r.defaultView === "string").map(
        (r: any) => [r.id, r.defaultView],
      ),
    );
  });
});

describe("registry: deepLinks holds orphans only (#7320)", () => {
  it("exactly the 8 orphan keys, none addressable from a route or sub-menu item", () => {
    const keys = Object.keys(navConfig2.deepLinks).sort();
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
        expect(routeById.has(owner), `param ${param} owner ${owner}`).toBe(
          true,
        );
      }
    }
  });
});

describe("registry: no ?tab= / ?view= literals outside the registry layer (#7320)", () => {
  const EXEMPT = new Set([
    "routes.ts",
    "router.ts",
    "deepLinks.ts",
    "nav-config.json",
  ]);
  const isGenerated = (name: string) => name.endsWith(".generated.ts");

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
      if (
        EXEMPT.has(path.split("/").pop()!) ||
        isGenerated(path.split("/").pop()!)
      )
        continue;
      const code = stripComments(readFileSync(path, "utf8"));
      code.split("\n").forEach((line, i) => {
        if (line.includes("?tab=") || line.includes("?view=")) {
          hits.push(
            `${path.replace(`${ROOT2}/`, "")}:${i + 1}: ${line.trim().slice(0, 120)}`,
          );
        }
      });
    }
    expect(hits).toEqual([]);
  });
});

// Preserved assertions from tests/research_tab_wiring_2027.test.ts (#9096)
describe("MarketDataResearchHub tab wiring (S2 phase 3)", () => {
  const hubSrc = readFileSync(
    join(ROOT2, "src/client/MarketDataResearchHub.tsx"),
    "utf8",
  );
  it("uses the shared hook with ?researchTab= and the screener default", () => {
    expect(hubSrc).toContain("useUrlSyncedTabs<ResearchSubTab>");
    expect(hubSrc).toContain('param: "researchTab"');
    expect(hubSrc).toContain('defaultTab: "screener"');
  });
  it("has no bespoke tab state left", () => {
    expect(hubSrc).not.toContain("setSubTab");
  });
});

// Preserved assertions from tests/segmented_navigation.test.ts (#9096)
import {
  getSegmentNavigationTarget,
  getSegmentTabStop,
} from "../../../../src/client/components/ui/segmentedNavigation";

const options = [{ id: "a" }, { id: "b", disabled: true }, { id: "c" }];

describe("segmented control navigation", () => {
  it("uses the selected enabled option as the tab stop", () => {
    expect(getSegmentTabStop(options, "c")).toBe(2);
  });
  it("falls back when selection is missing or disabled", () => {
    expect(getSegmentTabStop(options, "missing")).toBe(0);
    expect(getSegmentTabStop(options, "b")).toBe(0);
  });
  it("skips disabled options and wraps in both directions", () => {
    expect(getSegmentNavigationTarget(options, 0, "ArrowRight")).toBe(2);
    expect(getSegmentNavigationTarget(options, 2, "ArrowRight")).toBe(0);
    expect(getSegmentNavigationTarget(options, 0, "ArrowLeft")).toBe(2);
    expect(getSegmentNavigationTarget(options, 2, "ArrowLeft")).toBe(0);
  });
  it("supports vertical arrow keys and boundary keys", () => {
    expect(getSegmentNavigationTarget(options, 0, "ArrowDown")).toBe(2);
    expect(getSegmentNavigationTarget(options, 2, "ArrowUp")).toBe(0);
    expect(getSegmentNavigationTarget(options, 2, "Home")).toBe(0);
    expect(getSegmentNavigationTarget(options, 0, "End")).toBe(2);
  });
  it("handles empty and fully disabled groups", () => {
    expect(getSegmentTabStop([], "a")).toBe(-1);
    expect(getSegmentTabStop([{ id: "a", disabled: true }], "a")).toBe(-1);
    expect(getSegmentNavigationTarget([], 0, "Home")).toBeNull();
    expect(
      getSegmentNavigationTarget(
        [{ id: "a", disabled: true }],
        0,
        "ArrowRight",
      ),
    ).toBeNull();
  });
  it("ignores unrelated keys and handles a disabled current option", () => {
    expect(getSegmentNavigationTarget(options, 0, "Tab")).toBeNull();
    expect(getSegmentNavigationTarget(options, 1, "ArrowRight")).toBe(0);
    expect(getSegmentNavigationTarget(options, 1, "ArrowLeft")).toBe(2);
  });
});

// #9162 residency move: provider seam lives in the SupraReg catalogue home.
import { isStockScreenProvider } from "../../../../src/supra/suprareg/client/stockScreenProviders";
describe("stock screen provider seam home (#9162)", () => {
  it("refuses a non-screen provider by name", () => {
    expect(isStockScreenProvider("not-a-provider")).toBe(false);
  });
});
