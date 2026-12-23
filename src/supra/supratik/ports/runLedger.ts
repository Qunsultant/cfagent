/**
 * SupraTik ports — run ledger (#7215).
 *
 * The run ledger is D1: every schedule firing, cron dispatch, and
 * copilot cycle writes its record through the D1 run-ledger store
 * (issue #6101 — no DO row, no projector). A firing with no D1 row
 * is a firing with no record, never a silent success.
 *
 * The callback-run wrapper (`recordScheduleCallbackRun`) still
 * takes the host's sql handle for its kill-switch / firing-rate /
 * paused-gate reads — those gates read host settings — but the
 * RECORD it writes is the D1 row below. The wrapper itself lives
 * in its one home (./orchestrator/scheduleCallbackRunRecords) and
 * is re-exported through core/callbacks.
 */
export {
  buildJobRunRecord,
  type JobRunRecord,
} from "../../supraflo/core/jobRunRecords";
export {
  createJobRunRecordAdapter,
  recordLedgerRunD1,
  resolveLedgerAttribution,
} from "../../../data/createJobRunRecordPorts";
