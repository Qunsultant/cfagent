// Replay tests (#8758 slice 5): enrollment/auto-ready/conflict/security/load
// verdicts unchanged. Run: node tests/ci/enrollment/enrollment_replay_test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  collectContexts,
  decisionSummaryLine,
  evaluateEnrollmentVerdict,
  labelDecision,
  writeDecisionSummary,
} from "../../../scripts/ci/enrollment/verdict.mjs";
import {
  enrollDecision,
  isRetryableEnqueueError,
  nativeQueueNotice,
} from "../../../scripts/ci/enrollment/queue.mjs";
import {
  eligibleDrafts,
  verdictFor,
} from "../../../scripts/ci/enrollment/auto-ready.mjs";
import { conflictDecision } from "../../../scripts/ci/enrollment/conflict-label.mjs";
import { generateAutoMergeWorkflow } from "../../../scripts/ci/enrollment/generate.mjs";
import {
  isDocsOnly,
  anchorMatches,
} from "../../../scripts/ci/security/codeql-gate.mjs";
import { scanArgs } from "../../../scripts/ci/security/gitleaks.mjs";
import {
  verifyAnchorJobs,
  prNumberFromRef,
} from "../../../scripts/ci/load/dedup.mjs";
import {
  ciOutputs,
  playwrightOutputs,
} from "../../../scripts/ci/load/environment.mjs";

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
assert.equal(
  evaluateEnrollmentVerdict([], cfg.requiredChecks, cfg.enrollment).verdict,
  "MISSING",
);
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
  // First in declared sequence: no predecessors, in-sequence.
  sequence: { number: 1, states: {} },
});
assert.equal(
  enrollDecision(green, cfg, reviewInput([passReview])).action,
  "enroll",
);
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
  conflictDecision(
    { mergeable_state: "dirty", mergeable: true, hasLabel: false },
    "confirmed",
  ),
  "phantom-guard",
);
assert.equal(
  conflictDecision(
    { mergeable_state: "dirty", mergeable: false, hasLabel: false },
    "confirmed",
  ),
  "label",
);
assert.equal(
  conflictDecision(
    { mergeable_state: "clean", mergeable: true, hasLabel: true },
    "confirmed",
  ),
  "unlabel",
);
assert.equal(
  conflictDecision(
    { mergeable_state: null, mergeable: null, hasLabel: true },
    "confirmed",
  ),
  "skip-unknown",
);
const wf = generateAutoMergeWorkflow(cfg);
assert.ok(
  wf.includes("config/ci/enrollment.json") &&
    wf.includes("scripts/ci/enrollment/queue.mjs"),
);
const sec = JSON.parse(readFileSync("config/ci/security.json", "utf8"));
assert.equal(
  isDocsOnly(["docs/a.md", "CHANGELOG.md"], sec.codeql.docsOnlyPattern),
  true,
);
assert.equal(
  isDocsOnly(["docs/a.md", "src/a.ts"], sec.codeql.docsOnlyPattern),
  false,
);
assert.equal(
  anchorMatches(
    { jobs: [{ name: sec.codeql.jobName, conclusion: "success" }] },
    sec.codeql.jobName,
  ),
  true,
);
assert.deepEqual(scanArgs("pull_request", "abc").slice(0, 2), [
  "git",
  "--log-opts=abc..HEAD",
]);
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
const advisoryDecision = enrollDecision(
  advisoryPlanted,
  cfg,
  reviewInput([passReview]),
);
assert.equal(advisoryDecision.action, "enroll");
assert.equal(advisoryDecision.verdict, "SUCCESS");
assert.deepEqual(advisoryDecision.failing, []);
assert.ok(
  advisoryDecision.advisoryIgnored.includes(
    "Playwright rendered-page tracking (1)",
  ),
);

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
  [
    "cursor-1",
    { nodes: green, pageInfo: { hasNextPage: false, endCursor: "cursor-2" } },
  ],
]);
const collected = collectContexts(
  {
    nodes: advisoryPage,
    pageInfo: { hasNextPage: true, endCursor: "cursor-1" },
  },
  (cursor) => pages.get(cursor),
);
assert.equal(collected.length, pageSize + green.length);
assert.equal(
  enrollDecision(collected, cfg, reviewInput([passReview])).action,
  "enroll",
);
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
const redDecision = enrollDecision(
  redSecondPage,
  cfg,
  reviewInput([passReview]),
);
assert.equal(redDecision.action, "skip-not-green");
assert.deepEqual(redDecision.failing, [cfg.requiredChecks[0]]);
// A cursor that does not advance fails closed, never truncates.
assert.throws(
  () =>
    collectContexts(
      { nodes: [], pageInfo: { hasNextPage: true, endCursor: "stuck" } },
      () => ({
        nodes: [],
        pageInfo: { hasNextPage: true, endCursor: "stuck" },
      }),
    ),
  /did not advance/,
);
// Planted gate escapes (owner 2026-12-31): green + label alone must
// never enroll and never flip a draft. Only non-author PASS on the
// exact head, with no standing changes-requested, enrolls.
const blocking = cfg.enrollment.reviewGate.blockingStates[0];
assert.equal(
  enrollDecision(green, cfg, reviewInput([])).action,
  "skip-no-pass",
);
assert.equal(enrollDecision(green, cfg).action, "skip-no-pass");
assert.equal(
  enrollDecision(
    green,
    cfg,
    reviewInput([{ ...passReview, commit: { oid: "stale" } }]),
  ).action,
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
  enrollDecision(
    green,
    cfg,
    reviewInput([{ ...passReview, author: { login: "author" } }]),
  ).action,
  "skip-no-pass",
);
assert.equal(
  enrollDecision(green, cfg, reviewInput([passReview])).reviewGate.reason,
  "pass",
);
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
const draftPr = {
  id: "PR_1",
  number: 1,
  headRefOid: HEAD,
  author: { login: "author" },
};
assert.equal(
  verdictFor(draftPr, cfg.requiredChecks, cfg.enrollment, draftState([]))
    .action,
  "skip-no-pass",
);
assert.equal(
  verdictFor(
    draftPr,
    cfg.requiredChecks,
    cfg.enrollment,
    draftState([passReview]),
  ).action,
  "enroll",
);
// No sequencing wait (owner 2026-12-31 12:56 EST): live config
// sequence disabled, PASS+green enrolls first. Mechanism fixtures
// below use a synthetic enabled sequence config.
assert.equal(cfg.enrollment.sequence.required, false);
const seqCfg = structuredClone(cfg);
seqCfg.enrollment.sequence = {
  required: true,
  order: [9086, 9167],
  othersAfterListed: true,
};
const seq = seqCfg.enrollment.sequence;
const [first, second] = seq.order;
const seqInput = (number, states) => ({
  reviews: [passReview],
  pr: { headRefOid: HEAD, author: { login: "author" } },
  sequence: { number, states },
});
assert.equal(
  enrollDecision(green, seqCfg, seqInput(first, {})).action,
  "enroll",
);
assert.equal(
  enrollDecision(
    green,
    seqCfg,
    seqInput(second, { [first]: { state: "OPEN" } }),
  ).action,
  "skip-sequence",
);
assert.equal(
  enrollDecision(
    green,
    seqCfg,
    seqInput(second, { [first]: { state: "CLOSED" } }),
  ).action,
  "skip-sequence",
);
assert.equal(
  enrollDecision(green, seqCfg, seqInput(second, null)).action,
  "skip-sequence",
);
assert.equal(
  enrollDecision(green, seqCfg, seqInput(second, {})).action,
  "skip-sequence",
);
assert.equal(
  enrollDecision(
    green,
    seqCfg,
    seqInput(second, { [first]: { state: "MERGED" } }),
  ).action,
  "enroll",
);
const unlisted = Math.max(...seq.order) + 1;
assert.equal(
  enrollDecision(
    green,
    cfg,
    seqInput(
      unlisted,
      Object.fromEntries(seq.order.map((n) => [n, { state: "MERGED" }])),
    ),
  ).action,
  "enroll",
);
assert.equal(
  enrollDecision(
    green,
    seqCfg,
    seqInput(unlisted, { [first]: { state: "MERGED" } }),
  ).action,
  "skip-sequence",
);
// Malformed sequence config fails closed, never enrolls.
const badCfg = structuredClone(seqCfg);
badCfg.enrollment.sequence.order = [first, first];
assert.equal(
  enrollDecision(green, badCfg, seqInput(first, {})).action,
  "skip-sequence",
);
// No PASS still wins over sequence: skip-no-pass named first.
assert.equal(
  enrollDecision(green, seqCfg, { ...seqInput(second, {}), reviews: [] })
    .action,
  "skip-no-pass",
);
// Draft flip shares sequence core.
const draftSeqState = (states) => (query) =>
  query.includes("pullRequest(number")
    ? {
        data: {
          repository: Object.fromEntries(
            Object.entries(states).map(([n, v]) => [
              `pr${n}`,
              { number: Number(n), ...v },
            ]),
          ),
        },
      }
    : draftState([passReview])();
