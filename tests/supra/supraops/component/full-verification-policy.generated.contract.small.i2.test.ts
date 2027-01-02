// Generation: generated full-verification-policy contract retired equivalent manual test tests/supraflo_home_slice2_7948.test.ts deleted same PR, no new manual pin/census
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script module has no types
import { prContextFromEnv } from "../../../../scripts/ci/full-verification.mjs";

describe("full-verification policy step PR-context inputs", () => {
  it("policy step runs Policy Gate directly with named skip", () => {
    const cfg = JSON.parse(
      readFileSync(new URL("../../../../config/full-verification.json", import.meta.url), "utf8"),
    );
    const byId = Object.fromEntries(cfg.steps.map((s) => [s.id, s]));
    expect(byId.policy.command).toContain("scripts/supraops/verify/policy_gate/__main__.py");
    expect(byId.policy.skipIfMissing).toEqual(["bodyFile"]);
  });
  it("gen-check runs npm gen:check, not archived script", () => {
    const cfg = JSON.parse(
      readFileSync(new URL("../../../../config/full-verification.json", import.meta.url), "utf8"),
    );
    const byId = Object.fromEntries(cfg.steps.map((s) => [s.id, s]));
    expect(byId["gen-check"].command).toEqual(["npm", "run", "gen:check"]);
    expect(JSON.stringify(cfg)).not.toContain("scripts/ci/gen-check.mjs");
  });
  it("derives PR context from PR_* env", () => {
    expect(prContextFromEnv({ PR_BODY: "b", PR_TITLE: "t", PR_LABELS: "lane:x" })).toEqual({
      body: "b",
      title: "t",
      labels: "lane:x",
    });
    expect(prContextFromEnv({})).toBeNull();
  });
});
describe("supraflo home slice2 #7948", () => {
  it("stage contract lives in capability home, not workflows", () => {
    for (const f of [
      "stageMessage",
      "stageRuntimeIds",
      "stageRunnerPlan",
      "stageRunnerCheckpoint",
    ]) {
      expect(existsSync(`src/supra/supraflo/core/${f}.ts`)).toBe(true);
      expect(existsSync(`src/supra/supraflo/workflows/${f}.ts`)).toBe(false);
    }
    expect(existsSync("src/supra/supraflo/ports/stageRunnerPorts.ts")).toBe(true);
    expect(existsSync("src/supra/supraflo/workflows/stageRunnerPorts.ts")).toBe(false);
  });
});
