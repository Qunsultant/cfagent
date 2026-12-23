/**
 * Issue #3536 (Pipeline J3, epic #3533) — the enrich jobs as J1
 * pipeline jobs: definitions, the step the runs execute, name
 * resolution for the copilot/UX surfaces, and the merged status
 * view. The composition point between the landed foundations,
 * in the feedPipelineJobs.ts pattern — it builds nothing
 * parallel:
 *
 * - The J1 job pipeline (#3534): every enrich job is a job
 *   DEFINITION (configuration alone) on the one control plane
 *   (JobPipelineControl) — schedulable, configurable,
 *   manageable, stage-addressable, in every execution mode the
 *   engine supports.
 * - The enrich service (enrichJobs.ts): the step an enrich job
 *   runs IS the enrich run — resolve the feed job's PERSISTED
 *   dataset, compute the configured elements, persist the
 *   enriched artifact. The run id the engine mints is the run
 *   id the enriched artifact carries, so every record of a run
 *   names the same run.
 * - The trigger: an enrich job is the CONSUMER of its feed job
 *   — the host dispatches it when the feed job's completion is
 *   recorded (the queue publication), and it is independently
 *   schedulable/runnable like every job on the plane.
 *
 * The composed step registry is the one registry every
 * residency builds: the feed steps plus enrich.apply plus
 * analyze.apply (#3537) plus generate.apply (#3538)
 * (createPipelineStepRegistry) — no second engine entry.
 */
import type { DataProviderId, IndexId } from "../trading";
import type {
  FeedDatasetArtifact,
  FeedDatasetStore,
} from "@supra/tap";
import type { EnrichedDatasetStore } from "../data/enrichedDatasetPorts";
import {
  buildEnrichJobRegistry,
  buildEnrichStatus,
  resolveFeedInputArtifact,
  runEnrichJob,
  ENRICH_JOB_CODES,
  type EnrichJobDefinition,
  type EnrichJobRegistry,
  type EnrichJoinSource,
  type EnrichRunResult,
  type EnrichStatusView,
} from "./enrichJobs";
import {
  createFeedStepRegistry,
  unitPartitionSymbols,
  FEED_PIPELINE_CATALOG,
  type FeedStepDeps,
} from "@supra/tap";
import {
  registerAnalyzeStep,
  registerScreenerAnalyzeStep,
  type AnalyzeStepDeps,
} from "../supra/supraflo/adapters/analyzePipelineJobs";
import {
  type GenerateStepDeps,
} from "../supra/supraflo/adapters/generatePipelineJobs";
// SupraDoc #7152 — the ONE generate.apply handler. The composition
// registers it (not the legacy registerGenerateStep): a step naming
// a generateJobId runs the generate-job contract through the engine
// (#7174 — no delegation, no compat path); a type-only step runs the
// SupraDoc engine directly.
import { registerSupraDocGenerateStep } from "@supra/doc";
import {
  registerStoreStep,
  type StoreStepDeps,
} from "../supra/supraflo/adapters/storePipelineJobs";
import { registerDeliverStep, type DeliverStepDeps } from "@supra/pub/jobs";
import {
  registerScreenerSteps,
  type ScreenerStepDeps,
} from "./screenerPipelineJobs";
import {
  registerOptionsWorkflowSteps,
  type OptionsWorkflowStepDeps,
} from "../supra/supraflo/adapters/optionsPipelineJobs";
import {
  registerResearchSteps,
  type ResearchStepDeps,
} from "./researchPipelineJobs";
import {
  registerOptionsChainSteps,
  type OptionsChainStepDeps,
} from "./optionsChainPipelineJobs";
import type { JobPipelineStores } from "../data/jobPipelinePorts";
import type {
  JobPipelineControl,
  JobStatusView,
} from "../supra/supraflo/core/jobPipelineEngine";
import { withSchedulePreserved } from "../supra/supraflo/core/jobPipelineEngine";
import { JobStepRegistry, refuseGoalScreenParam, type JobStepContext, type JobStepResult } from "../supra/supraflo/core/jobPipelineSteps";
import {
  registerSeedingStep,
  type SeedingStepDeps,
} from "@supra/flo";

/** The step name an enrich job's configuration references. */
export const ENRICH_APPLY_STEP = "enrich.apply";

