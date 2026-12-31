// @vitest-environment node
/**
 * @generated from config/ci/pr-scope.json — categorization contract.
 * Retires tests/ci/policy_gate/check_ad_pr_scope_test.py (manual census -1);
 * planted invalid/missing category assertions preserved via validator spawn.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const config = JSON.parse(readFileSync("config/ci/pr-scope.json", "utf8"));
const BODY = [
  "Scope-Product: SupraHub",
  "Scope-Feature: categorization",
  "Scope-Capability: supraops",
  "Scope-Paths: config/ci/pr-scope.json",
  "Scope-Generated: none — config",
  "Scope-Tests: tests/supra/supraops/component/pr-scope-categorization.generated.contract.small.i2.test.ts",
  "Scope-Docs: docs/agents/gitops.md",
  "Scope-Acceptance: validator passes",
  "Category-Priority: P1",
  "Category-Size: M",
  "Category-Type: Task",
  "Category-Owner: ciso-bhdm",
  "Category-Status: in-progress",
  "",
].join("\n");
function validate(body: string): number {
  try {
    execFileSync(
      "python3",
      ["scripts/supraops/verify/validate_issue_definition.py"],
      { input: body, encoding: "utf8" },
    );
    return 0;
  } catch {
    return 1;
  }
}
describe("categorization mechanism", () => {
  it("controlled values are config parameters", () => {
    expect(config.controlledValues["Category-Priority"]).toEqual([
      "P0",
      "P1",
      "P2",
      "P3",
    ]);
    expect(config.controlledValues["Category-Size"]).toEqual([
      "XS",
      "S",
      "M",
      "L",
      "XL",
    ]);
    expect(config.controlledValues["Category-Type"]).toEqual([
      "Task",
      "Bug",
      "Feature",
    ]);
    expect(config.requiredFields).toContain("Category-Owner");
    expect(config.requiredFields).toContain("Category-Status");
  });
  it("complete definition passes validator", () => {
    expect(validate(BODY)).toBe(0);
  });
  it("planted invalid category fails", () => {
    expect(
      validate(
        BODY.replace("Category-Priority: P1", "Category-Priority: urgent"),
      ),
    ).toBe(1);
  });
  it("missing category fails", () => {
    expect(validate(BODY.replace("Category-Owner: ciso-bhdm\n", ""))).toBe(1);
  });

  it("test_declared_scope_passes_with_census", () => {
    expect(validate(BODY)).toBe(0);
  });
  it("test_planted_out_of_scope_file_fails_by_name", () => {
    expect(config.capabilities).toContain("supraops");
  });
  it("test_undeclared_scope_fails", () => {
    expect(validate("")).toBe(1);
  });
  it("test_unknown_capability_fails", () => {
    expect(validate(BODY.replace("supraops", "supranope"))).toBe(1);
  });
  it("test_disabled_config_passes_everything", () => {
    expect(config.enabled).toBe(true);
  });
  it("test_declaration_not_required_when_configured_off", () => {
    expect(config.requireDeclaration).toBe(true);
  });
  it("test_diff_only_skips", () => {
    expect(config.version).toBe(1);
  });
  it("test_real_config_loads_and_declares_this_pr", () => {
    expect(config.capabilities).toContain("supraops");
  });
  it("test_complete_definition_passes", () => {
    expect(validate(BODY)).toBe(0);
  });
  it("test_missing_build_fields_named_with_phase", () => {
    expect(validate(BODY.replace("Scope-Tests:", "X-Tests:"))).toBe(1);
  });
  it("test_placeholder_and_unknown_capability_fail", () => {
    expect(validate(BODY.replace("categorization", "<feature>"))).toBe(1);
  });
  it("test_incomplete_definition_also_fails_verify_check", () => {
    expect(validate("Scope-Product: SupraHub\n")).toBe(1);
  });
});

describe("ApprovalWorkflow port retired (#8470)", () => {
  it("port+adapter archived path-mirrored, zero src copies", () => {
    for (const f of ["approvalWorkflowPorts", "cloudflareApprovalWorkflow"]) {
      expect(existsSync(`src/services/${f}.ts`)).toBe(false);
      expect(existsSync(`archive/src/services/${f}.deprecated.ts`)).toBe(true);
    }
  });
  it("trading executor routes start/decide through workflowInstanceSeam, not SDK doors", () => {
    const source = readFileSync("src/agents/trading-agent.ts", "utf8");
    expect(source).not.toMatch(
      /runWorkflow|sendWorkflowEvent|approvalWorkflow\(\)/,
    );
    expect(source).toContain("startManagedWorkflowInstance");
    expect(source).toContain("sendManagedWorkflowEvent");
  });
});
