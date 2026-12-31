// Auto-ready drafts (#4315/#4325/#4490/#4495/#4498/#8168, #8758 slice 5):
// extracted verbatim in behavior from auto-ready-drafts.yml embedded Bash.
// Judged by config/ci/enrollment.json + verdict.mjs from the default branch
// (fetched by the thin workflow into /tmp/enroll; never PR code). Only open
// draft PRs (label is added on PASS/enroll verdict, never a
// precondition), excluded authors never flipped,
// required checks green by name (missing fails closed), GraphQL flip only,
// a flip leaving the PR draft fails the run.
import { gh, ghJson, graphql } from "../shared/gh.mjs";
import {
  allContextsFromState,
  allReviewsFromState,
  enrollmentDecision,
  fetchSequenceInput,
  prStateQuery,
  writeDecisionSummary,
} from "./verdict.mjs";

export function eligibleDrafts(prs, excluded = []) {
  return prs.filter(
    (pr) =>
      pr.isDraft === true &&
      ![pr.author?.login ?? "", pr.author?.name ?? ""].some((a) => excluded.includes(a)),
  );
}
const DRAFT_QUERY = `query($id: ID!) { node(id: $id) { ... on PullRequest { isDraft } } }`;

// Flip only on required-green AND reviewer PASS exact head AND
// in-sequence — the same shared core as enrollment (verdict.mjs).
// A draft stays draft until PASS+green+in-sequence; green + label
// alone never flips it, PASS+green out of sequence is
// skip-sequence.
export function verdictFor(
  pr,
  required,
  policy,
  runGraphql = graphql,
  repo = process.env.GITHUB_REPOSITORY,
) {
  const prId = typeof pr === "string" ? pr : pr?.id;
  const pageSize = policy?.contextsPageSize;
  const reviewsPageSize = policy?.reviewGate?.reviewsPageSize;
  if (
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    !Number.isInteger(reviewsPageSize) ||
    reviewsPageSize < 1
  ) {
    return { verdict: "MISSING", pending: false, action: "skip-no-pass" };
  }
  try {
    const state = runGraphql(prStateQuery(pageSize, reviewsPageSize), {
      id: prId,
    });
    const contexts = allContextsFromState(state, prId, pageSize, runGraphql);
    const reviews = allReviewsFromState(state, prId, reviewsPageSize, runGraphql);
    const node = state?.data?.node ?? {};
    return enrollmentDecision(contexts, required, policy, {
      reviews,
      pr: {
        headRefOid: node.headRefOid ?? pr?.headRefOid,
        author: node.author ?? pr?.author,
      },
      sequence: fetchSequenceInput(policy?.sequence, pr?.number, repo, runGraphql),
    });
  } catch {
    return { verdict: "MISSING", pending: false, action: "skip-no-pass" };
  }
}

export function main(env = process.env) {
  const repo = env.GITHUB_REPOSITORY;
  if (env.APP_TOKEN_READY !== "true") {
    console.error(
      "::error::No App token was minted, and markPullRequestReadyForReview is FORBIDDEN to the workflow token (#4498). Check AUTO_UPDATE_APP_CLIENT_ID / AUTO_UPDATE_APP_PRIVATE_KEY.",
    );
    process.exit(1);
  }
  const config = JSON.parse(env.AUTO_MERGE_CONFIG);
  if (
    !config.label ||
    !config.sweepLimit ||
    !(config.gatingWorkflows?.length > 0) ||
    !(config.requiredChecks?.length > 0)
  ) {
    console.error(
      `::error::${env.CONFIG_PATH ?? "config/ci/enrollment.json"} is missing label, sweepLimit or gatingWorkflows`,
    );
    process.exit(1);
  }
  const prs = ghJson([
    "pr",
    "list",
    "--repo",
    repo,
    "--state",
    "open",
    "--limit",
    String(config.sweepLimit),
    "--json",
    "number,id,isDraft,headRefOid,author",
  ]);
  const drafts = eligibleDrafts(prs, config.excludedAuthors ?? []);
  if (drafts.length === 0) {
    console.log("No eligible draft PRs.");
    return;
  }
  let failed = 0;
  for (const pr of drafts) {
    const verdict = verdictFor(pr, config.requiredChecks, config.enrollment ?? {}, graphql, repo);
    console.log(`PR #${pr.number} verdict detail: ${JSON.stringify(verdict)}`);
    writeDecisionSummary(pr.number, verdict);
    if (verdict.action !== "enroll") {
      console.log(
        `PR #${pr.number}: not PASS+green on ${pr.headRefOid} yet (action ${verdict.action}, verdict ${verdict.verdict}) — leaving draft as-is.`,
      );
      continue;
    }
    if (graphql(DRAFT_QUERY, { id: pr.id }).data.node.isDraft !== true) {
      console.log(`PR #${pr.number} is no longer a draft — skipping.`);
      continue;
    }
    try {
      graphql(
        `
          mutation ($id: ID!) {
            markPullRequestReadyForReview(input: { pullRequestId: $id }) {
              pullRequest {
                isDraft
              }
            }
          }
        `,
        { id: pr.id },
      );
      console.log(`Marked PR #${pr.number} ready for review; the enrollment workflow queues it.`);
    } catch (e) {
      let after = "unknown";
      try {
        after = String(graphql(DRAFT_QUERY, { id: pr.id }).data.node.isDraft);
      } catch {}
      if (after === "false") {
        console.log(`PR #${pr.number} is already ready — nothing to do.`);
      } else {
        console.log(
          `::error::Could not mark PR #${pr.number} ready (draft=${after}): ${e.stdout ?? ""}${e.stderr ?? ""}${e.message}`,
        );
        failed = 1;
      }
    }
  }
  if (failed !== 0) {
    console.error("::error::At least one draft could not be flipped — see the errors above.");
    process.exit(1);
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main();
