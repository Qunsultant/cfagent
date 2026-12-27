#!/usr/bin/env node
// @deprecated superseded-by: scripts/qa/wcag/wcag-audit.mjs (#8758 slice 5)
// DEPRECATED/ARCHIVED (#8758 slice 5/5): superseded by scripts/qa/wcag/wcag-audit.mjs. No bridge; do not import or run.
/**
 * WCAG 2.2 AA static audit for the client tree (#3830, S7 of #3695).
 *
 * Measures the app against docs/architecture/domains/UX/consistent-ux-standards-and-patterns.md
 * §2.1 (target size, focus appearance, live regions, accessible naming,
 * reduced motion) plus the token-contrast dimension, which is OWNED by
 * scripts/qa/token-contrast.mjs + tests/ux_token_contrast_drift.test.ts and is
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
 * Usage: node scripts/qa/wcag-audit.mjs [--json]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const CLIENT = join(ROOT, "src", "client");
const DEPRECATED_SUFFIX = ".deprecated.css"; // frozen files — counted separately, never gated

/** Rule ids. The gate test extracts this list and fails if it diverges. */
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

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

function lineOf(src, index) {
  return src.slice(0, index).split("\n").length;
}

function rel(path) {
  return path.slice(ROOT.length + 1);
}

/* ------------------------------------------------------------------ */
/* CSS rule parsing (used for focus-suppression + target size)         */
/* ------------------------------------------------------------------ */

/** Parse `selector { decls }` rules out of CSS text, recursing into
 *  @media blocks. Returns [{selector, decls, line}]. */
