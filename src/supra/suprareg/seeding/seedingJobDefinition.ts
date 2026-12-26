/**
 * Issue #7827 item 3 — SupraReg owns the seeding job definition
 * and mechanism; SupraFlo executes it on R2 with recorded stages
 * and one ledger row per run. This module is the ONE definition:
 * the SupraFlo execution home re-exports it, never redefines it.
 * The job id stays `supraflo-seeding` (stored definitions and
 * schedules already carry it; renaming would orphan them).
 */

/** The seeding job's id: one job, permanent (supraflo-SW-10). */
export const SEEDING_JOB_ID = "supraflo-seeding";

/** The seeding job's one step. */
export const SEED_RUN_STEP = "seed.run";

/**
 * The seeding job's raw J1 definition. The cadence is a parameter,
 * never a literal here: the caller resolves it through SupraSet
 * (`resolveSeedingCadenceMinutes`, env knob
 * `SEEDING_JOB_CADENCE_MINUTES` > file default 43200 = monthly).
 * The schedule is the SupraTik drift-repair schedule; deploy,
 * startup, and on-demand triggers dispatch the job directly,
 * not through this schedule.
 */
export function buildSeedingJobDefinition(cadenceMinutes: number): unknown {
  return {
    jobId: SEEDING_JOB_ID,
    name: "SupraReg seeding — seed files to D1, executed by SupraFlo (supratap-SW-1)",
    root: {
      kind: "seed",
      steps: [{ step: SEED_RUN_STEP, params: {} }],
      inputs: { sources: [], datasets: [] },
      schedule: {
        enabled: true,
        interval: `every ${cadenceMinutes} minutes`,
      },
    },
  };
}
