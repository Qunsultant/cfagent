/**
 * One-Way census (#7610, epic #7048 S2) — holistic register.
 *
 * The register (tests/one_way_register.json) covers the whole platform,
 * not a curated slice. Every denominator is re-derived here from its
 * authoritative registry, so the check fails when something exists
 * unregistered and a new thing is registered in the same PR that
 * introduces it — this runner does not change per PR:
 *
 * - Capabilities: the ownable set in docs/supra/suprahub.md §3B,
 *   classified base/extension by docs/supra/suprapod.md. A capability
 *   in suprahub.md with no register entry (or a register entry with no
 *   suprahub.md row) fails. A capability suprapod.md does not classify
 *   must be recorded under spine.unclassified with a reason — visible,
 *   never silently dropped.
 * - Homes/slots: every src/supra/<capability>/ folder must belong to a
 *   registered capability (supraway/ is the pattern catalogue, not a
 *   capability); a homed capability's standard-layout slots
 *   (config/core/ports/adapters/doors/barrel, suprahub.md §4) in the
 *   register must match disk, and the barrel must exist.
 * - Routes: the navigation registry
 *   (src/supra/supraexp/config/nav-config.json) is the denominator;
 *   every route id + surface class must be registered, and every
 *   registered surfaceFile must exist.
 * - Primitives: every .tsx file in src/client/components/ui/ must be
 *   registered with its barrel exports.
 * - Canonical slots (OW-*): one implementation per slot; census
 *   baselines are shrink-only — clear entries zero-tolerance,
 *   live-duplicate counts may fall, never rise, without a recorded
 *   disposition in the same PR.
 * - Drift: docs/architecture/enterprise/one-way-register.md's tables must match
 *   the JSON.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_TIMEOUTS } from "../config/timeouts";

interface CensusRule {
  pattern: string;
  scope: string;
  baselineFiles: number;
  excludePaths?: string[];
}
interface SlotEntry {
  id: string;
  name: string;
  capability: string;
  canonical: string;
  status: string;
  census?: CensusRule;
}
interface Capability {
  name: string;
  ownerHub: string;
  layer: string;
  classification: "base" | "extension" | "unclassified";
  home: string | null;
  homeStatus: "homed" | "not-yet-homed";
  slots: Record<string, boolean> | null;
  doc: string;
}
interface Register {
  spine: {
    base: string[];
    extensions: string[];
    unclassified: { capability: string; reason: string }[];
  };
  capabilities: Capability[];
  slots: SlotEntry[];
  surfaces: {
    routes: { id: string; surface: string; surfaceFile: string | null }[];
    primitives: { file: string; exports: string[] }[];
  };
}

const ROOT = join(__dirname, "..");
const register = JSON.parse(
  readFileSync(join(ROOT, "tests", "one_way_register.json"), "utf8"),
) as Register;

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

/** Ownable capabilities from suprahub.md §3B: name -> {layer, ownerHub}. */
function suprahubCapabilities(): Map<string, { layer: string; ownerHub: string }> {
  const hub = read("docs/supra/suprahub.md");
  const section = hub.split("### 3B.")[1]?.split("Ownership count")[0] ?? "";
  const out = new Map<string, { layer: string; ownerHub: string }>();
  for (const line of section.split("\n")) {
    const m = line.match(/^\| (Supra\w+) \| ([^|]+) \| ([^|]+) \|/);
    if (m) out.set(m[1], { layer: m[2].trim(), ownerHub: m[3].trim() });
  }
  return out;
}

