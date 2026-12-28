// @deprecated superseded-by: scripts/supraops/deliver/enrollment/queue.mjs (#8758 slice 5)
// DEPRECATED/ARCHIVED (#8758 slice 5/5): superseded by scripts/ci/enrollment/queue.mjs. No bridge; do not import or run.
// One enrollment mechanism (#8618, SupraOps #8109): verdict, decision,
// enqueue with declared in-job retry, read-back + settle. Policy is declared
// in config/auto-merge.json; the generated workflow is a thin caller.
// Consumed from the default branch, never PR code (bootstrap fallback only).
import { execFileSync } from "node:child_process";
import { evaluateEnrollmentVerdict } from "./enrollment-verdict.mjs";

export function enrollDecision(contexts, config) {
  const verdict = evaluateEnrollmentVerdict(
    contexts,
    config.requiredChecks,
    config.enrollment ?? {},
  );
  if (verdict.verdict === "SUCCESS") return { action: "enroll", ...verdict };
  if (verdict.pending) return { action: "wait-pending", ...verdict };
  return { action: "skip-not-green", ...verdict };
}

// Wait-not-fail (#8837): pending required checks are the normal state of a
// fresh PR, not an enrollment failure. Poll in-job within the declared
// pendingWait budget; still pending after it, exit neutral "wait-pending"
// and let the gate-completion retrigger / sweep enroll. Never throw on
// pending (that turned every fresh PR's enroll job red and masked real
// failures). Red required checks and empty-config fail-closed are decided
// by enrollDecision before this and never reach the wait.
export function nextPendingAction(polls, pendingWait) {
  const attempts = pendingWait?.attempts ?? 1;
  if (polls < attempts) {
    return { action: "poll-again", sleepSeconds: pendingWait?.backoffSeconds ?? 0 };
  }
  return { action: "wait-pending", sleepSeconds: 0 };
}

export function isRetryableEnqueueError(text) {
  const s = String(text ?? "");
  return /UNPROCESSABLE/i.test(s) && /in progress/i.test(s);
}

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
function gh(args, input) {
  return execFileSync("gh", args, { encoding: "utf-8", input });
}
export function buildGraphqlArgs(query, vars = {}) {
  // -f string fields only: -F typed conversion mangles node IDs (#8619).
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) {
    if (v == null || v === "") throw new Error(`graphql variable ${k} missing`);
    args.push("-f", `${k}=${v}`);
  }
  return args;
}
function graphql(query, vars = {}) {
  return JSON.parse(gh(buildGraphqlArgs(query, vars)));
}
export const STATE_QUERY = `query($id: ID!) { node(id: $id) { ... on PullRequest {
  isInMergeQueue mergeStateStatus autoMergeRequest { mergeMethod }
  commits(last: 1) { nodes { commit { statusCheckRollup {
    contexts(first: 100) { nodes { __typename
      ... on CheckRun { name status conclusion }
      ... on StatusContext { context state } } } } } } } } } }`;

