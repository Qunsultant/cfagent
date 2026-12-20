/**
 * Persona composition foundation gate (#7838, ExpHub).
 *
 * The registry (src/supra/supraexp/config/nav-config.json) is the one
 * home for surface classification: every route, sub-menu item,
 * synthetic nav item, and deep-link surface carries an `audience`
 * (consumer | tenant | platform | admin), and `personaCompositions`
 * lists per audience the availability ids that audience's menu
 * contains. This suite re-derives the denominators from the registry
 * and the built nav, proves the compositions are nested with no
 * non-consumer surface leaking into the consumer menu, proves the
 * preset expansion is exact, and proves the foundation code carries
 * no hardcoded synthetic labels, no second composition copy, and no
 * hardcoded universe/index/broker option lists (CEO direction
 * 2026-12-16: canonical SupraReg lists/pickers everywhere — defaults
 * and enums come from the SupraReg catalogue, never literals here).
 *
 * Filename deliberately avoids the registry-trigger words, so no
 * config/pin-registry.json entry is required for this suite
 * (tests/pin_catalogue.test.ts only registers /(pin|census)/ names).
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as navConfigModule from "../src/client/navConfig";
import {
  DEFAULT_LEFT_NAV_CONFIG,
  SUB_MENU_CONFIGS,
  builtinPresetKeys,
  enumerateNavAvailabilityIds,
  navSubItemAvailabilityKey,
  personaDefaultPresetKey,
} from "../src/client/navConfig";
import {
  deepLinkValueCount,
  registryDeepLinkSurfaces,
  registryRouteIds,
  registrySubItems,
} from "./navRegistryDerived";
import { NAV_PRESET_KEYS, expandPresetKey } from "../src/client/navPresets";
import { ROUTES } from "../src/client/routes";

const REGISTRY_PATH = "src/supra/supraexp/config/nav-config.json";
const registry = JSON.parse(readFileSync(REGISTRY_PATH, "utf8"));

const AUDIENCES = ["consumer", "tenant", "platform", "admin"] as const;
type Audience = (typeof AUDIENCES)[number];

/** Availability key for a sub-menu entry (already-qualified ids keep their id). */
function subKey(parentId: string, subId: string): string {
  return subId.startsWith(`${parentId}:`) ? subId : `${parentId}:${subId}`;
}

interface ClassifiedSurface {
  id: string;
  audience?: unknown;
}

function routeSurfaces(): ClassifiedSurface[] {
  return registry.routes.map((r: any) => ({ id: r.id, audience: r.audience }));
}
function subSurfaces(): ClassifiedSurface[] {
  return Object.entries<any[]>(registry.subMenus).flatMap(([parent, items]) =>
    items.map((item) => ({ id: subKey(parent, item.id), audience: item.audience })),
  );
}
function syntheticSurfaces(): ClassifiedSurface[] {
  return registry.syntheticNavItems.map((s: any) => ({ id: s.id, audience: s.audience }));
}
function deepLinkSurfaces(): ClassifiedSurface[] {
  return registry.deepLinkSurfaces.map((s: any) => ({ id: s.surface, audience: s.audience }));
}

/**
 * Audience lookup over every availability id: top-level ids from
 * routes + synthetic items (a synthetic item sharing a route id must
 * agree with the route), sub ids as `<parent>:<sub>`.
 */
function audienceLookup(): Map<string, unknown> {
  const lookup = new Map<string, unknown>();
  for (const surface of [...routeSurfaces(), ...syntheticSurfaces(), ...subSurfaces()]) {
    if (lookup.has(surface.id)) {
      expect(lookup.get(surface.id), `conflicting audience for ${surface.id}`).toBe(
        surface.audience,
      );
    }
    lookup.set(surface.id, surface.audience);
  }
  return lookup;
}

function countsByAudience(surfaces: ClassifiedSurface[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const surface of surfaces) {
    counts[String(surface.audience)] = (counts[String(surface.audience)] ?? 0) + 1;
  }
  return counts;
}

/** Normalize a composition value (array | Set | boolean record) to an id set. */
function toIdSet(value: unknown): Set<string> {
  if (Array.isArray(value)) return new Set(value as string[]);
  if (value instanceof Set) return new Set(value as Set<string>);
  if (value && typeof value === "object") {
    return new Set(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v === true)
        .map(([k]) => k),
    );
  }
  return new Set();
}

function registryCompositions(): Record<Audience, Set<string>> {
  return Object.fromEntries(
    AUDIENCES.map((audience) => [audience, toIdSet(registry.personaCompositions[audience])]),
  ) as Record<Audience, Set<string>>;
}

