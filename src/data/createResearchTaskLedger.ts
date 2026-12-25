/**
 * Issue #7895 — composition root re-export for the D1 research task
 * ledger. The factory lives in the adapter module so workflow-resident
 * deps can import it without closing an import cycle through this
 * barrel; unbound AGENT_DB yields null and callers fail closed.
 */
export { createResearchTaskLedgerFromD1 } from "./d1ResearchTaskLedgerAdapter";
