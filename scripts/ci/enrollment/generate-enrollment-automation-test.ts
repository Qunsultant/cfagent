// Generator for tests/supra/supraops/component/enrollment-automation.generated.contract.small.i2.test.ts
// Definition: config/ci/enrollment.json (requiredChecks) + scripts/ci/enrollment/queue.mjs exports.
// Run: node scripts/ci/enrollment/generate-enrollment-automation-test.ts
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const definition = JSON.parse(readFileSync(join(root, "config/ci/enrollment.json"), "utf-8")) as {
  requiredChecks?: string[];
};
const requiredLiteral = (definition.requiredChecks ?? [])
  .map((name) => `  ${JSON.stringify(name)},`)
  .join("\n");

const body = `import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script module has no types
import {
  buildGraphqlArgs,
  stateQuery,
  enrollDecision,
  isRetryableEnqueueError,
  DISABLE_NATIVE_AUTO_MERGE_MUTATION,
  ENABLE_NATIVE_AUTO_MERGE_MUTATION,
  nativeAutoMergeAction,
  nativeQueueNotice,
  formatGhError,
  nextPendingAction,
  // @ts-expect-error script module has no types
} from "../../../../scripts/ci/enrollment/queue.mjs";
// @ts-expect-error script module has no types
import { generateAutoMergeWorkflow } from "../../../../scripts/ci/enrollment/generate.mjs";
// @ts-expect-error script module has no types
import {
  DEFAULT_MERGE_METHOD,
  DELIVERY_STATES,
  classifyDeliveryState,
  deliveryAdvice,
  deliveryExitCode,
  // @ts-expect-error script module has no types
} from "../../../../scripts/ci/enrollment/delivery-state.mjs";
// @ts-expect-error script module has no types
import {
  decisionSummaryLine,
  labelDecision,
  // @ts-expect-error script module has no types
} from "../../../../scripts/ci/enrollment/verdict.mjs";

const config = JSON.parse(
  readFileSync(new URL("../../../../config/ci/enrollment.json", import.meta.url), "utf-8"),
);
const QUERY = stateQuery(
  config.enrollment.contextsPageSize,
  config.enrollment.reviewGate.reviewsPageSize,
);
const workflow = readFileSync(
  new URL("../../../../.github/workflows/auto-merge-trusted.yml", import.meta.url),
  "utf-8",
);
const green = config.requiredChecks.map((name: string) => ({
  name,
  status: "COMPLETED",
  conclusion: "SUCCESS",
}));
const HEAD = "head-sha-1";
const passReview = {
  author: { login: "reviewer" },
  state: config.enrollment.reviewGate.passReviewState,
  submittedAt: "2026-12-31T00:00:00Z",
  commit: { oid: HEAD },
};
const reviewInput = (reviews: unknown[]) => ({
  reviews,
  pr: { headRefOid: HEAD, author: { login: "author" } },
  sequence: { number: config.enrollment.sequence.order[0], states: {} },
});

describe("enrollment automation (#8618)", () => {
  it("policy declared once: no watchdog grace, retry declared", () => {
    expect(config.enrollment.watchdogGraceSeconds).toBe(0);
    expect(config.enrollment.enqueueRetry.attempts).toBeGreaterThan(1);
    expect(config.enrollment.enqueueRetry.backoffSeconds).toBeGreaterThan(0);
    expect(config.enrollment.checkRunScope).toBe("single-pr");
  });

  it("green required checks + PASS exact head enroll; pending never green no-op", () => {
    expect(enrollDecision(green, config, reviewInput([passReview])).action).toBe("enroll");
    const pending = enrollDecision(green.slice(1), config, reviewInput([passReview]));
    expect(pending.action).toBe("wait-pending");
    expect(pending.pending).toBe(true);
  });

  it("green without PASS never enrolls: no-pass, stale, self, changes-requested", () => {
    expect(enrollDecision(green, config, reviewInput([])).action).toBe("skip-no-pass");
    expect(enrollDecision(green, config).action).toBe("skip-no-pass");
    expect(
      enrollDecision(green, config, reviewInput([{ ...passReview, commit: { oid: "stale" } }]))
        .action,
    ).toBe("skip-no-pass");
    expect(
      enrollDecision(green, config, reviewInput([{ ...passReview, author: { login: "author" } }]))
        .action,
    ).toBe("skip-no-pass");
    expect(
      enrollDecision(
        green,
        config,
        reviewInput([
          passReview,
          {
            ...passReview,
            state: config.enrollment.reviewGate.blockingStates[0],
            submittedAt: "2026-12-31T01:00:00Z",
          },
        ]),
      ).action,
    ).toBe("skip-no-pass");
    expect(workflow).toContain(config.enrollment.reviewGate.reviewTriggerEvent);
  });

  it("PASS+green out of declared sequence never enrolls: skip-sequence", () => {
    // Live sequence disabled (required=false, no sequencing wait);
    // mechanism proven on a synthetic enabled config.
    expect(config.enrollment.sequence.required).toBe(false);
    const seqCfg = structuredClone(config);
    seqCfg.enrollment.sequence = { required: true, order: [9086, 9167], othersAfterListed: true };
    const seq = seqCfg.enrollment.sequence;
    const [first, second] = seq.order;
    const seqInput = (number: number, states: unknown) => ({
      reviews: [passReview],
      pr: { headRefOid: HEAD, author: { login: "author" } },
      sequence: { number, states },
    });
    expect(enrollDecision(green, seqCfg, seqInput(first, {})).action).toBe("enroll");
    expect(
      enrollDecision(green, seqCfg, seqInput(second, { [first]: { state: "OPEN" } })).action,
    ).toBe("skip-sequence");
    expect(
      enrollDecision(green, seqCfg, seqInput(second, { [first]: { state: "CLOSED" } })).action,
    ).toBe("skip-sequence");
    expect(enrollDecision(green, seqCfg, seqInput(second, null)).action).toBe("skip-sequence");
    expect(
      enrollDecision(green, seqCfg, seqInput(second, { [first]: { state: "MERGED" } })).action,
    ).toBe("enroll");
  });

  it("auto-merge label added only on PASS verdict, stripped otherwise", () => {
    const gate = config.enrollment.reviewGate;
    const pr = { headRefOid: HEAD, author: { login: "author" } };
    expect(labelDecision([passReview], pr, gate).action).toBe("add-label");
    expect(labelDecision([], pr, gate).action).toBe("strip-label");
    expect(
      labelDecision([{ ...passReview, commit: { oid: "stale" } }], pr, gate).action,
    ).toBe("strip-label");
  });

  it("job summary states skip-no-pass/skip-sequence/enroll verbatim", () => {
    expect(
      decisionSummaryLine(1, { action: "skip-no-pass", reviewGate: { reason: "no-pass" } }),
    ).toContain("**skip-no-pass**");
    expect(
      decisionSummaryLine(2, { action: "skip-sequence", sequence: { blocking: [1] } }),
    ).toContain("**skip-sequence**");
    expect(decisionSummaryLine(1, { action: "enroll" })).toContain("**enroll**");
  });

  it("pending wait is declared, bounded by job timeout, exits neutral (#8837)", () => {
    const wait = config.enrollment.pendingWait;
    expect(wait.attempts).toBeGreaterThan(1);
    expect(wait.backoffSeconds).toBeGreaterThan(0);
    expect(nextPendingAction(1, wait).action).toBe("poll-again");
    expect(nextPendingAction(wait.attempts, wait).action).toBe("wait-pending");
    const budgetSeconds =
      (wait.attempts - 1) * wait.backoffSeconds +
      (config.enrollment.enqueueRetry.attempts - 1) *
        config.enrollment.enqueueRetry.backoffSeconds +
      config.enrollment.settleSeconds;
    expect(budgetSeconds).toBeLessThan(config.enrollment.timeoutMinutes * 60);
  });

  it("pending required rerun beside SUCCESS reads pending; native-queue notice no-ops", () => {
    const rerun = [
      ...green,
      { name: config.requiredChecks[0], status: "IN_PROGRESS", conclusion: null },
    ];
    expect(enrollDecision(rerun, config, reviewInput([passReview])).action).toBe("wait-pending");
    expect(nativeQueueNotice("sweep", null, {})).toBe("native-queue");
    expect(nativeQueueNotice("pr", 9180, {})).toBe("native-queue");
  });

  it("PASS enables native Merge when ready; no-PASS disables stale request (#9196 planted)", () => {
    // Regression: custom enqueue retired to a notice/no-op and
    // nothing enabled native auto-merge, so PASS+green #9196 sat
    // open auto_merge null, empty queue, enroll jobs green.
    const policy = config.enrollment.nativeAutoMerge;
    expect(policy.enableOnPass).toBe(true);
    expect(policy.disableOnNoPass).toBe(true);
    const pass = { action: "add-label" };
    const noPass = { action: "strip-label" };
    const idle = { isDraft: false, isInMergeQueue: false, autoMergeRequest: null };
    expect(nativeAutoMergeAction(pass, idle, policy)).toBe("enable");
    expect(nativeAutoMergeAction(pass, { ...idle, isDraft: true }, policy)).toBe("none");
    expect(nativeAutoMergeAction(pass, { ...idle, isInMergeQueue: true }, policy)).toBe("none");
    expect(
      nativeAutoMergeAction(pass, { ...idle, autoMergeRequest: { mergeMethod: "SQUASH" } }, policy),
    ).toBe("none");
    expect(
      nativeAutoMergeAction(pass, idle, { enableOnPass: false, disableOnNoPass: false }),
    ).toBe("none");
    expect(
      nativeAutoMergeAction(noPass, { ...idle, autoMergeRequest: { mergeMethod: "SQUASH" } }, policy),
    ).toBe("disable");
    expect(nativeAutoMergeAction(noPass, idle, policy)).toBe("none");
    expect(ENABLE_NATIVE_AUTO_MERGE_MUTATION).toContain("enablePullRequestAutoMerge");
    // Planted regression run 53208660884: MergePullRequestMethod is not a
    // defined GraphQL input type; correct type is PullRequestMergeMethod.
    expect(ENABLE_NATIVE_AUTO_MERGE_MUTATION).toContain("$method: PullRequestMergeMethod!");
    expect(ENABLE_NATIVE_AUTO_MERGE_MUTATION).not.toContain("MergePullRequestMethod");
    expect(ENABLE_NATIVE_AUTO_MERGE_MUTATION).not.toContain("enqueuePullRequest");
    expect(DISABLE_NATIVE_AUTO_MERGE_MUTATION).toContain("disablePullRequestAutoMerge");
    expect(decisionSummaryLine(9196, { action: "enable-native-auto-merge" })).toContain(
      "**enable-native-auto-merge**",
    );
  });

  it("enqueue in-progress rejection is retryable in-job", () => {
    expect(isRetryableEnqueueError("UNPROCESSABLE required check is in progress")).toBe(true);
    expect(isRetryableEnqueueError("FORBIDDEN")).toBe(false);
  });

  it("gh failure names coded GraphQL error from stderr, never exit-1 only (#9150)", () => {
    const e = Object.assign(new Error("Command failed: gh api graphql"), {
      stderr: "GraphQL: Resource not accessible by integration (enablePullRequestAutoMerge)",
      stdout: "",
    });
    expect(formatGhError(e)).toContain("Resource not accessible by integration");
  });

  it("workflow is generated from declaration, thin caller, no duplicated shell logic", () => {
    expect(workflow).toBe(generateAutoMergeWorkflow(config));
    expect(workflow).not.toContain("continue-on-error");
    expect(workflow).not.toContain("|| github.token");
    expect(workflow).toContain("steps.app-token.outputs.app-slug");
    expect(workflow).toContain("steps.app-token.outputs.installation-id");
    expect(workflow).toContain("scripts/ci/enrollment/queue.mjs");
    expect(workflow).not.toContain("head_age");
    expect(workflow).not.toContain("900");
  });

  it("bootstrap fetch is atomic raw content, never base64 concatenation (#8619)", () => {
    // Regression: fetch() piped a failing default-branch contents call into
    // base64, then appended the fallback — corrupting enrollment.mjs
    // (base64 invalid input, GraphQL $id parse error). Raw media type +
    // capture-then-print makes fallback atomic: exactly one source wins.
    expect(workflow).not.toContain("base64");
    expect(workflow).toContain("application/vnd.github.raw+json");
  });

  it("bootstrap fetches one version-matched mechanism, never mixed refs (#8619)", () => {
    // Regression: fetch() tried default branch first and fell back to the PR
    // head per file, so config/verdict came from main while enrollment.mjs
    // came from the PR — mixed versions, GraphQL $id parse error persisted.
    // Declared policy: same-repo pull_request (job-gated) fetches the head
    // SHA the workflow itself came from; workflow_run/check_run/dispatch
    // fetch the default branch their workflow came from. One ref, all files.
    expect(config.enrollment.bootstrap).toEqual({
      pullRequestSameRepo: "head-sha",
      workflowRun: "default-branch",
      checkRun: "default-branch",
      workflowDispatch: "default-branch",
    });
    expect(workflow).toContain(
      "MECHANISM_REF: \${{ github.event_name == 'pull_request' && github.event.pull_request.head.sha || '' }}",
    );
    expect(workflow).toContain("?ref=$MECHANISM_REF");
    expect(workflow).not.toContain("FALLBACK_REF");
  });

  it("graphql variables are string fields, never typed conversion", () => {
    const args = buildGraphqlArgs("query($id: ID!) { node(id: $id) { id } }", {
      id: "PR_kwDOexample",
    });
    expect(args).toContain("-f");
    expect(args).toContain("id=PR_kwDOexample");
    expect(args).not.toContain("-F");
  });

  it("state query is brace-balanced and $id survives argv verbatim (#8619)", () => {
    // Regression: state query was missing one closing brace, so GraphQL
    // failed "Expected NAME, actual: (none)" at end of query. gh is invoked
    // via execFileSync argv (no shell), so $id must reach gh unexpanded.
    const opens = (QUERY.match(/\\{/g) ?? []).length;
    const closes = (QUERY.match(/\\}/g) ?? []).length;
    expect(closes).toBe(opens);
    const args = buildGraphqlArgs(QUERY, { id: "PR_kwDOexample" });
    expect(args).toContain(\`query=\${QUERY}\`);
    expect(args.join(" ")).toContain("query($id: ID!)");
    expect(args.join(" ")).toContain("node(id: $id)");
    expect(args).not.toContain("-F");
  });
});

// Generation: delivery-state contract retired equivalent manual test tests/pr_delivery_state_5569.test.ts archived same PR, titles preserved, manual census shrinks
describe("Issue #5569 — PR delivery state", () => {
  it("flags a SQUASH auto-merge request as dead when the config method is REBASE", () => {
    // The payload \`gh pr view 5531 --json autoMergeRequest\` returned after the
    // CLI call, with mergeStateStatus BLOCKED while the checks ran. The
    // expected method is the config value (#7712), passed explicitly.
    const state = classifyDeliveryState(
      {
        number: 5531,
        state: "OPEN",
        isDraft: false,
        mergeStateStatus: "BLOCKED",
        checksGreen: false,
        autoMergeRequest: { mergeMethod: "SQUASH" },
      },
      { expectedMethod: "REBASE" },
    );
    expect(state).toBe(DELIVERY_STATES.DEAD_AUTO_MERGE);
    const advice = deliveryAdvice(state, 5531, { expectedMethod: "REBASE" });
    expect(advice).toContain("enqueuePullRequest");
    expect(advice).toContain("allowedMergeMethods");
    expect(deliveryExitCode(state)).toBe(1);
  });

  it("parameterizes the dead check by the expected method (#7712)", () => {
    const base = {
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "CLEAN",
      isInMergeQueue: false,
      checksGreen: true,
    };
    // A SQUASH request is live when the config method is SQUASH...
    expect(
      classifyDeliveryState(
        { ...base, autoMergeRequest: { mergeMethod: "SQUASH" } },
        { expectedMethod: "SQUASH" },
      ),
    ).toBe(DELIVERY_STATES.NOT_QUEUED);
    // ...and a REBASE request is dead under a SQUASH config.
    const dead = classifyDeliveryState(
      { ...base, autoMergeRequest: { mergeMethod: "REBASE" } },
      { expectedMethod: "SQUASH" },
    );
    expect(dead).toBe(DELIVERY_STATES.DEAD_AUTO_MERGE);
    expect(deliveryAdvice(dead, 7, { expectedMethod: "SQUASH" })).toContain("allowedMergeMethods");
    // The bare-string form resolves the same way, and omitting the
    // argument keeps the shipped default.
    expect(
      classifyDeliveryState({ ...base, autoMergeRequest: { mergeMethod: "REBASE" } }, "SQUASH"),
    ).toBe(DELIVERY_STATES.DEAD_AUTO_MERGE);
    expect(DEFAULT_MERGE_METHOD).toBe("SQUASH");
    expect(
      classifyDeliveryState({
        ...base,
        autoMergeRequest: { mergeMethod: "SQUASH" },
      }),
    ).toBe(DELIVERY_STATES.NOT_QUEUED);
    // REBASE also live by default (allowed), MERGE dead.
    expect(classifyDeliveryState({ ...base, autoMergeRequest: { mergeMethod: "REBASE" } })).toBe(
      DELIVERY_STATES.NOT_QUEUED,
    );
    expect(classifyDeliveryState({ ...base, autoMergeRequest: { mergeMethod: "MERGE" } })).toBe(
      DELIVERY_STATES.DEAD_AUTO_MERGE,
    );
  });

  it("ships merge method config SQUASH default, REBASE allowed (#7712)", () => {
    const config = JSON.parse(readFileSync("config/ci/enrollment.json", "utf8"));
    expect(config.mergeMethod).toBe(DEFAULT_MERGE_METHOD);
    expect(config.deadMethodHandling).toBe("disable-and-enroll");
    expect(config.branchUpdateMode).toBe("queue");
    expect(config.allowedMergeMethods).toEqual(["SQUASH", "REBASE"]);
    expect(config.conflictLabelMode).toBe("confirmed");
    expect(config.squashMessage).toBe("title-and-body");
  });

  it("treats a queued PR as queued even when it reads BEHIND", () => {
    // #5536 answered "already in the queue" while \`gh pr view\` said BEHIND.
    const state = classifyDeliveryState({
      number: 5536,
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "BEHIND",
      isInMergeQueue: true,
      checksGreen: true,
    });
    expect(state).toBe(DELIVERY_STATES.QUEUED);
    expect(deliveryAdvice(state, 5536)).toContain("do not push");
    expect(deliveryExitCode(state)).toBe(0);
  });

  it("says a green, unqueued PR needs the explicit enqueue", () => {
    const state = classifyDeliveryState({
      number: 5531,
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "BEHIND",
      isInMergeQueue: false,
      checksGreen: true,
      autoMergeRequest: null,
    });
    expect(state).toBe(DELIVERY_STATES.NOT_QUEUED);
    expect(deliveryAdvice(state, 5531)).toContain("enqueuePullRequest");
  });

  it("keeps a draft out of the queue path", () => {
    const state = classifyDeliveryState({
      state: "OPEN",
      isDraft: true,
      mergeStateStatus: "CLEAN",
      isInMergeQueue: false,
    });
    expect(state).toBe(DELIVERY_STATES.DRAFT);
    expect(deliveryAdvice(state)).toContain("never enrolled");
  });

  it("reports red before suggesting an enqueue", () => {
    const state = classifyDeliveryState({
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "BLOCKED",
      isInMergeQueue: false,
      checksGreen: false,
    });
    expect(state).toBe(DELIVERY_STATES.RED);
    expect(deliveryExitCode(state)).toBe(1);
  });

  it("is quiet for a merged or closed PR", () => {
    const state = classifyDeliveryState({ state: "MERGED" });
    expect(state).toBe(DELIVERY_STATES.CLOSED);
    expect(deliveryExitCode(state)).toBe(0);
  });

  it("accepts the GraphQL wrapper shape", async () => {
    // The CLI unwraps \`.data.repository.pullRequest\`; the classifier itself is
    // shape-agnostic, so this pins the documented payload keys only.
    const pr = {
      number: 1,
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "UNKNOWN",
      isInMergeQueue: false,
      checksGreen: true,
      autoMergeRequest: { mergeMethod: "REBASE" },
    };
    // A request matching the config method is not dead.
    expect(classifyDeliveryState(pr, { expectedMethod: "REBASE" })).toBe(
      DELIVERY_STATES.NOT_QUEUED,
    );
  });

  it("pins the §11 queue-entry instruction in the delivery doc", () => {
    const doc = readFileSync("docs/agents/gitops.md", "utf8");
    expect(doc).toContain("Merge when ready");
    expect(doc).toContain("queue-enqueue.deprecated.mjs");
    expect(doc).toContain("scripts/ci/enrollment/delivery-state-cli.mjs");
  });
});

// Generation: generated required-checks contract retired equivalent manual test tests/required_check_names_pin_7096.test.ts archived same PR, titles preserved, no new manual pin/census
const ci = readFileSync(new URL("../../../../.github/workflows/ci.yml", import.meta.url), "utf-8");
const policyGate = readFileSync(
  new URL("../../../../.github/workflows/policy-gate.yml", import.meta.url),
  "utf-8",
);
const gitleaks = readFileSync(
  new URL("../../../../.github/workflows/gitleaks.yml", import.meta.url),
  "utf-8",
);
const codeql = readFileSync(
  new URL("../../../../.github/workflows/codeql.yml", import.meta.url),
  "utf-8",
);
const supraopsQa = readFileSync(
  new URL("../../../../.github/workflows/supraops-qa.yml", import.meta.url),
  "utf-8",
);
const enrollmentConfig = JSON.parse(
  readFileSync(new URL("../../../../config/ci/enrollment.json", import.meta.url), "utf-8"),
) as { requiredChecks?: string[]; gatingWorkflows?: string[] };
const envConfig = JSON.parse(
  readFileSync(new URL("../../../../src/config/environment.config.json", import.meta.url), "utf-8"),
) as { environment?: string };

const REQUIRED = [
__REQUIRED__
] as const;

describe("required-check names pin (#7096, ruleset 25543527)", () => {
  it("keeps the CI aggregator name exactly 'Test & Build (Node 22) [PROD]'", () => {
    expect(ci).toContain("name: Test & Build (Node 22) [PROD]");
  });

  it("keeps the CI load-environment job name exactly 'Load Active Environment'", () => {
    expect(ci).toContain("name: Load Active Environment");
  });

  it("keeps the Policy Gate job name exactly 'Policy Gate'", () => {
    expect(policyGate).toContain("name: Policy Gate");
  });

  it("keeps the Gitleaks job name exactly 'Gitleaks secret scan'", () => {
    expect(gitleaks).toContain("name: Gitleaks secret scan");
  });

  it("keeps the CodeQL job name exactly 'Analyze (javascript-typescript)'", () => {
    expect(codeql).toContain("name: Analyze (javascript-typescript)");
  });

  it("does not derive the required CI check name from the environment config", () => {
    // The name must be a literal "[PROD]", never an interpolation of the
    // config's environment — a config flip must not rename the check.
    expect(ci).not.toMatch(/name:\\s*Test & Build \\(Node 22\\) \\[\\$\\{\\{[^}]*target_env[^}]*\\}\\}/);
    expect(ci).not.toMatch(/name:\\s*Test & Build \\(Node 22\\) \\[\\$\\{\\{[^}]*environment[^}]*\\}\\}/);
  });

  it("fails loudly if the config environment no longer matches the pinned name", () => {
    // The pinned name embeds PROD. If the config's environment flips, the
    // owner must re-check the required-check list (gitops §19.5) — this
    // assertion is the tripwire that forces that re-check.
    expect(envConfig.environment).toBe("PROD");
  });

  it("keeps the SupraOps QA job name exactly 'SupraOps QA'", () => {
    expect(supraopsQa).toContain("name: SupraOps QA");
  });

  it("keeps the Fast gates job name exactly 'Fast gates (typecheck + build)'", () => {
    expect(ci).toContain("name: Fast gates (typecheck + build)");
  });

  it("enrollment config requires and gates on SupraOps QA", () => {
    expect(enrollmentConfig.requiredChecks).toEqual([...REQUIRED]);
    expect(enrollmentConfig.requiredChecks).toContain("SupraOps QA");
  });

  it("names exactly the required checks in enrollment config", () => {
    expect(REQUIRED.length).toBe(enrollmentConfig.requiredChecks?.length);
    for (const name of REQUIRED) {
      expect(name.length).toBeGreaterThan(0);
    }
  });
});
describe("pin catalogue (migrated from manual tests/pin_catalogue.test.ts)", () => {
  const registry = JSON.parse(
    readFileSync(new URL("../../../../config/pin-registry.json", import.meta.url), "utf-8"),
  );
  it("registers every scattered pin/census suite exactly once", () => {
    const onDisk = readdirSync(new URL("../../../../tests", import.meta.url))
      .filter((f) => /(pin|census).*\.test\.ts$/.test(f))
      .map((f) => "tests/" + f)
      .sort();
    const registered = registry.entries.map((e) => e.test).filter((t) => t.split("/").length === 2).sort();
    expect(registered).toEqual(onDisk);
    expect(new Set(registered).size).toBe(registered.length);
  });
  it("every entry exists and declares changed-path triggers", () => {
    for (const e of registry.entries) {
      expect(existsSync(new URL("../../../../" + e.test, import.meta.url)), e.test).toBe(true);
      expect(Array.isArray(e.triggers), e.test).toBe(true);
    }
  });
});
// Generation: preserved contract retired equivalent manual test tests/issue_7217_supratik_options_stores.test.ts archived same PR, titles preserved, manual census shrinks
describe("issue #7217 — SupraTik options-discovery D1 store move", () => {
  it("fails closed at point of use instead of selecting a DO fallback", async () => {
    const { buildOptionsDiscoveryPorts } = await import("../../../../src/data/createOptionsDiscoveryPorts");
    const ports = await buildOptionsDiscoveryPorts({}, { sql: {} as never });
    await expect(ports.scanRuns.list({})).rejects.toThrow(/no DO fallback/);
    await expect(ports.discoveryRuns.list({})).rejects.toThrow(/no DO fallback/);
    await expect(ports.discoverySetupRuns.list()).rejects.toThrow(/no DO fallback/);
    await expect(ports.discoveryAlerts.list("scope")).rejects.toThrow(/no DO fallback/);
    await expect(ports.feedSnapshots.latest("u", "AAPL")).rejects.toThrow(/no DO fallback/);
  });
  it("the three options-discovery trigger routes are no longer delegated", async () => {
    const { isDelegatedScheduleExecutionPath } = await import("../../../../src/supra/supratik/doors/schedulesHandler");
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-options-analysis")).toBe(false);
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-discovery")).toBe(false);
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-iv-collection")).toBe(false);
  });
});
`;

const header = [
  "// @generated by scripts/ci/enrollment/generate-enrollment-automation-test.ts",
  "",
  "",
].join("\n");

if (!process.argv.includes("--check"))
  writeFileSync(
    join(
      root,
      "tests/supra/supraops/component/enrollment-automation.generated.contract.small.i2.test.ts",
    ),
    header + body.replace("__REQUIRED__", requiredLiteral),
  );

// --check: fail on drift between generated output and committed file.
if (process.argv.includes("--check")) {
  const outPath = join(
    root,
    "tests/supra/supraops/component/enrollment-automation.generated.contract.small.i2.test.ts",
  );
  const expected = header + body.replace("__REQUIRED__", requiredLiteral);
  const actual = readFileSync(outPath, "utf-8");
  if (actual !== expected) {
    console.error(
      "enrollment-automation.generated.contract.small.i2.test.ts is stale; run node scripts/ci/enrollment/generate-enrollment-automation-test.ts",
    );
    process.exit(1);
  }
}
