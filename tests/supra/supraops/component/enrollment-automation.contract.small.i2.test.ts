import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script module has no types
import {
  buildGraphqlArgs,
  STATE_QUERY,
  enrollDecision,
  isRetryableEnqueueError,
  nextPendingAction,
  // @ts-expect-error script module has no types
} from "../../../../scripts/supraops/deliver/enrollment/queue.mjs";
// @ts-expect-error script module has no types
import { generateAutoMergeWorkflow } from "../../../../scripts/supraops/deliver/enrollment/generate.mjs";

const config = JSON.parse(
  readFileSync(new URL("../../../../config/ci/enrollment.json", import.meta.url), "utf-8"),
);
const workflow = readFileSync(
  new URL("../../../../.github/workflows/auto-merge-trusted.yml", import.meta.url),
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

  it("pending wait is declared, bounded by job timeout, exits neutral (#8837)", () => {
    const wait = config.enrollment.pendingWait;
    expect(wait.attempts).toBeGreaterThan(1);
    expect(wait.backoffSeconds).toBeGreaterThan(0);
    expect(nextPendingAction(1, wait).action).toBe("poll-again");
    expect(nextPendingAction(wait.attempts, wait).action).toBe("wait-pending");
    const budgetSeconds =
      (wait.attempts - 1) * wait.backoffSeconds +
      (config.enrollment.enqueueRetry.attempts - 1) *
        config.enrollment.enqueueRetry.backoffSeconds +
      config.enrollment.settleSeconds;
    expect(budgetSeconds).toBeLessThan(config.enrollment.timeoutMinutes * 60);
  });

  it("enqueue in-progress rejection is retryable in-job", () => {
    expect(isRetryableEnqueueError("UNPROCESSABLE required check is in progress")).toBe(true);
    expect(isRetryableEnqueueError("FORBIDDEN")).toBe(false);
  });

  it("workflow is generated from declaration, thin caller, no duplicated shell logic", () => {
    expect(workflow).toBe(generateAutoMergeWorkflow(config));
    expect(workflow).toContain("scripts/supraops/deliver/enrollment/queue.mjs");
    expect(workflow).not.toContain("head_age");
    expect(workflow).not.toContain("900");
  });

  it("bootstrap fetch is atomic raw content, never base64 concatenation (#8619)", () => {
    // Regression: fetch() piped a failing default-branch contents call into
    // base64, then appended the fallback — corrupting enrollment.mjs
    // (base64 invalid input, GraphQL $id parse error). Raw media type +
    // capture-then-print makes fallback atomic: exactly one source wins.
    expect(workflow).not.toContain("base64");
    expect(workflow).toContain("application/vnd.github.raw+json");
  });

  it("bootstrap fetches one version-matched mechanism, never mixed refs (#8619)", () => {
    // Regression: fetch() tried default branch first and fell back to the PR
    // head per file, so config/verdict came from main while enrollment.mjs
    // came from the PR — mixed versions, GraphQL $id parse error persisted.
    // Declared policy: same-repo pull_request (job-gated) fetches the head
    // SHA the workflow itself came from; workflow_run/check_run/dispatch
    // fetch the default branch their workflow came from. One ref, all files.
    expect(config.enrollment.bootstrap).toEqual({
      pullRequestSameRepo: "head-sha",
      workflowRun: "default-branch",
      checkRun: "default-branch",
      workflowDispatch: "default-branch",
    });
    expect(workflow).toContain(
      "MECHANISM_REF: ${{ github.event_name == 'pull_request' && github.event.pull_request.head.sha || '' }}",
    );
    expect(workflow).toContain("?ref=$MECHANISM_REF");
    expect(workflow).not.toContain("FALLBACK_REF");
  });

  it("graphql variables are string fields, never typed conversion", () => {
    const args = buildGraphqlArgs("query($id: ID!) { node(id: $id) { id } }", {
      id: "PR_kwDOexample",
    });
    expect(args).toContain("-f");
    expect(args).toContain("id=PR_kwDOexample");
    expect(args).not.toContain("-F");
  });

  it("state query is brace-balanced and $id survives argv verbatim (#8619)", () => {
    // Regression: STATE_QUERY was missing one closing brace, so GraphQL
    // failed "Expected NAME, actual: (none)" at end of query. gh is invoked
    // via execFileSync argv (no shell), so $id must reach gh unexpanded.
    const opens = (STATE_QUERY.match(/\{/g) ?? []).length;
    const closes = (STATE_QUERY.match(/\}/g) ?? []).length;
    expect(closes).toBe(opens);
    const args = buildGraphqlArgs(STATE_QUERY, { id: "PR_kwDOexample" });
    expect(args).toContain(`query=${STATE_QUERY}`);
    expect(args.join(" ")).toContain("query($id: ID!)");
    expect(args.join(" ")).toContain("node(id: $id)");
    expect(args).not.toContain("-F");
  });
});
