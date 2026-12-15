/**
 * CI/CD CodeQL Tree Deduplication & Dual Workflow_Run Velocity Guard (#2632).
 *
 * Verifies:
 * 1. codeql.yml implements 24-hour non-transitive tree-hash deduplication on merge_group,
 *    skipping re-analysis when HEAD^{tree} was already analyzed in a successful CodeQL run.
 * 2. codeql.yml writes the deduplication audit trail to $GITHUB_STEP_SUMMARY.
 * 3. auto-update-prs-app.yml is retired (#7712): it no longer reacts to CI
 *    or CodeQL completions, and PRs are evaluated and enqueued by
 *    auto-merge-trusted.yml on gate completions instead.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const codeqlYml = readFileSync(
  new URL("../.github/workflows/codeql.yml", import.meta.url),
  "utf-8"
);

describe("CodeQL Tree Deduplication & Dual Workflow_Run Auto-Enqueue (#2632)", () => {
  it("implements 24h tree-hash deduplication on merge_group in codeql.yml (#2632)", () => {
    expect(codeqlYml).toContain("git rev-parse 'HEAD^{tree}'");
    expect(codeqlYml).toContain("tree_already_analyzed");
    expect(codeqlYml).toContain("24 hours ago");
    expect(codeqlYml).toContain("GITHUB_STEP_SUMMARY");
    expect(codeqlYml).toContain("steps.docs.outputs.tree_already_analyzed != 'true'");
  });

  it("skips CodeQL initialization, autobuild, and analysis when tree is already analyzed (#2632)", () => {
    expect(codeqlYml).toMatch(/Initialize CodeQL[\s\S]*?tree_already_analyzed != 'true'/);
    expect(codeqlYml).toMatch(/Autobuild[\s\S]*?tree_already_analyzed != 'true'/);
    expect(codeqlYml).toMatch(/Perform CodeQL Analysis[\s\S]*?tree_already_analyzed != 'true'/);
  });

  it("no longer reacts to CI or CodeQL completions — retired (#4264, #7712)", () => {
    // #2632 wired workflow_run so the bot woke on CI/CodeQL completion. #4264
    // removed every automatic trigger; #7712 retired the file. Gate
    // completions wake auto-merge-trusted.yml's enrollment instead, and the
    // queue is the only rebuilder.
    expect(
      existsSync(new URL("../.github/workflows/auto-update-prs-app.yml", import.meta.url))
    ).toBe(false);
    expect(
      existsSync(new URL("../.github/workflows/auto-update-prs-app.yml.deprecated", import.meta.url))
    ).toBe(true);
  });
});