assert.equal(
  verdictFor(
    { ...draftPr, number: second },
    cfg.requiredChecks,
    seqCfg.enrollment,
    draftSeqState({ [first]: { state: "OPEN" } }),
    "owner/repo",
  ).action,
  "skip-sequence",
);
assert.equal(
  verdictFor(
    { ...draftPr, number: second },
    cfg.requiredChecks,
    seqCfg.enrollment,
    draftSeqState({ [first]: { state: "MERGED" } }),
    "owner/repo",
  ).action,
  "enroll",
);
// Label ownership: added only on PASS verdict, stripped otherwise.
const gate = cfg.enrollment.reviewGate;
const labelPr = { headRefOid: HEAD, author: { login: "author" } };
assert.equal(labelDecision([passReview], labelPr, gate).action, "add-label");
assert.equal(labelDecision([], labelPr, gate).action, "strip-label");
assert.equal(
  labelDecision([{ ...passReview, commit: { oid: "stale" } }], labelPr, gate)
    .action,
  "strip-label",
);
assert.equal(
  labelDecision([{ ...passReview, author: { login: "author" } }], labelPr, gate)
    .action,
  "strip-label",
);
// Job summary states the decision verbatim: green job != enrolled.
assert.ok(
  decisionSummaryLine(second, {
    action: "skip-no-pass",
    reviewGate: { reason: "no-pass" },
  }).includes("**skip-no-pass**"),
);
assert.ok(
  decisionSummaryLine(second, {
    action: "skip-sequence",
    sequence: { blocking: [first] },
  }).includes(`**skip-sequence**`),
);
assert.ok(
  decisionSummaryLine(first, { action: "enroll" }).includes("**enroll**"),
);
let summaryOut = "";
writeDecisionSummary(
  second,
  { action: "skip-sequence", sequence: { blocking: [first] } },
  { GITHUB_STEP_SUMMARY: "/tmp/summary" },
  (_path, text) => {
    summaryOut += text;
  },
);
assert.ok(
  summaryOut.includes("skip-sequence") && summaryOut.includes(`#${first}`),
);
// Native merge (owner 2026-12-31): pending required rerun beside an
// older SUCCESS reads pending, never SUCCESS (root cause of refused
// custom enqueue); pr/branch/sweep are native-queue notice/no-op.
const rerun = [
  ...green,
  { name: cfg.requiredChecks[0], status: "IN_PROGRESS", conclusion: null },
];
assert.equal(
  evaluateEnrollmentVerdict(rerun, cfg.requiredChecks, cfg.enrollment).pending,
  true,
);
assert.notEqual(
  evaluateEnrollmentVerdict(rerun, cfg.requiredChecks, cfg.enrollment).verdict,
  "SUCCESS",
);
assert.equal(
  enrollDecision(rerun, cfg, reviewInput([passReview])).action,
  "wait-pending",
);
assert.equal(nativeQueueNotice("sweep", null, {}), "native-queue");
assert.equal(nativeQueueNotice("pr", 9180, {}), "native-queue");
assert.ok(
  decisionSummaryLine(9180, { action: "native-queue" }).includes(
    "**native-queue**",
  ),
);
console.log("enrollment/security/load replay: all assertions passed");
