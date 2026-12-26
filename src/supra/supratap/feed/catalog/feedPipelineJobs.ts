/**
 * Issue #3535 (Pipeline J2, epic #3533) — the feed jobs as J1
 * pipeline jobs: definitions, the step library the runs execute,
 * name resolution for the copilot/UX surfaces, and the merged
 * status view. This module is the composition point between the
 * two landed foundations it evolves — it builds nothing parallel:
 *
 * - The J1 job pipeline (#3534): every feed job is a job
 *   DEFINITION (configuration alone) on the one control plane
 *   (JobPipelineControl) — schedulable, configurable, manageable
 *   (run / pause / resume-from-checkpoint / cancel / retry) and
 *   stage-addressable through the uniform operations, in every
 *   execution mode the engine supports.
 * - The #3530 feed machinery (feedJobs.ts): the step a feed job
 *   runs IS the #3530 run — the provider port fetch, the stored
 *   index-list universe, persistence through the capture-wired
 *   adapter into the feed-dataset store (the platform's local
 *   copy). A pipeline run and the S1 route run are the same work
 *   through two dispatch surfaces (#3514 uniformity); the run id
 *   the engine mints is the run id the captures and the dataset
 *   artifact carry, so every record of a run names the same run.
 *
 * The Nasdaq provider declares screenUniverse only (no quotes
 * legs), so the Nasdaq-100 universe job is the seventh job: its
 * step runs the platform's index-refresh producer (#1980) for
 * nasdaq100 — the stored index list IS the platform's persisted
 * Nasdaq-100 universe copy, the copy every quotes job reads.
 */
import type { DataProvider, DataProviderId, IndexId } from "../../../../trading";
import type {
  BrokerOptionChain,
  BrokerOptionExpireDate,
  Env,
} from "../../../../types";
import type { IndexListStore } from "../../../../data/indexListPorts";
import type {
  FeedDatasetArtifact,
  FeedDatasetStore,
  FeedOptionsChainRow,
} from "../ports/feedDatasetPorts";
import type { FeedProviderWiringDeps } from "../pipeline/feedProviderWiring";
import { resolveProviderDataset } from "../../../../config/vocabulary";
import {
  buildFeedJobRegistry,
  buildFeedStatus,
  resolveRunUniverse,
  runFeedFundamentalsJob,
  runFeedJob,
  runFeedOptionsChainsJob,
  runFeedSentimentJob,
  runFeedTechnicalsJob,
  FEED_JOB_CODES,
  FEED_JOB_DEFAULTS,
  type FeedJobDefinition,
  type FeedJobRegistry,
  type FeedRunResult,
  type FeedStatusView,
} from "../pipeline/feedJobs";
import {
  INDEX_REFRESH_INDICES,
  executeIndexListRefreshJob,
  type IndexListJobResult,
} from "../../core/indexListJob";
import {
  FEED_JOB_SEEDS,
  RETIRED_FEED_JOB_ALIASES,
  RETIRED_FEED_JOB_SEEDS,
} from "../../seeds/feedJobs";
import type { ResolvedFeedJobConfig } from "../config/feedJobConfig";
import {
  FeedJobTimeoutError,
  resolveFeedJobTimeouts,
  withFeedDeadline,
  type FeedJobTimeouts,
} from "../config/feedJobTimeouts";
import type { IndexListFetchService } from "../../core/indexListProducer";
import type {
  JobDefinition,
  JobDefinitionStore,
  JobPipelineStores,
} from "../../../../data/jobPipelinePorts";
import { createInMemoryJobPipelineStores } from "../../../../data/inMemoryJobPipelineAdapter";
import { createLayeredJobDefinitionStore } from "../../../../data/layeredJobDefinitionStore";
import type {
  JobPipelineControl,
  JobStatusView,
} from "../../../supraflo/core/jobPipelineEngine";
import { withSchedulePreserved } from "../../../supraflo/core/jobPipelineEngine";
import {
  JobPipelineError,
  resolveJobDefinition,
} from "../../../supraflo/core/jobPipelineConfig";
import {
  createBuiltinStepRegistry,
  JobStepRegistry,
  refuseGoalScreenParam,
  type JobStepContext,
} from "../../../supraflo/core/jobPipelineSteps";

/** The step names a feed job's configuration references. */
export const FEED_PULL_STEP = "feed.pull";
export const FEED_UNIVERSE_STEP = "feed.universe";
/**
 * #7245 — the collation step: merges a sharded options-chains
 * run's per-unit partial artifacts into the ONE merged dataset
 * artifact (the collate child of a sharded options-chains
 * definition). Monolith jobs never carry it.
 */
export const FEED_COLLATE_STEP = "feed.collate";

/**
 * #7245 — the static shard keys for an options-chains run:
 * `s0`..`sN-1` from the configured shard count. Static labels
 * only: the step partitions the CURRENT universe round-robin
 * over them (feedShardSymbols), so the definition never
 * enumerates a universe that changes over time.
 */
export function optionsChainsShardKeys(count: number): string[] {
  const n = Math.max(1, Math.floor(count));
  return Array.from({ length: n }, (_, i) => `s${i}`);
}

/**
 * @deprecated #6799 — the standalone Nasdaq-100 universe job is
 * subsumed by the wikipedia group job (`wikipedia-universe`).
 * Superseded by src/supra/supratap/feed/catalog/feedPipelineJobs.ts
 * (`buildUniverseJobDefinition`: `wikipedia-universe` /
 * `holdings-universe` / `listings-universe`). The
 * constant stays exported for the deprecated builder below and
 * for lineage pins; no new definition uses it. See
 * docs/architecture/planning/transition/deprecations.md.
 */
export const NASDAQ100_UNIVERSE_JOB_ID = "nasdaq-nasdaq100-universe";

/** One catalog entry: how the surfaces name and find a feed job. */
export interface FeedPipelineCatalogEntry {
  jobId: string;
  sourceId: DataProviderId;
  dataset: string;
  /** The family a surface groups by (e.g. "nasdaq100"); absent = not in a named family. */
  family?: string;
  /** The declared consumers of this dataset (surface copy; the validated graph is #6049). */
  consumers?: readonly string[];
  label: string;
  /** Lower-case name fragments the copilot/UX resolution accepts. */
  aliases: readonly string[];
  /**
   * #6799 — universe jobs only: the indices the job refreshes
   * (one job per refresh group, parameter = its index set).
   * Absent = not a universe job.
   */
  indices?: readonly IndexId[];
  /**
   * #6799 — universe jobs only: the initial schedule cadence
   * in minutes (the file default; a D1 feed-job config row
   * `feedJob:<jobId>:cadenceMinutes` overrides it for a NEW
   * definition — the stored schedule of an existing definition
   * is operator configuration).
   */
  cadenceMinutes?: number;
}

/**
 * The feed-job catalog — every pipeline feed job, in surface
 * order. The first six are #3530 feed jobs (feedJobs.ts registry);
 * the seventh is the universe job defined below.
 */
/**
 * The feed-job catalog — every pipeline feed job, in surface
 * order. Derived from the ONE seed list (`FEED_JOB_SEEDS`,
 * `src/supra/supratap/seeds/feedJobs.ts`, supratap-SW-1, #7523): the seed
 * file lists which feed jobs exist, and this catalogue is that
 * list in surface shape — no second catalogue, no drift between
 * the two. The 15 fixed-universe Yahoo quotes jobs retired in
 * #7523 are absent here by construction; their names still
 * resolve through `RETIRED_FEED_JOB_ALIASES` (see
 * `resolveFeedJobWithUniverse`).
 */
export const FEED_PIPELINE_CATALOG: readonly FeedPipelineCatalogEntry[] =
  FEED_JOB_SEEDS.map((seed) => ({
    jobId: seed.jobId,
    sourceId: seed.sourceId,
    dataset: seed.dataset,
    ...(seed.family ? { family: seed.family } : {}),
    ...(seed.consumers ? { consumers: seed.consumers } : {}),
    label: seed.label,
    aliases: seed.aliases,
    ...(seed.indices ? { indices: seed.indices } : {}),
    ...(seed.cadenceMinutes !== undefined
      ? { cadenceMinutes: seed.cadenceMinutes }
      : {}),
  }));

/**
 * Resolve a surface's name for a feed job ("Yahoo", "Alpaca",
 * "Nasdaq-100", "SP100", "fundamentals", an exact job id) to the
 * catalog entry. Exact job ids win; then exact aliases; then a
 * unique alias the query contains. Ambiguous or unknown names
 * return null — the caller refuses by name rather than guessing
 * (the #2144 no-silent-substitution rule, applied to job names).
 */
export function resolveFeedJob(
  query: string,
): FeedPipelineCatalogEntry | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const byId = FEED_PIPELINE_CATALOG.find((e) => e.jobId === q);
  if (byId) return byId;
  const exact = FEED_PIPELINE_CATALOG.filter((e) =>
    e.aliases.some((a) => a === q),
  );
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const containing = FEED_PIPELINE_CATALOG.filter((e) =>
    e.aliases.some((a) => q.includes(a)),
  );
  return containing.length === 1 ? containing[0] : null;
}

/**
 * Issue #7523 — resolve a feed-job name to its catalog entry AND
 * the universe a run of it must pull. A retired fixed-universe
 * name (a retired job id, or any alias it answered to) resolves to
 * the ONE parameterized Yahoo quotes job with the universe the
 * retired job used to name — so `sp500` still pulls the S&P 500
 * list, through the parameterized job, never a second definition.
 *
 * The retired map is checked FIRST: `resolveFeedJob`'s
 * containing-rule would otherwise match a retired query against a
 * kept alias it contains ("yahoo sp500" contains "yahoo") and
 * return the parameterized job WITHOUT the universe — a silent
 * wrong-universe run. A caller that names a universe explicitly
 * in its run inputs wins over the retired map's universe (the
 * door applies that precedence, not this resolver).
 */