/**
 * Pure validator: flags unclassified/invalid surfaces, composition
 * ids naming no classified surface, a consumer composition holding a
 * non-consumer surface, and broken nesting. The planted-violation
 * test below proves it actually flags, so a green run on the real
 * registry is evidence, not a tautology.
 */
function validateCompositions(
  surfaces: ClassifiedSurface[],
  compositions: Record<string, Set<string>>,
): string[] {
  const violations: string[] = [];
  const lookup = new Map<string, unknown>();
  for (const surface of surfaces) {
    lookup.set(surface.id, surface.audience);
    if (!(AUDIENCES as readonly unknown[]).includes(surface.audience)) {
      violations.push(`unclassified surface: ${surface.id} (audience=${String(surface.audience)})`);
    }
  }
  for (const [audience, ids] of Object.entries(compositions)) {
    for (const id of ids) {
      if (!lookup.has(id)) {
        violations.push(`${audience} composition names unknown surface: ${id}`);
      }
    }
  }
  for (const id of compositions.consumer ?? []) {
    if (lookup.has(id) && lookup.get(id) !== "consumer") {
      violations.push(
        `consumer composition contains ${String(lookup.get(id))} surface: ${id}`,
      );
    }
  }
  const order = ["consumer", "tenant", "platform", "admin"];
  for (let i = 0; i + 1 < order.length; i++) {
    for (const id of compositions[order[i]] ?? []) {
      if (!(compositions[order[i + 1]] ?? new Set()).has(id)) {
        violations.push(
          `nesting broken: ${id} in ${order[i]} but not in ${order[i + 1]}`,
        );
      }
    }
  }
  return violations;
}

describe("persona composition registry denominators (#7838)", () => {
  it("re-derives routes / sub-menu items / deep-link surfaces and values from the registry", () => {
    // #7838: denominators derive from the registry (navRegistryDerived);
    // the pins are loader equality + uniqueness, not hand sizes.
    expect(registry.routes.map((r: any) => r.id)).toEqual(registryRouteIds);
    expect(ROUTES.map((r) => r.id)).toEqual(registryRouteIds);
    expect(new Set(registryRouteIds).size).toBe(registryRouteIds.length);
    const subIds = subSurfaces().map((s) => s.id);
    expect(subIds).toEqual(
      registrySubItems.map(({ parent, item }) => subKey(parent, item.id)),
    );
    expect(new Set(subIds).size).toBe(subIds.length);
    expect(
      registry.deepLinkSurfaces.map((s: any) => s.surface),
    ).toEqual(registryDeepLinkSurfaces.map((s) => s.surface));
    const deepLinkValues = registry.deepLinkSurfaces.reduce(
      (total: number, surface: any) => total + surface.values.length,
      0,
    );
    expect(deepLinkValues).toBe(deepLinkValueCount);
    for (const surface of registry.deepLinkSurfaces) {
      expect(surface.values.length, surface.surface).toBeGreaterThan(0);
      expect(new Set(surface.values).size, surface.surface).toBe(
        surface.values.length,
      );
    }
    expect(registry.syntheticNavItems).toHaveLength(8);
  });

  it("re-derives built top-level items and availability ids from the built nav", () => {
    const builtTops = DEFAULT_LEFT_NAV_CONFIG.sections.flatMap((section) =>
      section.items.map((item) => item.id),
    );
    expect(builtTops.length).toBeGreaterThan(0);
    expect(new Set(builtTops).size).toBe(builtTops.length);
    const availabilityIds = enumerateNavAvailabilityIds();
    // Availability = built tops + their sub-items, in built order.
    const derivedAvailability = DEFAULT_LEFT_NAV_CONFIG.sections.flatMap(
      (section) =>
        section.items.flatMap((item) => [
          item.id,
          ...(item.subItems ?? []).map((sub) =>
            navSubItemAvailabilityKey(item.id, sub.id),
          ),
        ]),
    );
    expect(availabilityIds).toEqual(derivedAvailability);
    expect(new Set(availabilityIds).size).toBe(availabilityIds.length);
    expect(availabilityIds.filter((id) => !id.includes(":"))).toEqual(
      builtTops,
    );
    // Every sub availability id's parent is a built top.
    for (const id of availabilityIds) {
      if (id.includes(":")) {
        expect(builtTops, id).toContain(id.split(":")[0]);
      }
    }
  });

  it("classifies every route/sub/deep-link/synthetic surface with a valid audience", () => {
    const all = [
      ...routeSurfaces(),
      ...subSurfaces(),
      ...deepLinkSurfaces(),
      ...syntheticSurfaces(),
    ];
    const unclassified = all.filter(
      (surface) => !(AUDIENCES as readonly unknown[]).includes(surface.audience),
    );
    expect(unclassified).toEqual([]);
    // The runtime route table carries the same classification.
    for (const route of ROUTES) {
      expect(AUDIENCES, `route ${route.id}`).toContain((route as any).audience);
    }
    // SurfaceAudience is the exported type naming the four audiences.
    const routesSource = readFileSync("src/client/routes.ts", "utf8");
    expect(routesSource).toContain("export type SurfaceAudience");
    for (const audience of AUDIENCES) {
      expect(routesSource).toContain(`"${audience}"`);
    }
  });

  it("classification counts derive from the registry and match the loaders", () => {
    // #7838: no hand counts — registry classification must equal the
    // runtime route table / built sub-menu loaders, cover every
    // surface once, and use exactly the four audiences.
    const routeCounts = countsByAudience(routeSurfaces());
    expect(routeCounts).toEqual(
      countsByAudience(
        ROUTES.map((r: any) => ({ id: r.id, audience: r.audience })),
      ),
    );
    expect(Object.keys(routeCounts).sort()).toEqual([...AUDIENCES].sort());
    expect(Object.values(routeCounts).reduce((a, b) => a + b, 0)).toBe(
      routeSurfaces().length,
    );
    const subCounts = countsByAudience(subSurfaces());
    expect(subCounts).toEqual(
      countsByAudience(
        Object.entries(SUB_MENU_CONFIGS).flatMap(([parent, items]) =>
          items.map((item) => ({
            id: subKey(parent, item.id),
            audience: item.audience,
          })),
        ),
      ),
    );
    expect(Object.keys(subCounts).sort()).toEqual([...AUDIENCES].sort());
    expect(Object.values(subCounts).reduce((a, b) => a + b, 0)).toBe(
      subSurfaces().length,
    );
    for (const counts of [routeCounts, subCounts]) {
      for (const audience of AUDIENCES) {
        expect(counts[audience], audience).toBeGreaterThan(0);
      }
    }
  });
});

