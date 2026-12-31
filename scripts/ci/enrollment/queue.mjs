// One enrollment mechanism (#8618, SupraOps #8109): verdict, decision,
// enqueue with declared in-job retry, read-back + settle. Policy is declared
// in config/ci/enrollment.json; the generated workflow is a thin caller.
// Consumed from the default branch, never PR code (bootstrap fallback only).
import { execFileSync } from "node:child_process";
import {
  allContextsFromState,
  allReviewsFromState,
  enrollmentDecision,
  fetchSequenceInput,
  labelDecision,
  prStateQuery,
  writeDecisionSummary,
} from "./verdict.mjs";

// Enroll only on required-green AND reviewer PASS exact head AND
// in-sequence (enrollment.reviewGate + enrollment.sequence,
// verdict.mjs shared core). Green + label without PASS is
// skip-no-pass; PASS+green out of sequence is skip-sequence; both
// neutral — the gate-escape fix. The auto-merge label is added
// only on an enroll/PASS verdict, never as a precondition.
export function enrollDecision(contexts, config, reviewInput) {
  return enrollmentDecision(contexts, config.requiredChecks, config.enrollment ?? {}, reviewInput);
}

// Wait-not-fail (#8837): pending required checks poll in-job within the
// declared pendingWait budget; still pending, exit neutral "wait-pending".
export function nextPendingAction(polls, pendingWait) {
  const attempts = pendingWait?.attempts ?? 1;
  if (polls < attempts) {
    return {
      action: "poll-again",
      sleepSeconds: pendingWait?.backoffSeconds ?? 0,
    };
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
export function stateQuery(pageSize, reviewsPageSize) {
  return prStateQuery(
    pageSize,
    reviewsPageSize,
    "isInMergeQueue mergeStateStatus autoMergeRequest { mergeMethod }",
  );
}

export async function enrollOne(pr, config, repo) {
  const finish = (action, decision = { action }) => {
    writeDecisionSummary(pr.number, decision);
    return action;
  };
  const excluded = config.excludedAuthors ?? [];
  if (excluded.includes(pr.author?.login)) return finish("excluded");
  if (pr.isDraft) return finish("draft");
  // Label is not a precondition: it is added only on enroll verdict
  // below, so discovery (pr/branch/sweep) must not require it.
  const sequenceInput = fetchSequenceInput(config.enrollment?.sequence, pr.number, repo, graphql);
  const retry = config.enrollment?.enqueueRetry ?? {
    attempts: 1,
    backoffSeconds: 0,
  };
  const pendingWait = config.enrollment?.pendingWait ?? {
    attempts: 1,
    backoffSeconds: 0,
  };
  let pendingPolls = 0;
  let enqueueAttempt = 0;
  for (;;) {
    const pageSize = config.enrollment?.contextsPageSize;
    if (!Number.isInteger(pageSize) || pageSize < 1) {
      throw new Error(
        "config/ci/enrollment.json enrollment.contextsPageSize missing; failing closed",
      );
    }
    const reviewsPageSize = config.enrollment?.reviewGate?.reviewsPageSize;
    if (!Number.isInteger(reviewsPageSize) || reviewsPageSize < 1) {
      throw new Error(
        "config/ci/enrollment.json enrollment.reviewGate.reviewsPageSize missing; failing closed",
      );
    }
    const stateResponse = graphql(stateQuery(pageSize, reviewsPageSize), {
      id: pr.id,
    });
    const state = stateResponse.data.node;
    if (state.isInMergeQueue) return finish("already-queued");
    // Paginated to exhaustion: required checks past page one are seen.
    const contexts = allContextsFromState(stateResponse, pr.id, pageSize, graphql);
    const reviews = allReviewsFromState(stateResponse, pr.id, reviewsPageSize, graphql);
    const decision = enrollDecision(contexts, config, {
      reviews,
      pr: {
        headRefOid: state.headRefOid ?? pr.headRefOid,
        author: state.author ?? pr.author,
      },
      sequence: sequenceInput,
    });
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
      return finish("wait-pending", decision);
    }
    if (decision.action !== "enroll") return finish(decision.action, decision);
    if (["DIRTY", "CONFLICTING"].includes(state.mergeStateStatus)) {
      return finish("conflicting", decision);
    }
    if (!pr.labels?.some((l) => (l.name ?? l) === config.label)) {
      gh(["pr", "edit", String(pr.number), "--repo", repo, "--add-label", config.label]);
    }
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
    const after = graphql(stateQuery(pageSize, reviewsPageSize), { id: pr.id }).data.node;
    if (!after.isInMergeQueue) throw new Error(`PR #${pr.number} enqueued then evicted`);
    return finish("enrolled", decision);
  }
}

function prByNumber(repo, number) {
  return JSON.parse(
    gh([
      "pr",
      "view",
      String(number),
      "--repo",
      repo,
      "--json",
      "number,id,isDraft,labels,author,headRefOid",
    ]),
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
      "number,id,isDraft,labels,author,headRefOid",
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
    // PASS-only label ownership: add the auto-merge label only on a
    // PASS verdict exact head; strip it otherwise. Lane label below
    // is ownership, always applied.
    const pageSize = config.enrollment?.contextsPageSize;
    const reviewsPageSize = config.enrollment?.reviewGate?.reviewsPageSize;
    let decision = {
      action: "strip-label",
      reviewGate: { reason: "missing-config" },
    };
    if (Number.isInteger(pageSize) && Number.isInteger(reviewsPageSize)) {
      const stateResponse = graphql(stateQuery(pageSize, reviewsPageSize), {
        id: pr.id,
      });
      const reviews = allReviewsFromState(stateResponse, pr.id, reviewsPageSize, graphql);
      decision = labelDecision(
        reviews,
        {
          headRefOid: stateResponse.data.node.headRefOid ?? pr.headRefOid,
          author: stateResponse.data.node.author ?? pr.author,
        },
        config.enrollment?.reviewGate,
      );
    }
    if (decision.action === "add-label") {
      gh(["pr", "edit", String(arg), "--repo", repo, "--add-label", config.label]);
    } else if (pr.labels?.some((l) => (l.name ?? l) === config.label)) {
      gh(["pr", "edit", String(arg), "--repo", repo, "--remove-label", config.label]);
    }
    writeDecisionSummary(pr.number, decision);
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
        "--state",
        "open",
        "--limit",
        String(config.sweepLimit),
        "--json",
        "number,id,isDraft,labels,author,headRefOid",
      ]),
    );
    let failed = 0;
    // No label precondition (label is added on enroll verdict);
    // drafts belong to auto-ready, excluded authors never enroll.
    for (const pr of prs.filter((candidate) => !candidate.isDraft)) {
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
