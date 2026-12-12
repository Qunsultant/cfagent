/**
 * Issue #7523 — the SupraFlo seeding job (supratap-SW-1): the ONE place
 * that writes seed data into D1.
 *
 * The job reads the seed files (SupraTap: providers, capability
 * routes, feed jobs — registered in SupraReg, resolved via
 * SupraSet) and writes them into D1 idempotently: existing rows
 * are untouched, missing rows are inserted, stale rows are
 * re-defined with the stored schedule preserved, retired rows
 * have their schedules disabled. No runtime code writes seed
 * data — the ensure path only reads, and the file fallback only
 * composes in memory.
 *
 * The job runs on SupraFlo (R2 residency) with one SupraRec
 * ledger row per run (the engine's run record). It is triggered
 * three ways only (supratap-SW-1): at deploy as a post-deploy step before
 * serving traffic, on schedule via SupraTik (monthly, for drift
 * repair), and on demand from UX (platform admins and tenant
 * admins). It is a permanent job, not a one-time job (supraflo-SW-10).
 *
 * The job also seeds its OWN definition into D1 (self-seed), so
 * after the first run the monthly SupraTik dispatch resolves
 * DB-first; before that, the trigger endpoint runs it through
 * the file-first control.
 */
import { FEED_JOB_SEEDS, RETIRED_FEED_JOB_SEEDS } from "../../../supratap/seeds/feedJobs";
import {
  buildAllFeedPipelineJobDefinitions,
  effectiveFeedJobDefinition,
  listFeedPipelineSeedDrift,
  NASDAQ100_UNIVERSE_JOB_ID,
  type FeedPipelineSeedDrift,
} from "@supra/tap";
import type { ResolvedFeedJobConfig } from "@supra/tap";
import {
  JobPipelineError,
  resolveJobDefinition,
} from "../../config/jobPipelineConfig";
import { createProviderConfigAdapter } from "../../../../data/createProviderConfigPorts";
import { resolveSeedingCadenceMinutes } from "../../../supraset/core/seedingConfig";
import type { JobPipelineControl } from "../../../../services/jobPipelineEngine";
import type {
  JobDefinition,
  JobDefinitionStore,
} from "../../../../data/jobPipelinePorts";
import type { ProviderConfigStore } from "../../../../data/providerConfigPorts";

/** The seeding job's id: one job, named for its capability. */
export const SEEDING_JOB_ID = "supraflo-seeding";

/** The seeding job's one step. */
export const SEED_RUN_STEP = "seed.run";

/**
 * The seeding job's raw J1 definition. The cadence is a parameter,
 * never a literal here: the caller resolves it through SupraSet
 * (`resolveSeedingCadenceMinutes`, env knob
 * `SEEDING_JOB_CADENCE_MINUTES` > file default 43200 = monthly).
 * The schedule is the SupraTik drift-repair schedule; the deploy
 * and on-demand triggers dispatch the job directly, not through
 * this schedule.
 */
export function buildSeedingJobDefinition(cadenceMinutes: number): unknown {
  return {
    jobId: SEEDING_JOB_ID,
    name: "SupraFlo seeding — seed files to D1 (supratap-SW-1)",
    root: {
      kind: "seed",
      steps: [{ step: SEED_RUN_STEP, params: {} }],
      inputs: { sources: [], datasets: [] },
      schedule: {
        enabled: true,
        interval: `every ${cadenceMinutes} minutes`,
      },
    },
  };
}

/**
 * Ensure the seeding job's definition exists on a control plane, in
 * the file-first composition (the flow calls this alongside the
 * family ensures when `definitionsFromFile`): the definition is
 * composed into the control's in-memory store, never into D1 — the
 * D1 row is written by the seeding job's own self-seed stage. A
 * re-ensure neither churns versions nor reverts a schedule
 * configured in this host lifetime.
 */
