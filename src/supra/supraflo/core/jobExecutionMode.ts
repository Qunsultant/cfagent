/**
 * Job execution-mode axes (leaf): resolved from configuration at
 * dispatch. Owned by SupraFlo core; the data pipeline port
 * re-exports these types so existing importers keep resolving.
 */

/** How a node's children and shards fan out. */
export type JobConcurrencyMode = "sequential" | "parallel";
/** batch = all input items in one pass; online = item-by-item as a stream. */
export type JobPacingMode = "batch" | "online";
/** sync = the dispatcher awaits the terminal state; async = it returns a run handle. */
export type JobDeliveryMode = "sync" | "async";
/** monolith = one execution unit; sharded = one unit per configured shard key. */
export type JobShapeMode = "monolith" | "sharded";
/** durable = persistent checkpoints (default); in-memory = explicit opt-in ephemeral execution (#5282). */
export type JobDurabilityMode = "durable" | "in-memory";

/** The execution-mode axes, resolved from configuration at dispatch. */
export interface JobExecutionMode {
  concurrency: JobConcurrencyMode;
  pacing: JobPacingMode;
  delivery: JobDeliveryMode;
  shape: JobShapeMode;
  durability?: JobDurabilityMode;
}

export const DEFAULT_JOB_EXECUTION_MODE: JobExecutionMode = {
  concurrency: "sequential",
  pacing: "batch",
  delivery: "async",
  shape: "monolith",
};
