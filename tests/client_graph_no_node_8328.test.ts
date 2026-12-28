/**
 * Issue #8328 — regression invariant: the browser bundle must contain
 * no server-only module. Owner-reported blank page 2026-12-23:
 * `AsyncLocalStorage is not a constructor` at import time, because
 * client code value-imported the trading SERVER barrel, dragging
 * src/aspects/transactionAspect.ts (node:async_hooks, constructed at
 * module top level) into the client graph.
 *
 * This test walks the value-import graph from src/client/main.tsx
 * (type-only imports are erased and skipped, exactly as the bundler
 * sees them) and fails on any `node:` specifier or bare Node builtin.
 * Generated from the graph itself — no hand-maintained file list.
 *
 * Specifier extraction is a hand-written single-pass scanner with no
 * regular expressions at all: the previous nested-quantifier regex
 * was flagged by CodeQL as js/redos (high) on PR #8335. Every scan
 * below advances monotonically through the text, so extraction is
 * linear in the size of the file.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");

function aliasMap(): Map<string, string> {
  const raw = fs
    .readFileSync(path.join(ROOT, "tsconfig.json"), "utf8")
    .split("\n")
    .map((line) => {
      const comment = line.indexOf("//");
      return comment === -1 ? line : line.slice(0, comment);
    })
    .join("\n");
  const paths = JSON.parse(raw).compilerOptions?.paths ?? {};
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries<string[]>(paths)) {
    const target = value[0];
    map.set(key, target.startsWith("./") ? target.slice(2) : target);
  }
  return map;
}
const ALIASES = aliasMap();

// "@supra/<name>/<rest>" with a lowercase-alpha <name>, else null.
function supraSubpath(spec: string): { alias: string; rest: string } | null {
  const prefix = "@supra/";
  if (!spec.startsWith(prefix)) return null;
  const slash = spec.indexOf("/", prefix.length);
  if (slash <= prefix.length || slash === spec.length - 1) return null;
  for (let i = prefix.length; i < slash; i++) {
    if (spec[i] < "a" || spec[i] > "z") return null;
  }
  return { alias: spec.slice(0, slash), rest: spec.slice(slash + 1) };
}

function resolve(spec: string, importer: string): string | null {
  let candidates: string[] = [];
  if (spec.startsWith(".")) {
    candidates = [path.normalize(path.join(path.dirname(importer), spec))];
  } else if (ALIASES.has(spec)) {
    candidates = [path.join(ROOT, ALIASES.get(spec)!)];
  } else {
    const sub = supraSubpath(spec);
    if (sub && ALIASES.has(sub.alias)) {
      candidates = [
        path.join(ROOT, path.dirname(ALIASES.get(sub.alias)!), sub.rest),
      ];
    } else if (spec.startsWith("@/")) {
      candidates = [path.join(SRC, spec.slice(2))];
    } else {
      return null; // package import — not a repo module
    }
  }
  for (const c of candidates) {
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx"]) {
      if (fs.existsSync(c + ext) && fs.statSync(c + ext).isFile()) {
        return c + ext;
      }
    }
  }
  return null;
}

// Client import boundary is externalized config, never code: owner
// 2026-12-26 — allow AND block lists live in
// config/full-verification.json `clientImports`; adding/removing an
// entry there is the whole change, enforced on every run of this
// test (required `client-graph` step in the same config, consumed by
// scripts/supraops/verify/full-verification.mjs in SupraOps QA CI).
// Semantics: block wins over allow; any `@supra/*` specifier not
// allow-listed is denied by default (new capabilities included);
// patterns are exact, `prefix/*`, `prefix/**`, or `prefix*`, matched
// against the import specifier and the resolved repo-relative path
// (so relative imports cannot bypass the lists).
interface ClientImports {
  entry: string;
  allow: string[];
  block: string[];
}
function clientImports(): ClientImports {
  const cfg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "config/full-verification.json"), "utf8"),
  );
  const ci = cfg.clientImports;
  if (
    !ci ||
    typeof ci.entry !== "string" ||
    !Array.isArray(ci.allow) ||
    !Array.isArray(ci.block)
  ) {
    throw new Error(
      "CLIENT_IMPORTS_FAIL config/full-verification.json clientImports {entry,allow,block} missing",
    );
  }
  return ci;
}
function matchesPattern(pattern: string, value: string): boolean {
  if (pattern.endsWith("/**")) {
    const prefix = pattern.slice(0, -3);
    return value === prefix || value.startsWith(prefix + "/");
  }
  if (pattern.endsWith("/*")) {
    const prefix = pattern.slice(0, -2);
    if (!value.startsWith(prefix + "/")) return false;
    return !value.slice(prefix.length + 1).includes("/");
  }
  if (pattern.endsWith("*")) return value.startsWith(pattern.slice(0, -1));
  return pattern === value;
}
function importVerdict(
  ci: ClientImports,
  spec: string,
  resolvedRel: string | null,
): "allow" | "block" | "deny" {
  const values = resolvedRel ? [spec, resolvedRel] : [spec];
  if (ci.block.some((p) => values.some((v) => matchesPattern(p, v))))
    return "block";
  if (ci.allow.some((p) => values.some((v) => matchesPattern(p, v))))
    return "allow";
  return spec.startsWith("@supra/") ? "deny" : "allow";
}

const isSpace = (c: string): boolean =>
  c === " " ||
  c === "\t" ||
  c === "\n" ||
  c === "\r" ||
  c === "\v" ||
  c === "\f" ||
  c === "\u00a0" ||
  c === "\u1680" ||
  (c >= "\u2000" && c <= "\u200a") ||
  c === "\u2028" ||
  c === "\u2029" ||
  c === "\u202f" ||
  c === "\u205f" ||
  c === "\u3000" ||
  c === "\ufeff";
const isWord = (c: string): boolean =>
  (c >= "a" && c <= "z") ||
  (c >= "A" && c <= "Z") ||
  (c >= "0" && c <= "9") ||
  c === "_";
const isQuote = (c: string): boolean => c === '"' || c === "'";

function skipSpaces(text: string, i: number): number {
  while (i < text.length && isSpace(text[i])) i++;
  return i;
}

interface Quoted {
  spec: string;
  /** Index just past the closing quote (or end of text if unclosed). */
  end: number;
  closed: boolean;
}

