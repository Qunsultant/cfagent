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
// here): simplify auto-merge-trusted.yml to label mode only.
// #9196 defect fix: native Merge when ready must be ENABLED on the
// PASS verdict (enablePullRequestAutoMerge, read back) — the prior
// notice/no-op pr/branch/sweep modes left PASS+green PRs open with
// auto_merge null and an empty queue under green enroll jobs.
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
    "isDraft isInMergeQueue mergeStateStatus autoMergeRequest { mergeMethod }",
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

// Native Merge when ready enablement (#9196 enrollment defect,
// 2027-01-01): retiring custom enqueue left pr/branch/sweep as a
// notice/no-op and NOTHING enabled native auto-merge, so a PASS +
// required-green PR sat open with auto_merge null and an empty
// queue while enroll jobs read green. Native auto-merge is not
// automatic: it must be enabled (the Merge-when-ready click, here
// its API equivalent enablePullRequestAutoMerge — GitHub native
// configuration, not custom enqueue; protectmain approval +
// required green + merge queue still decide the merge). The same
// PASS verdict that owns the label now owns enablement: PASS exact
// head enables, no-PASS disables (a stale request must never ride
// a new head), already queued/enabled is a no-op, and every
// enable/disable is read back — a green job must prove queue entry
// or auto-merge request, never merely claim it. Policy declared in
// config/ci/enrollment.json enrollment.nativeAutoMerge.
export const ENABLE_NATIVE_AUTO_MERGE_MUTATION =
  "mutation($id: ID!, $method: MergePullRequestMethod!) { enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: $method }) { pullRequest { autoMergeRequest { mergeMethod } isInMergeQueue } } }";
export const DISABLE_NATIVE_AUTO_MERGE_MUTATION =
  "mutation($id: ID!) { disablePullRequestAutoMerge(input: { pullRequestId: $id }) { pullRequest { autoMergeRequest { mergeMethod } isInMergeQueue } } }";

export function nativeAutoMergeAction(decision, state, policy) {
  if (policy?.enableOnPass === false && policy?.disableOnNoPass === false)
    return "none";
  if (decision?.action === "add-label") {
    if (policy?.enableOnPass === false) return "none";
    if (state?.isDraft || state?.isInMergeQueue || state?.autoMergeRequest)
      return "none";
    return "enable";
  }
  if (decision?.action === "strip-label") {
    if (policy?.disableOnNoPass === false) return "none";
    return state?.autoMergeRequest ? "disable" : "none";
  }
  return "none";
}

function fetchPrState(pr, config) {
  const pageSize = config.enrollment?.contextsPageSize;
  const reviewsPageSize = config.enrollment?.reviewGate?.reviewsPageSize;
  if (!Number.isInteger(pageSize) || !Number.isInteger(reviewsPageSize))
    return null;
  const response = graphql(stateQuery(pageSize, reviewsPageSize), {
    id: pr.id,
  });
  const node = response.data.node;
  const reviews = allReviewsFromState(
    response,
    pr.id,
    reviewsPageSize,
    graphql,
  );
  return { node, reviews };
}

