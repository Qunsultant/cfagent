/**
 * Nav config data validation pins (issue #2977).
 *
 * The left-nav data lives in src/supra/supraexp/config/nav-config.json; the modules in
 * src/client (routes, navConfig, deepLinks, platformAdminConfig) are
 * thin loaders over it. These pins guard the data file's shape directly,
 * so a bad edit fails here with a precise message instead of surfacing
 * as a scattered nav regression. The behavioral pins (route_table,
 * nav_derivation, deep links, left_nav_bar) prove the loaded data still
 * renders the same nav.
 */
import { describe, expect, it } from "vitest";
import { navConfigData as navData } from "@supra/exp";
import { ROUTES } from "../src/client/routes";
import { buildDefaultLeftNavConfig } from "../src/client/navConfig";
import { DEEP_LINK_OVERRIDES, SURFACE_TAB_DEFS } from "../src/client/deepLinks";
import {
  expectedNavOrders,
  navEntryRoutes,
  registryDeepLinkSurfaces,
  subMenuGroupIds,
} from "./navRegistryDerived";

const CATEGORIES = [
  "Execution",
  "Intelligence",
  "Playbooks",
  "Platform",
  "Billing",
  "Marketing",
];
const BADGE_TYPES = ["pro", "live", "ai", "mcp", "new", "neutral"];

