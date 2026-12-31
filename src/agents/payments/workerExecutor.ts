/**
 * Issue #8143 — Payments Worker executor. The PaymentsAgent DO
 * class is retired (wrangler v21 deleted_classes): it was a
 * non-chat RPC-only actor whose state already derives from the
 * mas_transactions ledger of record (issue #896) — no DO storage
 * is read on any live path. The four operations execute in the
 * Worker with identical semantics: BudgetGuard derived from the
 * ledger, facilitator verification fail-closed, recording through
 * the ledger owner's route (OrchestratorAgent remains the ledger
 * owner until its own extraction; see #8143 remainder).
 * migrateLegacyLedger is retired with the class: the blob it
 * migrated lived in the deleted DO storage and was expected empty
 * (no production caller, #785 audit).
 */
import { resolveEnvironmentConfig } from "../../config/environment";
import { BudgetGuard } from "../../payments/budget-guard";
import {
  fetchLedgerBudgetState,
  listLedgerPayments,
  recordLedgerPayment,
  type PaymentRecord,
} from "../../payments/ledger";
import type { Env } from "../../types";
import { surfaceCapabilityRefusal, PortCapabilityRefusalError } from "../../actors/capabilityManifest";
import {
  dispatchPaymentsA2A,
  paymentsA2AOutcome,
  type PaymentsA2AExecutor,
  type PaymentsA2AOutcome,
} from "./a2aDispatch";
import type { A2AAttribution } from "@supra/sec";
import { BusinessError } from "../../outcomes/outcomeAspects";

export type { PaymentRecord } from "../../payments/ledger";

export const GUARD_ALLOWLIST = [
  "search.query",
  "payments.draft",
  "tasks.create",
  "memory.remember",
  "nlq.execute",
  "qa.run_sweep",
  "search.opportunity_hunt",
  "social.publish",
  "pipeline:social-daily",
  // Issue #4411: the monthly Autopilot evaluation (dry-run only,
  // spends nothing, budgetCents 1) — without this entry the goal
  // would be skipped at every monthly tick.
  "autopilot.evaluate",
  // Synthesized chain goals (CHAIN_EXECUTE_OPERATION in
  // src/agentic/chainFiring.ts): both budget-check call sites —
  // the onCron goal tick for a materialized chain goal and
  // fireSynthesizedSchedule for a one-shot — name this operation.
  // Without this entry the real guard denied every chain firing
  // as "operation not allowlisted" (masked while the check rode
  // a stub; exposed by the #7530 D1-native budget port).
  "chain.execute",
];

export function createPaymentsWorkerExecutor(env: Env): PaymentsA2AExecutor {
  async function getGuard(agentId: string): Promise<BudgetGuard> {
    const state = await fetchLedgerBudgetState(env, agentId);
    return BudgetGuard.restore({ allowlist: GUARD_ALLOWLIST }, state);
  }
  async function verifyWithFacilitator(proof: string): Promise<boolean> {
    try {
      if (!proof || typeof proof !== "string" || proof.length === 0 || proof.length > 100_000) {
        return false;
      }
      let parsed: any = null;
      let parsedOk = false;
      try {
        parsed = JSON.parse(atob(proof));
        parsedOk = true;
      } catch {
        try {
          parsed = JSON.parse(proof);
          parsedOk = true;
        } catch {
          return false;
        }
      }
      if (!parsedOk || !parsed || typeof parsed !== "object") return false;
      if (parsed.simulated === true) return false;
      if (typeof parsed.signature !== "string" || parsed.signature.length === 0) return false;
      if (typeof parsed.payer !== "string" || parsed.payer.length === 0) return false;
      const facilitatorUrl = (
        resolveEnvironmentConfig(env).workerSettings.wallet.facilitator
      ).replace(/\/+$/, "");
      const res = await fetch(`${facilitatorUrl}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ x402Version: 1, paymentPayload: parsed }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return false;
      const data = (await res.json().catch(() => null)) as { isValid?: boolean } | null;
      return data?.isValid === true;
    } catch {
      return false;
    }
  }
  return {
    async todaySpent(): Promise<number> {
      const state = await fetchLedgerBudgetState(env);
      return state.dailySpend.reduce((sum, [, , cents]) => sum + cents, 0);
    },
    async budgetCheck(req) {
      if (typeof req.agentId !== "string" || req.agentId.trim().length === 0) {
        return {
          allowed: false,
          reason:
            "budget check requires an explicit agentId (caller identity) — attribution is never defaulted (issue #2327)",
        };
      }
      const agentId = req.agentId;
      try {
        const guard = await getGuard(agentId);
        return guard.check({
          agentId,
          operation: req.operation,
          amountCents: req.amountCents,
          idempotencyKey: `check-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        });
      } catch (err) {
        return {
          allowed: false,
          reason: `budget check error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    },
    async processPaidRequest(req) {
      const refusal = surfaceCapabilityRefusal(
        "PaymentsAgent",
        "PAYMENTS_AGENT",
        "payments",
        env as unknown as Record<string, unknown>,
      );
      if (refusal) {
        throw new PortCapabilityRefusalError(refusal, "PaymentsAgent", "payments");
      }
      const guard = await getGuard(req.agentId);
      const paymentReq = {
        agentId: req.agentId,
        operation: req.operation,
        amountCents: req.amountCents,
        idempotencyKey: req.idempotencyKey,
      };
      const budget = guard.check(paymentReq);
      if (!budget.allowed) {
        throw new BusinessError(`Budget denied: ${budget.reason}`);
      }
      const verified = await verifyWithFacilitator(req.paymentProof);
      if (!verified) {
        throw new BusinessError("Payment verification failed: facilitator rejected");
      }
      const proof = parsePaymentProof(req.paymentProof);
      const { record, duplicate } = await recordLedgerPayment(env, {
        agentId: req.agentId,
        operation: req.operation,
        amountCents: req.amountCents,
        idempotencyKey: req.idempotencyKey,
        payer: proof?.payer,
        proofSignature: proof?.signature,
        ...(req.caller ? { caller: req.caller } : {}),
        ...(req.traceId ? { traceId: req.traceId } : {}),
      });
      if (duplicate) {
        throw new BusinessError("duplicate idempotency key");
      }
      return record;
    },
    async listPayments(limit: number = 50): Promise<PaymentRecord[]> {
      return listLedgerPayments(env, limit);
    },
  };
}

/** Best-effort parse of a payment proof for ledger provenance fields. */
function parsePaymentProof(proof: string): { payer?: string; signature?: string } | null {
  try {
    let parsed: any;
    try {
      parsed = JSON.parse(atob(proof));
    } catch {
      parsed = JSON.parse(proof);
    }
    if (!parsed || typeof parsed !== "object") return null;
    return {
      payer: typeof parsed.payer === "string" ? parsed.payer : undefined,
      signature: typeof parsed.signature === "string" ? parsed.signature : undefined,
    };
  } catch {
    return null;
  }
}

/** Issue #8143 — A2A gateway served in the Worker (no DO stub). */
export async function handlePaymentsA2A(
  env: Env,
  body: unknown,
  attribution?: A2AAttribution,
  traceparent?: string,
): Promise<PaymentsA2AOutcome> {
  const data = await dispatchPaymentsA2A(env, body, {
    executor: createPaymentsWorkerExecutor(env),
    ...(attribution ? { attribution } : {}),
    ...(traceparent ? { traceparent } : {}),
  });
  return paymentsA2AOutcome(data);
}
