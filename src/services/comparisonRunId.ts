/**
 * The comparison run id mint: `cmp-<millis>-<random>` — the single
 * source of truth for the format (leaf). Issue #4276: the NLQ
 * runner mints the id before dispatch so the engine job
 * (`comparison:<runId>`) and the artifact carry one id.
 */
export function mintComparisonRunId(): string {
  return `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
