/**
 * Workflow shard constants (leaf): shared defaults and screen
 * mode vocabulary for workflow and stage-runner contracts.
 */
import { DEFAULT_PIPELINE_POLICY } from "@supra/set";

/** Default cap on concurrently executing shards (provider rate-limit guard). */
export const DEFAULT_MAX_PARALLEL_SHARDS = 4;

/**
 * Default per-shard deadline (ms): the pipeline policy's
 * `stageTimeoutMs` default, not a second literal.
 *
 * @deprecated Use the pipeline policy (`pipeline.stageTimeoutMs`) instead.
 */
export const DEFAULT_SHARD_TIMEOUT_MS = DEFAULT_PIPELINE_POLICY.stageTimeoutMs;

export type ScreenMode = "deterministic" | "non-deterministic";
