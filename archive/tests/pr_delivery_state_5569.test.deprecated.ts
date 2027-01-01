/* superseded-by: tests/supra/supraops/component/enrollment-automation.generated.contract.small.i2.test.ts
   Harvested: delivery-state classifier contract in generated enrollment contract (generator scripts/ci/enrollment/generate-enrollment-automation-test.ts), titles preserved; Residue: none — manual flat test retired on generated equivalence (#8643). */
/**
 * Issue #5569 — the delivery-state classifier and its CLI contract.
 *
 * The two states that `mergeStateStatus` cannot express: a dead
 * auto-merge request whose method differs from the configured
 * `mergeMethod` (config/ci/enrollment.json, #7712), and "queued but reading
 * BEHIND". Fixtures are the real payload shapes observed on 2026-11-18.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  DEFAULT_MERGE_METHOD,
  DELIVERY_STATES,
  classifyDeliveryState,
  deliveryAdvice,
  deliveryExitCode,
} from "../scripts/ci/enrollment/delivery-state.mjs";

describe("Issue #5569 — PR delivery state", () => {
  it("flags a SQUASH auto-merge request as dead when the config method is REBASE", () => {
    // The payload `gh pr view 5531 --json autoMergeRequest` returned after the
    // CLI call, with mergeStateStatus BLOCKED while the checks ran. The
    // expected method is the config value (#7712), passed explicitly.
    const state = classifyDeliveryState(
      {
        number: 5531,
        state: "OPEN",
        isDraft: false,
        mergeStateStatus: "BLOCKED",
        checksGreen: false,
        autoMergeRequest: { mergeMethod: "SQUASH" },
      },
      { expectedMethod: "REBASE" },
    );
    expect(state).toBe(DELIVERY_STATES.DEAD_AUTO_MERGE);
    const advice = deliveryAdvice(state, 5531, { expectedMethod: "REBASE" });
    expect(advice).toContain("enqueuePullRequest");
    expect(advice).toContain("allowedMergeMethods");
    expect(deliveryExitCode(state)).toBe(1);
  });

  it("parameterizes the dead check by the expected method (#7712)", () => {
    const base = {
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "CLEAN",
      isInMergeQueue: false,
      checksGreen: true,
    };
    // A SQUASH request is live when the config method is SQUASH...
    expect(
      classifyDeliveryState(
        { ...base, autoMergeRequest: { mergeMethod: "SQUASH" } },
        { expectedMethod: "SQUASH" },
      ),
    ).toBe(DELIVERY_STATES.NOT_QUEUED);
    // ...and a REBASE request is dead under a SQUASH config.
    const dead = classifyDeliveryState(
      { ...base, autoMergeRequest: { mergeMethod: "REBASE" } },
      { expectedMethod: "SQUASH" },
    );
    expect(dead).toBe(DELIVERY_STATES.DEAD_AUTO_MERGE);
    expect(deliveryAdvice(dead, 7, { expectedMethod: "SQUASH" })).toContain("allowedMergeMethods");
    // The bare-string form resolves the same way, and omitting the
    // argument keeps the shipped default.
    expect(
      classifyDeliveryState({ ...base, autoMergeRequest: { mergeMethod: "REBASE" } }, "SQUASH"),
    ).toBe(DELIVERY_STATES.DEAD_AUTO_MERGE);
    expect(DEFAULT_MERGE_METHOD).toBe("SQUASH");
    expect(
      classifyDeliveryState({
        ...base,
        autoMergeRequest: { mergeMethod: "SQUASH" },
      }),
    ).toBe(DELIVERY_STATES.NOT_QUEUED);
    // REBASE also live by default (allowed), MERGE dead.
    expect(classifyDeliveryState({ ...base, autoMergeRequest: { mergeMethod: "REBASE" } })).toBe(
      DELIVERY_STATES.NOT_QUEUED,
    );
    expect(classifyDeliveryState({ ...base, autoMergeRequest: { mergeMethod: "MERGE" } })).toBe(
      DELIVERY_STATES.DEAD_AUTO_MERGE,
    );
  });

  it("ships merge method config SQUASH default, REBASE allowed (#7712)", () => {
    const config = JSON.parse(readFileSync("config/ci/enrollment.json", "utf8"));
    expect(config.mergeMethod).toBe(DEFAULT_MERGE_METHOD);
    expect(config.deadMethodHandling).toBe("disable-and-enroll");
    expect(config.branchUpdateMode).toBe("queue");
    expect(config.allowedMergeMethods).toEqual(["SQUASH", "REBASE"]);
    expect(config.conflictLabelMode).toBe("confirmed");
    expect(config.squashMessage).toBe("title-and-body");
  });

  it("treats a queued PR as queued even when it reads BEHIND", () => {
    // #5536 answered "already in the queue" while `gh pr view` said BEHIND.
    const state = classifyDeliveryState({
      number: 5536,
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "BEHIND",
      isInMergeQueue: true,
      checksGreen: true,
    });
    expect(state).toBe(DELIVERY_STATES.QUEUED);
    expect(deliveryAdvice(state, 5536)).toContain("do not push");
    expect(deliveryExitCode(state)).toBe(0);
  });

  it("says a green, unqueued PR needs the explicit enqueue", () => {
    const state = classifyDeliveryState({
      number: 5531,
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "BEHIND",
      isInMergeQueue: false,
      checksGreen: true,
      autoMergeRequest: null,
    });
    expect(state).toBe(DELIVERY_STATES.NOT_QUEUED);
    expect(deliveryAdvice(state, 5531)).toContain("enqueuePullRequest");
  });

  it("keeps a draft out of the queue path", () => {
    const state = classifyDeliveryState({
      state: "OPEN",
      isDraft: true,
      mergeStateStatus: "CLEAN",
      isInMergeQueue: false,
    });
    expect(state).toBe(DELIVERY_STATES.DRAFT);
    expect(deliveryAdvice(state)).toContain("never enrolled");
  });

  it("reports red before suggesting an enqueue", () => {
    const state = classifyDeliveryState({
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "BLOCKED",
      isInMergeQueue: false,
      checksGreen: false,
    });
    expect(state).toBe(DELIVERY_STATES.RED);
    expect(deliveryExitCode(state)).toBe(1);
  });

  it("is quiet for a merged or closed PR", () => {
    const state = classifyDeliveryState({ state: "MERGED" });
    expect(state).toBe(DELIVERY_STATES.CLOSED);
    expect(deliveryExitCode(state)).toBe(0);
  });

  it("accepts the GraphQL wrapper shape", async () => {
    // The CLI unwraps `.data.repository.pullRequest`; the classifier itself is
    // shape-agnostic, so this pins the documented payload keys only.
    const pr = {
      number: 1,
      state: "OPEN",
      isDraft: false,
      mergeStateStatus: "UNKNOWN",
      isInMergeQueue: false,
      checksGreen: true,
      autoMergeRequest: { mergeMethod: "REBASE" },
    };
    // A request matching the config method is not dead.
    expect(classifyDeliveryState(pr, { expectedMethod: "REBASE" })).toBe(
      DELIVERY_STATES.NOT_QUEUED,
    );
  });

  it("pins the §11 queue-entry instruction in the delivery doc", () => {
    const doc = readFileSync("docs/agents/gitops.md", "utf8");
    expect(doc).toContain("enqueuePullRequest(input: { pullRequestId: $id })");
    expect(doc).toContain("`gh pr merge <n>` without flags is **not** equivalent");
    expect(doc).toContain("scripts/ci/enrollment/delivery-state-cli.mjs");
  });
});