// Read the quoted string starting at `at`. The specifier runs to the
// first quote character of either kind, matching the semantics of
// the regex this replaced.
function readQuoted(text: string, at: number): Quoted {
  let m = at + 1;
  while (m < text.length && !isQuote(text[m])) m++;
  if (m >= text.length) return { spec: "", end: m, closed: false };
  return { spec: text.slice(at + 1, m), end: m + 1, closed: true };
}

// Remove block comments. An unterminated block comment is left in
// place, exactly as the previous lazy-match replacement left it.
function stripBlockComments(text: string): string {
  const parts: string[] = [];
  let i = 0;
  for (;;) {
    const start = text.indexOf("/*", i);
    if (start === -1) break;
    const close = text.indexOf("*/", start + 2);
    if (close === -1) break;
    parts.push(text.slice(i, start));
    i = close + 2;
  }
  parts.push(text.slice(i));
  return parts.join("");
}

// If the text at `at` (the opening brace of a named-import clause)
// is an all-type named import — every entry `type <name>`, then
// `from "<spec>"` — return the index just past the specifier (and
// one optional semicolon). Such imports are erased by the bundler
// and create no runtime graph edge. Otherwise return null.
function parseAllTypeNamedImport(text: string, at: number): number | null {
  let i = at + 1;
  let entries = 0;
  for (;;) {
    i = skipSpaces(text, i);
    if (text[i] === "}" && entries > 0) {
      i++;
      break;
    }
    if (!text.startsWith("type", i) || !isSpace(text[i + 4])) return null;
    i = skipSpaces(text, i + 4);
    const wordStart = i;
    while (i < text.length && isWord(text[i])) i++;
    if (i === wordStart) return null;
    entries++;
    i = skipSpaces(text, i);
    if (text[i] === ",") {
      i++;
      continue;
    }
    if (text[i] === "}") {
      i++;
      break;
    }
    return null;
  }
  i = skipSpaces(text, i);
  if (!text.startsWith("from", i)) return null;
  const afterFrom = i + 4;
  if (
    afterFrom < text.length &&
    !isSpace(text[afterFrom]) &&
    !isQuote(text[afterFrom])
  ) {
    return null;
  }
  i = skipSpaces(text, afterFrom);
  if (!isQuote(text[i])) return null;
  const quoted = readQuoted(text, i);
  if (!quoted.closed || quoted.spec === "") return null;
  i = quoted.end;
  if (text[i] === ";") i++;
  return i;
}