describe("nav-config.json shape (issue #2977)", () => {
  it("routes: ids are sorted ascending and unique", () => {
    const ids = (navData.routes as { id: string }[]).map((r) => r.id);
    // Issue #3116: the absolute count is not pinned here — several lanes add
    // routes and every absolute number became a merge-conflict magnet. The
    // shape (sorted, unique) and the loader-equality pin below are the signal.
    expect(ids.length).toBeGreaterThan(40);
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("routes: navOrders are exactly the contiguous 0..n-1 run across the nav entries", () => {
    const orders = (navData.routes as { navEntry?: { navOrder: number } }[])
      .filter((r) => r.navEntry)
      .map((r) => r.navEntry!.navOrder);
    // #7838: counts derive from the registry (navRegistryDerived) —
    // the pin is contiguity + uniqueness, not a hand-written size.
    expect(orders).toHaveLength(navEntryRoutes.length);
    expect([...orders].sort((a, b) => a - b)).toEqual(expectedNavOrders());
  });

  it("routes: categories, badge types, nav groups, and icons are valid", () => {
    const ids = new Set((navData.routes as { id: string }[]).map((r) => r.id));
    for (const r of navData.routes as {
      id: string;
      navGroup: string;
      category: string;
      icon: string;
      navEntry?: { badgeType?: string };
    }[]) {
      expect(CATEGORIES).toContain(r.category);
      expect(r.icon).toMatch(/^[A-Za-z]+$/);
      expect(ids.has(r.navGroup)).toBe(true);
      if (r.navEntry?.badgeType)
        expect(BADGE_TYPES).toContain(r.navEntry.badgeType);
    }
  });

  it("subMenus: every group is unique, every sub-item has id and label", () => {
    const groups = Object.keys(navData.subMenus as Record<string, unknown[]>);
    expect([...groups].sort()).toEqual([...subMenuGroupIds].sort());
    expect(new Set(groups).size).toBe(groups.length);
    for (const items of Object.values(
      navData.subMenus as Record<string, { id: string; label: string }[]>,
    )) {
      for (const item of items) {
        expect(item.id).toBeTruthy();
        expect(item.label).toBeTruthy();
      }
    }
  });

  it("hostedIds: 12 ids, all of them routes", () => {
    const ids = new Set((navData.routes as { id: string }[]).map((r) => r.id));
    expect(navData.hostedIds).toHaveLength(12);
    for (const id of navData.hostedIds as string[])
      expect(ids.has(id)).toBe(true);
  });

  it("deepLinks: the orphan table only, every tab target is a route (#7320)", () => {
    const ids = new Set((navData.routes as { id: string }[]).map((r) => r.id));
    const entries = Object.entries(
      navData.deepLinks as Record<string, { tab?: string }>,
    );
    // The count lives in the #7320 registry pin (tests/nav_registry_7320.test.ts);
    // this test owns the shape: every entry's tab, when present, is a route.
    expect(entries.length).toBeGreaterThan(0);
    for (const [, link] of entries) {
      if (link.tab) expect(ids.has(link.tab)).toBe(true);
    }
  });

  it("deepLinkSurfaces: unique, pages resolve, values non-empty", () => {
    const ids = new Set((navData.routes as { id: string }[]).map((r) => r.id));
    const surfaces = navData.deepLinkSurfaces as {
      surface: string;
      page: string | null;
      values: string[];
    }[];
    expect(surfaces.map((s) => s.surface)).toEqual(
      registryDeepLinkSurfaces.map((s) => s.surface),
    );
    expect(
      new Set(
        surfaces.map((s) => `${s.surface}:${(s as { param: string }).param}`),
      ).size,
    ).toBe(surfaces.length);
    for (const s of surfaces) {
      if (s.page !== null) expect(ids.has(s.page)).toBe(true);
      expect(s.values.length).toBeGreaterThan(0);
    }
  });

  it("platformAdminSections: one section, 9 items, unique ids (#7858 SupraPub)", () => {
    const sections = navData.platformAdminSections as {
      id: string;
      items: { id: string; label: string; description: string }[];
    }[];
    expect(sections).toHaveLength(1);
    expect(sections[0].items).toHaveLength(9);
    expect(new Set(sections[0].items.map((i) => i.id)).size).toBe(9);
    for (const item of sections[0].items) {
      expect(item.label).toBeTruthy();
      expect(item.description).toBeTruthy();
    }
  });
});

describe("nav-config.json loaders (issue #2977)", () => {
  it("loaders re-export the data file unchanged", () => {
    expect(ROUTES).toHaveLength((navData.routes as unknown[]).length);
    expect(Object.keys(DEEP_LINK_OVERRIDES)).toHaveLength(
      Object.keys(navData.deepLinks as Record<string, unknown>).length,
    );
    expect(SURFACE_TAB_DEFS.map((d) => d.surface)).toEqual(
      registryDeepLinkSurfaces.map((s) => s.surface),
    );
    // 5 metadata sections + sandbox menu-only section.
    const built = buildDefaultLeftNavConfig().sections;
    expect(built).toHaveLength(6);
    expect(built.slice(0, 5).map((s) => s.title)).toEqual(
      (navData.sections as { title: string }[]).map((s) => s.title),
    );
  });
});

describe("nav-config holistic schema (owner 2026-12-30)", () => {
  it("strict schema: every field validated, unknown/missing/unmapped rejected, actions derived complete", async () => {
    const { navConfigSchema, navActions } =
      await import("../src/supra/supraexp/config/navConfigSchema");
    const cfg = navConfigSchema.parse(navData);
    const actions = navActions(cfg);
    const expected =
      cfg.routes.length +
      Object.values(cfg.subMenus).flat().length +
      cfg.deepLinkSurfaces.reduce((n, s) => n + s.values.length, 0) +
      Object.keys(cfg.deepLinks).length;
    expect(actions).toHaveLength(expected);
    expect(actions.every((a) => "hub" in a && "capability" in a)).toBe(true);
    const clone = () => JSON.parse(JSON.stringify(navData));
    const unknown = clone();
    unknown.routes[0].unvalidatedField = true;
    expect(navConfigSchema.safeParse(unknown).success).toBe(false);
    const missing = clone();
    delete missing.routes[0].capability;
    expect(navConfigSchema.safeParse(missing).success).toBe(false);
    const unmapped = clone();
    unmapped.subMenus.billing[0].url = "?tab=billing&view=no-such-view";
    expect(navConfigSchema.safeParse(unmapped).success).toBe(false);
    const badPreset = clone();
    badPreset.personaDefaults.paid = "no-such-preset";
    expect(navConfigSchema.safeParse(badPreset).success).toBe(false);
  });
});
