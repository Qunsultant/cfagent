/**
 * Pipeline-job residency configuration (#6796, SupraFlo R2 parity slice A1).
 *
 * Every non-feed pipeline family (enrich / analyze / generate / deliver /
 * chains) executes in workflow residency by default: the Worker-side
 * dispatcher starts a JobPipelineWorkflow instance (R2) over the same D1
 * stores the host control reads. The residency is configuration, not code:
 * PIPELINE_JOB_RESIDENCY selects "workflow" (R2, default), "host" (R1, the
 * sync host over the same D1 stores), or "in-memory" (R3, an explicitly
 * composed in-memory control).
 *
 * Feed jobs keep their own selector (`FEED_JOB_RESIDENCY`, #4171/#6715):
 * the feed resolver reads FEED_ only and never falls back to PIPELINE_, so
 * feed behaviour is unchanged by this slice. No residency is hardcoded away,
 * and every residency owes the same dispatch contract — create the run
 * durably or refuse by name.
 */
export type PipelineJobResidency = "workflow" | "host" | "in-memory";

export const PIPELINE_JOB_RESIDENCY_ENV = "PIPELINE_JOB_RESIDENCY";

export function resolvePipelineJobResidency(
  env: Record<string, unknown> | undefined | null,
): PipelineJobResidency {
  const raw = env?.[PIPELINE_JOB_RESIDENCY_ENV];
  if (raw === undefined || raw === null || raw === "") return "workflow";
  const value = String(raw).trim().toLowerCase();
  if (value === "workflow" || value === "host" || value === "in-memory") {
    return value;
  }
  throw new Error(
    `PIPELINE_JOB_RESIDENCY must be "workflow" (R2, default), "host" (R1), or "in-memory" (R3), got ${JSON.stringify(raw)}`,
  );
}
