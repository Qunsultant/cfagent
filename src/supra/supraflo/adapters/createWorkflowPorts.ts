/**
 * Issue #1737 — the workflow composition root. This is the
 * ONLY module (besides the provider adapter and the workflow
 * class) that touches the workflow binding: it reads the
 * binding out of the environment and builds the provider
 * adapter around it. Domain code imports this helper and the
 * port types, never a binding.
 *
 * Bindings (both required, both fail-open to legacy behavior):
 *  - JOB_PIPELINE_WORKFLOW: the generic workflow host binding
 *    (#6836 — screens dispatch through JobPipelineWorkflow).
 *    Absence means
 *    no workflow ports at all (null) — callers keep their
 *    legacy behavior (the synchronous screen).
 *  - AGENT_DB: the projection store. The workflow path
 *    records its job rows and journal through it; without it
 *    the path cannot report progress, so the composition
 *    root returns null rather than running blind. A provider
 *    workflow must never be silently replaced by the
 *    in-memory adapter in production — that would lie about
 *    durability — so the in-memory adapter is constructed
 *    explicitly by its users (tests, local development),
 *    never here.
 */

import { CfWorkflowAdapter, type WorkflowBindingLike } from "./cfWorkflowAdapter";
import {
  prepareScreenDispatch,
  screenDispatchDepsForEnv,
} from "../../../workflows/screenDispatch";
import { loadFeedJobConfigSnapshotOrDefaults } from "@supra/tap";
import type { Env } from "../../../types";
import type { WorkflowPort } from "../ports/workflowPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraflo/adapters/createWorkflowPorts",
});


export interface WorkflowEnv {
  JOB_PIPELINE_WORKFLOW?: unknown;
  AGENT_DB?: unknown;
}

function asWorkflowBinding(value: unknown): WorkflowBindingLike | null {
  if (
    value &&
    typeof value === "object" &&
    typeof (value as { create?: unknown }).create === "function" &&
    typeof (value as { get?: unknown }).get === "function"
  ) {
    return value as WorkflowBindingLike;
  }
  return null;
}

/**
 * Build workflow ports from the worker environment, or null
 * when the workflow binding or the projection store is not
 * configured. A malformed binding (present but without
 * create/get) also yields null, with a warning — callers
 * fall back to legacy behavior rather than crashing.
 */
/**
 * Issue #2065: why the port cannot be built, as a stable code the
 * callers put in their failure responses — so an operator can tell a
 * missing binding from a rejected start without reading worker logs.
 */
export type WorkflowPortsUnavailableReason = "workflow_binding_unavailable" | "projection_store_unavailable";

export function workflowPortsUnavailableReason(
  env: WorkflowEnv,
): WorkflowPortsUnavailableReason | null {
  if (!asWorkflowBinding(env.JOB_PIPELINE_WORKFLOW)) return "workflow_binding_unavailable";
  if (!env.AGENT_DB) return "projection_store_unavailable";
  return null;
}

export function createWorkflowPorts(env: WorkflowEnv): WorkflowPort | null {
  const binding = asWorkflowBinding(env.JOB_PIPELINE_WORKFLOW);
  if (!binding) {
    if (env.JOB_PIPELINE_WORKFLOW) {
      structuredLog.warn("createWorkflowPorts.workflow_binding_malformed", {
        message: "[workflows] JOB_PIPELINE_WORKFLOW binding is present but has no create/get capability — workflow ports unavailable.",
      });
    }
    return null;
  }
  if (!env.AGENT_DB) {
    structuredLog.warn("createWorkflowPorts.projection_store_unbound", {
      message: "[workflows] AGENT_DB is not bound — workflow job projection unavailable, workflow ports unavailable.",
    });
    return null;
  }
  // Issue #6836 — the adapter prepares each dispatch (ND
  // admission/head, per-run job definition, command
  // artifact) against the D1 stores before starting the
  // generic host instance.
  // #6799 — the feed-job config resolves once per dispatch
  // and rides the dispatch deps, so the run shares one
  // snapshot; a transport failure reading the rows degrades
  // to env + file defaults (logged, never fails the dispatch).
  return new CfWorkflowAdapter(binding, async (command) => {
    const feedJobConfig = await loadFeedJobConfigSnapshotOrDefaults(
      env as Env,
      (err) =>
        structuredLog.warn(
          "createWorkflowPorts.feed_job_config_load_failed",
          {
            message: `[workflows] feed-job config could not be read — dispatching this screen on env + file defaults: ${err instanceof Error ? err.message : String(err)}`,
          },
        ),
    );
    return prepareScreenDispatch(
      screenDispatchDepsForEnv(env as Env, command.userLogin, feedJobConfig),
      command,
    );
  });
}