export async function ensureSeedingJobDefinition(
  control: JobPipelineControl,
  cadenceMinutes: number,
): Promise<string> {
  const raw = buildSeedingJobDefinition(cadenceMinutes);
  const existing = await control.getDefinition(SEEDING_JOB_ID).catch((err: unknown) => {
    if (err instanceof JobPipelineError && err.code === "job_not_found") {
      return null;
    }
    throw err;
  });
  const effective = effectiveFeedJobDefinition(raw, existing, SEEDING_JOB_ID);
  if (
    existing &&
    JSON.stringify(existing.rawConfig) === JSON.stringify(effective)
  ) {
    return SEEDING_JOB_ID;
  }
  await control.defineJob(effective);
  return SEEDING_JOB_ID;
}

/** The host-wired deps the seeding step runs with. */
export interface SeedingStepDeps {
  /** The D1 provider-config store (providers + routes write path). */
  providerConfigStore: ProviderConfigStore;
  /** The D1 definitions store (the seeding job's write path for job definitions — the raw D1 primary, never a layered composition). */
  definitionsStore: JobDefinitionStore;
  /** Env strings for building file definitions (cadence knobs). */
  env: Record<string, string | undefined>;
  /** The resolved feed-job config, when the caller resolved it. */
  feedJobConfig?: ResolvedFeedJobConfig;
  /** The seeding cadence in minutes (resolved through SupraSet). */
  cadenceMinutes: number;
}

/**
 * Build the seeding step's deps for a host: the provider-config
 * adapter from the Worker's AGENT_DB binding, the host's raw D1
 * definitions store (never the layered composition — the drift
 * read must see D1 alone), and the SupraSet-resolved cadence.
 * Refuses by name when the binding is absent: a host without
 * AGENT_DB cannot seed.
 */
export function seedingStepDepsForHost(
  env: { AGENT_DB?: unknown },
  definitionsStore: JobDefinitionStore,
  envStrings: Record<string, string | undefined>,
  feedJobConfig?: ResolvedFeedJobConfig,
): SeedingStepDeps {
  const providerConfigStore = createProviderConfigAdapter(env);
  if (!providerConfigStore) {
    throw new Error(
      "Seeding step requires the AGENT_DB binding: the provider-config store is unbound.",
    );
  }
  return {
    providerConfigStore,
    definitionsStore,
    env: envStrings,
    ...(feedJobConfig ? { feedJobConfig } : {}),
    cadenceMinutes: resolveSeedingCadenceMinutes(envStrings),
  };
}

/** What one seeding run wrote, per seed area (the SupraRec record's counts). */
export interface SeedingRunCounts {
  /** Providers inserted (of the 5 seeded). */
  providersAdded: number;
  providersTotal: number;
  /** Capability routes inserted (of the 5 seeded). */
  routesAdded: number;
  routesTotal: number;
  /** Feed definitions written: missing + stale (of the 13 seeded). */
  definitionsWritten: number;
  definitionsTotal: number;
  /** Retired definitions whose schedules were disabled (of the 16 retired). */
  retiredDisabled: number;
  /** The drift the run started from. */
  driftBefore: FeedPipelineSeedDrift;
}

/** Build one `JobDefinition` object from a raw file definition, bumping the stored version. */
function toJobDefinition(
  raw: unknown,
  existing: JobDefinition | null,
  nowIso: string,
): JobDefinition {
  const resolved = resolveJobDefinition(raw);
  return {
    jobId: resolved.jobId,
    name: resolved.name,
    root: resolved.root,
    rawConfig: raw,
    config: resolved.config,
    version: (existing?.version ?? 0) + 1,
    updatedAt: nowIso,
  };
}

/** The raw definition with its root schedule disabled (a retired definition, kept, never fired). */
function withScheduleDisabled(rawConfig: unknown): unknown {
  const raw = (rawConfig as Record<string, unknown>) ?? {};
  const root = (raw.root as Record<string, unknown>) ?? {};
  const schedule = (root.schedule as Record<string, unknown>) ?? {};
  return {
    ...raw,
    root: { ...root, schedule: { ...schedule, enabled: false } },
  };
}

