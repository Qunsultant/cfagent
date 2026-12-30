/** One-home extraction #7614: nlqPorts -> src/supra/supravia/core/copilotPorts (Facade/Adapter/Strategy seams preserved, deps injected). */
import {
  checkPaymentBudgetViaGateway,
  paymentWorkflowInstanceId,
} from "@supra/flo/gateway-operations";
import { type PaidScreenStorePorts } from "../../../services/paidScreenSubmission";
import {
  createCommercialAdapter,
  ensureCommercialSchema,
} from "../../../data/createCommercialPorts";
import {
  createSubscriptionAdapter,
  ensureSubscriptionSchema,
} from "../../../data/createSubscriptionPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec";
import {
  createPriceCatalogueAdapter,
  ensurePriceCatalogueSchema,
} from "../../../data/createPriceCataloguePorts";
import { CopilotPortsDeps } from "./copilotPortsPart1";
/** Production budget check: the S5 door (check_payment_budget's machinery, in-process). */
export async function defaultPaidBudgetCheck(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  actingLogin: string,
  input: { operation: string; amountCents: number },
): Promise<{ allowed: boolean; reason?: string }> {
  void execution;
  void universal;
  const verdict = await checkPaymentBudgetViaGateway(deps.env, actingLogin, input);
  return {
    allowed: verdict.allowed,
    ...(verdict.reason !== undefined ? { reason: verdict.reason } : {}),
  };
}

/** Production account stores: the env adapters (null when AGENT_DB is unbound). */
export async function defaultPaidScreenStores(
  env: CopilotPortsDeps["env"],
): Promise<PaidScreenStorePorts | null> {
  const commercial = createCommercialAdapter(env as { AGENT_DB?: unknown });
  const subscriptions = createSubscriptionAdapter(env as { AGENT_DB?: unknown });
  if (!commercial || !subscriptions) return null;
  await Promise.all([
    ensureCommercialSchema(commercial.db),
    ensureSubscriptionSchema(subscriptions.db),
  ]);
  return { commercial, subscriptions };
}

/**
 * Production payment-status read: the PAYMENT_WORKFLOW
 * binding's own instance status. Best-effort — any failure
 * reads as null and the await falls back to the D1 collation
 * plus the deadline.
 */
export async function defaultPaymentWorkflowStatus(
  env: CopilotPortsDeps["env"],
  workflowId: string,
): Promise<{ status: string; output?: unknown } | null> {
  const bindings = env as any;
  const binding = bindings.PAYMENT_WORKFLOW as unknown as
    | {
        get?: (id: string) => Promise<{
          status?: () => Promise<{ status: string; output?: unknown }>;
        }>;
      }
    | undefined;
  if (!binding || typeof binding.get !== "function") return null;
  const instance = await binding.get(paymentWorkflowInstanceId(workflowId));
  if (!instance || typeof instance.status !== "function") return null;
  const st = await instance.status();
  return {
    status: st.status,
    ...(st.output !== undefined ? { output: st.output } : {}),
  };
}

/**
 * The budget-guard operation a chat screen is charged
 * against. It is on PaymentsAgent's GUARD_ALLOWLIST, so the
 * guard evaluates the NLQ surface's spend limits. The amount
 * is the stored catalogue price for the stock family, in
 * cents; spend attribution is the door's (the orchestrator
 * agentic-spend bucket), the acting login its requester.
 */
export const CHAT_PAID_BUDGET_OPERATION = "nlq.execute";

/** Production price source: the operator price catalogue (schema ensured, as the routes ensure). */
export async function defaultPaidScreenPriceUSD(
  env: CopilotPortsDeps["env"],
): Promise<number | null> {
  const adapter = createPriceCatalogueAdapter(env as { AGENT_DB?: unknown });
  if (!adapter) return null;
  await ensurePriceCatalogueSchema(adapter.db);
  return adapter.getPrice("stock");
}

/** The PaymentWorkflowOutcome status out of an instance status output, when present. */
export function paymentOutcomeStatus(output: unknown): string | null {
  if (output && typeof output === "object" && "status" in output) {
    const s = (output as { status?: unknown }).status;
    return typeof s === "string" ? s : null;
  }
  return null;
}

/**
 * The honest terminal note for a payment run that ended
 * without starting the screen. Wording states what happened
 * and what did NOT happen (no screen, no confirmed charge);
 * the failure-compensation rule (automatic compensation is a
 * one-time replacement-run credit, never an automatic cash
 * refund, #2549) is named where it applies.
 */
export function paymentTerminalNote(
  outcome: string | null,
  instanceStatus: string,
  runRequestId: string,
): string {
  switch (outcome) {
    case "payment_required":
      return `payment run ${runRequestId} is still awaiting payment (checkout outstanding) — no screen was started and no charge was confirmed`;
    case "coverage_required":
      return `payment run ${runRequestId} requires subscription or credit coverage before it can start — no screen was started`;
    case "approval_rejected":
      return `payment run ${runRequestId} was rejected at approval — no screen was started and no charge was made`;
    case "expired":
      return `payment run ${runRequestId} expired before payment completed — no screen was started and no charge was confirmed`;
    case "screener_failed_credit_issued":
      return `payment run ${runRequestId} was covered/paid but the screener failed to start — a one-time replacement-run credit was issued for it (automatic compensation is a credit, not a cash refund)`;
    case "screener_failed_no_credit":
      return `payment run ${runRequestId} was covered by free code runs but the screener failed to start — no replacement credit was issued, because the run was free (a code run is not a purchase)`;
    default:
      return `payment run ${runRequestId} ended (workflow status "${instanceStatus}"${outcome ? `, outcome "${outcome}"` : ""}) without starting the screen`;
  }
}
