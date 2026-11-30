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
import { actorGateway } from "../services/cloudflareActorGateway";
import { SHARED_ORCHESTRATOR_INSTANCE } from "../security/serviceIdentity";
import type {
  ResearchStepDeps,
} from "../services/researchPipelineJobs";
import {
  researchDispatchRefusal,
  type ResearchDispatchTarget,
} from "./researchScreenEngine";
import type { ResearchFeedStageOutput } from "../services/researchFeedHandoff";
import type { ResearchEnrichStageOutput } from "../services/researchEnrichHandoff";
import type { ResearchEvaluation, ResearchReport } from "../services/researchPipeline";

interface OrchestratorResearchDoor {
  runResearchStage(input: {
    stage: "feed" | "enrich";
    runId: string;
    userLogin?: string;
    trigger?: "manual" | "scheduled";
    feed?: ResearchFeedStageOutput;
    brokerId?: string;
    mode?: string;
  }): Promise<ResearchFeedStageOutput | ResearchEnrichStageOutput>;
  runResearchEvaluate(input: { runId: string; userLogin?: string }): Promise<ResearchEvaluation | null>;
  runResearchAndPublish(
    trigger: "manual" | "scheduled",
    userLogin?: string,
    selection?: {
      brokerId?: string;
      mode?: string;
      runId?: string;
      stage?: "analyze" | "generate" | "deliver";
      report?: ResearchReport;
      publication?: unknown;
    },
  ): Promise<{ success: boolean; error?: string; report?: unknown }>;
}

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
  // Resolve lazily: building the deps must not require the binding, only using a stage does.
  const door = () =>
    actorGateway.stub<OrchestratorResearchDoor>(
      env.ORCHESTRATOR_AGENT,
      SHARED_ORCHESTRATOR_INSTANCE,
    );

  return {
    requireStageInputs: true,
    runFeedStage: async (input) =>
      (await door().runResearchStage({
        stage: "feed",
        runId: input.runId,
        userLogin: input.userLogin,
        trigger: input.trigger,
        ...(input.brokerId ? { brokerId: input.brokerId } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
      })) as ResearchFeedStageOutput,
    runEnrichStage: async (input) =>
      (await door().runResearchStage({
        stage: "enrich",
        runId: input.runId,
        userLogin: input.userLogin,
        trigger: input.trigger,
        feed: input.feed,
        ...(input.brokerId ? { brokerId: input.brokerId } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
      })) as ResearchEnrichStageOutput,
    runOodaAnalysis: async (input) => {
      const result = await door().runResearchAndPublish(input.trigger, input.userLogin, {
        runId: input.runId,
        stage: "analyze",
        ...(input.feed ? { feed: input.feed } : {}),
        ...(input.enrich ? { enrich: input.enrich } : {}),
        ...(input.brokerId ? { brokerId: input.brokerId } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
      });
      if (!result.success || !result.report) {
        throw new Error(result.error ?? "research_stage_failed: analyze.ooda did not return a report.");
      }
      return result.report as ResearchReport;
    },
    runGenerateStage: async (input) => {
      const result = await door().runResearchAndPublish("manual", input.userLogin, {
        runId: input.runId,
        stage: "generate",
        report: input.report,
      });
      if (!result.success) {
        throw new Error(result.error ?? "research_stage_failed: generate did not complete.");
      }
      return result;
    },
    runDeliverStage: async (input) => {
      const result = await door().runResearchAndPublish("manual", input.userLogin, {
        runId: input.runId,
        stage: "deliver",
        report: input.report,
        publication: input.publication,
      });
      if (!result.success) {
        throw new Error(result.error ?? "research_stage_failed: deliver did not complete.");
      }
      return result;
    },
    runEvaluateStage: async (input) =>
      door().runResearchEvaluate({ runId: input.runId, userLogin: input.userLogin }),
  };
}

/**
 * Issue #6040 — the dispatch target for a host that reaches the agent over the
 * orchestrator door (the Worker's `/mcp` route). It reuses the door stage deps
 * above and adds the one thing the stage list cannot express: the whole-run
 * publish entry the direct-rollback path executes. Both slots call the SAME
 * `runResearchAndPublish` the manual route calls — no second dispatcher, and
 * no literal receipt. Dispatch-direction only (#6699): a run this target
 * starts on the workflow residency executes through the workflow deps, which
 * refuse by name until the research D1 rebind (#6892) lands.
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
  return {
    researchDeps: createDoorResearchStepDeps(env),
    execute: async (ctx) => {
      if (!ctx?.runId) {
        throw researchDispatchRefusal(
          "the run id is required to dispatch a research run; nothing was started.",
        );
      }
      const result = await actorGateway
        .stub<OrchestratorResearchDoor>(
          env.ORCHESTRATOR_AGENT,
          SHARED_ORCHESTRATOR_INSTANCE,
        )
        .runResearchAndPublish(owner.trigger, owner.userLogin, {
          runId: ctx.runId,
          ...(owner.brokerId ? { brokerId: owner.brokerId } : {}),
          ...(owner.mode ? { mode: owner.mode } : {}),
          ...(ctx.feed ? { feed: ctx.feed } : {}),
          ...(ctx.enrich ? { enrich: ctx.enrich } : {}),
          ...(ctx.deferPublication ? { stage: "analyze" as const } : {}),
        });
      return { ...result };
    },
  };
}
