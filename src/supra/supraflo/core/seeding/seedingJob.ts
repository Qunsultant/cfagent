/**
 * Issue #7523 — the SupraFlo seeding job (supratap-SW-1): the ONE place
 * that writes seed data into D1.
 *
 * Issue #7654 — SupraReg owns the seeding mechanism, SupraFlo
 * executes it (R2): empty table -> insert from seed files, never
 * upsert, every area verified by expected-vs-actual count.
 * Areas: spine rows (tenants/platforms/products/quotas/
 * schedules), providers, capability routes (SupraReg bindings),
 * and ALL 34 catalogue definitions (feed/enrich/analyze/
 * generate/deliver/chain + this job). A non-empty area is
 * skipped untouched; pristine state is empty DB + seeding,
 * target-independent (startup gate: migration DDL-only ->
 * seeding -> serve). Retired definitions still have schedules
 * disabled so a stored copy can never fire. No runtime code
 * writes seed data.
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
import { BusinessError } from "../../../../outcomes/outcomeAspects";
import { RETIRED_FEED_JOB_SEEDS } from "../../../supratap/seeds/feedJobs";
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
} from "../jobPipelineConfig";
import { createProviderConfigAdapter } from "../../../../data/createProviderConfigPorts";
import { resolveSeedingCadenceMinutes } from "../../../supraset/core/seedingConfig";
import type { JobPipelineControl } from "../jobPipelineEngine";
import type {
  JobDefinition,
  JobDefinitionStore,
} from "../../../../data/jobPipelinePorts";
import type { ProviderConfigStore } from "../../../../data/providerConfigPorts";
import {
  buildCleanReseedJobDefinition,
  CLEAN_RESEED_JOB_ID,
  runSeedAreas,
  SPINE_SEED_AREAS,
  createD1SeedRowStore,
  type SeedAreaResult,
  type SeedRowStore,
} from "@supra/reg";
import { buildAllEnrichPipelineJobDefinitions } from "../../adapters/enrichPipelineJobs";
import { buildAllAnalyzePipelineJobDefinitions } from "../../adapters/analyzePipelineJobs";
import { buildAllGeneratePipelineJobDefinitions } from "../../adapters/generatePipelineJobs";
import { buildAllDeliverPipelineJobDefinitions } from "@supra/pub/jobs";
import { buildAllChainPipelineJobDefinitions } from "../../adapters/chainPipelineJobs";
import { buildJobDefinitionSeedRows } from "../../seeds/catalogueDefinitions";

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
async function ensureCatalogueJobDefinition(
  control: JobPipelineControl,
  raw: unknown,
  jobId: string,
): Promise<string> {
  const existing = await control.getDefinition(jobId).catch((err: unknown) => {
    if (err instanceof JobPipelineError && err.code === "job_not_found") {
      return null;
    }
    throw err;
  });
  const effective = effectiveFeedJobDefinition(raw, existing, jobId);
  if (
    existing &&
    JSON.stringify(existing.rawConfig) === JSON.stringify(effective)
  ) {
    return jobId;
  }
  await control.defineJob(effective);
  return jobId;
}

export async function ensureSeedingJobDefinition(
  control: JobPipelineControl,
  cadenceMinutes: number,
): Promise<string> {
  return ensureCatalogueJobDefinition(
    control,
    buildSeedingJobDefinition(cadenceMinutes),
    SEEDING_JOB_ID,
  );
}

/**
 * Issue #8436 — the clean+reseed chain definition, ensured like
 * seeding so the one dispatch door and the Workflows catalogue
 * carry it (schedule disabled; manual Run Now only).
 */
