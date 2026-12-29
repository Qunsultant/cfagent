import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * WCAG 2.2 AA regression gate (#3830, S7 of #3695).
 *
 * The audit (`node scripts/qa/wcag/wcag-audit.mjs`, report in
 * docs/plans/UX/baseline/wcag-3830-audit.md) recorded the baseline in
 * tests/wcag_baseline_3830.json: 127 findings on main 39faa3d. This gate
 * fails on NEW violations against that baseline — never on the recorded
 * baseline itself. Fixing a finding removes it from the baseline in the
 * fixing PR (the ratchet pattern, same as the inline-style and
 * token-contrast baselines).
 *
 * The scan mirrors scripts/qa/wcag/wcag-audit.mjs — the same pattern the
 * contrast test uses with token-contrast.mjs: the suite reimplements
 * rather than shells out (no test in this repo spawns a process).
 * Mirror drift between test and script is itself pinned: the rule list
 * is extracted from the script and any divergence fails here loudly.
 *
 * Contrast (token pairs) is NOT re-audited here: it is owned by
 * tests/supra/supraops/component/ux-token-contrast-drift.generated.contract.small.i2.test.ts. This gate cross-checks that
 * the drift test still exists and still asserts the recorded 75 pairs,
 * so the WCAG baseline cannot silently drift from its enforcer.
 */

const ROOT = join(__dirname, "..");
const CLIENT = join(ROOT, "src", "client");
const AUDIT_SCRIPT = join(ROOT, "scripts", "qa", "wcag", "wcag-audit.mjs");
const BASELINE_PATH = join(ROOT, "tests", "wcag_baseline_3830.json");
const DRIFT_TEST = join(
  ROOT,
  "tests",
  "supra",
  "supraops",
  "component",
  "ux-token-contrast-drift.generated.contract.small.i2.test.ts",
);
const DEPRECATED_SUFFIX = ".deprecated.css";

interface Baseline {
  generated: string;
  main: string;
  inventory: Record<string, number>;
  chatStream: { chatAriaLive: number; chatTabAriaLive: number; chatRole: number };
  contrast: { owner: string; pairs: number; failAa: number; manualReview: string[] };
  counts: Record<string, unknown>;
  findings: Array<{ rule: string; key: string; severity?: string; source?: string }>;
  focusSites: Array<{ file: string; line: number; selector: string; paired: boolean }>;
}

const baseline: Baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
const baselineKeys = new Set(baseline.findings.map((f) => f.key));

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

function lineOf(src: string, index: number): number {
  return src.slice(0, index).split("\n").length;
}

function rel(path: string): string {
  return path.slice(ROOT.length + 1);
}

/* ------------------------------------------------------------------ */
/* CSS rule parsing — mirrors scripts/qa/wcag/wcag-audit.mjs                   */
/* ------------------------------------------------------------------ */

interface CssRule {
  selector: string;
  decls: string;
  line: number;
}

function parseCssRules(css: string, baseLine = 1): CssRule[] {
  const rules: CssRule[] = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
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
    if (selector.startsWith("@media")) {
      rules.push(...parseCssRules(body, line));
    } else if (selector && !selector.startsWith("@")) {
      rules.push({ selector, decls: body, line });
    }
    i = j + 1;
  }
  return rules;
}

function cssTextOf(path: string, src: string): Array<{ css: string; lineOffset: number }> {
  if (path.endsWith(".css")) return [{ css: src, lineOffset: 0 }];
  if (path.endsWith(".ts")) {
    const chunks: Array<{ css: string; lineOffset: number }> = [];
    const re = /`([^`]*\{[^`]*)`/gs;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      chunks.push({ css: m[1], lineOffset: lineOf(src, m.index) - 1 });
    }
    return chunks;
  }
  return [];
}

