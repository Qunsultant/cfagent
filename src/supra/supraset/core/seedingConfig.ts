/**
 * Issue #7523 — SupraSet seeding config: the seeding job's
 * configuration, resolved the one way (env > file default, the
 * #6799 pattern). The cadence is the SupraTik drift-repair
 * schedule's interval.
 *
 * The monthly floor (owner, 2026-12-10): no scheduled job may have
 * a default schedule shorter than monthly. A knob value below the
 * floor refuses BY NAME — it is never silently clamped to monthly,
 * and a missing knob resolves to the file default, never to a code
 * default hidden in the job builder.
 */

/** The file-default seeding cadence: monthly (30 days). */
export const SEEDING_JOB_CADENCE_MINUTES_DEFAULT = 43200;

/** The monthly floor, in minutes: no schedule shorter than this. */
export const SEEDING_JOB_CADENCE_MINUTES_FLOOR = 43200;

/** The env knob that overrides the file default. */
export const SEEDING_JOB_CADENCE_ENV_KNOB = "SEEDING_JOB_CADENCE_MINUTES";

/** Resolve the seeding cadence in minutes (env knob > file default). */
export function resolveSeedingCadenceMinutes(
  env: Record<string, string | undefined>,
): number {
  const raw = env[SEEDING_JOB_CADENCE_ENV_KNOB];
  if (raw === undefined || raw.trim() === "") {
    return SEEDING_JOB_CADENCE_MINUTES_DEFAULT;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(
      `${SEEDING_JOB_CADENCE_ENV_KNOB} must be a whole number of minutes, got "${raw}".`,
    );
  }
  if (parsed < SEEDING_JOB_CADENCE_MINUTES_FLOOR) {
    throw new Error(
      `${SEEDING_JOB_CADENCE_ENV_KNOB} must be at least ${SEEDING_JOB_CADENCE_MINUTES_FLOOR} minutes (monthly) — no scheduled job may have a default schedule shorter than monthly. Got ${parsed}.`,
    );
  }
  return parsed;
}
