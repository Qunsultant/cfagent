/**
 * SupraTik adapters — Budget-check port wiring (#7530 DO-exit):
 * D1-native derivation over mas_transactions, fail-closed.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { createD1BudgetCheckPort } from "../adapters/do";
import { GUARD_ALLOWLIST } from "../../../agents/payments/workerExecutor";
import type { BudgetCheckPort } from "../ports/budget";

export const scheduledAgentBudgetService = {
  /**
   * The budget-check port for this host. The engine gates spend
   * through the port; the D1 adapter derives guard state from
   * the D1 `mas_transactions` ledger with GUARD_ALLOWLIST
   * threaded from its one home (payments-agent). Fail-closed:
   * any error denies.
   */
  budgetCheckPort(this: ScheduledAgentRuntime): BudgetCheckPort {
    return createD1BudgetCheckPort(this.host.workerEnv(), GUARD_ALLOWLIST);
  },
};
