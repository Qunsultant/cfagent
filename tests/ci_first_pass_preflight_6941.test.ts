import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatVitestSummary } from "../scripts/ci/summarize-vitest.mjs";

const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
const preflight = readFileSync(new URL("../scripts/ci/preflight.mjs", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  scripts: Record<string, string>;
};
const qualityGates = JSON.parse(
  readFileSync(new URL("../config/quality-gates.json", import.meta.url), "utf8"),
) as {
  coverageShardCount: number;
  vitestFailureSummaryMaxTests: number;
  vitestFailureSummaryMaxMessageChars: number;
};
const summaryLimits = {
  maxFailures: qualityGates.vitestFailureSummaryMaxTests,
  maxMessageLength: qualityGates.vitestFailureSummaryMaxMessageChars,
};

describe("first-pass CI preflight and diagnostics (#6941)", () => {
  it("provides one local command that runs the configured fast gates and every CI shard once", () => {
    expect(packageJson.scripts.preflight).toBe("node scripts/ci/preflight.mjs");
    expect(preflight).toContain('"scripts/lint-changed.mjs"');
    expect(preflight).toContain('"scripts/ci/policy_gate.py"');
    expect(preflight).toContain("readPullRequest(prNumber)");
    expect(preflight).toContain('"scripts/ci/validate-quarantine.mjs"');
    expect(preflight).toContain("config.coverageShardCount");
    expect(preflight).toContain("--shard=${shard}/${config.coverageShardCount}");
    expect(preflight).toContain("Preflight requires Node");
    expect(preflight).toContain("no automatic retries");
  });

  it("runs only what CI does not: deploy dry-run and startup measurement live in CI, not local preflight (#7198)", () => {
    // Removed from local preflight (#7198): CI's fast-gates job already proves
    // the deployable Worker bundle and enforces the startup size budget on the
    // same PR head, so the local copies are pure duplication.
    expect(preflight).not.toContain("measure-startup");
    expect(preflight).not.toContain("--dry-run");
    expect(preflight).not.toContain('"run", "deploy"');
    // The kept local gates are still present: the author's pre-PR verification.
    expect(preflight).toContain('npm(["run", "typecheck"])');
    expect(preflight).toContain('npm(["run", "test:pins"])');
    expect(preflight).toContain('npm(["run", "build"])');
    expect(preflight).toContain("aggregate-coverage.mjs");
    // CI still enforces both removed checks — the budget check is not a
    // duplicate to delete, it stays exactly where it is.
    expect(ci).toContain("npx wrangler deploy --dry-run --outdir /tmp/wrangler-dry-run");
    expect(ci).toContain("node scripts/measure-startup.mjs --out startup-measurement.json");
  });

  it("publishes actionable failing test names and bounded error details", () => {
    const report = {
      success: false,
      numPassedTests: 2,
      numFailedTests: 1,
      testResults: [{
        name: "tests/example.test.ts",
        status: "failed",
        assertionResults: [{
          status: "failed",
          fullName: "suite rejects an invalid result",
          failureMessages: ["Expected value to be valid"],
        }],
      }],
    };
    const summary = formatVitestSummary(report, "Tests PR shard 2/4", summaryLimits);
    expect(summary).toContain("Result: **failed** — 2 passed, 1 failed.");
    expect(summary).toContain("suite rejects an invalid result");
    expect(summary).toContain("Expected value to be valid");
  });

  it("limits the displayed failures while directing readers to the full report", () => {
    const report = {
      success: false,
      numPassedTests: 0,
      numFailedTests: 2,
      testResults: [{
        name: "tests/example.test.ts",
        status: "failed",
        assertionResults: [
          { status: "failed", fullName: "first failure", failureMessages: [] },
          { status: "failed", fullName: "second failure", failureMessages: [] },
        ],
      }],
    };
    const summary = formatVitestSummary(report, "Vitest shard", {
      maxFailures: 1,
      maxMessageLength: 100,
    });
    expect(summary).toContain("first failure");
    expect(summary).not.toContain("second failure");
    expect(summary).toContain("Showing 1 of 2 failed tests");
  });

  it("does not run coverage aggregation when its associated tests did not pass", () => {
    expect(ci).toContain("needs.fast-gates.result == 'success'");
    expect(ci).toContain("needs.test-shard-pr.result == 'success'");
    expect(ci).toContain("needs.test-shard-mq.result == 'success'");
    expect(ci).toContain("Coverage aggregation was skipped because a fast gate or test shard failed");
    expect(ci).toContain("--reporter=json --outputFile.json=vitest-results.json");
    expect(ci).toContain("Upload Vitest result report");
  });
});