/** Base (table rows) and extension (bullets) membership from suprapod.md. */
function suprapodMembership(): { base: string[]; extensions: string[] } {
  const pod = read("docs/supra/suprapod.md");
  const baseSection = pod.split("## 2.")[0];
  const extSection = pod.split("## 3.")[1]?.split("## 4.")[0] ?? "";
  const base = [...baseSection.matchAll(/^\| (Supra\w+) \|/gm)].map((m) => m[1]);
  const extensions = [...extSection.matchAll(/^- (Supra\w+) —/gm)].map((m) => m[1]);
  return { base, extensions };
}

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("One-Way register — spine completeness (#7610)", () => {
  it("register capabilities exactly match suprahub.md §3B (owner + layer)", () => {
    const denominator = suprahubCapabilities();
    expect(denominator.size).toBeGreaterThan(0);
    const registered = new Map(register.capabilities.map((c) => [c.name, c]));
    for (const [name, meta] of denominator) {
      const entry = registered.get(name);
      expect(entry, `${name} is in suprahub.md §3B but not registered`).toBeDefined();
      expect(entry?.ownerHub, `${name} ownerHub drift`).toBe(meta.ownerHub);
      expect(entry?.layer, `${name} layer drift`).toBe(meta.layer);
    }
    for (const name of registered.keys()) {
      expect(denominator.has(name), `${name} registered but not in suprahub.md §3B`).toBe(true);
    }
  });

  it("classification matches suprapod.md; unclassified is recorded with a reason", () => {
    const { base, extensions } = suprapodMembership();
    expect(register.spine.base).toEqual(base);
    expect(register.spine.extensions).toEqual(extensions);
    const unclassified = register.capabilities
      .filter((c) => !base.includes(c.name) && !extensions.includes(c.name))
      .map((c) => c.name);
    expect(register.spine.unclassified.map((u) => u.capability).sort()).toEqual(
      [...unclassified].sort(),
    );
    for (const u of register.spine.unclassified) {
      expect(u.reason.length, `${u.capability} needs an unclassified reason`).toBeGreaterThan(0);
    }
    for (const c of register.capabilities) {
      const expected = base.includes(c.name)
        ? "base"
        : extensions.includes(c.name)
          ? "extension"
          : "unclassified";
      expect(c.classification, `${c.name} classification drift`).toBe(expected);
    }
  });

  it("every src/supra folder is a registered capability home; slots match disk", () => {
    const folders = readdirSync(join(ROOT, "src", "supra")).filter((n) =>
      statSync(join(ROOT, "src", "supra", n)).isDirectory(),
    );
    const byHome = new Map(
      register.capabilities.filter((c) => c.home).map((c) => [c.home as string, c]),
    );
    for (const folder of folders) {
      if (folder === "supraway" || folder === "suprapod") continue; // pattern catalogue / base platform, not capabilities
      expect(
        byHome.has(`src/supra/${folder}`),
        `src/supra/${folder} exists but is not a registered capability home`,
      ).toBe(true);
    }
    for (const c of register.capabilities) {
      expect(existsSync(join(ROOT, c.doc)), `${c.name} doc ${c.doc} missing`).toBe(true);
      if (!c.home) {
        expect(c.homeStatus).toBe("not-yet-homed");
        expect(c.slots).toBeNull();
        continue;
      }
      expect(c.homeStatus).toBe("homed");
      for (const slot of ["config", "core", "ports", "adapters", "doors"]) {
        expect(c.slots?.[slot], `${c.name} slot ${slot} drift`).toBe(
          existsSync(join(ROOT, c.home, slot)),
        );
      }
      expect(c.slots?.barrel, `${c.name} must expose its index.ts barrel`).toBe(true);
      expect(existsSync(join(ROOT, c.home, "index.ts"))).toBe(true);
    }
  });
});

describe("One-Way register — surfaces completeness (#7610)", () => {
  it("every navigation-registry route is registered with its surface class", () => {
    const nav = JSON.parse(read("src/supra/supraexp/config/nav-config.json")) as {
      routes: { id: string; surface: string; surfaceFile?: string }[];
    };
    const registered = new Map(register.surfaces.routes.map((r) => [r.id, r]));
    for (const route of nav.routes) {
      const entry = registered.get(route.id);
      expect(entry, `route ${route.id} in nav registry but not registered`).toBeDefined();
      expect(entry?.surface, `route ${route.id} surface drift`).toBe(route.surface);
      expect(entry?.surfaceFile ?? null, `route ${route.id} surfaceFile drift`).toBe(
        route.surfaceFile ?? null,
      );
      if (entry?.surfaceFile) {
        expect(existsSync(join(ROOT, entry.surfaceFile)), `${route.id} surfaceFile missing`).toBe(
          true,
        );
      }
    }
    expect(registered.size).toBe(nav.routes.length);
  });

  it("every ui primitive file is registered with its barrel exports", () => {
    const uiDir = join(ROOT, "src", "client", "components", "ui");
    const files = readdirSync(uiDir).filter((f) => f.endsWith(".tsx"));
    const barrel = read("src/client/components/ui/index.ts");
    const registered = new Map(register.surfaces.primitives.map((p) => [p.file, p]));
    for (const file of files) {
      const entry = registered.get(file);
      expect(entry, `primitive ${file} exists but is not registered`).toBeDefined();
      expect(entry?.exports.length, `${file} must export through the barrel`).toBeGreaterThan(0);
      for (const name of entry?.exports ?? []) {
        expect(barrel, `${name} (${file}) not exported from ui barrel`).toContain(name);
      }
    }
    expect(registered.size).toBe(files.length);
  });
});

