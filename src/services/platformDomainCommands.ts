/**
 * Issue #6769 (Epic #6765, Slice 2 — FS-3 Services):
 * Shared platform domain command implementations used by both REST routes
 * (`restToolBridge.ts`, `payments.ts`, `schema.ts`, `audit.ts`,
 * `adsRevenueReferrals.ts`) and MCP command wrappers in
 * `src/mcps/openaimp/commands.ts` — one execution path per capability with
 * zero DO -> `src/mcps/` dependency.
 *
 * #7793: the records/data executors (list/query tables, session
 * memory, audit events) moved to the SupraRec home (@supra/rec)
 * behind api_rec_ / mcp_rec_ doors; their bootstrap registrations
 * here are removed. Remaining bootstrap commands are payments
 * (draft/confirm/gateways/transactions — SupraPay slice) and
 * get_revenue_summary (revenue/marketplace owner slice).
 */
import { z } from "zod";
import type { IMcpToolCommand, McpToolContext } from "../patterns/interfaces";
import { computeMarketplaceRevenueSummary } from "../data/marketplacePorts";
import { requireOrm } from "../data/ormFacade";
import { AGENT_DIDS, createDidAttestation, getUserDid } from "../agents/did";
import { registerDraftOwner } from "../payments/draftOwners";
import {
  isSupportedGateway,
  SUPPORTED_GATEWAYS,
  type SupportedGateway,
} from "./payments";
import {
  AGENTIC_WALLET_MODE_SWITCH,
  paymentsConfigErrorEvent,
  PAYMENTS_CONFIRM_MODE_SWITCH,
  PAYMENTS_CREATE_MODE_SWITCH,
  PAYMENTS_TRANSACTIONS_MODE_SWITCH,
  PREMIUM_RESEARCH_MODE_SWITCH,
  PREMIUM_SCREENER_MODE_SWITCH,
  resolvePaymentsSwitchByKey,
  type PaymentsModeValues,
  type PaymentsSurfaceMode,
} from "../config/agenticPaymentsModes";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import { PlatformCommandRegistry } from "./platformCommandRegistry";
import { getMarketplacePortsForMcp } from "./workerMcpResources";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/platformDomainCommands",
});

export const PAYMENTS_SWITCH_NAMES: Record<keyof PaymentsModeValues, string> = {
  create: PAYMENTS_CREATE_MODE_SWITCH,
  confirm: PAYMENTS_CONFIRM_MODE_SWITCH,
  transactions: PAYMENTS_TRANSACTIONS_MODE_SWITCH,
  wallet: AGENTIC_WALLET_MODE_SWITCH,
  screener: PREMIUM_SCREENER_MODE_SWITCH,
  research: PREMIUM_RESEARCH_MODE_SWITCH,
};

