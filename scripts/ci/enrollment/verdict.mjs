// Enrollment verdict: required checks by name (#8168).
//
// The merge-queue enrollment decision used to judge the WHOLE
// statusCheckRollup, so an advisory check (a Playwright rendered-page
// shard, coverage, this automation's own checks) failing, pending or
// cancelled blocked enrollment even when every required check was green
// by name (#8335, after #8277 made the CI aggregator advisory). The
// verdict now considers ONLY the required check names externalized in
// config/ci/enrollment.json `requiredChecks` (read from the default branch
// by the workflows, so a PR cannot widen/narrow its own gate):
//
//   - advisory checks are excluded entirely: they never block, never
//     count as pending, and are reported only as `advisoryIgnored`;
//   - a required name missing from the rollup fails closed
//     (verdict MISSING, never enroll) and reads pending: not yet
//     reported is not terminal, so enrollment fails loud-pending and
//     retries on the next gate completion instead of exiting green
//     no-op at PR open (#8454). An empty/missing requiredChecks config
//     also fails closed MISSING, but not pending — that is a broken
//     config, not checks still to come;
//   - duplicate runs of one required name keep the #4501 rule: SUCCESS
//     wins, then NEUTRAL, then SKIPPED; a cancelled run never decides
//     unless it is the only run (then NOT_GREEN, never silently green);
//   - pending is computed over required names only;
//   - the rollup is paginated to exhaustion (collectContexts): a
//     required check past the first page (contexts(first: N) alone
//     truncated at N) is seen, never read as MISSING forever. Page
//     size is declared in config/ci/enrollment.json
//     `enrollment.contextsPageSize`; a cursor that does not advance
//     fails closed instead of looping or truncating silently.
//
// One mechanism, consumed by auto-merge-trusted.yml (enroll + watchdog)
// and auto-ready-drafts.yml. CLI: GraphQL PR state JSON on stdin,
// REQUIRED_CHECKS env (JSON array) + ENROLLMENT_POLICY env (declared
// policy JSON from config/ci/enrollment.json), verdict JSON on stdout.

const GREEN = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
const PENDING = new Set(["IN_PROGRESS", "QUEUED", "PENDING", "EXPECTED", "WAITING", "REQUESTED"]);

export function contextsConnectionFromState(state) {
  return (
    state?.data?.node?.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts ?? {
      nodes: [],
      pageInfo: { hasNextPage: false, endCursor: null },
    }
  );
}

export function contextsFromState(state) {
  return contextsConnectionFromState(state).nodes ?? [];
}

const CONTEXT_FIELDS = `nodes { __typename
      ... on CheckRun { name status conclusion }
      ... on StatusContext { context state } }
    pageInfo { hasNextPage endCursor }`;

/** Next-page query for the one pagination mechanism (queue + auto-ready). */
export function contextsPageQuery(pageSize) {
  return `query($id: ID!, $cursor: String) { node(id: $id) { ... on PullRequest {
  commits(last: 1) { nodes { commit { statusCheckRollup {
    contexts(first: ${pageSize}, after: $cursor) { ${CONTEXT_FIELDS} } } } } } } } }`;
}

/**
 * Collect every rollup context across pages. fetchNextPage(cursor)
 * returns the next contexts connection. Fails closed (throws) when
 * hasNextPage is set but the cursor is missing or does not advance:
 * a truncated rollup must never read as a verdict.
 */
export function collectContexts(firstConnection, fetchNextPage) {
  const nodes = [...(firstConnection?.nodes ?? [])];
  let pageInfo = firstConnection?.pageInfo ?? {
    hasNextPage: false,
    endCursor: null,
  };
  const seen = new Set();
  while (pageInfo.hasNextPage) {
    const cursor = pageInfo.endCursor;
    if (!cursor || seen.has(cursor)) {
      throw new Error("enrollment contexts pagination cursor did not advance; failing closed");
    }
    seen.add(cursor);
    const next = fetchNextPage(cursor);
    nodes.push(...(next?.nodes ?? []));
    pageInfo = next?.pageInfo ?? { hasNextPage: false, endCursor: null };
  }
  return nodes;
}

/** All contexts for a PR state, paginating via runGraphql when needed. */
export function allContextsFromState(state, prId, pageSize, runGraphql) {
  return collectContexts(contextsConnectionFromState(state), (cursor) =>
    contextsConnectionFromState(runGraphql(contextsPageQuery(pageSize), { id: prId, cursor })),
  );
}

