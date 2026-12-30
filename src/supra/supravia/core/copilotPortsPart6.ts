/** One-home extraction #7614: nlqPorts -> src/supra/supravia/core/copilotPorts (Facade/Adapter/Strategy seams preserved, deps injected). */
import { paymentWorkflowBinding } from "../../../config/envBindings";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { StockScreenerFilter } from "../../../types";
import type { NLQStockScreenRunResult } from "../../../agents/queryPorts";
import { submitPaidScreen } from "../../../services/paidScreenSubmission";
import { type PaymentWorkflowBinding } from "@supra/flo/gateway-operations";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec";
import { CopilotPortsDeps } from "./copilotPortsPart1";
import { buildChatScreenCommand, recordChatScreenStartHop } from "./copilotPortsPart3";
import {
  CHAT_PAID_BUDGET_OPERATION,
  defaultPaidBudgetCheck,
  defaultPaidScreenPriceUSD,
  defaultPaidScreenStores,
} from "./copilotPortsPart5";
import { awaitChatPaidScreenOutcome } from "./copilotPortsPart7";
/**
 * One chat paid request: budget check → seam → PaymentWorkflow
 * run → awaited read-back. Throws (fail-closed, before any
 * start) on every pre-submission refusal; after submission,
 * every outcome returns as an honest result.
 */
export async function runChatPaidScreen(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  req: { filters: StockScreenerFilter; userLogin: string; universe?: string },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const { command, jobId, tenantId, shards, startedAtIso } = await buildChatScreenCommand(
    execution,
    universal,
    deps,
    req,
  );

  // The ONE submitPaidScreen door owns price → budget → email →
  // account → start → await; this adapter supplies the chat
  // surface's wording, composition, and await implementation.
  // Refusals throw plain Errors with the established chat wording.
  const outcome = await submitPaidScreen<NLQStockScreenRunResult>({
    family: "stock",
    trigger: "manual",
    userId: req.userLogin,
    tenant: {
      kind: "account",
      env: deps.env,
      onEnvDefaultFallback: () => {},
    },
    pricing: {
      kind: "catalogue",
      resolve: () =>
        deps.paidScreenPriceUSD ? deps.paidScreenPriceUSD() : defaultPaidScreenPriceUSD(deps.env),
      invalidCode: "price_unavailable",
      invalidMessage:
        'Chat paid screen cannot proceed: no valid stored price for family "stock" in the operator price catalogue ' +
        "(fail-closed — prices are operator-set, never invented). No budget check ran, no workflow was started, and no screen ran.",
    },
    budgetCheck: {
      kind: "required",
      operation: CHAT_PAID_BUDGET_OPERATION,
      check: (budgetInput) =>
        deps.paidBudgetCheck
          ? deps.paidBudgetCheck(req.userLogin, budgetInput)
          : defaultPaidBudgetCheck(execution, universal, deps, req.userLogin, budgetInput),
      deniedMessage: (verdict, amountCents) =>
        `Chat paid screen refused by the PaymentsAgent budget check: ${verdict.reason ?? "no reason given"} ` +
        `(operation "${CHAT_PAID_BUDGET_OPERATION}", amount ${amountCents} cents). No workflow was started and no screen ran.`,
    },
    // Checkout contact (issue #4435): this port takes no in-turn
    // address — the in-turn receipt email rides the mesh door's
    // tool call — so the only source here is the composed seam.
    emailPolicy: {
      kind: "required",
      sources: [
        {
          source: "seam",
          resolve: async () => (await deps.checkoutEmail?.()) ?? undefined,
          invalidMessage:
            "[checkout_email_required] Chat paid screen refused: the composed checkout email source returned an address " +
            "that is not a well-formed email. No workflow was started and no screen ran.",
        },
      ],
      missingMessage:
        "[checkout_email_required] Chat paid screen requires a receipt email when monetization is on, and none was supplied " +
        "for this chat turn: reply with the receipt email address for this paid screen in the chat turn and the run will proceed. " +
        "No workflow was started and no screen ran.",
    },
    routing: { kind: "manual" },
    stores: async () =>
      deps.paidScreenStores !== undefined
        ? deps.paidScreenStores
        : defaultPaidScreenStores(deps.env),
    nowMs: deps.nowMs,
    buildCommand: () => command,
    paymentBinding:
      deps.paymentWorkflowBinding !== undefined
        ? (deps.paymentWorkflowBinding ?? undefined)
        : (paymentWorkflowBinding(deps.env) as PaymentWorkflowBinding | undefined),
    awaitOutcome: {
      kind: "await",
      run: async (started) => {
        // Issue #2428: the payment run exists — record its start
        // hop on the turn's trace (the screener command it will
        // start carries the same traceparent, stamped in
        // buildChatScreenCommand).
        await recordChatScreenStartHop(
          execution,
          universal,
          deps,
          { command, jobId, tenantId, shards, startedAtIso },
          "payment.start",
        );
        // Await: the payment run starts the screener under the
        // same job id once coverage/payment lands.
        return awaitChatPaidScreenOutcome(execution, universal, deps, {
          shards,
          userLogin: req.userLogin,
          startedAtIso,
          jobId,
          tenantId,
          workflowId: started.workflowId,
          // Issue #4435: the run record names where its receipt
          // email came from (here always the composed seam).
          receiptEmailSource: started.receiptEmailSource === "seam" ? "seam" : undefined,
        });
      },
    },
  });
  if (outcome.kind === "refused") throw new BusinessError(outcome.message);
  if (outcome.kind !== "awaited") {
    throw new BusinessError(`Chat paid screen ended in unexpected outcome "${outcome.kind}".`);
  }
  return outcome.result;
}
