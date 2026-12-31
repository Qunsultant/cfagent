// @vitest-environment node
/**
 * Generated contract (#8800): journey discovery fail-closed coded,
 * docker health coded, ci.ivv selection — derived from config +
 * nav-config, no hand pin/census.
 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error plain .mjs harness, no type declarations
import {
  discoverJourneys,
  runLiveProof,
  LIVE_PROOF_SUITES,
  LIVE_PROOF_CODES,
} from "../../../../scripts/ci/deploy/live-proof.mjs";

const ROOT = join(__dirname, "../../../..");

describe("journeys + docker proof (#8800)", () => {
  it("discovers equityhub + all-surfaces + referrals classified i3, filename=id", () => {
    const { journeys, failures } = discoverJourneys(ROOT);
    expect(failures).toEqual([]);
    expect(journeys.map((j: { id: string }) => j.id)).toEqual([
      "all-surfaces",
      "equityhub",
      "referrals",
    ]);
  });
  it("duplicate/missing/unclassified fail closed coded", () => {
    const dir = mkdtempSync(join(tmpdir(), "journeys-"));
    writeFileSync(
      join(dir, "a.spec.ts"),
      'export const journeyMeta = { id: "a", surface: "ux", classification: "i2" };',
    );
    writeFileSync(
      join(dir, "b.spec.ts"),
      'export const journeyMeta = { id: "a", surface: "ux", classification: "i2" };',
    );
    writeFileSync(join(dir, "c.spec.ts"), "export const x = 1;");
    const { failures } = discoverJourneys(dir, ".");
    expect(failures.join(" ")).toContain(LIVE_PROOF_CODES.journeyDiscovery);
    expect(failures.join(" ")).toMatch(/duplicate journey id a/);
  });
  it("journeys without runner fails closed coded, never discovery-only pass", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      suites: ["journeys"],
      root: ROOT,
    });
    expect(evidence.verdict).toBe("fail");
    expect(evidence.checks.at(-1).actual).toContain(
      LIVE_PROOF_CODES.journeyRunner,
    );
  });
  it("journeys pass with runner evidence; ci.ivv selects all suites", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      suites: ["journeys"],
      root: ROOT,
      journeyRunner: async () => ({ pass: true, detail: "scanned>0" }),
    });
    expect(evidence.verdict).toBe("pass");
    const gates = JSON.parse(
      readFileSync(join(ROOT, "config/ci/quality-gates.json"), "utf8"),
    );
    expect(gates.ci.ivv.suites).toEqual(LIVE_PROOF_SUITES);
    expect(gates.ci.ivv.required).toBe(true);
    expect(gates.ci.ivv.smokeJourneyIds).toContain("equityhub");
  });
  it("docker health passes on 200, fails coded on refusal", async () => {
    const okFetch = async () => new Response("ok", { status: 200 });
    const ok = await runLiveProof({
      baseUrl: "http://localhost:8787",
      suites: ["docker"],
      fetchImpl: okFetch,
    });
    expect(ok.verdict).toBe("pass");
    const badFetch = async () => {
      throw new Error("ECONNREFUSED");
    };
    const bad = await runLiveProof({
      baseUrl: "http://localhost:8787",
      suites: ["docker"],
      fetchImpl: badFetch,
      healthTimeoutMs: 1,
      healthPollMs: 1,
      sleep: async () => {},
    });
    expect(bad.verdict).toBe("fail");
    expect(bad.checks.at(-1).actual).toContain(LIVE_PROOF_CODES.dockerHealth);
  });
});

// Generated-equivalence successor (#8800 check (r)): manual
// tests/playwright_route_universe_8168.test.ts retired into this
// mirrored generated suite, titles preserved.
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
} from "../../../../scripts/ci/selection/playwright-route-universe.mjs";

const ROUTE_ROOT = join(__dirname, "../../../..");
const cfg = loadPlaywrightConfig(ROUTE_ROOT);
const universe = routeUniverse(ROUTE_ROOT, cfg);
const catalogue = JSON.parse(
  readFileSync(join(ROUTE_ROOT, cfg.routeSource), "utf8"),
)[cfg.routeSourceKey];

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
      jobTimeoutMinutes: loadCiConfig(ROUTE_ROOT).ci.timeoutsMinutes.playwright,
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
            join(ROUTE_ROOT, "scripts/ci/selection/playwright-routes.mjs"),
            "--event",
            event,
          ],
          { input: stdin, encoding: "utf8", cwd: ROUTE_ROOT },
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
      join(ROUTE_ROOT, "tests", "e2e", "rendered-conformance.spec.ts"),
    );
    const mod = cjs("../../scripts/ci/selection/playwright-route-universe.mjs");
    expect(typeof mod.routeUniverse).toBe("function");
    expect(
      mod.routeUniverse(ROUTE_ROOT, cfg).map((r: { id: string }) => r.id),
    ).toEqual(universe.map((r: { id: string }) => r.id));
  });

  it("waits/workers/timeouts are externalized, not hardcoded in config or spec", () => {
    for (const file of [
      "config/playwright.config.ts",
      "tests/supra/supraivv/playwright/specs/rendered-conformance.spec.ts",
    ]) {
      const text = readFileSync(join(ROUTE_ROOT, file), "utf8");
      expect(text).not.toMatch(/timeout:\s*\d/);
      expect(text).not.toMatch(/workers:\s*\d/);
      expect(text).not.toMatch(/maxDiffPixelRatio:\s*[\d.]/);
    }
    expect(cfg.waitsMs.routeReady).toBeGreaterThan(0);
    expect(cfg.server.mode).toBeTruthy();
    expect(cfg.screenshot.maxDiffPixelRatio).toBeGreaterThan(0);
  });
});
