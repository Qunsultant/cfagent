/**
 * Generated mirrored contract (#8758 slice 2): CI/CD optimizations,
 * retired from flat manual tests/cicd_optimizations_6941.test.ts with
 * titles preserved (deploy assertion updated to current main truth);
 * manual census -1.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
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
    const workflows = readdirSync(".github/workflows").filter((file) => file.endsWith(".yml"));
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
    expect(read(".github/dependabot.yml")).toContain("npm-minor-patch-updates:");
  });

  it("uses configured Node versions and keeps the existing required check name static", () => {
    expect(ci.match(/node-version-file: \.nvmrc/g)?.length).toBeGreaterThanOrEqual(3);
    expect(deploy.match(/node-version-file: \.nvmrc/g)?.length).toBeGreaterThanOrEqual(2);
    expect(ci).toContain("name: Test & Build (Node 22) [PROD]");
    expect(ci).not.toContain("name: Test & Build (Node 22) [${{ needs.load-environment.outputs.target_env }}]");
  });

  it("only releases after successful scheduled CI on main", () => {
    // Deploy triggers on the scheduled full CI suite completing on main
    // (workflow_run carries the exact tested head_sha); manual dispatch is
    // the hotfix exception from main only and never deploys.
    expect(deploy).toContain("workflow_run:");
    expect(deploy).toContain("branches: [main]");
    expect(deploy).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(deploy).toContain("github.event.workflow_run.event == 'schedule'");
    expect(deploy).toContain("github.event.workflow_run.head_branch == 'main'");
    expect(deploy).toContain("inputs.release_mode == 'hotfix'");
    expect(deploy).toContain("cancel-in-progress: false");
  });

  it("keeps versioned canary rollout disabled until distinct URLs and metrics exist", () => {
    expect(rollout.enabled).toBe(false);
    expect(rollout).toMatchObject({ canaryPercent: 10, canaryObservationSeconds: 900 });
    expect(rollout._comment).toContain("#7034");
    expect(deploy).not.toContain("config/deployment-rollout.json");
    expect(deploy).not.toContain("versions upload");
    expect(deploy).not.toContain("versions deploy");
    expect(deploy).not.toContain("Observe canary");
    expect(deploy).not.toContain("Cloudflare-Workers-Version-Overrides");
    expect(deploy).not.toContain("\n  promote:");
    expect(deploy).not.toContain("\n  rollback:");
    expect(deploy).toContain("EXPECTED_DEPLOY_SHA: ${{ needs.load-environment.outputs.deploy_sha }}");
    expect(deploy).toContain("EXPECTED_COMMIT: ${{ needs.load-environment.outputs.deploy_commit_short }}");
    const deployJob = workflowSection(deploy, "\n  deploy:", "\n  # ── Step 2b:");
    // #7096: the deploy step retries a transient failure (3 attempts), so
    // the worker is invoked from an `until` retry loop, not a bare `run:`.
    expect(deployJob).toContain("until node scripts/ci/deploy-worker.mjs; do");
    expect(deployJob).not.toContain("secrets.ET_API_KEY");
    expect(deployJob).not.toContain("secrets.ET_API_SECRET");
  });
});
