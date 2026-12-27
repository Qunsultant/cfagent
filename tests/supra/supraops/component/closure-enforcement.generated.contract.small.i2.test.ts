/**
 * Generated mirrored contract (#8921): mechanical closure enforcement
 * (one verdict core, externalized enforcement policy, hourly sweep,
 * no label bypass) plus the CICD optimization assertions retired from
 * flat manual tests/cicd_optimizations_6941.test.ts with every title
 * and assertion preserved; manual census -1, no new manual pin/census.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const ci = read(".github/workflows/ci.yml");
const deploy = read(".github/workflows/deploy.yml");
const selfHeal = read(".github/workflows/watchdog.yml");
const watchdogs = JSON.parse(read("config/ci/watchdog.json")) as {
  targets: Array<{ id: string; cadenceMinutes: number; command?: string }>;
};
const rollout = JSON.parse(read("config/deployment-rollout.json")) as {
  _comment: string;
  enabled: boolean;
  canaryPercent: number;
  canaryObservationSeconds: number;
};

function workflowSection(source: string, start: string, end: string): string {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  expect(first).toBeGreaterThan(-1);
  expect(last).toBeGreaterThan(first);
  return source.slice(first, last);
}

describe("CICD optimization #6941", () => {
  it("pins every GitHub Action to a full commit SHA", () => {
    const workflows = readdirSync(".github/workflows").filter((file) =>
      file.endsWith(".yml"),
    );
    for (const file of workflows) {
      for (const line of read(`.github/workflows/${file}`).split("\n")) {
        const uses = line.match(/^\s*uses:\s*(\S+)/)?.[1];
        if (!uses || uses.startsWith("./")) continue;
        expect(uses, `${file}: ${line.trim()}`).toMatch(/@[0-9a-f]{40}$/);
      }
    }
  });

  it("defaults CI, deployment and self-heal workflow permissions to deny", () => {
    for (const workflow of [ci, deploy, selfHeal]) {
      expect(workflow).toMatch(/^permissions: \{\}$/m);
    }
    expect(selfHeal).toContain("timeout-minutes: 10");
    expect(selfHeal).not.toContain("contents: write");
    // #7712: the dependency audit is a watchdog command target — the weekly
    // cadence and the audit command live in config/ci/watchdog.json, and the
    // watchdog's */15 tick evaluates the cadence against timestamps.
    const audit = watchdogs.targets.find((t) => t.id === "dependency-audit");
    expect(audit?.command).toBe("npm audit --audit-level=high");
    expect(audit?.cadenceMinutes).toBe(10080);
    expect(selfHeal).toContain('cron: "*/15 * * * *"');
    expect(ci).toContain("actions/dependency-review-action@");
    expect(read(".github/dependabot.yml")).toContain("npm-major-updates:");
    expect(read(".github/dependabot.yml")).toContain(
      "npm-minor-patch-updates:",
    );
  });

  it("uses configured Node versions and keeps the existing required check name static", () => {
    expect(
      ci.match(/node-version-file: \.nvmrc/g)?.length,
    ).toBeGreaterThanOrEqual(3);
    expect(
      deploy.match(/node-version-file: \.nvmrc/g)?.length,
    ).toBeGreaterThanOrEqual(2);
    expect(ci).toContain("name: Test & Build (Node 22) [PROD]");
    expect(ci).not.toContain(
      "name: Test & Build (Node 22) [${{ needs.load-environment.outputs.target_env }}]",
    );
  });

  it("only deploys the latest successful main push from this repository", () => {
    // Owner 2026-12-23: deployment disabled, Docker only; nightly
    // release only after green FULL suite, hotfix manual from main.
    expect(deploy).toContain("deployment is NOT enabled anywhere");
    expect(deploy).toContain("workflow_run:");
    expect(deploy).toContain("branches: [main]");
    expect(deploy).toContain("cancel-in-progress: false");
  });

  it("keeps versioned canary rollout disabled until distinct URLs and metrics exist", () => {
    expect(rollout.enabled).toBe(false);
    expect(rollout).toMatchObject({
      canaryPercent: 10,
      canaryObservationSeconds: 900,
    });
    expect(rollout._comment).toContain("#7034");
    expect(deploy).not.toContain("versions upload");
    expect(deploy).not.toContain("versions deploy");
    expect(deploy).not.toContain("Observe canary");
  });
});

describe("mechanical closure enforcement #8921", () => {
  it("externalizes enforcement policy with no label bypass", () => {
    const policy = JSON.parse(read("config/ci/pr-closure.json"));
    expect(policy.enforcement.modes).toEqual(["door", "watchdog", "sweep"]);
    expect(policy.enforcement.fail_closed).toBe(true);
    expect(policy.enforcement.label_bypasses).toEqual([]);
    expect(policy.enforcement.blocked_label).toBe("unmerged-work-detected");
  });
  it("sweeps hourly through the watchdog target delegating to the verdict core, no standalone script", () => {
    const sweep = watchdogs.targets.find((t) => t.id === "closed-pr-sweep");
    expect(sweep?.cadenceMinutes).toBe(60);
    expect(selfHeal).toContain(
      "python3 -m watchdog --target-id closed-pr-sweep",
    );
    expect(read("scripts/ci/watchdog/targets/closed_pr.py")).toContain(
      "pr_closure.workflow_sweep",
    );
    expect(read("scripts/ci/watchdog/targets/closed_pr.py")).toContain(
      "run_sweep",
    );
    expect(selfHeal).not.toContain("closed_pr_sweep.py");
  });
  it("binds proof marker to head and main", () => {
    expect(read("scripts/ci/pr_closure/proof_markdown.py")).toContain(
      "closure-proof-bound",
    );
    expect(read("scripts/ci/pr_closure/workflow_watchdog.py")).toContain(
      "evaluate_closure",
    );
    expect(read("scripts/ci/pr_closure/workflow_sweep.py")).toContain(
      "evaluate_closure",
    );
    expect(read("scripts/ci/pr_closure/workflow_close.py")).toContain(
      "strip_superseded_from_successor",
    );
    expect(read("scripts/ci/pr_closure/workflow_sweep.py")).toContain(
      "mislabelled_successors",
    );
  });
});