export function resolveFeedJobWithUniverse(
  query: string,
): { entry: FeedPipelineCatalogEntry; universe?: string; label?: string } | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const retired = RETIRED_FEED_JOB_ALIASES[q];
  if (retired) {
    const entry = FEED_PIPELINE_CATALOG.find((e) => e.jobId === retired.jobId);
    if (!entry) return null;
    return { entry, universe: retired.universe, label: retired.label };
  }
  const entry = resolveFeedJob(query);
  return entry ? { entry } : null;
}

/** The raw J1 definition (configuration alone) for one #3530 feed job. */
export function buildFeedPipelineJobDefinition(
  def: FeedJobDefinition,
  // #7245 — the options-chains shard count (the resolved config's
  // per-job value when the caller has it; absent ⇒ the file
  // default, 100). Read only for dataset "options-chains".
  optionsChainsShards?: number,
): unknown {
  const root: Record<string, unknown> = {
    kind: "feed",
    steps: [{ step: FEED_PULL_STEP, params: { feedJobId: def.id } }],
    inputs: { sources: [def.sourceId], datasets: [def.dataset] },
    schedule: {
      enabled: true,
      interval: `every ${def.cadenceMinutes} minutes`,
    },
  };
  // #7245 — options-chains ONLY (the three chains sources):
  // the monolith leg cannot complete inside its 240s bound
  // (≈40,000 provider calls over 101 symbols, sequential), so
  // the root fans out over static shard labels and a monolith
  // collate child merges the units' partial artifacts into the
  // ONE dataset artifact latestUsable serves. The units run
  // concurrently under the engine's own fan-out cap
  // (maxParallelShards, default 4 — stageMaxParallel); the
  // schedule stays on the root. Every other dataset keeps the
  // exact flat monolith definition above.
  if (def.dataset === "options-chains") {
    const shards = optionsChainsShardKeys(
      optionsChainsShards ?? FEED_JOB_DEFAULTS.optionsChainsShards,
    );
    // The pull step's params carry the same shard list the
    // processing declares: unitPartitionSymbols falls back to
    // string entries in ctx.params.shards when the host's
    // shardsFor read returns none (a definitions store the run
    // never ensured — the #4065 residency harness reads a
    // different store than the control executes), so a unit
    // partitions correctly instead of silently pulling the
    // whole universe 100 times over. The list is declared once
    // (processing.shards) and referenced here, never a second
    // enumeration of the universe.
    root.steps = [{ step: FEED_PULL_STEP, params: { feedJobId: def.id, shards: [...shards] } }];
    root.processing = { shards };
    root.executionMode = { shape: "sharded", concurrency: "parallel" };
    // The collate child MUST declare its own monolith mode:
    // a child without one inherits the root's sharded mode
    // (effectiveMode merges the root mode over the node's), so
    // the collation would fan out once per shard key — twelve
    // merges, each pruning the partials the next one still
    // needs, and latestUsable ending on the last (smallest)
    // merge. One monolith unit reads the whole byShard hand-off.
    root.children = [
      {
        kind: "feed",
        steps: [{ step: FEED_COLLATE_STEP, params: { feedJobId: def.id } }],
        inputs: { sources: [def.sourceId], datasets: [def.dataset] },
        executionMode: { shape: "monolith", concurrency: "sequential" },
      },
    ];
  }
  return {
    jobId: def.id,
    name: `Feed — ${def.sourceId} ${def.dataset} (${def.universe.label})`,
    root,
  };
}

/**
 * #6799 — the raw J1 definition for one universe job: one
 * `feed.universe` step over the job's index set, on the given
 * cadence. One job per refresh group, parameter = its indices.
 */
export function buildUniverseJobDefinition(
  jobId: string,
  label: string,
  indices: readonly IndexId[],
  cadenceMinutes: number,
): unknown {
  return {
    jobId,
    name: `Feed — ${label}`,
    root: {
      kind: "feed",
      steps: [{ step: FEED_UNIVERSE_STEP, params: { indices: [...indices] } }],
      inputs: { sources: ["nasdaq"], datasets: ["universe"] },
      schedule: { enabled: true, interval: `every ${cadenceMinutes} minutes` },
    },
  };
}

/**
 * @deprecated #6799 — the standalone Nasdaq-100 universe job is
 * subsumed by the wikipedia group job (`wikipedia-universe`, §5).
 * Superseded by src/supra/supratap/feed/catalog/feedPipelineJobs.ts
 * (`buildUniverseJobDefinition`: `wikipedia-universe` /
 * `holdings-universe` / `listings-universe`).
 * Kept as a thin wrapper so the retired definition's shape stays
 * constructible (the ensure path redefines a stored copy with its
 * schedule disabled); no new definition uses it. See
 * docs/architecture/planning/transition/deprecations.md.
 */
export function buildNasdaqUniverseJobDefinition(cadenceMinutes: number): unknown {
  return buildUniverseJobDefinition(
    NASDAQ100_UNIVERSE_JOB_ID,
    "Nasdaq-100 universe (stored index list)",
    ["nasdaq100"],
    cadenceMinutes,
  );
}

/** Every raw feed-job definition, in catalog order. */
export function buildAllFeedPipelineJobDefinitions(
  env: Record<string, string | undefined>,
  // #6799 — the resolved feed-job config, when the caller
  // resolved it: its merged knobs (env > D1 row > file
  // default) build the registry, so a D1 cadence edit sets
  // the stored schedule interval of a NEW definition. The
  // stored schedule of an existing definition is still
  // operator configuration (withSchedulePreserved).
  feedJobConfig?: ResolvedFeedJobConfig,
): unknown[] {
  const registry = buildFeedJobRegistry(
    feedJobConfig ? feedJobConfig.mergedKnobs(env) : env,
  );
  const definitions: unknown[] = FEED_PIPELINE_CATALOG.map((entry) => {
    // #6799 — a universe job is one `feed.universe` step over its
    // index set. Its cadence resolves env knob > D1 row > the
    // catalog's file default, through the same snapshot the
    // registry uses — a D1 cadence edit sets the stored schedule
    // interval of a NEW definition (an existing definition's
    // stored schedule is operator configuration).
    if (entry.dataset === "universe") {
      const indices = entry.indices ?? ["nasdaq100"];
      const cadenceMinutes =
        feedJobConfig?.cadenceMinutes(entry.jobId) ??
        entry.cadenceMinutes ??
        FEED_JOB_DEFAULTS.cadenceMinutes;
      return buildUniverseJobDefinition(
        entry.jobId,
        entry.label,
        indices,
        cadenceMinutes,
      );
    }
    const def = registry.get(entry.jobId);
    if (!def) {
      throw new Error(
        `Feed catalog entry "${entry.jobId}" has no #3530 feed job registered — the catalog and the registry have drifted.`,
      );
    }
    // #7245 — an options-chains definition shards over the
    // resolved per-job count (env > D1 row > file default);
    // every other dataset keeps its flat monolith definition.
    return entry.dataset === "options-chains"
      ? buildFeedPipelineJobDefinition(
          def,
          feedJobConfig?.optionsChainsShards(entry.jobId),
        )
      : buildFeedPipelineJobDefinition(def);
  });
  return definitions;
}

/**
 * #7422 — the ONE decision point for the definitions dependency:
 * whether a run reads/writes the stored D1 definitions registry
 * at all.
 *
 * ON (`useStoredDefinitions === true`): the D1 stores pass
 * through unchanged — today's behavior (ensure sync, stored
 * schedules preserved, operator reconfiguration persisted).
 *
 * OFF (the default, including an unresolved config): the control
 * is composed with a fresh in-memory definitions store and the
 * D1 definitions store is never touched — no read, no write, no
 * try-D1-then-file fallback. The shared ensure seeds the memory
 * store from every family's file catalogue (see
 * ensureFeedPipelineJobs and its siblings); the engine then reads
 * exactly what the file declares.
 *
 * This is explicit, switched composition — never a silent
 * fallback: the in-memory store is constructed here, behind the
 * switch, and only here. Instances, artifacts, and the run
 * journal stay on the D1 stores: they are the job's run data,
 * not the definitions registry. The generic engine is unchanged;
 * only the composition changes.
 *
 * Consequence, stated not silently expanded: while OFF, the
 * definitions of EVERY family on this host come from their file
 * catalogues — the shared ensure seeds them all into the same
 * memory store, because it is the one ensure every host entry
 * point runs and any D1 touch in it would put the definitions
 * read back on the feed run path. A stored operator schedule or
 * reconfiguration is ignored while OFF and resumes when the
 * switch turns ON — the D1 rows are untouched, never deleted.
 * An operator-defined job (definePipelineJobFromSpec) lives only
 * in memory while OFF.
 */
export function feedFirstPipelineStores(
  stores: JobPipelineStores,
  useStoredDefinitions: boolean,
  // Issue #7523 — the file-composed fallback store, when the caller
  // built one (createFileFeedDefinitionsStore): switch ON then reads
  // DB-first with file fallback (the layered store), so an emptied
  // D1 never fails a run. Absent ⇒ today's behavior exactly
  // (D1 as-is), so a caller that never builds the fallback is
  // undisturbed.
  fileDefinitions?: JobDefinitionStore,
): JobPipelineStores {
  if (useStoredDefinitions) {
    if (!fileDefinitions) return stores;
    return {
      ...stores,
      definitions: createLayeredJobDefinitionStore(
        stores.definitions,
        fileDefinitions,
      ),
    };
  }
  const memory = createInMemoryJobPipelineStores();
  return { ...stores, definitions: memory.definitions };
}

/**
 * Issue #7523 (supratap-SW-1) — the file-composed definitions store: every
 * feed job from the ONE seed list, resolved once into `JobDefinition`
 * objects over a plain map. Synchronous construction, async seam —
 * the store is built at host composition, before any run, so no
 * control or define call is involved. Version 1, no history: the
 * file overlay has no versions (the D1 primary owns history), and
 * `saveDefinition` writes into the overlay only when a caller
 * explicitly defines against it — the runtime never does (the
 * seeding job defines into D1 through its own D1-backed control).
 */