export async function enrollOne(pr, config, repo) {
  const excluded = config.excludedAuthors ?? [];
  if (excluded.includes(pr.author?.login)) return "excluded";
  if (pr.isDraft) return "draft";
  if (!pr.labels?.some((l) => (l.name ?? l) === config.label)) return "unlabelled";
  const retry = config.enrollment?.enqueueRetry ?? { attempts: 1, backoffSeconds: 0 };
  const pendingWait = config.enrollment?.pendingWait ?? { attempts: 1, backoffSeconds: 0 };
  let pendingPolls = 0;
  let enqueueAttempt = 0;
  for (;;) {
    const state = graphql(STATE_QUERY, { id: pr.id }).data.node;
    if (state.isInMergeQueue) return "already-queued";
    const contexts = state.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? [];
    const decision = enrollDecision(contexts, config);
    console.log(
      `PR #${pr.number}: ${JSON.stringify(decision)} mergeState=${state.mergeStateStatus}`,
    );
    if (decision.action === "wait-pending") {
      pendingPolls++;
      const next = nextPendingAction(pendingPolls, pendingWait);
      if (next.action === "poll-again") {
        console.log(
          `PR #${pr.number} pending (${decision.verdict}); poll ${pendingPolls}/${pendingWait.attempts}, waiting ${next.sleepSeconds}s in-job`,
        );
        await sleep(next.sleepSeconds);
        continue;
      }
      console.log(
        `PR #${pr.number} still pending after ${pendingPolls} polls; exiting neutral wait-pending, gate-completion retrigger/sweep will enroll`,
      );
      return "wait-pending";
    }
    if (decision.action !== "enroll") return decision.action;
    if (["DIRTY", "CONFLICTING"].includes(state.mergeStateStatus)) return "conflicting";
    const method = state.autoMergeRequest?.mergeMethod;
    if (method && !(config.allowedMergeMethods ?? [config.mergeMethod]).includes(method)) {
      if (config.deadMethodHandling === "disable-and-enroll") {
        graphql(
          `
            mutation ($id: ID!) {
              disablePullRequestAutoMerge(input: { pullRequestId: $id }) {
                pullRequest {
                  id
                }
              }
            }
          `,
          { id: pr.id },
        );
      }
    }
    enqueueAttempt++;
    try {
      const res = graphql(
        `
          mutation ($id: ID!) {
            enqueuePullRequest(input: { pullRequestId: $id }) {
              mergeQueueEntry {
                position
                state
              }
            }
          }
        `,
        { id: pr.id },
      );
      console.log(`PR #${pr.number} enqueue: ${JSON.stringify(res.data.enqueuePullRequest)}`);
    } catch (e) {
      const text = `${e.stdout ?? ""}${e.stderr ?? ""}${e.message}`;
      if (isRetryableEnqueueError(text) && enqueueAttempt < retry.attempts) {
        console.log(
          `PR #${pr.number} enqueue raced in-progress check; retry ${enqueueAttempt}/${retry.attempts}`,
        );
        await sleep(retry.backoffSeconds);
        continue;
      }
      throw e;
    }
    await sleep(config.enrollment?.settleSeconds ?? 8);
    const after = graphql(STATE_QUERY, { id: pr.id }).data.node;
    if (!after.isInMergeQueue) throw new Error(`PR #${pr.number} enqueued then evicted`);
    return "enrolled";
  }
}

function prByNumber(repo, number) {
  return JSON.parse(
    gh(["pr", "view", String(number), "--repo", repo, "--json", "number,id,isDraft,labels,author"]),
  );
}
function prByBranch(repo, branch) {
  const list = JSON.parse(
    gh([
      "pr",
      "list",
      "--repo",
      repo,
      "--head",
      branch,
      "--state",
      "open",
      "--json",
      "number,id,isDraft,labels,author",
    ]),
  );
  return list[0];
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const repo = env.GITHUB_REPOSITORY;
  const config = JSON.parse(env.AUTO_MERGE_CONFIG);
  const [mode, arg] = argv;
  if (mode === "label") {
    const pr = prByNumber(repo, arg);
    if ((config.excludedAuthors ?? []).includes(pr.author?.login)) return;
    gh(["pr", "edit", String(arg), "--repo", repo, "--add-label", config.label]);
    const body = gh(["pr", "view", String(arg), "--repo", repo, "--json", "body", "--jq", ".body"]);
    const section = body.split(/^## /m).find((s) => /^agent\s*$/im.test(s.split("\n")[0])) ?? "";
    const tag = section.match(/#([A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+)/)?.[1]?.toLowerCase();
    if (tag) {
      try {
        gh([
          "label",
          "create",
          `lane:${tag}`,
          "--repo",
          repo,
          "--color",
          "ededed",
          "--description",
          "Agent ownership lane",
          "--force",
        ]);
      } catch {}
      gh(["pr", "edit", String(arg), "--repo", repo, "--add-label", `lane:${tag}`]);
    }
    return;
  }
  if (mode === "pr") return enrollOne(prByNumber(repo, arg), config, repo);
  if (mode === "branch") {
    const pr = prByBranch(repo, arg);
    if (!pr) {
      console.log(`No open PR for branch ${arg}`);
      return;
    }
    return enrollOne(pr, config, repo);
  }
  if (mode === "sweep") {
    const prs = JSON.parse(
      gh([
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
        "number,id,isDraft,labels,author",
      ]),
    );
    let failed = 0;
    for (const pr of prs) {
      try {
        console.log(`PR #${pr.number}: ${await enrollOne(pr, config, repo)}`);
      } catch (e) {
        failed++;
        console.error(e.message);
      }
    }
    if (failed) throw new Error(`${failed} enrollment(s) failed`);
    return;
  }
  throw new Error(`unknown mode ${mode}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`::error::${e.message}`);
    process.exit(1);
  });
}