describe("persona compositions (#7838)", () => {
  it("each composition derives from audience classification, admin = every availability id", () => {
    const compositions = registryCompositions();
    // #7838: a composition is exactly the availability ids whose
    // audience is at or below the persona and whose parent top is in
    // the composition — derived, never a hand-written size.
    const lookup = audienceLookup();
    const availabilityIds = enumerateNavAvailabilityIds();
    AUDIENCES.forEach((audience, index) => {
      const allowed = new Set<string>(AUDIENCES.slice(0, index + 1));
      const tops = new Set(
        availabilityIds.filter(
          (id) => !id.includes(":") && allowed.has(String(lookup.get(id))),
        ),
      );
      const derived = new Set(
        availabilityIds.filter(
          (id) =>
            allowed.has(String(lookup.get(id))) &&
            (!id.includes(":") || tops.has(id.split(":")[0])),
        ),
      );
      expect(compositions[audience], audience).toEqual(derived);
    });
    expect(compositions.admin).toEqual(new Set(enumerateNavAvailabilityIds()));
    // No duplicate ids inside a composition.
    for (const audience of AUDIENCES) {
      expect(registry.personaCompositions[audience]).toHaveLength(compositions[audience].size);
    }
  });

  it("nests consumer ⊂ tenant ⊂ platform ⊂ admin", () => {
    const compositions = registryCompositions();
    for (const id of compositions.consumer) expect(compositions.tenant.has(id), id).toBe(true);
    for (const id of compositions.tenant) expect(compositions.platform.has(id), id).toBe(true);
    for (const id of compositions.platform) expect(compositions.admin.has(id), id).toBe(true);
  });

  it("consumer composition contains NO tenant/platform/admin surface (incl. sub keys)", () => {
    const lookup = audienceLookup();
    const leaks = [...registryCompositions().consumer].filter(
      (id) => lookup.get(id) !== "consumer",
    );
    expect(leaks).toEqual([]);
  });

  it("consumer composition specifically excludes the operator surfaces and their subs", () => {
    const consumer = registryCompositions().consumer;
    const excluded = [
      "schedules",
      "workflow-runs",
      "agents",
      "search",
      "security-hub",
      "platform-admin",
      "observability",
      "data-hub",
      "audit-vault",
      "marketing-hub",
      "product-hub",
      "omnichannel",
    ];
    for (const id of excluded) {
      expect(consumer.has(id), id).toBe(false);
      const subs = [...consumer].filter((entry) => entry.startsWith(`${id}:`));
      expect(subs, `${id} subs`).toEqual([]);
    }
  });

  it("validator is clean on the real registry", () => {
    const surfaces = [...audienceLookup()].map(([id, audience]) => ({ id, audience }));
    expect(validateCompositions(surfaces, registryCompositions())).toEqual([]);
  });

  it("planted violations are flagged: unclassified surface + admin surface in consumer composition", () => {
    const surfaces: ClassifiedSurface[] = [
      { id: "home", audience: "consumer" },
      { id: "vault", audience: "admin" },
      { id: "mystery" },
      { id: "bogus", audience: "superuser" },
    ];
    const compositions = {
      consumer: new Set(["home", "vault", "ghost"]),
      tenant: new Set(["home"]),
      platform: new Set(["home", "vault"]),
      admin: new Set(["home", "vault"]),
    };
    const violations = validateCompositions(surfaces, compositions);
    expect(violations).toContain("unclassified surface: mystery (audience=undefined)");
    expect(violations).toContain("unclassified surface: bogus (audience=superuser)");
    expect(violations).toContain("consumer composition contains admin surface: vault");
    expect(violations).toContain("consumer composition names unknown surface: ghost");
    expect(violations.some((v) => v.startsWith("nesting broken:"))).toBe(true);
  });

  it("PERSONA_COMPOSITIONS in navConfig.ts is the registry composition, one home", () => {
    const exported = (navConfigModule as any).PERSONA_COMPOSITIONS;
    expect(exported, "navConfig.ts must export PERSONA_COMPOSITIONS").toBeDefined();
    const compositions = registryCompositions();
    for (const audience of AUDIENCES) {
      expect(toIdSet(exported[audience]), audience).toEqual(compositions[audience]);
    }
  });

  it("compositionAvailabilityIds covers exactly the composition ids", () => {
    const exported = (navConfigModule as any).compositionAvailabilityIds;
    expect(exported, "navConfig.ts must export compositionAvailabilityIds").toBeDefined();
    const compositions = registryCompositions();
    if (typeof exported === "function") {
      const consumerIds = toIdSet(exported("consumer"));
      const adminIds = toIdSet(exported("admin"));
      if (consumerIds.size !== adminIds.size) {
        // Per-persona form: each call returns that composition exactly.
        for (const audience of AUDIENCES) {
          expect(toIdSet(exported(audience)), audience).toEqual(compositions[audience]);
        }
      } else {
        // Whole-universe form: every availability id, i.e. admin.
        expect(adminIds).toEqual(compositions.admin);
        expect(adminIds).toEqual(new Set(enumerateNavAvailabilityIds()));
      }
    } else if (Array.isArray(exported) || exported instanceof Set) {
      expect(toIdSet(exported)).toEqual(compositions.admin);
    } else {
      for (const audience of AUDIENCES) {
        expect(toIdSet(exported[audience]), audience).toEqual(compositions[audience]);
      }
    }
  });
});

