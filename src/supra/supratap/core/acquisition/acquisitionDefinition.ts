/**
 * Declared acquisition parameters, validation, and job definition
 * (plan Slice 3). One declaration: the runner, the workflow
 * definition, and generated surfaces read these parameters; cadence
 * is absent by design — freshness is the data-quality budget and
 * scheduling owns when the job runs.
 */
import { resolveProviderDataset } from "@supra/flo/vocabulary";
import { datasetStrategyFor, type DatasetStrategy } from "./datasetStrategies";

export const ACQUISITION_JOB_ID = "supratap-acquisition";
export const ACQUISITION_STEP = "feed.acquire";

export type AcquisitionConcurrency = "sequential" | "parallel";
export type UniverseDependencyPolicy = "refuse" | "dispatch-and-wait";

/** Every varying value of a run, declared — nothing fixed in code. */
export interface AcquisitionParameters {
  universe: string;
  dataset: string;
  primarySource: string;
  /** Registered source completing missing symbols/fields, or null. */
  gapFillSource: string | null;
  /** Maximum acceptable age of delivered values, milliseconds. */
  freshnessBudgetMs: number;
  /** Symbols per shard. */
  shardSize: number;
  concurrency: AcquisitionConcurrency;
  /** Parallel shard cap; sequential execution runs one shard at a time. */
  maxParallel: number;
  /** Missing/stale universe artifact: refuse, or dispatch hydration. */
  universeDependency: UniverseDependencyPolicy;
}

export const ACQUISITION_ERROR_CODES = {
  invalidParameter: "ACQUISITION_INVALID_PARAMETER",
  unsupportedPair: "ACQUISITION_UNSUPPORTED_SOURCE_DATASET",
  universeMissing: "ACQUISITION_UNIVERSE_MISSING",
  universeStale: "ACQUISITION_UNIVERSE_STALE",
  sourceIdentity: "ACQUISITION_SOURCE_IDENTITY_MISMATCH",
  emptyUniverse: "ACQUISITION_EMPTY_UNIVERSE",
  datasetNotWired: "ACQUISITION_DATASET_NOT_WIRED",
  sourceNotConfigured: "ACQUISITION_SOURCE_NOT_CONFIGURED",
  universeNotConfigured: "ACQUISITION_UNIVERSE_NOT_CONFIGURED",
} as const;

export class AcquisitionJobError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "AcquisitionJobError";
    this.code = code;
  }
}

function invalid(message: string): AcquisitionJobError {
  return new AcquisitionJobError(ACQUISITION_ERROR_CODES.invalidParameter, message);
}

export function positiveInt(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw invalid(
      `Acquisition parameter "${name}" must be a positive integer, got ${String(value)}.`,
    );
  }
}

/** Validate parameters and the provider x dataset matrix, before any call. */
export function validateAcquisitionParameters(params: AcquisitionParameters): {
  strategy: DatasetStrategy;
  canonicalDataset: string;
} {
  for (const name of ["universe", "dataset", "primarySource"] as const) {
    if (typeof params[name] !== "string" || !params[name].trim()) {
      throw invalid(`Acquisition parameter "${name}" must be a non-empty string.`);
    }
  }
  if (params.gapFillSource !== null && !params.gapFillSource?.trim()) {
    throw invalid('Acquisition parameter "gapFillSource" must be a source id or null.');
  }
  positiveInt(params.shardSize, "shardSize");
  positiveInt(params.maxParallel, "maxParallel");
  if (!Number.isFinite(params.freshnessBudgetMs) || params.freshnessBudgetMs <= 0) {
    throw invalid(
      `Acquisition parameter "freshnessBudgetMs" must be positive, got ${String(params.freshnessBudgetMs)}.`,
    );
  }
  if (params.concurrency !== "sequential" && params.concurrency !== "parallel") {
    throw invalid(
      `Acquisition parameter "concurrency" must be "sequential" or "parallel", got ${String(params.concurrency)}.`,
    );
  }
  if (params.universeDependency !== "refuse" && params.universeDependency !== "dispatch-and-wait") {
    throw invalid(
      `Acquisition parameter "universeDependency" must be "refuse" or "dispatch-and-wait".`,
    );
  }
  const strategy = datasetStrategyFor(params.dataset);
  if (!strategy) {
    throw invalid(`Dataset "${params.dataset}" has no declared dataset strategy.`);
  }
  for (const sourceId of [params.primarySource, params.gapFillSource]) {
    if (sourceId === null) continue;
    const pair = resolveProviderDataset(sourceId, params.dataset);
    if (!pair.ok) {
      throw new AcquisitionJobError(ACQUISITION_ERROR_CODES.unsupportedPair, pair.message);
    }
  }
  return { strategy, canonicalDataset: strategy.dataset };
}

/**
 * The declared job definition for the workflow capability: one
 * step, parameters and the universe dependency declared in its
 * params, shard size declared (shard keys are planned from the
 * resolved universe at run time), sequential/parallel execution
 * with the parallel cap on the node, and no schedule — cadence
 * belongs to the scheduling capability.
 */
export function buildAcquisitionJobDefinition(params: AcquisitionParameters): unknown {
  const { strategy } = validateAcquisitionParameters(params);
  const sources = [...new Set([params.primarySource, params.gapFillSource].filter(Boolean))];
  return {
    jobId: ACQUISITION_JOB_ID,
    name: `SupraTap acquisition — ${params.dataset} over ${params.universe}`,
    root: {
      kind: "feed",
      steps: [
        {
          step: ACQUISITION_STEP,
          params: {
            ...params,
            dataset: strategy.dataset,
            universeDependencyDeclaration: {
              kind: "universe",
              universe: params.universe,
              freshnessBudgetMs: params.freshnessBudgetMs,
              policy: params.universeDependency,
            },
          },
        },
      ],
      inputs: { sources, datasets: [strategy.dataset] },
      executionMode: { shape: "sharded", concurrency: params.concurrency },
      maxParallel: params.concurrency === "sequential" ? 1 : params.maxParallel,
    },
  };
}
