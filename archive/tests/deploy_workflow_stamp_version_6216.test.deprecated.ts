/* superseded-by: tests/ci/pr_closure/pr_closure_8843_mechanism_test.py
   Harvested: deploy version stamp assertions (#6216) preserved in the
   planted mechanism suite DeployStampHarvestedTest, run in SupraOps QA
   ci-planted; Residue: none — manual flat test retired on planted
   equivalence (#8843). */
/**
 * Issue #6216 — [#6167 follow-up] the stillborn gate never fires in
 * production: host_version is always NULL because CF_VERSION_METADATA
 * is unavailable in the Durable Object.
 *
 * The fix injects the deploy-time git SHA as the CF_DEPLOY_VERSION
 * var (a plain var, visible in the DO env) — the deploy workflow
 * stamps it into wrangler.jsonc before version upload. These
 * assertions pin the stamp step's shape in deploy.yml and the
 * placeholder in wrangler.jsonc, so a workflow edit that drops the
 * stamp (or a wrangler.jsonc edit that drops the placeholder) fails
 * here instead of silently returning the claim to null and the gate
 * to inert.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf-8");
const wrangler = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf-8");
const worker = readFileSync(new URL("../scripts/ci/deploy/worker.mjs", import.meta.url), "utf-8");
const policy = JSON.parse(
  readFileSync(new URL("../config/ci/deploy.json", import.meta.url), "utf-8"),
);

describe("deploy.yml — deploy version stamp (#6216)", () => {
  it("has a step that stamps the deployed SHA into wrangler.jsonc", () => {
    expect(workflow).toContain("Stamp deploy version into wrangler.jsonc");
  });

  it("stamps the commit selected and validated by load-environment", () => {
    expect(workflow).toContain("DEPLOY_SHA: ${{ needs.load-environment.outputs.deploy_sha }}");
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