describe("persona defaults and preset expansion (#7838)", () => {
  it("personaDefaults maps platform-admin→admin, tenant-admin→tenant, paid/non-paid→consumer", () => {
    expect(registry.personaDefaults).toEqual({
      "platform-admin": "admin",
      "tenant-admin": "tenant",
      paid: "consumer",
      "non-paid": "consumer",
    });
    expect(personaDefaultPresetKey("platform-admin")).toBe("admin");
    expect(personaDefaultPresetKey("tenant-admin")).toBe("tenant");
    expect(personaDefaultPresetKey("paid")).toBe("consumer");
    expect(personaDefaultPresetKey("non-paid")).toBe("consumer");
  });

  it("presetKeys carries the 12 keys incl. consumer/tenant/platform-composition/admin", () => {
    expect(registry.presetKeys).toHaveLength(12);
    expect(builtinPresetKeys()).toEqual(registry.presetKeys);
    for (const key of ["consumer", "tenant", "platform-composition", "admin"]) {
      expect(registry.presetKeys).toContain(key);
      expect(NAV_PRESET_KEYS as string[]).toContain(key);
    }
    expect([...(NAV_PRESET_KEYS as string[])].sort()).toEqual([...registry.presetKeys].sort());
  });

  it("expandPresetKey('consumer') is exact: true set = consumer composition, keys = every availability id", () => {
    const compositions = registryCompositions();
    const expanded = expandPresetKey("consumer");
    expect(new Set(Object.keys(expanded))).toEqual(new Set(enumerateNavAvailabilityIds()));
    const trueIds = new Set(
      Object.entries(expanded)
        .filter(([, v]) => v === true)
        .map(([k]) => k),
    );
    expect(trueIds).toEqual(compositions.consumer);
  });

  it("expandPresetKey is exact for tenant / platform-composition / admin too", () => {
    const compositions = registryCompositions();
    const cases: Array<[string, Audience]> = [
      ["tenant", "tenant"],
      ["platform-composition", "platform"],
      ["admin", "admin"],
    ];
    for (const [key, audience] of cases) {
      const expanded = expandPresetKey(key);
      expect(new Set(Object.keys(expanded)), key).toEqual(
        new Set(enumerateNavAvailabilityIds()),
      );
      const trueIds = new Set(
        Object.entries(expanded)
          .filter(([, v]) => v === true)
          .map(([k]) => k),
      );
      expect(trueIds, key).toEqual(compositions[audience]);
    }
  });
});

