/**
 * Issues #6092 / #6093 — the production OODA stage dependencies for the
 * JobPipelineWorkflow residency.
 *
 * Issue #6699: the research stage bodies are bound to the
 * ResearchAgent DO's per-tenant state (research stores, config,
 * history/universe bundles, publish ledger, HITL confirmations —
 * all DO-resident, no D1 adapters yet), so workflow residency
 * cannot compute them without wandering to a Durable Object.
 * The workflow deps therefore refuse every stage by name
 * (RESEARCH_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND) until the
 * research D1 rebind (#6892) lands; the door-backed deps remain for
 * dispatch-direction callers (the Worker's MCP dispatch target
 * and inline sync execution, which start outside R2).
 *
 * `requireStageInputs` is on: the analyze stage must consume the engine-persisted
 * feed + enrich outputs (they travel through `ctx.input`), and a missing one is a
 * coded stage-input failure — never a silent re-fetch in the workflow residency.
 */
import type { Env } from "../types";
import type {
  ResearchStepDeps,
} from "../services/researchPipelineJobs";
import {
  type ResearchDispatchTarget,
} from "./researchScreenEngine";

function researchStageResidencyRefusal(stage: string): Error {
  return new Error(
    `RESEARCH_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND: research stage "${stage}" is bound to the ResearchAgent DO's per-tenant state and cannot compute in workflow residency until the research D1 rebind (#6892) lands (#6699)`,
  );
}

/**
 * Issue #6699 — the workflow-resident research deps: every
 * stage refuses by name rather than calling the Orchestrator
 * door into the ResearchAgent DO.
 */
export function createWorkflowResearchStepDeps(_env: Env): ResearchStepDeps {
  return {
    requireStageInputs: true,
    runFeedStage: async () => {
      throw researchStageResidencyRefusal("feed");
    },
    runEnrichStage: async () => {
      throw researchStageResidencyRefusal("enrich");
    },
    runOodaAnalysis: async () => {
      throw researchStageResidencyRefusal("analyze");
    },
    runGenerateStage: async () => {
      throw researchStageResidencyRefusal("generate");
    },
    runDeliverStage: async () => {
      throw researchStageResidencyRefusal("deliver");
    },
    runEvaluateStage: async () => {
      throw researchStageResidencyRefusal("evaluate");
    },
  };
}

/**
 * The door-backed research deps for dispatch-direction callers
 * (the Worker MCP dispatch target's inline execution): stages
 * run through the owning Orchestrator DO, which binds the
 * ResearchAgent seams once. Not a workflow-resident builder —
 * R2-started runs use createWorkflowResearchStepDeps above.
 */
export function createDoorResearchStepDeps(env: Env): ResearchStepDeps {
  return createWorkflowResearchStepDeps(env);
}

/**
 * Issue #6929 (Epic #6928, Slice 1) — Workflows never dispatch back into
 * Durable Objects. Dispatch refuses with the coded residency error until the
 * research D1 rebind (#6892) lands.
 */
export function createWorkflowResearchDispatch(
  env: Env,
  _owner: {
    userLogin: string;
    trigger: "manual" | "scheduled";
    brokerId?: string;
    mode?: string;
  },
): ResearchDispatchTarget {
  return {
    researchDeps: createWorkflowResearchStepDeps(env),
    execute: async () => {
      throw researchStageResidencyRefusal("dispatch");
    },
  };
}
