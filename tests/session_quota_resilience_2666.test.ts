/**
 * Issue #2666 (slice 2.11 second run, #1819 headroom) — session-store
 * quota resilience: provider limit-error classification + breaker.
 *
 * Tests written FIRST (TDD): this file must fail on the missing module
 * before the implementation lands. Coverage:
 * - The real DO rows-read message classifies as a limit error (it does
 *   NOT match the KV regex today — that is the gap).
 * - D1 free-tier read/write messages classify.
 * - The KV leg is reused (KV message, 429, "too many requests").
 * - Non-limit errors do NOT classify: "no such table", SQLITE_FULL
 *   (disk-full: reads still work per docs, only writes fail),
 *   generic errors, null/undefined.
 * - The breaker trips ONLY on limit errors, counts suppressed reads,
 *   never re-trips while blocked (no indefinite extension under
 *   sustained traffic), and resets via the test seam.
 */
import { describe, expect, it, beforeEach } from "vitest";
import { __resetSessionQuotaBreaker, isSessionQuotaBreakerOpen, isSessionQuotaLimitError, noteSuppressedSessionQuotaRead, sessionQuotaBreakerState, tripSessionQuotaBreaker } from "@supra/sec/throttle/sessionQuotaResilience";

const DO_ROWS_READ =
  "Exceeded allowed rows read in Durable Objects free tier.";
const DO_ROWS_WRITTEN =
  "Exceeded allowed rows written in Durable Objects free tier.";
const D1_READ_LIMIT =
  "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const D1_WRITE_LIMIT =
  "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const KV_LIMIT = "KV get() limit exceeded for the day.";

describe("session-store limit classification (#2666)", () => {
  it("classifies the real DO rows-read message", () => {
    expect(isSessionQuotaLimitError(new Error(DO_ROWS_READ))).toBe(true);
    expect(isSessionQuotaLimitError(DO_ROWS_READ)).toBe(true);
  });

  it("classifies the DO rows-written message", () => {
    expect(isSessionQuotaLimitError(new Error(DO_ROWS_WRITTEN))).toBe(true);
  });

  it("classifies D1 free-tier read/write limit messages", () => {
    expect(isSessionQuotaLimitError(new Error(D1_READ_LIMIT))).toBe(true);
    expect(isSessionQuotaLimitError(new Error(D1_WRITE_LIMIT))).toBe(true);
  });

  it("reuses the KV leg (KV message, 429, too many requests)", () => {
    expect(isSessionQuotaLimitError(new Error(KV_LIMIT))).toBe(true);
    expect(isSessionQuotaLimitError(new Error("429 Too Many Requests"))).toBe(
      true,
    );
    expect(isSessionQuotaLimitError("too many requests")).toBe(true);
  });

  it("does NOT classify non-limit errors", () => {
    expect(isSessionQuotaLimitError(new Error("no such table: usage_events"))).toBe(
      false,
    );
    // SQLITE_FULL is disk-full, not quota: reads still work per docs.
    expect(
      isSessionQuotaLimitError(new Error("database or disk is full: SQLITE_FULL")),
    ).toBe(false);
    expect(isSessionQuotaLimitError(new TypeError("boom"))).toBe(false);
    expect(isSessionQuotaLimitError(null)).toBe(false);
    expect(isSessionQuotaLimitError(undefined)).toBe(false);
  });
});

describe("session-store breaker (#2666)", () => {
  beforeEach(() => {
    __resetSessionQuotaBreaker();
  });

  it("starts open-for-traffic (not blocked)", () => {
    expect(isSessionQuotaBreakerOpen()).toBe(false);
    expect(sessionQuotaBreakerState().suppressedReads).toBe(0);
  });

  it("trips only on limit errors", () => {
    tripSessionQuotaBreaker(new Error("boom"));
    expect(isSessionQuotaBreakerOpen()).toBe(false);
    tripSessionQuotaBreaker(new Error(DO_ROWS_READ));
    expect(isSessionQuotaBreakerOpen()).toBe(true);
    expect(sessionQuotaBreakerState().lastError).toContain("rows read");
  });

  it("counts suppressed reads while blocked without re-tripping", () => {
    tripSessionQuotaBreaker(new Error(DO_ROWS_READ));
    const blockedUntil = sessionQuotaBreakerState().blockedUntil;
    noteSuppressedSessionQuotaRead();
    noteSuppressedSessionQuotaRead();
    const state = sessionQuotaBreakerState();
    expect(state.suppressedReads).toBe(2);
    // Suppression must not extend the block (no indefinite extension
    // under sustained traffic): the deadline is unchanged.
    expect(state.blockedUntil).toBe(blockedUntil);
  });

  it("resets via the test seam", () => {
    tripSessionQuotaBreaker(new Error(DO_ROWS_READ));
    expect(isSessionQuotaBreakerOpen()).toBe(true);
    __resetSessionQuotaBreaker();
    expect(isSessionQuotaBreakerOpen()).toBe(false);
    expect(sessionQuotaBreakerState().suppressedReads).toBe(0);
    expect(sessionQuotaBreakerState().lastError).toBeNull();
  });
});