function baseSelector(selector: string): string {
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

function hasFocusPseudo(selector: string): boolean {
  return /:(focus|focus-visible|focus-within)\b/.test(selector);
}

function providesIndicator(decls: string): boolean {
  const has = (prop: string) => new RegExp(`${prop}\\s*:`, "i").test(decls);
  const outlineNone = /outline\s*:\s*(none|0)\b/i.test(decls);
  const bg = decls.match(/background\s*:\s*([^;]+);/i);
  const bgReal = bg && !/transparent|none/i.test(bg[1]);
  return (
    (has("box-shadow") && !/box-shadow\s*:\s*none/i.test(decls)) ||
    has("border-color") ||
    !!bgReal ||
    (has("outline") && !outlineNone)
  );
}

function relatedClass(a: string, b: string): boolean {
  const sa = a.replace(/^\./, "").split("-");
  const sb = b.replace(/^\./, "").split("-");
  let shared = 0;
  while (shared < sa.length && shared < sb.length && sa[shared] === sb[shared]) shared += 1;
  return shared >= 2 && a !== b;
}

function isPaired(rule: CssRule, allRules: CssRule[]): boolean {
  const focusPseudo = hasFocusPseudo(rule.selector);
  if (focusPseudo && providesIndicator(rule.decls)) return true;
  if (focusPseudo) return false;
  const base = baseSelector(rule.selector);
  for (const other of allRules) {
    if (!hasFocusPseudo(other.selector) || !providesIndicator(other.decls)) continue;
    const otherBase = baseSelector(other.selector);
    if (otherBase === base) return true;
    if (/:focus-within\b/.test(other.selector) && relatedClass(otherBase, base)) return true;
  }
  return false;
}

interface FocusSite {
  file: string;
  line: number;
  selector: string;
  paired: boolean;
  key: string;
}

function auditFocus(files: string[]): { sites: FocusSite[]; deprecatedCount: number } {
  const sites: FocusSite[] = [];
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
/* JSX tag scanning — mirrors scripts/qa/wcag/wcag-audit.mjs                   */
/* ------------------------------------------------------------------ */

function stripComments(src: string): string {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

interface Tag {
  tag: string;
  attrs: string;
  index: number;
  line: number;
  selfClosing: boolean;
  endIndex: number;
}

function scanTags(src: string): Tag[] {
  const clean = stripComments(src);
  const tags: Tag[] = [];
  let i = 0;
  while (i < clean.length) {
    const lt = clean.indexOf("<", i);
    if (lt === -1) break;
    const m = clean.slice(lt).match(/^<([A-Za-z][\w.]*)/);
    if (!m) {
      i = lt + 1;
      continue;
    }
    const tag = m[1];
    let j = lt + m[0].length;
    let depth = 0;
    let quote: string | null = null;
    let selfClosing = false;
    let end = -1;
    for (; j < clean.length; j += 1) {
      const c = clean[j];
      if (quote) {
        if (c === quote && clean[j - 1] !== "\\") quote = null;
        continue;
      }
      if (c === '"' || c === "'") quote = c;
      else if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      else if (c === ">" && depth === 0) {
        end = j;
        break;
      } else if (c === "/" && clean[j + 1] === ">" && depth === 0) {
        selfClosing = true;
        end = j + 1;
        break;
      }
    }
    if (end === -1) break;
    tags.push({
      tag,
      attrs: clean.slice(lt + m[0].length, selfClosing ? end - 1 : end),
      index: lt,
      line: lineOf(clean, lt),
      selfClosing,
      endIndex: end + 1,
    });
    i = end + 1;
  }
  return tags;
}

function attr(attrs: string, name: string): string | null {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(\\{[^}]*\\}|"[^"]*"|'[^']*')`));
  return m ? m[1] : null;
}

function attrString(attrs: string, name: string): string | null {
  const v = attr(attrs, name);
  if (!v) return null;
  if (v.startsWith('"') || v.startsWith("'")) return v.slice(1, -1);
  return v;
}

function buttonInner(src: string, tag: Tag): string {
  if (tag.selfClosing) return "";
  const close = src.indexOf(`</${tag.tag}>`, tag.endIndex);
  if (close === -1) return "";
  return src.slice(tag.endIndex, close);
}

function hasVisibleText(inner: string): boolean {
  const noTags = inner.replace(/<[^>]*>/g, " ");
  const noExprs = noTags.replace(/\{[^}]*\}/g, (m) => {
    const lit = m.match(/"([^"]+)"|'([^']+)'/);
    return lit ? (lit[1] ?? lit[2]) : " ";
  });
  return noExprs.trim().length > 0;
}

