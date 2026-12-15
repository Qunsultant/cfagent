/**
 * CI/CD Optimization, Integrity, and Velocity Guards (#2497, #2499, merge_group shard tiering).
 *
 * Merge_group-only shard tiering: test-shard is split into test-shard-pr
 * (parallel with fast-gates on pull_request) and test-shard-mq (needs
 * fast-gates on merge_group); test-and-verify accepts exactly the dedup/docs,
 * PR, and merge_group paths.
 *
 * Verifies:
 * 1. policy-gate.yml runs on both pull_request and merge_group and passes GH_TOKEN
 *    so scripts/ci/policy_gate.py evaluates each queued PR individually + aggregate.
 * 2. ci.yml enforces a 24h non-transitive tree-dedup anchor (verifying Fast gates +
 *    all 4 Tests shards concluded success), supports a docs-only fast path inside
 *    load-environment, writes to $GITHUB_STEP_SUMMARY, and keeps test-and-verify on if: always().
 * 3. gitleaks.yml verifies the SHA-256 checksum of the OSS gitleaks binary, scans
 *    merge-base..HEAD on PR/merge_group, and includes a nightly full-history schedule backstop.
 * 4. Enrollment is scoped to unqueued labelled PRs so Merge Queue is the sole updater for queued PRs (#2546; auto-update-prs-app.yml retired in #7712).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const policyGateYml = readFileSync(
  new URL("../.github/workflows/policy-gate.yml", import.meta.url),
  "utf-8"
);
const ciYml = readFileSync(
  new URL("../.github/workflows/ci.yml", import.meta.url),
  "utf-8"
);
const gitleaksYml = readFileSync(
  new URL("../.github/workflows/gitleaks.yml", import.meta.url),
  "utf-8"
);
// #7712: auto-update-prs-app.yml is retired (.deprecated); its enrollment
// scoping guards live in auto-merge-trusted.yml and are pinned below.
const autoMergeTrustedYml = readFileSync(
  new URL("../.github/workflows/auto-merge-trusted.yml", import.meta.url),
  "utf-8"
);
const conflictLabelYml = readFileSync(
  new URL("../.github/workflows/conflict-label-workflow.yml", import.meta.url),
  "utf-8"
);
const autoMergeConfig = JSON.parse(
  readFileSync(new URL("../config/auto-merge.json", import.meta.url), "utf-8")
);

describe("CI/CD Merge Queue + Policy Gate + Tree-Hash Deduplication (#2497, #2499)", () => {
  it("triggers Policy Gate on merge_group with GH_TOKEN for per-PR evaluation", () => {
    expect(policyGateYml).toMatch(/^\s*merge_group:\s*$/m);
    expect(policyGateYml).toContain(
      "if: github.event_name == 'merge_group' || github.event.pull_request.state == 'open'"
    );
    expect(policyGateYml).toContain("GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}");
  });

  it("enforces non-transitive 24h tree-dedup anchor, docs-only fast path, and step summary audit trail", () => {
    expect(ciYml).toContain("git rev-parse 'HEAD^{tree}'");
    expect(ciYml).toContain("verify_anchor_jobs()");
    expect(ciYml).toContain("24 hours ago");
    expect(ciYml).toContain("docs_only");
    expect(ciYml).toContain("GITHUB_STEP_SUMMARY");
    expect(ciYml).toContain("if: needs.load-environment.outputs.tree_already_verified != 'true'");
    expect(ciYml).toContain("if: always()");
    expect(ciYml).toContain("name: Test & Build (Node 22) [PROD]");
    // #7712: the dedup wording is method-neutral — the merge_group tree is
    // the queue's result tree for the configured mergeMethod.
    expect(ciYml).toContain("updated onto main");
    expect(ciYml).toContain("method-neutral (#7712)");
    expect(ciYml).not.toContain("rebased onto main");
  });

  it("pins OSS gitleaks SHA-256 checksum, scans merge-base..HEAD, and runs a nightly full-history backstop", () => {
    expect(gitleaksYml).toContain("fa0500f6b7e41d28791ebc680f5dd9899cd42b58629218a5f041efa899151a8e");
    expect(gitleaksYml).toContain("sha256sum --check --strict");
    expect(gitleaksYml).toContain('gitleaks git --log-opts="${BASE_MERGE}..HEAD"');
    expect(gitleaksYml).toMatch(/^\s*schedule:\s*$/m);
    expect(gitleaksYml).not.toContain("uses: gitleaks/gitleaks-action@v2");
  });

  it("splits test-shard into PR and merge_group jobs with merge_group-only tiering", () => {
    expect(ciYml).toContain("test-shard-pr:");
    expect(ciYml).toContain("test-shard-mq:");
    expect(ciYml).toContain("Tests PR (shard");
    expect(ciYml).toContain("Tests MQ (shard");
    // #3924: the PR job now also waits for fast-gates, so a typecheck, build or
    // pin-suite failure never spends four shard runners. Its merge_group split
    // (the job below) is unchanged.
    expect(ciYml).toMatch(/test-shard-pr:[\s\S]*?needs: \[load-environment, fast-gates\]/);
    expect(ciYml).toContain("github.event_name != 'merge_group'");
    // MQ job waits for fast-gates before burning 4 shard runners
    expect(ciYml).toMatch(/test-shard-mq:[\s\S]*?needs: \[load-environment, fast-gates\]/);
    expect(ciYml).toContain("github.event_name == 'merge_group'");
    // Both jobs keep the tree-dedup skip and the shard matrix
    expect(ciYml).toContain("needs.load-environment.outputs.tree_already_verified != 'true'");
    // test-and-verify still reports the required name and accepts all three paths
    expect(ciYml).toContain(
      "needs: [load-environment, fast-gates, test-shard-pr, test-shard-mq, coverage-gate, dependency-review]",
    );
    expect(ciYml).toContain("needs.test-shard-pr.result");
    expect(ciYml).toContain("needs.test-shard-mq.result");
    expect(ciYml).toContain("PR event: fast-gates and test-shard-pr passed");
    expect(ciYml).toContain("merge_group event: fast-gates and test-shard-mq passed");
    // Dedup anchor must still recognise the renamed shard jobs (otherwise
    // every merge_group run would re-run the full suite instead of deduping)
    expect(ciYml).toContain('Tests (PR|MQ)');
  });

  it("keeps enrollment scoped to unqueued labelled PRs so Merge Queue is the sole updater for queued PRs (#2546, #7712)", () => {
    // The retired updater's scoping (skip queued PRs, require the auto-merge
    // label) is auto-merge-trusted.yml's enrollment contract now.
    expect(autoMergeTrustedYml).toContain("isInMergeQueue");
    expect(autoMergeTrustedYml).toContain("does not carry $LABEL yet");
    expect(autoMergeTrustedYml).toContain("is already in the merge queue");
  });

  it("does not configure environment deployments on PR/MQ test shards to avoid manual approval gates (#2580)", () => {
    const testShardPrBlock = ciYml.match(/test-shard-pr:[\s\S]*?(?=\n\s\s#|\ntest-shard-mq:)/)?.[0] || "";
    expect(testShardPrBlock).not.toContain("environment:");
    const testShardMqBlock = ciYml.match(/test-shard-mq:[\s\S]*?(?=\n\s\s#|\ntest-and-verify:)/)?.[0] || "";
    expect(testShardMqBlock).not.toContain("environment:");
  });

  it("protects in-flight CI runs and skips conflicting PRs at enrollment (#2580, #7712)", () => {
    // The whole-rollup verdict replaces the retired updater's per-PR state
    // checks: pending checks are not a decision, conflicts never enroll.
    expect(autoMergeTrustedYml).toContain("statusCheckRollup");
    expect(autoMergeTrustedYml).toContain("checks are still running on the head");
    expect(autoMergeTrustedYml).toContain("has merge conflicts");
  });

  it("enrolls by queue entry, the method-agnostic path driven by config mergeMethod (#2580, #4305, #7712)", () => {
    // GitHub records an auto-merge request's method as the repository
    // default, so a request whose method differs from config mergeMethod
    // can never merge; the queue entry is the enrollment, and the queue
    // owns the configured strategy.
    expect(autoMergeTrustedYml).toContain("enqueuePullRequest(input: { pullRequestId: $id })");
    expect(autoMergeTrustedYml).not.toContain("enablePullRequestAutoMerge");
    expect(autoMergeTrustedYml).toContain("mergeQueueEntry");
    // #7712: the method and dead-request handling come from config, and a
    // dead request is disabled before enrollment under disable-and-enroll.
    expect(autoMergeTrustedYml).toContain(".mergeMethod");
    expect(autoMergeTrustedYml).toContain("disablePullRequestAutoMerge");
    expect(autoMergeTrustedYml).toContain("disable-and-enroll");
    expect(autoMergeTrustedYml).toContain("can never merge");
  });

  it("ships merge method as config (SQUASH default, REBASE allowed) and confirmed conflict labelling (#7712)", () => {
    // Zero behavior change: the parameter ships at today's values; the
    // squash flip is a later settings action on these values alone.
    expect(autoMergeConfig.mergeMethod).toBe("SQUASH");
    expect(autoMergeConfig.allowedMergeMethods).toEqual(["SQUASH", "REBASE"]);
    expect(autoMergeConfig.deadMethodHandling).toBe("disable-and-enroll");
    expect(autoMergeConfig.branchUpdateMode).toBe("queue");
    expect(autoMergeConfig.conflictLabelMode).toBe("confirmed");
    expect(autoMergeConfig.squashMessage).toBe("title-and-body");
    // Confirmed mode: label only on dirty AND mergeable === false, with
    // the phantom guard logged; the mode is read from the default branch.
    expect(conflictLabelYml).toContain("conflictLabelMode");
    expect(conflictLabelYml).toContain("data.mergeable === false");
    expect(conflictLabelYml).toContain("phantom guard");
    expect(conflictLabelYml).toContain("config/auto-merge.json");
  });
});