// Value-import specifiers only: `import type` / `export type`,
// all-type named imports, and type queries `import("...").SomeType`
// are erased by the bundler and create no runtime graph edge.
// Dynamic `import("...")` counts. Single left-to-right pass; the
// index never moves backwards, so this is linear, with no regex
// backtracking surface for CodeQL js/redos.
function extractSpecifiers(source: string): string[] {
  const text = stripBlockComments(source);
  const specs: string[] = [];
  let i = 0;
  // True while only whitespace has been seen since the last newline:
  // import/export statements are only recognised at line start.
  let atLineStart = true;
  // True inside an import/export clause that has not yet reached
  // its specifier: only a `from "<spec>"` before any semicolon or
  // other quoted string completes the statement. Scanning continues
  // character by character in this state, so a dynamic import
  // inside the clause is still seen.
  let inStatement = false;
  while (i < text.length) {
    const c = text[i];
    if (c === "\n") {
      atLineStart = true;
      i++;
      continue;
    }
    if (isSpace(c)) {
      i++;
      continue;
    }
    const keyword = !atLineStart
      ? null
      : text.startsWith("import", i)
        ? "import"
        : text.startsWith("export", i)
          ? "export"
          : null;
    if (keyword && isSpace(text[i + keyword.length])) {
      const j = skipSpaces(text, i + keyword.length);
      // `import type ...` / `export type ...` are erased. Resume
      // scanning after the keyword so a dynamic import inside the
      // type expression is still seen, as before.
      if (text.startsWith("type", j) && isSpace(text[j + 4])) {
        i = j;
        atLineStart = false;
        inStatement = false;
        continue;
      }
      if (keyword === "import" && text[j] === "{") {
        const afterAllType = parseAllTypeNamedImport(text, j);
        if (afterAllType !== null) {
          // Erased statement: following code joins the line start,
          // matching the previous strip-then-scan behaviour.
          i = afterAllType;
          inStatement = false;
          continue;
        }
      }
      // Side-effect form: `import "<spec>"`.
      if (isQuote(text[j])) {
        const quoted = readQuoted(text, j);
        if (quoted.closed && quoted.spec !== "") specs.push(quoted.spec);
        i = quoted.end;
        atLineStart = false;
        inStatement = false;
        continue;
      }
      i = j;
      atLineStart = false;
      inStatement = true;
      continue;
    }
    if (inStatement) {
      if (c === ";" || isQuote(c)) {
        // Clause ended without a `from "<spec>"`: no specifier.
        inStatement = false;
        atLineStart = false;
        i++;
        continue;
      }
      if (text.startsWith("from", i)) {
        const p = skipSpaces(text, i + 4);
        if (isQuote(text[p])) {
          const quoted = readQuoted(text, p);
          if (quoted.closed && quoted.spec !== "") specs.push(quoted.spec);
          i = quoted.end;
          atLineStart = false;
          inStatement = false;
          continue;
        }
      }
    }
    // Dynamic import("..."), not preceded by a word character or
    // colon (so `ximport("...")` and `key:import("...")` do not
    // count, but `obj.import("...")` does, as before).
    if (
      text.startsWith("import", i) &&
      text[i + 6] === "(" &&
      (i === 0 || (!isWord(text[i - 1]) && text[i - 1] !== ":"))
    ) {
      const k = skipSpaces(text, i + 7);
      if (isQuote(text[k])) {
        const quoted = readQuoted(text, k);
        if (quoted.closed && quoted.spec !== "") {
          const paren = skipSpaces(text, quoted.end);
          if (text[paren] === ")") {
            const dot = skipSpaces(text, paren + 1);
            if (text[dot] === ".") {
              // Type query `import("...").SomeType` is erased.
              i = dot + 1;
              atLineStart = false;
              inStatement = false;
              continue;
            }
          }
          specs.push(quoted.spec);
          i = quoted.end;
          atLineStart = false;
          inStatement = false;
          continue;
        }
      }
      // Not a literal dynamic import; keep scanning inside it so a
      // nested import("...") is still found.
      i += 6;
      atLineStart = false;
      continue;
    }
    atLineStart = false;
    i++;
  }
  return specs;
}

