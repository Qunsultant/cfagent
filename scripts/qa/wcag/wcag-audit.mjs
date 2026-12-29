#!/usr/bin/env node
/**
 * WCAG 2.2 AA static audit for the client tree (#3830, S7 of #3695).
 *
 * Measures the app against docs/architecture/domains/UX/consistent-ux-standards-and-patterns.md
 * §2.1 (target size, focus appearance, live regions, accessible naming,
 * reduced motion) plus the token-contrast dimension, which is OWNED by
 * scripts/qa/tokens/token-contrast.mjs + tests/ux_token_contrast_drift.test.ts and is
 * recorded here by pointer only (one of everything: no second contrast
 * mechanism).
 *
 * Static audit only: jsdom has no layout engine, so rendered bounding
 * boxes are out of scope (the same caveat the #4825 composed gate states).
 * Target size is measured at the primitive level (min-height in
 * primitives.css), not per rendered element.
 *
 * Report-only: exit code 0. Enforcement lives in
 * tests/wcag_gate_3830.test.ts, which mirrors this scanner (the same
 * pattern the contrast test uses with token-contrast.mjs: the suite
 * reimplements rather than shells out) and fails on NEW violations
 * against tests/wcag_baseline_3830.json — never on the recorded
 * baseline itself. Fixing a finding removes it from the baseline in
 * the fixing PR.
 *
 * Usage: node scripts/qa/wcag/wcag-audit.mjs [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, "");
const CLIENT = join(ROOT, "src", "client");
const DEPRECATED_SUFFIX = ".deprecated.css"; // frozen files — counted separately, never gated

/** Rule ids. The gate test extracts this list and fails if it diverges. */
import { walk, rel, auditFocus, parseCssRules } from "./css.mjs";
import { auditJsx } from "./jsx.mjs";
const RULES = [
  "focus-suppression", // §2.1.2 — outline:none without a :focus-visible replacement
  "positive-tabindex", // focus order — positive tabindex is never valid
  "tabindex-minus-one", // focus management sites (pinned set, not a violation)
  "keyboard-inoperable-clickable", // clickable div/span/li/td/tr without keyboard operability
  "unnamed-button", // §2.1.4 — button with no accessible name
  "unnamed-input", // §2.1.4 — input with no accessible name
  "unnamed-select", // §2.1.4
  "unnamed-textarea", // §2.1.4
  "img-missing-alt", // images without alt
  "live-region", // §2.1.3 — aria-live inventory (polite / assertive / off)
  "reduced-motion", // §2.1.5 — prefers-reduced-motion queries
  "target-size", // §2.1.1 / 2.5.8 — primitive button min-heights
];

