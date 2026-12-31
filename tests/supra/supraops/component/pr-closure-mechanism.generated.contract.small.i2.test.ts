// Generation: generated pr-closure-mechanism contract retired equivalent manual test tests/deploy_workflow_stamp_version_6216.test.ts deleted same PR, no new manual pin/census
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf-8");

describe("pr-closure mechanism completion (#8843)", () => {
  it("planted pr-closure suites run in SupraOps QA ci-planted", () => {
    const cfg = JSON.parse(read("config/full-verification.json"));
    const step = cfg.steps.find((s: { id: string }) => s.id === "ci-planted");
    expect(step, "ci-planted step").toBeTruthy();
    expect(step.required).toBe(true);
    const command = step.command.join(" ");
    for (const suite of [
      "pr_closure_8843_test.py",
      "pr_closure_8843_differential_test.py",
      "pr_closure_8843_completion_test.py",
      "pr_closure_8843_discovery_test.py",
      "pr_closure_8843_bundle_test.py",
      "pr_closure_8843_classify_test.py",
      "pr_closure_8843_proof_test.py",
      "watchdog_replay_test.py",
    ]) {
      expect(command, suite).toContain(suite);
      expect(existsSync(join(root, "tests/ci/pr_closure", suite)) || existsSync(join(root, "tests/ci/watchdog", suite)), suite).toBe(true);
    }
  });

  it("staged installation targets are config-declared, sensitive targets fail closed", () => {
    const policy = JSON.parse(read("config/ci/pr-closure.json"));
    expect(policy.absorption_kinds).toContain("absorbed-by-installation");
    expect(policy.staged_installations["tmp/*docker*.yml"]).toBe(".github/workflows/ci.yml");
    expect(policy.staged_installations["tmp/*quality-gates*.json"]).toBe("config/ci/quality-gates.json");
    expect(policy.sensitive_path_pattern).toContain("^\\.github/workflows/");
    expect(policy.closure.approval).toBe("none");
    expect(policy.closure.self_close_on_pass).toBe(true);
  });

  it("PR template declares joint successors beside supersedes", () => {
    const template = read(".github/pull_request_template.md").split("\n");
    const supersedes = template.findIndex((line) => line.startsWith("Supersedes:"));
    expect(supersedes).toBeGreaterThan(-1);
    expect(template[supersedes + 1]).toBe("Joint-Successors:");
  });

  it("every pr_closure module stays within the 300-line module bound", () => {
    const dir = join(root, "scripts/ci/pr_closure");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".py"))) {
      const lines = readFileSync(join(dir, file), "utf-8").split("\n").length;
      expect(lines, file).toBeLessThanOrEqual(301);
    }
  });
});

// Retired manual tests/deploy_workflow_stamp_version_6216.test.ts,
// titles and assertions preserved verbatim; only relative paths
// re-based. The deploy workflow stamps the deployed git SHA as the
// CF_DEPLOY_VERSION var (#6216): these pins fail if the stamp step
// or the wrangler.jsonc placeholder is dropped.

const workflow = readFileSync(
  new URL("../../../../.github/workflows/deploy.yml", import.meta.url),
  "utf-8",
);
const wrangler = readFileSync(new URL("../../../../wrangler.jsonc", import.meta.url), "utf-8");
const worker = readFileSync(
  new URL("../../../../scripts/ci/deploy/worker.mjs", import.meta.url), "utf-8");
const policy = JSON.parse(readFileSync(
  new URL("../../../../config/ci/deploy.json", import.meta.url), "utf-8"));

describe("deploy.yml — deploy version stamp (#6216)", () => {
  it("has a step that stamps the deployed SHA into wrangler.jsonc", () => {
    expect(workflow).toContain("Stamp deploy version into wrangler.jsonc");
  });

  it("stamps the commit selected and validated by load-environment", () => {
    expect(workflow).toContain(
      "DEPLOY_SHA: ${{ needs.load-environment.outputs.deploy_sha }}",
    );
    expect(workflow).toContain("node scripts/ci/deploy/worker.mjs stamp");
  });

  it("replaces the CF_DEPLOY_VERSION placeholder with the SHA", () => {
    expect(policy.worker.deployVersionPlaceholder).toBe("<DEPLOY_VERSION>");
    expect(worker).toContain("stampDeployVersion");
  });

  it("fails closed when the SHA cannot be resolved or the stamp does not land", () => {
    expect(worker).toContain("Failed to resolve the deployed commit SHA");
    expect(worker).toContain("CF_DEPLOY_VERSION was not stamped into wrangler.jsonc");
    expect(worker.match(/return 1/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("stamps the version before the Worker version upload runs", () => {
    const stampAt = workflow.indexOf("Stamp deploy version into wrangler.jsonc");
    const deployAt = workflow.indexOf("- name: Deploy Worker");
    expect(stampAt).toBeGreaterThan(-1);
    expect(deployAt).toBeGreaterThan(-1);
    expect(stampAt).toBeLessThan(deployAt);
  });

  it("wrangler.jsonc carries the CF_DEPLOY_VERSION placeholder the stamp replaces", () => {
    expect(wrangler).toContain('"CF_DEPLOY_VERSION": "<DEPLOY_VERSION>"');
  });
});
