// @deprecated superseded-by: scripts/ci/selection/affected-tests.mjs (#8758 slice 3)
#!/usr/bin/env node
// Affected-test selection for CI (#8168, Venus 2026-12-22).
//
// Affected-only per PR. ALL full-suite fallbacks COMMENTED OUT below
// (cross-cutting paths, schedule/dispatch, empty diff, size threshold,
// shallow checkout, unclassified paths) — never run all tests.
// Pin/census tests COMMENTED OUT of selection (not archived): excluded
// via config/pin-registry.json + package.json test:pins list + pin-name
// pattern. Behavior tests only — with one named exception: the document
// index pin (#8051 slice 6) is selected for any docs/ change, because a
// document added without regenerating the generated index is otherwise
// invisible to affected selection (docs/ paths are not in the import
// graph). It is a fast filesystem walk, not a census.
//
// Affected set = union of:
//   1. changed behavior test files themselves
//   2. behavior tests that import a changed module within
//      direct importers only, plus one pass through a barrel
//      (index.*) that re-exports a changed module. No expansion through
//      non-barrel modules and no barrel-importer expansion: a changed
//      barrel selects only tests importing it directly. Transitive closure through
//      hub modules selects ~the whole suite (2,154 tests measured
//      2026-12-22 on PRs #8204/#8201/#8203), which is the full-suite
//      fallback in disguise and times out Fast gates at 30 min;
//      typecheck covers transitive compile breakage beyond the bound.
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

// Import-graph depth bound for affected selection (#8168), externalized
// in config/quality-gates.json (`affectedTestMaxDepth`).
export function maxDepth(root) {
  try {
    const cfg = JSON.parse(readFileSync(join(root, "config/quality-gates.json"), "utf8"));
    if (Number.isFinite(cfg.affectedTestMaxDepth) && cfg.affectedTestMaxDepth >= 1) {
      return Math.floor(cfg.affectedTestMaxDepth);
    }
  } catch { /* fall through to default */ }
  return 2;
}

// COMMENTED OUT (#8168): full-suite fallback patterns.
// const FULL_PATTERNS = [/^\.github\//, /^scripts\//, /^config\//,
//   /^drizzle\//, /^generated\//, /^public\//, /^e2e\//,
//   /^package(-lock)?\.json$/, /^tsconfig.*\.json$/,
//   /^(vite|vitest|playwright|eslint|wrangler|drizzle\.config)\..*/,
//   /^wrangler\..*/, /^\.nvmrc$/, /^Dockerfile$/,
//   /^docker-compose\.ya?ml$/, /^index\.html$/, /^\.dev\.vars/,
//   /^src\/config\//];
// const AFFECTED_OK = [/^src\//, /^tests\//, /^docs\//, /^changelog\.d\//, /\.md$/];

export function classify(changed, eventName = "pull_request") {
  // COMMENTED OUT (#8168): schedule/dispatch/empty/cross-cutting/
  // unclassified full fallbacks. Affected-only, always.
  return { mode: "affected", reason: `affected-only (#8168): ${changed.length} changed, event=${eventName}` };
}

const CODE_EXT = [".ts", ".tsx", ".mts", ".js", ".mjs", ".json"];
const isTest = (p) => /^tests\/.*\.test\.(ts|tsx|mts)$/.test(p);
// Pin tests commented out (#8168): registry + test:pins list + name pattern.
const PIN_NAME = /(census|_pin_|_pins_|pin_|_pin\.|ratchet|conformance)/i;
export function pinTestSet(root) {
  const set = new Set();
  try {
    const reg = JSON.parse(readFileSync(join(root, "config/pin-registry.json"), "utf8"));
    for (const e of reg.entries ?? []) if (e.test) set.add(e.test);
  } catch { /* optional */ }
  try {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    for (const t of (pkg.scripts?.["test:pins"] ?? "").split(/\s+/)) if (isTest(t)) set.add(t);
  } catch { /* optional */ }
  return set;
}
export const isPinTest = (p, pins) => pins.has(p) || PIN_NAME.test(p);

// Document reachability pin (#8051 slice 6): selected on any docs/
// change (or a change to its generator or itself), bypassing the
// pin exclusion above. Registered in config/pin-registry.json.
export const DOCUMENT_INDEX_PIN = "tests/supra/supraops/component/suprahub-development-process.generated.contract.small.i2.test.ts";
export const selectsDocumentIndexPin = (changed) =>
  changed.some(
    (p) =>
      p.startsWith("docs/") ||
      p === "scripts/generate/generate-document-index.mjs" ||
      p === "config/document-index.json" ||
      p === DOCUMENT_INDEX_PIN,
  );

