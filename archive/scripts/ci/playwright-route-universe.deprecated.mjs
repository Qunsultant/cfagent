// @deprecated superseded-by: scripts/ci/selection/playwright-route-universe.mjs (#8758 slice 3)
// Playwright route universe (#8168, #3837).
//
// ONE catalogue/register generates the whole route universe: the route
// source named in config/quality-gates.json `ci.playwright.routeSource`
// (nav-config routes). Every route is dispositioned by its catalogue
// state — template / hub / shell / exception — with the catalogue's
// named reason and the config profile's owner (exceptions carry their
// own named reason/owner in config). No route list is hand-maintained
// here and no count is pinned: add a route to the catalogue with a
// disposition and it enters nightly automatically; a route without a
// disposition fails generation instead of silently dropping out.
//
// Selection modes, workers, shards, waits, timeouts, screenshot
// threshold, server mode, URL overrides, exceptions and the duration
// budget all live in the same one CI config home
// (config/quality-gates.json `ci.playwright`). Consumers: the e2e spec,
// scripts/ci/select-playwright-routes.mjs (CI), and the behaviour tests.
// Playwright is advisory, separate from the blocking screener tests.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

// No import.meta here: Playwright transpiles the e2e spec to CommonJS
// and loads this module through require(), where import.meta is a
// SyntaxError and the whole shard dies at load ("No tests found",
// #8168 shard-1 fast fail). Under CommonJS __dirname anchors the root
// to this script (scripts/ci -> repo root) regardless of cwd; under
// ESM __dirname is undefined, so the root is found by walking up
// from the working directory to config/quality-gates.json.
// Callers may always pass an explicit root.
function findRepoRoot(start) {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "config/quality-gates.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}
export const REPO_ROOT =
  typeof __dirname !== "undefined"
    ? resolve(join(__dirname, "..", ".."))
    : findRepoRoot(process.cwd());

export function loadCiConfig(root = REPO_ROOT) {
  return JSON.parse(readFileSync(join(root, "config/quality-gates.json"), "utf8"));
}

export function loadPlaywrightConfig(root = REPO_ROOT) {
  const cfg = loadCiConfig(root)?.ci?.playwright;
  if (!cfg) throw new Error("config/quality-gates.json: ci.playwright missing");
  return cfg;
}

function overrideUrl(cfg, id) {
  const o = cfg.urlOverrides?.[id];
  if (!o) return null;
  return typeof o === "string" ? o : o.url;
}

/**
 * Generate the dispositioned route universe from the one catalogue.
 * Throws on any undispositioned route, unknown state, missing
 * reason/owner, duplicate id, unknown smoke/override/exclusion id, or
 * an exclusion without named reason+owner (explicit exclusions only).
 */
export function routeUniverse(root = REPO_ROOT, cfg = loadPlaywrightConfig(root)) {
  const catalogue = JSON.parse(readFileSync(join(root, cfg.routeSource), "utf8"));
  const routes = catalogue[cfg.routeSourceKey];
  if (!Array.isArray(routes) || routes.length === 0) {
    throw new Error(`${cfg.routeSource}: ${cfg.routeSourceKey} must be a non-empty array`);
  }
  const exclusions = new Map();
  for (const ex of cfg.explicitExclusions ?? []) {
    if (!ex?.id || !ex?.reason || !ex?.owner) {
      throw new Error("ci.playwright.explicitExclusions: every exclusion needs id, reason and owner");
    }
    exclusions.set(ex.id, ex);
  }
  const seen = new Set();
  const universe = routes.map((r) => {
    if (!r.id || seen.has(r.id)) throw new Error(`route catalogue: missing/duplicate id "${r.id}"`);
    seen.add(r.id);
    const state = r.surface;
    if (!cfg.states.includes(state) || !cfg.profiles[state]) {
      throw new Error(`route "${r.id}": undispositioned state "${state}" (expected ${cfg.states.join("/")})`);
    }
    const exception = cfg.exceptions?.[r.id];
    const reason = exception?.reason ?? r.surfaceReason;
    const owner = exception?.owner ?? cfg.profiles[state].owner;
    if (!reason) throw new Error(`route "${r.id}": no named disposition reason`);
    if (!owner) throw new Error(`route "${r.id}": no named disposition owner`);
    const url = overrideUrl(cfg, r.id) ?? (r.url?.startsWith("/") ? r.url : `/${r.url}`);
    if (!r.url && !overrideUrl(cfg, r.id)) throw new Error(`route "${r.id}": no URL`);
    const exclusion = exclusions.get(r.id);
    return {
      id: r.id,
      url,
      state,
      profile: state,
      reason,
      owner,
      surfaceFile: r.surfaceFile ?? null,
      wave: r.surfaceWave ?? null,
      category: r.category ?? null,
      capture: cfg.profiles[state].capture && !exclusion,
      checks: cfg.profiles[state].checks,
      excluded: Boolean(exclusion),
      exclusionReason: exclusion?.reason ?? null,
      exclusionOwner: exclusion?.owner ?? null,
    };
  });
  for (const id of cfg.smokeRouteIds ?? []) {
    if (!seen.has(id)) throw new Error(`ci.playwright.smokeRouteIds: unknown route "${id}"`);
  }
  for (const id of Object.keys(cfg.urlOverrides ?? {})) {
    if (!seen.has(id)) throw new Error(`ci.playwright.urlOverrides: unknown route "${id}"`);
  }
  for (const id of Object.keys(cfg.exceptions ?? {})) {
    if (!seen.has(id)) throw new Error(`ci.playwright.exceptions: unknown route "${id}"`);
  }
  for (const id of exclusions.keys()) {
    if (!seen.has(id)) throw new Error(`ci.playwright.explicitExclusions: unknown route "${id}"`);
  }
  return universe.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const matchesAny = (patterns, path) => (patterns ?? []).some((p) => new RegExp(p).test(path));

/** Routes related to a changed path: its surface file, or a file under
 * the surface file's directory when that directory is specific enough
 * (depth >= config relatedDirectoryMinDepth; src/client root panels
 * would otherwise relate to every route). */
export function relatedRoutes(changedPaths, universe, cfg) {
  const related = new Set();
  for (const path of changedPaths) {
    for (const route of universe) {
      if (!route.surfaceFile) continue;
      if (path === route.surfaceFile) related.add(route.id);
      else {
        const dir = dirname(route.surfaceFile);
        if (dir.split("/").length >= cfg.relatedDirectoryMinDepth && path.startsWith(`${dir}/`)) {
          related.add(route.id);
        }
      }
    }
  }
  return [...related].sort();
}

/**
 * Mode selection. Nightly/dispatch: all configured routes (every
 * disposition, explicit exclusions recorded not captured). PR/merge
 * group: related routes only, plus the shared/global critical smoke
 * set — a global/shared change selects smoke, never the whole universe.
 */
export function selectRoutes({ event, changedPaths = [], universe, cfg }) {
  const mode = cfg.modes[event]?.selection ?? "related+smoke";
  const all = universe.map((r) => r.id);
  if (mode === "all") {
    return { mode, needed: true, routes: all, related: [], smoke: [], reason: `${event}: all configured routes` };
  }
  const needed = changedPaths.some((p) => matchesAny(cfg.neededPathPatterns, p));
  if (!needed) {
    return { mode, needed: false, routes: [], related: [], smoke: [], reason: "no Playwright-relevant path changed" };
  }
  const related = relatedRoutes(changedPaths, universe, cfg);
  const global = changedPaths.some((p) => matchesAny(cfg.globalPathPatterns, p));
  const smoke = [...(cfg.smokeRouteIds ?? [])].sort();
  const routes = [...new Set([...related, ...smoke])].sort();
  return {
    mode,
    needed: true,
    routes,
    related,
    smoke,
    reason: global
      ? "shared/global change: related routes + critical smoke"
      : "related routes + critical smoke",
  };
}

/** Parallelism plan: shards from config routesPerShard/maxShards. */
export function shardPlan(selectedCount, cfg) {
  const count = Math.max(1, Math.min(cfg.maxShards, Math.ceil(selectedCount / cfg.routesPerShard)));
  return { count, shards: Array.from({ length: count }, (_, i) => i + 1) };
}

/** Deterministic round-robin partition; union of shards = selection. */
export function partition(ids, shardIndex, shardCount) {
  return ids.filter((_, i) => i % shardCount === shardIndex - 1);
}

/**
 * Duration budget, measured against config: worst case every route
 * burns its full test timeout, spread over shards x workers, plus the
 * configured job overhead (checkout/install/server). Must stay inside
 * both the shard budget and the job timeout — that is what prevents
 * the 30m job-timeout cancellation; fail-fast (maxFailures) stops a
 * broken run early instead of burning the budget.
 */
export function durationBudget({ selectedCount, cfg, jobTimeoutMinutes }) {
  const { count } = shardPlan(selectedCount, cfg);
  const routesPerWorker = Math.ceil(Math.ceil(selectedCount / count) / cfg.workers);
  const worstCaseShardMs = routesPerWorker * cfg.timeoutsMs.test;
  const worstCaseJobMs = worstCaseShardMs + cfg.durationBudget.overheadMs;
  return {
    shards: count,
    workers: cfg.workers,
    routesPerWorker,
    worstCaseShardMs,
    worstCaseJobMs,
    shardBudgetMs: cfg.durationBudget.shardBudgetMs,
    jobBudgetMs: jobTimeoutMinutes * 60_000,
    withinBudget:
      worstCaseShardMs <= cfg.durationBudget.shardBudgetMs &&
      worstCaseJobMs <= jobTimeoutMinutes * 60_000,
  };
}