function hasDynamicText(inner: string): boolean {
  const noTags = inner.replace(/<[^>]*>/g, " ");
  return /\{[a-z_$][\w$.[\]'"]*(\([^)]*\))?\}/.test(noTags);
}

interface JsxFinding {
  rule: string;
  file: string;
  line: number;
  key: string;
}

interface JsxAudit {
  findings: JsxFinding[];
  counts: {
    buttons: number;
    inputs: number;
    selects: number;
    textareas: number;
    imgs: number;
    livePolite: number;
    liveAssertive: number;
    liveOff: number;
    roleStatus: number;
    roleAlert: number;
  };
  positiveTabindex: JsxFinding[];
  minusOneFiles: string[];
}

function auditJsx(files: string[]): JsxAudit {
  const findings: JsxFinding[] = [];
  const counts = {
    buttons: 0,
    inputs: 0,
    selects: 0,
    textareas: 0,
    imgs: 0,
    livePolite: 0,
    liveAssertive: 0,
    liveOff: 0,
    roleStatus: 0,
    roleAlert: 0,
  };
  const positiveTabindex: JsxFinding[] = [];
  const minusOneFiles = new Set<string>();

  for (const file of files) {
    if (!file.endsWith(".tsx")) continue;
    const src = readFileSync(file, "utf8");
    const clean = stripComments(src);
    const tags = scanTags(clean);
    const f = rel(file);

    const htmlFors = new Set([...clean.matchAll(/htmlFor\s*=\s*"([^"]+)"/g)].map((m) => m[1]));
    const labelSpans: Array<[number, number]> = [];
    for (const t of tags) {
      if (t.tag !== "label") continue;
      const close = clean.indexOf("</label>", t.endIndex);
      if (close !== -1) labelSpans.push([t.index, close]);
    }
    const insideLabel = (index: number) => labelSpans.some(([a, b]) => index > a && index < b);
    const fieldShellSpans: Array<{ id: string; start: number; end: number }> = [];
    for (const t of tags) {
      if (t.tag !== "FieldShell") continue;
      const rawId = attr(t.attrs, "id");
      const hasLabel = /\blabel\s*=/.test(t.attrs);
      if (!rawId || !hasLabel) continue;
      const close = clean.indexOf("</FieldShell>", t.endIndex);
      if (close !== -1) fieldShellSpans.push({ id: rawId, start: t.index, end: close });
    }
    const insideNamedFieldShell = (index: number, rawId: string | null) => {
      if (!rawId) return false;
      return fieldShellSpans.some((s) => s.id === rawId && index > s.start && index < s.end);
    };

    for (const t of tags) {
      const attrs = t.attrs;
      const live = attrString(attrs, "aria-live");
      if (live === "polite") counts.livePolite += 1;
      else if (live === "assertive") counts.liveAssertive += 1;
      else if (live === "off") counts.liveOff += 1;
      const role = attrString(attrs, "role");
      if (role === "status") counts.roleStatus += 1;
      if (role === "alert") counts.roleAlert += 1;

      const ti = attr(attrs, "tabIndex");
      if (ti) {
        const n = ti.replace(/[{}"']/g, "");
        if (/^[1-9]\d*$/.test(n)) {
          positiveTabindex.push({
            rule: "positive-tabindex",
            file: f,
            line: t.line,
            key: `${f}::positive-tabindex::<${t.tag}>:${t.line}`,
          });
        } else if (n === "-1") {
          minusOneFiles.add(f);
        }
      }

      const isOption = role === "option";
      const isBackdrop = /backdrop/i.test(attrString(attrs, "className") ?? "");
      const onClickRaw = attr(attrs, "onClick") ?? "";
      const isStopPropagationOnly =
        /^\{\s*(?:\(\s*e\s*\)|e)\s*=>\s*e\.stopPropagation\(\)\s*\}$/.test(onClickRaw);
      if (
        (["div", "span", "li", "td", "tr"].includes(t.tag) && /\bonClick\s*=/.test(attrs)) ||
        (t.tag === "a" && /\bonClick\s*=/.test(attrs) && !/\bhref\s*=/.test(attrs))
      ) {
        if (!isOption && !isBackdrop && !isStopPropagationOnly && role !== "button") {
          const hasRole = /\brole\s*=/.test(attrs);
          const hasTab = /\btabIndex\s*=/.test(attrs);
          const hasKey = /\bonKey(Down|Up|Press)\s*=/.test(attrs);
          if (!hasRole || !hasTab || !hasKey) {
            findings.push({
              rule: "keyboard-inoperable-clickable",
              file: f,
              line: t.line,
              key: `${f}::keyboard-inoperable-clickable::<${t.tag} ${attrString(attrs, "className") ?? ""}>`,
            });
          }
        }
      }
      if (role === "button") {
        const hasTab = /\btabIndex\s*=/.test(attrs);
        const hasKey = /\bonKey(Down|Up|Press)\s*=/.test(attrs);
        if (!hasTab || !hasKey) {
          findings.push({
            rule: "keyboard-inoperable-clickable",
            file: f,
            line: t.line,
            key: `${f}::keyboard-inoperable-clickable::role=button ${attrString(attrs, "className") ?? ""}`,
          });
        }
      }

      const hasAriaName = /\baria-label\s*=/.test(attrs) || /\baria-labelledby\s*=/.test(attrs);
      const hasTitleOnly = !hasAriaName && /\btitle\s*=/.test(attrs);
      const hasSpread = /\{\.\.\./.test(attrs);
      const isComponent = ["TextInput", "Select", "Checkbox", "FileInput"].includes(t.tag);
      const hasLabelProp = /\blabel\s*=/.test(attrs);
      const idNamed = () => {
        const rawId = attr(attrs, "id");
        const id = attrString(attrs, "id");
        return (
          (id && htmlFors.has(id)) || insideLabel(t.index) || insideNamedFieldShell(t.index, rawId)
        );
      };
      const pushUnnamed = (rule: string, element: string) => {
        findings.push({ rule, file: f, line: t.line, key: `${f}::${rule}::${element}` });
      };
      if (t.tag === "button" || t.tag === "Button") {
        counts.buttons += 1;
        if (!hasSpread) {
          const inner = buttonInner(clean, t);
          const named =
            hasAriaName ||
            hasVisibleText(inner) ||
            hasDynamicText(inner) ||
            (attrString(attrs, "type") === "submit" && attrString(attrs, "value"));
          if (!named) {
            pushUnnamed(
              "unnamed-button",
              `<${t.tag} className=${attrString(attrs, "className") ?? "?"}>${hasTitleOnly ? ` title=${attrString(attrs, "title")}` : ""}>`,
            );
          }
        }
      }
      if (
        t.tag === "input" ||
        t.tag === "TextInput" ||
        t.tag === "Checkbox" ||
        t.tag === "FileInput"
      ) {
        const type = attrString(attrs, "type");
        if (type !== "hidden") {
          counts.inputs += 1;
          if (!hasSpread) {
            const named =
              hasAriaName ||
              (isComponent && hasLabelProp) ||
              idNamed() ||
              ((type === "submit" || type === "button" || type === "reset") &&
                attrString(attrs, "value"));
            if (!named) {
              pushUnnamed(
                "unnamed-input",
                `<${t.tag} type=${type ?? "?"} className=${attrString(attrs, "className") ?? "?"}>${hasTitleOnly ? ` title=${attrString(attrs, "title")}` : ""}>`,
              );
            }
          }
        }
      }
      if (t.tag === "select" || t.tag === "Select") {
        counts.selects += 1;
        if (!hasSpread && !hasAriaName && !(isComponent && hasLabelProp) && !idNamed()) {
          pushUnnamed(
            "unnamed-select",
            `<${t.tag} className=${attrString(attrs, "className") ?? "?"}>`,
          );
        }
      }
      if (t.tag === "textarea") {
        counts.textareas += 1;
        if (!hasSpread && !hasAriaName && !idNamed()) {
          pushUnnamed(
            "unnamed-textarea",
            `<textarea className=${attrString(attrs, "className") ?? "?"}>`,
          );
        }
      }
      if (t.tag === "img") {
        counts.imgs += 1;
        if (!/\balt\s*=/.test(attrs)) {
          findings.push({
            rule: "img-missing-alt",
            file: f,
            line: t.line,
            key: `${f}::img-missing-alt::<img ${attrString(attrs, "src") ?? ""}>`,
          });
        }
      }
    }
  }
  return { findings, counts, positiveTabindex, minusOneFiles: [...minusOneFiles].sort() };
}

/* ------------------------------------------------------------------ */
/* Reduced motion + target size — mirrors scripts/qa/wcag/wcag-audit.mjs      */
/* ------------------------------------------------------------------ */

function auditPrimitives() {
  const css = readFileSync(join(CLIENT, "components", "ui", "primitives.css"), "utf8");
  const rmQueries = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)/g)];
  let skeletonStatic = false;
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
  }
  const rules = parseCssRules(css);
  const sizes: Record<string, number> = {};
  for (const r of rules) {
    const mh = r.decls.match(/min-height\s*:\s*(\d+)px/);
    if (!mh) continue;
    const px = parseInt(mh[1], 10);
    const uiBtn = /\.ui-btn\.size-(sm|md)/.exec(r.selector);
    if (uiBtn) sizes[`ui-btn-${uiBtn[1]}`] = px;
    const seg = /\.segmented-btn/.test(r.selector) ? /size-(sm|md|lg)/.exec(r.selector) : null;
    if (seg) sizes[`segmented-${seg[1]}`] = px;
    const pill = /\.pill-btn/.test(r.selector) ? /size-(sm|md)/.exec(r.selector) : null;
    if (pill) sizes[`pill-${pill[1]}`] = px;
  }
  const vals = Object.values(sizes);
  return {
    reducedMotionQueries: rmQueries.length,
    skeletonStatic,
    buttonMinHeights: sizes,
    minButtonMinHeightPx: vals.length ? Math.min(...vals) : null,
    maxButtonMinHeightPx: vals.length ? Math.max(...vals) : null,
  };
}

function inventory() {
  const nav = JSON.parse(
    readFileSync(join(ROOT, "src", "supra", "supraexp", "config", "nav-config.json"), "utf8"),
  );
  const register = JSON.parse(
    readFileSync(join(ROOT, "tests", "ux_shell_exceptions_3047.json"), "utf8"),
  );
  const states: Record<string, number> = {};
  for (const v of Object.values<{ state: string }>(register.template))
    states[v.state] = (states[v.state] || 0) + 1;
  return { routes: nav.routes.length, ...states };
}

/* ------------------------------------------------------------------ */
/* The gate                                                           */
/* ------------------------------------------------------------------ */

const files = walk(CLIENT);
const focus = auditFocus(files);
const jsx = auditJsx(files);
const prim = auditPrimitives();

const byRule = (rule: string) => jsx.findings.filter((f) => f.rule === rule);
const newKeys = (rule: string, computed: JsxFinding[] | FocusSite[]) =>
  computed
    .filter((f) => f.key && !baselineKeys.has(f.key))
    .map((f) => `${f.file}:${f.line} ${f.key}`);

describe("WCAG 2.2 AA gate (#3830; mirrors scripts/qa/wcag/wcag-audit.mjs)", () => {
  it("rule list is in sync with scripts/qa/wcag/wcag-audit.mjs", () => {
    const src = readFileSync(AUDIT_SCRIPT, "utf8");
    const block = src.match(/const RULES = \[([\s\S]*?)\];/);
    expect(
      block,
      "RULES block not found in scripts/qa/wcag/wcag-audit.mjs — the audit's shape changed; re-mirror it here",
    ).not.toBeNull();
    const scriptRules = [...block![1].matchAll(/"([a-z-]+)"/g)].map((m) => m[1]);
    expect(scriptRules).toEqual([
      "focus-suppression",
      "positive-tabindex",
      "tabindex-minus-one",
      "keyboard-inoperable-clickable",
      "unnamed-button",
      "unnamed-input",
      "unnamed-select",
      "unnamed-textarea",
      "img-missing-alt",
      "live-region",
      "reduced-motion",
      "target-size",
    ]);
  });

  it("baseline inventory matches the live route register", () => {
    const inv = inventory();
    expect(baseline.inventory.routes).toBe(inv.routes);
    for (const [state, count] of Object.entries(inv)) {
      if (state === "routes") continue;
      expect(baseline.inventory[state]).toBe(count);
    }
  });

  it("no new unpaired focus suppressions", () => {
    const unpaired = focus.sites.filter((s) => !s.paired);
    expect(unpaired.length).toBeLessThanOrEqual(baseline.counts.focusSuppressionUnpaired as number);
    expect(newKeys("focus-suppression", unpaired)).toEqual([]);
  });

  it("no positive tabindex anywhere", () => {
    expect(jsx.positiveTabindex).toEqual([]);
  });

  it("tabIndex={-1} sites are exactly the pinned focus-management set", () => {
    expect(jsx.minusOneFiles).toEqual(baseline.counts.tabindexMinusOneFiles);
  });

  it("no new keyboard-inoperable clickables", () => {
    const found = byRule("keyboard-inoperable-clickable");
    expect(found.length).toBeLessThanOrEqual(
      baseline.counts.keyboardInoperableClickables as number,
    );
    expect(newKeys("keyboard-inoperable-clickable", found)).toEqual([]);
  });

  it("no new unnamed buttons", () => {
    const found = byRule("unnamed-button");
    expect(found.length).toBeLessThanOrEqual(baseline.counts.unnamedButtons as number);
    expect(newKeys("unnamed-button", found)).toEqual([]);
  });

  it("no new unnamed inputs", () => {
    const found = byRule("unnamed-input");
    expect(found.length).toBeLessThanOrEqual(baseline.counts.unnamedInputs as number);
    expect(newKeys("unnamed-input", found)).toEqual([]);
  });

  it("no new unnamed selects", () => {
    const found = byRule("unnamed-select");
    expect(found.length).toBeLessThanOrEqual(baseline.counts.unnamedSelects as number);
    expect(newKeys("unnamed-select", found)).toEqual([]);
  });

  it("no new unnamed textareas", () => {
    const found = byRule("unnamed-textarea");
    expect(found.length).toBeLessThanOrEqual(baseline.counts.unnamedTextareas as number);
    expect(newKeys("unnamed-textarea", found)).toEqual([]);
  });

  it("no new images without alt", () => {
    const found = byRule("img-missing-alt");
    expect(found.length).toBeLessThanOrEqual(baseline.counts.imgsMissingAlt as number);
    expect(newKeys("img-missing-alt", found)).toEqual([]);
  });

  it("live regions do not regress", () => {
    expect(jsx.counts.livePolite).toBeGreaterThanOrEqual(baseline.counts.livePolite as number);
    expect(jsx.counts.roleStatus).toBeGreaterThanOrEqual(baseline.counts.roleStatus as number);
    expect(jsx.counts.roleAlert).toBeGreaterThanOrEqual(baseline.counts.roleAlert as number);
  });

  it("reduced-motion queries still present and skeleton still static", () => {
    expect(prim.reducedMotionQueries).toBeGreaterThanOrEqual(
      baseline.counts.reducedMotionQueries as number,
    );
    expect(prim.skeletonStatic).toBe(true);
  });

  it("primitive button min-heights do not shrink", () => {
    const baseSizes = baseline.counts.buttonMinHeights as Record<string, number>;
    for (const [family, px] of Object.entries(baseSizes)) {
      expect(
        prim.buttonMinHeights[family],
        `${family} min-height shrank below the ${px}px baseline — the 24px WCAG 2.5.8 minimum is at risk`,
      ).toBeGreaterThanOrEqual(px);
    }
    expect(prim.maxButtonMinHeightPx).toBeGreaterThanOrEqual(
      baseline.counts.maxButtonMinHeightPx as number,
    );
  });

  it("contrast baseline is recorded and enforced by the drift test", () => {
    expect(baseline.contrast.failAa).toBe(0);
    expect(baseline.contrast.pairs).toBe(75);
    const drift = readFileSync(DRIFT_TEST, "utf8");
    expect(drift).toContain("expect(results.length).toBe(75)");
    expect(drift).toContain("MANUAL_REVIEW_PAIRS");
    for (const pair of baseline.contrast.manualReview) {
      expect(drift).toContain(pair);
    }
  });

  it("positive pins: the known-good keyboard patterns still hold", () => {
    // LeftNavBar brand button: role + tabIndex 0 + Enter/Space + aria-label.
    const leftNav = readFileSync(join(CLIENT, "components", "LeftNavBar.tsx"), "utf8");
    const brand = leftNav.match(/role="button"[\s\S]{0,400}?aria-label=\{`?\$\{brandTitle\} home/);
    expect(brand, "LeftNavBar brand button lost its keyboard pattern").not.toBeNull();
    expect(brand![0]).toContain("tabIndex={0}");
    expect(brand![0]).toContain("onKeyDown");
    // Skip link is mounted in the shell.
    const chat = readFileSync(join(CLIENT, "Chat.tsx"), "utf8");
    expect(chat).toContain("<SkipLink");
    expect(chat).toContain('id="main-content" tabIndex={-1}');
    // The highest-traffic input — the chat composer — is named.
    const composer = readFileSync(join(CLIENT, "chat", "AgentChatTabContent.tsx"), "utf8");
    expect(composer).toContain('aria-label="Ask the agent"');
  });
});
