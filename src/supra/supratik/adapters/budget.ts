/**
 * SupraTik adapters — Budget-check port wiring (#7231). The live adapter remains the deprecated DO/PaymentsAgent path until the SupraPay foundation lands; the wiring no longer lives in the agent file.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { createDeprecatedDoBudgetCheckPort } from "../adapters/do";
import type { BudgetCheckPort } from "../ports/budget";

export const scheduledAgentBudgetService = {
  /**
   * Issue #7215 — the budget-check port for this host. The
   * engine gates spend through the port, never through
   * the payments-agent binding directly. Wired to the deprecated DO
   * adapter for now: the D1-native derivation is blocked on
   * #7231 (the ledger read/write must move to D1 first — D1
   * `mas_transactions` is currently unwritten, so a D1 read
   * today would report zero spend and fail OPEN on money). The
   * port fails closed like the stub: any error denies.
   */
  budgetCheckPort(this: ScheduledAgentRuntime): BudgetCheckPort {
    return createDeprecatedDoBudgetCheckPort(this.host.workerEnv());
  },
};
