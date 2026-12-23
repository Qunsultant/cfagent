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
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");

function aliasMap(): Map<string, string> {
  const raw = fs
    .readFileSync(path.join(ROOT, "tsconfig.json"), "utf8")
    .replace(/\/\/.*$/gm, "");
  const paths = JSON.parse(raw).compilerOptions?.paths ?? {};
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries<string[]>(paths)) {
    map.set(key, value[0].replace(/^\.\//, ""));
  }
  return map;
}
const ALIASES = aliasMap();

function resolve(spec: string, importer: string): string | null {
  let candidates: string[] = [];
  if (spec.startsWith(".")) {
    candidates = [path.normalize(path.join(path.dirname(importer), spec))];
  } else if (ALIASES.has(spec)) {
    candidates = [path.join(ROOT, ALIASES.get(spec)!)];
  } else {
    const m = spec.match(/^(@supra\/[a-z]+)\/(.+)$/);
    if (m && ALIASES.has(m[1])) {
      candidates = [
        path.join(ROOT, path.dirname(ALIASES.get(m[1])!), m[2]),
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

const NODE_BUILTINS = new Set([
  "async_hooks", "fs", "path", "crypto", "os", "net", "tls", "http",
  "https", "stream", "util", "events", "buffer", "child_process",
  "worker_threads", "perf_hooks", "dns", "zlib", "readline",
]);

// Value imports only: `import type` / `export type` are erased by the
// bundler and create no runtime graph edge.
const SPECIFIER_RE =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\s)(?:[^'";]*?from\s*)?["']([^"']+)["']|(?<![:\w])import\(\s*["']([^"']+)["']/g;

describe("client graph contains no server-only modules (#8328)", () => {
  it("no node: specifier is reachable by value imports from src/client/main.tsx", () => {
    const start = path.join(SRC, "client/main.tsx");
    const parent = new Map<string, string | null>([[start, null]]);
    const queue = [start];
    const violations: string[] = [];
    while (queue.length) {
      const file = queue.shift()!;
      const text = fs
        .readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        // Type queries `import("...").SomeType` are erased, not graph edges.
        .replace(/import\(\s*["'][^"']+["']\s*\)\s*\./g, "")
        // All-type named imports `import { type X } from ...` are erased.
        .replace(/import\s*\{(?:\s*type\s+\w+\s*,?)+\}\s*from\s*["'][^"']+["'];?/g, "");
      SPECIFIER_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = SPECIFIER_RE.exec(text)) !== null) {
        const spec = m[1] ?? m[2];
        if (!spec) continue;
        if (spec.startsWith("node:") || NODE_BUILTINS.has(spec)) {
          const chain: string[] = [];
          let cur: string | null = file;
          while (cur) {
            chain.push(path.relative(ROOT, cur));
            cur = parent.get(cur) ?? null;
          }
          violations.push(
            `${chain.reverse().join(" -> ")} imports "${spec}"`,
          );
          continue;
        }
        const resolved = resolve(spec, file);
        if (resolved && !parent.has(resolved)) {
          parent.set(resolved, file);
          queue.push(resolved);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
