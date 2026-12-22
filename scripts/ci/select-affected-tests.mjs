#!/usr/bin/env node
// Affected-test selection for CI (owner directive 2026-12-14, SupraPod).
//
// Problem: every PR ran the full ~2,650-file vitest suite in 4 shards.
// Solution: run only the tests a diff can affect, with a fail-safe full
// fallback. No regression by construction:
//   - cross-cutting / config / unknown paths  -> FULL suite
//   - schedule (nightly on main) / dispatch   -> FULL suite
//   - selection too large                     -> FULL suite
//   - fast-gates (typecheck, build, pin/census suites) always run
//   - required check name/logic unchanged (test-and-verify aggregator)
//
// Affected set = union of:
//   1. changed test files themselves
//   2. tests that (transitively) import a changed src/tests module
//      (reverse import graph, relative + tsconfig path aliases)
//   3. tests whose source text references a changed path or its stem
//      (fs-reading census/pin suites vitest --related cannot see)
// This is a superset of `vitest related` for this repo: (3) covers the
// file-reading tests that import-graph-only selection misses.
//
// Usage:
//   node scripts/ci/select-affected-tests.mjs --classify
//       stdin: changed paths, one per line. stdout: JSON {mode, reason}
//   node scripts/ci/select-affected-tests.mjs --base <sha> [--shard i/n]
//       Computes changed paths via git diff <base>...HEAD, prints JSON
//       {mode, reason, changed, tests:[...]} (tests shard-partitioned).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";

export function fullThreshold(root) {
  try {
    const cfg = JSON.parse(readFileSync(join(root, "config/quality-gates.json"), "utf8"));
    if (Number.isFinite(cfg.affectedTestFullThreshold)) return cfg.affectedTestFullThreshold;
  } catch { /* fall through to default */ }
  return 600;
}

// Any changed path matching these forces the full suite: build/test
// config, CI itself, dependencies, runtime config, generated code,
// migrations, and anything outside src/tests/docs (unknown = full).
const FULL_PATTERNS = [
  /^\.github\//,
  /^scripts\//,
  /^config\//,
  /^drizzle\//,
  /^generated\//,
  /^public\//,
  /^e2e\//,
  /^package(-lock)?\.json$/,
  /^tsconfig.*\.json$/,
  /^(vite|vitest|playwright|eslint|wrangler|drizzle\.config)\..*/,
  /^wrangler\..*/,
  /^\.nvmrc$/,
  /^Dockerfile$/,
  /^docker-compose\.ya?ml$/,
  /^index\.html$/,
  /^\.dev\.vars/,
  /^src\/config\//, // environment/genesis config leaves are cross-cutting
];

const AFFECTED_OK = [/^src\//, /^tests\//, /^docs\//, /^changelog\.d\//, /\.md$/];

export function classify(changed, eventName = "pull_request") {
  if (eventName === "schedule" || eventName === "workflow_dispatch") {
    return { mode: "full", reason: `${eventName}: full suite on main` };
  }
  if (!changed.length) return { mode: "full", reason: "empty diff: fail-safe full" };
  for (const p of changed) {
    if (FULL_PATTERNS.some((re) => re.test(p))) {
      return { mode: "full", reason: `cross-cutting path: ${p}` };
    }
    if (!AFFECTED_OK.some((re) => re.test(p))) {
      return { mode: "full", reason: `unclassified path (fail-safe): ${p}` };
    }
  }
  return { mode: "affected", reason: "src/tests/docs diff: affected selection" };
}

const CODE_EXT = [".ts", ".tsx", ".mts", ".js", ".mjs", ".json"];
const isTest = (p) => /^tests\/.*\.test\.(ts|tsx|mts)$/.test(p);

function walk(dir, root, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    const abs = join(root, rel);
    if (statSync(abs).isDirectory()) walk(rel, root, out);
    else if (CODE_EXT.includes(extname(name))) out.push(rel);
  }
  return out;
}

