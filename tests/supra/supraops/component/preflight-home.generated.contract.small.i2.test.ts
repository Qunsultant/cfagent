// Generation: generated preflight-home contract retired equivalent manual test tests/ci_first_pass_preflight_6941.test.ts deleted same PR, no new manual pin/census
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error script module has no types
import { formatVitestSummary } from "../../../../scripts/supraops/operate/summarize-vitest.mjs";
// @ts-expect-error script module has no types
import {
  analyze,
  catalogUnionCheck,
  migrationRegistryCheck,
  migrationVersions,
} from "../../../../scripts/supraops/deliver/pr-preflight.mjs";
// @ts-expect-error script module has no types
import {
  loadSteps,
  missingSkipInputs,
  parseValues,
  runSteps,
  substituteCommand,
} from "../../../../scripts/supraops/verify/full-verification.mjs";
// @ts-expect-error script module has no types
import {
  discoverJourneys,
  dryRunPlan,
} from "../../../../scripts/supraops/release/deploy/live-proof.mjs";

const ci = readFileSync(
  new URL("../../../../.github/workflows/ci.yml", import.meta.url),
  "utf8",
);
const preflight = readFileSync(
  new URL("../../../../scripts/supraops/deliver/preflight.mjs", import.meta.url),
  "utf8",
);
const packageJson = JSON.parse(
  readFileSync(new URL("../../../../package.json", import.meta.url), "utf8"),
) as {
  scripts: Record<string, string>;
};
const qualityGates = JSON.parse(
  readFileSync(
    new URL("../../../../config/quality-gates.json", import.meta.url),
    "utf8",
  ),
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
    expect(packageJson.scripts.preflight).toBe("node scripts/supraops/deliver/preflight.mjs");
    expect(preflight).toContain('"scripts/supraops/build/lint-changed.mjs"');
    expect(preflight).toContain('"scripts/supraops/verify/policy_gate.py"');
    expect(preflight).toContain("readPullRequest(prNumber)");
    expect(preflight).toContain('"scripts/supraops/verify/validate-quarantine.mjs"');
    expect(preflight).toContain("config.coverageShardCount");
    expect(preflight).toContain(
      "--shard=${shard}/${config.coverageShardCount}",
    );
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
    expect(ci).toContain(
      "npx wrangler deploy --dry-run --outdir /tmp/wrangler-dry-run",
    );
    expect(ci).toContain(
      "node scripts/metrics/measure-startup.mjs --out startup-measurement.json",
    );
  });

  it("publishes actionable failing test names and bounded error details", () => {
    const report = {
      success: false,
      numPassedTests: 2,
      numFailedTests: 1,
      testResults: [
        {
          name: "tests/example.test.ts",
          status: "failed",
          assertionResults: [
            {
              status: "failed",
              fullName: "suite rejects an invalid result",
              failureMessages: ["Expected value to be valid"],
            },
          ],
        },
      ],
    };
    const summary = formatVitestSummary(
      report,
      "Tests PR shard 2/4",
      summaryLimits,
    );
    expect(summary).toContain("Result: **failed** — 2 passed, 1 failed.");
    expect(summary).toContain("suite rejects an invalid result");
    expect(summary).toContain("Expected value to be valid");
  });

  it("limits the displayed failures while directing readers to the full report", () => {
    const report = {
      success: false,
      numPassedTests: 0,
      numFailedTests: 2,
      testResults: [
        {
          name: "tests/example.test.ts",
          status: "failed",
          assertionResults: [
            {
              status: "failed",
              fullName: "first failure",
              failureMessages: [],
            },
            {
              status: "failed",
              fullName: "second failure",
              failureMessages: [],
            },
          ],
        },
      ],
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
    expect(ci).toContain("needs.fast-gates.result");
    // #8168: coverage disabled with the commented-out shard jobs.
    expect(ci).toContain("if: false");
    expect(ci).toContain(
      "--reporter=json --outputFile.json=vitest-results.json",
    );
    expect(ci).toContain("Upload Vitest result report");
  });
});

