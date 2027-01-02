/** @deprecated superseded-by: src/supra/supraflo/ports/createJobPipelinePorts.ts (#7665 residency slice 3; consumers import @supra/flo; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #7530 DO-exit — composition root for the job-pipeline
 * stores. The stores live in D1 (AGENT_DB) only: a missing
 * binding fails closed, there is no Durable Object fallback.
 * The in-memory stores are constructed explicitly by tests and
 * local development through inMemoryJobPipelineAdapter.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  createD1JobPipelineDb,
  D1JobPipelineStores,
} from "./d1JobPipelineAdapter";
import type { JobPipelineStores } from "./jobPipelinePorts";

/** Build the pipeline stores over the shared D1 AgentDB binding. */
export function createJobPipelineStoresFromD1(
  d1: D1Database | undefined | null,
): JobPipelineStores {
  if (!d1) {
    throw new BusinessError(
      "Job pipeline storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  return new D1JobPipelineStores(createD1JobPipelineDb(d1));
}

export type { JobPipelineStores } from "./jobPipelinePorts";
export type { JobPipelineDb } from "./d1JobPipelineAdapter";
