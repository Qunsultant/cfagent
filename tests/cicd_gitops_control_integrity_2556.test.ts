import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import * as path from "node:path";

describe("GitOps Control Integrity & Redundancy Reduction (#2556)", () => {
  const codeownersPath = path.resolve(__dirname, "../.github/CODEOWNERS");
  const policyGatePath = path.resolve(__dirname, "../.github/workflows/policy-gate.yml");
  const ciPath = path.resolve(__dirname, "../.github/workflows/ci.yml");
  const deployPath = path.resolve(__dirname, "../.github/workflows/deploy.yml");
  const fixerPath = path.resolve(__dirname, "../.github/workflows/self-heal-fixer-nocopilot.yml");

  it("retires .github/CODEOWNERS by rename to archive (#7725)", () => {
    // Owner decision 2026-12-13: every lane authors through the single
    // OpenAIMP account, so code-owner review would be self-review and
    // cannot gate merges. The file is retired by rename (gitops §22),
    // never deleted; cicd.md's ownership table is the record and the
    // Policy Gate is the enforcement. Lane-mapped CODEOWNERS returns
    // only under #4078 if per-lane identities ever exist.
    expect(existsSync(codeownersPath)).toBe(false);
    const archivedPath = path.resolve(
      __dirname,
      "../archive/.github/CODEOWNERS",
    );
    expect(existsSync(archivedPath)).toBe(true);
    const content = readFileSync(archivedPath, "utf-8");
    expect(content).toContain("RETIRED");
    expect(content).toContain("/.github/ @OpenAIMP");
    expect(content).toContain("/scripts/ci/ @OpenAIMP");
    expect(content).toContain("/AGENTS.md @OpenAIMP");
    expect(content).toContain("/docs/agents/ @OpenAIMP");
    expect(content).toContain("/environment.config.json @OpenAIMP");
    expect(content).toContain("/wrangler.jsonc @OpenAIMP");
  });

  it("executes policy evaluation from trusted origin/main in policy-gate.yml", () => {
    expect(existsSync(policyGatePath)).toBe(true);
    const content = readFileSync(policyGatePath, "utf-8");

    // Must evaluate from origin/main to prevent candidate PRs from tampering with evaluator
    expect(content).toMatch(/git archive origin\/main scripts\/ci\/policy_gate scripts\/ci\/shared config\/ci/);
    expect(content).not.toMatch(/run:\s*python3 scripts\/ci\/policy_gate\//);
  });

  it("removes broker secrets from PR CI test shards in ci.yml", () => {
    expect(existsSync(ciPath)).toBe(true);
    const content = readFileSync(ciPath, "utf-8");

    // test-shard-pr and test-shard-mq must run without real broker secrets
    const testShardPr = content.split("test-shard-pr:")[1]?.split("test-shard-mq:")[0] ?? "";
    expect(testShardPr).not.toContain("ET_API_KEY");
    expect(testShardPr).not.toContain("ET_API_SECRET");
    expect(testShardPr).not.toContain("ET_BASE_URL");

    const testShardMq = content.split("test-shard-mq:")[1]?.split("test-and-verify:")[0] ?? "";
    expect(testShardMq).not.toContain("ET_API_KEY");
    expect(testShardMq).not.toContain("ET_API_SECRET");
    expect(testShardMq).not.toContain("ET_BASE_URL");
  });

  it("binds deployment to the merge queue's validated tree via push to main (#7096)", () => {
    expect(existsSync(deployPath)).toBe(true);
    const content = readFileSync(deployPath, "utf-8");

    // Deploy triggers directly on push to main (#7096 — the post-merge CI
    // re-run was removed because the merge-group CI already proved the
    // exact tree that lands). The binding is the merge queue, not a
    // workflow_run on CI completion.
    expect(content).toContain("push:");
    expect(content).toContain("branches: [main]");
    expect(content).not.toContain("workflow_run:");
    expect(content).not.toContain("Continuous Integration & Test Verification");
  });

  it("gates post-deploy QA and tag-release on the validated deploy event (#2644, #7096)", () => {
    expect(existsSync(deployPath)).toBe(true);
    const content = readFileSync(deployPath, "utf-8");

    // #7096: the gate is now a push (or manual dispatch) on main, not a
    // workflow_run — the deploy event is the merge landing on main.
    const loadEnvironmentSection = content.split("\n  deploy:")[0] ?? "";
    expect(loadEnvironmentSection).toContain("github.event_name == 'push'");
    expect(loadEnvironmentSection).toContain("github.ref == 'refs/heads/main'");
    expect(loadEnvironmentSection).toContain("github.event_name == 'workflow_dispatch'");

    const qaSmokeSection = content.split("\n  qa-smoke:")[1] ?? "";
    expect(qaSmokeSection).toContain("needs.load-environment.outputs.deploy_allowed == 'true'");

    const tagReleaseSection = content.split("\n  tag-release:")[1]?.split("\n  qa-smoke:")[0] ?? "";
    expect(tagReleaseSection).toContain("needs.load-environment.outputs.deploy_allowed == 'true'");
  });

  it("eliminates automated runner burn by deprecating self-heal-fixer-nocopilot.yml (#7096, #7712)", () => {
    // #7096: the deprecated no-op fixer is DEPRECATED by rename, not
    // deleted — the standing no-deletion rule (gitops §22, gate check (i))
    // forbids file deletion, so the workflow is renamed to a non-.yml
    // name GitHub Actions ignores. The burn is eliminated because the
    // workflow never runs; the file stays frozen until a gate amendment
    // permits its deletion (see the deprecation ledger). #7712 moves the
    // frozen file out of .github/workflows/ into archive/workflows/, so
    // the workflows directory lists only live and retiring workflows.
    expect(existsSync(fixerPath)).toBe(false);
    expect(
      existsSync(
        path.resolve(
          __dirname,
          "../.github/workflows/self-heal-fixer-nocopilot.yml.deprecated"
        )
      )
    ).toBe(false);
    expect(
      existsSync(
        path.resolve(
          __dirname,
          "../archive/workflows/self-heal-fixer-nocopilot.yml.deprecated"
        )
      )
    ).toBe(true);
  });
});