describe("One-Way register — canonical slots (#7610)", () => {
  it("slot ids are unique, well-formed, and owned by registered capabilities", () => {
    const ids = register.slots.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const capabilityNames = new Set(register.capabilities.map((c) => c.name));
    for (const e of register.slots) {
      expect(e.id).toMatch(/^OW-\d{2}$/);
      expect(
        capabilityNames.has(e.capability),
        `${e.id} capability ${e.capability} unregistered`,
      ).toBe(true);
    }
  });

  it("doc tables match the JSON (drift test)", () => {
    const doc = read("docs/architecture/enterprise/one-way-register.md");
    for (const c of register.capabilities) {
      const row = `| ${c.name} | ${c.classification} | ${c.ownerHub} | ${c.home ?? "not-yet-homed"} |`;
      expect(doc, `missing capability row for ${c.name}`).toContain(row);
    }
    for (const e of register.slots) {
      const row = `| ${e.id} | ${e.name} | ${e.capability} | \`${e.canonical}\` | ${e.status} |`;
      expect(doc, `missing slot row for ${e.id}`).toContain(row);
    }
  });

  for (const entry of register.slots) {
    if (!entry.census) continue;
    const rule = entry.census;
    it(`${entry.id} ${entry.name}: duplicate count within shrink-only baseline`, () => {
      const re = new RegExp(rule.pattern);
      const excluded = new Set((rule.excludePaths ?? []).map((p) => join(ROOT, p)));
      const hits = filesUnder(join(ROOT, rule.scope)).filter(
        (f) => !excluded.has(f) && re.test(readFileSync(f, "utf8")),
      );
      expect(
        hits.length,
        `${entry.id}: ${hits.length} files match /${rule.pattern}/ in ${rule.scope}, baseline ${rule.baselineFiles}. ` +
          `Use the canonical implementation (${entry.canonical}) or record a disposition and raise the baseline in the same PR.`,
      ).toBeLessThanOrEqual(rule.baselineFiles);
    });
  }
});

describe("One-Way register — doors completeness (#7610)", () => {
  const caps = register.capabilities as (Capability & {
    doors: { v2Api: string[]; mcp: string[]; service: string[]; missing: string[] };
  })[];

  it("every v2 route file and MCP file is claimed by a capability; missing doors explicit", () => {
    const claimedV2 = new Set(caps.flatMap((c) => c.doors.v2Api));
    for (const f of readdirSync(join(ROOT, "src", "api", "v2", "routes"))) {
      expect(claimedV2.has(`src/api/v2/routes/${f}`), `v2 door ${f} unclaimed`).toBe(true);
    }
    const claimedMcp = new Set(caps.flatMap((c) => c.doors.mcp));
    const mcpFiles = filesUnder(join(ROOT, "src", "mcps")).map((p) => p.slice(ROOT.length + 1));
    for (const f of mcpFiles) {
      expect(claimedMcp.has(f), `MCP door ${f} unclaimed`).toBe(true);
    }
    for (const c of caps) {
      for (const kind of ["v2Api", "mcp", "service"] as const) {
        const empty = c.doors[kind].length === 0;
        expect(c.doors.missing.includes(kind), `${c.name} missing ${kind} explicit`).toBe(empty);
        for (const f of c.doors[kind]) {
          expect(existsSync(join(ROOT, f)), `${c.name} door ${f} missing on disk`).toBe(true);
        }
      }
    }
  });

  it("every capability has a barrel alias in tsconfig and both vite alias blocks", () => {
    const tsconfig = read("tsconfig.json");
    const vite = read("vite.config.ts");
    for (const c of caps) {
      if (!c.home) continue; // not-yet-homed: alias lands with the home
      const alias = `@supra/${c.name.slice(5).toLowerCase()}`;
      expect(tsconfig, `${alias} missing in tsconfig paths`).toContain(`"${alias}"`);
      expect(vite, `${alias} missing in vite resolve alias`).toContain(`find: "${alias}"`);
      expect(vite, `${alias} missing in vite test alias`).toContain(`"${alias}":`);
    }
  });

  it(
    "capability descriptors validate against the one SupraReg Zod schema",
    { timeout: TEST_TIMEOUTS.oneWayCapabilityDescriptorsMs },
    async () => {
      const { CapabilityDescriptorSchema } = await import("@supra/reg");
      for (const c of caps) {
        const parsed = CapabilityDescriptorSchema.parse({
          name: c.name,
          ownerHub: c.ownerHub,
          classification: c.classification,
          doc: c.doc,
        });
        expect(parsed.name).toBe(c.name);
      }
    },
  );
});
