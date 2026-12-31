// superseded-by: src/supra/supraflo/core/seeding/seedingJob.ts (#8070 archive absorption, Joint-Successors #8763)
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
import {
  BusinessError,
  DetailedBusinessError,
} from "../../../../outcomes/outcomeAspects";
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
} from "../../config/jobPipelineConfig";
import { createProviderConfigAdapter } from "../../../../data/createProviderConfigPorts";
import { resolveSeedingCadenceMinutes } from "../../../supraset/core/seedingConfig";
import type { JobPipelineControl } from "../../../../services/jobPipelineEngine";
import type {
  JobDefinition,
  JobDefinitionStore,
} from "../../../../data/jobPipelinePorts";
import type { ProviderConfigStore } from "../../../../data/providerConfigPorts";
import {
  applySmartSeedRows,
  planSmartSeed,
  seedContentHash,
  SPINE_SEED_AREAS,
  PROVIDER_SEED_AREA,
  CAPABILITY_ROUTE_SEED_AREA,
  createD1SeedRowStore,
  buildSeedingJobDefinition,
  SEEDING_JOB_ID,
  SEED_INDEX,
  orderSeedSets,
  type SeedAreaResult,
  type SeedRowStore,
  type SeedSetEntry,
  type SmartSeedPlan,
  runLegacySeedTransforms,
  CAPABILITY_SEED_HANDLERS,
  type LegacyTransformCounts,
} from "@supra/reg";
// Deep SupraSet imports (seedingConfig precedent): the @supra/set
// barrel composes services that cycle back into SupraFlo at load.
import { createSupraSetSettingsStore } from "../../../supraset/adapters/d1SettingsStore";
import { SUPRASET_GLOBAL_SEED_SETTINGS } from "../../../supraset/seeds/index";
import type { SupraSetSettingsStore } from "../../../supraset/ports/settingsStore";
import { buildAllEnrichPipelineJobDefinitions } from "../../../../services/enrichPipelineJobs";
import { buildAllAnalyzePipelineJobDefinitions } from "../../../../services/analyzePipelineJobs";
import { buildAllGeneratePipelineJobDefinitions } from "../../../../services/generatePipelineJobs";
import { buildAllDeliverPipelineJobDefinitions } from "@supra/pub/jobs";
import { buildAllChainPipelineJobDefinitions } from "../../../../services/chainPipelineJobs";
import { buildMigrationJobDefinition, MIGRATION_JOB_ID } from "@supra/pod";
import {
  CATALOG_FILE_DEFINITIONS,
  validateFileDefinitions,
} from "../../../suprares/seeds/definitions";
import { buildJobDefinitionSeedRows } from "../../seeds/jobDefinitions";

/**
 * #7827 item 3: SupraReg owns the seeding job definition
 * (`src/supra/suprareg/seeding/seedingJobDefinition.ts`);
 * SupraFlo executes it. Re-exported here for the execution
 * home's existing consumers — one definition, never a copy.
 */
export { buildSeedingJobDefinition, SEEDING_JOB_ID, SEED_RUN_STEP } from "@supra/reg";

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