export function createFileFeedDefinitionsStore(
  env: Record<string, string | undefined>,
  feedJobConfig?: ResolvedFeedJobConfig,
  // Issue #7523 — extra raw definitions to compose alongside the
  // feed jobs (the seeding job's own definition, built by SupraFlo):
  // the fallback store is the host's file-composed definitions
  // store, and a job the host must resolve from file belongs in
  // it, never in a second store.
  extraRawDefinitions?: readonly unknown[],
): JobDefinitionStore {
  const byId = new Map<string, JobDefinition>();
  const nowIso = new Date().toISOString();
  for (const raw of [
    ...buildAllFeedPipelineJobDefinitions(env, feedJobConfig),
    ...(extraRawDefinitions ?? []),
  ]) {
    const resolved = resolveJobDefinition(raw);
    const definition: JobDefinition = {
      jobId: resolved.jobId,
      name: resolved.name,
      root: resolved.root,
      rawConfig: raw,
      config: resolved.config,
      version: 1,
      updatedAt: nowIso,
    };
    byId.set(definition.jobId, definition);
  }
  return {
    saveDefinition: async (definition: JobDefinition): Promise<void> => {
      byId.set(definition.jobId, definition);
    },
    getDefinition: async (jobId: string): Promise<JobDefinition | null> => {
      return byId.get(jobId) ?? null;
    },
    getDefinitionVersion: async (): Promise<JobDefinition | null> => null,
    listDefinitions: async (): Promise<JobDefinition[]> => [...byId.values()],
  };
}

/**
 * #7358 — the refresh trigger is self-healing: a universe-job
 * definition whose schedule is disabled is re-enabled here,
 * keeping the stored interval (an operator's re-timing is
 * theirs). No operator path disables a definition's schedule —
 * a pause lives in the unified_schedules row (the tick's
 * declaration filter) or the instance's desiredState — so a
 * disabled schedule can only be a stale code artifact, and the
 * ensure must repair it rather than preserve it forever
 * (withSchedulePreserved alone would keep the trigger dead and
 * nothing would ever surface it). Scoped to the universe jobs:
 * every other feed job keeps the preserve rule, and the retired
 * universe job (not in the catalog) keeps its disable.
 *
 * One implementation for both ensure branches: the stored branch
 * (D1 definitions) and the file-first branch (the control's own
 * in-memory store) both apply it, so a disabled universe trigger
 * is repaired whichever store the host is composed with.
 */
function withUniverseTriggerRepaired<T>(
  raw: unknown,
  effective: T,
  jobId: string,
): T {
  const catalogEntry = FEED_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (catalogEntry?.dataset !== "universe") return effective;
  const rawSchedule = (
    raw as { root?: { schedule?: { enabled?: boolean; interval?: string } } }
  ).root?.schedule;
  const effectiveRoot = (effective as { root?: Record<string, unknown> }).root;
  const effectiveSchedule = effectiveRoot?.schedule as
    | { enabled?: boolean; interval?: string }
    | undefined;
  // Owner 2026-12-10: no default schedule shorter than monthly.
  // The pre-#7523 universe defaults (weekly Wikipedia/listings,
  // daily holdings) are repaired to the file default by drift
  // repair; any other stored interval is operator configuration
  // and is preserved exactly.
  const retiredDefaultInterval =
    jobId === "holdings-universe" ? "every 1440 minutes" : "every 10080 minutes";
  const repairInterval =
    effectiveSchedule?.interval === retiredDefaultInterval &&
    rawSchedule?.interval !== retiredDefaultInterval;
  const repairEnabled =
    rawSchedule?.enabled === true && effectiveSchedule?.enabled === false;
  if (repairInterval || repairEnabled) {
    return {
      ...(effective as Record<string, unknown>),
      root: {
        ...(effectiveRoot ?? {}),
        schedule: {
          ...effectiveSchedule,
          ...(repairEnabled ? { enabled: true } : {}),
          ...(repairInterval ? { interval: rawSchedule?.interval } : {}),
        },
      },
    } as T;
  }
  return effective;
}

/**
 * Ensure every feed job is resolvable on a control plane, skipping
 * definitions whose stored raw configuration already matches
 * (re-declaring on every host boot must not churn definition
 * versions). Returns the job ids ensured, in catalog order.
 *
 * Issue #7523 (supratap-SW-1) — the two branches have different meanings
 * now. File-first (switch OFF): the definitions are composed into
 * the control's in-memory store from the file catalogue (read-only
 * composition — the D1 `stores` are never touched). Stored
 * (switch ON): nothing is written — the seeding job owns every D1
 * definition write, and the layered store resolves a missing
 * stored definition from the file catalogue at read time — so
 * "ensured" on that branch means "resolvable for a run", and the
 * seeding drift is the seed job's own read
 * (listFeedPipelineSeedDrift), not this function's.
 */
export async function ensureFeedPipelineJobs(
  control: JobPipelineControl,
  stores: JobPipelineStores,
  env: Record<string, string | undefined>,
  // #6799 — the resolved feed-job config, when the caller
  // resolved it (see buildAllFeedPipelineJobDefinitions).
  feedJobConfig?: ResolvedFeedJobConfig,
): Promise<string[]> {
  const ensured: string[] = [];
  // #7422 — file-first (switch OFF, the default, including an
  // unresolved config): seed the control's definitions — the
  // in-memory store feedFirstPipelineStores composed — from the
  // file catalogue and return. The D1 `stores` are never touched:
  // no list read, no define, no retired-definition read. The
  // definitions table's state (missing, wrong-shape, or fine)
  // cannot block a run.
  if (feedJobConfig?.useStoredDefinitions !== true) {
    // File-first: the definitions live in the CONTROL's own
    // stores (the in-memory store in production) — the passed D1
    // `stores` are never read. Compare against what the control
    // already holds, exactly as the stored branch does below, so
    // a re-ensure neither churns versions nor reverts a schedule
    // configured in this host lifetime (#3530). The control's
    // read throws job_not_found when absent — that and only that
    // is null here; any other failure propagates.
    for (const raw of buildAllFeedPipelineJobDefinitions(env, feedJobConfig)) {
      const jobId = (raw as { jobId: string }).jobId;
      const existing = await control.getDefinition(jobId).catch((err) => {
        if (err instanceof JobPipelineError && err.code === "job_not_found") {
          return null;
        }
        throw err;
      });
      let effective = withSchedulePreserved(raw, existing);
      // #7358 — same universe-trigger repair as the stored branch
      // below (withUniverseTriggerRepaired): a disabled universe
      // schedule in the control's store is a stale artifact, never
      // an operator pause, so the ensure re-enables it while
      // keeping the interval.
      effective = withUniverseTriggerRepaired(raw, effective, jobId);
      if (
        existing &&
        JSON.stringify(existing.rawConfig) === JSON.stringify(effective)
      ) {
        ensured.push(jobId);
        continue;
      }
      await control.defineJob(effective);
      ensured.push(jobId);
    }
    // #6799 — retire the stored nasdaq100 universe definition,
    // as the stored branch does below, but against the CONTROL's
    // own stores: a copy defined here outlives its catalog entry
    // and registerSchedules enumerates stored definitions, so it
    // is redefined once with its schedule disabled. In production
    // file-first the control never holds the retired copy (it is
    // not in the catalog), so this is a no-op there.
    const retiredNasdaq = await control.getDefinition(NASDAQ100_UNIVERSE_JOB_ID).catch((err) => {
      if (err instanceof JobPipelineError && err.code === "job_not_found") {
        return null;
      }
      throw err;
    });
    if (retiredNasdaq) {
      const raw = retiredNasdaq.rawConfig as {
        root?: { schedule?: Record<string, unknown> };
      } | null;
      const schedule = raw?.root?.schedule;
      if (schedule && schedule.enabled !== false) {
        const disabled = {
          ...((retiredNasdaq.rawConfig as Record<string, unknown>) ?? {}),
          root: {
            ...((raw?.root as Record<string, unknown>) ?? {}),
            schedule: { ...schedule, enabled: false },
          },
        };
        await control.defineJob(disabled);
      }
    }
    return ensured;
  }
  // Issue #7523 (supratap-SW-1) — the stored branch (switch ON) is
  // READ-ONLY: no runtime code writes D1 definition rows. The
  // seeding job owns every D1 write (deploy / SupraTik monthly /
  // on-demand) and reads the drift itself
  // (listFeedPipelineSeedDrift, against the D1 stores — never
  // against this layered composition, whose file fallback would
  // hide every gap). This branch defines nothing: the layered
  // store (feedFirstPipelineStores) resolves a missing stored
  // definition from the file catalogue at read time, so an emptied
  // D1 never fails a run, and every catalogue id is resolvable —
  // that is what "ensured" means on this branch now.
  for (const entry of FEED_PIPELINE_CATALOG) ensured.push(entry.jobId);
  return ensured;
}

/**
 * Issue #7523 — the effective file definition for a stored row:
 * the stored schedule is operator configuration, preserved
 * (withSchedulePreserved, #3530), and a disabled universe trigger
 * is a stale artifact, repaired (#7358). Shared by the drift read
 * below and the seeding job's write, so the two can never
 * disagree about what "stale" means.
 */
export function effectiveFeedJobDefinition<T>(
  raw: unknown,
  existing: JobDefinition | null,
  jobId: string,
): T {
  let effective = withSchedulePreserved(raw, existing);
  effective = withUniverseTriggerRepaired(raw, effective, jobId);
  return effective as T;
}

/** The seeding drift: what the seeding job still has to write. */
export interface FeedPipelineSeedDrift {
  /** Catalogue ids with no stored row (the fallback serves the run; the seed job writes the row). */
  missing: string[];
  /** Stored rows whose raw config differs from the effective file definition. */
  stale: string[];
  /** Retired ids whose stored copy still has its schedule enabled (the seed job disables it). */
  retiredLive: string[];
}

/**
 * Issue #7523 (supratap-SW-1) — read the seeding drift for the feed jobs:
 * one listDefinitions read, no writes. The seeding job calls this
 * against the D1 definitions store to decide what to write. The
 * store MUST be the D1 primary, never a layered composition: the
 * file fallback would hide every gap and report no drift.
 */
