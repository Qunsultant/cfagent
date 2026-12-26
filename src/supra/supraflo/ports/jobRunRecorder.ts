/**
 * Job run recorder seam (leaf): the async run-record contract
 * and its synchronous-store wrapper, shared by the pipeline
 * engine and record-store adapters.
 */
import type { JobRunRecord, JobRunRecordStore } from "../../../data/jobRunRecordPorts";
import { recordLedgerRun } from "../../../services/unifiedLedger";

/**
 * The async seam the engine consumes run records through. The
 * platform store (JobRunRecordStore) is synchronous because DO
 * SQLite is synchronous; this seam wraps it (and the D1 adapter)
 * without inventing a second store or record shape.
 */
export interface JobRunRecorder {
  recordRun(record: JobRunRecord): Promise<void>;
  listRuns(jobId: string, limit?: number): Promise<JobRunRecord[]>;
  latestRun(jobId: string): Promise<JobRunRecord | undefined>;
}

/** Wrap the platform's synchronous run-record store in the async seam. */
export function jobRunRecorderFromStore(store: JobRunRecordStore): JobRunRecorder {
  return {
    recordRun: async (record) => {
      // Issue #3121 Phase 2 (#3123): the seam records through the
      // one ledger entry (which re-validates the built row).
      recordLedgerRun(store, record);
    },
    listRuns: async (jobId, limit) => store.listByJob(jobId, limit),
    latestRun: async (jobId) => store.latestByJob(jobId),
  };
}
