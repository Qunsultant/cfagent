// CodeQL docs-only fast path + 24h tree dedup (#2632, #8758 slice 5):
// extracted from codeql.yml embedded Bash, behavior-identical. Policy in
// config/ci/security.json. Outputs docs_only/tree_already_analyzed.
import { execFileSync } from "node:child_process";
import { loadCiConfig } from "../shared/config.mjs";
import { writeOutputs, appendSummary } from "../../shared/logging.mjs";

export function isDocsOnly(changedFiles, pattern) {
  const re = new RegExp(pattern);
  const files = changedFiles.filter(Boolean);
  return files.length > 0 && files.every((f) => re.test(f));
}
export function anchorMatches(jobs, jobName) {
  return (
    (jobs?.jobs ?? []).filter((j) => j.name === jobName && j.conclusion === "success").length === 1
  );
}
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf-8" });
  } catch {
    return "";
  }
};
export function main(env = process.env) {
  const cfg = loadCiConfig(env.SECURITY_CONFIG ?? "config/ci/security.json", ["codeql"]).codeql;
  const event = env.EVENT_NAME;
  if (event !== "merge_group" && event !== "pull_request") {
    writeOutputs({ docs_only: "false", tree_already_analyzed: "false" }, env);
    return;
  }
  sh("git", ["fetch", "origin", "main", "--depth=50"]);
  const changed = sh("git", ["diff", "--name-only", "origin/main...HEAD"]).split("\n");
  if (isDocsOnly(changed, cfg.docsOnlyPattern)) {
    writeOutputs({ docs_only: "true", tree_already_analyzed: "false" }, env);
    console.log(
      "All changed files are documentation/changelog markdown — enabling docs-only fast path.",
    );
    return;
  }
  let analyzed = "false";
  if (event === "merge_group") {
    const treeSha = sh("git", ["rev-parse", "HEAD^{tree}"]).trim();
    console.log(`Current git tree SHA: ${treeSha}`);
    const cutoff = new Date(Date.now() - cfg.dedupWindowHours * 3600e3)
      .toISOString()
      .replace(/\.\d+Z$/, "Z");
    let runs = [];
    try {
      runs =
        JSON.parse(
          sh("gh", [
            "api",
            `repos/${env.GITHUB_REPOSITORY}/actions/workflows/${cfg.workflowFile}/runs?status=success&per_page=${cfg.runsPageSize}`,
          ]) || "{}",
        ).workflow_runs ?? [];
    } catch {}
    for (const run of runs.filter(
      (r) => r.head_commit?.tree_id === treeSha && r.run_started_at >= cutoff,
    )) {
      let jobs = {};
      try {
        jobs = JSON.parse(
          sh("gh", [
            "api",
            `repos/${env.GITHUB_REPOSITORY}/actions/runs/${run.id}/jobs?per_page=${cfg.jobsPageSize}`,
          ]) || "{}",
        );
      } catch {}
      if (anchorMatches(jobs, cfg.jobName)) {
        analyzed = "true";
        console.log(
          `CodeQL already analyzed tree ${treeSha} in run ${run.id} within 24h — skipping re-analysis on merge_group.`,
        );
        appendSummary(
          `### ⚡ CodeQL Tree Deduplication Anchor (#2632)\n- **Git tree SHA (\`HEAD^{tree}\`)**: \`${treeSha}\`\n- **Anchor CodeQL run**: [#${run.id}](https://github.com/${env.GITHUB_REPOSITORY}/actions/runs/${run.id})\n- **Action**: Re-analysis in Merge Queue skipped; check concluded success in ~5s.\n`,
          env,
        );
        break;
      }
    }
  }
  writeOutputs({ docs_only: "false", tree_already_analyzed: analyzed }, env);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
