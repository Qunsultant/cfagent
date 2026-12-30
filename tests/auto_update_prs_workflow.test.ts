/**
 * Tests for the retirement of .github/workflows/auto-update-prs-app.yml
 * (#7712) and workflow runner standardization.
 *
 * The App-authenticated branch updater is retired: renamed to .deprecated
 * so GitHub Actions never runs it. Its enrollment half — label eligible
 * PRs and enroll them in the merge queue — is covered by
 * auto-merge-trusted.yml, and the merge queue is the sole PR rebuilder.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const retiredPath = new URL(
  "../archive/.github/workflows/auto-update-prs-app.yml.deprecated",
  import.meta.url,
);
// One enrollment mechanism: generated workflow + queue.mjs (#8618).
const trustedContent =
  readFileSync(new URL("../.github/workflows/auto-merge-trusted.yml", import.meta.url), "utf-8") +
  readFileSync(new URL("../scripts/ci/enrollment/queue.mjs", import.meta.url), "utf-8");

describe("auto-update-prs-app.yml retirement (#7712)", () => {
  it("is renamed to .deprecated so GitHub Actions never runs it", () => {
    expect(
      existsSync(new URL("../.github/workflows/auto-update-prs-app.yml", import.meta.url)),
    ).toBe(false);
    expect(existsSync(retiredPath)).toBe(true);
    const retired = readFileSync(retiredPath, "utf-8");
    expect(retired).toContain("RETIRED (#7712)");
    expect(retired).toContain("auto-merge-trusted.yml");
  });

  it("leaves no other active branch updater behind", () => {
    expect(existsSync(new URL("../.github/workflows/auto-update-prs.yml", import.meta.url))).toBe(
      false,
    );
  });

  it("enrollment is covered by auto-merge-trusted.yml", () => {
    // The queue entry is the enrollment; the App token is what the queue
    // API accepts (#4305). No branch update by merge commit remains.
    expect(trustedContent).toContain("enqueuePullRequest(input: { pullRequestId: $id })");
    expect(trustedContent).toContain("actions/create-github-app-token@");
    expect(trustedContent).toContain("vars.AUTO_UPDATE_APP_CLIENT_ID");
    expect(trustedContent).toContain("secrets.AUTO_UPDATE_APP_PRIVATE_KEY");
    expect(trustedContent).not.toContain("updateBranch");
    expect(trustedContent).not.toContain("enablePullRequestAutoMerge");
  });

  it("keeps the enrollment exclusions the updater enforced", () => {
    // Dependabot PRs are never enrolled (config excludedAuthors), and
    // enrollment is label-gated on every path.
    expect(trustedContent).toContain("excludedAuthors");
    expect(trustedContent).toContain("unlabelled");
    expect(trustedContent).toContain("isInMergeQueue");
  });
});

describe("workflow runner standardization", () => {
  it("ensures no workflow in .github/workflows uses unpinned ubuntu-latest", () => {
    const workflowsDir = fileURLToPath(new URL("../.github/workflows", import.meta.url));
    const files = readdirSync(workflowsDir).filter(
      (f) => f.endsWith(".yml") || f.endsWith(".yaml"),
    );

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = readFileSync(join(workflowsDir, file), "utf-8");
      expect(content, `${file} should not use ubuntu-latest`).not.toMatch(
        /runs-on:\s*ubuntu-latest/,
      );
    }
  });
});
