import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// #7654: Tier 1 ran policy_gate.py --diff-only, excluding body/title/
// label letters, so a green Tier 1 still shipped a CI-red Policy Gate.
// Pin: verify-tier1.sh runs the FULL gate with exact PR body/title/
// labels and fails closed without them; docs state the same.
describe("verify-tier1 full Policy Gate (#7654)", () => {
  const script = readFileSync("scripts/verify-tier1.sh", "utf8");
  it("runs policy_gate.py without --diff-only as a command", () => {
    expect(script).toContain('"$PY" scripts/ci/policy_gate.py --base "$BASE" --head HEAD');
    expect(script).not.toMatch(/policy_gate\.py --diff-only/);
  });
  it("takes exact PR body/title/labels and fails closed without them", () => {
    for (const flag of ["--pr-body-file", "--pr-title", "--pr-labels"]) {
      expect(script).toContain(flag);
    }
    expect(script).toContain("export PR_BODY PR_TITLE PR_LABELS");
    expect(script).toContain("full Policy Gate needs exact PR body/title/labels");
  });
  it("docs name the full gate, never --diff-only as Tier 1", () => {
    for (const doc of ["docs/agents/gitops.md", "docs/agents/engineering-process.md"]) {
      const text = readFileSync(doc, "utf8");
      expect(text).toContain("full");
      expect(text).toContain("--diff-only");
      expect(text).toContain("#7654");
    }
  });
});
