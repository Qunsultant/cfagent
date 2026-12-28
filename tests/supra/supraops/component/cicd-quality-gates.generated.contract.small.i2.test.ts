/**
 * Generated mirrored contract (#8743): CI quality gates, retired from
 * flat manual tests/cicd_quality_gates_6941.test.ts on generated
 * equivalence — every title and assertion preserved verbatim.
 * Manual-test census strictly down in the same PR (check (r)).
 */
import { describe, expect, it } from "vitest";
import {
  evaluateCoverageThresholds,
  mergeCoverageReports,
  summarizeCoverage,
} from "../../../../scripts/supraops/build/aggregate-coverage.mjs";
import { validateQuarantine } from "../../../../scripts/supraops/verify/validate-quarantine.mjs";

describe("6941 CI quality gates", () => {
  it("merges counters across shards before computing the aggregate", () => {
    const files = mergeCoverageReports([
      {
        "/src/file.ts": { s: { 0: 1, 1: 0 }, f: { 0: 0 }, b: { 0: [1, 0] } },
      },
      {
        "/src/file.ts": { s: { 0: 0, 1: 2 }, f: { 0: 1 }, b: { 0: [0, 2] } },
      },
    ]);
    expect(summarizeCoverage(files)).toEqual({
      statements: { covered: 2, total: 2, pct: 100 },
      functions: { covered: 1, total: 1, pct: 100 },
      branches: { covered: 2, total: 2, pct: 100 },
    });
  });

  it("fails when coverage drops below the floor or the configured floor decreases", () => {
    const actual = { statements: { pct: 72.5 } };
    expect(
      evaluateCoverageThresholds(actual, { minimumStatementCoveragePercent: 70 }, {
        minimumStatementCoveragePercent: 68,
      }),
    ).toEqual([]);
    expect(
      evaluateCoverageThresholds(actual, { minimumStatementCoveragePercent: 69 }, {
        minimumStatementCoveragePercent: 70,
      }),
    ).toContain("Coverage threshold cannot decrease from 70% to 69%");
    expect(
      evaluateCoverageThresholds(actual, { minimumStatementCoveragePercent: 75 }),
    ).toContain("Statement coverage 72.50% is below the 75% minimum");
  });

  it("requires each quarantined test to have an owner and a future expiry", () => {
    const now = new Date("2026-04-15T12:00:00Z");
    expect(validateQuarantine([], now)).toEqual([]);
    expect(
      validateQuarantine([
        { file: "tests/flaky.test.ts", owner: "team", expires: "2026-04-16" },
      ], now),
    ).toEqual([]);
    expect(
      validateQuarantine([
        { file: "tests/flaky.test.ts", owner: "", expires: "2026-04-14" },
      ], now),
    ).toEqual([
      "tests/flaky.test.ts must name an owner",
      "tests/flaky.test.ts quarantine expired on 2026-04-14",
    ]);
  });
});
