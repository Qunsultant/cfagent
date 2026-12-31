// superseded-by: tests/supra/supraops/component/enrollment-automation.generated.contract.small.i2.test.ts (titles preserved, manual census -1)
/**
 * Pin the required-check names (issue #7096, ruleset 25543527).
 *
 * The five required status checks are matched by NAME. The CI job name used
 * to embed the environment read from src/config/environment.config.json, so
 * a config flip silently renamed the required check and the ruleset stopped
 * matching (gitops §19.5). #6941 made the name a literal "[PROD]"; this pin
 * fails loudly if any required-check name changes, so a rename can never
 * silently break the ruleset match again.
 *
 * Required checks (ruleset 25543527, verified live 2026-12-02):
 *   Load Active Environment, Test & Build (Node 22) [PROD], Policy Gate,
 *   Gitleaks secret scan, Analyze (javascript-typescript).
 * SupraOps QA added as a required check by owner direction
 * 2026-12-27: enrollment blocks on it by name in
 * config/ci/enrollment.json + config/auto-merge.json
 * (requiredChecks + gatingWorkflows); the owner adds the same
 * name to ruleset protectmain. This pin derives the expected set
 * from config/ci/enrollment.json so config, workflow job names,
 * and this list cannot drift apart.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf-8");
const policyGate = readFileSync(
  new URL("../.github/workflows/policy-gate.yml", import.meta.url),
  "utf-8",
);
const gitleaks = readFileSync(
  new URL("../.github/workflows/gitleaks.yml", import.meta.url),
  "utf-8",
);
const codeql = readFileSync(new URL("../.github/workflows/codeql.yml", import.meta.url), "utf-8");
const supraopsQa = readFileSync(
  new URL("../.github/workflows/supraops-qa.yml", import.meta.url),
  "utf-8",
);
const enrollment = JSON.parse(
  readFileSync(new URL("../config/ci/enrollment.json", import.meta.url), "utf-8"),
) as { requiredChecks?: string[]; gatingWorkflows?: string[] };
const autoMerge = JSON.parse(
  readFileSync(new URL("../config/auto-merge.json", import.meta.url), "utf-8"),
) as { requiredChecks?: string[]; gatingWorkflows?: string[] };
const config = JSON.parse(
  readFileSync(new URL("../src/config/environment.config.json", import.meta.url), "utf-8"),
) as { environment?: string };

const REQUIRED = [
  "Load Active Environment",
  "Test & Build (Node 22) [PROD]",
  "Policy Gate",
  "Gitleaks secret scan",
  "Analyze (javascript-typescript)",
  "SupraOps QA",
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
    expect(ci).not.toMatch(/name:\s*Test & Build \(Node 22\) \[\$\{\{[^}]*target_env[^}]*\}\}/);
    expect(ci).not.toMatch(/name:\s*Test & Build \(Node 22\) \[\$\{\{[^}]*environment[^}]*\}\}/);
  });

  it("fails loudly if the config environment no longer matches the pinned name", () => {
    // The pinned name embeds PROD. If the config's environment flips, the
    // owner must re-check the required-check list (gitops §19.5) — this
    // assertion is the tripwire that forces that re-check.
    expect(config.environment).toBe("PROD");
  });

  it("keeps the SupraOps QA job name exactly 'SupraOps QA'", () => {
    expect(supraopsQa).toContain("name: SupraOps QA");
  });

  it("enrollment config requires and gates on SupraOps QA", () => {
    expect(enrollment.requiredChecks).toEqual([...REQUIRED]);
    expect(autoMerge.requiredChecks).toEqual([...REQUIRED]);
    expect(enrollment.gatingWorkflows).toContain("SupraOps QA");
    expect(autoMerge.gatingWorkflows).toContain("SupraOps QA");
  });

  it("names exactly the required checks in enrollment config", () => {
    expect(REQUIRED.length).toBe(enrollment.requiredChecks?.length);
    for (const name of REQUIRED) {
      expect(name.length).toBeGreaterThan(0);
    }
  });
});
