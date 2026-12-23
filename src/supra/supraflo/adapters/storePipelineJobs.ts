/**
 * Issue #6833 (convergence programme #6832, slice 1) — the
 * store stages as real engine stages: `store.apply`, the
 * generic recording step the screener spec places after every
 * producing stage (feed → store → enrich → store → analyze →
 * store → generate → store → deliver).
 *
 * Why a generic step, not the bespoke `screener.store`: the
 * bespoke step is goal-shaped (its input is the goal analysis
 * output) and records through agent doors
 * (`agent.screenStoreStage` → the orchestrator store door).
 * The market chain's stages are generic family steps, and the
 * #6699 direction is that workflow steps write through D1
 * ports/services, never agent calls. `store.apply` follows the
 * family idiom (`generate.apply` / `deliver.apply` over the
 * family registries and dataset ports): one step, parameterized
 * by `storeOf`, over the four D1 dataset ports.
 *
 * What a store stage records: each producing stage already
 * persisted its output through its dataset port (the feed /
 * enriched / analyzed / generated D1 stores). The store stage
 * verifies that persisted copy is readable through the same
 * port — a recording stage over an unreadable artifact refuses
 * by name rather than recording a success over nothing — and
 * returns the stage's counts and minted refs, which the engine
 * merges onto the unit's checkpoint entry (#6763), so the
 * stage's recorded work lives in its stage record. The
 * hand-off passes through verbatim: downstream stages consume
 * exactly the output the producing stage returned, so no
 * downstream contract changes.
 *
 * The generate → store stage additionally records the
 * canonical linkage as its refs: the canonical mas_reports row
 * id (`reportId`) and the per-format R2 keys (`formatKeys`).
 * The canonical row itself is written by generate's canonical
 * leg (#6762's tenant-aware seam, inside `runGenerateJob`);
 * the store stage records the linkage — canonical row +
 * format keys — as its stage output, never a second canonical
 * write.
 */
import type { FeedDatasetStore } from "@supra/tap";
import type { EnrichedDatasetStore } from "../../../data/enrichedDatasetPorts";
import type { AnalyzedDatasetStore } from "../../../data/analyzedDatasetPorts";
import type { GeneratedDatasetStore } from "../../../data/generatedDatasetPorts";
import type { DeliveryDatasetStore } from "../../../data/deliveryDatasetPorts";
import type { StageUnitRefs } from "../ports/stageRunnerPorts";
import {
  JobStepRegistry,
  refuseGoalScreenParam,
  type JobStepContext,
  type JobStepResult,
} from "../../../services/jobPipelineSteps";

/** The step name a store stage's configuration references. */
export const STORE_APPLY_STEP = "store.apply";

/** The producing stages a store stage may record. */
export const STORE_OF_KINDS = ["feed", "enrich", "analyze", "generate", "deliver"] as const;
export type StoreOfKind = (typeof STORE_OF_KINDS)[number];

/** Host-supplied wiring for the store step (one per residency). */
export interface StoreStepDeps {
  /** The feed-dataset store (feed → store). Null ⇒ not configured. */
  feedStore: FeedDatasetStore | null;
  /** The enriched-dataset store (enrich → store). Null ⇒ not configured. */
  enrichedStore: EnrichedDatasetStore | null;
  /** The analyzed-dataset store (analyze → store). Null ⇒ not configured. */
  analyzedStore: AnalyzedDatasetStore | null;
  /** The generated-dataset store (generate → store). Null ⇒ not configured. */
  generatedStore: GeneratedDatasetStore | null;
  /** The delivery-dataset store (deliver → store, #6895). Null ⇒ not configured. */
  deliveryStore: DeliveryDatasetStore | null;
}

/** The coded refusals an unwired or unverifiable store step fails with. */
export const STORE_NOT_CONFIGURED = "STORE_NOT_CONFIGURED";
export const STORE_OF_UNKNOWN = "STORE_OF_UNKNOWN";
export const STORE_INPUT_MISSING = "STORE_INPUT_MISSING";
export const STORE_ARTIFACT_MISSING = "STORE_ARTIFACT_MISSING";
export const STORE_ARTIFACT_UNREADABLE = "STORE_ARTIFACT_UNREADABLE";

const JOB_ID_PARAM: Record<StoreOfKind, string> = {
  feed: "feedJobId",
  enrich: "enrichJobId",
  analyze: "analyzeJobId",
  generate: "generateJobId",
  deliver: "deliverJobId",
};

const STORE_LABEL: Record<StoreOfKind, string> = {
  feed: "the feed-dataset store",
  enrich: "the enriched-dataset store",
  analyze: "the analyzed-dataset store",
  generate: "the generated-dataset store",
  deliver: "the delivery-dataset store",
};

