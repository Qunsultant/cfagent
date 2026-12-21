/**
 * Merge-queue auto-rebase pin (owner direction 2026-12-20).
 * Scoped opposite of the retired updater (#7712): only ready,
 * auto-merge-labelled, unqueued PRs; rebase only; conflict named;
 * never enrolls.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain .mjs module
import { decidePullRequest, planRebases, conflictComment } from "../scripts/ci/mergeQueueAutoRebase.mjs";

const config = JSON.parse(
  readFileSync(new URL("../config/auto-merge.json", import.meta.url), "utf-8")
);
// .github/workflows/* is not writable through the GitHub connector
// (config/auto-merge.json note); the workflow is staged in-repo and
// moved into place by the owner grant. Pin reads either location.
import { existsSync } from "node:fs";
const workflowPath = existsSync(
  new URL("../.github/workflows/merge-queue-auto-rebase.yml", import.meta.url)
)
  ? "../.github/workflows/merge-queue-auto-rebase.yml"
  : "../docs/architecture/ci/merge-queue-auto-rebase.workflow.yml";
const workflow = readFileSync(new URL(workflowPath, import.meta.url), "utf-8");
const cli = readFileSync(
  new URL("../scripts/ci/merge-queue-auto-rebase.mjs", import.meta.url),
  "utf-8"
);

const base = {
  number: 1,
  state: "OPEN",
  isDraft: false,
  labels: ["auto-merge"],
  author: "OpenAIMP",
  baseRefName: "main",
  headRefName: "feat/x",
  headRefOid: "abc",
  isInMergeQueue: false,
  mergeable: "MERGEABLE",
  mergeStateStatus: "BEHIND",
  behindBy: 3,
  headRepositoryOwner: "Qunsultant",
};

describe("auto-rebase decision logic", () => {
  it("rebases a ready labelled behind PR", () => {
    expect(decidePullRequest(base, config, "Qunsultant").action).toBe("rebase");
  });
  it("attempts conflicting PR so conflict fails named, not silently", () => {
    const d = decidePullRequest(
      { ...base, behindBy: 0, mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" },
      config,
      "Qunsultant"
    );
    expect(d.action).toBe("rebase");
    expect(d.conflicting).toBe(true);
  });
  it("never touches draft, queued, unlabelled, excluded, fork, or up-to-date PRs", () => {
    for (const pr of [
      { ...base, isDraft: true },
      { ...base, isInMergeQueue: true },
      { ...base, labels: [] },
      { ...base, author: "dependabot[bot]" },
      { ...base, headRepositoryOwner: "someone-else" },
      { ...base, behindBy: 0 },
      { ...base, state: "CLOSED" },
    ]) {
      expect(decidePullRequest(pr, config, "Qunsultant").action).toBe("skip");
    }
  });
  it("bounds churn by maxPerRun and defers the rest named", () => {
    const prs = Array.from({ length: 8 }, (_, i) => ({ ...base, number: i + 1 }));
    const plan = planRebases(prs, config, "Qunsultant");
    expect(plan.rebases).toHaveLength(config.autoRebase.maxPerRun);
    expect(plan.skips.some((s: { reason: string }) => s.reason.includes("deferred"))).toBe(true);
  });
  it("conflict comment names files and the hold", () => {
    const c = conflictComment({ number: 7, baseBranch: "main", files: ["src/a.ts"] });
    expect(c).toContain("PR #7 held");
    expect(c).toContain("src/a.ts");
    expect(c).toContain("No push was made");
  });
});

describe("auto-rebase workflow pin", () => {
  it("is scoped, least-privilege, single-sweep, App-token", () => {
    expect(workflow).toContain("concurrency:");
    expect(workflow).toContain("cancel-in-progress: false");
    expect(workflow).toContain("actions/create-github-app-token@");
    expect(workflow).toContain("permission-contents: write");
    expect(workflow).toContain("permission-pull-requests: write");
    expect(workflow).not.toContain("ubuntu-latest");
    expect(workflow).not.toContain("schedule:");
  });
  it("never enrolls, never merge-commit updates, force-with-lease only", () => {
    expect(cli).not.toContain("enqueuePullRequest");
    expect(cli).not.toContain("updateBranch");
    expect(cli).not.toContain("enablePullRequestAutoMerge");
    expect(cli).toContain("--force-with-lease=");
    expect(cli).toContain("rebase");
    expect(cli).toContain("--dry-run");
  });
  it("config externalizes the mechanism", () => {
    expect(config.autoRebase.enabled).toBe(true);
    expect(config.autoRebase.conflictLabel).toBe("has-conflicts");
    expect(config.autoRebase.maxPerRun).toBeGreaterThan(0);
  });
});
