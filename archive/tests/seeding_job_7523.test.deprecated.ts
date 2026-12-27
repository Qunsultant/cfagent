// @vitest-environment node
/**
 * Issue #7523 (supratap-SW-1) — the one seeding place, behavior pins:
 *
 * - One seeding run over empty stores writes every seed area:
 *   9 providers, 5 capability routes, 13 feed definitions, plus
 *   the seeding job's own definition (self-seed).
 * - A second run writes nothing (idempotent; versions unchanged).
 * - A retired fixed-universe definition still live in the store
 *   has its schedule disabled, never deleted and never fired.
 * - DB-first / file-fallback reads: an emptied primary still
 *   resolves every seeded job from file, read-only; a primary
 *   row wins on conflict.
 * - A retired id/alias resolves to the parameterized Yahoo quotes
 *   job WITH the retired universe — never silently the default.
 * - The seeding cadence defaults monthly and refuses a shorter
 *   knob by name (owner, 2026-12-10).
 */
import { describe, expect, it } from "vitest";
import {
  buildSeedingJobDefinition,
  runSeedingJob,
  SEEDING_JOB_ID,
  type SeedingStepDeps,
} from "../src/supra/supraflo/core/seeding/seedingJob";
import { resolveSeedingCadenceMinutes } from "@supra/set";
import { InMemoryProviderConfigAdapter } from "../src/data/inMemoryProviderConfigAdapter";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { createLayeredJobDefinitionStore } from "../src/data/layeredJobDefinitionStore";
import {
  buildAllFeedPipelineJobDefinitions,
  createFileFeedDefinitionsStore,
  effectiveFeedJobDefinition,
  resolveFeedJobWithUniverse,
} from "@supra/tap";
import { FEED_JOB_SEEDS } from "../src/supra/supratap/seeds/feedJobs";
import { resolveJobDefinition } from "../src/supra/supraflo/core/jobPipelineConfig";
import type { JobDefinition } from "../src/data/jobPipelinePorts";

function makeDeps(): SeedingStepDeps & {
  definitionsStore: ReturnType<
    typeof createInMemoryJobPipelineStores
  >["definitions"];
} {
  return {
    providerConfigStore: new InMemoryProviderConfigAdapter(),
    definitionsStore: createInMemoryJobPipelineStores().definitions,
    env: {},
    cadenceMinutes: resolveSeedingCadenceMinutes({}),
  };
}

function definitionFrom(raw: unknown, version = 1): JobDefinition {
  const resolved = resolveJobDefinition(raw);
  return {
    jobId: resolved.jobId,
    name: resolved.name,
    root: resolved.root,
    rawConfig: raw,
    config: resolved.config,
    version,
    updatedAt: "2026-12-10T00:00:00.000Z",
  };
}