/**
 * Run the seeding job: write every seed area into D1, idempotently.
 * Returns the per-area counts. Every write is a compare-then-write
 * against the stored row — a re-run over a seeded DB writes nothing.
 */
export async function runSeedingJob(
  deps: SeedingStepDeps,
): Promise<SeedingRunCounts> {
  const nowIso = new Date().toISOString();
  const { providerConfigStore, definitionsStore, env, feedJobConfig } = deps;

  // 1. Providers + capability routes (the port's own idempotent
  // seed: missing rows only). Counted by diffing the ids before
  // and after, so the counts name what THIS run wrote.
  const providersBefore = new Set(
    (await providerConfigStore.listProviderConfigs()).map((p) => p.id),
  );
  const routesBefore = new Set(
    (await providerConfigStore.listCapabilityRoutes()).map((r) => r.capability),
  );
  await providerConfigStore.seedProviderConfigs();
  await providerConfigStore.seedCapabilityRoutes();
  const providersAfter = await providerConfigStore.listProviderConfigs();
  const routesAfter = await providerConfigStore.listCapabilityRoutes();
  const providersAdded = providersAfter.filter(
    (p) => !providersBefore.has(p.id),
  ).length;
  const routesAdded = routesAfter.filter(
    (r) => !routesBefore.has(r.capability),
  ).length;

  // 2. Feed definitions + retired rows (the drift read, then the
  // writes). The drift is read against the D1 primary: the file
  // fallback would hide every gap.
  const driftBefore = await listFeedPipelineSeedDrift(
    definitionsStore,
    env,
    feedJobConfig,
  );
  const storedById = new Map(
    (await definitionsStore.listDefinitions()).map((d) => [d.jobId, d]),
  );
  let definitionsWritten = 0;
  const rawsById = new Map(
    buildAllFeedPipelineJobDefinitions(env, feedJobConfig).map((raw) => [
      (raw as { jobId: string }).jobId,
      raw,
    ]),
  );
  for (const jobId of [...driftBefore.missing, ...driftBefore.stale]) {
    const raw = rawsById.get(jobId);
    if (!raw) continue;
    const existing = storedById.get(jobId) ?? null;
    const effective = effectiveFeedJobDefinition(raw, existing, jobId);
    await definitionsStore.saveDefinition(
      toJobDefinition(effective, existing, nowIso),
    );
    definitionsWritten += 1;
  }
  let retiredDisabled = 0;
  for (const retiredId of [
    NASDAQ100_UNIVERSE_JOB_ID,
    ...RETIRED_FEED_JOB_SEEDS.map((r) => r.jobId),
  ]) {
    if (!driftBefore.retiredLive.includes(retiredId)) continue;
    const stored = storedById.get(retiredId);
    if (!stored) continue;
    await definitionsStore.saveDefinition(
      toJobDefinition(withScheduleDisabled(stored.rawConfig), stored, nowIso),
    );
    retiredDisabled += 1;
  }

  // 3. Self-seed: the seeding job's own definition, so the monthly
  // SupraTik dispatch resolves DB-first after the first run. The
  // stored schedule is operator configuration, preserved exactly
  // as for the feed definitions.
  const selfRaw = buildSeedingJobDefinition(deps.cadenceMinutes);
  const selfExisting = storedById.get(SEEDING_JOB_ID) ?? null;
  const selfEffective = effectiveFeedJobDefinition(
    selfRaw,
    selfExisting,
    SEEDING_JOB_ID,
  );
  if (
    !selfExisting ||
    JSON.stringify(selfExisting.rawConfig) !== JSON.stringify(selfEffective)
  ) {
    await definitionsStore.saveDefinition(
      toJobDefinition(selfEffective, selfExisting, nowIso),
    );
  }

  return {
    providersAdded,
    providersTotal: providersAfter.length,
    routesAdded,
    routesTotal: routesAfter.length,
    definitionsWritten,
    definitionsTotal: FEED_JOB_SEEDS.length,
    retiredDisabled,
    driftBefore,
  };
}
