/**
 * Enrollment starvation (#8454, under #7447).
 *
 * Regression 2026-12-24: #8420/#8428 clean + required-green + auto-merge
 * labelled, never queued. `auto-merge: enroll` ran once at PR open, before
 * required checks existed, and reported success; gate completions never
 * enrolled them. Two mechanism faults:
 *
 *  1. One workflow-level concurrency group (`auto-merge-queue`) for every
 *     event: GitHub keeps one running + one pending run per group and a new
 *     run cancels the pending one, so the check-completion watchdog flood
 *     cancels pending gate-completion enroll runs before they start.
 *     auto-ready-drafts.yml already groups per head branch for exactly
 *     this reason.
 *  2. A required check missing from the rollup (not yet reported) read as
 *     verdict MISSING with pending=false, so the enroll job exited green
 *     no-op ("leaving it for the next sweep") instead of loud-pending
 *     (#5930). Missing = not yet reported = pending; enrollment retries
 *     on the next gate completion and the check never claims success
 *     without a queue entry.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain .mjs mechanism, no types
import { evaluateEnrollmentVerdict } from "../scripts/ci/enrollment-verdict.mjs";

const config = JSON.parse(
  readFileSync(new URL("../config/auto-merge.json", import.meta.url), "utf-8"),
) as { requiredChecks?: string[] };
const REQUIRED = config.requiredChecks ?? [];
const green = (name: string) => ({ name, status: "COMPLETED", conclusion: "SUCCESS" });

const workflow = readFileSync(
  new URL("../.github/workflows/auto-merge-trusted.yml", import.meta.url),
  "utf-8",
);

describe("enrollment starvation (#8454)", () => {
  it("missing required check is pending, never a terminal green no-op", () => {
    const verdict = evaluateEnrollmentVerdict(REQUIRED.slice(1).map(green), REQUIRED);
    expect(verdict.verdict).toBe("MISSING");
    expect(verdict.missing).toEqual([REQUIRED[0]]);
    expect(verdict.pending).toBe(true);
  });

  it("no required checks reported yet (PR just opened) is pending", () => {
    const verdict = evaluateEnrollmentVerdict([], REQUIRED);
    expect(verdict.verdict).toBe("MISSING");
    expect(verdict.pending).toBe(true);
  });

  it("empty requiredChecks config still fails closed, not pending", () => {
    const verdict = evaluateEnrollmentVerdict(REQUIRED.map(green), []);
    expect(verdict.verdict).toBe("MISSING");
    expect(verdict.pending).toBe(false);
  });

  it("concurrency is per head branch, watchdog sweep in its own group", () => {
    expect(workflow).not.toContain("group: auto-merge-queue");
    expect(workflow).toContain("github.event.pull_request.head.ref");
    expect(workflow).toContain("github.event.workflow_run.head_branch");
    expect(workflow).toContain("'watchdog'");
  });

  it("verdict-script fetch failure falls back pending, never silent green", () => {
    expect(workflow).not.toContain('{"verdict":"MISSING","pending":false}');
    expect(workflow).toContain('{"verdict":"MISSING","pending":true}');
  });
});
