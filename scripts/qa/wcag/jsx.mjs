// WCAG JSX audit (#3830, #8758 slice 5): extracted from wcag-audit.mjs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { rel, lineOf } from "./css.mjs";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, "");
const CLIENT = join(ROOT, "src", "client");
import {
  stripComments,
  scanTags,
  attr,
  attrString,
  buttonInner,
  hasVisibleText,
  hasDynamicText,
} from "./scan.mjs";
export function auditJsx(files) {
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