describe("one preflight home in CI (CPO #8827 home, COO differential)", () => {
  it("config declares body pass-through substitution and named CI skip", () => {
    const steps = loadSteps(new URL("../../../..", import.meta.url).pathname);
    const step = steps.find((s: { id: string }) => s.id === "pr-preflight");
    expect(step.command).toContain("{bodyFile}");
    expect(step.skipIfMissing).toEqual(["bodyFile"]);
    expect(missingSkipInputs(step, {})).toEqual(["bodyFile"]);
    expect(missingSkipInputs(step, { bodyFile: "pr-body.md" })).toEqual([]);
    expect(
      substituteCommand(step.command, {
        bodyFile: "pr-body.md",
        title: "T",
        labels: "lane:coo-spr9,auto-merge",
      }),
    ).toEqual([
      "node",
      "scripts/supraops/deliver/pr-preflight.mjs",
      "--base",
      "origin/main",
      "--head",
      "HEAD",
      "--body-file",
      "pr-body.md",
      "--title",
      "T",
      "--labels",
      "lane:coo-spr9,auto-merge",
    ]);
    expect(
      parseValues([
        "--body-file",
        "b.md",
        "--title",
        "T",
        "--labels",
        "lane:x",
      ]),
    ).toEqual({
      bodyFile: "b.md",
      title: "T",
      labels: "lane:x",
    });
  });

  it("CI mode without a body file named-skips pr-preflight, never false-fails", () => {
    const steps = loadSteps(new URL("../../../..", import.meta.url).pathname);
    const ran: string[] = [];
    const result = runSteps(steps, {
      only: ["pr-preflight"],
      exec: (cmd: string) => {
        ran.push(cmd);
        return { status: 0, stdout: "", stderr: "" };
      },
    });
    expect(result.verdict).toBe("pass");
    expect(result.skipped).toEqual([
      { id: "pr-preflight", missing: ["bodyFile"] },
    ]);
    expect(ran).toEqual([]);
  });

  it("failed step surfaces output detail and config maxBuffer (#8964 journeys-docker)", () => {
    const logs: string[] = [];
    let seenMaxBuffer: number | undefined;
    const result = runSteps(
      [
        {
          id: "journeys-docker",
          command: ["bash", "-c", "x"],
          required: true,
          fix: "fix it",
        },
      ],
      {
        output: { maxBufferBytes: 67108864, failureTailChars: 8000 },
        log: (line: string) => logs.push(line),
        exec: (_cmd: string, _args: string[], opts: { maxBuffer?: number }) => {
          seenMaxBuffer = opts.maxBuffer;
          return {
            status: 1,
            stdout: "docker health failed",
            stderr: "scanned=0",
          };
        },
      },
    );
    expect(seenMaxBuffer).toBe(67108864);
    expect(result.verdict).toBe("fail");
    expect(logs.join("\n")).toContain(
      "FULL_VERIFICATION_DETAIL journeys-docker",
    );
    expect(logs.join("\n")).toContain("docker health failed");
    expect(logs.join("\n")).toContain("scanned=0");
  });

  it("merge-tree conflict is predicted with a fix, clean merge passes that check", () => {
    const conflict = analyze({
      body: "",
      labels: [],
      entries: [],
      mergeTree: { ok: false, conflicts: ["src/a.ts"] },
    });
    expect(
      conflict.failures.some(
        (f: { check: string }) => f.check === "merge-tree",
      ),
    ).toBe(true);
    const clean = analyze({
      body: "",
      labels: [],
      entries: [],
      mergeTree: { ok: true, conflicts: [] },
    });
    expect(
      clean.failures.some((f: { check: string }) => f.check === "merge-tree"),
    ).toBe(false);
  });

  it("outcome-catalog union names lost codes and a stale pin, only when touched", () => {
    expect(catalogUnionCheck(["A", "B"], ["A", "C"])).toEqual({
      baseCount: 2,
      headCount: 2,
      lost: ["B"],
    });
    const lost = analyze({
      body: "",
      labels: [],
      entries: [],
      catalog: {
        touched: true,
        lost: ["B"],
        baseCount: 2,
        headCount: 2,
        pin: 3,
        pinTouched: true,
      },
    });
    expect(
      lost.failures.filter(
        (f: { check: string }) => f.check === "catalog-union",
      ),
    ).toHaveLength(2);
    const untouched = analyze({
      body: "",
      labels: [],
      entries: [],
      catalog: {
        touched: false,
        lost: ["B"],
        baseCount: 2,
        headCount: 1,
        pin: null,
        pinTouched: false,
      },
    });
    expect(
      untouched.failures.some(
        (f: { check: string }) => f.check === "catalog-union",
      ),
    ).toBe(false);
  });

  it("migration registry names duplicates and lost versions from ALL_MIGRATIONS only", () => {
    const content =
      "export const ALL_MIGRATIONS = [MIGRATION_0001_A, MIGRATION_0002_B, MIGRATION_0002_C]; // MIGRATION_9999 comment";
    expect(migrationVersions(content)).toEqual(["0001", "0002", "0002"]);
    expect(
      migrationRegistryCheck(
        ["0001", "0002", "0003"],
        ["0001", "0002", "0002"],
      ),
    ).toEqual({
      baseCount: 3,
      headCount: 3,
      dups: ["0002"],
      lost: ["0003"],
    });
    const bad = analyze({
      body: "",
      labels: [],
      entries: [],
      migration: {
        touched: true,
        dups: ["0002"],
        lost: ["0003"],
        baseCount: 3,
        headCount: 3,
      },
    });
    expect(
      bad.failures.some(
        (f: { check: string }) => f.check === "migration-registry",
      ),
    ).toBe(true);
  });

  it("journeys dry-run discovers specs from the repo and fails closed on unknown suites", () => {
    const root = new URL("../../../..", import.meta.url).pathname;
    const { journeys, failures } = discoverJourneys(root);
    expect(failures).toEqual([]);
    expect(journeys.length).toBeGreaterThan(0);
    expect(
      journeys.every(
        (j: { file: string }) =>
          j.file.startsWith("e2e/") && j.file.endsWith(".spec.ts"),
      ),
    ).toBe(true);
    expect(dryRunPlan({ suites: ["journeys"], root }).ok).toBe(true);
    expect(dryRunPlan({ suites: ["bogus"], root }).ok).toBe(false);
    expect(dryRunPlan({ suites: [], root }).ok).toBe(false);
  });
});
