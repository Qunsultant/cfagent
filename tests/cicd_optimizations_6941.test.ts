import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const ci = read(".github/workflows/ci.yml");
const deploy = read(".github/workflows/deploy.yml");
const selfHeal = read(".github/workflows/ci-failure-self-heal.yml");
const audit = read(".github/workflows/dependency-audit.yml");
const rollout = JSON.parse(read("config/deployment-rollout.json")) as {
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
    expect(audit).toContain("npm audit --audit-level=high");
    expect(audit).toContain("23 8 * * 1");
    expect(ci).toContain("actions/dependency-review-action@");
    expect(read(".github/dependabot.yml")).toContain("npm-major-updates:");
    expect(read(".github/dependabot.yml")).toContain("npm-minor-patch-updates:");
  });

  it("uses configured Node versions and keeps the existing required check name static", () => {
    expect(ci.match(/node-version-file: \.nvmrc/g)?.length).toBeGreaterThanOrEqual(3);
    expect(deploy.match(/node-version-file: \.nvmrc/g)?.length).toBeGreaterThanOrEqual(3);
    expect(ci).toContain("name: Test & Build (Node 22) [PROD]");
    expect(ci).not.toContain("name: Test & Build (Node 22) [${{ needs.load-environment.outputs.target_env }}]");
  });

  it("only deploys the latest successful main push from this repository", () => {
    for (const guard of [
      "github.event.workflow_run.event == 'push'",
      "github.event.workflow_run.head_repository.full_name == github.repository",
      "github.event.workflow_run.head_branch == 'main'",
      "github.event.workflow_run.conclusion == 'success'",
      "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'",
      'git merge-base --is-ancestor "$DEPLOY_SHA" origin/main',
      'if [ "$DEPLOY_SHA" != "$MAIN_SHA" ]',
    ]) {
      expect(deploy).toContain(guard);
    }
    expect(deploy).toContain("cancel-in-progress: false");
    expect(deploy).toContain("deploy_sha: ${{ steps.read-env.outputs.deploy_sha }}");
    expect(deploy).toContain("DEPLOY_SHA: ${{ needs.load-environment.outputs.deploy_sha }}");
  });

  it("uses the configured canary window, validates the candidate and rolls back failures", () => {
    expect(rollout).toMatchObject({ canaryPercent: 10, canaryObservationSeconds: 900 });
    expect(deploy).toContain("config/deployment-rollout.json");
    expect(deploy).toContain('npx wrangler versions deploy "$CANDIDATE_VERSION_ID@${CANARY_PERCENT}%"');
    expect(deploy).toContain('run: sleep "$OBSERVATION_SECONDS"');
    expect(deploy.match(/run: sleep "\$OBSERVATION_SECONDS"/g)).toHaveLength(1);
    expect(deploy).not.toContain("sleep 900");
    expect(deploy).toContain("EXPECTED_DEPLOY_SHA: ${{ needs.load-environment.outputs.deploy_sha }}");
    expect(deploy).toContain("EXPECTED_COMMIT: ${{ needs.load-environment.outputs.deploy_commit_short }}");
    expect(deploy).toContain('run: npx wrangler rollback "$PREVIOUS_VERSION_ID"');
    expect(deploy).toContain("D1 data and Durable Object state");
    expect(deploy).toContain("Schema migrations must remain backward-compatible");
    const promotion = workflowSection(deploy, "\n  promote:", "\n  rollback:");
    expect(promotion).toContain("needs.qa-smoke.result == 'success'");
    expect(promotion).toContain('"$CANDIDATE_VERSION_ID@100%"');
    const deployJob = workflowSection(deploy, "\n  deploy:", "\n  # ── Step 2b:");
    expect(deployJob).not.toContain("secrets.ET_API_KEY");
    expect(deployJob).not.toContain("secrets.ET_API_SECRET");
  });
});
