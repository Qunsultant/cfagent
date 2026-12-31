/**
 * Issue #6926 — the ledger outcome reads from the D1 record's
 * terminal state.
 *
 * The Schedules run ledger showed the two FAILED E*TRADE feed jobs
 * as "success". No legitimate writer sets an error on a success row
 * (the engine sets error only on failure; the fold fills it only on
 * a failed fold), so a success row carrying a failure error is a
 * contradiction the read resolves toward the failure. These tests pin
 * that read rule on normalizeJobRunRecord — the choke point every
 * D1 ledger read flows through (rowToRecord, fetchLedgerRuns).
 */
import { describe, it, expect } from "vitest";
import { normalizeJobRunRecord } from "../src/supra/supraflo/core/jobRunRecords";
import type { JobRunRecord   } from "@supra/flo/data/ports/jobRunRecordPorts";

function record(over: Partial<JobRunRecord> = {}): JobRunRecord {
  return {
    system: "orchestrator-schedule",
    jobId: "etrade-quotes",
    operation: "feed",
    started: "2026-11-30T11:19:00.000Z",
    finished: "2026-11-30T11:19:30.000Z",
    outcome: "success",
    triggeredBy: "manual",
    ...over,
  } as JobRunRecord;
}

describe("normalizeJobRunRecord outcome derivation (#6926)", () => {
  it("a success row carrying a failure error reads as failure", () => {
    const normalized = normalizeJobRunRecord(
      record({ error: "FEED_FETCH_FAILED: 101 requested, 0 received" }),
    );
    expect(normalized.outcome).toBe("failure");
    expect(normalized.error).toBe("FEED_FETCH_FAILED: 101 requested, 0 received");
  });

  it("a success row with no error still reads as success", () => {
    const normalized = normalizeJobRunRecord(record());
    expect(normalized.outcome).toBe("success");
  });

  it("a blank error is not failure evidence", () => {
    expect(normalizeJobRunRecord(record({ error: "   " })).outcome).toBe("success");
    expect(normalizeJobRunRecord(record({ error: "" })).outcome).toBe("success");
  });

  it("a failure row keeps its failure outcome and error", () => {
    const normalized = normalizeJobRunRecord(
      record({ outcome: "failure", error: "FEED_FETCH_FAILED: 101 requested, 0 received" }),
    );
    expect(normalized.outcome).toBe("failure");
    expect(normalized.error).toBe("FEED_FETCH_FAILED: 101 requested, 0 received");
  });

  it("a skipped row is untouched", () => {
    const normalized = normalizeJobRunRecord(
      record({ outcome: "skipped", detail: "missed-fire: cron did not fire" }),
    );
    expect(normalized.outcome).toBe("skipped");
  });

  it("does not mutate the input record", () => {
    const input = record({ error: "FEED_FETCH_FAILED: 101 requested, 0 received" });
    normalizeJobRunRecord(input);
    expect(input.outcome).toBe("success");
  });
});