function auditPrimitives() {
  const css = readFileSync(join(CLIENT, "components", "ui", "primitives.css"), "utf8");
  const rmQueries = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)/g)];
  let skeletonStatic = false;
  let spinnersStop = true;
  for (const m of rmQueries) {
    const start = css.indexOf("{", m.index);
    let depth = 0;
    let j = start;
    for (; j < css.length; j += 1) {
      if (css[j] === "{") depth += 1;
      else if (css[j] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const body = css.slice(start + 1, j);
    if (/\.ui-skeleton\s*\{[^}]*animation:\s*none/.test(body)) skeletonStatic = true;
    if (/\.ui-(btn-)?spinner[^{]*\{[^}]*animation-duration/.test(body)) spinnersStop = false;
  }
  const rules = parseCssRules(css);
  const sizes = {};
  for (const r of rules) {
    const mh = r.decls.match(/min-height\s*:\s*(\d+)px/);
    if (!mh) continue;
    const px = parseInt(mh[1], 10);
    if (/\.ui-btn\.size-(sm|md)/.test(r.selector))
      sizes[`ui-btn-${/size-(sm|md)/.exec(r.selector)[1]}`] = px;
    if (/\.segmented-btn/.test(r.selector) && /size-(sm|md|lg)/.test(r.selector))
      sizes[`segmented-${/size-(sm|md|lg)/.exec(r.selector)[1]}`] = px;
    if (/\.pill-btn/.test(r.selector) && /size-(sm|md)/.test(r.selector))
      sizes[`pill-${/size-(sm|md)/.exec(r.selector)[1]}`] = px;
  }
  const vals = Object.values(sizes);
  return {
    reducedMotionQueries: rmQueries.length,
    skeletonStatic,
    spinnersStop,
    buttonMinHeights: sizes,
    minButtonMinHeightPx: vals.length ? Math.min(...vals) : null,
    maxButtonMinHeightPx: vals.length ? Math.max(...vals) : null,
    primaryTrigger44: vals.length ? Math.max(...vals) >= 44 : false,
  };
}

/* ------------------------------------------------------------------ */
/* Inventory                                                          */
/* ------------------------------------------------------------------ */

function inventory() {
  const nav = JSON.parse(
    readFileSync(join(ROOT, "src", "supra", "supraexp", "config", "nav-config.json"), "utf8"),
  );
  const register = JSON.parse(
    readFileSync(join(ROOT, "tests", "ux_shell_exceptions_3047.json"), "utf8"),
  );
  const states = {};
  for (const v of Object.values(register.template)) states[v.state] = (states[v.state] || 0) + 1;
  return { routes: nav.routes.length, ...states };
}

/* ------------------------------------------------------------------ */

function audit() {
  const files = walk(CLIENT);
  const focus = auditFocus(files);
  const jsx = auditJsx(files);
  const prim = auditPrimitives();
  const inv = inventory();
  const unpaired = focus.sites.filter((s) => !s.paired);
  const byRule = (rule) => jsx.findings.filter((f) => f.rule === rule);
  // The chat stream is the highest-traffic live surface: §2.1.3
  // requires streaming responses in aria-live="polite".
  const chatSrc = readFileSync(join(CLIENT, "Chat.tsx"), "utf8");
  const chatTabSrc = readFileSync(join(CLIENT, "chat", "AgentChatTabContent.tsx"), "utf8");
  const chatStream = {
    chatAriaLive: (chatSrc.match(/aria-live/g) || []).length,
    chatTabAriaLive: (chatTabSrc.match(/aria-live/g) || []).length,
    chatRole: (chatSrc.match(/\brole\s*=/g) || []).length,
  };
  return {
    generated: new Date().toISOString().slice(0, 10),
    rules: RULES,
    inventory: inv,
    chatStream,
    counts: {
      ...jsx.counts,
      focusSuppressionSites: focus.sites.length,
      focusSuppressionPaired: focus.sites.length - unpaired.length,
      focusSuppressionUnpaired: unpaired.length,
      focusSuppressionDeprecatedCss: focus.deprecatedCount,
      positiveTabindex: jsx.positiveTabindex.length,
      tabindexMinusOneFiles: jsx.minusOneFiles,
      keyboardInoperableClickables: byRule("keyboard-inoperable-clickable").length,
      unnamedButtons: byRule("unnamed-button").length,
      unnamedInputs: byRule("unnamed-input").length,
      unnamedSelects: byRule("unnamed-select").length,
      unnamedTextareas: byRule("unnamed-textarea").length,
      imgsMissingAlt: byRule("img-missing-alt").length,
      ...prim,
    },
    findings: [
      ...unpaired.map((s) => ({
        ...s,
        severity: "high",
        evidence:
          "outline:none with no :focus/:focus-visible/:focus-within replacement in the same file",
      })),
      ...jsx.positiveTabindex,
      ...jsx.findings,
    ],
    focusSites: focus.sites,
  };
}

const report = audit();

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const c = report.counts;
  console.log(
    `WCAG 2.2 AA static audit — ${report.inventory.routes} routes (${Object.entries(
      report.inventory,
    )
      .filter(([k]) => k !== "routes")
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")})`,
  );
  console.log(
    `focus-suppression: ${c.focusSuppressionSites} sites, ${c.focusSuppressionPaired} paired with a visible indicator, ${c.focusSuppressionUnpaired} unpaired (${c.focusSuppressionDeprecatedCss} more in frozen styles.css, not gated)`,
  );
  console.log(
    `positive tabindex: ${c.positiveTabindex}; tabIndex={-1} files: ${c.tabindexMinusOneFiles.join(", ")}`,
  );
  console.log(`keyboard-inoperable clickables: ${c.keyboardInoperableClickables}`);
  console.log(
    `unnamed: buttons ${c.unnamedButtons}/${c.buttons}, inputs ${c.unnamedInputs}/${c.inputs}, selects ${c.unnamedSelects}/${c.selects}, textareas ${c.unnamedTextareas}/${c.textareas}`,
  );
  console.log(`images without alt: ${c.imgsMissingAlt}/${c.imgs}`);
  console.log(
    `live regions: polite ${c.livePolite}, assertive ${c.liveAssertive}, off ${c.liveOff}, role=status ${c.roleStatus}, role=alert ${c.roleAlert}`,
  );
  console.log(
    `reduced-motion queries: ${c.reducedMotionQueries} (skeleton static: ${c.skeletonStatic}, spinners stop: ${c.spinnersStop})`,
  );
  console.log(
    `target size: button min-heights ${JSON.stringify(c.buttonMinHeights)} (min ${c.minButtonMinHeightPx}px, max ${c.maxButtonMinHeightPx}px; 44px primary trigger: ${c.primaryTrigger44})`,
  );
  console.log(`\n${report.findings.length} findings:`);
  for (const f of report.findings) {
    console.log(
      `  ${f.rule}  ${f.file}:${f.line ?? "?"}  ${f.selector ?? f.element ?? ""}${f.missing ? `  (missing: ${f.missing})` : ""}${f.namedBy ? `  (named by: ${f.namedBy})` : ""}`,
    );
  }
}
