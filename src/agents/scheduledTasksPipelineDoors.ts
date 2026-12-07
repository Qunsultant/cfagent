/**
 * Issue #6928 (redesign S8) — DO door constructors split out of
 * `scheduledTasksPipeline.ts` so Worker/MCP/service callers that import the
 * pipeline dispatcher or pure pipeline helpers never transitively pull in
 * `cloudflareActorGateway.ts` or DO namespace `.idFromName(...)` calls.
 *
 * Only Agent DO entry points (`ScheduledAgent`, `OrchestratorAgent`) and
 * explicitly allowlisted DO-coupled route shims import this module.
 */
import type { AsyncJobChannel, Env } from "../types";
import type { OrchestratorAgent } from "./orchestrator";
import type { ScreenerAgent, ScreenerRunResult } from "./screener-agent";
import { resolveScreenerAgentName } from "./screenerAgentName";
import type { WorkflowGoalScreenEnvelope } from "./orchestrator/goalScreenDispatch";
import type { ScreenerRunOutcome } from "../services/screenerFollowups";
import type { PipelineGenerateReportDoor } from "../services/canonicalReportLeg";
import type { DeliveryClaimsDoor } from "../services/deliveryClaimsDoor";
import {
  buildScreenerMarketOutcome,
  overlayEngineDelivery,
  type ScreenerStepDeps,
} from "../services/screenerPipelineJobs";
import { actorGateway } from "../services/cloudflareActorGateway";
import { SHARED_ORCHESTRATOR_INSTANCE } from "../security/serviceIdentity";
import type { PipelineDoDoors } from "./scheduledTasksPipeline";

type ScreenerAgentPort = ReturnType<NonNullable<ScreenerStepDeps["agentFor"]>>;

function screenerOrchestratorDoor(env: Env): OrchestratorAgent {
  if (!env.ORCHESTRATOR_AGENT) {
    throw new Error(
      "SCREENER_ORCHESTRATOR_UNBOUND: the screener store/deliver doors need the ORCHESTRATOR_AGENT binding — refusing an unwired door.",
    );
  }
  return actorGateway.stub<OrchestratorAgent>(
    env.ORCHESTRATOR_AGENT,
    SHARED_ORCHESTRATOR_INSTANCE,
  ) as unknown as OrchestratorAgent;
}

function screenerAgentStub(env: Env, userLogin: string): ScreenerAgentPort {
  if (!env.SCREENER_AGENT) {
    throw new Error(
      "SCREENER_AGENT_UNBOUND: the screener steps need the SCREENER_AGENT binding — refusing an unwired agent.",
    );
  }
  const id = env.SCREENER_AGENT.idFromName(resolveScreenerAgentName(env, userLogin));
  return env.SCREENER_AGENT.get(id) as unknown as ScreenerAgentPort;
}

function buildStoreDoor(env: Env): ScreenerStepDeps["storeReport"] {
  return async (payload, userLogin, opts) => {
    const orchestrator = screenerOrchestratorDoor(env);
    if (opts?.goalScreen) {
      return orchestrator.recordWorkflowGoalScreenReport(
        payload as WorkflowGoalScreenEnvelope,
        userLogin,
      );
    }
    await orchestrator.recordWorkflowScreenReport(payload as ScreenerRunResult);
  };
}

