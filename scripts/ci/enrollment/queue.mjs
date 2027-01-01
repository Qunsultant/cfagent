// Enrollment remainder (#8618, SupraOps #8109; native merge owner
// 2026-12-31, #8116): ONLY what GitHub native configuration cannot
// do — PASS-only auto-merge label ownership + explicit decision
// summary. Merge itself is native: ruleset protectmain (1 approving
// review, stale approvals dismissed + required checks green + merge
// queue) plus native Merge when ready (auto-merge). Custom enqueue
// is retired, commented out below (not removed) and archived
// path-mirrored at
// archive/scripts/ci/enrollment/queue-enqueue.deprecated.mjs with
// the native successor named; nothing deleted. Root cause: the
// verdict SUCCESS-wins duplicate rule ignored a pending
// required-check rerun, so enqueuePullRequest was refused
// (required check in progress) on a green-reading verdict; native
// Merge when ready waits for required green itself. Policy is
// declared in config/ci/enrollment.json; the generated workflow is
// a thin caller. Consumed from the default branch, never PR code
// (bootstrap fallback only). Workflow follow-up (named, not done
// here): simplify auto-merge-trusted.yml to label mode only;
// pr/branch/sweep modes below are a native-queue notice/no-op
// summary so the existing workflow does not break.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import {
  allReviewsFromState,
  enrollmentDecision,
  labelDecision,
  prStateQuery,
  writeDecisionSummary,
} from "./verdict.mjs";

// Decision core retained for auto-ready draft flip + contracts:
// required-green AND reviewer PASS exact head (enrollment.reviewGate,
// verdict.mjs shared core; enrollment.sequence.required=false, no
// sequencing wait). Green + label without PASS is skip-no-pass,
// neutral — the gate-escape fix. The auto-merge label is added only
// on a PASS verdict, never as a precondition, and label alone never
// merges: native Merge when ready + protectmain decide merge.
export function enrollDecision(contexts, config, reviewInput) {
  return enrollmentDecision(contexts, config.requiredChecks, config.enrollment ?? {}, reviewInput);
}

// Retained pure helpers (existing generated contracts pin them; the
// polling/retry loop that consumed them is the commented-out
// enrollOne below). Wait-not-fail (#8837): pending required checks
// poll in-job within the declared pendingWait budget; still
// pending, exit neutral "wait-pending".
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