describe("extractSpecifiers (#8328)", () => {
  it("captures value import, export-from, and dynamic specifiers", () => {
    expect(
      extractSpecifiers(
        [
          'import a from "./a";',
          'import "./side";',
          'export { b } from "./b";',
          'export * as ns from "./ns";',
          'const p = import("./dyn");',
          'import {\n  c,\n  d,\n} from "./multi";',
          'import { readFileSync } from "node:fs";',
        ].join("\n"),
      ),
    ).toEqual(["./a", "./side", "./b", "./ns", "./dyn", "./multi", "node:fs"]);
  });

  it("skips type-only edges but keeps mixed type/value imports", () => {
    expect(
      extractSpecifiers(
        [
          'import type { A } from "./a";',
          'export type { B } from "./b";',
          'import { type C, type D } from "./cd";',
          // All-type with trailing comma: the old strip regex
          // missed this form and counted it as a value edge.
          'import {\n  type F,\n  type G,\n} from "./fg";',
          'type T = import("./t").T;',
          'import { type E, f } from "./ef";',
        ].join("\n"),
      ),
    ).toEqual(["./ef"]);
  });
});

describe("clientImports allow/block config semantics", () => {
  const ci: ClientImports = {
    entry: "src/client/main.tsx",
    allow: ["@supra/res/client", "@supra/exp/*"],
    block: ["node:*", "@supra/sec", "@supra/sec/*", "@supra/exp/doors"],
  };
  it("block wins over allow; unlisted @supra/* denied; config-only change flips verdict", () => {
    expect(importVerdict(ci, "@supra/res/client", null)).toBe("allow");
    expect(importVerdict(ci, "@supra/exp/config", null)).toBe("allow");
    expect(importVerdict(ci, "@supra/exp/doors", null)).toBe("block");
    expect(importVerdict(ci, "@supra/sec", null)).toBe("block");
    expect(importVerdict(ci, "node:fs", null)).toBe("block");
    expect(importVerdict(ci, "@supra/newcap", null)).toBe("deny");
    expect(importVerdict(ci, "react", null)).toBe("allow");
    // Adding one config entry (no code change) allows the new capability.
    const edited = { ...ci, allow: [...ci.allow, "@supra/newcap"] };
    expect(importVerdict(edited, "@supra/newcap", null)).toBe("allow");
    // Relative imports are judged by resolved path too.
    const pathCi = { ...ci, block: [...ci.block, "src/server/**"] };
    expect(
      importVerdict(pathCi, "../server/routes", "src/server/routes.ts"),
    ).toBe("block");
  });
});

describe("client graph contains no server-only modules (#8328)", () => {
  it("every reachable import is allow-listed and none blocked, per config/full-verification.json clientImports", () => {
    const ci = clientImports();
    const start = path.join(ROOT, ci.entry);
    const parent = new Map<string, string | null>([[start, null]]);
    const queue = [start];
    const violations: string[] = [];
    while (queue.length) {
      const file = queue.shift()!;
      const specs = extractSpecifiers(fs.readFileSync(file, "utf8"));
      for (const spec of specs) {
        const resolved = resolve(spec, file);
        const resolvedRel = resolved
          ? path.relative(ROOT, resolved).split(path.sep).join("/")
          : null;
        const verdict = importVerdict(ci, spec, resolvedRel);
        if (verdict !== "allow") {
          const chain: string[] = [];
          let cur: string | null = file;
          while (cur) {
            chain.push(path.relative(ROOT, cur));
            cur = parent.get(cur) ?? null;
          }
          violations.push(
            `${verdict.toUpperCase()} ${chain.reverse().join(" -> ")} imports "${spec}" — fix: use the narrow client entry, or add/remove the entry in config/full-verification.json clientImports allow/block`,
          );
          continue;
        }
        if (resolved && !parent.has(resolved)) {
          parent.set(resolved, file);
          queue.push(resolved);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
