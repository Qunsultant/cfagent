// Auto-ready drafts (#4315/#4325/#4490/#4495/#4498/#8168, #8758 slice 5):
// extracted verbatim in behavior from auto-ready-drafts.yml embedded Bash.
// Judged by config/ci/enrollment.json + verdict.mjs from the default branch
// (fetched by the thin workflow into /tmp/enroll; never PR code). Only open
// draft PRs with the configured label, excluded authors never flipped,
// required checks green by name (missing fails closed), GraphQL flip only,
// a flip leaving the PR draft fails the run.
import { gh, ghJson, graphql } from "../shared/gh.mjs";
import { allContextsFromState, evaluateEnrollmentVerdict } from "./verdict.mjs";

export function eligibleDrafts(prs, excluded = []) {
  return prs.filter(
    (pr) =>
      pr.isDraft === true &&
      ![pr.author?.login ?? "", pr.author?.name ?? ""].some((a) => excluded.includes(a)),
  );
}
function stateQuery(pageSize) {
  return `query($id: ID!) { node(id: $id) { ... on PullRequest {
  commits(last: 1) { nodes { commit { statusCheckRollup {
    contexts(first: ${pageSize}) { nodes { __typename
      ... on CheckRun { name status conclusion }
      ... on StatusContext { context state } }
    pageInfo { hasNextPage endCursor } } } } } } } } }`;
}
const DRAFT_QUERY = `query($id: ID!) { node(id: $id) { ... on PullRequest { isDraft } } }`;

export function verdictFor(prId, required, policy, runGraphql = graphql) {
  const pageSize = policy?.contextsPageSize;
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    return { verdict: "MISSING", pending: false };
  }
  let contexts;
  try {
    const state = runGraphql(stateQuery(pageSize), { id: prId });
    contexts = allContextsFromState(state, prId, pageSize, runGraphql);
  } catch {
    return { verdict: "MISSING", pending: false };
  }
  return evaluateEnrollmentVerdict(contexts, required, policy);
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
    "--label",
    config.label,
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
    const verdict = verdictFor(pr.id, config.requiredChecks, config.enrollment ?? {});
    console.log(`PR #${pr.number} verdict detail: ${JSON.stringify(verdict)}`);
    if (verdict.verdict !== "SUCCESS") {
      console.log(
        `PR #${pr.number}: required checks not green by name on ${pr.headRefOid} yet (verdict ${verdict.verdict}) — leaving it as-is.`,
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
