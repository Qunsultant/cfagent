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
import { evaluateEnrollmentVerdict } from "../scripts/ci/enrollment/verdict.mjs";

const config = JSON.parse(
  readFileSync(new URL("../config/ci/enrollment.json", import.meta.url), "utf-8"),
) as {
  requiredChecks?: string[];
  enrollment?: {
    missingRequiredCheck?: string;
    concurrencyScope?: string;
    watchdogGroup?: string;
    fallbackVerdict?: { verdict: string; pending: boolean };
  };
};
const REQUIRED = config.requiredChecks ?? [];
// Expectations derive from the declaration, not hardcoded policy (#8454).
const POLICY = config.enrollment ?? {};
const green = (name: string) => ({ name, status: "COMPLETED", conclusion: "SUCCESS" });

const workflow = readFileSync(
  new URL("../.github/workflows/auto-merge-trusted.yml", import.meta.url),
  "utf-8",
);

describe("enrollment starvation (#8454)", () => {
  it("missing required check is pending, never a terminal green no-op", () => {
    const verdict = evaluateEnrollmentVerdict(REQUIRED.slice(1).map(green), REQUIRED, POLICY);
    expect(verdict.verdict).toBe("MISSING");
    expect(verdict.missing).toEqual([REQUIRED[0]]);
    expect(verdict.pending).toBe(true);
  });

  it("no required checks reported yet (PR just opened) is pending", () => {
    const verdict = evaluateEnrollmentVerdict([], REQUIRED, POLICY);
    expect(verdict.verdict).toBe("MISSING");
    expect(verdict.pending).toBe(true);
  });

  it("empty requiredChecks config still fails closed, not pending", () => {
    const verdict = evaluateEnrollmentVerdict(REQUIRED.map(green), [], POLICY);
    expect(verdict.verdict).toBe("MISSING");
    expect(verdict.pending).toBe(false);
  });

  it("policy is declared, and the custom YAML mirrors the declaration", () => {
    // Declaration is the source; YAML concurrency/fallback are the named
    // custom residue (evaluated before checkout / fetch-failure path),
    // pinned to the declaration here.
    expect(POLICY.missingRequiredCheck).toBe("pending");
    expect(POLICY.concurrencyScope).toBe("per-head-branch");
    expect(workflow).not.toContain("group: auto-merge-queue");
    expect(workflow).toContain("github.event.pull_request.head.ref");
    expect(workflow).toContain("github.event.workflow_run.head_branch");
    expect(workflow).toContain('github.event.check_run.check_suite.head_branch'); // #8618 generated thin caller, no watchdog sweep group
  });

  it("verdict-script fetch failure falls back pending, never silent green", () => {
    expect(workflow).not.toContain('{"verdict":"MISSING","pending":false}');
    expect(workflow).toContain("scripts/ci/enrollment/queue.mjs"); // #8618 mechanism decides pending, no YAML fallback string
  });
});
