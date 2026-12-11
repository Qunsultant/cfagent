/**
 * SupraTik ports — budget check (#7215).
 *
 * The port the tick and the chain legs gate spend through. One
 * method, one shape, no agent in the signature: the caller names
 * the operation, the amount, and the agent id whose ledger-derived
 * spend the check is evaluated against (issue #2327 — attribution
 * is never defaulted).
 *
 * TARGET (not yet wired): a D1-native implementation that reads
 * `mas_transactions` rows from D1 and derives the guard state with
 * `deriveBudgetGuardState` (src/payments/ledger.ts), restored into
 * `BudgetGuard` (src/payments/budget-guard.ts) with the
 * `GUARD_ALLOWLIST`. That derivation is pure and ready — but it is
 * NOT wired here, deliberately: the D1 `mas_transactions` table is
 * currently unwritten (the record route writes the orchestrator DO
 * instance's store only — see the #7231 note below), so a D1 read
 * today would report zero spend and fail OPEN on money. Wiring the
 * D1 derivation before the ledger write-through moves to D1 would
 * be a budgeting hole, not a migration.
 *
 * BLOCKED on #7231 (the budget-state HTTP 500, exact throw
 * unpinned): the ledger read (`/payments/agentic/ledger/budget-state`)
 * and write (`/payments/agentic/ledger/record`) must move to D1
 * first. Until then the host adapter wires the deprecated
 * PaymentsAgent-stub implementation (see ../adapters/do.ts) behind
 * this port — the DO call is explicit, deprecated, and reported as
 * an open decision, never presented as done.
 */
import type { BudgetGuardState } from "../../../payments/budget-guard";

/** Input to a budget check — the caller MUST name agentId (#2327). */
export interface BudgetCheckInput {
  operation: string;
  amountCents: number;
  agentId: string;
}

/** A budget check verdict. Pure: a check never records spend. */
export interface BudgetCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * The budget-check port. Fail-closed: any error (including an
 * unreachable ledger) is a denial, never an allowance.
 */
export interface BudgetCheckPort {
  check(input: BudgetCheckInput): Promise<BudgetCheckResult>;
}

/** The D1-native derivation's input shape, for the #7231 follow-up. */
export type { BudgetGuardState };

/** The pure derivation the D1 implementation will use (no store read). */
export { deriveBudgetGuardState } from "../../../payments/ledger";
export { BudgetGuard } from "../../../payments/budget-guard";
