// Generation: generated ci-integration contract retired equivalent manual test tests/preflight_impacted_proof_7903.test.ts deleted same PR
import { readFileSync } from "node:fs";
describe("CI integration wiring (SupraOps QA)", () => {
  it("run-all wires archive-census, gen-check, validator", () => {
    const src = readFileSync(
      new URL("../../../../scripts/supraops/run-all.mjs", import.meta.url),
      "utf8",
    );
    for (const s of ["archive-census", "gen-check", "validate-definitions"])
      expect(src).toContain(s);
  });
  it("SupraOps QA workflow names every mechanism step", () => {
    const y = readFileSync(
      new URL("../../../../.github/workflows/supraops-qa.yml", import.meta.url),
      "utf8",
    );
    for (const s of ["gen-check", "validate-definitions", "archive-census", "full-verification"])
      expect(y).toContain(s);
    const cfg = readFileSync(
      new URL("../../../../config/full-verification.json", import.meta.url),
      "utf8",
    );
    expect(cfg).toContain("pr-preflight");
  });
  it("quality-gates required", () => {
    const q = JSON.parse(
      readFileSync(new URL("../../../../config/ci/quality-gates.json", import.meta.url), "utf8"),
    );
    for (const k of [
      "genCheck",
      "definitionValidator",
      "archiveCensus",
      "prPreflight",
      "fullVerification",
    ])
      expect(q.ci[k].required).toBe(true);
  });
});
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module
import { proofVerdict, PROOF_FILE } from "../../../../scripts/ci/preflight.mjs";

const expected = {
  head: "abc",
  base: "def",
  changed: ["src/a.ts"],
  mode: "affected",
  affected: ["tests/a.test.ts"],
};
const proof = { ...expected, result: "passed", recordedAt: "t" };

describe("impacted-test preflight proof (#7903)", () => {
  it("missing proof fails closed (preview-only is not proof)", () => {
    expect(proofVerdict(null, expected).ok).toBe(false);
  });
  it("exact proof passes", () => {
    expect(proofVerdict(proof, expected).ok).toBe(true);
  });
  it("stale head/base/changed/mode/affected each fail", () => {
    expect(proofVerdict({ ...proof, head: "x" }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, base: "x" }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, changed: [] }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, mode: "full" }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, affected: [] }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, result: "failed" }, expected).ok).toBe(false);
  });
  it("preflight wires record + verify, preview writes nothing", () => {
    const src = readFileSync(
      new URL("../../../../scripts/ci/preflight.mjs", import.meta.url),
      "utf8",
    );
    expect(PROOF_FILE).toBe(".preflight-proof.json");
    expect(src).toContain("--verify-proof");
    expect(src).toContain("recordProof");
    expect(src).toContain("no proof recorded");
    const gitignore = readFileSync(new URL("../../../../.gitignore", import.meta.url), "utf8");
    expect(gitignore).toContain(".preflight-proof.json");
  });
});