export async function listFeedPipelineSeedDrift(
  definitions: JobDefinitionStore,
  env: Record<string, string | undefined>,
  feedJobConfig?: ResolvedFeedJobConfig,
): Promise<FeedPipelineSeedDrift> {
  // #7245 — one list read, not one read per job: the Data Providers
  // panel builds a fresh pipeline control per job per door list, so
  // one GET issues ~700 ensure calls on one binding and the per-job
  // getDefinition was 16,400 SELECTs (~40s of CPU) per request.
  const storedById = new Map(
    (await definitions.listDefinitions()).map((d) => [d.jobId, d]),
  );
  const missing: string[] = [];
  const stale: string[] = [];
  for (const raw of buildAllFeedPipelineJobDefinitions(env, feedJobConfig)) {
    const jobId = (raw as { jobId: string }).jobId;
    const existing = storedById.get(jobId) ?? null;
    if (!existing) {
      missing.push(jobId);
      continue;
    }
    const effective = effectiveFeedJobDefinition(raw, existing, jobId);
    if (JSON.stringify(existing.rawConfig) !== JSON.stringify(effective)) {
      stale.push(jobId);
    }
  }
  // #6799 + #7523 — a stored definition outlives its catalog entry,
  // and registerSchedules enumerates STORED definitions — so a live
  // retired copy would keep firing on its 30-day interval until
  // the seeding job disables its schedule. The check is idempotent:
  // an already-disabled copy is not drift.
  const retiredLive: string[] = [];
  for (const retiredId of [
    NASDAQ100_UNIVERSE_JOB_ID,
    ...RETIRED_FEED_JOB_SEEDS.map((r) => r.jobId),
  ]) {
    const stored = storedById.get(retiredId);
    if (!stored) continue;
    const raw = stored.rawConfig as {
      root?: { schedule?: Record<string, unknown> };
    } | null;
    const schedule = raw?.root?.schedule;
    if (schedule && schedule.enabled !== false) retiredLive.push(retiredId);
  }
  return { missing, stale, retiredLive };
}

/* ------------------------------------------------------------------ */
/* The step library                                                    */
/* ------------------------------------------------------------------ */

/** Host-supplied wiring for the feed steps (one per residency). */
export interface FeedStepDeps {
  /** The #3530 registry the step resolves its job contract from. */
  registry: FeedJobRegistry;
  /**
   * The capture-wired provider for a feed job's source. Undefined
   * ⇒ the step refuses FEED_JOB_NOT_CONFIGURED (a run is never
   * fetched through an unwired, uncaptured path).
   *
   * Issue #5823 (#4437 slice 2): the per-request override the
   * screener's feed deps bind through — the run's own login (the
   * per-login providers fetch as the run's user, never the host's
   * wiring login) and the Yahoo breaker (#1745, screener binds
   * only). The feed step passes no override, so its provider is
   * exactly as before.
   */
  providerFor: (
    def: FeedJobDefinition,
    opts?: Pick<FeedProviderWiringDeps, "userLogin" | "yahooBreaker">,
  ) => DataProvider | undefined;
  /** The stored index-list store (universes). Null ⇒ not configured. */
  universeStore: IndexListStore | null;
  /** The feed-dataset store (the local copy). Null ⇒ not configured. */
  datasetStore: FeedDatasetStore | null;
  /** The index-refresh wiring for the universe step. Null ⇒ not configured. */
  indexRefresh?: {
    store: IndexListStore;
    service: IndexListFetchService;
    /**
     * #7358 — the per-index minimum member counts (the feed-job
     * config's floors, resolved by the host). A refresh through
     * the universe step or the shard-partition hydration passes
     * them on; absent ⇒ no floor for that index, exactly as
     * before.
     */
    minMembersByIndex?: Record<string, number>;
  } | null;
  /**
   * The job's currently configured shard keys (its definition's
   * processing.shards, read at run time so a configureJob patch
   * takes effect on the next run). Hosts wire this from the
   * pipeline definition store; absent ⇒ step params may carry
   * "shards" instead.
   */
  shardsFor?: (jobId: string) => Promise<readonly string[]>;
  /** The acting login threaded into provider run contexts, when the host has one. */
  userLogin?: string;
  /**
   * #3932 — the Worker env the sentiment job classifies
   * through (the #132 classifier needs the AI binding via the
   * gateway port). Optional: a host without it runs the
   * sentiment job honestly unassessed (rows persist with
   * method "unavailable"); the other feed jobs ignore it.
   */
  env?: Env;
  /**
   * #6799 — the resolved feed-job timeouts, when the caller
   * resolved the config (one read path: env > D1 row > file
   * default). Omitted ⇒ the timeouts resolve from env knobs +
   * file defaults, exactly as before. Rides into the runner
   * deps so every feed leg shares it.
   */
  feedJobTimeouts?: FeedJobTimeouts;
  /**
   * #7358 — the resolved freshness budgets, when the caller
   * resolved the config (env > D1 row > file default). Omitted
   * ⇒ the #1852 source-family defaults, exactly as before.
   * Rides into the runner deps so the hydration's staleness
   * check reads the same budget the consumer does.
   */
  feedJobMaxAgeDays?: { wikipedia: number; holdings: number };
  /** The run clock threaded to the runner deps' freshness guard. */
  now?: () => Date;
}

/** The coded refusal every unwired feed step fails its run with. */
export function feedNotConfigured(jobId: string, missing: string): Error {
  return new Error(
    `${FEED_JOB_CODES.jobNotConfigured}: feed job "${jobId}" cannot run on this host — ${missing} is not wired. The run was refused rather than fetching through an unwired path.`,
  );
}

/**
 * Partition the universe for one shard unit: shard keys come
 * from the job's configured processing.shards (the definition
 * order); a unit pulls the symbols whose universe index falls in
 * its partition. Monolith runs (no shardKey) pull the whole
 * universe. Returns null for the whole-universe case.
 */
export function feedShardSymbols(
  universeSymbols: readonly string[],
  shards: readonly string[],
  shardKey: string | null,
): string[] | null {
  if (!shardKey) return null;
  const index = shards.indexOf(shardKey);
  if (index < 0 || shards.length === 0) return null;
  return universeSymbols.filter((_, i) => i % shards.length === index);
}

/**
 * #5955 — this unit's shard-table row: the row in `ctx.params.shards`
 * whose shardId is the unit's shard key, else undefined (monolith,
 * or no row for the key). The one shard-table reader in this file:
 * both `explicitSymbolsFor` (6b0) and `shardUniverseFor` (6b1)
 * read through it, so the two can never disagree on which row is
 * this unit's. Rows are the `WorkflowShard` shape (`{ shardId,
 * universe?, symbols? }`) the screener builder puts on every
 * node's params; a row without the field being read behaves as
 * if the row carried none (the agent then resolves the other
 * field instead).
 */
function shardRowFor(
  ctx: JobStepContext,
): { shardId?: unknown; universe?: unknown; symbols?: unknown } | undefined {
  if (!ctx.shardKey || !Array.isArray(ctx.params.shards)) return undefined;
  return ctx.params.shards.find(
    (entry) =>
      entry !== null &&
      typeof entry === "object" &&
      (entry as { shardId?: unknown }).shardId === ctx.shardKey,
  ) as
    | { shardId?: unknown; universe?: unknown; symbols?: unknown }
    | undefined;
}

/**
 * #5954 — this unit's explicit symbols, read the bespoke way
 * (shardSymbolsFor in screenerPipelineJobs.ts): the shard
 * table's row for this unit's shard key, else the flat list
 * under monolith (or when the row carries no explicit
 * symbols — the agent then resolves the row's universe
 * instead). Items are listing objects ({symbol}) or bare
 * strings; the result is normalized (uppercase, trimmed,
 * deduped). Empty ⇒ the run has no explicit symbols and
 * resolves its universe from the stored list, as before.
 * The helper lives here (not shared with shardSymbolsFor):
 * the bespoke step returns the listing objects and retires
 * in slice 7, while the feed step needs symbol strings — the
 * behavior contract is pinned by tests on both sides.
 */
function explicitSymbolsFor(ctx: JobStepContext): string[] {
  const read = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const item of value) {
      const symbol =
        typeof item === "string"
          ? item
          : item !== null && typeof item === "object"
            ? (item as { symbol?: unknown }).symbol
            : undefined;
      if (typeof symbol === "string") {
        const s = symbol.toUpperCase().trim();
        if (s.length > 0 && !out.includes(s)) out.push(s);
      }
    }
    return out;
  };
  const flat = read(ctx.params.symbols);
  if (!ctx.shardKey) return flat;
  const rowSymbols = read(shardRowFor(ctx)?.symbols);
  if (rowSymbols.length > 0) return rowSymbols;
  return flat;
}

/**
 * #5955 — this unit's shard universe, read the bespoke way
 * (`screenRequestFromParams` in screenerPipelineJobs.ts reads
 * the same row's `universe`): the shard table's row for this
 * unit's shard key, lowercased like the node param below.
 * Undefined ⇒ the unit names no universe of its own (monolith,
 * or a partition shard whose row carries no universe) and the
 * node's `universe` param decides, as before. A shard universe
 * with no stored index list (ETF / LEV_ETF — no `IndexId`)
 * refuses by name in `resolveRunUniverse` below, never a
 * silent default (that coverage is 6b2's slice).
 */
export function shardUniverseFor(ctx: JobStepContext): string | undefined {
  const universe = shardRowFor(ctx)?.universe;
  if (typeof universe !== "string" || universe.trim() === "") return undefined;
  return universe.trim().toLowerCase();
}