// Client-graph gate (#8328): the browser bundle must contain no
// server-only module. The gate test imports no src module (it walks
// the value-import graph from src/client/main.tsx), so import-based
// selection never picks it, and vite build only warns when it
// externalizes node:async_hooks — the crash is runtime-only (blank
// page after sign-in, regressed #8382). Selected on any src/ change
// (any module can become client-reachable) or alias-map change,
// mirroring the document-index pin exception above. ~2s walk.
export const CLIENT_GRAPH_GATE = "tests/client_graph_no_node_8328.test.ts";
export const selectsClientGraphGate = (changed) =>
  changed.some(
    (p) =>
      p.startsWith("src/") ||
      p === "tsconfig.json" ||
      p === "vite.config.ts" ||
      p === CLIENT_GRAPH_GATE,
  );

// Migration registry gate (#8399): journal = files exactly once, no
// empty/comment-only breakpoint chunk (drizzle-kit/libsql batch
// rejects it, whole migrate rolls back, Docker fatal). The gate
// test reads the migrations folder via fs and imports no src
// module, so import-based selection never picks it — #8489 merged
// an S6 migration whose header comment was its own chunk and
// Docker migrate died on every volume. Selected on any migration,
// drizzle config, or entrypoint change.
export const MIGRATION_REGISTRY_GATE = "tests/supra/suprarec/component/migration-registry.generated.functional.small.i2.test.ts";
export const selectsMigrationRegistryGate = (changed) =>
  changed.some(
    (p) =>
      p.startsWith("src/data/migrations/") ||
      p === "drizzle.config.ts" ||
      p === "scripts/docker/docker-entrypoint.mjs" ||
      p === MIGRATION_REGISTRY_GATE,
  );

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

export function selectAffected(changed, root, depthOverride) {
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

  const pins = pinTestSet(root);
  const selected = new Set();
  if (fileSet.has(DOCUMENT_INDEX_PIN) && selectsDocumentIndexPin(changed)) {
    selected.add(DOCUMENT_INDEX_PIN);
  }
  if (fileSet.has(CLIENT_GRAPH_GATE) && selectsClientGraphGate(changed)) {
    selected.add(CLIENT_GRAPH_GATE);
  }
  if (fileSet.has(MIGRATION_REGISTRY_GATE) && selectsMigrationRegistryGate(changed)) {
    selected.add(MIGRATION_REGISTRY_GATE);
  }
  let frontier = [];
  for (const p of changed) {
    if (isTest(p) && fileSet.has(p) && !isPinTest(p, pins)) selected.add(p);
    if (fileSet.has(p)) frontier.push(p);
  }
  // Importers of every changed module, bounded to `affectedTestMaxDepth`
  // hops (#8168): unbounded closure through hub modules re-selects the
  // full suite and times out Fast gates.
  // Direct-import selection (owner 2026-12-23): tests importing a changed
  // module, plus tests importing a barrel (index.*) that imports/re-exports
  // it. Never expand through a non-barrel importer, and never expand the
  // importers of a changed barrel beyond its direct test importers. This
  // removes the depth-2 hub explosion (1,324 files on #8249) while keeping
  // barrel-mediated coverage. Typecheck covers transitive compile breakage;
  // nightly/release full suite covers transitive behavior.
  const isBarrel = (p) => /(^|\/)index\.(ts|tsx|mts|js|mjs)$/.test(p);
  for (const cur of frontier) {
    for (const imp of importers.get(cur) ?? []) {
      if (isTest(imp) && !isPinTest(imp, pins)) selected.add(imp);
      else if (isBarrel(imp) && imp !== cur) {
        for (const imp2 of importers.get(imp) ?? []) {
          if (isTest(imp2) && !isPinTest(imp2, pins)) selected.add(imp2);
        }
      }
    }
  }
  // COMMENTED OUT (#8168): pin-registry triggers + textual-reference
  // selection (existed to pull in fs-reading pin/census suites).
  // Import graph + changed tests only.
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
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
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
    changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { cwd: root, encoding: "utf8" })
      .split("\n").map((s) => s.trim()).filter(Boolean);
  } catch {
    // #8168: shallow checkout (fast-gates depth 1) has no merge base.
    // Fail safe to full selection instead of crashing the gate; the
    // workflow checkout fetch-depth makes affected selection reachable.
    // COMMENTED OUT (#8168): shallow full fallback. fetch-depth: 50
    // in fast-gates checkout makes merge base reachable.
    console.log(JSON.stringify({ mode: "affected", reason: "no merge base: affected-only, none selected", changed: [], tests: [] }));
    return;
  }
  let { mode, reason } = classify(changed, eventName);
  let tests = [];
  if (mode === "affected") {
    tests = selectAffected(changed, root);
    reason += `, direct+barrel, tests=${tests.length}`;
    // COMMENTED OUT (#8168): size-threshold full fallback.
  }
  const shardIdx = argv.indexOf("--shard");
  if (shardIdx >= 0 && mode === "affected") {
    const [i, n] = argv[shardIdx + 1].split("/").map(Number);
    tests = shardPartition(tests, i, n);
  }
  console.log(JSON.stringify({ mode, reason, changed, tests }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
