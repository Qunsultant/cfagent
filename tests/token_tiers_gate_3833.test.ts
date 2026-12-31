import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * DTCG token-tier regression gate (#3833, S10 of #3695).
 *
 * The audit (`node scripts/qa/tokens/token-tiers-audit.mjs`, report in
 * docs/plans/UX/baseline/token-tiers-3833-audit.md) recorded the baseline
 * in tests/token_tiers_baseline_3833.json: ZERO violations on main
 * 17758ad, plus the token inventory (theme maps 140/140/140 roles, 106
 * --color-* roles, 3 Tier 3 sizing tokens, 28 brand aliases). This gate
 * fails on NEW violations against that baseline — never on the recorded
 * baseline itself — and fails on unregistered inventory drift: a token
 * added without a baseline bump in the same PR fails here, so growth is
 * explicit in the diff (the same ratchet pattern as the inline-style and
 * token-contrast baselines).
 *
 * The scan mirrors scripts/qa/tokens/token-tiers-audit.mjs — the same pattern the
 * contrast test uses with token-contrast.mjs: the suite reimplements
 * rather than shells out (no test in this repo spawns a process).
 * Mirror drift between test and script is itself pinned: the check list
 * is extracted from the script and any divergence fails here loudly.
 *
 * What this gate does NOT own (one of everything — no second mechanism):
 * raw literals (tests/ux_token_coverage_ratchet.test.ts), dangling var()
 * (#492 follow-up in the same file), token-pair contrast
 * (tests/ux_token_contrast_drift.test.ts), designTokens.ts drift
 * (scripts/generate/gen-design-tokens.mjs --check via npm run check), inline
 * styles (the ratchets), Rule-of-Three survivors
 * (tests/rule_of_three_survivors_3833.test.ts).
 */

const ROOT = join(__dirname, "..");
const CLIENT = join(ROOT, "src", "client");
const TOKENS_CSS = join(CLIENT, "tokens.css");
const PRIMITIVES_CSS = join(CLIENT, "components", "ui", "primitives.css");
const DEPRECATED_CSS = join(CLIENT, "styles.css");
const AUDIT_SCRIPT = join(ROOT, "scripts", "qa", "tokens", "token-tiers-audit.mjs");
const BASELINE_PATH = join(ROOT, "tests", "token_tiers_baseline_3833.json");

/** Check ids — must match CHECKS in scripts/qa/tokens/token-tiers-audit.mjs. */
const CHECKS = [
  "theme-equivalence",
  "tier-inversion",
  "t3-literal",
  "color-outside-maps",
  "brand-use",
  "brand-alias-use",
];

const THEME_MAPS = [
  '[data-theme="high-contrast"]',
  ':root, [data-theme="dark"]',
  '[data-theme="light"]',
];

const HEX_RE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g;
const FN_RE = /\b(?:rgba?|hsla?)\([^)]*\)/g;
const VAR_RE = /var\((--[a-z0-9-]+)/g;
const DEF_RE = /(--[a-z0-9-]+)\s*:\s*([^;{}]+)[;}]/g;

export function tierOf(prop: string): string {
  if (prop.startsWith("--color-")) return "T2";
  if (/^--(card|table|input|button|chip|badge|dialog|tab|menu|toast|metric)-/.test(prop))
    return "T3";
  if (/^--(space|radius|font|shadow|transition|app|density)-/.test(prop)) return "T1";
  if (prop.startsWith("--brand-")) return "brand";
  return "other";
}

export function isBrandNetwork(prop: string): boolean {
  return (
    prop.startsWith("--brand-") && !["--brand-bg", "--brand-border", "--brand-color"].includes(prop)
  );
}

export function isBrandAlias(prop: string): boolean {
  return ["--brand-bg", "--brand-border", "--brand-color"].includes(prop);
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

function lineOf(src: string, index: number): number {
  return src.slice(0, index).split("\n").length;
}

interface CssRule {
  selector: string;
  body: string;
  line: number;
}

export function parseCssRules(css: string, baseLine = 1): CssRule[] {
  const rules: CssRule[] = [];
  const clean = stripComments(css);
  let i = 0;
  while (i < clean.length) {
    const open = clean.indexOf("{", i);
    if (open === -1) break;
    const selector = clean.slice(i, open).trim().replace(/\s+/g, " ");
    let depth = 0;
    let j = open;
    for (; j < clean.length; j += 1) {
      if (clean[j] === "{") depth += 1;
      else if (clean[j] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const body = clean.slice(open + 1, j);
    const line = baseLine + clean.slice(0, open).split("\n").length - 1;
    if (selector.startsWith("@media") || selector.startsWith("@supports")) {
      rules.push(...parseCssRules(body, line));
    } else if (selector && !selector.startsWith("@")) {
      rules.push({ selector, body, line });
    }
    i = j + 1;
  }
  return rules;
}

function rel(path: string): string {
  return path.slice(ROOT.length + 1).replace(/\\/g, "/");
}

export interface TierViolation {
  check: string;
  key: string;
  file?: string;
  line?: number;
  prop?: string;
  [k: string]: unknown;
}

export interface TierInventory {
  themeMaps: Record<string, number>;
  colorRoles: string[];
  allThemeTokens: string[];
  componentTokens: string[];
  brandAliases: string[];
  shadowTokens: string[];
  gradientTokens: string[];
  tierCounts: Record<string, number>;
  brandUsesOutsidePrimitives: Array<{ file: string; line: number; token: string }>;
  brandAliasUsesOutsidePrimitives: Array<{ file: string; line: number; token: string }>;
}

export interface TierAudit {
  violations: TierViolation[];
  inventory: TierInventory;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

/**
 * Audit the token tiers of the given files. `files` is a list of
 * { rel, src } — the production call passes the real tokens.css,
 * primitives.css, and the whole client tree for the brand-use scan.
 */
export function auditTokenTiers(files: Array<{ rel: string; src: string }>): TierAudit {
  const violations: TierViolation[] = [];
  const defs: Array<{ file: string; selector: string; line: number; prop: string; value: string }> =
    [];
  for (const f of files) {
    if (!f.rel.endsWith(".css")) continue;
    if (f.rel !== "src/client/tokens.css" && f.rel !== "src/client/components/ui/primitives.css")
      continue;
    for (const r of parseCssRules(f.src)) {
      for (const m of r.body.matchAll(DEF_RE)) {
        defs.push({
          file: f.rel,
          selector: r.selector,
          line: r.line,
          prop: m[1],
          value: m[2].trim(),
        });
      }
    }
  }

  const themeSets: Record<string, Set<string>> = {};
  for (const map of THEME_MAPS) {
    const set = new Set<string>();
    for (const d of defs) {
      if (d.file === "src/client/tokens.css" && d.selector === map) set.add(d.prop);
    }
    themeSets[map] = set;
  }
  const allThemeProps = new Set([
    ...themeSets[THEME_MAPS[0]],
    ...themeSets[THEME_MAPS[1]],
    ...themeSets[THEME_MAPS[2]],
  ]);
  for (const prop of [...allThemeProps].sort()) {
    const missing = THEME_MAPS.filter((m) => !themeSets[m].has(prop));
    if (missing.length > 0) {
      violations.push({
        check: "theme-equivalence",
        key: `theme-equivalence:${prop}`,
        prop,
        missing: missing.map((m) =>
          m.includes("dark") ? "dark" : m.includes("light") ? "light" : "high-contrast",
        ),
      });
    }
  }

  for (const d of defs) {
    const t = tierOf(d.prop);
    const refs = [...d.value.matchAll(VAR_RE)].map((m) => m[1]);
    for (const r of refs) {
      const rt = tierOf(r);
      if (t === "T2" && rt === "T3") {
        violations.push({
          check: "tier-inversion",
          key: `tier-inversion:${d.prop}->${r}`,
          file: d.file,
          line: d.line,
          prop: d.prop,
          ref: r,
        });
      }
      if (t === "T1" && (rt === "T2" || rt === "T3" || rt === "brand")) {
        violations.push({
          check: "tier-inversion",
          key: `tier-inversion:${d.prop}->${r}`,
          file: d.file,
          line: d.line,
          prop: d.prop,
          ref: r,
        });
      }
    }
    const hasLiteral =
      (d.value.match(HEX_RE) ?? []).length > 0 || (d.value.match(FN_RE) ?? []).length > 0;
    if (t === "T3" && hasLiteral) {
      violations.push({
        check: "t3-literal",
        key: `t3-literal:${d.prop}`,
        file: d.file,
        line: d.line,
        prop: d.prop,
        value: d.value.slice(0, 80),
      });
    }
    if (d.prop.startsWith("--color-")) {
      const inMap = d.file === "src/client/tokens.css" && THEME_MAPS.includes(d.selector);
      if (!inMap) {
        violations.push({
          check: "color-outside-maps",
          key: `color-outside-maps:${d.prop}:${d.file}`,
          file: d.file,
          line: d.line,
          prop: d.prop,
          selector: d.selector,
        });
      }
    }
  }

  const brandUsesOutsidePrimitives: Array<{ file: string; line: number; token: string }> = [];
  const brandAliasUsesOutsidePrimitives: Array<{ file: string; line: number; token: string }> = [];
  for (const f of files) {
    const src = stripComments(f.src);
    const isPrims = f.rel === "src/client/components/ui/primitives.css";
    const isDeprecated = f.rel === "src/client/styles.css";
    for (const m of src.matchAll(VAR_RE)) {
      const name = m[1];
      const entry = { file: f.rel, line: lineOf(src, m.index), token: name };
      if (isBrandNetwork(name) && !isPrims && !isDeprecated) {
        violations.push({
          check: "brand-use",
          key: `brand-use:${entry.file}:${entry.line}:${name}`,
          ...entry,
        });
      }
      if (isBrandNetwork(name) && isDeprecated) {
        brandUsesOutsidePrimitives.push(entry);
      }
      if (isBrandAlias(name) && !isPrims) {
        violations.push({
          check: "brand-alias-use",
          key: `brand-alias-use:${entry.file}:${entry.line}:${name}`,
          ...entry,
        });
      }
    }
  }

  const sortUses = (
    a: { file: string; line: number; token: string },
    b: { file: string; line: number; token: string },
  ) =>
    a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || (a.token < b.token ? -1 : 1);
  brandUsesOutsidePrimitives.sort(sortUses);
  brandAliasUsesOutsidePrimitives.sort(sortUses);

  const colorRoles = [...themeSets[THEME_MAPS[0]]].filter((p) => p.startsWith("--color-")).sort();
  const allThemeTokens = [...allThemeProps].sort();
  const componentTokens = [
    ...new Set(defs.filter((d) => tierOf(d.prop) === "T3").map((d) => d.prop)),
  ].sort();
  const brandAliases = [
    ...new Set(defs.filter((d) => isBrandNetwork(d.prop)).map((d) => d.prop)),
  ].sort();
  const shadowTokens = [
    ...new Set(defs.filter((d) => d.prop.startsWith("--shadow-")).map((d) => d.prop)),
  ].sort();
  const gradientTokens = [
    ...new Set(defs.filter((d) => d.prop.startsWith("--gradient-")).map((d) => d.prop)),
  ].sort();
  const tierCounts: Record<string, number> = {};
  for (const d of defs) {
    const k = `${d.file}:${tierOf(d.prop)}`;
    tierCounts[k] = (tierCounts[k] ?? 0) + 1;
  }

  return {
    violations,
    inventory: {
      themeMaps: Object.fromEntries(
        THEME_MAPS.map((m) => [
          m.includes("dark") ? "dark" : m.includes("light") ? "light" : "high-contrast",
          themeSets[m].size,
        ]),
      ),
      colorRoles,
      allThemeTokens,
      componentTokens,
      brandAliases,
      shadowTokens,
      gradientTokens,
      tierCounts,
      brandUsesOutsidePrimitives,
      brandAliasUsesOutsidePrimitives,
    },
  };
}

function liveFiles(): Array<{ rel: string; src: string }> {
  return walk(CLIENT).map((p) => ({ rel: rel(p), src: readFileSync(p, "utf8") }));
}

interface Baseline {
  checks: string[];
  violations: TierViolation[];
  inventory: TierInventory;
}

const baseline: Baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));

describe("token tiers: gate (#3833)", () => {
  it("the auditor script and this gate check the same list (mirror pin)", () => {
    const script = readFileSync(AUDIT_SCRIPT, "utf8");
    const m = script.match(/const CHECKS = \[([\s\S]*?)\];/);
    expect(m, "CHECKS list not found in the auditor script").not.toBeNull();
    const listed = [...(m as RegExpMatchArray)[1].matchAll(/"([a-z0-9-]+)"/g)].map((x) => x[1]);
    expect(listed).toEqual(CHECKS);
    expect(baseline.checks).toEqual(CHECKS);
  });

  it("no NEW tier violations against the baseline (zero on main 17758ad)", () => {
    const { violations } = auditTokenTiers(liveFiles());
    const baselineKeys = new Set(baseline.violations.map((v) => v.key));
    const fresh = violations.filter((v) => !baselineKeys.has(v.key));
    expect(fresh, `new tier violations: ${JSON.stringify(fresh, null, 2)}`).toEqual([]);
    // No silent removal: every baseline violation must still exist live
    // (fixing one removes it from the baseline in the fixing PR).
    const liveKeys = new Set(violations.map((v) => v.key));
    const removed = baseline.violations.filter((v) => !liveKeys.has(v.key));
    expect(removed, `baseline violations silently gone: ${JSON.stringify(removed)}`).toEqual([]);
  });

  it("no unregistered token-inventory drift (bump the baseline in-PR with a reason)", () => {
    const { inventory } = auditTokenTiers(liveFiles());
    expect(inventory).toEqual(baseline.inventory);
  });

  it("theme maps define identical token sets (theme equivalence, §2.4)", () => {
    const { inventory } = auditTokenTiers(liveFiles());
    expect(inventory.themeMaps).toEqual({ "high-contrast": 140, dark: 140, light: 140 });
    expect(inventory.colorRoles.length).toBe(106);
    expect(inventory.allThemeTokens.length).toBe(140);
  });
});

describe("token tiers: negative controls (#3833)", () => {
  const css = (body: string) => [{ rel: "src/client/tokens.css", src: body }];

  it("a role missing from one theme fails theme-equivalence", () => {
    const { violations } = auditTokenTiers(
      css(`[data-theme="high-contrast"] { --color-a: #000; --color-b: #000; }
           :root, [data-theme="dark"] { --color-a: #000; --color-b: #000; }
           [data-theme="light"] { --color-a: #000; }`),
    );
    expect(violations.map((v) => v.key)).toContain("theme-equivalence:--color-b");
  });

  it("a Tier 2 token referencing Tier 3 fails tier-inversion", () => {
    const { violations } = auditTokenTiers(
      css(`:root, [data-theme="dark"] { --color-a: var(--card-padding); }
           [data-theme="light"] { --color-a: #000; }
           [data-theme="high-contrast"] { --color-a: #000; }`),
    );
    expect(violations.map((v) => v.key)).toContain("tier-inversion:--color-a->--card-padding");
  });

  it("a Tier 1 scale token referencing Tier 2 fails tier-inversion", () => {
    const { violations } = auditTokenTiers(
      css(`:root { --space-9: var(--color-surface); }
           [data-theme="high-contrast"] { --color-a: #000; }
           :root, [data-theme="dark"] { --color-a: #000; }
           [data-theme="light"] { --color-a: #000; }`),
    );
    expect(violations.map((v) => v.key)).toContain("tier-inversion:--space-9->--color-surface");
  });

  it("a color literal in a Tier 3 token fails t3-literal", () => {
    const { violations } = auditTokenTiers(
      css(`:root { --card-padding: #ff0000; }
           [data-theme="high-contrast"] { --color-a: #000; }
           :root, [data-theme="dark"] { --color-a: #000; }
           [data-theme="light"] { --color-a: #000; }`),
    );
    expect(violations.map((v) => v.key)).toContain("t3-literal:--card-padding");
  });

  it("a --color-* definition outside the theme maps fails color-outside-maps", () => {
    const { violations } = auditTokenTiers(
      css(`.foo { --color-rogue: #fff; }
           [data-theme="high-contrast"] { --color-a: #000; }
           :root, [data-theme="dark"] { --color-a: #000; }
           [data-theme="light"] { --color-a: #000; }`),
    );
    expect(violations.map((v) => v.key)).toContain(
      "color-outside-maps:--color-rogue:src/client/tokens.css",
    );
  });

  it("a brand-token use outside primitives.css fails brand-use", () => {
    const files = [
      { rel: "src/client/tokens.css", src: `:root { --brand-x: #000; }` },
      {
        rel: "src/client/SomePanel.tsx",
        src: `export const P = () => <div style={{ background: "var(--brand-x)" }}>x</div>;`,
      },
    ];
    const { violations } = auditTokenTiers(files);
    expect(violations.map((v) => v.check)).toContain("brand-use");
  });

  it("a brand-alias use outside primitives.css fails brand-alias-use", () => {
    const files = [
      { rel: "src/client/tokens.css", src: `:root { --brand-x: #000; }` },
      {
        rel: "src/client/SomePanel.tsx",
        src: `export const P = () => <div style={{ background: "var(--brand-bg)" }}>x</div>;`,
      },
    ];
    const { violations } = auditTokenTiers(files);
    expect(violations.map((v) => v.check)).toContain("brand-alias-use");
  });

  it("sanctioned literals pass: brand constants, shadows, Tier 2 roles", () => {
    const { violations } = auditTokenTiers(
      css(`:root { --brand-x: #000000; --shadow-e1: 0 1px 3px rgba(0, 0, 0, 0.12); --card-padding: 12px; }
           [data-theme="high-contrast"] { --color-a: #000; --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.9); }
           :root, [data-theme="dark"] { --color-a: #000; --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.4); }
           [data-theme="light"] { --color-a: #000; --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.05); }`),
    );
    expect(violations).toEqual([]);
  });
});
