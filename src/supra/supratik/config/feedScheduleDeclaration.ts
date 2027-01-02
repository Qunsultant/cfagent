/**
 * SupraTik feed schedule declaration (slice A, #7665).
 *
 * SupraTik owns schedules: the feed schedule interval is declared
 * here, in the scheduling capability — never in a SupraTap feed
 * definition. SupraTap definitions declare only their freshness
 * budget; how often a feed job runs is this schedule's business.
 *
 * Leaf module by design (no imports): definition builders in
 * SupraTap and chain builders in SupraFlo read the declaration
 * without pulling the SupraTik barrel graph (which reaches back
 * through the schedule services into SupraTap — cycle evidence in
 * src/supra/supratik/core/feedSchedules.ts). Consumers outside
 * the definition builders use the @supra/tik barrel re-export.
 *
 * Values resolve through SupraSet (stored schedule configuration
 * wins); the env knob and this declared default are the recorded
 * fallbacks, in that order — the same precedence the feed-job
 * config resolver applies to operator rows.
 */

/** Declared default feed schedule interval: monthly (30 days). */
export const SUPRATIK_FEED_SCHEDULE_DEFAULT_INTERVAL_MINUTES = 43200;

/** Env knob naming one job's schedule interval override. */
export function feedScheduleIntervalKnobKey(jobId: string): string {
  return `FEED_JOB_${jobId.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_CADENCE_MINUTES`;
}

/**
 * Resolve a feed job's schedule interval in minutes: env knob
 * over the declared monthly default. A stored operator schedule
 * (SupraSet value / stored definition schedule) wins over both
 * at the composition site that holds it.
 */
export function resolveFeedScheduleIntervalMinutes(
  env: Record<string, string | undefined>,
  jobId: string,
  fallback: number = SUPRATIK_FEED_SCHEDULE_DEFAULT_INTERVAL_MINUTES,
): number {
  const raw = env[feedScheduleIntervalKnobKey(jobId)];
  if (typeof raw !== "string") return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
