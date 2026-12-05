// @vitest-environment node
/**
 * Issue #6798 (SupraFlo R2 parity, slice A3) — the discrete-job residency
 * selector.
 *
 * `DISCRETE_JOB_RESIDENCY` governs every discrete scheduled job that moves
 * to R2 (opportunity-hunt, the lifecycle digest
 * pass, the reports canonical-index backfill, #7218's `resource.*`
 * family): "workflow" (R2) by default,
 * "host" (R1) or "in-memory" (R3) by configuration, never by a code change.
 * (The index-refresh job was deregistered here by #6799 — the refresh
 * rides the feed job.)
 * The pipeline jobs keep their own selector (`PIPELINE_JOB_RESIDENCY`,
 * #6796) and feed jobs theirs (`FEED_JOB_RESIDENCY`, #4171/#6715) untouched
 * — this selector answers a question neither answers.
 */
import { describe, expect, it } from "vitest";
import {
  DISCRETE_JOB_EXECUTORS,
  DISCRETE_JOB_IDS,
  runDiscreteJobExecutor,
} from "../src/services/discreteJobExecutors";
import {
  DISCRETE_JOB_RESIDENCY_ENV,
  resolveDiscreteJobResidency,
  type DiscreteJobResidency,
} from "../src/services/discreteJobResidency";
import { resolvePipelineJobResidency } from "../src/services/pipelineJobResidency";
import { resolveFeedJobResidency } from "../src/supra/supraflo/config/feedJobResidency";

describe("discrete-job residency selector (#6798)", () => {
  it("exposes the DISCRETE_JOB_RESIDENCY env name", () => {
    expect(DISCRETE_JOB_RESIDENCY_ENV).toBe("DISCRETE_JOB_RESIDENCY");
  });

  it("defaults to workflow (R2) when unset, null, or blank", () => {
    expect(resolveDiscreteJobResidency(undefined)).toBe("workflow");
    expect(resolveDiscreteJobResidency(null)).toBe("workflow");
    expect(resolveDiscreteJobResidency({})).toBe("workflow");
    expect(resolveDiscreteJobResidency({ DISCRETE_JOB_RESIDENCY: "" })).toBe("workflow");
  });

  it("accepts workflow, host, and in-memory (case-insensitive, trimmed)", () => {
    const cases: Array<[unknown, DiscreteJobResidency]> = [
      ["workflow", "workflow"],
      ["Workflow", "workflow"],
      ["  host  ", "host"],
      ["HOST", "host"],
      ["in-memory", "in-memory"],
      ["In-Memory", "in-memory"],
    ];
    for (const [raw, expected] of cases) {
      expect(resolveDiscreteJobResidency({ DISCRETE_JOB_RESIDENCY: raw })).toBe(expected);
    }
  });

  it("refuses an unknown value by name", () => {
    expect(() => resolveDiscreteJobResidency({ DISCRETE_JOB_RESIDENCY: "r2" })).toThrow(
      /DISCRETE_JOB_RESIDENCY must be "workflow" \(R2, default\), "host" \(R1\), or "in-memory" \(R3\), got "r2"/,
    );
  });

  it("never moves the pipeline or feed selectors (each family reads its own var)", () => {
    expect(
      resolvePipelineJobResidency({ DISCRETE_JOB_RESIDENCY: "host" }),
    ).toBe("workflow");
    expect(
      resolveFeedJobResidency({ DISCRETE_JOB_RESIDENCY: "host" }),
    ).toBe("workflow");
    expect(
      resolveDiscreteJobResidency({ PIPELINE_JOB_RESIDENCY: "host" }),
    ).toBe("workflow");
    expect(
      resolveDiscreteJobResidency({ FEED_JOB_RESIDENCY: "host" }),
    ).toBe("workflow");
  });

  it("#6799 deregisters the index-refresh discrete job (the refresh rides the feed job)", async () => {
    expect(DISCRETE_JOB_IDS).toEqual([
      "opportunity-hunt",
      "lifecycle-digest",
      "reports-index-backfill",
      // Issue #7218 (ADR 0042 D3) — the `resource.*` family joins the
      // registry; the refresh stays deregistered (see above).
      "resource.rollup_daily",
      "resource.cap_alert",
      "resource.dashboard_comparison",
    ]);
    expect(
      (DISCRETE_JOB_EXECUTORS as Record<string, unknown>)["index-refresh-wikipedia"],
    ).toBeUndefined();
    await expect(
      runDiscreteJobExecutor({} as never, "index-refresh-wikipedia"),
    ).rejects.toThrow(/discrete_job_unknown: no discrete job "index-refresh-wikipedia"/);
  });
});
