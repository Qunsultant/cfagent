/**
 * SupraTik adapters — DO (DEPRECATED, #7215).
 *
 * The Durable Object adapters the engine used to read through.
 * Deprecated in place, never deleted (gitops §22): they exist so
 * the host adapter can keep wiring the DO transport where no
 * Worker/D1 door exists yet, and so the open decisions in #7215
 * name exactly what still rides them. Superseded by ./d1.ts (the
 * D1 adapters) and ../ports/ (the ports) — new code imports those.
 *
 * What still rides a DO adapter, and its exit:
 * - `createDeprecatedDoBudgetCheckPort` — the PaymentsAgent stub
 *   budget check. Exit: #7231 (ledger read/write to D1).
 * - `createDeprecatedDoTickDispatchPort` — the orchestrator stub
 *   fetch the tick riders dispatch through. Exit: in-process doors
 *   for the five rider routes + the outcome recorder.
 * - `DoSqliteUnifiedScheduleStore` — the DO-sql schedule store
 *   class. Exit: none needed — the store is D1-only already;
 *   this class is retained for tests/dev without AGENT_DB.
 *
 * Nothing new may import from this module. New code imports the
 * D1 adapters (./d1.ts) or the ports (../ports/).
 */
import type { Env } from "../../../types";
import { actorGateway } from "../../../services/cloudflareActorGateway";
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import type { BudgetCheckPort } from "../ports/budget";
import type { TickDispatchPort } from "../ports/tick";
import type { DoStubLike } from "../../../services/actorGatewayPorts";

export {
  DoSqliteUnifiedScheduleStore,
} from "../../../data/doSqliteUnifiedScheduleAdapter";

/**
 * @deprecated #7215 — the budget check through the PaymentsAgent
 * DO stub. Kept only until #7231 moves the ledger read/write to
 * D1 (D1 `mas_transactions` is currently unwritten; a D1-native
 * derivation today would report zero spend and fail OPEN on
 * money). Fail-closed like the stub: any error denies.
 */
export function createDeprecatedDoBudgetCheckPort(
  env: Env,
): BudgetCheckPort {
  return {
    check: async (input) => {
      try {
        const payments = actorGateway.paymentsStub(
          (env as unknown as { PAYMENTS_AGENT?: unknown }).PAYMENTS_AGENT as never,
        );
        return await payments.budgetCheck({
          operation: input.operation,
          amountCents: input.amountCents,
          agentId: input.agentId,
        });
      } catch (err) {
        return {
          allowed: false,
          reason: `budget check error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    },
  };
}

/**
 * @deprecated #7215 — the tick dispatch through the shared
 * OrchestratorAgent stub fetch. Kept only until the five rider
 * routes (reflection, adaptation, corpus-sync, reports-index-
 * backfill, lifecycle digest) and the scheduled-job-outcome
 * recorder have in-process doors. The transport is the host
 * adapter's choice, never the engine's.
 */
export function createDeprecatedDoTickDispatchPort(
  env: Env,
): TickDispatchPort {
  const stub = actorGateway.stub<DoStubLike>(
    (env as unknown as { ORCHESTRATOR_AGENT?: unknown }).ORCHESTRATOR_AGENT as never,
    SHARED_ORCHESTRATOR_INSTANCE,
  );
  return (request: Request) => stub.fetch(request) as unknown as Promise<unknown>;
}
