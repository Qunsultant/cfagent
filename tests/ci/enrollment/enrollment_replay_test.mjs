// Replay tests (#8758 slice 5): enrollment/auto-ready/conflict/security/load
// verdicts unchanged. Run: node tests/ci/enrollment/enrollment_replay_test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateEnrollmentVerdict } from "../../../scripts/ci/enrollment/verdict.mjs";
import { enrollDecision, isRetryableEnqueueError } from "../../../scripts/ci/enrollment/queue.mjs";
import { eligibleDrafts } from "../../../scripts/ci/enrollment/auto-ready.mjs";
import { conflictDecision } from "../../../scripts/ci/enrollment/conflict-label.mjs";
import { generateAutoMergeWorkflow } from "../../../scripts/ci/enrollment/generate.mjs";
import { isDocsOnly, anchorMatches } from "../../../scripts/ci/security/codeql-gate.mjs";
import { scanArgs } from "../../../scripts/ci/security/gitleaks.mjs";
import { verifyAnchorJobs, prNumberFromRef } from "../../../scripts/ci/load/dedup.mjs";
import { ciOutputs, playwrightOutputs } from "../../../scripts/ci/load/environment.mjs";

const cfg = JSON.parse(readFileSync("config/ci/enrollment.json", "utf8"));
assert.equal(cfg.label, "auto-merge");
assert.ok(cfg.requiredChecks.length > 0);
const green = cfg.requiredChecks.map((name) => ({
  name,
  status: "COMPLETED",
  conclusion: "SUCCESS",
}));
assert.equal(
  evaluateEnrollmentVerdict(green, cfg.requiredChecks, cfg.enrollment).verdict,
  "SUCCESS",
);
assert.equal(evaluateEnrollmentVerdict([], cfg.requiredChecks, cfg.enrollment).verdict, "MISSING");
assert.equal(enrollDecision(green, cfg).action, "enroll");
assert.equal(isRetryableEnqueueError("UNPROCESSABLE in progress"), true);
assert.equal(
  eligibleDrafts(
    [
      { isDraft: true, author: { login: "app/dependabot" } },
      { isDraft: true, author: { login: "x" } },
    ],
    cfg.excludedAuthors,
  ).length,
  1,
);
assert.equal(
  conflictDecision({ mergeable_state: "dirty", mergeable: true, hasLabel: false }, "confirmed"),
  "phantom-guard",
);
assert.equal(
  conflictDecision({ mergeable_state: "dirty", mergeable: false, hasLabel: false }, "confirmed"),
  "label",
);
assert.equal(
  conflictDecision({ mergeable_state: "clean", mergeable: true, hasLabel: true }, "confirmed"),
  "unlabel",
);
assert.equal(
  conflictDecision({ mergeable_state: null, mergeable: null, hasLabel: true }, "confirmed"),
  "skip-unknown",
);
const wf = generateAutoMergeWorkflow(cfg);
assert.ok(
  wf.includes("config/ci/enrollment.json") && wf.includes("scripts/ci/enrollment/queue.mjs"),
);
const sec = JSON.parse(readFileSync("config/ci/security.json", "utf8"));
assert.equal(isDocsOnly(["docs/a.md", "CHANGELOG.md"], sec.codeql.docsOnlyPattern), true);
assert.equal(isDocsOnly(["docs/a.md", "src/a.ts"], sec.codeql.docsOnlyPattern), false);
assert.equal(
  anchorMatches(
    { jobs: [{ name: sec.codeql.jobName, conclusion: "success" }] },
    sec.codeql.jobName,
  ),
  true,
);
assert.deepEqual(scanArgs("pull_request", "abc").slice(0, 2), ["git", "--log-opts=abc..HEAD"]);
assert.equal(scanArgs("schedule", "")[1], "--no-banner");
assert.equal(
  verifyAnchorJobs({
    jobs: [
      { name: "Fast gates (typecheck + build)", conclusion: "success" },
      { name: "Playwright rendered-page tracking (1)", conclusion: "skipped" },
    ],
  }),
  true,
);
assert.equal(
  verifyAnchorJobs({ jobs: [{ name: "Fast gates (typecheck + build)", conclusion: "success" }] }),
  false,
);
assert.equal(prNumberFromRef("gh-readonly-queue/main/pr-123-abc"), "123");
const qg = JSON.parse(readFileSync("config/ci/quality-gates.json", "utf8"));
assert.equal(ciOutputs(qg).ci_runner, qg.ci.runner);
assert.equal(
  playwrightOutputs({ needed: true, routes: ["a", "b"], shardList: [1], shards: 1 })
    .playwright_routes,
  "a,b",
);
console.log("enrollment/security/load replay: all assertions passed");