/**
 * Issue #5883 (#4437 slice 6a) — the screener's enrich
 * application beside `enrich.apply` (the `analyze.ooda` /
 * `analyze.screener` precedent): the same enrich job, but the
 * step returns the gather-shaped hand-off the
 * `analyze.screener` hand-off mode consumes, instead of the
 * enrich summary alone.
 */
export const ENRICH_SCREENER_STEP = "enrich.screener";

/** One catalog entry: how the surfaces name and find an enrich job. */
export interface EnrichPipelineCatalogEntry {
  jobId: string;
  feedJobId: string;
  sourceId: DataProviderId;
  dataset: string;
  label: string;
  /** Lower-case name fragments the copilot/UX resolution accepts. */
  aliases: readonly string[];
}

/**
 * The enrich-job catalog — one entry per quotes feed job, in
 * feed-catalog order (the fundamentals and universe feed jobs
 * are enrichment SOURCES, not targets). The synthetic
 * bare-source aliases ("alpaca enrich") are granted only to a
 * source with ONE quotes job, so no alias the catalog invents
 * is ever ambiguous; the feed catalog's own aliases are
 * inherited suffixed/prefixed with "enrich" — including its
 * exact-unique bare "yahoo" (the Nasdaq-100 quotes job), which
 * resolves here exactly as it does on the feed side (#2144:
 * unique resolution, never a guess).
 */
const QUOTES_FEED_ENTRIES = FEED_PIPELINE_CATALOG.filter(
  (e) => e.dataset === "quotes",
);
const SOURCE_JOB_COUNT = new Map<string, number>();
for (const entry of QUOTES_FEED_ENTRIES) {
  SOURCE_JOB_COUNT.set(
    entry.sourceId,
    (SOURCE_JOB_COUNT.get(entry.sourceId) ?? 0) + 1,
  );
}
export const ENRICH_PIPELINE_CATALOG: readonly EnrichPipelineCatalogEntry[] =
  QUOTES_FEED_ENTRIES.map((feed) => ({
    jobId: `${feed.jobId}-enrich`,
    feedJobId: feed.jobId,
    sourceId: feed.sourceId,
    dataset: feed.dataset,
    label: `Enrich — ${feed.label}`,
    aliases: [
      ...((SOURCE_JOB_COUNT.get(feed.sourceId) ?? 0) === 1
        ? [`${feed.sourceId} enrich`, `enrich ${feed.sourceId}`]
        : []),
      `${feed.jobId}-enrich`,
      ...feed.aliases.map((a) => `${a} enrich`),
      ...feed.aliases.map((a) => `enrich ${a}`),
    ],
  }));

/**
 * Resolve a surface's name for an enrich job ("yahoo enrich",
 * "enrich alpaca", an exact job id) to the catalog entry. Exact
 * job ids win; then exact aliases; then a unique alias the
 * query contains. Ambiguous or unknown names return null — the
 * caller refuses by name rather than guessing (the #2144 rule,
 * applied to job names — the feed resolver's idiom).
 */
export function resolveEnrichJob(
  query: string,
): EnrichPipelineCatalogEntry | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const byId = ENRICH_PIPELINE_CATALOG.find((e) => e.jobId === q);
  if (byId) return byId;
  const exact = ENRICH_PIPELINE_CATALOG.filter((e) =>
    e.aliases.some((a) => a === q),
  );
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const containing = ENRICH_PIPELINE_CATALOG.filter((e) =>
    e.aliases.some((a) => q.includes(a)),
  );
  return containing.length === 1 ? containing[0] : null;
}

/** The raw J1 definition (configuration alone) for one enrich job.
 *  The rules (elements, join sources) live in the step params —
 *  configuration the operator changes through configureJob,
 *  never code. */
export function buildEnrichPipelineJobDefinition(
  def: EnrichJobDefinition,
): unknown {
  return {
    jobId: def.id,
    name: `Enrich — ${def.sourceId} ${def.dataset} (${def.universe.label})`,
    root: {
      kind: "enrich",
      steps: [
        {
          step: ENRICH_APPLY_STEP,
          params: {
            enrichJobId: def.id,
            elements: [...def.elements],
            enrichFrom: def.enrichFrom.map((s) => ({
              feedJobId: s.feedJobId,
              sourceId: s.sourceId,
              dataset: s.dataset,
              // #3930: the join universe rides the params so a
              // re-derived chain and a reconfigured job keep
              // joining their own universe's copy.
              ...(s.universe ? { universe: s.universe } : {}),
            })),
          },
        },
      ],
      inputs: { sources: [def.sourceId], datasets: [def.dataset] },
      schedule: {
        enabled: true,
        interval: `every ${def.cadenceMinutes} minutes`,
      },
    },
  };
}

