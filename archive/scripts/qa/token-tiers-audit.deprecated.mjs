#!/usr/bin/env node
// @deprecated superseded-by: scripts/qa/tokens/token-tiers-audit.mjs (#8758 slice 5)
// DEPRECATED/ARCHIVED (#8758 slice 5/5): superseded by scripts/qa/tokens/token-tiers-audit.mjs. No bridge; do not import or run.
/**
 * DTCG token-tier audit for the client tree (#3833, S10 of #3695).
 *
 * Measures the token system against
 * docs/architecture/domains/UX/consistent-ux-standards-and-patterns.md §2.4
 * (DTCG 3-tier tokens) and §6 (Rule of Three + anti-drift CI).
 *
 * THE TIER MODEL AS IMPLEMENTED (measured on main 17758ad — see the audit
 * doc docs/plans/UX/baseline/token-tiers-3833-audit.md for the doc-vs-code
 * gaps; this auditor enforces the code's model, not the diagram's):
 * - Tier 1 — primitives (:root): scales (space / radius / font / shadow /
 *   transition), density defaults, and brand constants (--brand-<network>).
 *   Literals allowed: lengths, brand hexes (third-party identity colors,
 *   theme-invariant by definition), shadow rgba composites.
 * - Tier 2 — semantic theme maps (dark / light / high-contrast): the 106
 *   --color-* roles plus theme-varying composites (--gradient-*,
 *   --shadow-* per theme, --scrollbar-*, --modal-backdrop-bg,
 *   --text-shadow-*). The maps ARE the palette: this codebase has no
 *   separate Tier 1 color palette, so Tier 2 roles hold literals by design.
 * - Tier 3 — component tokens: only the three sizing tokens exist
 *   (--card-padding, --table-row-height, --input-padding). No component
 *   color token exists in this codebase; one added later must reference
 *   Tier 2, never a literal and never Tier 1.
 *
 * Checks (the gate test extracts CHECKS and fails if it diverges):
 *  C1 theme-equivalence — the three theme maps define identical full token
 *     sets (140 roles each); every role lives in exactly the three maps.
 *  C2 tier-inversion — no Tier 2 definition references a Tier 3 token; no
 *     Tier 1 scale token references Tier 2 / Tier 3 / brand.
 *  C3 t3-literal — no color literal (hex / rgb / hsl) in a Tier 3
 *     component token value (it must reference Tier 2).
 *  C4 color-outside-maps — no --color-* definition outside the three
 *     theme maps (semantic roles live only there).
 *  C5 brand-use — var(--brand-<network>) may appear only in
 *     primitives.css (the brand-button rules) and in the frozen
 *     styles.css (5 grandfathered uses, baselined as
 *     inventory, never gated). A use anywhere else is a tier violation:
 *     brand constants must never be used for UI chrome (tokens.css
 *     :root brand block, #471).
 *  C6 brand-alias-use — var(--brand-bg | --brand-border | --brand-color)
 *     may appear only in primitives.css: the aliases are defined inside
 *     .ui-btn.ui-brand-* scopes, so a use elsewhere reads an undefined
 *     custom property.
 *
 * What this auditor does NOT own (one of everything — no second mechanism):
 * - Raw color literals anywhere in src/client: owned by
 *   tests/ux_token_coverage_ratchet.test.ts (#470/#476) + scripts/qa/token-coverage.mjs.
 * - Dangling var() references: owned by the #492 follow-up test in the
 *   same ratchet file.
 * - Token-pair contrast: owned by scripts/qa/token-contrast.mjs +
 *   tests/ux_token_contrast_drift.test.ts (recorded here by pointer only).
 * - designTokens.ts drift from tokens.css: owned by
 *   scripts/generate/gen-design-tokens.mjs --check (npm run check).
 * - Inline styles / bespoke classes: owned by the inline-style ratchets
 *   (tests/ux_inline_baselines_3047.json + tests/ux_bespoke_ceiling_2177.test.ts).
 * - Rule-of-Three survivors: owned by tests/rule_of_three_survivors_3833.test.ts.
 *
 * Report-only: exit code 0. Enforcement lives in
 * tests/token_tiers_gate_3833.test.ts, which mirrors this scanner and fails
 * on NEW violations against tests/token_tiers_baseline_3833.json — never on
 * the recorded baseline itself. Fixing a finding removes it from the
 * baseline in the fixing PR (the ratchet pattern).
 *
 * Usage: node scripts/qa/token-tiers-audit.mjs [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const CLIENT = join(ROOT, "src", "client");
const TOKENS_CSS = join(CLIENT, "tokens.css");
const PRIMITIVES_CSS = join(CLIENT, "components", "ui", "primitives.css");
const DEPRECATED_CSS = join(CLIENT, "styles.css");

/** Check ids. The gate test extracts this list and fails if it diverges. */
const CHECKS = [
  "theme-equivalence", // C1 — §2.4 theme equivalence: identical token sets per theme
  "tier-inversion", // C2 — Tier 2 never references Tier 3; Tier 1 never references Tier 2/3/brand
  "t3-literal", // C3 — no color literal in a Tier 3 component token
  "color-outside-maps", // C4 — --color-* definitions live only in the three theme maps
  "brand-use", // C5 — var(--brand-<network>) only in primitives.css + frozen deprecated.css
  "brand-alias-use", // C6 — var(--brand-bg|border|color) only in primitives.css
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

function tierOf(prop) {
  if (prop.startsWith("--color-")) return "T2";
  if (/^--(card|table|input|button|chip|badge|dialog|tab|menu|toast|metric)-/.test(prop))
    return "T3";
  if (/^--(space|radius|font|shadow|transition|app|density)-/.test(prop)) return "T1";
  if (prop.startsWith("--brand-")) return "brand";
  return "other";
}

function isBrandNetwork(prop) {
  return (
    prop.startsWith("--brand-") && !["--brand-bg", "--brand-border", "--brand-color"].includes(prop)
  );
}

function isBrandAlias(prop) {
  return ["--brand-bg", "--brand-border", "--brand-color"].includes(prop);
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

function lineOf(src, index) {
  return src.slice(0, index).split("\n").length;
}

/** Top-level CSS rules: { selector, body, line }. Recurses into @media. */
function parseCssRules(css, baseLine = 1) {
  const rules = [];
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

function rel(path) {
  return path.slice(ROOT.length + 1).replace(/\\/g, "/");
}

function audit() {
  const violations = [];
  const tokensSrc = readFileSync(TOKENS_CSS, "utf8");
  const primsSrc = readFileSync(PRIMITIVES_CSS, "utf8");
  const tokensRules = parseCssRules(tokensSrc);
  const primsRules = parseCssRules(primsSrc);

  // All definitions: { file, selector, line, prop, value }.
  const defs = [];
  for (const [file, rules] of [
    [TOKENS_CSS, tokensRules],
    [PRIMITIVES_CSS, primsRules],
  ]) {
    for (const r of rules) {
      for (const m of r.body.matchAll(DEF_RE)) {
        defs.push({
          file: rel(file),
          selector: r.selector,
          line: r.line,
          prop: m[1],
          value: m[2].trim(),
        });
      }
    }
  }

  // C1 — theme equivalence over the FULL token set per map.
  const themeSets = {};
  for (const map of THEME_MAPS) {
    const set = new Set();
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

  // C2 / C3 / C4 — per-definition checks.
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

  // C5 / C6 — brand var() uses across src/client.
  const brandUsesOutsidePrimitives = [];
  const brandAliasUsesOutsidePrimitives = [];
  const walk = (dir, out = []) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(tsx?|css)$/.test(name)) out.push(p);
    }
    return out;
  };
  for (const file of walk(CLIENT)) {
    const src = stripComments(readFileSync(file, "utf8"));
    const isPrims = rel(file) === "src/client/components/ui/primitives.css";
    const isDeprecated = rel(file) === "src/client/styles.css";
    for (const m of src.matchAll(VAR_RE)) {
      const name = m[1];
      const entry = { file: rel(file), line: lineOf(src, m.index), token: name };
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
    if (isPrims) {
      // Brand-alias uses inside primitives.css are the plumbing itself;
      // count them for the inventory, not as violations.
    }
  }

  const sortUses = (a, b) =>
    a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || (a.token < b.token ? -1 : 1);
  brandUsesOutsidePrimitives.sort(sortUses);
  brandAliasUsesOutsidePrimitives.sort(sortUses);

  // Inventory.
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
  const tierCounts = {};
  for (const d of defs) {
    const k = `${d.file}:${tierOf(d.prop)}`;
    tierCounts[k] = (tierCounts[k] ?? 0) + 1;
  }

  return {
    checks: CHECKS,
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

const result = audit();
const report = {
  generated: new Date().toISOString().slice(0, 10),
  main: "17758ad",
  auditor: "scripts/qa/token-tiers-audit.mjs",
  gate: "tests/token_tiers_gate_3833.test.ts",
  auditDoc: "docs/plans/UX/baseline/token-tiers-3833-audit.md",
  checks: result.checks,
  violations: result.violations,
  inventory: result.inventory,
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(
    `Token-tier audit — theme maps: ${Object.entries(report.inventory.themeMaps)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")} roles; --color-* roles: ${report.inventory.colorRoles.length}`,
  );
  console.log(
    `component tokens (Tier 3): ${report.inventory.componentTokens.join(", ") || "(none)"}`,
  );
  console.log(
    `brand aliases: ${report.inventory.brandAliases.length}; shadow tokens: ${report.inventory.shadowTokens.length}; gradient tokens: ${report.inventory.gradientTokens.length}`,
  );
  console.log(
    `brand var() uses outside primitives.css (frozen deprecated.css, baselined): ${report.inventory.brandUsesOutsidePrimitives.length}`,
  );
  console.log(
    `brand-alias var() uses outside primitives.css: ${report.inventory.brandAliasUsesOutsidePrimitives.length}`,
  );
  console.log(`\n${report.violations.length} violations:`);
  for (const v of report.violations) console.log(`  ${v.check}  ${v.key}`);
}
