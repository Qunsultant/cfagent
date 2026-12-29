// WCAG CSS audit (#3830, #8758 slice 5): extracted from wcag-audit.mjs.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, "");
const DEPRECATED_SUFFIX = ".deprecated.css";
export function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

export function lineOf(src, index) {
  return src.slice(0, index).split("\n").length;
}

export function rel(path) {
  return path.slice(ROOT.length + 1);
}

/* ------------------------------------------------------------------ */
/* CSS rule parsing (used for focus-suppression + target size)         */
/* ------------------------------------------------------------------ */

/** Parse `selector { decls }` rules out of CSS text, recursing into
 *  @media blocks. Returns [{selector, decls, line}]. */
export function parseCssRules(css, baseLine = 1) {
  const rules = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  let i = 0;
  while (i < clean.length) {
    const open = clean.indexOf("{", i);
    if (open === -1) break;
    const selector = clean.slice(i, open).trim().replace(/\s+/g, " ");
    // find matching close, brace-aware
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
    if (selector.startsWith("@media")) {
      rules.push(...parseCssRules(body, line));
    } else if (selector && !selector.startsWith("@")) {
      rules.push({ selector, decls: body, line });
    }
    i = j + 1;
  }
  return rules;
}

/** CSS text of a file: .css files whole; .ts files' template literals
 *  (landing.ts embeds its stylesheet in backticks). */
export function cssTextOf(path, src) {
  if (path.endsWith(".css")) return [{ css: src, lineOffset: 0 }];
  if (path.endsWith(".ts")) {
    const chunks = [];
    const re = /`([^`]*\{[^`]*)`/gs;
    let m;
    while ((m = re.exec(src)) !== null) {
      chunks.push({ css: m[1], lineOffset: lineOf(src, m.index) - 1 });
    }
    return chunks;
  }
  return [];
}

export function baseSelector(selector) {
  return selector
    .split(",")
    .map((s) =>
      s
        .trim()
        .replace(/::?[a-zA-Z-]+(\([^)]*\))?/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join(", ");
}

export function hasFocusPseudo(selector) {
  return /:(focus|focus-visible|focus-within)\b/.test(selector);
}

export function indicatorDecls(decls) {
  const has = (prop) => new RegExp(`${prop}\\s*:`, "i").test(decls);
  const outlineNone = /outline\s*:\s*(none|0)\b/i.test(decls);
  // A background only counts when it is a real colour: `background:
  // transparent` in the resting rule is not a focus indicator.
  const bg = decls.match(/background\s*:\s*([^;]+);/i);
  const bgReal = bg && !/transparent|none/i.test(bg[1]);
  return {
    boxShadow: has("box-shadow") && !/box-shadow\s*:\s*none/i.test(decls),
    borderColor: has("border-color"),
    background: !!bgReal,
    outlineSet: has("outline") && !outlineNone,
  };
}

export function providesIndicator(decls) {
  const d = indicatorDecls(decls);
  return d.boxShadow || d.borderColor || d.background || d.outlineSet;
}

/** Two class names are related when they share a stem of at least two
 *  hyphen segments (`.ui-input-shell` / `.ui-input-bare` share
 *  `ui-input`; `.ui-modal` / `.ui-input` share only `ui` — not related). */
export function relatedClass(a, b) {
  const sa = a.replace(/^\./, "").split("-");
  const sb = b.replace(/^\./, "").split("-");
  let shared = 0;
  while (shared < sa.length && shared < sb.length && sa[shared] === sb[shared]) shared += 1;
  return shared >= 2 && a !== b;
}

/** An outline:none site is paired when a visible indicator is provided:
 *  - the outline:none sits in a :focus* rule that itself sets an
 *    indicator (ring / border-color / real background), or
 *  - a :focus* variant of the same base selector sets one, or
 *  - a :focus-within rule on a related shell class sets one (the
 *    .ui-input-shell rings the bare .ui-input-bare inside it).
 *  A resting rule's own background/border is NOT an indicator — it
 *  does not change on focus. */
export function isPaired(rule, allRules) {
  const focusPseudo = hasFocusPseudo(rule.selector);
  if (focusPseudo && providesIndicator(rule.decls)) return true;
  if (focusPseudo) return false; // :focus rule with no indicator of its own
  const base = baseSelector(rule.selector);
  for (const other of allRules) {
    if (!hasFocusPseudo(other.selector) || !providesIndicator(other.decls)) continue;
    const otherBase = baseSelector(other.selector);
    if (otherBase === base) return true;
    if (/:focus-within\b/.test(other.selector) && relatedClass(otherBase, base)) return true;
  }
  return false;
}

export function auditFocus(files) {
  const sites = [];
  let deprecatedCount = 0;
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    if (file.endsWith(DEPRECATED_SUFFIX)) {
      deprecatedCount += (src.match(/outline\s*:\s*(none|0)\b/g) || []).length;
      continue;
    }
    if (!/\.(css|ts)$/.test(file)) continue;
    const chunks = cssTextOf(file, src);
    const rules = chunks.flatMap(({ css, lineOffset }) =>
      parseCssRules(css).map((r) => ({ ...r, line: r.line + lineOffset })),
    );
    for (const rule of rules) {
      if (!/outline\s*:\s*(none|0)\b/i.test(rule.decls)) continue;
      const paired = isPaired(rule, rules);
      sites.push({
        rule: "focus-suppression",
        file: rel(file),
        line: rule.line,
        selector: rule.selector,
        paired,
        key: `${rel(file)}::focus-suppression::${rule.selector}`,
      });
    }
  }
  return { sites, deprecatedCount };
}

/* ------------------------------------------------------------------ */
/* JSX tag scanning (brace-aware; comments stripped, lines kept)       */
/* ------------------------------------------------------------------ */
