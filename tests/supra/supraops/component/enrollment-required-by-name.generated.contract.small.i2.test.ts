// Generation: generated enrollment-required-by-name contract retired equivalent manual test tests/enrollment_required_by_name_8168.test.ts deleted same PR, no new manual pin/census
/**
 * Enrollment verdict: required checks by name (#8168).
 *
 * Regression: #8277 made the CI aggregator advisory for Playwright, but
 * merge-queue enrollment still judged the WHOLE statusCheckRollup, so a
 * failing advisory Playwright shard blocked enrollment of a PR whose
 * required checks were all green by name (#8335). The verdict mechanism
 * (scripts/ci/enrollment/verdict.mjs, consumed by the enrollment and
 * ready-flip workflows) now decides on config/ci/enrollment.json
 * `requiredChecks` only: advisory excluded, missing required fails closed.
 * Behaviour test over the real mechanism + the real config, not a pin of
 * the list: required names are read from config and each must be a job
 * name some workflow actually emits.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
// @ts-expect-error plain .mjs mechanism, no types
import { evaluateEnrollmentVerdict } from "../../../../scripts/ci/enrollment/verdict.mjs";

const config = JSON.parse(
  readFileSync(new URL("../../../../config/ci/enrollment.json", import.meta.url), "utf-8"),
) as { requiredChecks?: string[] };
const REQUIRED = config.requiredChecks ?? [];

const green = (name: string) => ({ name, status: "COMPLETED", conclusion: "SUCCESS" });
const allRequiredGreen = () => REQUIRED.map(green);

describe("enrollment verdict required-by-name (#8168)", () => {
  it("config externalizes a non-empty requiredChecks set with no advisory Playwright shard", () => {
    expect(REQUIRED.length).toBeGreaterThan(0);
    expect(REQUIRED.some((n) => n.startsWith("Playwright"))).toBe(false);
    expect(new Set(REQUIRED).size).toBe(REQUIRED.length);
  });

  it("every required name is a job name a workflow emits (derived, not restated)", () => {
    const workflows = readdirSync(new URL("../../../../.github/workflows", import.meta.url))
      .filter((f) => f.endsWith(".yml"))
      .map((f) => readFileSync(new URL(`../../../../.github/workflows/${f}`, import.meta.url), "utf-8"))
      .join("\n");
    for (const name of REQUIRED) {
      expect(workflows, `required check "${name}" emitted by no workflow`).toContain(
        `name: ${name}`,
      );
    }
  });

  it("enrolls when required are green and advisory Playwright shards fail/cancel/pend", () => {
    const verdict = evaluateEnrollmentVerdict(
      [
        ...allRequiredGreen(),
        {
          name: "Playwright rendered-page tracking (shard 1)",
          status: "COMPLETED",
          conclusion: "FAILURE",
        },
        {
          name: "Playwright rendered-page tracking (shard 2)",
          status: "COMPLETED",
          conclusion: "CANCELLED",
        },
        {
          name: "Playwright rendered-page tracking (shard 3)",
          status: "IN_PROGRESS",
          conclusion: null,
        },
        { name: "auto-merge: enroll", status: "COMPLETED", conclusion: "FAILURE" },
      ],
      REQUIRED,
    );
    expect(verdict.verdict).toBe("SUCCESS");
    expect(verdict.pending).toBe(false);
    expect(verdict.advisoryIgnored).toContain("Playwright rendered-page tracking (shard 1)");
  });

  it("fails closed when a required check is missing from the rollup", () => {
    const verdict = evaluateEnrollmentVerdict(allRequiredGreen().slice(1), REQUIRED);
    expect(verdict.verdict).toBe("MISSING");
    expect(verdict.missing).toEqual([REQUIRED[0]]);
  });

  it("fails closed when requiredChecks config is empty or absent", () => {
    expect(evaluateEnrollmentVerdict(allRequiredGreen(), []).verdict).toBe("MISSING");
    expect(evaluateEnrollmentVerdict(allRequiredGreen(), undefined).verdict).toBe("MISSING");
  });

  it("blocks on a failing required check and reports it by name", () => {
    const contexts = allRequiredGreen();
    contexts[0] = { name: REQUIRED[0], status: "COMPLETED", conclusion: "FAILURE" };
    const verdict = evaluateEnrollmentVerdict(contexts, REQUIRED);
    expect(verdict.verdict).toBe("NOT_GREEN");
    expect(verdict.failing).toEqual([REQUIRED[0]]);
  });

  it("reports pending only for a pending required check", () => {
    const contexts = allRequiredGreen();
    contexts[0] = { name: REQUIRED[0], status: "IN_PROGRESS", conclusion: null } as never;
    const verdict = evaluateEnrollmentVerdict(contexts, REQUIRED);
    expect(verdict.verdict).toBe("NOT_GREEN");
    expect(verdict.pending).toBe(true);
  });

  it("duplicate required runs: SUCCESS wins over a cancelled duplicate (#4501)", () => {
    const verdict = evaluateEnrollmentVerdict(
      [...allRequiredGreen(), { name: REQUIRED[0], status: "COMPLETED", conclusion: "CANCELLED" }],
      REQUIRED,
    );
    expect(verdict.verdict).toBe("SUCCESS");
  });

  it("a required check with only cancelled runs is never silently green", () => {
    const contexts = allRequiredGreen().slice(1);
    contexts.push({ name: REQUIRED[0], status: "COMPLETED", conclusion: "CANCELLED" });
    expect(evaluateEnrollmentVerdict(contexts, REQUIRED).verdict).toBe("NOT_GREEN");
  });
});
