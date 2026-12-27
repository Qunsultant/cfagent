// Token-tier CSS helpers (#3833, #8758 slice 5): extracted from token-tiers-audit.mjs.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, "");
export function tierOf(prop) {
  if (prop.startsWith("--color-")) return "T2";
  if (/^--(card|table|input|button|chip|badge|dialog|tab|menu|toast|metric)-/.test(prop))
    return "T3";
  if (/^--(space|radius|font|shadow|transition|app|density)-/.test(prop)) return "T1";
  if (prop.startsWith("--brand-")) return "brand";
  return "other";
}

export function isBrandNetwork(prop) {
  return (
    prop.startsWith("--brand-") && !["--brand-bg", "--brand-border", "--brand-color"].includes(prop)
  );
}

export function isBrandAlias(prop) {
  return ["--brand-bg", "--brand-border", "--brand-color"].includes(prop);
}

export function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

export function lineOf(src, index) {
  return src.slice(0, index).split("\n").length;
}

/** Top-level CSS rules: { selector, body, line }. Recurses into @media. */
export function parseCssRules(css, baseLine = 1) {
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

export function rel(path) {
  return path.slice(ROOT.length + 1).replace(/\\/g, "/");
}