function parseCssRules(css, baseLine = 1) {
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
function cssTextOf(path, src) {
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

function baseSelector(selector) {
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

function hasFocusPseudo(selector) {
  return /:(focus|focus-visible|focus-within)\b/.test(selector);
}

function indicatorDecls(decls) {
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

function providesIndicator(decls) {
  const d = indicatorDecls(decls);
  return d.boxShadow || d.borderColor || d.background || d.outlineSet;
}

/** Two class names are related when they share a stem of at least two
 *  hyphen segments (`.ui-input-shell` / `.ui-input-bare` share
 *  `ui-input`; `.ui-modal` / `.ui-input` share only `ui` — not related). */
function relatedClass(a, b) {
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
function isPaired(rule, allRules) {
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

function auditFocus(files) {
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

function stripComments(src) {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

/** Extract opening tags: [{tag, attrs, index, line, selfClosing}]. */
function scanTags(src) {
  const clean = stripComments(src);
  const tags = [];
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
    let quote = null;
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

function attr(attrs, name) {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(\\{[^}]*\\}|"[^"]*"|'[^']*')`));
  return m ? m[1] : null;
}

function attrString(attrs, name) {
  const v = attr(attrs, name);
  if (!v) return null;
  if (v.startsWith('"') || v.startsWith("'")) return v.slice(1, -1);
  return v;
}

/** Inner content of a <button>…</button> (first close). Returns the
 *  raw inner source, for the naming classification. */
function buttonInner(src, tag) {
  if (tag.selfClosing) return "";
  const close = src.indexOf(`</${tag.tag}>`, tag.endIndex);
  if (close === -1) return "";
  return src.slice(tag.endIndex, close);
}

function hasVisibleText(inner) {
  const noTags = inner.replace(/<[^>]*>/g, " ");
  const noExprs = noTags.replace(/\{[^}]*\}/g, (m) => {
    // a string literal inside an expression is rendered text
    const lit = m.match(/"([^"]+)"|'([^']+)'/);
    return lit ? (lit[1] ?? lit[2]) : " ";
  });
  return noExprs.trim().length > 0;
}

function hasDynamicText(inner) {
  const noTags = inner.replace(/<[^>]*>/g, " ");
  // A bare identifier expression renders text at runtime
  // ({label}, {item.name}, {arr[i].text}, {count}) — but not a
  // component ({<Icon/>}), a conditional ({c && <X/>}), or a
  // ternary (whose string literals hasVisibleText already catches).
  return /\{[a-z_$][\w$.[\]'"]*(\([^)]*\))?\}/.test(noTags);
}

function auditJsx(files) {
  const findings = [];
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
  const positiveTabindex = [];
  const minusOneFiles = new Set();

  for (const file of files) {
    if (!file.endsWith(".tsx")) continue;
    const src = readFileSync(file, "utf8");
    const clean = stripComments(src);
    const tags = scanTags(clean);
    const f = rel(file);

    // label spans for the id+htmlFor / wrapping-label checks
    const htmlFors = new Set([...clean.matchAll(/htmlFor\s*=\s*"([^"]+)"/g)].map((m) => m[1]));
    const labelSpans = [];
    for (const t of tags) {
      if (t.tag !== "label") continue;
      const close = clean.indexOf("</label>", t.endIndex);
      if (close !== -1) labelSpans.push([t.index, close]);
    }
    const insideLabel = (index) => labelSpans.some(([a, b]) => index > a && index < b);
    // FieldShell spans: <FieldShell id=... label=...> wires its label
    // via htmlFor={id} (Field.tsx) — but only when the wrapped control
    // carries the SAME id. A FieldShell-wrapped control without a
    // matching id is genuinely unnamed (the htmlFor dangles: the
    // control auto-generates a different id). Match on the raw id
    // attribute value so dynamic ids (id={x}) resolve too.
    const fieldShellSpans = [];
    for (const t of tags) {
      if (t.tag !== "FieldShell") continue;
      const rawId = attr(t.attrs, "id");
      const hasLabel = /\blabel\s*=/.test(t.attrs);
      if (!rawId || !hasLabel) continue;
      const close = clean.indexOf("</FieldShell>", t.endIndex);
      if (close !== -1) fieldShellSpans.push({ id: rawId, start: t.index, end: close });
    }
    const insideNamedFieldShell = (index, rawId) => {
      if (!rawId) return false;
      return fieldShellSpans.some((s) => s.id === rawId && index > s.start && index < s.end);
    };

    for (const t of tags) {
      const attrs = t.attrs;
      // live regions (any element)
      const live = attrString(attrs, "aria-live");
      if (live === "polite") counts.livePolite += 1;
      else if (live === "assertive") counts.liveAssertive += 1;
      else if (live === "off") counts.liveOff += 1;
      const role = attrString(attrs, "role");
      if (role === "status") counts.roleStatus += 1;
      if (role === "alert") counts.roleAlert += 1;

      // tabindex
      const ti = attr(attrs, "tabIndex");
      if (ti) {
        const n = ti.replace(/[{}"']/g, "");
        if (/^[1-9]\d*$/.test(n)) {
          positiveTabindex.push({
            rule: "positive-tabindex",
            file: f,
            line: t.line,
            element: `<${t.tag}>`,
            key: `${f}::positive-tabindex::<${t.tag}>:${t.line}`,
          });
        } else if (n === "-1") {
          minusOneFiles.add(f);
        }
      }

      // keyboard-inoperable clickables. Exemptions (documented in the
      // audit): role="option" rows are listbox options driven by the
      // owning input's arrow keys via aria-activedescendant (they are
      // not tab stops by design); `*backdrop*` elements are dismiss
      // surfaces, not controls — the keyboard path is Escape (Modal /
      // Drawer handle it) or the owning trigger; a stopPropagation-only
      // onClick is event containment, not an action. A role="button"
      // tag is reported once, by the role check below.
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
              element: `<${t.tag} className=${attrString(attrs, "className") ?? "?"}>`,
              missing: [!hasRole && "role", !hasTab && "tabIndex", !hasKey && "onKeyDown"]
                .filter(Boolean)
                .join(", "),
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
            element: `<${t.tag} role="button" className=${attrString(attrs, "className") ?? "?"}>`,
            missing: [!hasTab && "tabIndex", !hasKey && "onKeyDown"].filter(Boolean).join(", "),
            key: `${f}::keyboard-inoperable-clickable::role=button ${attrString(attrs, "className") ?? ""}`,
          });
        }
      }

      // accessible naming — native controls AND the ui primitives
      // (Button, TextInput, Select, Checkbox, FileInput), which is
      // what call sites actually render. A spread ({...rest}) means
      // the name comes from the caller — the primitive definitions
      // themselves are skipped that way, not flagged.
      const hasAriaName = /\baria-label\s*=/.test(attrs) || /\baria-labelledby\s*=/.test(attrs);
      const hasTitleOnly = !hasAriaName && /\btitle\s*=/.test(attrs);
      const hasSpread = /\{\.\.\./.test(attrs);
      const isComponent = ["TextInput", "Select", "Checkbox", "FileInput"].includes(t.tag);
      const hasLabelProp = /\blabel\s*=/.test(attrs);
      const pushUnnamed = (rule, element) => {
        findings.push({
          rule,
          file: f,
          line: t.line,
          element,
          namedBy: hasTitleOnly ? "title-only" : "none",
          key: `${f}::${rule}::${element}`,
        });
      };
      const idNamed = () => {
        const rawId = attr(attrs, "id");
        const id = attrString(attrs, "id");
        return (
          (id && htmlFors.has(id)) || insideLabel(t.index) || insideNamedFieldShell(t.index, rawId)
        );
      };
      if (t.tag === "button" || t.tag === "Button") {
        counts.buttons += 1;
        if (hasSpread) {
          /* name from caller */
        } else {
          const inner = buttonInner(clean, t);
          const named =
            hasAriaName ||
            hasVisibleText(inner) ||
            hasDynamicText(inner) ||
            (attrString(attrs, "type") === "submit" && attrString(attrs, "value"));
          if (!named)
            pushUnnamed(
              "unnamed-button",
              `<${t.tag} className=${attrString(attrs, "className") ?? "?"}>${hasTitleOnly ? ` title=${attrString(attrs, "title")}` : ""}>`,
            );
        }
      }
      if (
        t.tag === "input" ||
        t.tag === "TextInput" ||
        t.tag === "Checkbox" ||
        t.tag === "FileInput"
      ) {
        const type = attrString(attrs, "type");
        if (type === "hidden") {
          /* exempt, not counted */
        } else {
          counts.inputs += 1;
          if (hasSpread) {
            /* name from caller */
          } else {
            const named =
              hasAriaName ||
              (isComponent && hasLabelProp) ||
              idNamed() ||
              ((type === "submit" || type === "button" || type === "reset") &&
                attrString(attrs, "value"));
            if (!named)
              pushUnnamed(
                "unnamed-input",
                `<${t.tag} type=${type ?? "?"} className=${attrString(attrs, "className") ?? "?"}>${hasTitleOnly ? ` title=${attrString(attrs, "title")}` : ""}>`,
              );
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
            element: `<img src=${attrString(attrs, "src") ?? "?"}>`,
            key: `${f}::img-missing-alt::<img ${attrString(attrs, "src") ?? ""}>`,
          });
        }
      }
    }
  }
  return { findings, counts, positiveTabindex, minusOneFiles: [...minusOneFiles].sort() };
}

/* ------------------------------------------------------------------ */
/* Reduced motion + target size (primitives.css)                       */
/* ------------------------------------------------------------------ */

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
