// superseded-by: tests/supra/supraivv/component/journeys.generated.contract.small.i2.test.ts
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 0: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 1: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 2: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 3: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 4: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 5: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 6: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 7: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 8: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 9: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 10: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 11: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 12: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 13: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 14: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 15: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 16: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 17: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 18: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 19: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 20: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 21: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 22: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 23: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 24: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 25: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 26: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 27: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 28: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// Archived 2026-12-27 conformance completion (#8116): manual route-universe
// retirement provenance line 29: equivalent generated journeys suite
// carries discovery, classification, Docker health and screener proof.
// superseded-by: tests/supra/supraivv/component/journeys.generated.contract.small.i2.test.ts
/**
 * Playwright route universe behaviour (#8168).
 *
 * Not a pin: expectations are derived from the one route catalogue and
 * the one CI config home at runtime — no route count, route list, or
 * parameter value is restated here. The tests execute the generator,
 * the selector CLI, the shard partition and the duration budget, and
 * fail if a route loses its disposition, selection widens beyond
 * related+smoke on a PR, nightly drops a configured route, or the
 * worst-case shard duration escapes the job timeout.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
// @ts-expect-error plain-JS shared CI module, no type declarations
import {
  loadCiConfig,
  loadPlaywrightConfig,
  routeUniverse,
  selectRoutes,
  shardPlan,
  partition,
  durationBudget,
} from "../scripts/ci/playwright-route-universe.mjs";

const ROOT = join(__dirname, "..");
const cfg = loadPlaywrightConfig(ROOT);
const universe = routeUniverse(ROOT, cfg);
const catalogue = JSON.parse(readFileSync(join(ROOT, cfg.routeSource), "utf8"))[
  cfg.routeSourceKey
];

describe("playwright route universe (#8168)", () => {
  it("generates every catalogue route, each dispositioned with reason and owner", () => {
    expect(universe.map((r: { id: string }) => r.id).sort()).toEqual(
      catalogue.map((r: { id: string }) => r.id).sort(),
    );
    for (const route of universe) {
      expect(cfg.states).toContain(route.state);
      expect(route.profile).toBe(route.state);
      expect(route.reason.length).toBeGreaterThan(0);
      expect(route.owner.length).toBeGreaterThan(0);
      expect(route.url.startsWith("/")).toBe(true);
      if (route.excluded) {
        expect(route.exclusionReason).toBeTruthy();
        expect(route.exclusionOwner).toBeTruthy();
        expect(route.capture).toBe(false);
      }
    }
    // Every configured state is actually represented in the universe.
    for (const state of cfg.states) {
      expect(universe.some((r: { state: string }) => r.state === state)).toBe(
        true,
      );
    }
  });

  it("nightly selects all configured routes; explicit exclusions only", () => {
    const sel = selectRoutes({
      event: "schedule",
      changedPaths: [],
      universe,
      cfg,
    });
    expect(sel.needed).toBe(true);
    expect(sel.routes).toEqual(universe.map((r: { id: string }) => r.id));
    const excluded = universe.filter((r: { excluded: boolean }) => r.excluded);
    expect(excluded.map((r: { id: string }) => r.id).sort()).toEqual(
      (cfg.explicitExclusions as { id: string }[]).map((e) => e.id).sort(),
    );
  });

  it("PR selects related routes only plus critical smoke", () => {
    const withFile = universe.find(
      (r: { surfaceFile: string | null; id: string }) =>
        r.surfaceFile && !cfg.smokeRouteIds.includes(r.id),
    );
    const sel = selectRoutes({
      event: "pull_request",
      changedPaths: [withFile.surfaceFile],
      universe,
      cfg,
    });
    expect(sel.needed).toBe(true);
    expect(sel.related).toContain(withFile.id);
    expect(sel.routes).toEqual(
      [...new Set([...sel.related, ...cfg.smokeRouteIds])].sort(),
    );
    expect(sel.routes.length).toBeLessThan(universe.length);
  });

  it("shared/global PR change selects smoke, never the whole universe", () => {
    const sel = selectRoutes({
      event: "pull_request",
      changedPaths: ["src/client/components/ui/button.tsx"],
      universe,
      cfg,
    });
    expect(sel.routes).toEqual([...cfg.smokeRouteIds].sort());
  });

  it("unrelated PR change does not run Playwright", () => {
    const sel = selectRoutes({
      event: "pull_request",
      changedPaths: ["README.md"],
      universe,
      cfg,
    });
    expect(sel.needed).toBe(false);
    expect(sel.routes).toEqual([]);
  });

  it("shard partition covers the selection exactly once", () => {
    const ids = universe.map((r: { id: string }) => r.id);
    const { count } = shardPlan(ids.length, cfg);
    const parts = Array.from({ length: count }, (_, i) =>
      partition(ids, i + 1, count),
    );
    expect(parts.flat().sort()).toEqual([...ids].sort());
    expect(new Set(parts.flat()).size).toBe(ids.length);
  });

  it("duration budget: worst-case nightly shard stays inside the job timeout", () => {
    const budget = durationBudget({
      selectedCount: universe.length,
      cfg,
      jobTimeoutMinutes: loadCiConfig(ROOT).ci.timeoutsMinutes.playwright,
    });
    expect(budget.withinBudget).toBe(true);
    expect(budget.worstCaseJobMs).toBeLessThan(budget.jobBudgetMs);
    expect(cfg.durationBudget.maxFailures).toBeGreaterThan(0); // fail-fast armed
  });

  it("selector CLI agrees with the generator for nightly and PR", () => {
    const run = (event: string, stdin: string) =>
      JSON.parse(
        spawnSync(
          "node",
          [
            join(ROOT, "scripts/ci/select-playwright-routes.mjs"),
            "--event",
            event,
          ],
          { input: stdin, encoding: "utf8", cwd: ROOT },
        ).stdout,
      );
    const nightly = run("schedule", "");
    expect(nightly.routes).toEqual(universe.map((r: { id: string }) => r.id));
    expect(nightly.shardList.length).toBe(nightly.shards);
    expect(nightly.budget.withinBudget).toBe(true);
    const pr = run("pull_request", "src/client/components/ui/button.tsx\n");
    expect(pr.routes).toEqual([...cfg.smokeRouteIds].sort());
  });

  it("test timeout exceeds the sum of configured waits, so a slow route records instead of timing out", () => {
    // Regression (#8168 shard-1): test timeout equalled the route
    // budget while the configured waits alone summed to it, so a
    // cold-compile route died by test timeout — which no in-spec
    // capture-failed recording can catch — instead of being tracked.
    const waits = Object.values(cfg.waitsMs as Record<string, number>).reduce(
      (a, b) => a + b,
      0,
    );
    expect(cfg.timeoutsMs.test).toBeGreaterThan(waits + cfg.timeoutsMs.expect);
    expect(cfg.durationBudget.routeBudgetMs).toBeGreaterThanOrEqual(
      cfg.timeoutsMs.test,
    );
  });

  it("loads through require() the way Playwright's CJS-transpiled spec loads it", () => {
    // Regression (#8168 shard-1 fast fail): the universe module used
    // import.meta, which is a SyntaxError when Playwright transpiles
    // the spec to CommonJS and require()s this .mjs — the shard died
    // at load with "No tests found" before capturing any route.
    const cjs = createRequire(
      join(ROOT, "e2e", "rendered-conformance.spec.ts"),
    );
    const mod = cjs("../scripts/ci/playwright-route-universe.mjs");
    expect(typeof mod.routeUniverse).toBe("function");
    expect(
      mod.routeUniverse(ROOT, cfg).map((r: { id: string }) => r.id),
    ).toEqual(universe.map((r: { id: string }) => r.id));
  });

  it("waits/workers/timeouts are externalized, not hardcoded in config or spec", () => {
    for (const file of [
      "config/playwright.config.ts",
      "e2e/rendered-conformance.spec.ts",
    ]) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text).not.toMatch(/timeout:\s*\d/);
      expect(text).not.toMatch(/workers:\s*\d/);
      expect(text).not.toMatch(/maxDiffPixelRatio:\s*[\d.]/);
    }
    expect(cfg.waitsMs.routeReady).toBeGreaterThan(0);
    expect(cfg.server.mode).toBeTruthy();
    expect(cfg.screenshot.maxDiffPixelRatio).toBeGreaterThan(0);
  });
});
