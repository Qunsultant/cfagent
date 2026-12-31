// @generated classification contract (#7772): tests/supra/supraivv/playwright/**/*.spec.ts is
// the classified Playwright acceptance/journey family (CLO ack), not
// flat manual. Retired equivalent manual test
// tests/codeql_workflow_pin.test.ts deleted same PR, titles preserved.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/codeql.yml", "utf8");
const helpers = readFileSync(
  "scripts/supraops/verify/policy_gate/checks/check_r_helpers.py",
  "utf8",
);

describe("e2e classification (#7772)", () => {
  it("classifies tests/supra/supraivv/playwright specs as Playwright acceptance, not flat manual", () => {
    expect(helpers).toContain("_is_classified_playwright_test");
    expect(helpers).toContain('path.startswith("tests/supra/supraivv/playwright/")');
    expect(existsSync("tests/supra/supraivv/playwright/specs/rendered-conformance.spec.ts")).toBe(true);
    expect(existsSync("e2e")).toBe(false);
    expect(existsSync("tests/e2e")).toBe(false);
    expect(existsSync("tests/supra/supraivv/playwright/fixtures")).toBe(true);
    expect(existsSync("tests/supra/supraivv/playwright/proof/README.md")).toBe(true);
  });
});

describe("codeql.yml — runner pin and v4 action bump (#1312)", () => {
  it("pins the runner to ubuntu-24.04 instead of ubuntu-latest", () => {
    expect(workflow).toMatch(/runs-on:\s*ubuntu-24\.04/);
    expect(workflow).not.toMatch(/runs-on:\s*ubuntu-latest/);
  });
  it("bumps CodeQL actions to v4 and contains no deprecated v3 references", () => {
    expect(workflow).toMatch(/uses: github\/codeql-action\/init@[0-9a-f]{40}\s+# v4/);
    expect(workflow).toMatch(/uses: github\/codeql-action\/autobuild@[0-9a-f]{40}\s+# v4/);
    expect(workflow).toMatch(/uses: github\/codeql-action\/analyze@[0-9a-f]{40}\s+# v4/);
    expect(workflow).not.toContain("github/codeql-action/init@v3");
    expect(workflow).not.toContain("github/codeql-action/autobuild@v3");
    expect(workflow).not.toContain("github/codeql-action/analyze@v3");
  });
  it("includes merge_group event trigger for queue validation", () => {
    expect(workflow).toMatch(/^\s*merge_group:\s*$/m);
  });
  it("includes pull_request event trigger for PR head ruleset 25543527 check satisfaction (#2537)", () => {
    expect(workflow).toMatch(/^\s*pull_request:\s*$/m);
  });
  it("includes workflow_dispatch event trigger for manual and bot dispatch", () => {
    expect(workflow).toMatch(/^\s*workflow_dispatch:\s*$/m);
  });
  it("runs the analyze job as a required gate (no merge_group skip)", () => {
    expect(workflow).not.toContain("if: github.event_name != 'merge_group'");
    expect(workflow).toContain("name: Analyze (javascript-typescript)");
  });
  it("has a docs-only early-exit before Initialize CodeQL", () => {
    expect(workflow).toContain("docs_only");
    expect(workflow).toContain("steps.docs.outputs.docs_only != 'true'");
  });
});

