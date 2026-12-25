import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script module has no types
import { enrollDecision, isRetryableEnqueueError } from "../scripts/ci/enrollment.mjs";
// @ts-expect-error script module has no types
import { generateAutoMergeWorkflow } from "../scripts/ci/generate-auto-merge-workflow.mjs";

const config = JSON.parse(
  readFileSync(new URL("../config/auto-merge.json", import.meta.url), "utf-8"),
);
const workflow = readFileSync(
  new URL("../.github/workflows/auto-merge-trusted.yml", import.meta.url),
  "utf-8",
);
const green = config.requiredChecks.map((name: string) => ({
  name,
  status: "COMPLETED",
  conclusion: "SUCCESS",
}));

describe("enrollment automation (#8618)", () => {
  it("policy declared once: no watchdog grace, retry declared", () => {
    expect(config.enrollment.watchdogGraceSeconds).toBe(0);
    expect(config.enrollment.enqueueRetry.attempts).toBeGreaterThan(1);
    expect(config.enrollment.enqueueRetry.backoffSeconds).toBeGreaterThan(0);
    expect(config.enrollment.checkRunScope).toBe("single-pr");
  });

  it("green required checks enroll; pending never green no-op", () => {
    expect(enrollDecision(green, config).action).toBe("enroll");
    const pending = enrollDecision(green.slice(1), config);
    expect(pending.action).toBe("wait-pending");
    expect(pending.pending).toBe(true);
  });

  it("enqueue in-progress rejection is retryable in-job", () => {
    expect(isRetryableEnqueueError("UNPROCESSABLE required check is in progress")).toBe(true);
    expect(isRetryableEnqueueError("FORBIDDEN")).toBe(false);
  });

  it("workflow is generated from declaration, thin caller, no duplicated shell logic", () => {
    expect(workflow).toBe(generateAutoMergeWorkflow(config));
    expect(workflow).toContain("scripts/ci/enrollment.mjs");
    expect(workflow).not.toContain("head_age");
    expect(workflow).not.toContain("900");
  });
});
