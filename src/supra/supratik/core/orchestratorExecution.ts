/**
 * SupraTik core — the orchestrator execution door (live).
 *
 * Archive-all (domain C): the delegations file
 * (`archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts`)
 * is archived, superseded by the direct doors; every leg with a
 * direct door moved to it
 * (autonomousOptionsAnalysis / expireStaleOrderDraft /
 * sendScheduledReminder / sweepStaleLedgerTasks run in process
 * through core/callbacks.ts; trigger-retention serves on the
 * firing host; the adaptation tick rider runs its route handler
 * in process, core/tick.ts; ledgerPost and
 * executeCopilotCycleOnOrchestrator had zero callers and are
 * gone with the archive).
 *
 * Two legs remain on this door, named with their exact blockers
 * (#7215/#7614/#7615 decisions, narrowed):
 * - `executeAsyncJob` / `sweepStaleAsyncJobs` for rows minted
 *   under the orchestrator's session scope: async-job rows are
 *   session-scoped by the minting host's instance id, and the
 *   http-request job capability re-enters the orchestrator's
 *   routeRequest, which has no Worker/ScheduledAgent equivalent.
 *   Successor: async-job session unification plus a Worker route
 *   dispatch door; then these executions run on the firing host
 *   like every other callback.
 * - the corpus-sync tick rider: corpus document metadata lives
 *   in the orchestrator instance's DO storage KV
 *   (`putKnowledgeDoc`/`runCorpusSync` record store), with no D1
 *   home yet. Successor: a D1 corpus record store; then the
 *   rider calls the knowledge-corpus handler in process like
 *   adaptation does.
 *
 * Nothing new may ride this door.
 */
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import { actorGateway } from "../../../services/cloudflareActorGateway";
import type { DoStubLike } from "../../../services/actorGatewayPorts";
import type {
  OrchestratorScheduleExecutionStub,
  ScheduleCallbackExecutionResult,
} from "../../../agents/orchestrator/scheduledCallbacks";

/**
 * The non-recording domain execution on the shared orchestrator
 * instance, for the session-scoped async-job legs named above.
 * Called from the recording wrapper's run closure, so a missing
 * binding throws inside the run and records a failure rather
 * than a silent skip.
 */
export async function executeScheduleCallbackOnOrchestrator(
  orchestratorAgent: DurableObjectNamespace | undefined,
  callback: string,
  payload?: unknown,
): Promise<ScheduleCallbackExecutionResult> {
  const stub = actorGateway.stub<OrchestratorScheduleExecutionStub>(
    orchestratorAgent as never,
    SHARED_ORCHESTRATOR_INSTANCE,
  );
  return stub.executeScheduleCallback(callback, payload);
}

/**
 * The tick riders' orchestrator stub fetch, for the corpus-sync
 * rider only (blocker named above).
 */
export function createOrchestratorLegacyFetch(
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
