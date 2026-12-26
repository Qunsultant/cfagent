/**
 * Research stage vocabulary (leaf): stage kinds, execution-mode
 * axes, and per-stage override maps shared by job config and the
 * research configuration contract.
 */
import type { PipelinePolicy } from "@supra/set";

/** The pipelinePolicy retry bucket a stage's units retry under. */
export type StageRetryBucket = keyof PipelinePolicy["retry"];

/** Issue #5916 — the six research stages, in execution order. */
export const RESEARCH_STAGE_KINDS = [
  "feed",
  "enrich",
  "analyze",
  "generate",
  "deliver",
  "evaluate",
] as const;
export type ResearchStageKind = (typeof RESEARCH_STAGE_KINDS)[number];

/** Issue #5916 / #6333 — the five execution-mode axes a research stage may override. */
export const EXECUTION_MODE_AXES = [
  "concurrency",
  "pacing",
  "delivery",
  "shape",
  "durability",
] as const;
export type ExecutionModeAxis = (typeof EXECUTION_MODE_AXES)[number];

/**
 * Issue #5916 — per-stage overrides, keyed by stage kind. Unset stages run
 * the job's mode; nothing is inferred and no stage gets a different default.
 */
export type ResearchStageModes = Partial<
  Record<ResearchStageKind, Partial<Record<ExecutionModeAxis, string>>>
>;

/** Issue #5109, Fix 2 — per-stage timeout overrides, keyed by stage kind. */
export type ResearchStageTimeouts = Partial<Record<ResearchStageKind, number>>;

/** Issue #5109, Fix 2 — per-stage retry-bucket overrides, keyed by stage kind. */
export type ResearchStageRetryBuckets = Partial<Record<ResearchStageKind, StageRetryBucket>>;
