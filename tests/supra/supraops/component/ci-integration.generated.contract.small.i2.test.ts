// Generation: generated ci-integration contract retired equivalent manual test tests/preflight_impacted_proof_7903.test.ts deleted same PR
import { existsSync, readFileSync } from "node:fs";
describe("AI-DLC generative SDLC wiring", () => {
  it("run-all wires validator + census folded into existing checks", () => {
    const src = readFileSync(new URL("../../../../scripts/supraops/run-all.mjs", import.meta.url), "utf8");
    for (const s of ["archive-census", "validate-definitions"]) expect(src).toContain(s);
    expect(src).not.toContain("gen-check");
  });
  it("canonical npm preflight orchestrates gen:check + validator + census", () => {
    const src = readFileSync(new URL("../../../../scripts/ci/preflight.mjs", import.meta.url), "utf8");
    for (const s of ["gen:check", "validate-definitions", "archive-census"]) expect(src).toContain(s);
  });
  it("retired parallel producers absent, no journeys-dry wiring", () => {
    for (const f of ["scripts/ci/pr-preflight.mjs","scripts/ci/gen-check.mjs","scripts/ci/full-verification.mjs","config/full-verification.json","docs/ci-staged/full-verification.yml"])
      expect(existsSync(new URL(`../../../../${f}`, import.meta.url))).toBe(false);
  });
  it("quality-gates validator/census required + folded notes", () => {
    const q = JSON.parse(readFileSync(new URL("../../../../config/quality-gates.json", import.meta.url), "utf8"));
    for (const k of ["definitionValidator","archiveCensus"]) { expect(q.ci[k].required).toBe(true); expect(q.ci[k].foldedInto).toContain("existing"); }
    for (const k of ["genCheck","prPreflight","fullVerification"]) expect(q.ci[k]).toBeUndefined();
  });
});
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module
import { proofVerdict, PROOF_FILE } from "../../../../scripts/ci/preflight.mjs";

const expected = { head: "abc", base: "def", changed: ["src/a.ts"], mode: "affected", affected: ["tests/a.test.ts"] };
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
    const src = readFileSync(new URL("../../../../scripts/ci/preflight.mjs", import.meta.url), "utf8");
    expect(PROOF_FILE).toBe(".preflight-proof.json");
    expect(src).toContain("--verify-proof");
    expect(src).toContain("recordProof");
    expect(src).toContain("no proof recorded");
    const gitignore = readFileSync(new URL("../../../../.gitignore", import.meta.url), "utf8");
    expect(gitignore).toContain(".preflight-proof.json");
  });
});
