import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

function workflow(name: string): string {
  return readFileSync(
    new URL(`../.github/workflows/${name}`, import.meta.url),
    "utf-8",
  );
}

describe("GitHub Actions race mitigation (#6578)", () => {
  it("serializes merge-queue mutations without cancelling an in-flight enrollment", () => {
    const content = workflow("auto-merge-trusted.yml");
    expect(content).toMatch(/group:\s*auto-merge-queue/m);
    expect(content).toMatch(/cancel-in-progress:\s*false/m);
  });

  it("keeps ready checks scoped per head and rechecks draft state before flipping", () => {
    const content = workflow("auto-ready-drafts.yml");
    expect(content).toContain("group: auto-ready-${{ github.event.workflow_run.head_branch || 'sweep' }}");
    expect(content).toMatch(/cancel-in-progress:\s*false/m);
    expect(content).toContain('if [ "$STILL_DRAFT" != "true" ]');
  });

  it("scopes Policy Gate cancellation to the subject instead of a workflow-wide lock", () => {
    const content = workflow("policy-gate.yml");
    expect(content).toMatch(/github\.event\.pull_request\.number/);
    expect(content).toMatch(/github\.event\.merge_group\.head_sha/);
  });

  it("serializes failure and security sweeps that create GitHub issues", () => {
    const failure = workflow("ci-failure-self-heal.yml");
    const secops = workflow("secops-findings-watch.yml");
    expect(failure).toMatch(/group:\s*ci-failure-self-heal/m);
    expect(failure).toMatch(/cancel-in-progress:\s*false/m);
    expect(secops).toMatch(/group:\s*secops-findings-watch/m);
    expect(secops).toMatch(/cancel-in-progress:\s*false/m);
  });

  it("paginates failure and security sweep results and deduplicates repeated sweeps", () => {
    const failure = workflow("ci-failure-self-heal.yml");
    const secops = workflow("secops-findings-watch.yml");
    expect(failure).toContain("github.paginate");
    expect(failure).toContain("run_attempt");
    expect(failure).toContain("r.updated_at || r.run_started_at || r.created_at");
    expect(failure).toContain("attemptMatch");
    expect(failure).toContain("const filedAttempt = attemptMatch ? Number(attemptMatch[1]) : 1");
    expect(secops).toContain("github.paginate");
    expect(secops).toContain("filedMarkers");
  });

  it("deduplicates legacy Workflow Failure Watch issues as run attempt 1", () => {
    const failure = workflow("ci-failure-self-heal.yml");
    expect(failure).toContain("const attemptMatch = body.match(/\\*\\*Run attempt:\\*\\*\\s*(\\d+)/)");
    expect(failure).toContain("const filedAttempt = attemptMatch ? Number(attemptMatch[1]) : 1");
    expect(failure).toContain("return filedAttempt === runAttempt");
  });

    it("validates manual deletion-watchdog comparison ranges", () => {
    const deletion = workflow("deletion-watchdog.yml");
    const dispatch = deletion.split("  workflow_dispatch:")[1]?.split("permissions:")[0] ?? "";
    expect(dispatch).toContain("before:");
    expect(dispatch).toContain("required: true");
    expect(deletion).toContain("inputs.before");
    expect(deletion).toContain("github.event.before");
    expect(deletion).toContain('GITHUB_REF" != "refs/heads/main"');
    expect(deletion).toContain('git cat-file -e "$BEFORE^{commit}"');
    expect(deletion).toContain('git cat-file -e "$SHA^{commit}"');
    expect(deletion).toContain('git merge-base --is-ancestor "$BEFORE" "$SHA"');
    expect(deletion).not.toContain('DELETED=$(git diff --name-only --diff-filter=D "$BEFORE" "$SHA" || true)');
  });
it("scopes deletion-watchdog coalescing to each commit, not every push", () => {
    const deletion = workflow("deletion-watchdog.yml");
    expect(deletion).toMatch(/group:\s*deletion-watchdog-\$\{\{\s*github\.sha\s*\}\}/);
    expect(deletion).toMatch(/cancel-in-progress:\s*false/);
    expect(deletion).toContain("git diff --name-only --diff-filter=D \"$BEFORE\" \"$SHA\"");
  });

  it("uses exhaustive, fail-closed lookup before filing a deletion issue", () => {
    const deletion = workflow("deletion-watchdog.yml");
    const lookup = deletion.split("EXISTING=$(")[1]?.split("\n          if [ -n \"$EXISTING\" ]")[0] ?? "";
    expect(lookup).toContain("gh api --paginate");
    expect(lookup).toContain("issues?state=all&per_page=100");
    expect(lookup).toContain("contains(");
    expect(lookup).toContain("env.MARKER");
    expect(lookup).not.toContain("|| true");
    expect(deletion).toContain("deletion-watchdog-sha:$SHA");
    expect(deletion).toContain("skipping duplicate filing");
  });

  it("uses completion timestamps so long-running failures are not missed", () => {
    const failure = workflow("ci-failure-self-heal.yml");
    expect(failure).toContain("new Date(r.updated_at || r.run_started_at || r.created_at)");
    expect(failure).not.toContain("new Date(r.run_started_at || r.created_at) > cutoff");
  });
});
