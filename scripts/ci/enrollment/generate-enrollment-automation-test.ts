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

const body = `import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script module has no types
import {
  buildGraphqlArgs,
  stateQuery,
  enrollDecision,
  isRetryableEnqueueError,
  nextPendingAction,
  // @ts-expect-error script module has no types
} from "../../../../scripts/ci/enrollment/queue.mjs";
// @ts-expect-error script module has no types
import { generateAutoMergeWorkflow } from "../../../../scripts/ci/enrollment/generate.mjs";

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

  it("enqueue in-progress rejection is retryable in-job", () => {
    expect(isRetryableEnqueueError("UNPROCESSABLE required check is in progress")).toBe(true);
    expect(isRetryableEnqueueError("FORBIDDEN")).toBe(false);
  });

  it("workflow is generated from declaration, thin caller, no duplicated shell logic", () => {
    expect(workflow).toBe(generateAutoMergeWorkflow(config));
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
