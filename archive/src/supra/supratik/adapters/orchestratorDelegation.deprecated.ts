/* @deprecated superseded-by: src/supra/supratik/core/callbackExecution.ts executeScheduleCallbackDirect + direct module legs, src/supra/supratik/core/ledgerSweep.ts, src/supra/supratik/gateway/request.ts trigger-retention handler (#8628 Orchestrator DO exit; zero callers both ways verified by grep) */
/**
 * Canonical live home (#8142 batch cutover, SupraTik 1 (#8370)): this file is
 * the live implementation formerly at src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts;
 * body, selectors/exports and behaviour are unchanged (parity by
 * construction); every importer was rewired to this path in the
 * same PR and the deprecated copy is archived path-mirrored at
 * archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts with a superseded-by marker
 * naming src/supra/supratik/adapters/orchestratorDelegation.ts. Future migration of these rules/
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import type {
  OrchestratorScheduleExecutionStub,
  ScheduleCallbackExecutionResult,
  ScheduledCallbackOutcome,
} from "../core/scheduleCallbackTypes";
import type {
  CopilotCycleExecutionArgs,
  OrchestratorCopilotExecutionStub,
} from "../../../agents/orchestrator/scheduledTasksCopilot";
import type { DoStubLike } from "../../../services/actorGatewayPorts";
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import { actorGateway } from "../../../services/cloudflareActorGateway";

export const scheduledAgentDeprecatedDelegationService = {
  /**
   * Issue #3121 Phase 2 (#3123) — the ledger post function for the
   * shared orchestrator instance (the same stub channel as the
   * goal-lifecycle audit sink), or null when the host binds no
   * ORCHESTRATOR_AGENT. Issue #6101 (step 9, Q6) — the KV
   * `"jobRunRecords"` key is retired: a null post means no ledger
   * at all (reads return [], records return false), never a KV
   * fallback. Pre-cutover KV rows stay in storage, unread.
   *
   * @deprecated #7215 — dead: no caller remains (the ledger rows
   * go through the D1 record adapter now). Superseded by
   * src/data/d1JobRunRecordAdapter.ts (the D1 record adapter).
   * Kept in place (never deleted) so an alarm armed against it keeps
   * resolving.
   */
  ledgerPost(this: ScheduledAgentRuntime): ((req: Request) => Promise<Response>) | null {
    try {
      const stub = actorGateway.stub<DoStubLike>(
        this.host.bindings.orchestratorAgent,
        SHARED_ORCHESTRATOR_INSTANCE,
      );
      return (req: Request) => stub.fetch(req);
    } catch {
      return null;
    }
  },

  /**
   * @deprecated #7215 — the typed stub to the orchestrator's
   * copilot-cycle execution entry point. The cycle runs directly
   * on this host now (`executeCopilotCycleDirect` above). Kept in
   * place (never deleted) so an already-declared Think task keeps
   * resolving; no caller remains.
   */
  async executeCopilotCycleOnOrchestrator(this: ScheduledAgentRuntime, 
    args: CopilotCycleExecutionArgs,
  ): Promise<ScheduledCallbackOutcome> {
    const stub = actorGateway.stub<OrchestratorCopilotExecutionStub>(
      this.host.bindings.orchestratorAgent,
      SHARED_ORCHESTRATOR_INSTANCE,
    );
    return stub.executeCopilotCycle(args);
  },

  /**
   * Issue #3121 (SupraTik phase 1, item 2) — the non-recording domain
   * execution on the shared orchestrator instance. Called from the
   * recording wrapper's run closure, so a missing binding throws
   * inside the run and records a failure rather than a silent skip.
   *
   * @deprecated #7215 — the direct module calls replace this RPC
   * for runResearchSchedule, runWorkflowStage,
   * autoRenewETradeTokens, autonomousMarketScreen,
   * autonomousGoalScreen, autonomousStrategyDiscovery and
   * collectIvHistory. It still carries the remaining executions
   * (autonomousOptionsAnalysis — #7217 blocker; expireStaleOrderDraft
   * and sendScheduledReminder — host-DO tables; the executeAsyncJob
   * and sweepStaleAsyncJobs remote legs and sweepStaleLedgerTasks —
   * R2-dispatch blocker). Kept in place (never deleted).
   */
  async executeScheduleCallbackOnOrchestrator(this: ScheduledAgentRuntime, 
    callback: string,
    payload?: unknown,
  ): Promise<ScheduleCallbackExecutionResult> {
    const stub = actorGateway.stub<OrchestratorScheduleExecutionStub>(
      this.host.bindings.orchestratorAgent,
      SHARED_ORCHESTRATOR_INSTANCE,
    );
    return stub.executeScheduleCallback(callback, payload);
  },

  /**
   * Issue #3121 phase 1, item 1 — forward an execution request to the
   * shared orchestrator instance unchanged (same path, headers, body)
   * and return its response. The orchestrator's routeRequest still
   * serves these paths internally, so the execution runs where its
   * data lives.
   *
   * @deprecated #7215 — the fetch-handler delegation CANNOT be
   * removed yet: `isDelegatedScheduleExecutionPath` still routes
   * trigger-retention, trigger-options-analysis, trigger-discovery
   * and trigger-iv-collection through it, and those executions
   * stay on the orchestrator until their stores move to D1
   * (#7216/#7217 family). This method stays as the deprecated
   * carrier for those four paths; nothing new may ride it.
   */
  async delegateScheduleExecutionToOrchestrator(this: ScheduledAgentRuntime, request: Request): Promise<Response> {
    const url = new URL(request.url);
    const stub = actorGateway.stub<DoStubLike>(
      this.host.bindings.orchestratorAgent,
      SHARED_ORCHESTRATOR_INSTANCE,
    );
    return stub.fetch(
      new Request(`https://agent.internal${url.pathname}${url.search}`, request),
    ) as unknown as Promise<Response>;
  },
};

/**
 * @deprecated #7215 — the tick riders' legacy orchestrator stub
 * fetch (adaptation + corpus-sync), extracted from the agent
 * file with the rest of the deprecated delegations. Superseded
 * by in-process gateway for those two riders (#7615); kept in
 * place, never deleted, until they land.
 */
export function createDeprecatedOrchestratorLegacyFetch(
  orchestratorAgent: DurableObjectNamespace | undefined,
): (request: Request) => Promise<unknown> {
  return (request: Request) =>
    actorGateway
      .stub<DoStubLike>(
        orchestratorAgent as never,
        SHARED_ORCHESTRATOR_INSTANCE,
      )
      .fetch(request);
}
