/**
 * Issue #7523 — the SupraFlo seeding job (supratap-SW-1): the ONE place
 * that writes seed data into D1.
 *
 * Issue #7654/#7827 — SupraReg owns the seeding mechanism,
 * SupraFlo executes it (R2): the generated seed index is
 * provisioned dependencies-first (unhandled sets refuse by
 * name), every row/settings/definitions area smart-seeds in
 * its one table with provenance (insert new, update seed-owned
 * unmodified, delete removed unmodified, preserve operator
 * rows), legacy transforms run here (never in migrations),
 * and every area is verified by expected-vs-actual count.
 * Pristine state is empty DB + seeding,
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
import { BusinessError, DetailedBusinessError } from "../../../../outcomes/outcomeAspects";
import { RETIRED_FEED_JOB_SEEDS } from "../../../supratap/seeds/feedJobs";
import {
  buildAllFeedPipelineJobDefinitions,
  effectiveFeedJobDefinition,
  listFeedPipelineSeedDrift,
  NASDAQ100_UNIVERSE_JOB_ID,
  type FeedPipelineSeedDrift,
} from "@supra/tap";
import type { ResolvedFeedJobConfig } from "@supra/tap";
import { JobPipelineError, resolveJobDefinition } from "../jobPipelineConfig";
import { createProviderConfigAdapter } from "../../../../data/createProviderConfigPorts";
import type { JobPipelineControl } from "../jobPipelineEngine";
import type { JobDefinition, JobDefinitionStore } from "../../../../data/jobPipelinePorts";
import type { ProviderConfigStore } from "../../../../data/providerConfigPorts";
import {
  ALL_SEED_ROW_AREAS,
  applySmartSeedRows,
  buildCleanReseedJobDefinition,
  buildSeedingJobDefinition,
  CAPABILITY_SEED_HANDLERS,
  CAPABILITY_ROUTE_SEED_AREA,
  CLEAN_RESEED_JOB_ID,
  createD1SeedRowStore,
  orderSeedSets,
  planSmartSeed,
  PROVIDER_SEED_AREA,
  SEED_INDEX,
  SEEDING_JOB_ID,
  SEED_RUN_STEP,
  seedContentHash,
  type SeedAreaResult,
  type SeedRowStore,
  type SeedSetEntry,
  type SmartSeedPlan,
} from "@supra/reg";
import {
  createSupraSetSettingsStore,
  resolveSeedingCadenceMinutes,
  SUPRASET_GLOBAL_SEED_SETTINGS,
  type SupraSetSettingsStore,
} from "@supra/set";
import {
  runLegacySeedTransforms,
  type LegacyTransformCounts,
} from "../../../../data/legacySeedTransforms";
import { buildAllEnrichPipelineJobDefinitions } from "../../adapters/enrichPipelineJobs";
import { buildAllAnalyzePipelineJobDefinitions } from "../../adapters/analyzePipelineJobs";
import { buildAllGeneratePipelineJobDefinitions } from "../../adapters/generatePipelineJobs";
import { buildAllDeliverPipelineJobDefinitions } from "@supra/pub/jobs";
import { buildAllChainPipelineJobDefinitions } from "../../adapters/chainPipelineJobs";
import { buildJobDefinitionSeedRows } from "../../seeds/catalogueDefinitions";

/** #7827 item 3: SupraReg owns the one definition; re-exported, never redefined. */
export { buildSeedingJobDefinition, SEEDING_JOB_ID, SEED_RUN_STEP };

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
  if (existing && JSON.stringify(existing.rawConfig) === JSON.stringify(effective)) {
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
export async function ensureCleanReseedJobDefinition(control: JobPipelineControl): Promise<string> {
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
  /** Seed index override (tests); defaults to the generated index. */
  seedIndex?: readonly SeedSetEntry[];
  /** SupraSet settings store for the settings seed area. */
  settingsStore?: SupraSetSettingsStore;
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
    settingsStore: createSupraSetSettingsStore((env as { AGENT_DB?: unknown }).AGENT_DB as never),
    env: envStrings,
    ...(feedJobConfig ? { feedJobConfig } : {}),
    cadenceMinutes: resolveSeedingCadenceMinutes(envStrings),
  };
}

/** What one seeding run wrote, per seed area (the SupraRec record's counts). */
export interface SeedingRunCounts {
  /** Providers inserted (of the 9 seeded). */
  providersAdded: number;
  providersTotal: number;
  /** Capability routes inserted (of the 5 seeded). */
  routesAdded: number;
  routesTotal: number;
  /** Catalogue definitions inserted/updated by smart seeding (of the 53 seeded). */
  definitionsWritten: number;
  definitionsTotal: number;
  /** Per-area expected-vs-actual counts (the verified proof). */
  areas: SeedAreaResult[];
  /** Retired definitions whose schedules were disabled (of the 16 retired). */
  retiredDisabled: number;
  seedSets: Array<{ id: string; owner: string; version: number }>;
  settingsSeeded: SmartSeedPlan;
  /** Smart-seed plan per executed area (row areas + definitions + settings). */
  areaPlans: Record<string, SmartSeedPlan>;
  /** Legacy transform counts, when an AGENT_DB binding was present. */
  legacyTransforms?: LegacyTransformCounts;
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
 * Seed sets provisioned by this job's own areas (spine/routes,
 * providers, definitions, settings) rather than a count-verified
 * capability handler. Every other registered set must have a
 * handler in CAPABILITY_SEED_HANDLERS; anything else refuses.
 */
