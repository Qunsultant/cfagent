// Playwright route universe (#8168, #3837).
//
// ONE catalogue/register generates the whole route universe: the route
// source named in config/ci/quality-gates.json `ci.playwright.routeSource`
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
// (config/ci/quality-gates.json `ci.playwright`). Consumers: the e2e spec,
// scripts/ci/selection/playwright-routes.mjs (CI), and the behaviour tests.
// Playwright is advisory, separate from the blocking screener tests.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

// No import.meta here: Playwright transpiles the e2e spec to CommonJS
// and loads this module through require(), where import.meta is a
// SyntaxError and the whole shard dies at load ("No tests found",
// #8168 shard-1 fast fail). Under CommonJS __dirname anchors the root
// to this script (scripts/ci/selection -> repo root) regardless of cwd; under
// ESM __dirname is undefined, so the root is found by walking up
// from the working directory to config/ci/quality-gates.json.
// Callers may always pass an explicit root.
function findRepoRoot(start) {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "config/ci/quality-gates.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}
export const REPO_ROOT =
  typeof __dirname !== "undefined"
    ? resolve(join(__dirname, "..", "..", ".."))
    : findRepoRoot(process.cwd());

export function loadCiConfig(root = REPO_ROOT) {
  return JSON.parse(
    readFileSync(join(root, "config/ci/quality-gates.json"), "utf8"),
  );
}

export function loadPlaywrightConfig(root = REPO_ROOT) {
  const cfg = loadCiConfig(root)?.ci?.playwright;
  if (!cfg)
    throw new Error("config/ci/quality-gates.json: ci.playwright missing");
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
export function routeUniverse(
  root = REPO_ROOT,
  cfg = loadPlaywrightConfig(root),
) {
  const catalogue = JSON.parse(
    readFileSync(join(root, cfg.routeSource), "utf8"),
  );
  const routes = catalogue[cfg.routeSourceKey];
  if (!Array.isArray(routes) || routes.length === 0) {
    throw new Error(
      `${cfg.routeSource}: ${cfg.routeSourceKey} must be a non-empty array`,
    );
  }
  const exclusions = new Map();
  for (const ex of cfg.explicitExclusions ?? []) {
    if (!ex?.id || !ex?.reason || !ex?.owner) {
      throw new Error(
        "ci.playwright.explicitExclusions: every exclusion needs id, reason and owner",
      );
    }
    exclusions.set(ex.id, ex);
  }
  const seen = new Set();
  const universe = routes.map((r) => {
    if (!r.id || seen.has(r.id))
      throw new Error(`route catalogue: missing/duplicate id "${r.id}"`);
    seen.add(r.id);
    const state = r.surface;
    if (!cfg.states.includes(state) || !cfg.profiles[state]) {
      throw new Error(
        `route "${r.id}": undispositioned state "${state}" (expected ${cfg.states.join("/")})`,
      );
    }
    const exception = cfg.exceptions?.[r.id];
    const reason = exception?.reason ?? r.surfaceReason;
    const owner = exception?.owner ?? cfg.profiles[state].owner;
    if (!reason)
      throw new Error(`route "${r.id}": no named disposition reason`);
    if (!owner) throw new Error(`route "${r.id}": no named disposition owner`);
    const url =
      overrideUrl(cfg, r.id) ?? (r.url?.startsWith("/") ? r.url : `/${r.url}`);
    if (!r.url && !overrideUrl(cfg, r.id))
      throw new Error(`route "${r.id}": no URL`);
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
    if (!seen.has(id))
      throw new Error(`ci.playwright.smokeRouteIds: unknown route "${id}"`);
  }
  for (const id of Object.keys(cfg.urlOverrides ?? {})) {
    if (!seen.has(id))
      throw new Error(`ci.playwright.urlOverrides: unknown route "${id}"`);
  }
  for (const id of Object.keys(cfg.exceptions ?? {})) {
    if (!seen.has(id))
      throw new Error(`ci.playwright.exceptions: unknown route "${id}"`);
  }
  for (const id of exclusions.keys()) {
    if (!seen.has(id))
      throw new Error(
        `ci.playwright.explicitExclusions: unknown route "${id}"`,
      );
  }
  return universe.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const matchesAny = (patterns, path) =>
  (patterns ?? []).some((p) => new RegExp(p).test(path));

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
        if (
          dir.split("/").length >= cfg.relatedDirectoryMinDepth &&
          path.startsWith(`${dir}/`)
        ) {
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
    return {
      mode,
      needed: true,
      routes: all,
      related: [],
      smoke: [],
      reason: `${event}: all configured routes`,
    };
  }
  const needed = changedPaths.some((p) =>
    matchesAny(cfg.neededPathPatterns, p),
  );
  if (!needed) {
    return {
      mode,
      needed: false,
      routes: [],
      related: [],
      smoke: [],
      reason: "no Playwright-relevant path changed",
    };
  }
  const related = relatedRoutes(changedPaths, universe, cfg);
  const global = changedPaths.some((p) =>
    matchesAny(cfg.globalPathPatterns, p),
  );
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
  const count = Math.max(
    1,
    Math.min(cfg.maxShards, Math.ceil(selectedCount / cfg.routesPerShard)),
  );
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
  const routesPerWorker = Math.ceil(
    Math.ceil(selectedCount / count) / cfg.workers,
  );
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

function canonicalStateUrl(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const url = new URL(
    raw.startsWith("/") ? raw : `/${raw}`,
    "http://baseline.invalid",
  );
  const params = [...url.searchParams.entries()]
    .filter(([key]) => key !== "nav" && key !== "action")
    .sort(([a, av], [b, bv]) =>
      a === b ? (av < bv ? -1 : av > bv ? 1 : 0) : a < b ? -1 : 1,
    );
  const query = new URLSearchParams(params).toString();
  return `${url.pathname}${query ? `?${query}` : ""}`;
}

function stateId(url) {
  const parsed = new URL(url, "http://baseline.invalid");
  const parts = [parsed.pathname.replace(/^\/+|\/+$/g, "") || "root"];
  for (const [key, value] of parsed.searchParams.entries())
    parts.push(`${key}-${value}`);
  return parts
    .join("__")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Generated baseline state universe: every menu, sub-menu, tab,
 * sub-tab and generated action address in the one nav registry,
 * deduplicated by canonical rendered state. Aliases are retained as
 * mentions so coverage proof can show every registry entry was
 * dispositioned, while one screenshot fixture serves one state.
 * Throws on any entry without an address: no silent omission.
 */
export function stateUniverse(
  root = REPO_ROOT,
  cfg = loadPlaywrightConfig(root),
) {
  const catalogue = JSON.parse(
    readFileSync(join(root, cfg.routeSource), "utf8"),
  );
  const mentions = [];
  const routeById = new Map((catalogue.routes ?? []).map((r) => [r.id, r]));
  const slug = (value, fallback) =>
    String(value ?? fallback)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback;
  // Hub/capability come from the merged nav-config route record
  // (hub/product/feature/capability, #9154); children inherit the
  // owning route's hub/capability. No category grouping, no hand map.
  const ownerOf = (route) => ({
    hub: slug(route?.hub, "unassigned"),
    capability: slug(route?.capability, "unassigned"),
  });
  const add = (kind, id, rawUrl, audience = null, owner = null) => {
    const url = canonicalStateUrl(rawUrl);
    if (!id || !url)
      throw new Error(`baseline universe: ${kind} "${id}" has no address`);
    let { hub, capability } = owner ?? ownerOf(null);
    if (hub === "unassigned" || capability === "unassigned") {
      // Named orphan disposition in config only: nav-config entry whose
      // parent is not a route carries no hub/capability; the config
      // names the owning hub/capability + reason, never a silent guess.
      const orphan = cfg.baseline?.orphanOwners?.[`${kind}:${id}`];
      if (!orphan?.hub || !orphan?.capability || !orphan?.reason) {
        throw new Error(
          `baseline universe: ${kind} "${id}" has no hub/capability in nav-config and no ci.playwright.baseline.orphanOwners disposition`,
        );
      }
      hub = slug(orphan.hub, "unassigned");
      capability = slug(orphan.capability, "unassigned");
    }
    mentions.push({ kind, id: String(id), url, audience, hub, capability });
  };

  for (const route of catalogue.routes ?? [])
    add(
      "route",
      route.id,
      route.url ?? `?tab=${route.id}`,
      route.audience,
      ownerOf(route),
    );
  for (const item of catalogue.syntheticNavItems ?? []) {
    if (item.url || item.id)
      add(
        "menu",
        item.id,
        item.url ?? `?tab=${item.id}`,
        item.audience,
        ownerOf(item),
      );
  }
  for (const [parent, items] of Object.entries(catalogue.subMenus ?? {})) {
    for (const item of items ?? [])
      add(
        "submenu",
        `${parent}:${item.id}`,
        item.url ?? `?tab=${parent}&view=${item.id}`,
        item.audience,
        ownerOf(routeById.get(parent)),
      );
  }
  for (const section of catalogue.platformAdminSections ?? []) {
    for (const item of section.items ?? [])
      add(
        "submenu",
        `platform-admin:${item.id}`,
        item.url ?? `?tab=platform-admin&view=${item.id}`,
        "admin",
        ownerOf(routeById.get("platform-admin")),
      );
  }
  for (const [id, target] of Object.entries(catalogue.deepLinks ?? {})) {
    const params = new URLSearchParams({
      tab: target.tab,
      ...(target.view ? { view: target.view } : {}),
      ...(target.params ?? {}),
    });
    add(
      "deeplink",
      id,
      `/?${params.toString()}`,
      null,
      ownerOf(routeById.get(target.tab)),
    );
  }
  for (const surface of catalogue.deepLinkSurfaces ?? []) {
    for (const value of surface.values ?? []) {
      const params = new URLSearchParams({
        tab: surface.page ?? surface.surface,
      });
      if (surface.pageView) params.set("view", surface.pageView);
      params.set(surface.param, value);
      add(
        "subtab",
        `${surface.surface}:${value}`,
        `/?${params.toString()}`,
        surface.audience,
        ownerOf(routeById.get(surface.page ?? surface.surface)),
      );
      add(
        "action",
        `${surface.surface}:${value}`,
        `/?${params.toString()}&action=${encodeURIComponent(`${surface.surface}:${value}`)}`,
        surface.audience,
        ownerOf(routeById.get(surface.page ?? surface.surface)),
      );
    }
  }

  const byUrl = new Map();
  for (const mention of mentions) {
    const existing = byUrl.get(mention.url);
    if (existing) {
      existing.mentions.push(mention);
      if (mention.audience && !existing.audiences.includes(mention.audience))
        existing.audiences.push(mention.audience);
    } else {
      byUrl.set(mention.url, {
        id: stateId(mention.url),
        url: mention.url,
        audiences: mention.audience ? [mention.audience] : [],
        mentions: [mention],
      });
    }
  }
  const states = [...byUrl.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const ids = new Set();
  for (const state of states) {
    if (ids.has(state.id))
      throw new Error(`baseline universe: duplicate state id "${state.id}"`);
    ids.add(state.id);
    state.kinds = [...new Set(state.mentions.map((m) => m.kind))].sort();
    const owner =
      state.mentions.find((m) => m.kind === "route" || m.kind === "menu") ??
      state.mentions[0];
    state.hub = owner.hub;
    state.capability = owner.capability;
  }
  return { states, mentions };
}

export function baselineManifest(
  root = REPO_ROOT,
  cfg = loadPlaywrightConfig(root),
) {
  const universe = stateUniverse(root, cfg);
  return {
    schema: "supraivv-playwright-baseline-manifest/1",
    generatedFrom: cfg.baseline.generatedFrom,
    counts: {
      states: universe.states.length,
      mentions: universe.mentions.length,
    },
    states: universe.states.map((state) => ({
      id: state.id,
      url: state.url,
      hub: state.hub,
      capability: state.capability,
      fixture: `${state.hub}/${state.capability}/${state.id}-${cfg.projectName}-linux.png`,
      kinds: state.kinds,
      audiences: state.audiences,
      mentions: state.mentions.map((m) => `${m.kind}:${m.id}`),
    })),
  };
}

/**
 * Baseline selection from config only (ci.playwright.baseline.selection,
 * never UX): default all|some|none, per-hub and per-capability
 * overrides all|some|none (capability wins over hub wins over
 * default). "some" selects only state ids listed in selection.someStates.
 * Unknown hub/capability/mode/state id fails closed; excluded states
 * are returned named, never silently dropped.
 */
export function baselineSelection(states, cfg = loadPlaywrightConfig()) {
  const sel = cfg.baseline?.selection;
  if (!sel)
    throw new Error(
      "ci.playwright.baseline.selection missing (config only, all/some/none)",
    );
  const modes = ["all", "some", "none"];
  const checkMode = (where, mode) => {
    if (!modes.includes(mode))
      throw new Error(
        `baseline selection ${where}: mode "${mode}" not all/some/none`,
      );
  };
  checkMode("default", sel.default);
  const hubs = new Set(states.map((s) => s.hub));
  const capabilities = new Set(states.map((s) => s.capability));
  for (const [hub, mode] of Object.entries(sel.hubs ?? {})) {
    if (!hubs.has(hub))
      throw new Error(`baseline selection: unknown hub "${hub}"`);
    checkMode(`hubs.${hub}`, mode);
  }
  for (const [capability, mode] of Object.entries(sel.capabilities ?? {})) {
    if (!capabilities.has(capability))
      throw new Error(`baseline selection: unknown capability "${capability}"`);
    checkMode(`capabilities.${capability}`, mode);
  }
  const someStates = new Set(sel.someStates ?? []);
  const ids = new Set(states.map((s) => s.id));
  for (const id of someStates) {
    if (!ids.has(id))
      throw new Error(`baseline selection: unknown someStates id "${id}"`);
  }
  const selected = [];
  const excluded = [];
  for (const state of states) {
    const mode =
      sel.capabilities?.[state.capability] ??
      sel.hubs?.[state.hub] ??
      sel.default;
    const take =
      mode === "all" || (mode === "some" && someStates.has(state.id));
    (take ? selected : excluded).push(state);
  }
  if (selected.length === 0)
    throw new Error("baseline selection selects zero states (fail-closed)");
  return { selected, excluded };
}

/** Baseline time budget from config only; throws when absent/invalid. */
export function baselineTimeBudget(cfg = loadPlaywrightConfig()) {
  const budget = cfg.baseline?.timeBudget;
  if (!budget || !(budget.totalMs > 0) || !(budget.perStateMs > 0)) {
    throw new Error(
      "ci.playwright.baseline.timeBudget {totalMs, perStateMs} missing/invalid",
    );
  }
  return budget;
}