/** Every raw enrich-job definition, in catalog order. */
export function buildAllEnrichPipelineJobDefinitions(
  env: Record<string, string | undefined>,
): unknown[] {
  const registry = buildEnrichJobRegistry(env);
  return ENRICH_PIPELINE_CATALOG.map((entry) => {
    const def = registry.get(entry.jobId);
    if (!def) {
      throw new Error(
        `Enrich catalog entry "${entry.jobId}" has no enrich job registered — the catalog and the registry have drifted.`,
      );
    }
    return buildEnrichPipelineJobDefinition(def);
  });
}

/**
 * Define every enrich job on a control plane, skipping
 * definitions whose stored raw configuration already matches
 * (the feed ensure's idiom). Returns the job ids ensured.
 */
export async function ensureEnrichPipelineJobs(
  control: JobPipelineControl,
  stores: JobPipelineStores,
  env: Record<string, string | undefined>,
): Promise<string[]> {
  const ensured: string[] = [];
  // #7245 — one list read, not one read per job (see the feed
  // ensure's note): the per-job getDefinition was 16,400 SELECTs
  // per Data Providers panel read. Same rows, same compare.
  const storedById = new Map(
    (await stores.definitions.listDefinitions()).map((d) => [d.jobId, d]),
  );
  for (const raw of buildAllEnrichPipelineJobDefinitions(env)) {
    const jobId = (raw as { jobId: string }).jobId;
    const existing = storedById.get(jobId) ?? null;
    // #3530: the stored schedule is operator configuration — a
    // re-definition for other drift must not revert it.
    const effective = withSchedulePreserved(raw, existing);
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
  return ensured;
}

/* ------------------------------------------------------------------ */
/* The step library                                                    */
/* ------------------------------------------------------------------ */

/** Host-supplied wiring for the enrich step (one per residency). */
export interface EnrichStepDeps {
  /** The enrich registry the step resolves its job contract from. */
  registry: EnrichJobRegistry;
  /** The feed-dataset store (the persisted inputs). Null ⇒ not configured. */
  datasetStore: FeedDatasetStore | null;
  /** The enriched-dataset store (this stage's output). Null ⇒ not configured. */
  enrichedStore: EnrichedDatasetStore | null;
  /**
   * The job's currently configured shard keys (its definition's
   * processing.shards, read at run time — the feed wiring's
   * idiom). Absent ⇒ step params may carry "shards" instead.
   */
  shardsFor?: (jobId: string) => Promise<readonly string[]>;
}

/** The coded refusal every unwired enrich step fails its run with. */
export const ENRICH_NOT_CONFIGURED = "ENRICH_JOB_NOT_CONFIGURED";
export function enrichNotConfigured(jobId: string, missing: string): Error {
  return new Error(
    `${ENRICH_NOT_CONFIGURED}: enrich job "${jobId}" cannot run on this host — ${missing} is not wired. The run was refused rather than reading or writing through an unwired path.`,
  );
}

function stringParams(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out = value.filter((v): v is string => typeof v === "string");
  return out.length ? out : undefined;
}

function joinSourceParams(value: unknown): EnrichJoinSource[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: EnrichJoinSource[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return undefined;
    const e = entry as Record<string, unknown>;
    if (
      typeof e.feedJobId !== "string" ||
      typeof e.sourceId !== "string" ||
      typeof e.dataset !== "string" ||
      (e.universe !== undefined && typeof e.universe !== "string")
    ) {
      return undefined;
    }
    out.push({
      feedJobId: e.feedJobId,
      sourceId: e.sourceId as DataProviderId,
      dataset: e.dataset,
      // #3930: the join universe, when the params name it —
      // absent ⇒ the enrich job's own universe at run time.
      ...(typeof e.universe === "string" && e.universe
        ? { universe: e.universe as IndexId }
        : {}),
    });
  }
  return out;
}

/**
 * The shared enrich run both steps execute: resolve the job
 * (refused by name), refuse unwired stores, compute the
 * shard's partition from the persisted input, run the job,
 * and fail the pipeline run with the job's coded error when
 * the run fails (the run recorded its own failure in the
 * enriched store, so the job's run record and the dataset
 * record agree).
 */
async function runEnrichStepJob(
  deps: EnrichStepDeps,
  stepName: string,
  ctx: JobStepContext,
): Promise<{
  def: EnrichJobDefinition;
  result: EnrichRunResult;
  symbols: string[] | undefined;
}> {
  const enrichJobId =
    typeof ctx.params.enrichJobId === "string" ? ctx.params.enrichJobId : "";
  const def = deps.registry.get(enrichJobId);
  if (!def) {
    throw new Error(
      `${ENRICH_JOB_CODES.jobNotFound}: step "${stepName}" names enrich job "${enrichJobId}", which is not in the enrich registry.`,
    );
  }
  if (!deps.datasetStore) throw enrichNotConfigured(def.id, "the feed-dataset store");
  if (!deps.enrichedStore) throw enrichNotConfigured(def.id, "the enriched-dataset store");

  // Sharded shape: this unit enriches its partition of the
  // PERSISTED input's symbols (the partition is computed from
  // the stored copy — the same copy the run resolves, so
  // partitions and the whole-input run can never disagree on
  // membership; the feed step's idiom).
  let symbols: string[] | undefined;
  if (ctx.shardKey) {
    const shards = (await deps.shardsFor?.(def.id)) ?? [];
    const input = await resolveFeedInputArtifact(
      deps.datasetStore,
      def.feedJobId,
      def.sourceId,
      def.dataset,
    );
    const inputSymbols = input
      ? input.quotes
          .map((q) => (q as { symbol?: unknown }).symbol)
          .filter((s): s is string => typeof s === "string")
          .map((s) => s.toUpperCase())
      : [];
    // Issue #6752 — the one partition decision: a universe
    // shard enriches its whole input, never one partition.
    symbols = unitPartitionSymbols(ctx, shards, inputSymbols) ?? undefined;
  }

  const result = await runEnrichJob(
    deps.registry,
    { datasetStore: deps.datasetStore, enrichedStore: deps.enrichedStore },
    def.id,
    {
      trigger: ctx.trigger,
      kind: ctx.runKind,
      runId: ctx.runId,
      ...(stringParams(ctx.params.elements)
        ? { elements: stringParams(ctx.params.elements) }
        : {}),
      ...(joinSourceParams(ctx.params.enrichFrom)
        ? { enrichFrom: joinSourceParams(ctx.params.enrichFrom) }
        : {}),
      ...(typeof ctx.params.seriesPeriod === "number"
        ? { seriesPeriod: ctx.params.seriesPeriod }
        : {}),
      ...(symbols ? { symbols } : {}),
    },
  );
  if (result.status === "failed") {
    throw new Error(
      `${result.codedError ?? "ENRICH_RUN_FAILED"}: enrich job "${def.id}" run ${result.runId} failed (${result.errorMessage ?? "no detail"})`,
    );
  }
  return { def, result, symbols };
}

/** The enrich summary `enrich.apply` records as its output. */
function enrichSummaryOutput(
  def: EnrichJobDefinition,
  result: EnrichRunResult,
): Record<string, unknown> {
  return {
    enrichJobId: def.id,
    feedJobId: def.feedJobId,
    sourceId: def.sourceId,
    dataset: def.dataset,
    enrichRunId: result.runId,
    artifactId: result.artifactId,
    status: result.status,
    requested: result.requested,
    received: result.received,
    failed: result.failed,
    inputArtifactId: result.inputArtifactId,
    inputRunId: result.inputRunId,
    elementCoverage: result.elementCoverage,
  };
}

/**
 * The feed artifact the enrich job consumed, for the screener
 * hand-off: found by the run result's input artifact id (exact
 * — the same artifact the job enriched, even if a newer feed
 * run landed since), falling back to the newest usable copy.
 * Missing ⇒ the input is gone after a successful run, refused
 * by the job's input-missing code rather than handing the
 * analyze node an empty hand-off.
 */
async function resolveEnrichHandOffInput(
  datasetStore: NonNullable<EnrichStepDeps["datasetStore"]>,
  def: EnrichJobDefinition,
  result: EnrichRunResult,
): Promise<FeedDatasetArtifact> {
  if (result.inputArtifactId) {
    const history = await datasetStore.listRuns(def.sourceId, def.dataset, 10);
    const byId = history.find((a) => a.id === result.inputArtifactId);
    if (byId) return byId;
  }
  const newest = await resolveFeedInputArtifact(
    datasetStore,
    def.feedJobId,
    def.sourceId,
    def.dataset,
  );
  if (!newest) {
    throw new Error(
      `${ENRICH_JOB_CODES.inputMissing}: enrich job "${def.id}" run ${result.runId} consumed a feed artifact that is no longer resolvable; the screener hand-off was refused rather than handing the analyze node an empty one.`,
    );
  }
  return newest;
}

/**
 * Register the enrich step on a registry. Hosts compose the
 * FULL registry through createPipelineStepRegistry below; this
 * function exists so a registry built for tests can add the
 * enrich step alone.
 */
/**
 * Issue #5827 (#4437 slice 6 — the redefinition): the gather-shaped
 * hand-off the analyze hand-off mode consumes, shared by the generic
 * `enrich.apply` step (when the run's params request it with
 * `handOff: true`) and the bespoke `enrich.screener` step (which
 * always returns it). The hand-off carries the input artifact's
 * quotes verbatim — the same quotes the bespoke gather's
 * `acquired.quotes` carries — shard-filtered under sharding,
 * exactly the partition the enrich job enriched. The lineage names
 * the run that produced this hand-off (platformRunId = the pipeline
 * run id, taskId = the job id, timestamp = the step's run
 * timestamp), matching the bespoke gather run's lineage shape. The
 * enrich summary rides along, so the recorded output still carries
 * the run's outcome exactly as `enrich.apply` records it.
 */
async function enrichHandOffResult(
  deps: EnrichStepDeps,
  def: EnrichJobDefinition,
  result: EnrichRunResult,
  symbols: string[] | undefined,
  ctx: JobStepContext,
  descriptorSuffix: string,
): Promise<JobStepResult> {
  const inputArtifact = await resolveEnrichHandOffInput(
    deps.datasetStore!,
    def,
    result,
  );
  const quotes = symbols
    ? inputArtifact.quotes.filter((q) => {
        const symbol = (q as { symbol?: unknown }).symbol;
        return (
          typeof symbol === "string" &&
          symbols.some((s) => s.toUpperCase() === symbol.toUpperCase())
        );
      })
    : inputArtifact.quotes;
  return {
    output: {
      // The gather shape the analyze node reads.
      acquired: { quotes },
      platformRunId: ctx.runId,
      taskId: ctx.jobId,
      timestamp: ctx.now,
      // The enrich summary, preserved.
      ...enrichSummaryOutput(def, result),
    },
    descriptor: `enrich ${def.sourceId}/${def.dataset}${descriptorSuffix}: ${result.received}/${result.requested} rows persisted (artifact ${result.artifactId}, input run ${result.inputRunId})`,
    // Issue #6833 — the enrich counts ride the stage record (#6763).
    counts: {
      requested: result.requested,
      received: result.received,
      failed: result.failed,
      outputRows: result.received,
    },
    ...(result.artifactId ? { refs: { artifactIds: [result.artifactId] } } : {}),
  };
}

export function registerEnrichStep(
  registry: JobStepRegistry,
  deps: EnrichStepDeps,
): void {
  registry.register(ENRICH_APPLY_STEP, async (ctx: JobStepContext) => {
    // Issue #5886 (6d): the market chain refuses a goalScreen
    // param by name — a goal run belongs on the goalScreen
    // definition, never on this step. (Moved here from the
    // bespoke step in #5827: the market chain's enrich node
    // is now the generic step.)
    refuseGoalScreenParam(ctx.params, ENRICH_APPLY_STEP);
    const { def, result, symbols } = await runEnrichStepJob(deps, ENRICH_APPLY_STEP, ctx);
    // Issue #5827 (#4437 slice 6): the screener chain requests
    // the gather-shaped hand-off with the spec's `handOff: true`
    // param, so the analyze hand-off mode consumes it exactly
    // as it consumed the bespoke step's. Without the param the
    // step returns the enrich summary alone — the enrich
    // family's behavior is unchanged.
    if (ctx.params.handOff === true) {
      return enrichHandOffResult(deps, def, result, symbols, ctx, " (screener hand-off)");
    }
    return {
      output: enrichSummaryOutput(def, result),
      descriptor: `enrich ${def.sourceId}/${def.dataset}: ${result.received}/${result.requested} rows persisted (artifact ${result.artifactId}, input run ${result.inputRunId})`,
    };
  });

  /**
   * Issue #5883 (#4437 slice 6a) — the screener's enrich
   * application beside `enrich.apply`: the same enrich job,
   * but the step returns the gather-shaped hand-off the
   * `analyze.screener` hand-off mode consumes
   * (`resolveScreenerHandOff`, analyzeJobs.ts) instead of the
   * enrich summary alone. Retained for slice 7 (#5828) to
   * retire: the spec no longer references it since #5827,
   * and the generic step carries the hand-off (see above).
   */
  registry.register(ENRICH_SCREENER_STEP, async (ctx: JobStepContext) => {
    // Issue #5886 (6d): the market chain refuses a goalScreen
    // param by name — a goal run belongs on the goalScreen
    // definition, never on this step.
    refuseGoalScreenParam(ctx.params, ENRICH_SCREENER_STEP);
    const { def, result, symbols } = await runEnrichStepJob(
      deps,
      ENRICH_SCREENER_STEP,
      ctx,
    );
    return enrichHandOffResult(deps, def, result, symbols, ctx, " (screener hand-off)");
  });
}

/**
 * THE composed step registry — the feed steps plus enrich.apply
 * plus analyze.apply (#3537) plus generate.apply (#3538) plus
 * deliver.apply (#3539), built identically in every residency
 * (the ScheduledAgent host, the workflow start path, the
 * workflow itself). One registry, one engine, every stage
 * family. The analyze deps are the third argument, the
 * generate deps the fourth, and the deliver deps the fifth;
 * the screener deps the sixth, the options deps the seventh,
 * and the options-chain deps (#4780) the eighth:
 * production compositions always pass them; a stage-scoped
 * test registry may omit them (the registry then simply lacks
 * those steps, exactly as registerEnrichStep alone composes
 * an enrich-only registry).
 */
export function createPipelineStepRegistry(
  feedDeps: FeedStepDeps,
  enrichDeps: EnrichStepDeps,
  analyzeDeps?: AnalyzeStepDeps,
  generateDeps?: GenerateStepDeps,
  deliverDeps?: DeliverStepDeps,
  // Issue #4190 (#3550 S1): the screener steps compose here too,
  // in both residencies — the same one-registry rule as the five
  // families. Absent ⇒ the registry simply lacks them, exactly
  // as registerAnalyzeStep alone composes an analyze-less one.
  screenerDeps?: ScreenerStepDeps,
  // Issue #4289: the options steps compose here too, in the
  // workflow residency — the resolving registration, which reads
  // the dispatch request back out of the stored definition and
  // rebuilds the stage ports per invocation. Absent ⇒ the
  // registry simply lacks them, as for the screener steps.
  optionsDeps?: OptionsWorkflowStepDeps,
  // Issue #4780: the options-chain steps compose here too, in both
  // residencies — the chain job's six steps, resolved per invocation
  // from the chain on the stored definition. Absent ⇒ the registry
  // simply lacks them, as for the options steps.
  optionsChainDeps?: OptionsChainStepDeps,
  // Issue #5118 (#5109 S2): research steps (`analyze.ooda` and `evaluate.apply`)
  // compose into the same one registry alongside `analyze.apply`.
  researchDeps?: ResearchStepDeps,
  // Issue #6833: the store step (`store.apply`) composes into
  // the same one registry. Absent ⇒ the store deps derive from
  // the family deps already composed here (the same four D1
  // dataset stores the producing stages write through), so
  // every existing composition gains the store stages with no
  // second wiring; a host may pass explicit deps to bind
  // different store instances.
  storeDeps?: StoreStepDeps,
  // Issue #7523: the seeding step (`seed.run`) composes into the
  // same one registry. Absent ⇒ the registry simply lacks it, as
  // for the screener and options steps.
  seedingDeps?: SeedingStepDeps,
): JobStepRegistry {
  const registry = createFeedStepRegistry(feedDeps);
  registerEnrichStep(registry, enrichDeps);
  if (analyzeDeps) registerAnalyzeStep(registry, analyzeDeps);
  if (analyzeDeps) registerScreenerAnalyzeStep(registry, analyzeDeps);
  // SupraDoc #7152 — the ONE generate.apply registration (#7174:
  // the generate-job contract lives in the engine; there is no
  // legacy delegation — every generate-job step runs the engine,
  // and the writer rides generateDeps (supraDocWriter, env-bound
  // by the host's generate-step deps builder) so the engine path
  // stores its canonical row + blobs. The generated store rides
  // along so the engine path persists the GeneratedDatasetArtifact
  // the merged status view reads.
  if (generateDeps)
    registerSupraDocGenerateStep(registry, {
      registry: generateDeps.registry,
      analyzedStore: generateDeps.analyzedStore,
      generatedStore: generateDeps.generatedStore,
      shardsFor: generateDeps.shardsFor,
      ...(generateDeps.supraDocWriter
        ? { writer: generateDeps.supraDocWriter }
        : {}),
    });
  registerStoreStep(
    registry,
    storeDeps ?? {
      feedStore: feedDeps.datasetStore,
      enrichedStore: enrichDeps.enrichedStore,
      analyzedStore: analyzeDeps?.analyzedStore ?? null,
      generatedStore: generateDeps?.generatedStore ?? null,
      deliveryStore: deliverDeps?.deliveryStore ?? null,
    },
  );
  if (deliverDeps) registerDeliverStep(registry, deliverDeps);
  if (screenerDeps) registerScreenerSteps(registry, screenerDeps);
  if (optionsDeps) registerOptionsWorkflowSteps(registry, optionsDeps);
  if (optionsChainDeps) registerOptionsChainSteps(registry, optionsChainDeps);
  if (researchDeps) registerResearchSteps(registry, researchDeps);
  if (seedingDeps) registerSeedingStep(registry, seedingDeps);
  return registry;
}

/* ------------------------------------------------------------------ */
/* The merged status view (UX + copilot — one source of truth)         */
/* ------------------------------------------------------------------ */

/**
 * One enrich job's surface status: the enriched-dataset view
 * (last run, rows persisted, freshness, lineage, history)
 * joined with the J1 pipeline view and the next scheduled
 * firing estimated from the declared cadence (the feed surface
 * view's shape, transposed).
 */
export interface EnrichJobSurfaceView {
  jobId: string;
  feedJobId: string;
  sourceId: DataProviderId;
  dataset: string;
  label: string;
  enrich: EnrichStatusView | null;
  pipeline: {
    state: string;
    currentRunId: string | null;
    lastRunStatus: string | null;
    lastRunAt: string | null;
    stages: JobStatusView["stages"];
  } | null;
  nextScheduledRun: string | null;
}

export async function buildEnrichJobSurfaceView(args: {
  entry: EnrichPipelineCatalogEntry;
  enrichedStore: EnrichedDatasetStore | null;
  registry: EnrichJobRegistry;
  pipeline: JobStatusView | null;
  nowMs: number;
}): Promise<EnrichJobSurfaceView> {
  const def = args.registry.get(args.entry.jobId);
  const enrich =
    args.enrichedStore && def
      ? await buildEnrichStatus(args.enrichedStore, def, args.nowMs)
      : null;
  const pipeline = args.pipeline
    ? {
        state: args.pipeline.instance?.state ?? "idle",
        currentRunId: args.pipeline.instance?.currentRunId ?? null,
        lastRunStatus: args.pipeline.latestRun?.outcome ?? null,
        lastRunAt:
          args.pipeline.latestRun?.finished ??
          args.pipeline.latestRun?.started ??
          null,
        stages: args.pipeline.stages,
      }
    : null;
  let nextScheduledRun: string | null = null;
  const schedule = args.pipeline?.definition.config.schedule;
  if (schedule?.enabled) {
    const anchor =
      args.pipeline?.instance?.runStartedAt ?? enrich?.lastRun?.startedAt ?? null;
    const cadence = def?.cadenceMinutes ?? null;
    if (anchor && cadence) {
      const at = Date.parse(anchor);
      if (!Number.isNaN(at)) {
        nextScheduledRun = new Date(at + cadence * 60_000).toISOString();
      }
    }
  }
  return {
    jobId: args.entry.jobId,
    feedJobId: args.entry.feedJobId,
    sourceId: args.entry.sourceId,
    dataset: args.entry.dataset,
    label: args.entry.label,
    enrich,
    pipeline,
    nextScheduledRun,
  };
}