const INTERNAL_SEED_SETS = new Set([
  "suprareg-seeds",
  "supraflo-seeds",
  "supratap-seeds",
  "suprapub-seeds",
  "suprapod-seeds",
  "suprares-seeds",
  "supraset-seeds",
]);

const emptyPlan = (): SmartSeedPlan => ({
  insert: [],
  update: [],
  delete: [],
  preserve: [],
});

/**
 * Run the seeding job (#7827): provision the generated seed
 * index dependencies-first, smart-seed every area in its one
 * table with provenance, run legacy transforms, count-verify
 * capability reference sets, and report expected-vs-actual.
 * Retired definitions still have schedules disabled so a stored
 * copy can never fire.
 */
export async function runSeedingJob(deps: SeedingStepDeps): Promise<SeedingRunCounts> {
  const nowIso = new Date().toISOString();
  const { providerConfigStore, definitionsStore, env, feedJobConfig } = deps;

  // Provisioning plan first: an unhandled index entry refuses
  // by name before any write, never silently skipped.
  const ordered = orderSeedSets(deps.seedIndex ?? SEED_INDEX);
  for (const entry of ordered) {
    if (!INTERNAL_SEED_SETS.has(entry.id) && !CAPABILITY_SEED_HANDLERS[entry.id]) {
      throw new DetailedBusinessError(
        "FAILURE_ASYNC_JOB_FAILED",
        `SEED_SET_UNHANDLED: seed set "${entry.id}" (owner ${entry.owner}) has no provisioning handler — refusing to provision.`,
      );
    }
  }

  const driftBefore = await listFeedPipelineSeedDrift(definitionsStore, env, feedJobConfig);
  const catalogue = buildAllCatalogueJobDefinitions(env, deps.cadenceMinutes, feedJobConfig);
  const areaPlans: Record<string, SmartSeedPlan> = {};
  const areas: SeedAreaResult[] = [];

  // Legacy data transforms (#7827 item 2): migrations are
  // structure-only; the copies/backfills run here, verified,
  // before seed areas read the new-shape tables.
  const legacyTransforms = deps.agentDb
    ? await runLegacySeedTransforms(deps.agentDb as Parameters<typeof runLegacySeedTransforms>[0])
    : undefined;

  // Row areas (spine, providers, capability routes): smart
  // seeding against each area's own table when a row store is
  // wired; otherwise the provider-config port seeds providers
  // and routes insert-only (in-memory composition).
  let providersAdded = 0;
  let routesAdded = 0;
  if (deps.seedRowStore) {
    for (const area of ALL_SEED_ROW_AREAS) {
      const before = await deps.seedRowStore.count(area.table);
      const plan = await applySmartSeedRows(area, deps.seedRowStore, 1);
      areaPlans[area.name] = plan;
      const after = await deps.seedRowStore.count(area.table);
      areas.push({
        name: area.name,
        table: area.table,
        expected: area.rows.length,
        before,
        inserted: plan.insert.length,
        after,
        action: plan.insert.length > 0 ? "inserted" : "skipped-non-empty",
      });
    }
    providersAdded = areaPlans[PROVIDER_SEED_AREA.name].insert.length;
    routesAdded = areaPlans[CAPABILITY_ROUTE_SEED_AREA.name].insert.length;
  } else {
    const providerIdsBefore = new Set(
      (await providerConfigStore.listProviderConfigs()).map((r) => r.id),
    );
    await providerConfigStore.seedProviderConfigs();
    const providerIdsAfter = (await providerConfigStore.listProviderConfigs()).map((r) => r.id);
    areaPlans.providers = {
      ...emptyPlan(),
      insert: providerIdsAfter.filter((id) => !providerIdsBefore.has(id)),
      preserve: providerIdsAfter.filter((id) => providerIdsBefore.has(id)),
    };
    providersAdded = areaPlans.providers.insert.length;
    areas.push({
      name: "providers",
      table: PROVIDER_SEED_AREA.table,
      expected: PROVIDER_SEED_AREA.rows.length,
      before: providerIdsBefore.size,
      inserted: providersAdded,
      after: providerIdsAfter.length,
      action: providersAdded > 0 ? "inserted" : "skipped-non-empty",
    });

    const routeIdsBefore = new Set(
      (await providerConfigStore.listCapabilityRoutes()).map((r) => r.capability),
    );
    await providerConfigStore.seedCapabilityRoutes();
    const routeIdsAfter = (await providerConfigStore.listCapabilityRoutes()).map(
      (r) => r.capability,
    );
    areaPlans.capabilityRoutes = {
      ...emptyPlan(),
      insert: routeIdsAfter.filter((id) => !routeIdsBefore.has(id)),
      preserve: routeIdsAfter.filter((id) => routeIdsBefore.has(id)),
    };
    routesAdded = areaPlans.capabilityRoutes.insert.length;
    areas.push({
      name: "capabilityRoutes",
      table: CAPABILITY_ROUTE_SEED_AREA.table,
      expected: CAPABILITY_ROUTE_SEED_AREA.rows.length,
      before: routeIdsBefore.size,
      inserted: routesAdded,
      after: routeIdsAfter.length,
      action: routesAdded > 0 ? "inserted" : "skipped-non-empty",
    });
  }

  // Definitions area: smart seeding over the catalogue rows.
  // Removed definitions retire (schedule disabled below), never
  // delete — run history references them.
  const desiredDefinitions = catalogue.map((raw) => ({
    id: resolveJobDefinition(raw).jobId,
    raw,
    hash: seedContentHash(JSON.stringify(raw)),
  }));
  const existingDefinitions = await definitionsStore.listDefinitions();
  const existingById = new Map(existingDefinitions.map((d) => [d.jobId, d]));
  const provenance = deps.seedRowStore
    ? new Map(
        (await deps.seedRowStore.listSeedProvenance("job_pipeline_definitions", "job_id")).map(
          (r) => [r.id, r],
        ),
      )
    : new Map<string, { id: string; seedHash: string | null; operatorModified: boolean }>();
  const definitionsPlan = planSmartSeed(
    desiredDefinitions.map((d) => ({ id: d.id, hash: d.hash })),
    existingDefinitions.map((d) => ({
      id: d.jobId,
      hash: seedContentHash(JSON.stringify(d.rawConfig)),
      seedHash: provenance.get(d.jobId)?.seedHash ?? null,
      operatorModified: provenance.get(d.jobId)?.operatorModified ?? false,
    })),
  );
  // Retire, never delete (see above).
  definitionsPlan.preserve.push(...definitionsPlan.delete);
  definitionsPlan.delete = [];
  areaPlans.definitions = definitionsPlan;
  const desiredById = new Map(desiredDefinitions.map((d) => [d.id, d]));
  for (const id of [...definitionsPlan.insert, ...definitionsPlan.update]) {
    const desired = desiredById.get(id)!;
    await definitionsStore.saveDefinition(
      toJobDefinition(desired.raw, existingById.get(id) ?? null, nowIso),
    );
    await deps.seedRowStore?.stampSeedProvenance(
      "job_pipeline_definitions",
      "job_id",
      id,
      desired.hash,
      1,
    );
  }
  // Adoption: identical pre-provenance rows become seed-owned.
  for (const id of definitionsPlan.preserve) {
    const desired = desiredById.get(id);
    const existing = existingById.get(id);
    if (
      desired &&
      existing &&
      !provenance.get(id)?.seedHash &&
      seedContentHash(JSON.stringify(existing.rawConfig)) === desired.hash
    ) {
      await deps.seedRowStore?.stampSeedProvenance(
        "job_pipeline_definitions",
        "job_id",
        id,
        desired.hash,
        1,
      );
    }
  }
  const definitionsAfter = await definitionsStore.listDefinitions();
  areas.push({
    name: "definitions",
    table: "job_pipeline_definitions",
    expected: catalogue.length,
    before: existingDefinitions.length,
    inserted: definitionsPlan.insert.length,
    after: definitionsAfter.length,
    action: definitionsPlan.insert.length > 0 ? "inserted" : "skipped-non-empty",
  });

  // Retired rows: disable schedules so a stored copy never fires
  // (safety write, not a seed upsert).
  let retiredDisabled = 0;
  const storedById = new Map(definitionsAfter.map((d) => [d.jobId, d]));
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

  // Settings area (supraset-seeds): global defaults smart-seeded
  // into the one settings table with provenance.
  const settingsStore =
    deps.settingsStore ??
    (deps.agentDb ? createSupraSetSettingsStore(deps.agentDb as never) : undefined);
  const settingsSeeded = settingsStore
    ? await settingsStore.applySeedSettings("global", SUPRASET_GLOBAL_SEED_SETTINGS, 1)
    : emptyPlan();
  areaPlans.settings = settingsSeeded;

  // Capability reference sets: count-verified handlers, in
  // provisioning (dependencies-first) order.
  for (const entry of ordered) {
    const handler = CAPABILITY_SEED_HANDLERS[entry.id];
    if (handler) areas.push(...(await handler()));
  }

  return {
    providersAdded,
    providersTotal: (await providerConfigStore.listProviderConfigs()).length,
    routesAdded,
    routesTotal: (await providerConfigStore.listCapabilityRoutes()).length,
    definitionsWritten: definitionsPlan.insert.length + definitionsPlan.update.length,
    definitionsTotal: catalogue.length,
    areas,
    retiredDisabled,
    seedSets: ordered.map((e) => ({
      id: e.id,
      owner: e.owner,
      version: e.version,
    })),
    settingsSeeded,
    areaPlans,
    ...(legacyTransforms ? { legacyTransforms } : {}),
    driftBefore,
  };
}