export function computePaymentsModeForCommand(
  context: McpToolContext,
  key: keyof PaymentsModeValues,
  run: unknown,
  legacy: PaymentsSurfaceMode,
): PaymentsSurfaceMode {
  const { resolved, switchName } = resolvePaymentsSwitchByKey(
    context.scopedPaymentsModes,
    key,
    run,
    (context.env as unknown as Record<string, unknown> | undefined)?.[
      PAYMENTS_SWITCH_NAMES[key]
    ],
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(paymentsConfigErrorEvent(), {
      message: `[payments] invalid ${switchName} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: switchName,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(paymentsConfigErrorEvent(), "orchestrator", {
      setting: switchName,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}



export async function executeDraftPayment(input: any, context: McpToolContext) {
  const orm = requireOrm(context.orm, "draft_payment");
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("amount is required and must be a positive number");
  }
  const currency = (input.currency || "USD").toUpperCase();
  const customer = (input.customer || "").trim();
  const action = (input.action || "charge") as "charge" | "refund" | "invoice";
  const createMode = computePaymentsModeForCommand(context, "create", input.mode, "mcp");
  const gatewayInput =
    input.gateway == null ||
    (typeof input.gateway === "string" && input.gateway.trim() === "")
      ? "stripe"
      : String(input.gateway);
  if (createMode === "rest" && !isSupportedGateway(gatewayInput)) {
    throw new Error(
      `Unsupported payment gateway: "${gatewayInput}". Supported gateways: ${SUPPORTED_GATEWAYS.join(", ")}.`,
    );
  }
  const gateway = (input.gateway || "stripe") as SupportedGateway;
  const description = (
    input.description == null
      ? createMode === "rest"
        ? ""
        : `Payment intent for ${customer}`
      : String(input.description)
  ).trim();

  const draftId = `pay_${crypto.randomUUID().slice(0, 8)}`;
  const userDid = getUserDid(context.sessionId);

  const didProof = await createDidAttestation(
    {
      draftId,
      action,
      amount,
      currency,
      customer,
      gateway,
      proposerDid: AGENT_DIDS.PAYMENTS,
      authorizerDid: userDid,
    },
    context.env?.DID_ATTESTATION_KEY,
  );

  const now = new Date().toISOString();
  const tx = orm.transactions.create({
    id: draftId,
    sessionId: context.sessionId,
    action,
    amount,
    currency,
    customer,
    gateway,
    gatewayRef: "",
    status: "awaiting_confirmation",
    checkoutUrl: "",
    proposerDid: didProof.proposerDid,
    authorizerDid: userDid,
    proofSignature: didProof.signature,
    note: description,
    createdAt: now,
    updatedAt: now,
    tenantId: null,
  });

  await registerDraftOwner(context.env, draftId, context.sessionId);

  context.audit("payment.awaiting_confirmation", "payments", {
    draftId,
    action,
    amount,
    customer,
    gateway,
    proposerDid: didProof.proposerDid,
    authorizerDid: userDid,
  });

  return {
    draftId,
    status: "awaiting_confirmation",
    requiresConfirmation: true,
    amount,
    currency,
    customer,
    gateway,
    action,
    proposerDid: didProof.proposerDid,
    authorizerDid: userDid,
    proofSignature: didProof.signature,
    securityNotice:
      "NO FUNDS HAVE BEEN MOVED. Stamped with Agent DID. Requires explicit human approval via confirm_payment_draft.",
    transaction: tx,
  };
}

export async function executeConfirmPaymentDraft(
  input: { draftId: string; decision: "approved" | "rejected"; note?: string; mode?: string },
  context: McpToolContext,
) {
  const orm = requireOrm(context.orm, "confirm_payment_draft");
  const { draftId, decision, note } = input;
  const tx = orm.transactions.findById(draftId);
  if (!tx) {
    throw new Error(`Draft ${draftId} not found in transactions repository`);
  }
  const confirmMode = computePaymentsModeForCommand(context, "confirm", input.mode, "mcp");

  const now = new Date().toISOString();
  const userDid = getUserDid(context.sessionId);

  if (decision === "approved") {
    let checkoutUrl = tx.checkoutUrl || "";
    let gatewayRef = tx.gatewayRef || "";

    if (context.facade) {
      if (tx.action === "charge" || tx.action === "invoice") {
        const res = await context.facade.createCheckout({
          draftId,
          amount: tx.amount,
          currency: tx.currency,
          customer: tx.customer,
          gateway: tx.gateway as SupportedGateway,
          userLogin: context.sessionId,
          description: note || tx.note || `Payment for ${tx.customer}`,
        });
        checkoutUrl = res.checkoutUrl;
        gatewayRef = res.gatewayRef;
      } else if (tx.action === "refund") {
        const res = await context.facade.executeRefund({
          transactionId: draftId,
          amount: tx.amount,
          gateway: tx.gateway as SupportedGateway,
          gatewayRef: tx.gatewayRef,
          userLogin: context.sessionId,
          reason: note,
        });
        gatewayRef = res.refundId;
      }
    }

    const updated = orm.transactions.update(draftId, {
      status: "completed",
      authorizerDid: userDid,
      gatewayRef,
      checkoutUrl,
      note: note || "Approved by human authorizer",
      updatedAt: now,
    });

    context.audit("payment.confirmed", "payments", {
      draftId,
      status: "completed",
      decision: "approved",
      gatewayRef,
      checkoutUrl,
      authorizerDid: userDid,
    });

    if (confirmMode === "rest") {
      return {
        success: true,
        status: "completed",
        draftId,
        checkoutUrl,
        gatewayRef,
        authorizerDid: userDid,
      };
    }
    return {
      draftId,
      status: "completed",
      decision: "approved",
      checkoutUrl,
      gatewayRef,
      authorizerDid: userDid,
      executorDid: AGENT_DIDS.ORCHESTRATOR,
      executedAt: now,
      transaction: updated,
    };
  } else {
    const updated = orm.transactions.update(draftId, {
      status: "rejected",
      authorizerDid: userDid,
      note: note || "Rejected by human reviewer",
      updatedAt: now,
    });

    context.audit("payment.rejected", "payments", {
      draftId,
      decision: "rejected",
      authorizerDid: userDid,
    });

    if (confirmMode === "rest") {
      return { success: true, status: "rejected", draftId };
    }
    return {
      draftId,
      status: "rejected",
      decision: "rejected",
      authorizerDid: userDid,
      executedAt: now,
      transaction: updated,
    };
  }
}

export async function executeGetPaymentGateways(_input: any, context: McpToolContext) {
  const statuses = context.facade ? context.facade.getGatewayStatuses() : [];
  return {
    gateways: statuses,
    agentDids: AGENT_DIDS,
    userDid: getUserDid(context.sessionId),
    count: statuses.length,
  };
}

export async function executeGetTransactions(
  input: { limit?: number; status?: string; mode?: string },
  context: McpToolContext,
) {
  const orm = requireOrm(context.orm, "get_transactions");
  const transactionsMode = computePaymentsModeForCommand(
    context,
    "transactions",
    input.mode,
    "mcp",
  );
  if (transactionsMode === "rest") {
    const rows = orm.transactions.findMany({
      orderBy: "created_at DESC",
      limit: 50,
    });
    const transactions = rows.map((t: any) => ({
      id: String(t.id),
      sessionId: String(t.sessionId),
      action: String(t.action),
      amount: Number(t.amount || 0),
      currency: String(t.currency || "USD"),
      customer: String(t.customer),
      gateway: String(t.gateway || "stripe"),
      gatewayRef: String(t.gatewayRef || ""),
      status: String(t.status),
      checkoutUrl: String(t.checkoutUrl || ""),
      proposerDid: String(t.proposerDid || AGENT_DIDS.PAYMENTS),
      authorizerDid: t.authorizerDid ? String(t.authorizerDid) : undefined,
      proofSignature: String(t.proofSignature || ""),
      note: String(t.note || ""),
      createdAt: String(t.createdAt),
      updatedAt: String(t.updatedAt),
    }));
    const totalVolume = transactions
      .filter((t) => t.status === "completed" || t.status === "authorized")
      .reduce((sum, t) => sum + (t.action === "charge" ? t.amount : -t.amount), 0);
    const pendingCount = transactions.filter((t) => t.status === "awaiting_confirmation").length;
    const completedCount = transactions.filter(
      (t) => t.status === "completed" || t.status === "authorized",
    ).length;
    return {
      count: transactions.length,
      transactions,
      summary: {
        totalVolume: Math.max(0, totalVolume),
        completedCount,
        pendingCount,
        verifiedDidCount: transactions.length,
      },
    };
  }
  const limit = Number(input.limit) || 50;
  const filter = input.status ? { status: input.status } : undefined;
  const transactions = orm.transactions.findMany({
    where: filter,
    orderBy: "created_at DESC",
    limit,
  });
  return { count: transactions.length, transactions };
}


const EMPTY_LEDGER_PORT = {
  findMany: () => [],
} as any;

export async function executeGetRevenueSummary(_input: any, context: McpToolContext) {
  const mp = await getMarketplacePortsForMcp(context.env, context.orm);
  return computeMarketplaceRevenueSummary(
    mp,
    context.orm ? context.orm.transactions : EMPTY_LEDGER_PORT,
    context.orm?.usageEvents?.listAllWithDetail() ?? [],
  );
}


function registerBootstrapDomainCommand(
  commandName: string,
  description: string,
  executeFn: (input: any, context: McpToolContext) => Promise<any>,
): void {
  if (PlatformCommandRegistry.getTool(commandName)) return;
  const descriptor: IMcpToolCommand = {
    name: commandName,
    description,
    zodSchema: z.record(z.string(), z.unknown()),
    execute: executeFn,
  };
  PlatformCommandRegistry.registerTool(descriptor);
}

registerBootstrapDomainCommand("draft_payment", "Prepare payment intent draft.", executeDraftPayment);
registerBootstrapDomainCommand(
  "confirm_payment_draft",
  "Authorize or reject payment draft.",
  executeConfirmPaymentDraft,
);
registerBootstrapDomainCommand(
  "get_payment_gateways",
  "Query payment gateway statuses.",
  executeGetPaymentGateways,
);
registerBootstrapDomainCommand(
  "get_transactions",
  "Query payment transactions.",
  executeGetTransactions,
);
registerBootstrapDomainCommand(
  "get_revenue_summary",
  "Compute platform revenue summary.",
  executeGetRevenueSummary,
);
