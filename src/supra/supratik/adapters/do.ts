/**
 * SupraTik adapters — former DO adapters, #7530 DO-exit form.
 *
 * - Budget check: D1-native. Guard state is derived from the D1
 *   `mas_transactions` ledger (createOrmFamilyPorts) via
 *   deriveBudgetGuardState, restored into BudgetGuard with the
 *   caller-supplied allowlist (GUARD_ALLOWLIST's one home stays
 *   with its owner; this adapter does not duplicate it).
 *   Fail-closed: unbound AGENT_DB, a missing agentId, or any
 *   ledger error denies — never an allowance, never a DO stub.
 * - Tick dispatch: no in-process doors for the five rider routes
 *   exist in this slice, so the port fails closed by name rather
 *   than dispatching through an OrchestratorAgent DO stub.
 * - The DO-sql schedule store re-export is gone; schedules are
 *   D1-only (createD1UnifiedSchedulePorts).
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { Env } from "../../../types";
import type { BudgetCheckPort } from "../ports/budget";
import type { TickDispatchPort } from "../ports/tick";
import { createOrmFamilyPorts } from "../../../data/createOrmFamilyPorts";
import { deriveBudgetGuardState } from "../../../payments/ledger";
import { BudgetGuard } from "../../../payments/budget-guard";

export function createD1BudgetCheckPort(
  env: Env,
  allowlist: readonly string[],
): BudgetCheckPort {
  return {
    check: async (input) => {
      if (typeof input.agentId !== "string" || input.agentId.trim().length === 0) {
        return {
          allowed: false,
          reason:
            "budget check requires an explicit agentId (caller identity) — attribution is never defaulted (issue #2327)",
        };
      }
      try {
        const rows = await createOrmFamilyPorts(env).transactions.findMany();
        const guard = BudgetGuard.restore(
          { allowlist: [...allowlist] },
          deriveBudgetGuardState(rows, input.agentId),
        );
        return guard.check({
          agentId: input.agentId,
          operation: input.operation,
          amountCents: input.amountCents,
          idempotencyKey: `check-${Date.now()}-${Math.random().toString(36).slice(2)}`,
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
 * Tick dispatch has no DO-free transport in this slice: the five
 * rider routes (reflection, adaptation, corpus-sync, reports-index-
 * backfill, lifecycle digest) and the scheduled-job-outcome
 * recorder have no in-process doors yet. Fail closed by name.
 */
export function createFailClosedTickDispatchPort(): TickDispatchPort {
  return async (request: Request) => {
    throw new BusinessError(
      `Tick dispatch unavailable: no in-process door for ${new URL(request.url).pathname} (#7530 DO-exit; OrchestratorAgent stub dispatch retired)`,
    );
  };
}
