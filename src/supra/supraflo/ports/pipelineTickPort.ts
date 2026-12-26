/**
 * SupraFlo pipeline tick port — the tick outcome shape.
 *
 * Leaf contract: the tick implementation (doors/pipelineTick)
 * and its consumers (the consolidated cron entries) share this
 * one result type without importing the door graph.
 */
export interface PipelineTickResult {
  /** Specs dispatched this tick. */
  fired: number;
  /** Specs evaluated but not dispatched (not due / running / paused). */
  skipped: number;
  /** Specs whose dispatch threw, with the reason — the tick never fails for one job. */
  errors: Array<{ jobId: string; reason: string }>;
}
