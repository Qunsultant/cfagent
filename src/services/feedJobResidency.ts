/**
 * Feed-job residency configuration (#4171, amended by #6715, #6796).
 *
 * Feed jobs execute in workflow residency by default: the
 * Worker-side pipeline dispatcher is the control plane and
 * JobPipelineWorkflow (R2) is the preferred executor. The
 * residency is configuration, not code: FEED_JOB_RESIDENCY
 * selects "workflow" (R2, default), "host" (R1, the
 * sync host over the same D1 stores), or "in-memory" (R3,
 * an explicitly composed in-memory control). The feed
 * resolver reads FEED_JOB_RESIDENCY only — it never falls
 * back to PIPELINE_JOB_RESIDENCY (#6796), so feed behaviour
 * is unchanged by the pipeline-wide selector.
 * The #4171 one-way host refusal is superseded (#6715): no
 * residency is hardcoded away, and every residency owes the
 * same dispatch contract — create the run durably or refuse
 * by name.
 */
export type FeedJobResidency = "workflow" | "host" | "in-memory";

export const FEED_JOB_RESIDENCY_ENV = "FEED_JOB_RESIDENCY";
export const FEED_JOB_WORKFLOW_POLL_MS_ENV = "FEED_JOB_WORKFLOW_POLL_MS";

const DEFAULT_POLL_MS = 1000;

export function resolveFeedJobResidency(
  env: Record<string, unknown> | undefined | null,
): FeedJobResidency {
  const raw = env?.[FEED_JOB_RESIDENCY_ENV];
  if (raw === undefined || raw === null || raw === "") return "workflow";
  const value = String(raw).trim().toLowerCase();
  if (value === "workflow" || value === "host" || value === "in-memory") {
    return value;
  }
  throw new Error(
    `FEED_JOB_RESIDENCY must be "workflow" (R2, default), "host" (R1), or "in-memory" (R3), got ${JSON.stringify(raw)}`,
  );
}

export function resolveFeedWorkflowPollMs(
  env: Record<string, unknown> | undefined | null,
): number {
  const raw = env?.[FEED_JOB_WORKFLOW_POLL_MS_ENV];
  if (raw === undefined || raw === null || raw === "") return DEFAULT_POLL_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(
      `FEED_JOB_WORKFLOW_POLL_MS must be a positive number of milliseconds, got ${JSON.stringify(raw)}`,
    );
  }
  return value;
}
