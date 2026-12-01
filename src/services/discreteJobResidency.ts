/**
 * Discrete-job residency configuration (#6798, SupraFlo R2 parity slice A3).
 *
 * Every discrete scheduled job (opportunity-hunt, index-refresh-wikipedia,
 * the lifecycle digest pass, the reports canonical-index backfill) executes
 * in workflow residency by default: the dispatcher starts a
 * DiscreteJobWorkflow instance (R2) over the same D1 stores the host
 * execution reads. The residency is configuration, not code:
 * DISCRETE_JOB_RESIDENCY selects "workflow" (R2, default), "host" (R1, the
 * in-process execution over the same D1 stores), or "in-memory" (R3, tests
 * only — no in-memory composition exists in production, so it refuses by
 * name exactly like the pipeline selector).
 *
 * The pipeline jobs keep their own selector (`PIPELINE_JOB_RESIDENCY`, #6796)
 * and feed jobs theirs (`FEED_JOB_RESIDENCY`, #4171/#6715): this selector
 * answers a question neither answers (which residency a discrete scheduled
 * job runs in). No residency is hardcoded away, and every residency owes the
 * same dispatch contract — create the run durably or refuse by name.
 */
export type DiscreteJobResidency = "workflow" | "host" | "in-memory";

export const DISCRETE_JOB_RESIDENCY_ENV = "DISCRETE_JOB_RESIDENCY";

export function resolveDiscreteJobResidency(
  env: Record<string, unknown> | undefined | null,
): DiscreteJobResidency {
  const raw = env?.[DISCRETE_JOB_RESIDENCY_ENV];
  if (raw === undefined || raw === null || raw === "") return "workflow";
  const value = String(raw).trim().toLowerCase();
  if (value === "workflow" || value === "host" || value === "in-memory") {
    return value;
  }
  throw new Error(
    `DISCRETE_JOB_RESIDENCY must be "workflow" (R2, default), "host" (R1), or "in-memory" (R3), got ${JSON.stringify(raw)}`,
  );
}