export function buildDeliverDoor(env: Env): ScreenerStepDeps["deliverOutcome"] {
  return async (payload, userLogin, opts) => {
    const orchestrator = screenerOrchestratorDoor(env);
    if (opts?.goalScreen) {
      if (opts.goalScreen.stageChain) {
        const envelope = payload as WorkflowGoalScreenEnvelope;
        const result = envelope.result;
        const goalOutcome: ScreenerRunOutcome = {
          kind: "goal",
          trigger: envelope.trigger === "scheduled" ? "scheduled" : "manual",
          success: true,
          pdfKeys: [],
          thesis: `Goal screen — ${result.goalKind}`,
          matchedCount: result.counts.hits,
          totalScanned:
            (result.counts.stocksScanned ?? 0) + (result.counts.optionsUnderlyingsScanned ?? 0),
          deliverViaChain: true,
          ...(opts.canonicalReportId ? { canonicalReportId: opts.canonicalReportId } : {}),
          ...(opts.goalScreen.emailTo ? { emailTo: opts.goalScreen.emailTo } : {}),
          ...(opts.goalScreen.slackChannel ? { slackChannel: opts.goalScreen.slackChannel } : {}),
          ...(opts.goalScreen.deliver && opts.goalScreen.deliver.length > 0
            ? {
                deliveryChannels: opts.goalScreen.deliver.filter(
                  (c): c is AsyncJobChannel => c === "slack" || c === "email" || c === "webhook",
                ),
              }
            : {}),
          stageChain: opts.goalScreen.stageChain,
          ...(opts.goalScreen.yahooDataMode
            ? { yahooDataMode: opts.goalScreen.yahooDataMode }
            : {}),
        };
        await orchestrator.deliverWorkflowScreenOutcome(
          goalOutcome,
          userLogin,
          opts?.deliveryId ?? `workflow:${(payload as { jobId?: string }).jobId ?? "unknown"}`,
          opts?.chainId,
        );
        return;
      }
      await orchestrator.deliverWorkflowGoalScreenOutcome(
        payload as WorkflowGoalScreenEnvelope,
        userLogin,
        opts.goalScreen.deliver ?? [],
        opts.goalScreen.emailTo,
      );
      return;
    }
    const outcome = overlayEngineDelivery(
      buildScreenerMarketOutcome(payload as Record<string, unknown>, env.APP_BASE_URL),
      opts?.delivery,
      opts?.stageChain,
    );
    await orchestrator.deliverWorkflowScreenOutcome(
      outcome,
      userLogin,
      opts?.deliveryId ?? `workflow:${(payload as { jobId?: string }).jobId ?? "unknown"}`,
      opts?.chainId,
    );
  };
}

function optionsChainOrchestratorDoor(env: Env): {
  recordPipelineGenerateReport: PipelineGenerateReportDoor["recordPipelineGenerateReport"];
  recordOptionsServeSummary: (outcome: ScreenerRunOutcome & { userLogin?: string }) => Promise<boolean>;
  deliverWorkflowScreenOutcome: (
    payload: unknown,
    userLogin: string,
    deliveryId: string,
    chainId?: string,
  ) => Promise<void>;
} {
  if (!env.ORCHESTRATOR_AGENT) {
    throw new Error(
      "OPTIONS_CHAIN_ORCHESTRATOR_UNBOUND: the options-chain store/deliver doors need the ORCHESTRATOR_AGENT binding — refusing an unwired door.",
    );
  }
  return actorGateway.stub<{
    recordPipelineGenerateReport: PipelineGenerateReportDoor["recordPipelineGenerateReport"];
    recordOptionsServeSummary: (outcome: ScreenerRunOutcome & { userLogin?: string }) => Promise<boolean>;
    deliverWorkflowScreenOutcome: (
      payload: unknown,
      userLogin: string,
      deliveryId: string,
      chainId?: string,
    ) => Promise<void>;
  }>(env.ORCHESTRATOR_AGENT, SHARED_ORCHESTRATOR_INSTANCE);
}

/** Agent-side ScreenerAgent door injected into ScheduledTasksService (#6930). */
export function createScreenerAgentDoor(
  env: Env,
): (userLogin?: string) => ScreenerAgent {
  return (userLogin?: string) =>
    actorGateway.stub<ScreenerAgent>(
      (env as any).SCREENER_AGENT,
      resolveScreenerAgentName(env, userLogin),
    );
}

/** Construct DO-resident doors injected by Agent DO hosts (`ScheduledAgent`). */
export function createPipelineDoDoors(env: Env): PipelineDoDoors {
  return {
    deliveryClaimsDoor: () =>
      actorGateway.stub<DeliveryClaimsDoor>(
        env.ORCHESTRATOR_AGENT,
        SHARED_ORCHESTRATOR_INSTANCE,
      ),
    screenerAgentFor: (userLogin) => screenerAgentStub(env, userLogin),
    storeReport: buildStoreDoor(env),
    deliverOutcome: buildDeliverDoor(env),
    optionsChainStoreReport: (input) =>
      optionsChainOrchestratorDoor(env).recordPipelineGenerateReport(input),
    optionsChainRecordServeReport: (outcome) =>
      optionsChainOrchestratorDoor(env).recordOptionsServeSummary(outcome),
    optionsChainDeliverOutcome: (payload, userLogin, deliveryId, chainId) =>
      optionsChainOrchestratorDoor(env).deliverWorkflowScreenOutcome(
        payload,
        userLogin,
        deliveryId,
        chainId,
      ),
  };
}