/**
 * Issue #6752 — the ONE partition decision every generic step
 * shares. A screener shard-table unit (its row rides
 * `ctx.params.shards`) never re-partitions: feed already
 * decided the unit's scope from the row — the whole universe
 * for a universe row (#5955's feed rule), the row's explicit
 * symbols for a symbols row — so the unit processes its whole
 * input (partitioning a universe shard across the generic
 * job's configured keys silently dropped most of the universe
 * and presented one partition as the run; partitioning an
 * explicit-symbols unit's already-scoped input halves it
 * again). Only a family partition-shard unit (no shard-table
 * row — the feed family's own s0/s1 sharding over a shared
 * whole input) partitions by index over the configured keys;
 * absent configured keys, the shard ids ride string entries
 * in `ctx.params.shards`. Monolith (no shard key) returns
 * null: the whole input.
 */
export function unitPartitionSymbols(
  ctx: JobStepContext,
  configuredShards: readonly string[],
  symbols: readonly string[],
): string[] | null {
  if (!ctx.shardKey) return null;
  if (shardRowFor(ctx) !== undefined) return null;
  const shards =
    configuredShards.length > 0
      ? configuredShards
      : (Array.isArray(ctx.params.shards) ? ctx.params.shards : [])
          .map((entry) =>
            typeof entry === "string"
              ? entry
              : entry !== null &&
                  typeof entry === "object" &&
                  typeof (entry as { shardId?: unknown }).shardId === "string"
                ? ((entry as { shardId: string }).shardId as string)
                : null,
          )
          .filter((id): id is string => id !== null && id.length > 0);
  return feedShardSymbols(symbols, shards, ctx.shardKey);
}

/**
 * #7245 — merge one symbol's chains rows across sharded units
 * into the dataset contract's order: rows sorted by symbol,
 * each row's expiries deduped and ascending, its chains one per
 * eligible expiry (deduped by selectedExpiry, first wins) in
 * ascending-expiry order, fetchErrors unioned. Invents no rows:
 * the merge carries only what the units produced.
 */
export function mergeFeedOptionsChainRows(
  rowsByUnit: readonly (readonly FeedOptionsChainRow[])[],
): FeedOptionsChainRow[] {
  const bySymbol = new Map<string, FeedOptionsChainRow>();
  const expiryMs = (e: BrokerOptionExpireDate): number =>
    Date.UTC(e.year, e.month - 1, e.day);
  const chainMs = (c: BrokerOptionChain): number =>
    c.selectedExpiry ? expiryMs(c.selectedExpiry) : Number.MAX_SAFE_INTEGER;
  const byExpiry = (e: BrokerOptionExpireDate): string =>
    `${e.year}-${e.month}-${e.day}`;
  for (const rows of rowsByUnit) {
    for (const row of rows) {
      const existing = bySymbol.get(row.symbol);
      if (!existing) {
        bySymbol.set(row.symbol, {
          symbol: row.symbol,
          expiries: [...row.expiries],
          chains: [...row.chains],
          fetchErrors: [...row.fetchErrors],
        });
        continue;
      }
      const seenExpiries = new Set(existing.expiries.map(byExpiry));
      for (const expiry of row.expiries) {
        if (!seenExpiries.has(byExpiry(expiry))) {
          seenExpiries.add(byExpiry(expiry));
          existing.expiries.push(expiry);
        }
      }
      const seenChains = new Set(
        existing.chains.map((c) =>
          c.selectedExpiry ? byExpiry(c.selectedExpiry) : "",
        ),
      );
      for (const chain of row.chains) {
        const key = chain.selectedExpiry ? byExpiry(chain.selectedExpiry) : "";
        if (!seenChains.has(key)) {
          seenChains.add(key);
          existing.chains.push(chain);
        }
      }
      const seenErrors = new Set(existing.fetchErrors);
      for (const error of row.fetchErrors) {
        if (!seenErrors.has(error)) {
          seenErrors.add(error);
          existing.fetchErrors.push(error);
        }
      }
    }
  }
  const merged = [...bySymbol.values()];
  for (const row of merged) {
    row.expiries.sort((a, b) => expiryMs(a) - expiryMs(b));
    row.chains.sort((a, b) => chainMs(a) - chainMs(b));
  }
  merged.sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  return merged;
}

/** #7245 — shard keys in run order: `s0`..`sN-1` numerically, any other key lexicographically after. */
export function sortFeedShardKeys(keys: readonly string[]): string[] {
  const rank = (key: string): [number, number, string] => {
    const m = /^s(\d+)$/.exec(key);
    return m ? [0, Number.parseInt(m[1], 10), key] : [1, 0, key];
  };
  return [...keys].sort((a, b) => {
    const [a0, a1, a2] = rank(a);
    const [b0, b1, b2] = rank(b);
    return a0 - b0 || a1 - b1 || (a2 < b2 ? -1 : a2 > b2 ? 1 : 0);
  });
}

/**
 * The feed step registry: the J1 built-ins plus the two feed
 * steps. Hosts compose this wherever a pipeline control plane is
 * built for feed work (the ScheduledAgent host, the workflow
 * residency) — one registry, every residency.
 */
