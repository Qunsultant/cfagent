// Replay tests (#8758 slice 5): qa/metrics/generate/docker/scaffold split
// modules keep exported verdicts. Run: node tests/ci/qa/qa_metrics_replay_test.mjs
import assert from "node:assert/strict";
import { buildScorecard, buildScorecardData } from "../../../scripts/metrics/scorecard/render.mjs";
import {
  classifyCheckRuns,
  medianHours,
} from "../../../scripts/metrics/scorecard/governance-scorecard.mjs";
import { median, assessBudget } from "../../../scripts/metrics/startup/budget.mjs";
import { compareSnapshots, validateChecklist } from "../../../scripts/qa/parity/snapshot.mjs";
import {
  buildManifestSource,
  buildClientFns,
} from "../../../src/supra/suprakit/generators/operations/sources.mjs";
import { loadContainerDevConfig, buildMigrateArgs } from "../../../scripts/docker/config.mjs";
import { parseArgs, toComponent } from "../../../scripts/scaffold/edits.mjs";

assert.equal(medianHours([1, 3]), 2);
assert.equal(median([1, 3, 5]), 3);
assert.ok(classifyCheckRuns([], ["CI"]));
assert.ok(
  buildScorecardData({
    prs: [],
    commits: [],
    issues: [],
    windowDays: 30,
    windowStart: "2026-01-01",
    windowEnd: "2026-01-31",
  }) !== undefined,
);
assert.equal(typeof buildScorecard, "function");
assert.equal(typeof assessBudget, "function");
assert.equal(typeof compareSnapshots, "function");
assert.equal(typeof validateChecklist, "function");
const manifest = buildManifestSource([]);
assert.ok(manifest.includes("GENERATED_OPERATION_DOORS"));
assert.equal(buildClientFns([]), "");
assert.equal(typeof loadContainerDevConfig, "function");
assert.equal(typeof buildMigrateArgs, "function");
assert.equal(toComponent("my-page"), "MyPagePanel");
assert.ok(parseArgs(["--id", "x", "--title", "X", "--description", "d", "--category", "Platform"]));
console.log("qa/metrics/generate/docker/scaffold replay: all assertions passed");