/** Issue #7654 — the migration job's definition, ensured like seeding. */
export async function ensureMigrationJobDefinition(
  control: JobPipelineControl,
  cadenceMinutes: number,
): Promise<string> {
  return ensureCatalogueJobDefinition(
    control,
    buildMigrationJobDefinition(cadenceMinutes),
    MIGRATION_JOB_ID,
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
  /** Raw AGENT_DB binding for the migration job step. */
  agentDb?: unknown;
  /** SupraSet settings store for smart-seeded global defaults (#7827 item 5); absent = settings area skipped by name in counts. */
  settingsStore?: SupraSetSettingsStore;
  /** Generated seed index override (tests); default the generated SEED_INDEX (#7827 item 4). */
  seedIndex?: readonly SeedSetEntry[];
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
    settingsStore: createSupraSetSettingsStore(
      (env as { AGENT_DB?: unknown }).AGENT_DB as never,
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
  /** Catalogue definitions inserted by smart seeding. */
  definitionsWritten: number;
  definitionsTotal: number;
  /** Per-area expected-vs-actual counts (the verified proof). */
  areas: SeedAreaResult[];
  /** Retired definitions whose schedules were disabled (of the 16 retired). */
  retiredDisabled: number;
  /** The drift the run started from. */
  driftBefore: FeedPipelineSeedDrift;
  /** Seed sets provisioned, in generated-index dependency order (#7827 item 4). */
  seedSets: Array<{ id: string; owner: string; version: number }>;
  /** SupraSet smart-seeding plan executed this run (#7827 item 5). */
  settingsSeeded: SmartSeedPlan;
  /** Legacy data transforms executed this run (#7827 item 2). */
  legacyTransforms: LegacyTransformCounts;
  /** Smart-seeding plan executed per area (#7827 item 5). */
  areaPlans: Record<string, SmartSeedPlan>;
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
 * enrich/analyze/generate/deliver/chain (4 each) + migration
 * (1) + seeding (1) = 35, in logical sequence. One list, built from the family
 * builders — the same definitions the catalogue gateway lists.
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
  // plus migration + seeding. One list, logical sequence at read.
  return buildJobDefinitionSeedRows(env, [
    buildMigrationJobDefinition(cadenceMinutes),
    buildSeedingJobDefinition(cadenceMinutes),
  ]).map((row) => row.definition.rawConfig);
}

/**
 * Run the seeding job (#7654, #7827 items 3+4+5): SupraReg
 * mechanism executed by SupraFlo. Provisioning consumes the
 * generated seed index — seed sets run dependencies-first, an
 * index entry with no handler refuses by name
 * (`SEED_SET_UNHANDLED`), never silently skipped. Empty->insert
 * per area with verified counts; SupraSet defaults smart-seed
 * (one table, provenance, operator rows preserved). The job
 * catalogue definitions area self-seeds last. Retired
 * definitions in a non-empty store still get schedules disabled.
 */
export async function runSeedingJob(
  deps: SeedingStepDeps,
): Promise<SeedingRunCounts> {
  const nowIso = new Date().toISOString();
  const { providerConfigStore, definitionsStore, env, feedJobConfig } = deps;
  const seedSets = orderSeedSets(deps.seedIndex ?? SEED_INDEX);
  // #7827 item 2: legacy data transforms first — migrations are
  // structure-only and retain *_legacy tables; seeding copies/
  // transforms (key-splitting incl.), count-verifies, drops them,
  // before any seed area writes into the new-shape tables.
  const legacyTransforms: LegacyTransformCounts = deps.agentDb
    ? await runLegacySeedTransforms(deps.agentDb as Parameters<typeof runLegacySeedTransforms>[0])
    : { transforms: [], strategiesKindUpdated: 0 };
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

  // #7827 item 5: every seed area smart-seeds through the one
  // planner against one-table provenance — insert new, update
  // seed-owned unmodified, delete removed unmodified, preserve
  // operator rows. No empty->insert area remains.
  const areaPlans: Record<string, SmartSeedPlan> = {};
  const smartArea = async (
    area: (typeof SPINE_SEED_AREAS)[number],
    version: number,
  ): Promise<SeedAreaResult> => {
    const before = await deps.seedRowStore!.count(area.table);
    const plan = await applySmartSeedRows(area, deps.seedRowStore!, version);
    areaPlans[area.name] = plan;
    const after = await deps.seedRowStore!.count(area.table);
    return {
      name: area.name, table: area.table, expected: area.rows.length,
      before, inserted: plan.insert.length, after,
      action: plan.insert.length + plan.update.length > 0 ? "inserted" : "skipped-non-empty",
    };
  };
  // Providers/routes without a row store (in-memory host): the
  // same planner, provenance unknown so existing rows preserve
  // and only missing rows insert through the provider store.
  const providerAreaFallback = async (
    area: typeof PROVIDER_SEED_AREA,
    existingIds: string[],
    insertMissing: () => Promise<void>,
  ): Promise<SeedAreaResult> => {
    const desiredIds = area.rows.map((row) => String(row[0]));
    const plan = planSmartSeed(
      desiredIds.map((id) => ({ id, hash: seedContentHash(id) })),
      existingIds.map((id) => ({
        id, hash: seedContentHash(id), seedHash: null, operatorModified: false,
      })),
    );
    areaPlans[area.name] = plan;
    if (plan.insert.length > 0) await insertMissing();
    return {
      name: area.name, table: area.table, expected: area.rows.length,
      before: existingIds.length, inserted: plan.insert.length,
      after: existingIds.length + plan.insert.length,
      action: plan.insert.length > 0 ? "inserted" : "skipped-non-empty",
    };
  };

  // One handler per registered seed set id. A new capability
  // seeds/ registration without a handler here fails the run by
  // name instead of provisioning silently incomplete.
  let settingsSeeded: SmartSeedPlan = { insert: [], update: [], delete: [], preserve: [] };
  const handlers: Record<string, (entry: SeedSetEntry) => Promise<SeedAreaResult[]>> = {
    "suprareg-seeds": async (entry) => {
      if (!deps.seedRowStore) return [];
      const results: SeedAreaResult[] = [];
      for (const area of SPINE_SEED_AREAS) {
        results.push(await smartArea(area, entry.version));
      }
      return results;
    },
    // Capability routes FK-reference providers, so routes seed
    // after providers inside this handler (FK order, cold DB).
    "supratap-seeds": async (entry) => {
      if (deps.seedRowStore) {
        return [
          await smartArea(PROVIDER_SEED_AREA, entry.version),
          await smartArea(CAPABILITY_ROUTE_SEED_AREA, entry.version),
        ];
      }
      return [
        await providerAreaFallback(
          PROVIDER_SEED_AREA,
          (await providerConfigStore.listProviderConfigs()).map((r) => r.id),
          async () => { await providerConfigStore.seedProviderConfigs(); },
        ),
        await providerAreaFallback(
          CAPABILITY_ROUTE_SEED_AREA,
          (await providerConfigStore.listCapabilityRoutes()).map((r) => r.capability),
          async () => { await providerConfigStore.seedCapabilityRoutes(); },
        ),
      ];
    },
    "supraset-seeds": async (entry) => {
      if (!deps.settingsStore) return [];
      settingsSeeded = await deps.settingsStore.applySeedSettings(
        "global",
        SUPRASET_GLOBAL_SEED_SETTINGS,
        entry.version,
      );
      areaPlans.settings = settingsSeeded;
      const stored = await deps.settingsStore.listSettings("global");
      const missing = SUPRASET_GLOBAL_SEED_SETTINGS.filter(
        (d) => stored[d.key] === undefined,
      );
      if (missing.length > 0) {
        throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
          `SEED_COUNT_MISMATCH: seed area "settings" expected ${SUPRASET_GLOBAL_SEED_SETTINGS.length} persisted rows, missing ${missing.map((m) => m.key).join(", ")} after smart seed — refusing to report seeding success.`,
        );
      }
      return [{
        name: "settings",
        table: "agent_mcp_settings",
        expected: SUPRASET_GLOBAL_SEED_SETTINGS.length,
        before: settingsSeeded.preserve.length + settingsSeeded.update.length,
        inserted: settingsSeeded.insert.length,
        after: SUPRASET_GLOBAL_SEED_SETTINGS.length,
        action: settingsSeeded.insert.length > 0 ? "inserted" : "skipped-non-empty",
      }];
    },
    // #7827 item 1: SupraRes file definitions are seed data; the
    // seeding run validates the whole set (references resolve) and
    // count-verifies it. D1 load stays the catalog load path.
    "suprares-seeds": async () => {
      validateFileDefinitions();
      return [{
        name: "catalogDefinitions",
        table: "catalog_file_definitions",
        expected: CATALOG_FILE_DEFINITIONS.length,
        before: CATALOG_FILE_DEFINITIONS.length,
        inserted: 0,
        after: CATALOG_FILE_DEFINITIONS.length,
        action: "skipped-non-empty",
      }];
    },
    // #7827 item 1: migration + deliver definitions ride the
    // definitions area (supraflo-seeds, below); these handlers
    // count-verify their definitions are in the seeded catalogue.
    "suprapod-seeds": async () => {
      const present = catalogue.some(
        (raw) => resolveJobDefinition(raw).jobId === MIGRATION_JOB_ID,
      );
      if (!present) {
        throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
          `SEED_COUNT_MISMATCH: seed area "migrationDefinition" expected ${MIGRATION_JOB_ID} in the definitions catalogue — refusing to report seeding success.`,
        );
      }
      return [{
        name: "migrationDefinition", table: "job_pipeline_definitions",
        expected: 1, before: 1, inserted: 0, after: 1,
        action: "skipped-non-empty",
      }];
    },
    "suprapub-seeds": async () => {
      const deliver = buildAllDeliverPipelineJobDefinitions(env);
      const ids = new Set(catalogue.map((raw) => resolveJobDefinition(raw).jobId));
      const missing = deliver
        .map((raw) => resolveJobDefinition(raw).jobId)
        .filter((id) => !ids.has(id));
      if (missing.length > 0) {
        throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
          `SEED_COUNT_MISMATCH: seed area "deliverDefinitions" missing ${missing.join(", ")} in the definitions catalogue — refusing to report seeding success.`,
        );
      }
      return [{
        name: "deliverDefinitions", table: "job_pipeline_definitions",
        expected: deliver.length, before: deliver.length, inserted: 0,
        after: deliver.length, action: "skipped-non-empty",
      }];
    },
    // Definitions smart-seed runs after the handler loop (it needs
    // every seed set ordered first); this handler registers the set
    // so an unregistered definitions area cannot provision silently.
    "supraflo-seeds": async () => [],
    // #7951: count-verified handlers for the 10 capability seed
    // homes registered after the first seven (one map, spread).
    ...CAPABILITY_SEED_HANDLERS,
  };

  const areas: SeedAreaResult[] = [];
  for (const entry of seedSets) {
    const handler = handlers[entry.id];
    if (!handler) {
      throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
        `SEED_SET_UNHANDLED: generated seed index entry "${entry.id}" (owner ${entry.owner}, ${entry.path}) has no provisioning handler — refusing to provision incomplete.`,
      );
    }
    areas.push(...(await handler(entry)));
  }

  // Definitions smart-seed through the same planner: provenance
  // stamps live on job_pipeline_definitions itself; a removed
  // seed-owned definition is schedule-disabled, never row-deleted
  // (append-only version history FK-references it).
  const definitionsVersion =
    seedSets.find((e) => e.id === "suprareg-seeds")?.version ?? 1;
  const storedBefore = await definitionsStore.listDefinitions();
  const provenance = new Map(
    (deps.seedRowStore
      ? await deps.seedRowStore.listSeedProvenance("job_pipeline_definitions", "job_id")
      : []
    ).map((row) => [row.id, row]),
  );
  const desiredDefinitions = catalogue.map((raw) => {
    const resolved = resolveJobDefinition(raw);
    return {
      id: resolved.jobId,
      raw,
      hash: seedContentHash(JSON.stringify(raw)),
    };
  });
  const definitionsPlan = planSmartSeed(
    desiredDefinitions.map((d) => ({ id: d.id, hash: d.hash })),
    storedBefore.map((stored) => ({
      id: stored.jobId,
      hash: seedContentHash(JSON.stringify(stored.rawConfig)),
      seedHash: provenance.get(stored.jobId)?.seedHash ?? null,
      operatorModified: provenance.get(stored.jobId)?.operatorModified ?? false,
    })),
  );
  areaPlans.definitions = definitionsPlan;
  const desiredById = new Map(desiredDefinitions.map((d) => [d.id, d]));
  const storedBeforeById = new Map(storedBefore.map((d) => [d.jobId, d]));
  for (const id of [...definitionsPlan.insert, ...definitionsPlan.update]) {
    const desired = desiredById.get(id)!;
    await definitionsStore.saveDefinition(
      toJobDefinition(desired.raw, storedBeforeById.get(id) ?? null, nowIso),
    );
    await deps.seedRowStore?.stampSeedProvenance(
      "job_pipeline_definitions", "job_id", id, desired.hash, definitionsVersion,
    );
  }
  // Adoption: stamp identical pre-provenance definitions seed-owned.
  for (const id of definitionsPlan.preserve) {
    const desired = desiredById.get(id);
    const stored = storedBeforeById.get(id);
    if (desired && stored && !provenance.get(id)?.seedHash
        && seedContentHash(JSON.stringify(stored.rawConfig)) === desired.hash) {
      await deps.seedRowStore?.stampSeedProvenance(
        "job_pipeline_definitions", "job_id", id, desired.hash, definitionsVersion,
      );
    }
  }
  const storedAfter = await definitionsStore.listDefinitions();
  const missingDefinitions = desiredDefinitions.filter(
    (d) => !storedAfter.some((stored) => stored.jobId === d.id),
  );
  if (missingDefinitions.length > 0) {
    throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
      `SEED_COUNT_MISMATCH: seed area "definitions" expected ${desiredDefinitions.length} persisted rows, missing ${missingDefinitions.map((d) => d.id).join(", ")} after smart seed — refusing to report seeding success.`,
    );
  }
  areas.push({
    name: "definitions",
    table: "job_pipeline_definitions",
    expected: catalogue.length,
    before: storedBefore.length,
    inserted: definitionsPlan.insert.length,
    after: storedAfter.length,
    action:
      definitionsPlan.insert.length + definitionsPlan.update.length > 0
        ? "inserted"
        : "skipped-non-empty",
  });

  // Retired rows: disable schedules so a stored copy never fires
  // (safety write, not a seed upsert).
  let retiredDisabled = 0;
  const storedById = new Map(
    (await definitionsStore.listDefinitions()).map((d) => [d.jobId, d]),
  );
  for (const retiredId of [
    NASDAQ100_UNIVERSE_JOB_ID,
    ...RETIRED_FEED_JOB_SEEDS.map((r) => r.jobId),
    ...definitionsPlan.delete,
  ]) {
    if (
      !driftBefore.retiredLive.includes(retiredId) &&
      !definitionsPlan.delete.includes(retiredId)
    ) continue;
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
      (areaPlans.definitions?.insert.length ?? 0) +
      (areaPlans.definitions?.update.length ?? 0) +
      definitionsBackfilled,
    definitionsTotal: catalogue.length,
    areas,
    retiredDisabled,
    driftBefore,
    seedSets: seedSets.map((e) => ({ id: e.id, owner: e.owner, version: e.version })),
    settingsSeeded,
    legacyTransforms,
    areaPlans,
  };
}