// One reconcile for every mode: PASS-only label + native
// Merge-when-ready enablement from the shared verdict core.
function reconcileLabelAndNative(pr, repo, config, env) {
  const fetched = fetchPrState(pr, config);
  let decision = {
    action: "strip-label",
    reviewGate: { reason: "missing-config" },
  };
  let node = null;
  if (fetched) {
    node = fetched.node;
    decision = labelDecision(
      fetched.reviews,
      {
        headRefOid: node.headRefOid ?? pr.headRefOid,
        author: node.author ?? pr.author,
      },
      config.enrollment?.reviewGate,
    );
  }
  if (decision.action === "add-label") {
    gh([
      "pr",
      "edit",
      String(pr.number),
      "--repo",
      repo,
      "--add-label",
      config.label,
    ]);
  } else if (pr.labels?.some((l) => (l.name ?? l) === config.label)) {
    gh([
      "pr",
      "edit",
      String(pr.number),
      "--repo",
      repo,
      "--remove-label",
      config.label,
    ]);
  }
  const policy = config.enrollment?.nativeAutoMerge;
  const action = nativeAutoMergeAction(decision, node, policy);
  if (action === "enable") {
    const method = config.mergeMethod;
    if (!method)
      throw new Error(
        "config/ci/enrollment.json mergeMethod missing; failing closed",
      );
    try {
      graphql(ENABLE_NATIVE_AUTO_MERGE_MUTATION, { id: pr.id, method });
    } catch (e) {
      // Already-queued/enabled races are success only if read-back
      // proves it below; anything else fails the job loudly.
      const after = fetchPrState(pr, config)?.node;
      if (!after?.isInMergeQueue && !after?.autoMergeRequest) throw e;
    }
    const after = fetchPrState(pr, config)?.node;
    if (!after?.isInMergeQueue && !after?.autoMergeRequest) {
      throw new Error(
        `PR #${pr.number} native Merge when ready enablement did not take: auto-merge null and not in merge queue`,
      );
    }
    decision = {
      ...decision,
      action: after.isInMergeQueue
        ? "already-queued"
        : "enable-native-auto-merge",
    };
  } else if (action === "disable") {
    graphql(DISABLE_NATIVE_AUTO_MERGE_MUTATION, { id: pr.id });
    const after = fetchPrState(pr, config)?.node;
    if (after?.autoMergeRequest) {
      throw new Error(
        `PR #${pr.number} native auto-merge disable did not take`,
      );
    }
    decision = { ...decision, action: "disable-native-auto-merge" };
  } else if (decision.action === "add-label" && node?.isInMergeQueue) {
    decision = { ...decision, action: "already-queued" };
  }
  writeDecisionSummary(pr.number, decision, env);
  return decision.action;
}

// Native-queue notice: retained for the disabled-policy rollback
// and empty sweep/branch resolution only. Merge entry is GitHub
// native Merge when ready under protectmain (approval + required
// green + merge queue), enabled on PASS by reconcileLabelAndNative
// above; this notice alone never enrolls anything.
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
  const excluded = (pr) =>
    (config.excludedAuthors ?? []).includes(pr.author?.login);
  if (mode === "label") {
    const pr = prByNumber(repo, arg);
    if (excluded(pr)) return;
    // PASS-only label ownership + native Merge-when-ready
    // enablement, one reconcile from the shared verdict core.
    reconcileLabelAndNative(pr, repo, config, env);
    const body = gh([
      "pr",
      "view",
      String(arg),
      "--repo",
      repo,
      "--json",
      "body",
      "--jq",
      ".body",
    ]);
    const section =
      body.split(/^## /m).find((s) => /^agent\s*$/im.test(s.split("\n")[0])) ??
      "";
    const tag = section
      .match(/#([A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+)/)?.[1]
      ?.toLowerCase();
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
      gh([
        "pr",
        "edit",
        String(arg),
        "--repo",
        repo,
        "--add-label",
        `lane:${tag}`,
      ]);
    }
    return;
  }
  // pr/branch (gate-completion retriggers) and sweep (dispatch)
  // reconcile the same label + native enablement, so a PASS that
  // lands after the pull_request event still enrolls natively.
  if (mode === "pr") {
    const pr = prByNumber(repo, arg);
    if (excluded(pr)) return nativeQueueNotice(mode, pr.number, env);
    return reconcileLabelAndNative(pr, repo, config, env);
  }
  if (mode === "branch") {
    const pr = prByBranch(repo, arg);
    if (!pr) {
      console.log(`No open PR for branch ${arg}`);
      return nativeQueueNotice(mode, null, env);
    }
    if (excluded(pr)) return nativeQueueNotice(mode, pr.number, env);
    return reconcileLabelAndNative(pr, repo, config, env);
  }
  if (mode === "sweep") {
    const limit = config.sweepLimit;
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error(
        "config/ci/enrollment.json sweepLimit missing; failing closed",
      );
    }
    const list = JSON.parse(
      gh([
        "pr",
        "list",
        "--repo",
        repo,
        "--state",
        "open",
        "--limit",
        String(limit),
        "--json",
        "number,id,isDraft,labels,author,headRefOid",
      ]),
    );
    let reconciled = 0;
    for (const pr of list) {
      if (excluded(pr) || pr.isDraft) continue;
      reconcileLabelAndNative(pr, repo, config, env);
      reconciled += 1;
    }
    if (reconciled === 0) return nativeQueueNotice(mode, null, env);
    return "sweep-reconciled";
  }
  throw new Error(`unknown mode ${mode}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`::error::${e.message}`);
    process.exit(1);
  });
}
