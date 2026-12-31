// Replay tests (#8758 slice 5): enrollment/auto-ready/conflict/security/load
// verdicts unchanged. Run: node tests/ci/enrollment/enrollment_replay_test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  collectContexts,
  evaluateEnrollmentVerdict,
} from "../../../scripts/ci/enrollment/verdict.mjs";
import { enrollDecision, isRetryableEnqueueError } from "../../../scripts/ci/enrollment/queue.mjs";
import { eligibleDrafts, verdictFor } from "../../../scripts/ci/enrollment/auto-ready.mjs";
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
const HEAD = "head-sha-1";
const passReview = {
  author: { login: "reviewer" },
  state: cfg.enrollment.reviewGate.passReviewState,
  submittedAt: "2026-12-31T00:00:00Z",
  commit: { oid: HEAD },
};
const reviewInput = (reviews) => ({
  reviews,
  pr: { headRefOid: HEAD, author: { login: "author" } },
});
assert.equal(enrollDecision(green, cfg, reviewInput([passReview])).action, "enroll");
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
  verifyAnchorJobs({
    jobs: [{ name: "Fast gates (typecheck + build)", conclusion: "success" }],
  }),
  false,
);
assert.equal(prNumberFromRef("gh-readonly-queue/main/pr-123-abc"), "123");
const qg = JSON.parse(readFileSync("config/ci/quality-gates.json", "utf8"));
assert.equal(ciOutputs(qg).ci_runner, qg.ci.runner);
assert.equal(
  playwrightOutputs({
    needed: true,
    routes: ["a", "b"],
    shardList: [1],
    shards: 1,
  }).playwright_routes,
  "a,b",
);
// Planted (#9080): advisory checks through enrollDecision never block.
// Failing, pending and cancelled advisory contexts beside green
// required checks still enroll, named only as advisoryIgnored.
const advisoryPlanted = [
  ...green,
  {
    name: "Playwright rendered-page tracking (1)",
    status: "COMPLETED",
    conclusion: "FAILURE",
  },
  {
    name: "Aggregated coverage ratchet",
    status: "IN_PROGRESS",
    conclusion: null,
  },
  { name: "auto-merge: enroll", status: "COMPLETED", conclusion: "CANCELLED" },
  {
    name: "Label PRs with merge conflicts",
    status: "COMPLETED",
    conclusion: "FAILURE",
  },
];
const advisoryDecision = enrollDecision(advisoryPlanted, cfg, reviewInput([passReview]));
assert.equal(advisoryDecision.action, "enroll");
assert.equal(advisoryDecision.verdict, "SUCCESS");
assert.deepEqual(advisoryDecision.failing, []);
assert.ok(advisoryDecision.advisoryIgnored.includes("Playwright rendered-page tracking (1)"));

// Planted (#9080): pagination past 100 contexts. Page one carries
// 100 advisory contexts only; every required check is on page two.
// Truncating at page one read required as MISSING forever.
const pageSize = cfg.enrollment.contextsPageSize;
assert.ok(Number.isInteger(pageSize) && pageSize >= 1);
const advisoryPage = Array.from({ length: pageSize }, (_, i) => ({
  name: `advisory-${i}`,
  status: "COMPLETED",
  conclusion: "FAILURE",
}));
const pages = new Map([
  ["cursor-1", { nodes: green, pageInfo: { hasNextPage: false, endCursor: "cursor-2" } }],
]);
const collected = collectContexts(
  {
    nodes: advisoryPage,
    pageInfo: { hasNextPage: true, endCursor: "cursor-1" },
  },
  (cursor) => pages.get(cursor),
);
assert.equal(collected.length, pageSize + green.length);
assert.equal(enrollDecision(collected, cfg, reviewInput([passReview])).action, "enroll");
// A required failure on page two still blocks, by name.
const redSecondPage = collectContexts(
  {
    nodes: advisoryPage,
    pageInfo: { hasNextPage: true, endCursor: "cursor-1" },
  },
  () => ({
    nodes: green.map((c, i) => (i === 0 ? { ...c, conclusion: "FAILURE" } : c)),
    pageInfo: { hasNextPage: false, endCursor: null },
  }),
);
const redDecision = enrollDecision(redSecondPage, cfg, reviewInput([passReview]));
assert.equal(redDecision.action, "skip-not-green");
assert.deepEqual(redDecision.failing, [cfg.requiredChecks[0]]);
// A cursor that does not advance fails closed, never truncates.
assert.throws(
  () =>
    collectContexts({ nodes: [], pageInfo: { hasNextPage: true, endCursor: "stuck" } }, () => ({
      nodes: [],
      pageInfo: { hasNextPage: true, endCursor: "stuck" },
    })),
  /did not advance/,
);
// Planted gate escapes (owner 2026-12-31): green + label alone must
// never enroll and never flip a draft. Only non-author PASS on the
// exact head, with no standing changes-requested, enrolls.
const blocking = cfg.enrollment.reviewGate.blockingStates[0];
assert.equal(enrollDecision(green, cfg, reviewInput([])).action, "skip-no-pass");
assert.equal(enrollDecision(green, cfg).action, "skip-no-pass");
assert.equal(
  enrollDecision(green, cfg, reviewInput([{ ...passReview, commit: { oid: "stale" } }])).action,
  "skip-no-pass",
);
assert.equal(
  enrollDecision(
    green,
    cfg,
    reviewInput([
      passReview,
      { ...passReview, state: blocking, submittedAt: "2026-12-31T01:00:00Z" },
    ]),
  ).action,
  "skip-no-pass",
);
assert.equal(
  enrollDecision(green, cfg, reviewInput([{ ...passReview, author: { login: "author" } }])).action,
  "skip-no-pass",
);
assert.equal(enrollDecision(green, cfg, reviewInput([passReview])).reviewGate.reason, "pass");
// Draft flip shares the core: green, no PASS -> no flip; PASS -> flip.
const draftState = (reviews) => () => ({
  data: {
    node: {
      headRefOid: HEAD,
      author: { login: "author" },
      reviews: {
        nodes: reviews,
        pageInfo: { hasPreviousPage: false, startCursor: null },
      },
      commits: {
        nodes: [
          {
            commit: {
              statusCheckRollup: {
                contexts: {
                  nodes: green,
                  pageInfo: { hasNextPage: false, endCursor: null },
                },
              },
            },
          },
        ],
      },
    },
  },
});
const draftPr = { id: "PR_1", headRefOid: HEAD, author: { login: "author" } };
assert.equal(
  verdictFor(draftPr, cfg.requiredChecks, cfg.enrollment, draftState([])).action,
  "skip-no-pass",
);
assert.equal(
  verdictFor(draftPr, cfg.requiredChecks, cfg.enrollment, draftState([passReview])).action,
  "enroll",
);
console.log("enrollment/security/load replay: all assertions passed");