function normalize(context) {
  return {
    name: context?.name ?? context?.context ?? "UNKNOWN",
    result: String(
      context?.conclusion ?? context?.state ?? context?.status ?? "UNKNOWN",
    ).toUpperCase(),
  };
}

// Policy is declared in config/ci/enrollment.json `enrollment` and passed in
// by the caller (CLI: ENROLLMENT_POLICY env JSON); defaults mirror the
// declaration only for direct callers. No custom policy in code (#8454).
export function evaluateEnrollmentVerdict(contexts, requiredChecks, policy = {}) {
  const missingIsPending = policy.missingRequiredCheck !== "terminal";
  const required = Array.isArray(requiredChecks)
    ? requiredChecks.filter((n) => typeof n === "string" && n.length > 0)
    : [];
  const all = (Array.isArray(contexts) ? contexts : []).map(normalize);
  const advisoryIgnored = [
    ...new Set(all.filter((c) => !required.includes(c.name)).map((c) => c.name)),
  ];
  if (required.length === 0) {
    // Fail closed: no required set configured means no verdict to trust.
    return {
      verdict: "MISSING",
      pending: false,
      missing: [],
      failing: [],
      advisoryIgnored,
    };
  }
  const missing = [];
  const failing = [];
  let pending = false;
  for (const name of required) {
    const results = all.filter((c) => c.name === name).map((c) => c.result);
    if (results.length === 0) {
      missing.push(name);
      continue;
    }
    if (results.some((r) => PENDING.has(r)) && !results.some((r) => GREEN.has(r))) {
      pending = true;
    }
    const decided = results.includes("SUCCESS")
      ? "SUCCESS"
      : results.includes("NEUTRAL")
        ? "NEUTRAL"
        : results.includes("SKIPPED")
          ? "SKIPPED"
          : (results.find((r) => r !== "CANCELLED") ?? "CANCELLED");
    if (!GREEN.has(decided) && !PENDING.has(decided)) failing.push(name);
  }
  const verdict =
    missing.length > 0 ? "MISSING" : failing.length > 0 || pending ? "NOT_GREEN" : "SUCCESS";
  // Missing = not yet reported = pending (#8454): the enroll job must
  // fail loud-pending and retry, never exit green without a queue entry.
  return {
    verdict,
    pending: pending || (missingIsPending && missing.length > 0),
    missing,
    failing,
    advisoryIgnored,
  };
}

// Enrollment PASS gate (owner 2026-12-31): required-green alone never
// enrolls and never flips a draft ready. Policy declared in
// config/ci/enrollment.json `enrollment.reviewGate`; this one core is
// consumed by queue.mjs (enroll) and auto-ready.mjs (draft flip), the
// two files both workflows already fetch beside this module — no new
// file, no new workflow. PASS = a non-author review in
// passReviewState on the exact current head, with no reviewer's
// latest decisive review in blockingStates. Anything else — no PASS,
// stale-head PASS, self-approval, missing data/config — is
// skip-no-pass: neutral, never enroll, never red. Fail closed.
export function evaluateReviewGate(reviews, pr, gate) {
  const fail = (reason) => ({ pass: false, reason });
  if (!gate || gate.required !== true) return fail("missing-config");
  if (
    typeof gate.passReviewState !== "string" ||
    !gate.passReviewState ||
    !Array.isArray(gate.blockingStates) ||
    gate.blockingStates.length === 0 ||
    typeof gate.authorExcluded !== "boolean" ||
    typeof gate.exactHead !== "boolean" ||
    !Number.isInteger(gate.reviewsPageSize) ||
    gate.reviewsPageSize < 1
  ) {
    return fail("missing-config");
  }
  if (!Array.isArray(reviews) || !pr?.headRefOid) return fail("missing-data");
  const author = pr.author?.login ?? pr.author ?? null;
  const decisive = reviews
    .filter((r) => r && typeof r.state === "string")
    .filter((r) => r.state === gate.passReviewState || gate.blockingStates.includes(r.state))
    .filter((r) => !(gate.authorExcluded && author && (r.author?.login ?? r.author) === author))
    .sort((a, b) => String(a.submittedAt ?? "").localeCompare(String(b.submittedAt ?? "")));
  const latestByReviewer = new Map();
  for (const review of decisive) {
    const login = review.author?.login ?? review.author;
    if (!login) return fail("missing-data");
    latestByReviewer.set(login, review);
  }
  for (const review of latestByReviewer.values()) {
    if (gate.blockingStates.includes(review.state)) return fail("changes-requested");
  }
  for (const review of latestByReviewer.values()) {
    if (review.state !== gate.passReviewState) continue;
    if (!gate.exactHead || review.commit?.oid === pr.headRefOid) {
      return {
        pass: true,
        reason: "pass",
        reviewer: review.author?.login ?? review.author,
      };
    }
  }
  const anyPass = decisive.some((r) => r.state === gate.passReviewState);
  return fail(anyPass ? "stale-head" : "no-pass");
}

