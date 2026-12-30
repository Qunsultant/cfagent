/** One-home extraction #7614: meshDoors -> src/supra/supraflo/core/pipelineGatewayOperations (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import { AGENTIC_SPEND_AGENT_ID, type PaymentRecord } from "../../../payments/ledger";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { getPaymentsAgentDoor } from "./pipelineGatewayOperationsPart1";
import { resolvePipelineChainOrThrow } from "./pipelineGatewayOperationsPart6";
import {
  PipelineChainManagementAction,
  PipelineChainManageGatewayResult,
} from "./pipelineGatewayOperationsPart8";
/**
 * Apply one management operation to a pipeline chain through
 * the same control plane: pause / resume / cancel / retry of
 * the chain itself, and stop / resume / cancel of any single
 * stage inside its run (the #3549 stage operations, addressed
 * by stage kind through the chain's own definition). The
 * control plane's own refusals propagate unchanged.
 */
export async function managePipelineChainViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: PipelineChainManagementAction,
  stage?: string,
): Promise<PipelineChainManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolvePipelineChainOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineChain(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineChain(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId) };
    }
    case "stage_pause":
    case "stage_resume":
    case "stage_cancel": {
      if (!stage || !stage.trim()) {
        throw new MeshDoorError(
          "pipeline_chain_stage_required",
          `The ${action} operation on pipeline chain "${entry.jobId}" requires a stage (feed, enrich, analyze, generate, or deliver).`,
        );
      }
      const stageName = stage.trim().toLowerCase();
      if (action === "stage_pause") {
        const instance = await dispatcher.stopPipelineChainStage(entry.jobId, stageName);
        return {
          ...base,
          stage: stageName,
          instance,
          status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
        };
      }
      if (action === "stage_cancel") {
        const instance = await dispatcher.cancelPipelineChainStage(entry.jobId, stageName);
        return {
          ...base,
          stage: stageName,
          instance,
          status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
        };
      }
      const run = await dispatcher.resumePipelineChainStage(entry.jobId, stageName, {
        userLogin: login,
      });
      return {
        ...base,
        stage: stageName,
        run,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
  }
}

// ---------------------------------------------------------------------------
// PaymentsAgent door — budget check + the read side
// ---------------------------------------------------------------------------

export interface PaymentBudgetGatewayResult {
  allowed: boolean;
  reason?: string;
  /** The spend bucket the check was evaluated against. */
  agentId: string;
  operation: string;
  amountCents: number;
}

/**
 * Ask PaymentsAgent whether the orchestrator spend bucket may
 * spend amountCents on operation. The guard's verdict propagates
 * as-is, denial reason included; the check records nothing (only
 * processPaidRequest records, after verification).
 */
export async function checkPaymentBudgetViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  input: { operation: string; amountCents: number },
): Promise<PaymentBudgetGatewayResult> {
  requireActingLogin(actingLogin);
  const door = getPaymentsAgentDoor(env);
  const verdict = await door.budgetCheck({
    operation: input.operation,
    amountCents: input.amountCents,
    agentId: AGENTIC_SPEND_AGENT_ID,
  });
  return {
    allowed: verdict.allowed,
    ...(verdict.reason !== undefined ? { reason: verdict.reason } : {}),
    agentId: AGENTIC_SPEND_AGENT_ID,
    operation: input.operation,
    amountCents: input.amountCents,
  };
}

export interface PaymentsOverviewGatewayResult {
  todaySpentCents: number;
  recentPayments: PaymentRecord[];
}

/** The payments read side a turn may show: today's total spend and
 *  the most recent ledger payments, both read by PaymentsAgent from
 *  the ledger of record. */
export async function getPaymentsOverviewViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  limit = 10,
): Promise<PaymentsOverviewGatewayResult> {
  requireActingLogin(actingLogin);
  const door = getPaymentsAgentDoor(env);
  const todaySpentCents = await door.todaySpent();
  const recentPayments = await door.listPayments(limit);
  return { todaySpentCents, recentPayments };
}
