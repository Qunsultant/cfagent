/**
 * Generated mirrored contract (#8621): retired flat manual test
 * tests/feed_outcome_catalog_7413.test.ts moved into the mirrored
 * generated suite preserving its titles on generated equivalence
 * (#8643).
 */
/**
 * Issue #7413 (#7523) — the feed outcome-code convergence pin: every
 * FEED_* code the feed family emits lives in the one outcome catalog
 * as a FAILURE_FEED_* outcome (category "feed"), with the FEED_*
 * string as its read-time legacy alias. The FEED_JOB_CODES leaf
 * keeps the FEED_* values — no emitter changes, no envelope change,
 * no ledger-row change — and this pin fails the build if a FEED_*
 * code exists outside the catalog.
 */
import { describe, expect, it } from "vitest";
import catalog from "../../../../src/outcomes/outcomeCatalog.json";
import { getOutcome, resolveOutcome } from "../../../../src/outcomes/outcomeAspects";
import { FEED_JOB_CODES } from "@supra/tap";

/** The two feed codes that lived as raw string literals, not leaf entries. */
const FEED_JOB_NOT_CONFIGURED = "FEED_JOB_NOT_CONFIGURED";
const FEED_JOB_RUN_FAILED = "FEED_JOB_RUN_FAILED";
/** The emitted codedError value (feedJobs.ts:107, feedJobOutcomes.ts:106). */
const FEED_JOB_RUN_FAILED_LOWER = "feed_job_run_failed";

const ALL_FEED_CODES: readonly string[] = [
  ...Object.values(FEED_JOB_CODES),
  FEED_JOB_RUN_FAILED,
  FEED_JOB_RUN_FAILED_LOWER,
];

describe("feed outcome codes (#7413)", () => {
  it("converges every FEED_* code into the one catalog as FAILURE_FEED_* (category feed)", () => {
    expect(ALL_FEED_CODES).toHaveLength(25);
    const outcomes = (
      catalog as { outcomes: Record<string, { category: string }> }
    ).outcomes;
    const feedOutcomes = Object.keys(outcomes).filter((k) =>
      k.startsWith("FAILURE_FEED_"),
    );
    expect(feedOutcomes).toHaveLength(26);
    for (const code of ALL_FEED_CODES) {
      const expected =
        code === FEED_JOB_RUN_FAILED_LOWER
          ? "FAILURE_FEED_JOB_RUN_FAILED"
          : `FAILURE_${code}`;
      expect(feedOutcomes).toContain(expected);
      expect(outcomes[expected].category).toBe("feed");
      // The FEED_* string resolves at read time to the catalog entry.
      const resolved = resolveOutcome(code);
      expect(resolved.resolved).toBe(true);
      expect(resolved.code).toBe(expected);
      expect(getOutcome(code)?.code).toBe(expected);
    }
  });

  it("keeps the FEED_JOB_CODES leaf values unchanged — no emitter changes", () => {
    // The leaf is the code-side re-export: same names, same FEED_*
    // values, so no caller, envelope, or ledger row changes.
    for (const code of Object.values(FEED_JOB_CODES)) {
      expect(code).toMatch(/^FEED_[A-Z_]+$/);
    }
    expect(FEED_JOB_CODES.fetchFailed).toBe("FEED_FETCH_FAILED");
    expect(FEED_JOB_CODES.jobNotFound).toBe("FEED_JOB_NOT_FOUND");
  });
});
