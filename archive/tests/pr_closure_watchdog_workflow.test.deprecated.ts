// superseded-by: tests/supra/supraops/component/superseded-successor-proof.generated.contract.medium.i2.test.ts
// (consolidated verbatim into the successor-proof suite, #8478;
// manual census retirement, titles and assertions preserved live)
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const workflowPath = new URL("../.github/workflows/pr-closed.yml", import.meta.url);

describe("pr-closed.yml closure-watchdog job configuration (#3444, #7712)", () => {
  it("exists in .github/workflows", () => {
    expect(existsSync(workflowPath)).toBe(true);
  });

  const content = readFileSync(workflowPath, "utf-8");

  it("triggers on pull_request_target opened/reopened/edited/closed events", () => {
    expect(content).toMatch(
      /pull_request_target:\s*\n\s*types:\s*\[opened, reopened, edited, closed\]/,
    );
  });

  it("labels declared superseded PRs and auto-closes on successor merge (#8112)", () => {
    expect(content).toContain("label-superseded:");
    expect(content).toContain("close-superseded:");
    expect(content).toContain("--parse-supersedes");
    expect(content).toContain("--successor-proof");
    expect(content).toContain("superseded_proof_bundle.sh");
    expect(content).toContain('gh pr edit "$OLD" --add-label "superseded"');
    expect(content).toContain('gh pr close "$OLD"');
  });

  it("watchdog builds and verifies successor proof itself (#8112)", () => {
    expect(content).toContain("superseded-proof: old=$PR_NUMBER successor=");
    expect(content).toContain("--parse-successor-refs");
    expect(content).toContain("Successor proof verified by watchdog");
    expect(content).toContain("is not merged; superseded closure cannot stand yet");
    expect(content).toContain('gh pr comment "$PR_NUMBER" --body-file /tmp/superseded-proof.md');
    expect(content).toContain(
      "github.event.action == 'closed' && github.event.pull_request.merged == false",
    );
  });

  it("pins runner to ubuntu-24.04", () => {
    expect(content).toMatch(/runs-on:\s*ubuntu-24\.04/);
    expect(content).not.toMatch(/runs-on:\s*ubuntu-latest/);
  });

  it("requires pull-requests: write and issues: write permissions", () => {
    expect(content).toMatch(/pull-requests:\s*write/);
    expect(content).toMatch(/issues:\s*write/);
  });

  it("executes verify_pr_closure.py with ignore-changelog and json flags", () => {
    expect(content).toContain("python3 scripts/ci/verify_pr_closure.py");
    expect(content).toContain("--ignore-changelog");
    expect(content).toContain("--json");
  });

  it("attempts to reopen the PR and falls back to filing an incident issue", () => {
    expect(content).toContain("gh pr reopen");
    expect(content).toContain("unmerged-work-detected");
    expect(content).toContain("repos/$GITHUB_REPOSITORY/issues");
  });
});
