// @vitest-environment node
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
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  generateCtrlKIndexSource,
  generateNavSurfacesSource,
  navSurfaceEntries,
} from "../scripts/generate/generate-ctrlk-index.mjs";
import { CTRL_K_NAV_INDEX } from "../src/client/ctrlKIndex.generated";
import { NAV_SURFACES, pickerEntries } from "../src/supra/suprareg/catalogue/index";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const navConfig = JSON.parse(read("src/supra/supraexp/config/nav-config.json"));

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
    expect(generateCtrlKIndexSource(navConfig)).toBe(generateCtrlKIndexSource(navConfig));
    expect(generateNavSurfacesSource(navConfig)).toBe(generateNavSurfacesSource(navConfig));
  });

  it("planted registry change changes output (stale is detectable)", () => {
    const planted = JSON.parse(JSON.stringify(navConfig));
    planted.routes.find((r: { navEntry?: unknown }) => r.navEntry).navEntry.label = "PLANTED LABEL";
    expect(generateCtrlKIndexSource(planted)).not.toBe(generateCtrlKIndexSource(navConfig));
    expect(generateNavSurfacesSource(planted)).not.toBe(generateNavSurfacesSource(navConfig));
  });

  it("every Ctrl+K entry is registered in SupraReg, and vice versa (derived)", () => {
    const regIds = NAV_SURFACES.map((e) => e.id).sort();
    const ctrlkIds = CTRL_K_NAV_INDEX.map((e) => e.id).sort();
    expect(ctrlkIds).toEqual(regIds);
    expect(pickerEntries("navSurface").map((e) => e.id).sort()).toEqual(regIds);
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
      CTRL_K_NAV_INDEX.map((e) => `${e.tab}|${e.view ?? ""}|${JSON.stringify(e.params ?? {})}`),
    );
    // Every sub-menu item address from the registry.
    for (const [parentId, items] of Object.entries(navConfig.subMenus) as [string, { url: string }[]][]) {
      for (const item of items) {
        if (!item.url.startsWith("?")) {
          expect(addresses.has(`${parentId}||${JSON.stringify({ href: item.url })}`), `sub-menu ${item.url}`).toBe(true);
          continue;
        }
        const params = new URLSearchParams(item.url.slice(1));
        const extra: Record<string, string> = {};
        for (const [k, v] of params) if (k !== "tab" && k !== "view") extra[k] = v;
        const key = `${params.get("tab")}|${params.get("view") ?? ""}|${JSON.stringify(extra)}`;
        expect(addresses.has(key), `sub-menu ${item.url}`).toBe(true);
      }
    }
    // Every deep-link surface value address.
    for (const surface of navConfig.deepLinkSurfaces) {
      for (const value of surface.values) {
        const tab = surface.page ?? surface.surface;
        const key = surface.param === "view"
          ? `${tab}|${value}|{}`
          : `${tab}|${surface.pageView ?? ""}|${JSON.stringify({ [surface.param]: value })}`;
        expect(addresses.has(key), `deep ${surface.surface}:${value}`).toBe(true);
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
    const consumer = CTRL_K_NAV_INDEX.filter((e) => e.personas.includes("consumer"));
    expect(consumer.length).toBeLessThan(CTRL_K_NAV_INDEX.length);
    expect(consumer.map((e) => e.id)).toContain("stock-screener-v2");
    expect(consumer.map((e) => e.id)).not.toContain("platform-admin");
    expect(consumer.map((e) => e.id)).not.toContain("schedules");
  });

  it("CI/CD generates: build gen:check and pretest check the generator", () => {
    // #8705 removed the write-mode prebuild/pretest hooks: the
    // required build runs gen:check (which includes the Ctrl+K
    // generator in --check mode) before bundling, and pretest
    // checks Ctrl+K drift. No hook regenerates in write mode ahead
    // of the gate, so stale output fails instead of being rewritten.
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.prebuild).toBeUndefined();
    expect(pkg.scripts.build).toContain("gen:check");
    expect(pkg.scripts["gen:check"]).toContain("generate-ctrlk-index.mjs --check");
    expect(pkg.scripts.pretest).toContain("generate-ctrlk-index.mjs --check");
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
      expect(palette, `hand-listed label ${e.label}`).not.toContain(`label: "${e.label}"`);
    }
  });
});
