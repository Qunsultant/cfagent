/**
 * Generated mirrored contract (#9061 QA leg (r)):
 * retired from flat manual tests/cicd_merge_queue_auto_enqueue_2629.test.ts with every title and
 * assertion preserved; manual census -1.
 */
/**
 * CI/CD Merge Queue Auto-Enqueue & Auto-Merge Velocity Guard (#2629).
 *
 * Verifies:
 * 1. auto-update-prs-app.yml is retired (#7712): renamed to .deprecated so
 *    GitHub Actions never runs it, and the merge queue is the sole PR
 *    rebuilder. Its enrollment half lives in auto-merge-trusted.yml.
 * 2. The merge method comes from config/ci/enrollment.json mergeMethod — no
 *    hard-coded REBASE reset remains anywhere in the enrollment path.
 * 3. auto-merge-trusted.yml enrolls by queue entry, reads the enrollment
 *    back, and fails loudly when it did not land (gitops §11).
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const autoUpdateDeprecated = readFileSync(
  new URL("../../../../.github/workflows/auto-update-prs-app.yml.deprecated", import.meta.url),
  "utf-8",
);
const autoMergeTrustedYml =
  readFileSync(new URL("../../../../.github/workflows/auto-merge-trusted.yml", import.meta.url), "utf-8") +
  readFileSync(new URL("../../../../scripts/ci/enrollment/queue.mjs", import.meta.url), "utf-8");
const autoMergeConfig = JSON.parse(
  readFileSync(new URL("../../../../config/ci/enrollment.json", import.meta.url), "utf-8"),
);

describe("CI/CD Merge Queue Auto-Enqueue & Auto-Merge Velocity (#2629)", () => {
  it("retires auto-update-prs-app.yml — the merge queue is the sole PR rebuilder (#4264, #7712)", () => {
    // #4264 removed its automatic triggers; #7712 retires the file outright.
    // A .deprecated rename is what GitHub Actions ignores, so the bot that
    // updated branches by merge commit (§6/#1853 forbids) can never run.
    expect(
      existsSync(new URL("../../../../.github/workflows/auto-update-prs-app.yml", import.meta.url)),
    ).toBe(false);
    expect(autoUpdateDeprecated).toContain("RETIRED (#7712)");
    expect(autoUpdateDeprecated).toContain("auto-merge-trusted.yml");
  });

  it("reads the merge method from config — no hard-coded REBASE reset remains (#7712)", () => {
    // The retired bot reset any non-REBASE auto-merge request to REBASE and
    // re-enabled auto-merge with a hard-coded method. The method now lives
    // in config/ci/enrollment.json, and a request whose method differs from it
    // is dead: disabled, then enrolled via the queue (disable-and-enroll).
    expect(["REBASE", "SQUASH", "MERGE"]).toContain(autoMergeConfig.mergeMethod);
    expect(autoMergeTrustedYml).toContain("config.mergeMethod");
    expect(autoMergeTrustedYml).toContain("disablePullRequestAutoMerge");
    expect(autoMergeTrustedYml).toContain("disable-and-enroll");
    expect(autoMergeTrustedYml).not.toContain("mergeMethod: REBASE");
  });

  it("reads the enrollment back in auto-merge-trusted.yml (#2629, #4305)", () => {
    // The read-back names the queue state and the recorded method, so a dead
    // auto-merge request is visible in the run log instead of silent.
    expect(autoMergeTrustedYml).toContain("isInMergeQueue");
    expect(autoMergeTrustedYml).toContain("autoMergeRequest { mergeMethod }");
  });

  it("enrolls by queue entry and never relies on an auto-merge method (#4305/#4313)", () => {
    // Verified 2026-11-12 on #4298: GitHub records an auto-merge request as the
    // repository default (SQUASH here) even when REBASE is requested, so such a
    // request can never merge under a rebase-only ruleset (#4267/#4219/#4244/
    // #4283/#4285/#4297/#4303). The entry is the enrollment.
    // Owner 2026-12-31 native Merge when ready + #9196 defect fix:
    // custom enqueue retired (commented/archived); PASS enables
    // native auto-merge with config mergeMethod (SQUASH, the repo
    // default the ruleset allows) and reads it back.
    expect(autoMergeTrustedYml).toContain("enablePullRequestAutoMerge");
    expect(autoMergeTrustedYml).toContain("nativeAutoMergeAction");
    // No auto-merge mutation and no flagless `gh pr merge` may remain.
    expect(autoMergeTrustedYml).not.toMatch(/^\s+gh pr merge\b[^\n]*--auto/m);
    // Issue #4444: enrollment runs on `pull_request` (payload resolution) plus
    // a 5-minute sweep of labeled open PRs — the retry that carries a PR past a
    // required check which finishes after the CI workflow. The label and the
    // limit come from config/ci/enrollment.json. `gh pr list --json` exposes `id`
    // (the node id) and has no `nodeId` field — asking for one fails the job
    // (observed on #4316).
    // Owner 2026-12-31: sweep discovery has no label precondition;
    // label is added only on PASS/enroll verdict (labelDecision).
    expect(autoMergeTrustedYml).not.toContain('"--label", config.label');
    expect(autoMergeTrustedYml).toContain("labelDecision");
    expect(autoMergeTrustedYml).toContain('"number,id,isDraft,labels,author,headRefOid"');
    expect(autoMergeTrustedYml).not.toContain("nodeId");
    expect(autoMergeTrustedYml).toMatch(/"pr",\s+"view",/);
  });

  it("no longer depends on pull_request_target (#4313)", () => {
    // GitHub restricts `pull_request_target` on public repositories from
    // 2026-12-02; this job never executes PR code, so `pull_request` with a
    // same-repo guard is the safe equivalent.
    expect(autoMergeTrustedYml).not.toContain("pull_request_target");
    expect(autoMergeTrustedYml).toContain("head.repo.full_name == github.repository");
  });

  it("enqueues with the App token — the workflow token is FORBIDDEN there (#4305)", () => {
    // Observed on #4320: enqueuePullRequest answered FORBIDDEN, "Resource not
    // accessible by integration", with the workflow token. The App token is
    // scoped to this repository and used only for that call.
    expect(autoMergeTrustedYml).toContain("create-github-app-token");
    expect(autoMergeTrustedYml).toContain(
      "GH_TOKEN: ${{ steps.app-token.outputs.token || github.token }}",
    );
  });

  it("verifies the enrollment and fails loudly when it did not land (#4317)", () => {
    // A green job used to prove nothing; the read-back is the verdict.
    expect(autoMergeTrustedYml).toContain("isInMergeQueue");
    expect(autoMergeTrustedYml).toContain("enqueued then evicted");
    expect(autoMergeTrustedYml).toContain("::error::");
  });

  it("skips a draft instead of failing it — auto-ready flips drafts (#4317)", () => {
    expect(autoMergeTrustedYml).toContain("isDraft");
    expect(autoMergeTrustedYml).toContain("pr.isDraft");
  });
});
