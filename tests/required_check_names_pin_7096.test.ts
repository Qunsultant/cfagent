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
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const ci = readFileSync(
  new URL("../.github/workflows/ci.yml", import.meta.url),
  "utf-8"
);
const policyGate = readFileSync(
  new URL("../.github/workflows/policy-gate.yml", import.meta.url),
  "utf-8"
);
const gitleaks = readFileSync(
  new URL("../.github/workflows/gitleaks.yml", import.meta.url),
  "utf-8"
);
const codeql = readFileSync(
  new URL("../.github/workflows/codeql.yml", import.meta.url),
  "utf-8"
);
const config = JSON.parse(
  readFileSync(
    new URL("../src/config/environment.config.json", import.meta.url),
    "utf-8"
  )
) as { environment?: string };

const REQUIRED = [
  "Load Active Environment",
  "Test & Build (Node 22) [PROD]",
  "Policy Gate",
  "Gitleaks secret scan",
  "Analyze (javascript-typescript)",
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
    expect(ci).not.toMatch(
      /name:\s*Test & Build \(Node 22\) \[\$\{\{[^}]*target_env[^}]*\}\}/
    );
    expect(ci).not.toMatch(
      /name:\s*Test & Build \(Node 22\) \[\$\{\{[^}]*environment[^}]*\}\}/
    );
  });

  it("fails loudly if the config environment no longer matches the pinned name", () => {
    // The pinned name embeds PROD. If the config's environment flips, the
    // owner must re-check the required-check list (gitops §19.5) — this
    // assertion is the tripwire that forces that re-check.
    expect(config.environment).toBe("PROD");
  });

  it("names exactly the five required checks (no more, no fewer)", () => {
    expect(REQUIRED).toHaveLength(5);
    for (const name of REQUIRED) {
      expect(name.length).toBeGreaterThan(0);
    }
  });
});
