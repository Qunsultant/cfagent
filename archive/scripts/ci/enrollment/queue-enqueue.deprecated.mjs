// @deprecated superseded-by: docs/supra/supraops/verify.md
// DEPRECATED/ARCHIVED (#8116, owner 2026-12-31): custom enqueue retired,
// successor is GitHub native configuration — ruleset protectmain
// (1 approving review + required checks green + merge queue) plus native
// Merge when ready (auto-merge), documented in the one home
// docs/supra/supraops/verify.md "Pre-merge review gate" stage 4.
// Root cause: verdict SUCCESS-wins ignored a pending required-check
// rerun, so enqueuePullRequest was refused (required check in progress)
// on a verdict that read green. Native Merge when ready waits for
// required green itself; no custom verdict/enqueue to get wrong.
// Nothing deleted: the retired enrollOne body is preserved verbatim
// below, commented out in scripts/ci/enrollment/queue.mjs as well.
// Do not import or run. Live remainder: queue.mjs label/summary only.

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
