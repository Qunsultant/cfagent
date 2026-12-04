// @vitest-environment node
/**
 * Issue #6796 (SupraFlo R2 parity, slice A1) — the pipeline-job residency
 * selector.
 *
 * `PIPELINE_JOB_RESIDENCY` governs every non-feed pipeline family (enrich /
 * analyze / generate / deliver / chains): "workflow" (R2) by default, "host"
 * (R1) or "in-memory" (R3) by configuration, never by a code change. Feed
 * keeps its own selector (`FEED_JOB_RESIDENCY`, #4171/#6715) untouched —
 * feed behaviour is unchanged by construction: the feed resolver reads
 * FEED_ only and never falls back to PIPELINE_.
 */
import { describe, expect, it } from "vitest";
import {
  PIPELINE_JOB_RESIDENCY_ENV,
  resolvePipelineJobResidency,
  type PipelineJobResidency,
} from "../src/services/pipelineJobResidency";
import { resolveFeedJobResidency } from "../src/supra/supraflo/config/feedJobResidency";

describe("pipeline-job residency selector (#6796)", () => {
  it("exposes the PIPELINE_JOB_RESIDENCY env name", () => {
    expect(PIPELINE_JOB_RESIDENCY_ENV).toBe("PIPELINE_JOB_RESIDENCY");
  });

  it("defaults to workflow (R2) when unset, null, or blank", () => {
    expect(resolvePipelineJobResidency(undefined)).toBe("workflow");
    expect(resolvePipelineJobResidency(null)).toBe("workflow");
    expect(resolvePipelineJobResidency({})).toBe("workflow");
    expect(resolvePipelineJobResidency({ PIPELINE_JOB_RESIDENCY: "" })).toBe("workflow");
  });

  it("accepts workflow, host, and in-memory (case-insensitive, trimmed)", () => {
    const cases: Array<[unknown, PipelineJobResidency]> = [
      ["workflow", "workflow"],
      ["Workflow", "workflow"],
      ["  host  ", "host"],
      ["HOST", "host"],
      ["in-memory", "in-memory"],
      ["In-Memory", "in-memory"],
    ];
    for (const [raw, expected] of cases) {
      expect(resolvePipelineJobResidency({ PIPELINE_JOB_RESIDENCY: raw })).toBe(expected);
    }
  });

  it("refuses an unknown value by name", () => {
    expect(() => resolvePipelineJobResidency({ PIPELINE_JOB_RESIDENCY: "r2" })).toThrow(
      /PIPELINE_JOB_RESIDENCY must be "workflow" \(R2, default\), "host" \(R1\), or "in-memory" \(R3\), got "r2"/,
    );
  });

  it("the feed resolver never falls back to PIPELINE_ (feed behaviour unchanged)", () => {
    // PIPELINE_=host must not move feed off R2: feed reads FEED_ only.
    expect(
      resolveFeedJobResidency({ PIPELINE_JOB_RESIDENCY: "host" }),
    ).toBe("workflow");
    expect(
      resolveFeedJobResidency({
        PIPELINE_JOB_RESIDENCY: "host",
        FEED_JOB_RESIDENCY: "host",
      }),
    ).toBe("host");
    expect(
      resolveFeedJobResidency({ FEED_JOB_RESIDENCY: "in-memory" }),
    ).toBe("in-memory");
  });
});
