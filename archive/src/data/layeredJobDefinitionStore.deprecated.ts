/** @deprecated superseded-by: src/supra/supraflo/core/layeredJobDefinitionStore.ts (#7665 residency slice 3; consumers import @supra/flo; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #7523 (supratap-SW-1) — the DB-first / file-fallback definitions
 * store: the one read composition for job definitions.
 *
 * Reads hit the primary (D1) first and fall back to the
 * file-composed store for ids the primary does not hold, so an
 * emptied D1 never fails a run — a missing stored definition
 * resolves from the seed files, read-only, in memory. Writes go
 * to the primary only: the seeding job is the only writer of D1
 * definition rows, and an operator schedule patch
 * (configurePipelineJob) must land in D1, never in the read-only
 * file overlay. `listDefinitions` merges both: a primary row wins
 * on conflict, a fallback row fills a gap — so the door, the
 * dropdowns, and `registerSchedules` all read the SAME merged
 * list, never a second catalogue shape.
 *
 * The fallback store is built by the capability that owns the
 * file catalogue (`createFileFeedDefinitionsStore`,
 * SupraTap) — this module is the capability-neutral combinator.
 */
import type {
  JobDefinition,
  JobDefinitionStore,
} from "./jobPipelinePorts";

export function createLayeredJobDefinitionStore(
  primary: JobDefinitionStore,
  fallback: JobDefinitionStore,
): JobDefinitionStore {
  return {
    async saveDefinition(definition: JobDefinition): Promise<void> {
      await primary.saveDefinition(definition);
    },
    async getDefinition(jobId: string): Promise<JobDefinition | null> {
      return (
        (await primary.getDefinition(jobId)) ??
        (await fallback.getDefinition(jobId))
      );
    },
    async getDefinitionVersion(
      jobId: string,
      version: number,
    ): Promise<JobDefinition | null> {
      // History lives in D1 only: the file overlay has no versions.
      return primary.getDefinitionVersion(jobId, version);
    },
    async listDefinitions(): Promise<JobDefinition[]> {
      const [primaryRows, fallbackRows] = await Promise.all([
        primary.listDefinitions(),
        fallback.listDefinitions(),
      ]);
      const seen = new Set(primaryRows.map((d) => d.jobId));
      return [
        ...primaryRows,
        ...fallbackRows.filter((d) => !seen.has(d.jobId)),
      ];
    },
  };
}