// ------------------------------------------------------------------
// RETIRED custom enqueue — commented out, not removed (#8116).
// Successor: GitHub native configuration (protectmain approval +
// required green + merge queue, native Merge when ready), one home
// docs/supra/supraops/verify.md stage 4. Archived verbatim at
// archive/scripts/ci/enrollment/queue-enqueue.deprecated.mjs.
// Do not uncomment without an owner decision reversing native merge.
// ------------------------------------------------------------------
// export async function enrollOne(pr, config, repo) {
//   const finish = (action, decision = { action }) => {
//     writeDecisionSummary(pr.number, decision);
//     return action;
//   };
//   const excluded = config.excludedAuthors ?? [];
//   if (excluded.includes(pr.author?.login)) return finish("excluded");
//   if (pr.isDraft) return finish("draft");
//   // Label is not a precondition: it is added only on enroll verdict
//   // below, so discovery (pr/branch/sweep) must not require it.
//   const sequenceInput = fetchSequenceInput(config.enrollment?.sequence, pr.number, repo, graphql);
//   const retry = config.enrollment?.enqueueRetry ?? {
//     attempts: 1,
//     backoffSeconds: 0,
//   };
//   const pendingWait = config.enrollment?.pendingWait ?? {
//     attempts: 1,
//     backoffSeconds: 0,
//   };
//   let pendingPolls = 0;
//   let enqueueAttempt = 0;
//   for (;;) {
//     const pageSize = config.enrollment?.contextsPageSize;
//     if (!Number.isInteger(pageSize) || pageSize < 1) {
//       throw new Error(
//         "config/ci/enrollment.json enrollment.contextsPageSize missing; failing closed",
//       );
//     }
//     const reviewsPageSize = config.enrollment?.reviewGate?.reviewsPageSize;
//     if (!Number.isInteger(reviewsPageSize) || reviewsPageSize < 1) {
//       throw new Error(
//         "config/ci/enrollment.json enrollment.reviewGate.reviewsPageSize missing; failing closed",
//       );
//     }
//     const stateResponse = graphql(stateQuery(pageSize, reviewsPageSize), {
//       id: pr.id,
//     });
//     const state = stateResponse.data.node;
//     if (state.isInMergeQueue) return finish("already-queued");
//     // Paginated to exhaustion: required checks past page one are seen.
//     const contexts = allContextsFromState(stateResponse, pr.id, pageSize, graphql);
//     const reviews = allReviewsFromState(stateResponse, pr.id, reviewsPageSize, graphql);
//     const decision = enrollDecision(contexts, config, {
//       reviews,
//       pr: {
//         headRefOid: state.headRefOid ?? pr.headRefOid,
//         author: state.author ?? pr.author,
//       },
//       sequence: sequenceInput,
//     });
//     console.log(
//       `PR #${pr.number}: ${JSON.stringify(decision)} mergeState=${state.mergeStateStatus}`,
//     );
//     if (decision.action === "wait-pending") {
//       pendingPolls++;
//       const next = nextPendingAction(pendingPolls, pendingWait);
//       if (next.action === "poll-again") {
//         console.log(
//           `PR #${pr.number} pending (${decision.verdict}); poll ${pendingPolls}/${pendingWait.attempts}, waiting ${next.sleepSeconds}s in-job`,
//         );
//         await sleep(next.sleepSeconds);
//         continue;
//       }
//       console.log(
//         `PR #${pr.number} still pending after ${pendingPolls} polls; exiting neutral wait-pending, gate-completion retrigger/sweep will enroll`,
//       );
//       return finish("wait-pending", decision);
//     }
//     if (decision.action !== "enroll") return finish(decision.action, decision);
//     if (["DIRTY", "CONFLICTING"].includes(state.mergeStateStatus)) {
//       return finish("conflicting", decision);
//     }
//     if (!pr.labels?.some((l) => (l.name ?? l) === config.label)) {
//       gh(["pr", "edit", String(pr.number), "--repo", repo, "--add-label", config.label]);
//     }
//     const method = state.autoMergeRequest?.mergeMethod;
//     if (method && !(config.allowedMergeMethods ?? [config.mergeMethod]).includes(method)) {
//       if (config.deadMethodHandling === "disable-and-enroll") {
//         graphql(
//           `
//             mutation ($id: ID!) {
//               disablePullRequestAutoMerge(input: { pullRequestId: $id }) {
//                 pullRequest {
//                   id
//                 }
//               }
//             }
//           `,
//           { id: pr.id },
//         );
//       }
//     }
//     enqueueAttempt++;
//     try {
//       const res = graphql(
//         `
//           mutation ($id: ID!) {
//             enqueuePullRequest(input: { pullRequestId: $id }) {
//               mergeQueueEntry {
//                 position
//                 state
//               }
//             }
//           }
//         `,
//         { id: pr.id },
//       );
//       console.log(`PR #${pr.number} enqueue: ${JSON.stringify(res.data.enqueuePullRequest)}`);
//     } catch (e) {
//       const text = `${e.stdout ?? ""}${e.stderr ?? ""}${e.message}`;
//       if (isRetryableEnqueueError(text) && enqueueAttempt < retry.attempts) {
//         console.log(
//           `PR #${pr.number} enqueue raced in-progress check; retry ${enqueueAttempt}/${retry.attempts}`,
//         );
//         await sleep(retry.backoffSeconds);
//         continue;
//       }
//       throw e;
//     }
//     await sleep(config.enrollment?.settleSeconds ?? 8);
//     const after = graphql(stateQuery(pageSize, reviewsPageSize), { id: pr.id }).data.node;
//     if (!after.isInMergeQueue) throw new Error(`PR #${pr.number} enqueued then evicted`);
//     return finish("enrolled", decision);
//   }
// }

// Native-queue notice: pr/branch/sweep no longer enqueue anything.
// Merge entry is GitHub native Merge when ready under protectmain
// (approval + required green + merge queue); this states that
// verbatim in the job summary and exits neutral, so a green job
// never reads as custom enrollment and the existing workflow
// (which still calls these modes) does not break.
export function nativeQueueNotice(mode, prNumber, env = process.env) {
  const decision = { action: "native-queue", mode };
  if (Number.isInteger(prNumber) && prNumber > 0) {
    writeDecisionSummary(prNumber, decision, env);
  } else {
    const line =
      `**native-queue** (${mode}) — merge entry is GitHub native ` +
      "Merge when ready under protectmain (approval + required green " +
      "+ merge queue); custom enqueue retired, no-op";
    console.log(`::notice::${line.replaceAll("**", "")}`);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `- ${line}\n`);
  }
  return "native-queue";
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
  // Native merge: pr/branch/sweep are notice/no-op (see
  // nativeQueueNotice); label mode above is the only live action.
  if (mode === "pr") return nativeQueueNotice(mode, Number(arg), env);
  if (mode === "branch") {
    const pr = prByBranch(repo, arg);
    if (!pr) {
      console.log(`No open PR for branch ${arg}`);
      return nativeQueueNotice(mode, null, env);
    }
    return nativeQueueNotice(mode, pr.number, env);
  }
  if (mode === "sweep") return nativeQueueNotice(mode, null, env);
  throw new Error(`unknown mode ${mode}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`::error::${e.message}`);
    process.exit(1);
  });
}