function isStoreOfKind(value: unknown): value is StoreOfKind {
  return (
    typeof value === "string" &&
    (STORE_OF_KINDS as readonly string[]).includes(value)
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The producing stage's output for this unit: the hand-off
 * itself under monolith, the shard's entry when the hand-off
 * arrives as a per-shard map (the screener steps' `priorFor`
 * idiom).
 */
function priorFor(input: unknown, shardKey: string | null): Record<string, unknown> | null {
  const record = asRecord(input);
  if (!record) return null;
  if (shardKey) {
    const entry = asRecord(record[shardKey]);
    if (entry) return entry;
  }
  return record;
}

function numberField(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function countField(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.length;
  return undefined;
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * The counts a store stage records for its producing stage:
 * the requested/received/failed the producing stage's output
 * carries, plus the generate stage's report/format counts.
 * Only recorded numbers ride — a count the output does not
 * carry is absent, never invented.
 */
function storeCounts(
  storeOf: StoreOfKind,
  prior: Record<string, unknown>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of ["requested", "received", "failed"] as const) {
    const value = numberField(prior, key);
    if (value !== undefined) counts[key] = value;
  }
  if (counts.received !== undefined) counts.outputRows = counts.received;
  if (storeOf === "generate") {
    const reports = countField(prior, "reportsGenerated");
    if (reports !== undefined) counts.reportsGenerated = reports;
    const formats = countField(prior, "formatsGenerated");
    if (formats !== undefined) counts.formatsGenerated = formats;
  }
  if (storeOf === "deliver") {
    // Issue #6895 — delivery evidence as recorded counts: the
    // reports delivered, the per-channel outcomes (delivered /
    // already-delivered count as delivered; not_configured is
    // the named skip; failed stays failed), and the pairs a
    // delivery claim suppressed. Only recorded values ride.
    const reports = countField(prior, "reportsDelivered");
    if (reports !== undefined) counts.reportsDelivered = reports;
    const outcomes = prior.channelOutcomes;
    if (Array.isArray(outcomes)) {
      let delivered = 0;
      let skipped = 0;
      let channelsFailed = 0;
      for (const outcome of outcomes) {
        const status = asRecord(outcome)?.status;
        if (status === "delivered" || status === "already_delivered") delivered += 1;
        else if (status === "not_configured") skipped += 1;
        else if (status === "failed") channelsFailed += 1;
      }
      counts.channelsDelivered = delivered;
      counts.channelsSkipped = skipped;
      counts.channelsFailed = channelsFailed;
    }
    const claims = countField(prior, "suppressedClaims");
    if (claims !== undefined) counts.claimsSuppressed = claims;
    // Screener sink shape (#6895): the outcome rides the
    // output as delivered / deliverSkipped (+ coded
    // deliverSkipReason on the output itself).
    if (typeof prior.delivered === "boolean") {
      counts.channelsDelivered = prior.delivered ? 1 : 0;
      counts.channelsSkipped = prior.deliverSkipped === true ? 1 : 0;
      counts.channelsFailed =
        !prior.delivered && prior.deliverSkipped !== true ? 1 : 0;
    }
  }
  return counts;
}

/**
 * The refs a store stage records: the producing stage's
 * persisted artifact, and for generate → store the canonical
 * linkage (the mas_reports row id + the per-format R2 keys).
 */
function storeRefs(
  storeOf: StoreOfKind,
  prior: Record<string, unknown>,
): StageUnitRefs {
  const refs: StageUnitRefs = {};
  const artifactId = stringField(prior, "artifactId");
  if (artifactId) refs.artifactIds = [artifactId];
  if (storeOf === "deliver") {
    // Screener sink shape: the canonical row the delivery
    // outcome was recorded on.
    const reportId = stringField(prior, "reportId");
    if (reportId) refs.reportId = reportId;
  }
  if (storeOf === "generate") {
    const reportId = stringField(prior, "reportId");
    if (reportId) refs.reportId = reportId;
    const formatKeys: Record<string, string> = {};
    for (const format of ["pdf", "csv", "xlsx"] as const) {
      const key = stringField(prior, `${format}Key`);
      if (key) formatKeys[format] = key;
    }
    if (Object.keys(formatKeys).length > 0) refs.formatKeys = formatKeys;
  }
  return refs;
}

/**
 * Read the producing stage's persisted copy through its
 * dataset port. The feed port is keyed by (source, dataset);
 * the other three by family job id — each port's own keying,
 * read from the producing stage's output (never invented).
 * Returns undefined when the port is unwired or the copy is
 * absent; the caller distinguishes the two by name.
 */
async function readPersisted(
  deps: StoreStepDeps,
  storeOf: StoreOfKind,
  prior: Record<string, unknown>,
  jobId: string,
): Promise<unknown> {
  switch (storeOf) {
    case "feed": {
      if (!deps.feedStore) return undefined;
      const sourceId = stringField(prior, "sourceId");
      const dataset = stringField(prior, "dataset");
      if (!sourceId || !dataset) return undefined;
      return deps.feedStore.latestUsable(
        sourceId as Parameters<FeedDatasetStore["latestUsable"]>[0],
        dataset,
      );
    }
    case "enrich":
      return deps.enrichedStore?.latestUsable(jobId);
    case "analyze":
      return deps.analyzedStore?.latestUsable(jobId);
    case "generate":
      return deps.generatedStore?.latestUsable(jobId);
    case "deliver": {
      // Issue #6895 — deliver writes two persisted shapes. The
      // channel path persists a delivery-dataset artifact keyed
      // by deliver job id. The screener sink path persists its
      // outcome on the canonical row the generate stage minted
      // (reportId on the output); its readable persisted copy
      // is the generated artifact that row links. Verify the
      // copy the shape actually wrote — never invent one.
      const deliverJobId = stringField(prior, "deliverJobId") ?? jobId;
      if (deliverJobId) return deps.deliveryStore?.latestUsable(deliverJobId);
      const generateJobId = stringField(prior, "generateJobId") ?? "";
      return deps.generatedStore?.latestUsable(generateJobId);
    }
  }
}

/** Whether the store stage's dataset port is wired. */
function portWired(deps: StoreStepDeps, storeOf: StoreOfKind): boolean {
  switch (storeOf) {
    case "feed":
      return deps.feedStore !== null;
    case "enrich":
      return deps.enrichedStore !== null;
    case "analyze":
      return deps.analyzedStore !== null;
    case "generate":
      return deps.generatedStore !== null;
    case "deliver":
      // Either persisted shape's port satisfies the wiring
      // check; readPersisted refuses by name when the shape's
      // own copy is unreadable.
      return deps.deliveryStore != null || deps.generatedStore != null;
  }
}

/**
 * Register the store step on a registry. Hosts compose the
 * FULL registry through createPipelineStepRegistry (in
 * enrichPipelineJobs.ts); this function exists so a registry
 * built for tests can add the store step alone.
 */
export function registerStoreStep(
  registry: JobStepRegistry,
  deps: StoreStepDeps,
): void {
  registry.register(
    STORE_APPLY_STEP,
    async (ctx: JobStepContext): Promise<JobStepResult> => {
      // Issue #5886 (6d): the market chain refuses a goalScreen
      // param by name — a goal run belongs on the goalScreen
      // definition, whose store stage is the bespoke
      // screener.store, never this step.
      refuseGoalScreenParam(ctx.params, STORE_APPLY_STEP);
      const storeOf = ctx.params.storeOf;
      if (!isStoreOfKind(storeOf)) {
        throw new Error(
          `${STORE_OF_UNKNOWN}: step "${STORE_APPLY_STEP}" names storeOf "${typeof storeOf === "string" ? storeOf : "(absent)"}", which is not a producing stage (${STORE_OF_KINDS.join(", ")}) — refusing to record a stage this step does not know.`,
        );
      }
      const jobIdParam = JOB_ID_PARAM[storeOf];
      const prior = priorFor(ctx.input, ctx.shardKey);
      // The producing stage's own output carries its family job
      // id (deliver.apply returns deliverJobId); params win when
      // the builder injected one, the output is the fallback —
      // never an invented id.
      const jobId =
        stringField(ctx.params, jobIdParam) ??
        (prior ? stringField(prior, jobIdParam) : undefined) ??
        "";
      if (!portWired(deps, storeOf)) {
        throw new Error(
          `${STORE_NOT_CONFIGURED}: step "${STORE_APPLY_STEP}" (store of ${storeOf}) cannot run on this host — ${STORE_LABEL[storeOf]} is not wired. The run was refused rather than recording through an unwired path.`,
        );
      }
      if (!prior) {
        throw new Error(
          `${STORE_INPUT_MISSING}: step "${STORE_APPLY_STEP}" (store of ${storeOf}) received no ${storeOf} stage output to record — refusing to record an absent stage.`,
        );
      }
      const artifactId = stringField(prior, "artifactId");
      if (!artifactId) {
        throw new Error(
          `${STORE_ARTIFACT_MISSING}: the ${storeOf} stage output carries no persisted artifact id — the store stage records persisted outputs only, never an unpersisted hand-off.`,
        );
      }
      // The recording proof: the producing stage's persisted
      // copy is readable through its D1 dataset port. The
      // port reads by family job id (its latest usable copy);
      // an unreadable copy means the stage's persistence did
      // not land, and recording over it would be a false
      // success.
      const persisted = await readPersisted(deps, storeOf, prior, jobId);
      if (!persisted) {
        throw new Error(
          `${STORE_ARTIFACT_UNREADABLE}: ${STORE_LABEL[storeOf]} holds no usable artifact for job "${jobId}" — the ${storeOf} stage's persisted output (artifact ${artifactId}) is not readable, so the store stage refuses to record it.`,
        );
      }
      const counts = storeCounts(storeOf, prior);
      const refs = storeRefs(storeOf, prior);
      return {
        output: prior,
        descriptor: `store ${storeOf}: artifact ${artifactId} recorded (${counts.received ?? "?"}/${counts.requested ?? "?"} rows persisted)`,
        ...(Object.keys(counts).length > 0 ? { counts } : {}),
        ...(Object.keys(refs).length > 0 ? { refs } : {}),
      };
    },
  );
}