function loadAliases(root) {
  const aliases = new Map();
  try {
    const ts = JSON.parse(readFileSync(join(root, "tsconfig.json"), "utf8"));
    for (const [key, targets] of Object.entries(ts.compilerOptions?.paths ?? {})) {
      if (targets?.[0]) aliases.set(key.replace(/\/\*$/, ""), targets[0].replace(/^\.\//, "").replace(/\/\*$/, ""));
    }
  } catch { /* aliases optional; textual refs still apply */ }
  return aliases;
}

function resolveImport(spec, fromFile, fileSet, aliases) {
  let base = null;
  if (spec.startsWith(".")) base = normalize(join(dirname(fromFile), spec));
  else {
    for (const [key, target] of aliases) {
      if (spec === key || spec.startsWith(`${key}/`)) {
        base = normalize(join(target, spec.slice(key.length)));
        break;
      }
    }
    if (!base) return null; // bare package import: not a repo module
  }
  const candidates = [
    base, ...CODE_EXT.map((e) => base + e),
    ...CODE_EXT.map((e) => `${base}/index${e}`),
    base.replace(/\.js$/, ".ts"), base.replace(/\.js$/, ".tsx"),
  ];
  return candidates.find((c) => fileSet.has(c)) ?? null;
}

const IMPORT_RE = /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)["']([^"']+)["']/g;

export function selectAffected(changed, root) {
  const files = [...walk("src", root), ...walk("tests", root)];
  const fileSet = new Set(files);
  const aliases = loadAliases(root);
  const texts = new Map(files.map((f) => [f, readFileSync(join(root, f), "utf8")]));

  // Reverse import graph: module -> direct importers.
  const importers = new Map();
  for (const f of files) {
    for (const m of texts.get(f).matchAll(IMPORT_RE)) {
      const target = resolveImport(m[1], f, fileSet, aliases);
      if (!target) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(f);
    }
  }

  const selected = new Set();
  const queue = [];
  for (const p of changed) {
    if (isTest(p) && fileSet.has(p)) selected.add(p);
    if (fileSet.has(p)) queue.push(p);
  }
  // Transitive importers of every changed module.
  const seen = new Set(queue);
  while (queue.length) {
    const cur = queue.shift();
    for (const imp of importers.get(cur) ?? []) {
      if (isTest(imp)) selected.add(imp);
      if (!seen.has(imp)) { seen.add(imp); queue.push(imp); }
    }
  }
  // Textual references (census/pin suites reading files via fs, and
  // importers of deleted/renamed modules absent from HEAD's graph).
  // Pin registry: changed path/value -> pin/census tests (SW-21).
  try {
    const reg = JSON.parse(readFileSync(join(root, "config/pin-registry.json"), "utf8"));
    for (const e of reg.entries ?? []) {
      if (!fileSet.has(e.test)) continue;
      if ((e.triggers ?? []).some((t) => changed.some((p) => p === t || p.startsWith(`${t.replace(/\/$/, "")}/`)))) selected.add(e.test);
    }
  } catch { /* registry optional; textual refs still apply */ }
  const needles = changed.flatMap((p) => {
    const stem = p.replace(/\.[^.]+$/, "");
    return [p, stem]; // no bare basename: common stems (index, config) over-select
  }).filter((n) => n && n.length >= 4);
  for (const f of files) {
    if (!isTest(f) || selected.has(f)) continue;
    const text = texts.get(f);
    if (needles.some((n) => text.includes(n))) selected.add(f);
  }
  return [...selected].sort();
}

// Pin impact preview (quality way suprahub-SW-21): which pin/census
// suites a diff triggers, via config/pin-registry.json changed-path
// triggers. Pure function of (changed, registry) so preflight can show
// the author exactly which pins will fire before push — first-attempt
// merge means no pin surprise in CI.
export function pinImpact(changed, root) {
  let reg;
  try {
    reg = JSON.parse(readFileSync(join(root, "config/pin-registry.json"), "utf8"));
  } catch { return []; }
  const hits = [];
  for (const e of reg.entries ?? []) {
    const matched = (e.triggers ?? []).filter((t) =>
      changed.some((p) => p === t || p.startsWith(`${t.replace(/\/$/, "")}/`)));
    if (matched.length) hits.push({ test: e.test, triggers: matched });
  }
  return hits.sort((a, b) => a.test.localeCompare(b.test));
}

export function shardPartition(tests, shard, count) {
  return tests.filter((_, i) => i % count === shard - 1);
}

function main(argv) {
  const root = process.cwd();
  const eventName = process.env.GITHUB_EVENT_NAME ?? "pull_request";
  if (argv.includes("--classify")) {
    const changed = readFileSync(0, "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
    console.log(JSON.stringify(classify(changed, eventName)));
    return;
  }
  const baseIdx = argv.indexOf("--base");
  const base = baseIdx >= 0 ? argv[baseIdx + 1] : null;
  if (!base) { console.error("usage: --classify | --base <sha> [--shard i/n]"); process.exit(2); }
  let changed;
  try {
    changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" })
      .split("\n").map((s) => s.trim()).filter(Boolean);
  } catch {
    // #8168: shallow checkout (fast-gates depth 1) has no merge base.
    // Fail safe to full selection instead of crashing the gate; the
    // workflow checkout fetch-depth makes affected selection reachable.
    console.log(JSON.stringify({ mode: "full", reason: "no merge base (shallow checkout): fail-safe full", changed: [], tests: [] }));
    return;
  }
  let { mode, reason } = classify(changed, eventName);
  let tests = [];
  if (mode === "affected") {
    tests = selectAffected(changed, root);
    const threshold = fullThreshold(root);
    if (tests.length > threshold) {
      mode = "full";
      reason = `affected set ${tests.length} > ${threshold}: full suite`;
      tests = [];
    }
  }
  const shardIdx = argv.indexOf("--shard");
  if (shardIdx >= 0 && mode === "affected") {
    const [i, n] = argv[shardIdx + 1].split("/").map(Number);
    tests = shardPartition(tests, i, n);
  }
  console.log(JSON.stringify({ mode, reason, changed, tests }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