describe("the SupraFlo seeding job (#7523, supratap-SW-1)", () => {
  it("writes every seed area into empty stores, then writes nothing on re-run", async () => {
    const deps = makeDeps();
    const first = await runSeedingJob(deps);
    expect(first.providersAdded).toBe(9);
    expect(first.providersTotal).toBe(9);
    expect(first.routesAdded).toBe(5);
    expect(first.routesTotal).toBe(5);
    // #7654/#8436: 51 catalogue + seeding + clean-reseed = 53
    // (migration job removed #8439).
    expect(first.definitionsWritten).toBe(53);
    expect(first.definitionsTotal).toBe(53);
    expect(first.retiredDisabled).toBe(0);
    // Drift report stays feed-scoped (13); catalogue insert is 35.
    expect(first.driftBefore.missing).toHaveLength(13);

    const stored = await deps.definitionsStore.listDefinitions();
    expect(stored).toHaveLength(53);
    expect(stored.map((d) => d.jobId)).toContain(SEEDING_JOB_ID);
    const versionsBefore = new Map(stored.map((d) => [d.jobId, d.version]));

    const second = await runSeedingJob(deps);
    expect(second.providersAdded).toBe(0);
    expect(second.routesAdded).toBe(0);
    expect(second.definitionsWritten).toBe(0);
    expect(second.retiredDisabled).toBe(0);
    expect(second.driftBefore).toEqual({
      missing: [],
      stale: [],
      retiredLive: [],
    });
    for (const row of await deps.definitionsStore.listDefinitions()) {
      expect(row.version).toBe(versionsBefore.get(row.jobId));
    }
  });

  it("disables a retired fixed-universe definition instead of deleting or firing it", async () => {
    const deps = makeDeps();
    await runSeedingJob(deps);
    const kept = (await deps.definitionsStore.getDefinition("yahoo-quotes"))!;
    const retiredRaw = {
      ...(kept.rawConfig as Record<string, unknown>),
      jobId: "yahoo-sp500-quotes",
      name: "Yahoo quotes — S&P 500 (retired)",
    };
    await deps.definitionsStore.saveDefinition(definitionFrom(retiredRaw));

    const run = await runSeedingJob(deps);
    expect(run.driftBefore.retiredLive).toEqual(["yahoo-sp500-quotes"]);
    expect(run.retiredDisabled).toBe(1);
    const retired =
      (await deps.definitionsStore.getDefinition("yahoo-sp500-quotes"))!;
    const schedule = (
      retired.rawConfig as { root: { schedule: { enabled: boolean } } }
    ).root.schedule;
    expect(schedule.enabled).toBe(false);

    // Idempotent: an already-disabled copy is not drift.
    const again = await runSeedingJob(deps);
    expect(again.retiredDisabled).toBe(0);
    expect(again.driftBefore.retiredLive).toEqual([]);
  });

  it("an emptied primary still resolves every seeded job from file, read-only", async () => {
    const primary = createInMemoryJobPipelineStores().definitions;
    const fallback = createFileFeedDefinitionsStore({}, undefined, [
      buildSeedingJobDefinition(resolveSeedingCadenceMinutes({})),
    ]);
    const layered = createLayeredJobDefinitionStore(primary, fallback);

    expect(await primary.listDefinitions()).toEqual([]);
    expect((await layered.getDefinition("yahoo-quotes"))?.jobId).toBe(
      "yahoo-quotes",
    );
    expect((await layered.getDefinition(SEEDING_JOB_ID))?.jobId).toBe(
      SEEDING_JOB_ID,
    );
    expect(await layered.listDefinitions()).toHaveLength(14);
    // The fallback read wrote nothing into the primary.
    expect(await primary.listDefinitions()).toEqual([]);

    // A primary row wins on conflict (DB-first).
    const fileRow = (await fallback.getDefinition("yahoo-quotes"))!;
    await primary.saveDefinition({
      ...fileRow,
      version: 7,
      name: "stored row",
    });
    const merged = await layered.getDefinition("yahoo-quotes");
    expect(merged?.version).toBe(7);
    expect(merged?.name).toBe("stored row");
    expect(await layered.listDefinitions()).toHaveLength(14);
  });

  it("a retired id resolves to the parameterized job with its universe, never the default", () => {
    const byId = resolveFeedJobWithUniverse("yahoo-sp500-quotes");
    expect(byId?.entry.jobId).toBe("yahoo-quotes");
    expect(byId?.universe).toBe("sp500");
    const kept = resolveFeedJobWithUniverse("yahoo-quotes");
    expect(kept?.entry.jobId).toBe("yahoo-quotes");
    expect(kept?.universe).toBeUndefined();
  });

  it("no feed job default schedule is shorter than monthly (owner 2026-12-10)", () => {
    for (const seed of FEED_JOB_SEEDS) {
      expect(seed.cadenceMinutes ?? 43200, seed.jobId).toBeGreaterThanOrEqual(
        43200,
      );
    }
    for (const raw of buildAllFeedPipelineJobDefinitions({})) {
      const def = resolveJobDefinition(raw);
      const interval = (raw as { schedule?: { interval?: string } }).schedule
        ?.interval;
      if (interval) {
        const minutes = Number(/every (\d+) minutes/.exec(interval)?.[1]);
        expect(minutes, def.jobId).toBeGreaterThanOrEqual(43200);
      }
    }
  });

  it("drift repair lifts retired weekly/daily universe defaults to monthly, preserves operator intervals", () => {
    const raw = buildAllFeedPipelineJobDefinitions({}).find(
      (d) => (d as { jobId: string }).jobId === "wikipedia-universe",
    ) as { root: { schedule: { interval: string } } };
    expect(raw.root.schedule.interval).toBe("every 43200 minutes");
    const stored = (interval: string) =>
      definitionFrom({
        ...raw,
        root: { ...raw.root, schedule: { enabled: true, interval } },
      });
    const repaired = effectiveFeedJobDefinition<{
      root: { schedule: { interval: string } };
    }>(raw, stored("every 10080 minutes"), "wikipedia-universe");
    expect(repaired.root.schedule.interval).toBe("every 43200 minutes");
    const operator = effectiveFeedJobDefinition<{
      root: { schedule: { interval: string } };
    }>(raw, stored("every 20160 minutes"), "wikipedia-universe");
    expect(operator.root.schedule.interval).toBe("every 20160 minutes");
  });

  it("the cadence defaults monthly and refuses a shorter knob by name", () => {
    expect(resolveSeedingCadenceMinutes({})).toBe(43200);
    expect(
      resolveSeedingCadenceMinutes({ SEEDING_JOB_CADENCE_MINUTES: "86400" }),
    ).toBe(86400);
    expect(() =>
      resolveSeedingCadenceMinutes({ SEEDING_JOB_CADENCE_MINUTES: "1440" }),
    ).toThrow(/SEEDING_JOB_CADENCE_MINUTES.*monthly/);
    expect(() =>
      resolveSeedingCadenceMinutes({ SEEDING_JOB_CADENCE_MINUTES: "soon" }),
    ).toThrow(/SEEDING_JOB_CADENCE_MINUTES/);
  });
});
// superseded-by: tests/supra/supraflo/component/seeding-conformance.generated.contract.small.i2.test.ts