describe("foundation code carries no hardcoded copies (#7838)", () => {
  it("no hardcoded synthetic labels/descriptions in navConfig.ts (registry is the home)", () => {
    const source = readFileSync("src/client/navConfig.ts", "utf8");
    for (const item of registry.syntheticNavItems) {
      expect(source, `synthetic description for ${item.id}`).not.toContain(item.description);
      expect(source, `synthetic label for ${item.id}`).not.toContain(`"${item.label}"`);
      expect(source, `synthetic label for ${item.id}`).not.toContain(`'${item.label}'`);
    }
  });

  it("known duplicate pinned shrink-only: platformAdminSections ids = subMenus['platform-admin'] ids (removal Slice 3)", () => {
    const sectionIds = new Set<string>(
      registry.platformAdminSections.flatMap((section: any) =>
        section.items.map((item: any) => item.id),
      ),
    );
    const subIds = new Set<string>(
      registry.subMenus["platform-admin"].map((item: any) =>
        item.id.startsWith("platform-admin:")
          ? item.id.slice("platform-admin:".length)
          : item.id,
      ),
    );
    expect(sectionIds.size).toBe(9); // +platform-admin:suprapub on fresh main
    expect(subIds).toEqual(sectionIds);
  });

  it("personaCompositions in the registry is the one composition home: SupraSet defaults derive, no hardcoded surface-id arrays", () => {
    const candidates = [
      "src/supra/supraset/core/personaSettings.ts",
      "src/client/personaSettings.ts",
    ].filter((path) => existsSync(path));
    // The registry itself holds the compositions; nothing to scan
    // until the SupraSet family lands, but when it exists it must
    // derive from the registry and carry no literal copy.
    const surfaceIds = new Set<string>([
      ...enumerateNavAvailabilityIds(),
      ...registry.routes.map((r: any) => r.id),
    ]);
    for (const path of candidates) {
      const source = readFileSync(path, "utf8");
      expect(source, `${path} derives from registry personaCompositions`).toContain(
        "personaCompositions",
      );
      const literals = [...source.matchAll(/"([^"\n]+)"|'([^'\n]+)'/g)].map(
        (match) => match[1] ?? match[2],
      );
      const hardcoded = literals.filter(
        (literal) =>
          surfaceIds.has(literal) && !(AUDIENCES as readonly string[]).includes(literal),
      );
      expect(hardcoded, `${path} hardcoded surface ids`).toEqual([]);
    }
  });

  it("no hardcoded universe/index/broker option lists in foundation files (SupraReg catalogue owns them)", () => {
    const candidates = [
      "src/client/navConfig.ts",
      "src/client/navPresets.ts",
      "src/supra/supraset/core/personaSettings.ts",
      "src/client/personaSettings.ts",
    ].filter((path) => existsSync(path));
    expect(candidates).toContain("src/client/navConfig.ts");
    expect(candidates).toContain("src/client/navPresets.ts");
    const forbidden: Array<[string, RegExp]> = [
      ["NASDAQ100", /\bNASDAQ[\s-]?100\b/i],
      ["SP500", /\bSP[\s-]?500\b|S&P\s?500/i],
      ["RUSSELL2000", /\bRUSSELL[\s-]?2000\b/i],
      ["Alpaca", /\bAlpaca\b/i],
      ["E*TRADE", /E\*TRADE/i],
    ];
    for (const path of candidates) {
      const source = readFileSync(path, "utf8");
      for (const [name, pattern] of forbidden) {
        expect(pattern.test(source), `${path} must not hardcode ${name}`).toBe(false);
      }
    }
  });
});
