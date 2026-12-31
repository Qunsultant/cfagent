// @vitest-environment node
/**
 * Generated contract (#7772): SupraIVV executor folders, Playwright
 * baseline universe/selection/budget, and the adapter-s6-1780 family
 * retired from tests/adapter-s6-1780.test.ts on generated equivalence
 * (titles preserved below). Derived from executors.json and
 * nav-config.json; no hand pin.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fs from "node:fs";
import path from "node:path";
// @ts-expect-error plain-JS shared CI module
import {
  baselineManifest,
  baselineSelection,
  baselineTimeBudget,
  loadPlaywrightConfig,
  stateUniverse,
} from "../../../../scripts/ci/selection/playwright-route-universe.mjs";

/** Generated contract (#7772): retired flat tests/adapter-s6-1780.test.ts, titles/assertions verbatim. #1780 port retired #8470: approval transport is the one workflowInstanceSeam over TRADE_WORKFLOW binding. */
describe("ApprovalWorkflow port retired (#8470)", () => {
  it("port+adapter archived path-mirrored, zero src copies", () => {
    for (const f of ["approvalWorkflowPorts", "cloudflareApprovalWorkflow"]) {
      expect(
        fs.existsSync(path.join(__dirname, `../../../../src/services/${f}.ts`)),
      ).toBe(false);
      expect(
        fs.existsSync(
          path.join(
            __dirname,
            `../../../../archive/src/services/${f}.deprecated.ts`,
          ),
        ),
      ).toBe(true);
    }
  });
  it("trading executor routes start/decide through workflowInstanceSeam, not SDK doors", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "../../../../src/agents/trading-agent.ts"),
      "utf8",
    );
    expect(source).not.toMatch(
      /runWorkflow|sendWorkflowEvent|approvalWorkflow\(\)/,
    );
    expect(source).toContain("startManagedWorkflowInstance");
    expect(source).toContain("sendManagedWorkflowEvent");
  });
});
/**
 * Executor folder structure —
 * derived from tests/supra/supraivv/executors.json, no hand pin.
 * One executor, one folder; specs/fixtures/proof nested under the
 * executor, grouped by owning hub then capability. A missing
 * executor/kind/hub/capability folder fails closed.
 */

const ROOT = join(__dirname, "../../../..");
const manifest = JSON.parse(
  readFileSync(join(ROOT, "tests/supra/supraivv/executors.json"), "utf8"),
);

describe("SupraIVV executor folders (#7772)", () => {
  it("every executor has specs, fixtures and proof folders", () => {
    for (const executor of manifest.executors) {
      for (const kind of Object.keys(manifest.kinds)) {
        const dir = join(ROOT, manifest.root, executor.id, kind);
        expect(existsSync(dir), `${executor.id}/${kind}`).toBe(true);
        expect(existsSync(join(dir, "README.md"))).toBe(true);
      }
    }
  });
  it("every kind is grouped by owning hub then capability", () => {
    for (const executor of manifest.executors) {
      for (const kind of Object.keys(manifest.kinds)) {
        for (const cap of manifest.capabilities) {
          const dir = join(
            ROOT,
            manifest.root,
            executor.id,
            kind,
            cap.hub,
            cap.slug,
          );
          expect(existsSync(dir), dir).toBe(true);
        }
      }
    }
  });
  it("manifest capabilities each name exactly one owning hub", () => {
    const slugs = manifest.capabilities.map((c: { slug: string }) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const cap of manifest.capabilities) {
      expect(manifest.hubs).toContain(cap.hub);
    }
  });
});
(baselineManifest,
  baselineSelection,
  baselineTimeBudget,
  loadPlaywrightConfig,
  stateUniverse,
  describe("generated Playwright baseline universe", () => {
    const cfg = loadPlaywrightConfig(process.cwd());
    const universe = stateUniverse(process.cwd(), cfg);
    const manifest = baselineManifest(process.cwd(), cfg);

    it("dispositions every menu/submenu/tab/subtab/action mention", () => {
      const kinds = new Set(
        universe.mentions.map((m: { kind: string }) => m.kind),
      );
      expect(kinds).toEqual(
        new Set(["route", "menu", "submenu", "deeplink", "subtab", "action"]),
      );
      expect(universe.states.length).toBeGreaterThan(48);
      expect(universe.mentions.length).toBeGreaterThan(universe.states.length);
    });

    it("manifest is generated, complete and fixture-backed", () => {
      const committed = JSON.parse(readFileSync(cfg.baseline.manifest, "utf8"));
      expect(committed).toEqual(manifest);
      for (const state of manifest.states) {
        expect(
          existsSync(`${cfg.baseline.fixtureDir}/${state.fixture}`),
          `BASELINE_FIXTURE_MISSING ${state.fixture}`,
        ).toBe(true);
      }
    });

    it("every state is grouped by hub/capability from nav-config", () => {
      for (const state of manifest.states) {
        expect(state.hub, state.id).toBeTruthy();
        expect(state.capability, state.id).toBeTruthy();
        expect(
          state.fixture.startsWith(`${state.hub}/${state.capability}/`),
          state.fixture,
        ).toBe(true);
      }
    });

    it("selection is config-only all/some/none and time budget is set", () => {
      const selection = baselineSelection(universe.states, cfg);
      expect(selection.selected.length + selection.excluded.length).toBe(
        universe.states.length,
      );
      expect(baselineTimeBudget(cfg).totalMs).toBeGreaterThan(0);
      expect(baselineTimeBudget(cfg).perStateMs).toBeGreaterThan(0);
      expect(() =>
        baselineSelection(universe.states, {
          ...cfg,
          baseline: {
            ...cfg.baseline,
            selection: { default: "all", hubs: { nopehub: "none" } },
          },
        }),
      ).toThrow(/unknown hub/);
    });

    it("baseline is required and fail-closed in config", () => {
      expect(cfg.baseline.required).toBe(true);
      expect(cfg.baseline.failClosed).toBe(true);
      expect(cfg.baseline.proof.requireEveryState).toBe(true);
      expect(cfg.baseline.proof.requireEveryActionDispositioned).toBe(true);
    });
  }));