export function createFeedStepRegistry(deps: FeedStepDeps): JobStepRegistry {
  const registry = createBuiltinStepRegistry();

  registry.register(FEED_PULL_STEP, async (ctx: JobStepContext) => {
    // Issue #5886 (6d): the market chain refuses a goalScreen
    // param by name — a goal run belongs on the goalScreen
    // definition, never on this step.
    refuseGoalScreenParam(ctx.params, FEED_PULL_STEP);
    const feedJobId =
      typeof ctx.params.feedJobId === "string" ? ctx.params.feedJobId : "";
    const def = deps.registry.get(feedJobId);
    if (!def) {
      throw new Error(
        `${FEED_JOB_CODES.jobNotFound}: step "${FEED_PULL_STEP}" names feed job "${feedJobId}", which is not in the feed registry.`,
      );
    }
    if (!deps.datasetStore) throw feedNotConfigured(def.id, "the feed-dataset store");
    if (!deps.universeStore) throw feedNotConfigured(def.id, "the index-list (universe) store");
    const provider = deps.providerFor(def);
    if (!provider) {
      // #5494 — an unserved provider × dataset pair refuses by name with the
      // coded refusal and BOTH axes; only a host-side wiring gap (no acting
      // login, no capture residency) is FEED_JOB_NOT_CONFIGURED. Neither branch
      // substitutes another provider for the requested one.
      const pair = resolveProviderDataset(def.sourceId, def.dataset);
      if (!pair.ok) throw new Error(`${pair.code}: ${pair.message}`);
      throw feedNotConfigured(
        def.id,
        `a capture-wired provider for "${def.sourceId}" serving dataset "${def.dataset}"`,
      );
    }

    // #5954 — explicit symbols (the premium path): the unit's
    // own symbols, read the bespoke way (explicitSymbolsFor
    // above — the shard table's row for this unit's shard key,
    // else the flat list). Present ⇒ the run is symbols-fed:
    // the stored list is never consulted, so `resolveRunUniverse`
    // is skipped below (it would refuse "symbols" — no stored
    // list by that name exists) and no partition is computed
    // (the explicit list IS the fetch set). Explicit symbols win
    // over the universe param, exactly as in the bespoke feed
    // stage. Symbols-fed fetching is a quotes-run mode: any
    // other dataset refuses by name rather than fetching a
    // stored list the caller did not name.
    const explicitSymbols = explicitSymbolsFor(ctx);
    const symbolsMode = explicitSymbols.length > 0;
    if (symbolsMode && def.dataset !== "quotes") {
      throw new Error(
        `${FEED_JOB_CODES.symbolsUnsupported}: feed job "${def.id}" (dataset "${def.dataset}") cannot run a symbols-fed fetch; explicit symbols are a quotes-run mode.`,
      );
    }

    // #3930: the run's universe input (a parameterized job —
    // fundamentals, technicals, sentiment): the step param names the stored index
    // list; absent ⇒ the definition's universe. Resolved (and
    // refused by name when unknown or unsupported) BEFORE any
    // refresh or fetch, so the refresh, the shard partition,
    // and the run all read the same list.
    // #5954: in symbols mode there is no stored universe to
    // resolve — the runner resolves the job's default list for
    // the membership check only. A "symbols" universe with no
    // explicit symbols falls through here and refuses by name
    // below, never silently pulling the default list.
    // #5955: the unit's shard universe wins over the node's
    // `universe` param — one job definition serves
    // multi-universe commands, and the run input the runner
    // resolves is the shard's stored list (the quotes jobs are
    // parameterized since #5955, so the input is accepted).
    // Absent ⇒ the node param, as before.
    const shardUniverse = shardUniverseFor(ctx);
    const universeParam =
      shardUniverse ??
      (typeof ctx.params.universe === "string" && ctx.params.universe.trim() !== ""
        ? ctx.params.universe.trim().toLowerCase()
        : undefined);
    const effectiveUniverse = symbolsMode
      ? undefined
      : resolveRunUniverse(def, universeParam);

    // #3976: hydration lives in the RUNNERS now — the host's
    // indexRefresh wiring is passed into the runner deps below,
    // and a refresh failure is recorded on the run as
    // FEED_UNIVERSE_REFRESH_FAILED instead of being swallowed
    // here (the pre-#3976 `.catch(() => undefined)`) and
    // resurfacing as the bare FEED_UNIVERSE_MISSING. The one
    // step-level hydration that remains is FOR THE SHARD
    // PARTITION READ ONLY: a sharded unit's partition is
    // computed from the stored list BEFORE its run (the #3535
    // pin: one run per unit, pulling only its partition), so a
    // cold store must be hydrated before that read. Its failure
    // is thrown NAMED — never swallowed.
    // #5954: skipped in symbols mode — there is no stored list
    // to hydrate for the partition read (the explicit list IS
    // the fetch set).
    if (!symbolsMode && ctx.shardKey && deps.indexRefresh) {
      const existingList = await deps.universeStore.latest(effectiveUniverse!);
      // #7146 — a fresh list below the configured member floor
      // hydrates before the partition read too: partitioning a
      // partial universe would silently scan only that partial
      // set, exactly the below-floor defect the runner hydration
      // now refuses. The refresh's own floor guard fails named.
      const floor = deps.indexRefresh.minMembersByIndex?.[effectiveUniverse!] ?? 0;
      if (
        !existingList ||
        existingList.symbols.length === 0 ||
        (floor > 0 && existingList.symbols.length < floor)
      ) {
        try {
          // Issue #3992 — the step-level hydration carries the
          // same refresh bound the runners apply (#3992 PR-2):
          // a refresh that never settles fails by name here
          // instead of hanging the unit until the whole-run
          // deadline names the wrong leg.
          await withFeedDeadline(
            executeIndexListRefreshJob({
              store: deps.indexRefresh.store,
              service: deps.indexRefresh.service,
              indices: [effectiveUniverse!],
              // #7358 — the per-index floors ride the refresh
              // here too: a partial parse fails named before
              // the shard partition is computed from it.
              ...(deps.indexRefresh.minMembersByIndex
                ? { minMembersByIndex: deps.indexRefresh.minMembersByIndex }
                : {}),
            }),
            // #6799 — the resolved timeouts when the caller
            // resolved the config, else env knobs + file defaults.
            (
              deps.feedJobTimeouts ??
              resolveFeedJobTimeouts(
                (deps.env ?? {}) as Record<string, unknown>,
              )
            ).refreshMs,
            FEED_JOB_CODES.refreshTimeout,
          );
        } catch (err) {
          if (err instanceof FeedJobTimeoutError) {
            throw new Error(
              `${FEED_JOB_CODES.refreshTimeout}: index-list refresh for the "${effectiveUniverse}" universe did not settle within its bound before the shard partition could be computed.`,
            );
          }
          throw new Error(
            `${FEED_JOB_CODES.universeRefreshFailed}: index-list refresh for the "${effectiveUniverse}" universe failed before the shard partition could be computed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    // Sharded shape: this unit pulls its partition of the
    // universe (the partition is computed from the stored list —
    // the same list the run itself resolves, so partitions and
    // the whole-universe pull can never disagree on membership).
    // #5954: skipped in symbols mode — the explicit list is the
    // fetch set, not a partition of a stored list.
    // #5955: skipped for a universe shard — the shard IS the
    // universe, so the unit pulls its WHOLE universe (the
    // bespoke feed resolves the shard's universe to its full
    // list, no partitioning). Partitioning a universe shard
    // across all shard keys would silently drop most of the
    // universe. The partition below applies only when the row
    // carries no universe (the feed family's own s0/s1
    // sharding, splitting ONE universe across units).
    let symbols: string[] | undefined;
    if (!symbolsMode && shardUniverse === undefined && ctx.shardKey) {
      const shards = (await deps.shardsFor?.(def.id)) ?? [];
      const list = await deps.universeStore.latest(effectiveUniverse!);
      const universeSymbols = list
        ? list.symbols.map((m) => m.symbol.toUpperCase().trim()).filter(Boolean)
        : [];
      symbols = unitPartitionSymbols(ctx, shards, universeSymbols) ?? undefined;
    }

    // #7245 — an empty partition succeeds TRIVIALLY with zero
    // counts and NO runner call. Without this, an empty
    // `symbols: []` falls through to the whole-universe pull
    // (an empty array is truthy nowhere it matters — the runner
    // reads it as "no partition"), duplicating the universe in
    // that unit and blowing the leg bound. The collation reads
    // the null artifact id as a zero-count unit.
    if (ctx.shardKey && symbols !== undefined && symbols.length === 0) {
      return {
        output: {
          feedJobId: def.id,
          sourceId: def.sourceId,
          dataset: def.dataset,
          feedRunId: ctx.runId,
          artifactId: null,
          status: "completed",
          requested: 0,
          received: 0,
          failed: 0,
          missingSymbols: [],
          connector: def.sourceId,
          connectorVersion: "unversioned",
          snapshotId: null,
          freshness: ctx.now,
          startedAt: ctx.now,
        },
        descriptor: `feed ${def.sourceId}/${def.dataset}: empty partition for shard ${ctx.shardKey} (0 symbols)`,
        counts: { requested: 0, received: 0, failed: 0, outputRows: 0 },
      };
    }

    const runOpts = {
      // Issue #4767 — the feed pull records the run's dispatch
      // trigger, threaded in by the engine through the step
      // context; a feed leg run is never an ad-hoc manual run
      // merely because the step wrote it that way.
      trigger: ctx.trigger,
      kind: ctx.runKind,
      runId: ctx.runId,
      // #7245 — a sharded options-chains unit's partial
      // artifact defers the dataset prune until the collation
      // reads it (see FeedDatasetStoreInput.deferPrune).
      ...(ctx.shardKey && def.dataset === "options-chains"
        ? { deferDatasetPrune: true }
        : {}),
      ...(deps.userLogin ? { userLogin: deps.userLogin } : {}),
      // #5954: symbols mode passes the explicit list and no
      // universe (the runner resolves the job's default list
      // for the membership check only); the index path passes
      // the resolved universe and the shard partition, as before.
      ...(symbolsMode
        ? { explicitSymbols }
        : {
            ...(universeParam ? { universe: effectiveUniverse! } : {}),
            ...(symbols ? { symbols } : {}),
          }),
      // #4065 — the chains run's fetch window rides the step
      // params (the composition passes the screen's DTE window
      // in); absent ⇒ the runner's defaults. A non-numeric
      // value is ignored, never coerced into a window the
      // caller did not name.
      ...(typeof ctx.params.minDte === "number" &&
      Number.isFinite(ctx.params.minDte)
        ? { minDte: ctx.params.minDte }
        : {}),
      ...(typeof ctx.params.maxDte === "number" &&
      Number.isFinite(ctx.params.maxDte)
        ? { maxDte: ctx.params.maxDte }
        : {}),
      ...(typeof ctx.params.maxExpirationsPerSymbol === "number" &&
      Number.isFinite(ctx.params.maxExpirationsPerSymbol)
        ? { maxExpirationsPerSymbol: ctx.params.maxExpirationsPerSymbol }
        : {}),
    };
    const runnerDeps = {
      provider,
      universeStore: deps.universeStore,
      datasetStore: deps.datasetStore,
      ...(deps.indexRefresh ? { indexRefresh: deps.indexRefresh } : {}),
      // #4312 — the Worker env rides the runner deps for every
      // dataset (not only sentiment), so the feed leg bounds
      // resolve from their env knobs on every feed run.
      ...(deps.env ? { env: deps.env } : {}),
      // #6799 — the resolved timeouts ride with the runner deps
      // when the caller resolved the config.
      ...(deps.feedJobTimeouts
        ? { feedJobTimeouts: deps.feedJobTimeouts }
        : {}),
      // #7358 — the resolved freshness budgets ride with the
      // runner deps the same way, so the hydration's staleness
      // check reads the configured budget.
      ...(deps.feedJobMaxAgeDays
        ? { feedJobMaxAgeDays: deps.feedJobMaxAgeDays }
        : {}),
      ...(deps.now ? { now: deps.now } : {}),
    };
    const result: FeedRunResult =
      def.dataset === "fundamentals"
        ? await runFeedFundamentalsJob(deps.registry, runnerDeps, def.id, runOpts)
        : def.dataset === "technicals"
          ? await runFeedTechnicalsJob(deps.registry, runnerDeps, def.id, runOpts)
          : def.dataset === "sentiment"
            ? await runFeedSentimentJob(
                deps.registry,
                runnerDeps,
                def.id,
                runOpts,
              )
            : def.dataset === "options-chains"
              ? await runFeedOptionsChainsJob(
                  deps.registry,
                  runnerDeps,
                  def.id,
                  runOpts,
                )
              : await runFeedJob(deps.registry, runnerDeps, def.id, runOpts);
    if (result.status === "failed" && !(ctx.shardKey && def.dataset === "options-chains")) {
      // The feed run recorded its own failure in the dataset
      // store; the pipeline run fails with the same coded error
      // so the job's run record and the dataset record agree.
      // #7245 — a SHARDED options-chains unit does NOT throw:
      // its (empty) output + artifact id ride to the collation,
      // which merges all units and fails the run only when the
      // merged outcome fails. A monolith failed run still throws
      // here, exactly as before.
      throw new Error(
        `${result.codedError ?? "FEED_FETCH_FAILED"}: feed job "${def.id}" run ${result.runId} failed (${result.requested} requested, ${result.received} received).${result.errorMessage ? ` Cause: ${result.errorMessage}` : ""}`,
      );
    }
    // Issue #6752 — the full requested symbol set rides the
    // output: explicit symbols verbatim, the partition for a
    // partition unit, else the resolved stored list the runner
    // pulled (read after the run, so a mid-run refresh is the
    // list the run actually resolved). The collation records
    // it as the run's requested universe — a universe run can
    // never present one partition as the whole universe.
    const requestedSymbols = symbolsMode
      ? explicitSymbols
      : symbols
        ? symbols
        : effectiveUniverse
          ? ((await deps.universeStore.latest(effectiveUniverse))?.symbols
              .map((m) => m.symbol.toUpperCase().trim())
              .filter(Boolean) ?? [])
          : [];
    return {
      output: {
        feedJobId: def.id,
        sourceId: def.sourceId,
        dataset: def.dataset,
        feedRunId: result.runId,
        artifactId: result.artifactId,
        status: result.status,
        requested: result.requested,
        received: result.received,
        failed: result.failed,
        missingSymbols: result.missingSymbols,
        // Issue #6762: feed lineage on the output — the
        // connector that served the pull, its version identity
        // (connectors declare no version today; "unversioned"
        // is the recorded fact, never a guessed number), the
        // dataset artifact as the snapshot, and the run's
        // finish time as the data's freshness. The collation
        // linkage carries these into the run record.
        connector: def.sourceId,
        connectorVersion: "unversioned",
        snapshotId: result.artifactId,
        freshness: result.finishedAt,
        // #7245 — the run's start, so the collation can take
        // min(startedAt) / max(finishedAt) over the units.
        startedAt: result.startedAt,
        ...(requestedSymbols.length > 0 ? { requestedSymbols } : {}),
      },
      descriptor: `feed ${def.sourceId}/${def.dataset}: ${result.received}/${result.requested} rows persisted (artifact ${result.artifactId})`,
      // Issue #6833 — the feed counts ride the stage record
      // (#6763), as analyze already records its own.
      counts: {
        requested: result.requested,
        received: result.received,
        failed: result.failed,
        outputRows: result.received,
      },
      ...(result.artifactId ? { refs: { artifactIds: [result.artifactId] } } : {}),
    };
  });

  /**
   * #7245 — the collation step (the child of a sharded
   * options-chains root). Its input is the parent's composed
   * hand-off: the byShard map of pull-unit outputs. It loads
   * each unit's partial artifact by id (never listRuns+find),
   * merges the chains rows by symbol, and stores ONE merged
   * artifact under the job run's runId — so latestUsable is
   * the complete dataset, never one unit's partial copy.
   *
   * Merge semantics (from the runner's return paths): a unit
   * stores rows only on completed/partial; a failed unit
   * stores zero rows. The merged status is "failed" only when
   * EVERY unit failed, or when the merged run received 0 rows
   * with requested > 0 — otherwise "completed" with the merged
   * failed count (a partial unit's missing symbols ride the
   * merged missingSymbols). A failed merge still stores its
   * (empty) artifact, then throws with the merged coded error,
   * so the run fails named, as a monolith failure does.
   *
   * The ledger: the engine writes ONE job_run_records row per
   * run at terminal settle (recordTerminal) — the collation
   * writes no ledger row. The dataset artifact's run record IS
   * the run's record (the #3530 family), with merged totals.
   */
  registry.register(FEED_COLLATE_STEP, async (ctx: JobStepContext) => {
    const feedJobId =
      typeof ctx.params.feedJobId === "string" && ctx.params.feedJobId
        ? ctx.params.feedJobId
        : ctx.jobId;
    const def = deps.registry.get(feedJobId);
    if (!def) {
      throw new Error(
        `${FEED_JOB_CODES.jobNotFound}: step "${FEED_COLLATE_STEP}" names feed job "${feedJobId}", which is not in the feed registry.`,
      );
    }
    if (def.dataset !== "options-chains") {
      throw new Error(
        `${FEED_JOB_CODES.fetchFailed}: step "${FEED_COLLATE_STEP}" serves options-chains only; feed job "${def.id}" carries dataset "${def.dataset}".`,
      );
    }
    if (!deps.datasetStore) throw feedNotConfigured(def.id, "the feed-dataset store");
    const input = ctx.input;
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new Error(
        `${FEED_JOB_CODES.fetchFailed}: step "${FEED_COLLATE_STEP}" for feed job "${def.id}" run ${ctx.runId} expected the sharded pull hand-off (a byShard map of unit outputs); the hand-off was absent or malformed. Refusing rather than fabricating a dataset.`,
      );
    }
    const shardKeys = sortFeedShardKeys(Object.keys(input as Record<string, unknown>));
    if (shardKeys.length === 0) {
      throw new Error(
        `${FEED_JOB_CODES.fetchFailed}: step "${FEED_COLLATE_STEP}" for feed job "${def.id}" run ${ctx.runId} received an empty byShard hand-off; no unit ran. Refusing rather than fabricating a dataset.`,
      );
    }
    const byShard = input as Record<string, unknown>;
    const units: Array<{
      shardKey: string;
      status: string;
      requested: number;
      artifact: FeedDatasetArtifact | undefined;
      artifactMissing: boolean;
      missingSymbols: string[];
      requestedSymbols: string[];
    }> = [];
    for (const shardKey of shardKeys) {
      const raw = byShard[shardKey];
      if (!raw || typeof raw !== "object") {
        throw new Error(
          `${FEED_JOB_CODES.fetchFailed}: step "${FEED_COLLATE_STEP}" for feed job "${def.id}" run ${ctx.runId} received a malformed unit output for shard "${shardKey}". Refusing rather than fabricating a dataset.`,
        );
      }
      const out = raw as Record<string, unknown>;
      const artifactId =
        typeof out.artifactId === "string" && out.artifactId ? out.artifactId : null;
      const artifact = artifactId
        ? await deps.datasetStore.get(artifactId)
        : undefined;
      const requestedSymbols = Array.isArray(out.requestedSymbols)
        ? (out.requestedSymbols.filter((s): s is string => typeof s === "string"))
        : [];
      const missingSymbols = Array.isArray(out.missingSymbols)
        ? (out.missingSymbols.filter((s): s is string => typeof s === "string"))
        : [];
      const numeric = (value: unknown): number =>
        typeof value === "number" && Number.isFinite(value) ? value : 0;
      units.push({
        shardKey,
        status:
          artifact?.run.status ??
          (typeof out.status === "string" ? out.status : "failed"),
        requested: artifact?.run.requested ?? numeric(out.requested),
        artifact,
        artifactMissing: artifactId !== null && artifact === undefined,
        missingSymbols: artifact?.run.missingSymbols ?? missingSymbols,
        requestedSymbols,
      });
    }

    const rowsByUnit = units.map((u) => u.artifact?.chains ?? []);
    const mergedRows = mergeFeedOptionsChainRows(rowsByUnit);
    const requested = units.reduce((sum, u) => sum + u.requested, 0);
    const received = mergedRows.length;
    const failed = Math.max(0, requested - received);
    const missingSymbols: string[] = [];
    for (const u of units) {
      // A unit whose partial artifact could not be loaded
      // contributes its whole partition as missing: its rows
      // are unrecoverable, never silently dropped.
      const missing = u.artifactMissing ? u.requestedSymbols : u.missingSymbols;
      for (const symbol of missing) {
        if (!missingSymbols.includes(symbol)) missingSymbols.push(symbol);
      }
    }
    const firstArtifact = units.find((u) => u.artifact)?.artifact;
    const universe: FeedDatasetArtifact["universe"] = firstArtifact
      ? { ...firstArtifact.universe, size: requested }
      : {
          kind: "index",
          index: def.universe.index,
          label: def.universe.label,
          snapshotDate: null,
          sourceLabel: null,
          size: requested,
        };
    const startedMs = units
      .map((u) => (u.artifact ? Date.parse(u.artifact.run.startedAt) : NaN))
      .filter((ms) => Number.isFinite(ms));
    const finishedMs = units
      .map((u) => (u.artifact ? Date.parse(u.artifact.run.finishedAt) : NaN))
      .filter((ms) => Number.isFinite(ms));
    const startedAt =
      startedMs.length > 0 ? new Date(Math.min(...startedMs)).toISOString() : ctx.now;
    const finishedAt =
      finishedMs.length > 0 ? new Date(Math.max(...finishedMs)).toISOString() : ctx.now;
    const everyUnitFailed =
      units.length > 0 && units.every((u) => u.status === "failed");
    const mergedStatus =
      everyUnitFailed || (received === 0 && requested > 0) ? "failed" : "completed";
    const codedError =
      mergedStatus === "failed"
        ? (units.map((u) => u.artifact?.run.codedError).find((c) => c) ??
          (units.some((u) => u.artifactMissing)
            ? FEED_JOB_CODES.fetchFailed
            : FEED_JOB_CODES.noChainsReturned))
        : null;
    const errorMessage =
      mergedStatus === "failed"
        ? (units.map((u) => u.artifact?.run.errorMessage).find((m) => m) ??
          `Provider "${def.sourceId}" returned no chains for the ${universe.label} universe; nothing was persisted as data.`)
        : null;
    const merged = await deps.datasetStore.store({
      jobId: def.id,
      sourceId: def.sourceId,
      dataset: def.dataset,
      elements: firstArtifact ? [...firstArtifact.elements] : [...def.elements],
      universe,
      providerId: def.sourceId,
      asOf: finishedAt,
      quotes: [],
      chains: mergedRows,
      run: {
        runId: ctx.runId,
        trigger: firstArtifact?.run.trigger ?? ctx.trigger,
        kind: firstArtifact?.run.kind ?? ctx.runKind,
        startedAt,
        finishedAt,
        status: mergedStatus,
        requested,
        received,
        failed,
        missingSymbols,
        codedError,
        errorMessage,
      },
      // #7245 — the merged artifact's createdAt is one
      // millisecond past the latest unit finish (asOf stays
      // finishedAt, the run's true end): partials and the merge
      // can share a millisecond, and newest-first reads and the
      // keep-10 prune order by (createdAt desc, id desc) — a
      // tie would let a random partial outrank the merge, so
      // latestUsable could serve a partial. The +1ms is an
      // ordering step only, not data; when every unit was
      // trivial (no finishes) it falls back to ctx.now.
      nowIso:
        finishedMs.length > 0
          ? new Date(Math.max(...finishedMs) + 1).toISOString()
          : ctx.now,
    });
    if (mergedStatus === "failed") {
      // The merged failure is stored (like the runner's own
      // failed record), then the run fails named with the merged
      // coded error — as a monolith failure does.
      throw new Error(
        `${codedError ?? "FEED_FETCH_FAILED"}: feed job "${def.id}" run ${ctx.runId} failed (${requested} requested, ${received} received).${errorMessage ? ` Cause: ${errorMessage}` : ""}`,
      );
    }
    const requestedSymbols = units.flatMap((u) => u.requestedSymbols);
    return {
      output: {
        feedJobId: def.id,
        sourceId: def.sourceId,
        dataset: def.dataset,
        feedRunId: ctx.runId,
        artifactId: merged.id,
        status: mergedStatus,
        requested,
        received,
        failed,
        missingSymbols,
        connector: def.sourceId,
        connectorVersion: "unversioned",
        snapshotId: merged.id,
        freshness: finishedAt,
        startedAt,
        ...(requestedSymbols.length > 0 ? { requestedSymbols } : {}),
      },
      descriptor: `feed ${def.sourceId}/${def.dataset}: collated ${units.length} shard unit(s) into one dataset (${received}/${requested} rows persisted, artifact ${merged.id})`,
      counts: {
        requested,
        received,
        failed,
        outputRows: received,
      },
      refs: { artifactIds: [merged.id] },
    };
  });

  registry.register(FEED_UNIVERSE_STEP, async (ctx: JobStepContext) => {
    if (!deps.indexRefresh) {
      throw feedNotConfigured(ctx.jobId, "the index-refresh wiring");
    }
    // #6799 — one step over the job's index set (the `indices`
    // param); a single `index` param still resolves to one
    // index, so the historical nasdaq100 invocation is unchanged.
    const indices = resolveUniverseIndices(ctx.params);
    const result: IndexListJobResult = await executeIndexListRefreshJob({
      store: deps.indexRefresh.store,
      service: deps.indexRefresh.service,
      indices,
      // #7358 — the per-index floors ride the refresh: a partial
      // parse lands in `failures`, never stored.
      ...(deps.indexRefresh.minMembersByIndex
        ? { minMembersByIndex: deps.indexRefresh.minMembersByIndex }
        : {}),
    });
    // executeIndexListRefreshJob throws when every index failed,
    // so reaching here means at least one stored list was refreshed
    // (a partial result still names its failures in the output).
    const artifacts = result.artifacts.map((artifact) => ({
      artifactId: artifact.artifactId,
      index: artifact.index,
      memberCount: artifact.memberCount,
      snapshotDate: artifact.snapshotDate,
    }));
    const first = result.artifacts[0];
    return {
      output: {
        // A run names its own job — never the retired nasdaq100 one.
        feedJobId: ctx.jobId,
        sourceId: "nasdaq",
        dataset: "universe",
        indices,
        status: result.status,
        artifacts,
        // Single-index runs keep the scalar fields the old
        // nasdaq100 output carried (back-compat for readers).
        ...(indices.length === 1
          ? {
              index: indices[0],
              artifactId: first?.artifactId ?? null,
              memberCount: first?.memberCount ?? 0,
              snapshotDate: first?.snapshotDate ?? null,
              ...(first?.artifactId
                ? { snapshotId: first.artifactId }
                : {}),
              ...(first?.snapshotDate
                ? { freshness: first.snapshotDate }
                : {}),
            }
          : {}),
        // Issue #6762: the same lineage shape as feed.pull
        // (connector resolves from sourceId in the linkage).
        connectorVersion: "unversioned",
        failures: result.failures,
      },
      descriptor:
        indices.length === 1
          ? `${indices[0]} universe refreshed: ${first?.memberCount ?? 0} members (snapshot ${first?.snapshotDate ?? "unknown"})`
          : `${indices.length} universes refreshed: ${result.artifacts.map((a) => `${a.index} (${a.memberCount})`).join(", ")}`,
    };
  });

  return registry;
}

/* ------------------------------------------------------------------ */
/* The merged status view (UX + copilot — one source of truth)         */
/* ------------------------------------------------------------------ */

/**
 * One feed job's surface status: the #3530 dataset view (last
 * run, rows persisted, freshness, history) joined with the J1
 * pipeline view (instance state, the current/last run's stages)
 * and the next scheduled firing estimated from the declared
 * cadence. Either side may be absent (never defined on the
 * pipeline host / never run) — absence renders as an honest
 * state, never a fabricated one.
 */
export interface FeedJobSurfaceView {
  jobId: string;
  sourceId: DataProviderId;
  dataset: string;
  label: string;
  /** The catalog family, when the entry declares one (surface grouping only). */
  family?: string;
  /** The declared consumers (surface copy; the validated graph is #6049). */
  consumers?: readonly string[];
  feed: FeedStatusView | null;
  pipeline: {
    state: string;
    currentRunId: string | null;
    /** Issue #4002 (recording slice): when the instance's current
     *  run started. The onStart recovery uses this as the guard
     *  for attributing a pipeline run id to an orphaned async
     *  job row — a run that started after the executor's last
     *  activity is a later run, not this row's orphan. Read
     *  straight from the instance record, not from artifacts, so
     *  it survives the host's orphan settle. */
    runStartedAt: string | null;
    lastRunStatus: string | null;
    lastRunAt: string | null;
    /**
     * Issue #6235 — the pipeline run's terminal error/detail, so a
     * run that settled before the feed pull stored a dataset
     * artifact still shows its reason (the dataset lastRun remains
     * the prior artifact's). Null when the latest run recorded
     * neither an error nor a detail.
     */
    lastError: string | null;
    /**
     * Issue #6722 — display derivation, set by the mesh-door join
     * (attachFeedJobDispatch), never by the pipeline host: true
     * when a running dispatch async-job row for this job carries
     * the sweep's stuck claim (`stuck_alerted_at`) or has been
     * running past the stuck-alert threshold. NOT a stored status
     * and NOT a lifecycle state: `state` stays "running" and the
     * panel renders "Stuck" for a stuck run. Absent = not stuck
     * (older responses omit it; the client treats absent exactly
     * like false).
     */
    stuck?: boolean;
    stages: JobStatusView["stages"];
  } | null;
  /** ISO time of the next scheduled firing, estimated as the
   *  last dispatch + the declared interval; null when unknown. */
  nextScheduledRun: string | null;
  /**
   * The STORED definition's schedule — the configuration that
   * actually schedules this job (#3530 scheduling-config) — or
   * null when there is no stored pipeline definition to read it
   * from (host unreachable / never defined): an honest unknown,
   * never a cadence fabricated from the registry default.
   */
  schedule: {
    enabled: boolean;
    interval: string | null;
    cron: string | null;
  } | null;
}

export async function buildFeedJobSurfaceView(args: {
  entry: FeedPipelineCatalogEntry;
  datasetStore: FeedDatasetStore | null;
  registry: FeedJobRegistry;
  pipeline: JobStatusView | null;
  nowMs: number;
}): Promise<FeedJobSurfaceView> {
  const def = args.registry.get(args.entry.jobId);
  const feed =
    args.datasetStore && def
      ? await buildFeedStatus(args.datasetStore, def, args.nowMs)
      : null;
  const pipeline = args.pipeline
    ? {
        state: args.pipeline.instance?.state ?? "idle",
        currentRunId: args.pipeline.instance?.currentRunId ?? null,
        // Issue #4002 (recording slice): the instance's current
        // run start, straight from the record — not lastRunAt,
        // which the host's orphan settle rewrites to settle time.
        runStartedAt: args.pipeline.instance?.runStartedAt ?? null,
        lastRunStatus: args.pipeline.latestRun?.outcome ?? null,
        lastRunAt:
          args.pipeline.latestRun?.finished ??
          args.pipeline.latestRun?.started ??
          null,
        lastError:
          args.pipeline.latestRun?.error ??
          args.pipeline.latestRun?.detail ??
          args.pipeline.instance?.lastError ??
          null,
        stages: args.pipeline.stages,
      }
    : null;
  let nextScheduledRun: string | null = null;
  const schedule = args.pipeline?.definition.config.schedule;
  if (schedule?.enabled) {
    const anchor =
      args.pipeline?.instance?.runStartedAt ?? feed?.lastRun?.startedAt ?? null;
    const cadence = def?.cadenceMinutes ?? null;
    if (anchor && cadence) {
      const at = Date.parse(anchor);
      if (!Number.isNaN(at)) {
        nextScheduledRun = new Date(at + cadence * 60_000).toISOString();
      }
    }
  }
  const storedSchedule = args.pipeline?.definition.config.schedule;
  return {
    jobId: args.entry.jobId,
    sourceId: args.entry.sourceId,
    dataset: args.entry.dataset,
    label: args.entry.label,
    ...(args.entry.family !== undefined ? { family: args.entry.family } : {}),
    ...(args.entry.consumers !== undefined ? { consumers: args.entry.consumers } : {}),
    feed,
    pipeline,
    nextScheduledRun,
    schedule: storedSchedule
      ? {
          enabled: storedSchedule.enabled,
          interval: storedSchedule.interval ?? null,
          cron: storedSchedule.cron ?? null,
        }
      : null,
  };
}


/**
 * Issue #5499 — the universe step serves every index the refresh service can
 * serve, not nasdaq100 only. The known set is the refresh registry itself
 * (Wikipedia + holdings + listings lists, #5956), so a new index reaches
 * this step by being added to that one list; an unknown id refuses by name
 * with the known ones. Absent means nasdaq100, the historical default,
 * resolved here (not in the handler) so the rule is one function.
 */
export function resolveUniverseIndex(params: Record<string, unknown>): IndexId {
  const raw = typeof params?.index === "string" ? params.index.trim() : "";
  const index = raw === "" ? "nasdaq100" : raw;
  const known: readonly string[] = [
    ...INDEX_REFRESH_INDICES.wikipedia,
    ...INDEX_REFRESH_INDICES.holdings,
    ...INDEX_REFRESH_INDICES.listings,
  ];
  if (!known.includes(index)) {
    throw new Error(
      `${FEED_JOB_CODES.jobNotFound}: step "${FEED_UNIVERSE_STEP}" does not know index "${index}"; known: ${known.join(", ")}.`,
    );
  }
  return index as IndexId;
}

/**
 * #6799 — the universe step's index set: an `indices` array param
 * (the group universe jobs), each entry resolved through the one
 * rule above; a single `index` param (or none) resolves to one
 * index, so the historical invocation is unchanged. An empty array
 * refuses by name — a universe job with no indices is a definition
 * error, never a silent no-op.
 */
export function resolveUniverseIndices(
  params: Record<string, unknown>,
): IndexId[] {
  const raw = params?.indices;
  if (raw !== undefined) {
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new Error(
        `${FEED_JOB_CODES.jobNotFound}: step "${FEED_UNIVERSE_STEP}" requires a non-empty "indices" array.`,
      );
    }
    return raw.map((entry) => {
      if (typeof entry !== "string") {
        throw new Error(
          `${FEED_JOB_CODES.jobNotFound}: step "${FEED_UNIVERSE_STEP}" requires string indices; got ${typeof entry}.`,
        );
      }
      return resolveUniverseIndex({ index: entry });
    });
  }
  return [resolveUniverseIndex(params)];
}