export async function ensureCleanReseedJobDefinition(
  control: JobPipelineControl,
): Promise<string> {
  return ensureCatalogueJobDefinition(
    control,
    buildCleanReseedJobDefinition(),
    CLEAN_RESEED_JOB_ID,
  );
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
  /** Spine seed row store (tenants/platforms/...); absent = spine areas named skipped in counts. */
  seedRowStore?: SeedRowStore;
  /** Raw AGENT_DB binding. */
  agentDb?: unknown;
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
    throw new BusinessError("SEEDING_AGENT_DB_UNBOUND");
  }
  return {
    providerConfigStore,
    definitionsStore,
    agentDb: (env as { AGENT_DB?: unknown }).AGENT_DB,
    seedRowStore: createD1SeedRowStore(
      (env as { AGENT_DB?: unknown }).AGENT_DB as Parameters<typeof createD1SeedRowStore>[0],
    ),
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
  /** Catalogue definitions inserted empty->insert (of the 34 seeded). */
  definitionsWritten: number;
  definitionsTotal: number;
  /** Per-area expected-vs-actual counts (the verified proof). */
  areas: SeedAreaResult[];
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
 * Every catalogue definition the seeding job inserts: feed (13) +
 * enrich/analyze/generate/deliver/chain (4 each)
 * + seeding (1) = 34, in logical sequence. One list, built from the family
 * builders — the same definitions the catalogue door lists.
 */
export function buildAllCatalogueJobDefinitions(
  env: Record<string, string | undefined>,
  cadenceMinutes: number,
  feedJobConfig?: ResolvedFeedJobConfig,
): unknown[] {
  void feedJobConfig;
  // #7654: the whole catalogue — spec jobs (screener/research/
  // opportunity-hunt/goal + shortIds), feed13, enrich/analyze/
  // generate/deliver/chain families, maintenance identities,
  // plus seeding. One list, logical sequence at read.
  return buildJobDefinitionSeedRows(env, [
    buildSeedingJobDefinition(cadenceMinutes),
    // #8436: clean+reseed chain beside seeding (53 total: main 52 after #8439 migration-job removal + clean-reseed).
    buildCleanReseedJobDefinition(),
  ]).map((row) => row.definition.rawConfig);
}

/**
 * Run the seeding job (#7654): SupraReg mechanism, empty->insert
 * per area, verified counts, never upsert. Retired definitions
 * in a non-empty store still get schedules disabled.
 */
export async function runSeedingJob(
  deps: SeedingStepDeps,
): Promise<SeedingRunCounts> {
  const nowIso = new Date().toISOString();
  const { providerConfigStore, definitionsStore, env, feedJobConfig } = deps;
  const driftBefore = await listFeedPipelineSeedDrift(
    definitionsStore,
    env,
    feedJobConfig,
  );
  const catalogue = buildAllCatalogueJobDefinitions(
    env,
    deps.cadenceMinutes,
    feedJobConfig,
  );

  const areas = await runSeedAreas([
    ...(deps.seedRowStore
      ? SPINE_SEED_AREAS.map((area) => ({
          name: area.name,
          table: area.table,
          expected: area.rows.length,
          count: () => deps.seedRowStore!.count(area.table),
          insert: () => deps.seedRowStore!.insertRows(area),
        }))
      : []),
    {
      name: "providers",
      table: "agent_data_providers",
      expected: 5,
      count: async () => (await providerConfigStore.listProviderConfigs()).length,
      insert: async () => { await providerConfigStore.seedProviderConfigs(); },
    },
    {
      name: "capabilityRoutes",
      table: "agent_data_provider_routes",
      expected: 5,
      count: async () => (await providerConfigStore.listCapabilityRoutes()).length,
      insert: async () => { await providerConfigStore.seedCapabilityRoutes(); },
    },
    {
      name: "definitions",
      table: "job_pipeline_definitions",
      expected: catalogue.length,
      count: async () => definitionsStore.countDefinitions ? definitionsStore.countDefinitions() : (await definitionsStore.listDefinitions()).length,
      insert: async () => {
        for (const raw of catalogue) {
          await definitionsStore.saveDefinition(toJobDefinition(raw, null, nowIso));
        }
      },
    },
  ]);

  // Retired rows: disable schedules so a stored copy never fires
  // (safety write, not a seed upsert).
  let retiredDisabled = 0;
  const storedById = new Map(
    (await definitionsStore.listDefinitions()).map((d) => [d.jobId, d]),
  );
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

  // #7838 FK-parent backfill: empty->insert never repairs a
  // non-empty store missing later catalogue rows, so the enrich
  // insert failed its FKs (job_pipeline_definitions rows for
  // the quotes enrich/feed jobs, agent_data_providers provider
  // row) on Docker volumes seeded before those rows existed.
  // Insert ONLY missing catalogue/provider rows; existing rows
  // are never upserted or drift-repaired (#7654 preserved).
  const storedIds = new Set(
    (await definitionsStore.listDefinitions()).map((d) => d.jobId),
  );
  let definitionsBackfilled = 0;
  for (const raw of catalogue) {
    const jobId = resolveJobDefinition(raw).jobId;
    if (storedIds.has(jobId)) continue;
    await definitionsStore.saveDefinition(toJobDefinition(raw, null, nowIso));
    definitionsBackfilled += 1;
  }
  const providersBefore = (await providerConfigStore.listProviderConfigs()).length;
  await providerConfigStore.seedProviderConfigs();
  const providersBackfilled =
    (await providerConfigStore.listProviderConfigs()).length - providersBefore;

  const byName = new Map(areas.map((a) => [a.name, a]));
  return {
    providersAdded: (byName.get("providers")?.inserted ?? 0) + providersBackfilled,
    providersTotal: byName.get("providers")?.after ?? 0,
    routesAdded: byName.get("capabilityRoutes")?.inserted ?? 0,
    routesTotal: byName.get("capabilityRoutes")?.after ?? 0,
    definitionsWritten:
      (byName.get("definitions")?.inserted ?? 0) + definitionsBackfilled,
    definitionsTotal: catalogue.length,
    areas,
    retiredDisabled,
    driftBefore,
  };
}
