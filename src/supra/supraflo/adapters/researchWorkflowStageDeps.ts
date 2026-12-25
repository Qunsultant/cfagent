/**
 * Issues #6092 / #6093 — the production OODA stage dependencies for the
 * JobPipelineWorkflow residency.
 *
 * Issue #6892 — the research D1 rebind has landed: the workflow deps
 * now compute all six stages through D1 ports
 * (`createWorkflowResearchStageServices`), so workflow residency
 * no longer refuses them. The D1 research stores (in the generated
 * Drizzle SQL `0000_initial_schema`, #7279) are the only persistence
 * the stages touch; no ResearchExecutor / Orchestrator DO stub is wired
 * anywhere in the path (#6699).
 *
 * The door-backed deps remain a refusing builder: the door route
 * was never wired (it delegated to the refusing workflow builder
 * while claiming a door), and dispatch-direction callers use the
 * D1 workflow deps or the in-process agent deps (#6040) instead.
 *
 * `requireStageInputs` is on: the analyze stage must consume the engine-persisted
 * feed + enrich outputs (they travel through `ctx.input`), and a missing one is a
 * coded stage-input failure — never a silent re-fetch in the workflow residency.
 */
import type { Env } from "../../../types";
import type {
  ResearchStepDeps,
} from "./researchPipelineJobs";
import { createResearchStorePortsFromD1 } from "../../../data/createResearchStoreD1Ports";
import { createResearchTaskLedgerFromD1 } from "../../../data/createResearchTaskLedger";
import { createWorkflowResearchStageServices } from "../../../services/researchWorkflowStageServices";
import {
  type ResearchDispatchTarget,
} from "../../../workflows/researchScreenEngine";

function researchD1StoreUnbound(stage: string): Error {
  return new Error(
    `research_d1_store_unbound: research stage "${stage}" cannot compute in workflow residency — the D1 research stores are unbound (no AGENT_DB binding); the run was refused rather than falling back to the ResearchExecutor DO (#6892)`,
  );
}

function researchStageDoorUnwired(stage: string): Error {
  return new Error(
    `RESEARCH_STAGE_DOOR_UNWIRED: research stage "${stage}" cannot run through the door — no door-backed stage execution was ever wired (the builder delegated to the workflow refusal while claiming a door); dispatch-direction callers use the D1 workflow deps (#6892) or the in-process agent deps (#6040) (#6892)`,
  );
}

/**
 * Issue #6892 — the workflow-resident research deps: the six stage
 * bodies over the D1 research ports. When the D1 stores are
 * unbound the stages refuse by name rather than falling back to
 * the ResearchExecutor DO.
 */
export function createWorkflowResearchStepDeps(env: Env): ResearchStepDeps {
  const stores = createResearchStorePortsFromD1(env);
  const ledger = createResearchTaskLedgerFromD1(env);
  if (!stores || !ledger) {
    return {
      requireStageInputs: true,
      runFeedStage: async () => {
        throw researchD1StoreUnbound("feed");
      },
      runEnrichStage: async () => {
        throw researchD1StoreUnbound("enrich");
      },
      runOodaAnalysis: async () => {
        throw researchD1StoreUnbound("analyze");
      },
      runGenerateStage: async () => {
        throw researchD1StoreUnbound("generate");
      },
      runDeliverStage: async () => {
        throw researchD1StoreUnbound("deliver");
      },
      runEvaluateStage: async () => {
        throw researchD1StoreUnbound("evaluate");
      },
    };
  }
  return createWorkflowResearchStageServices({ stores, ledger, env });
}

/**
 * The door-backed research deps for dispatch-direction callers
 * (the Worker MCP dispatch target's inline execution): the door
 * route was never wired, so every stage refuses by name with the
 * door gap named. Not a workflow-resident builder — residency
 * uses createWorkflowResearchStepDeps above.
 */
export function createDoorResearchStepDeps(_env: Env): ResearchStepDeps {
  return {
    requireStageInputs: true,
    runFeedStage: async () => {
      throw researchStageDoorUnwired("feed");
    },
    runEnrichStage: async () => {
      throw researchStageDoorUnwired("enrich");
    },
    runOodaAnalysis: async () => {
      throw researchStageDoorUnwired("analyze");
    },
    runGenerateStage: async () => {
      throw researchStageDoorUnwired("generate");
    },
    runDeliverStage: async () => {
      throw researchStageDoorUnwired("deliver");
    },
    runEvaluateStage: async () => {
      throw researchStageDoorUnwired("evaluate");
    },
  };
}

/**
 * Issue #6929 (Epic #6928, Slice 1) — Workflows never dispatch back into
 * Durable Objects. Issue #6892 — dispatch now runs through the D1
 * workflow deps: `execute` calls the D1 analyze stage and returns
 * the bare report (the `dispatchResearchEngineRun` wrapper unwraps
 * publish envelopes; a bare report passes through unchanged).
 */
export function createWorkflowResearchDispatch(
  env: Env,
  owner: {
    userLogin: string;
    trigger: "manual" | "scheduled";
    brokerId?: string;
    mode?: string;
  },
): ResearchDispatchTarget {
  const researchDeps = createWorkflowResearchStepDeps(env);
  return {
    researchDeps,
    execute: async (ctx) => {
      const report = await researchDeps.runOodaAnalysis({
        runId: ctx?.runId ?? "",
        userLogin: owner.userLogin,
        trigger: owner.trigger,
        ...(owner.brokerId ? { brokerId: owner.brokerId } : {}),
        ...(owner.mode ? { mode: owner.mode } : {}),
        ...(ctx?.feed ? { feed: ctx.feed } : {}),
        ...(ctx?.enrich ? { enrich: ctx.enrich } : {}),
        ...(ctx?.deferPublication !== undefined
          ? { deferPublication: ctx.deferPublication }
          : {}),
      });
      return report as Record<string, unknown>;
    },
  };
}
