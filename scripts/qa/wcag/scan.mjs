// WCAG JSX scan helpers (#3830, #8758 slice 5).
import { lineOf } from "./css.mjs";
export function stripComments(src) {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

/** Extract opening tags: [{tag, attrs, index, line, selfClosing}]. */
export function scanTags(src) {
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

export function attr(attrs, name) {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(\\{[^}]*\\}|"[^"]*"|'[^']*')`));
  return m ? m[1] : null;
}

export function attrString(attrs, name) {
  const v = attr(attrs, name);
  if (!v) return null;
  if (v.startsWith('"') || v.startsWith("'")) return v.slice(1, -1);
  return v;
}

/** Inner content of a <button>…</button> (first close). Returns the
 *  raw inner source, for the naming classification. */
export function buttonInner(src, tag) {
  if (tag.selfClosing) return "";
  const close = src.indexOf(`</${tag.tag}>`, tag.endIndex);
  if (close === -1) return "";
  return src.slice(tag.endIndex, close);
}

export function hasVisibleText(inner) {
  const noTags = inner.replace(/<[^>]*>/g, " ");
  const noExprs = noTags.replace(/\{[^}]*\}/g, (m) => {
    // a string literal inside an expression is rendered text
    const lit = m.match(/"([^"]+)"|'([^']+)'/);
    return lit ? (lit[1] ?? lit[2]) : " ";
  });
  return noExprs.trim().length > 0;
}

export function hasDynamicText(inner) {
  const noTags = inner.replace(/<[^>]*>/g, " ");
  // A bare identifier expression renders text at runtime
  // ({label}, {item.name}, {arr[i].text}, {count}) — but not a
  // component ({<Icon/>}), a conditional ({c && <X/>}), or a
  // ternary (whose string literals hasVisibleText already catches).
  return /\{[a-z_$][\w$.[\]'"]*(\([^)]*\))?\}/.test(noTags);
}
