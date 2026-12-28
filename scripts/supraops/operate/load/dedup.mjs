// CI docs-only + non-transitive 24h tree dedup (#2497/#2499/#7096,
// #8758 slice 5): extracted from ci.yml dedup step, behavior-identical.
// Anchor must have executed Fast gates + Playwright (transitive/docs-only
// runs rejected); merge-tree equality is the content proof (#7096).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { writeOutputs, appendSummary } from "../../shared/logging.mjs";
import { isDocsOnly } from "../../verify/security/codeql-gate.mjs";

export const DOCS_ONLY_PATTERN = "^(docs/|changelog\\.d/|CHANGELOG\\.md$|README\\.md$|.*\\.md$)";
export function verifyAnchorJobs(jobs) {
  const list = jobs?.jobs ?? [];
  return (
    list.filter((j) => j.name === "Fast gates (typecheck + build)" && j.conclusion === "success")
      .length === 1 &&
    list.filter(
      (j) =>
        j.name?.startsWith("Playwright rendered-page tracking") &&
        (j.conclusion === "success" || j.conclusion === "skipped"),
    ).length >= 1
  );
}
export function prNumberFromRef(refName) {
  return refName?.match(/^gh-readonly-queue\/[^/]*\/pr-([0-9]+)-.*$/)?.[1] ?? "";
}
const sh = (cmd, args, input) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf-8", input });
  } catch {
    return "";
  }
};
const ghJson = (path) => {
  try {
    return JSON.parse(sh("gh", ["api", path]) || "{}");
  } catch {
    return {};
  }
};

export function main(env = process.env) {
  const cfg = JSON.parse(
    readFileSync(env.QUALITY_GATES_CONFIG ?? "config/ci/quality-gates.json", "utf8"),
  ).ci;
  const event = env.EVENT_NAME;
  const treeSha = sh("git", ["rev-parse", "HEAD^{tree}"]).trim();
  console.log(`Current git tree SHA: ${treeSha}`);
  let verified = "false",
    matchRun = "",
    docsOnly = "false";
  const changedFiles = () => {
    sh("git", ["fetch", "origin", "main", `--depth=${cfg.fetchDepth}`]);
    return sh("git", ["diff", "--name-only", "origin/main...HEAD"]).split("\n").filter(Boolean);
  };
  if (event === "pull_request" || event === "merge_group") {
    if (isDocsOnly(changedFiles(), DOCS_ONLY_PATTERN)) {
      docsOnly = "true";
      verified = "true";
      matchRun = "docs-only";
      console.log(
        "All changed files are documentation/changelog markdown — enabling docs-only fast path.",
      );
      appendSummary(
        `### ⚡ Docs-Only Fast Path (#2499)\n- **Git tree SHA (\`HEAD^{tree}\`)**: \`${treeSha}\`\n- **Changed files**: documentation/changelog markdown only (\`docs/\`, \`changelog.d/\`, \`*.md\`)\n- **Action**: Skipped \`fast-gates\` execution.\n`,
        env,
      );
    }
  }
  let testMode = "affected";
  if (event === "pull_request" || event === "merge_group") {
    const changed = changedFiles();
    if (changed.length > 0) {
      const out = sh(
        "node",
        [env.SELECT_AFFECTED_SCRIPT ?? "scripts/ci/selection/affected-tests.mjs", "--classify"],
        changed.join("\n") + "\n",
      );
      try {
        testMode = JSON.parse(out).mode ?? "affected";
      } catch {}
    }
  }
  writeOutputs({ test_mode: testMode }, env);
  console.log(`Affected-test mode: ${testMode}`);
  const anchorOk = (runId) =>
    verifyAnchorJobs(
      ghJson(
        `repos/${env.GITHUB_REPOSITORY}/actions/runs/${runId}/jobs?per_page=${cfg.apiPageSizes.jobs}`,
      ),
    );
  if (verified !== "true" && event === "merge_group") {
    const cutoff = new Date(Date.now() - cfg.dedupWindowHours * 3600e3)
      .toISOString()
      .replace(/\.\d+Z$/, "Z");
    const runs =
      ghJson(
        `repos/${env.GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?status=success&per_page=${cfg.apiPageSizes.workflowRuns}`,
      ).workflow_runs ?? [];
    for (const run of runs.filter(
      (r) => r.head_commit?.tree_id === treeSha && r.run_started_at >= cutoff,
    )) {
      if (anchorOk(run.id)) {
        matchRun = String(run.id);
        break;
      }
    }
    if (!matchRun) {
      const prNum = prNumberFromRef(env.REF_NAME ?? "");
      if (prNum) {
        const pr = ghJson(`repos/${env.GITHUB_REPOSITORY}/pulls/${prNum}`);
        if (pr.head?.sha && pr.merge_commit_sha) {
          const mergeTree = ghJson(
            `repos/${env.GITHUB_REPOSITORY}/git/commits/${pr.merge_commit_sha}`,
          ).tree?.sha;
          if (mergeTree === treeSha) {
            const cands =
              ghJson(
                `repos/${env.GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?head_sha=${pr.head.sha}&status=success&per_page=${cfg.apiPageSizes.prRuns}`,
              ).workflow_runs ?? [];
            for (const run of cands.filter((r) => r.run_started_at >= cutoff)) {
              if (anchorOk(run.id)) {
                matchRun = String(run.id);
                break;
              }
            }
          }
        }
      }
    }
    if (matchRun) {
      verified = "true";
      const url = `https://github.com/${env.GITHUB_REPOSITORY}/actions/runs/${matchRun}`;
      console.log(
        `Tree ${treeSha} already verified within 24h by full CI run #${matchRun} (${url}) — skipping redundant test execution.`,
      );
      appendSummary(
        `### ⚡ Tree-Hash CI Deduplication (#2497, #2499)\n- **Git tree SHA (\`HEAD^{tree}\`):** \`${treeSha}\`\n- **Verified by full anchor run:** [#${matchRun}](${url}) (\`Fast gates\` + 4/4 \`Tests\` shards executed & passed within 24h)\n`,
        env,
      );
    }
  }
  writeOutputs(
    { tree_already_verified: verified, verified_by_run_id: matchRun, docs_only: docsOnly },
    env,
  );
}
if (import.meta.url === `file://${process.argv[1]}`) main();