/** Combined decision: enroll/flip only on required-green AND PASS. */
export function enrollmentDecision(contexts, requiredChecks, policy, reviewInput) {
  const verdict = evaluateEnrollmentVerdict(contexts, requiredChecks, policy);
  if (verdict.verdict !== "SUCCESS") {
    return {
      action: verdict.pending ? "wait-pending" : "skip-not-green",
      ...verdict,
    };
  }
  const reviewGate = evaluateReviewGate(reviewInput?.reviews, reviewInput?.pr, policy?.reviewGate);
  if (!reviewGate.pass) return { action: "skip-no-pass", ...verdict, reviewGate };
  return { action: "enroll", ...verdict, reviewGate };
}

const REVIEW_FIELDS = `nodes { author { login } state submittedAt commit { oid } }
    pageInfo { hasPreviousPage startCursor }`;

/** One PR-state query for both consumers; extraFields per consumer. */
export function prStateQuery(pageSize, reviewsPageSize, extraFields = "") {
  return `query($id: ID!) { node(id: $id) { ... on PullRequest {
  headRefOid author { login } ${extraFields}
  reviews(last: ${reviewsPageSize}) { ${REVIEW_FIELDS} }
  commits(last: 1) { nodes { commit { statusCheckRollup {
    contexts(first: ${pageSize}) { nodes { __typename
      ... on CheckRun { name status conclusion }
      ... on StatusContext { context state } }
    pageInfo { hasNextPage endCursor } } } } } } } } }`;
}

export function reviewsPageQuery(reviewsPageSize) {
  return `query($id: ID!, $cursor: String) { node(id: $id) { ... on PullRequest {
  reviews(last: ${reviewsPageSize}, before: $cursor) { ${REVIEW_FIELDS} } } } }`;
}

export function reviewsConnectionFromState(state) {
  return (
    state?.data?.node?.reviews ?? {
      nodes: [],
      pageInfo: { hasPreviousPage: false, startCursor: null },
    }
  );
}

/** Every review across pages (backwards); cursor must advance. */
export function collectReviews(firstConnection, fetchPreviousPage) {
  const nodes = [...(firstConnection?.nodes ?? [])];
  let pageInfo = firstConnection?.pageInfo ?? {
    hasPreviousPage: false,
    startCursor: null,
  };
  const seen = new Set();
  while (pageInfo.hasPreviousPage) {
    const cursor = pageInfo.startCursor;
    if (!cursor || seen.has(cursor)) {
      throw new Error("enrollment reviews pagination cursor did not advance; failing closed");
    }
    seen.add(cursor);
    const previous = fetchPreviousPage(cursor);
    nodes.unshift(...(previous?.nodes ?? []));
    pageInfo = previous?.pageInfo ?? {
      hasPreviousPage: false,
      startCursor: null,
    };
  }
  return nodes;
}

export function allReviewsFromState(state, prId, reviewsPageSize, runGraphql) {
  return collectReviews(reviewsConnectionFromState(state), (cursor) =>
    reviewsConnectionFromState(runGraphql(reviewsPageQuery(reviewsPageSize), { id: prId, cursor })),
  );
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  let required = [];
  try {
    required = JSON.parse(process.env.REQUIRED_CHECKS ?? "[]");
  } catch {
    required = [];
  }
  let policy = {};
  try {
    policy = JSON.parse(process.env.ENROLLMENT_POLICY ?? "{}");
  } catch {
    policy = {};
  }
  let contexts = [];
  try {
    const parsed = JSON.parse(input || "{}");
    contexts = Array.isArray(parsed) ? parsed : contextsFromState(parsed);
  } catch {
    contexts = [];
  }
  process.stdout.write(
    JSON.stringify(evaluateEnrollmentVerdict(contexts, required, policy)) + "\n",
  );
}
