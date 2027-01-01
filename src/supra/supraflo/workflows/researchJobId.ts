/**
 * Research engine job identity (leaf): canonical engine job id
 * `research:<runId>` and stage artifact keys.
 */
import { runIdBody } from "../../../services/runIdBody";

export const RESEARCH_JOB_ID_PREFIX = "research:";

/** Canonical engine job id for a research run (`research:<runId>`). */
export function researchEngineJobId(runId: string): string {
  // Issue #5911 — the platform's run ids carry the `run:` type marker; a
  // job-instance id is `<kind>:<runBody>`, so the marker is dropped here.
  // A legacy `rsr_…` id has no marker and passes through unchanged.
  return `${RESEARCH_JOB_ID_PREFIX}${runIdBody(runId)}`;
}

/** DO-storage checkpoint artifact key for a research stage. */
export function researchArtifactKey(runId: string, stageId: string): string {
  return `${RESEARCH_JOB_ID_PREFIX}${runIdBody(runId)}:${stageId}`;
}
