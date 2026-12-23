// @vitest-environment node
/**
 * Issue #6739 — the workflow run builds its deps under the run owner.
 *
 * `ScreenerScreenWorkflow` (the call site #6739 named) was retired by
 * #6836; its successor `JobPipelineWorkflow.run` threads
 * `event.payload.userLogin` into `createJobPipelineWorkflowDeps`, and
 * the screen dispatch (`screenDispatchDepsForEnv`) requires the
 * command's login and threads it the same way. What no pin proved is
 * the call-site wiring itself: a regression dropping the payload login
 * would silently fall back to the service login for per-login
 * providers. This pin guards the seam `workflowDepsOptsForPayload`
 * that `JobPipelineWorkflow.run` uses — the run owner must ride the
 * deps, never silently drop.
 */
import { describe, expect, it } from "vitest";
import type { Env } from "../src/types";
import {
  createJobPipelineWorkflowDeps,
  workflowDepsOptsForPayload,
} from "../src/supra/supraflo/adapters/jobPipelineWorkflow";

describe("#6739 workflow run owner threading", () => {
  it("maps a payload login into the deps opts", () => {
    expect(workflowDepsOptsForPayload({ userLogin: "owner@example.com" })).toEqual({
      userLogin: "owner@example.com",
    });
  });

  it("maps a payload without a login to no owner opt", () => {
    expect(workflowDepsOptsForPayload({})).toEqual({});
  });

  it("maps an empty login to no owner opt", () => {
    expect(workflowDepsOptsForPayload({ userLogin: "" })).toEqual({});
  });

  it("the deps factory accepts the mapped opts and builds the registry", () => {
    const deps = createJobPipelineWorkflowDeps(
      { AGENT_DB: {} } as unknown as Env,
      workflowDepsOptsForPayload({ userLogin: "owner@example.com" }),
    );
    expect(deps.steps).toBeDefined();
  });
});
