// CI load-environment extraction (#8758 slice 5): read-env + read-ci steps
// from ci.yml, behavior-identical outputs. Params from quality-gates config
// (QUALITY_GATES_CONFIG env; slice 3 home config/ci/quality-gates.json).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { writeOutputs } from "../../shared/logging.mjs";

export function ciOutputs(cfg) {
  const ci = cfg.ci;
  return {
    ci_runner: ci.runner,
    ci_nightly_shards: JSON.stringify(ci.nightlyShards),
    ci_nightly_shard_count: ci.nightlyShardCount,
    ci_dependency_review_timeout: ci.timeoutsMinutes.dependencyReview,
    ci_dependency_review_severity: ci.dependencyReviewFailOnSeverity,
    ci_fast_gates_timeout: ci.timeoutsMinutes.fastGates,
    ci_nightly_test_shard_timeout: ci.timeoutsMinutes.nightlyTestShard,
    ci_playwright_timeout: ci.timeoutsMinutes.playwright,
    ci_coverage_gate_timeout: ci.timeoutsMinutes.coverageGate,
    ci_aggregator_timeout: ci.timeoutsMinutes.aggregator,
    ci_fetch_depth: ci.fetchDepth,
    ci_checkout_fetch_depth: ci.checkoutFetchDepth,
    ci_artifact_retention_days: ci.artifactRetentionDays,
    playwright_matrix_fail_fast: ci.playwright.matrixFailFast,
  };
}
export function playwrightOutputs(sel) {
  return {
    playwright_needed: sel.needed,
    playwright_routes: (sel.routes ?? []).join(","),
    playwright_shards: JSON.stringify(sel.shardList),
    playwright_shard_count: sel.shards,
  };
}
const sh = (cmd, args, input) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf-8", input });
  } catch {
    return "";
  }
};
export function main(env = process.env) {
  const mode = process.argv[2];
  if (mode === "read-env") {
    const target = JSON.parse(
      readFileSync("src/config/environment.config.json", "utf8"),
    ).environment;
    console.log(`Active environment: ${target}`);
    writeOutputs({ target_env: target }, env);
    return;
  }
  const cfgPath = env.QUALITY_GATES_CONFIG ?? "config/ci/quality-gates.json";
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  let changed = "";
  if (env.BASE_SHA) {
    sh("git", ["fetch", "--no-tags", `--depth=${cfg.ci.fetchDepth}`, "origin", env.BASE_SHA]);
    changed = sh("git", ["diff", "--name-only", `${env.BASE_SHA}...HEAD`]);
  }
  const selScript = env.SELECT_PLAYWRIGHT_SCRIPT ?? "scripts/ci/selection/playwright-routes.mjs";
  const selRaw = sh("node", [selScript, "--event", env.EVENT_NAME ?? ""], changed);
  console.log(`Playwright selection: ${selRaw.trim()}`);
  writeOutputs({ ...ciOutputs(cfg), ...playwrightOutputs(JSON.parse(selRaw)) }, env);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
