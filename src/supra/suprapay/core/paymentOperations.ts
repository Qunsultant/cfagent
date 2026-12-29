/**
 * SupraPay core — the ONE payment-operation implementation home
 * (#7793 payment slice). Moved (never copied) from
 * src/services/platformDomainCommands.ts (draft/confirm/gateways/
 * transactions), src/mcps/openaimp/agenticPaymentCommands.ts
 * (paid screener/research/wallet — archived path-mirrored), and
 * src/mcps/openaimp/meshDoorCommands.ts (budget check/read/
 * overview, the PaymentsAgent door calls). The one definitions
 * (../operations.ts, gateway #8769) generate the MCP tools + v2
 * API routes from these handlers; no PlatformCommandRegistry
 * registration serves them any more. Successor to #8030.
 */
import { requireOrm } from "../../../data/ormFacade";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { McpToolContext } from "../../../patterns/interfaces";
import { McpSystemFacade } from "../../../patterns/facade";
import { AGENT_DIDS, createDidAttestation, getUserDid } from "../../../agents/did";
import { registerDraftOwner } from "../../../payments/draftOwners";
import {
  isSupportedGateway,
  SUPPORTED_GATEWAYS,
  type SupportedGateway,
} from "../../../services/payments";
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
} from "../../../config/agenticPaymentsModes";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { parseOptionScreenerFilter } from "../../../trading";
import {
  ETradeAgenticPaymentService,
  TRADING_PAID_SERVICES,
} from "../../../services/agenticPayments";
import { getApprovedPremiumPrice } from "../../../data/createPriceCataloguePorts";
import { UnifiedOptionsService } from "../../../trading";
import { MarketDataResearchService } from "../../../services/marketDataResearch";
import {
  checkPaymentBudgetViaGateway,
  getPaymentsOverviewViaGateway,
  type PaymentBudgetGatewayResult,
  type PaymentsOverviewGatewayResult,
} from "../../supraflo/core/pipelineGatewayOperations";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import {
  createProductionMcpPermissionPort,
  executeWithPermissionGate,
} from "@supra/sec/authz/mcpPermissionPorts";
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import type { ObservabilitySink } from "../../../observability/observabilityPorts";
import type { AsyncJobSubmission } from "../../../types";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/suprapay/core/paymentOperations",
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
    (context.env as unknown as Record<string, unknown> | undefined)?.[PAYMENTS_SWITCH_NAMES[key]],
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

/**
 * #1728: resolves one agentic-payments switch for an MCP execution in
 * run > session > user > env > builtin order (the commands.ts
 * resolvePaymentsCommandMode pattern, local to this module). An
 * invalid winning value fails closed to `legacy` and is logged +
 * audited as payment.config_error.
 */
function resolveAgenticPaymentsCommandMode(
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
      AGENTIC_PAYMENTS_SWITCH_NAMES[key]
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

/** Env var name per switch key (for the env level lookup above). */
const AGENTIC_PAYMENTS_SWITCH_NAMES: Record<keyof PaymentsModeValues, string> = {
  create: "PAYMENTS_CREATE_MODE",
  confirm: "PAYMENTS_CONFIRM_MODE",
  transactions: "PAYMENTS_TRANSACTIONS_MODE",
  wallet: AGENTIC_WALLET_MODE_SWITCH,
  screener: PREMIUM_SCREENER_MODE_SWITCH,
  research: PREMIUM_RESEARCH_MODE_SWITCH,
};

async function recordDoorHop(
  context: McpToolContext,
  commandName: string,
  targetClass: string,
): Promise<void> {
  const child = childContextOfTraceparent(context.traceparent?.());
  if (!child) return;
  await recordTraceHopBestEffort(context.env, {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "door",
    operation: commandName,
    timestampMs: Date.now(),
    caller: context.actingLogin?.() ?? undefined,
    agent: targetClass,
  });
}

export async function executeDraftPayment(input: any, context: McpToolContext) {
  const orm = requireOrm(context.orm, "mcp_pay_draft_payment");
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new BusinessError("amount is required and must be a positive number");
  }
  const currency = (input.currency || "USD").toUpperCase();
  const customer = (input.customer || "").trim();
  const action = (input.action || "charge") as "charge" | "refund" | "invoice";
  const createMode = computePaymentsModeForCommand(context, "create", input.mode, "mcp");
  const gatewayInput =
    input.gateway == null || (typeof input.gateway === "string" && input.gateway.trim() === "")
      ? "stripe"
      : String(input.gateway);
  if (createMode === "rest" && !isSupportedGateway(gatewayInput)) {
    throw new BusinessError(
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
  const tx = await orm.transactions.create({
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
  const orm = requireOrm(context.orm, "mcp_pay_confirm_payment_draft");
  const { draftId, decision, note } = input;
  const tx = await orm.transactions.findById(draftId);
  if (!tx) {
    throw new BusinessError(`Draft ${draftId} not found in transactions repository`);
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

    const updated = await orm.transactions.update(draftId, {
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
    const updated = await orm.transactions.update(draftId, {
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
  const orm = requireOrm(context.orm, "mcp_pay_get_transactions");
  const transactionsMode = computePaymentsModeForCommand(
    context,
    "transactions",
    input.mode,
    "mcp",
  );
  if (transactionsMode === "rest") {
    const rows = await orm.transactions.findMany({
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
  const transactions = await orm.transactions.findMany({
    where: filter,
    orderBy: "created_at DESC",
    limit,
  });
  return { count: transactions.length, transactions };
}

export async function executePaidOptionsScreener(
  input: {
    underlying?: string;
    underlyingSymbols?: string[];
    symbol?: string;
    maxUnderlyings?: number;
    contractType?: "CALL" | "PUT" | "BOTH";
    minDelta?: number;
    maxDelta?: number;
    minDte?: number;
    maxDte?: number;
    minVolume?: number;
    minOpenInterest?: number;
    maxSpreadPct?: number;
    maxQuoteAgeSeconds?: number;
    limit?: number;
    paymentSignature?: string;
    mode?: string;
  },
  context: McpToolContext,
) {
  // #1728: the screener switch governs the paid RESPONSE ENVELOPE
  // only. Gate (x402-only), price, engine, channel ("mcp"), and
  // identity (sessionId) are identical in both modes.
  const screenerMode = resolveAgenticPaymentsCommandMode(context, "screener", input.mode, "mcp");
  const paymentService = new ETradeAgenticPaymentService(
    context.orm,
    context.env,
    context.sessionId,
  );
  const serviceDef = TRADING_PAID_SERVICES.OPTIONS_SCREENER;
  // #5609 (G-7): the price is the approved catalogue price for
  // "options-scan". No approved price → refuse before minting a
  // challenge: a challenge cannot be minted without a price.
  const priceUSD = await getApprovedPremiumPrice(context.env, "options-scan");
  if (priceUSD === null) {
    return {
      status: 503,
      error: "PriceUnavailable",
      message: "No approved price is set for this premium service; the tool cannot charge.",
    };
  }
  const extractedNonce = paymentService.extractNonce(input.paymentSignature);
  const challenge = paymentService.createX402Challenge(
    serviceDef.resource,
    priceUSD,
    serviceDef.description,
    extractedNonce,
  );

  // If no payment proof supplied, return 402 challenge
  if (!input.paymentSignature) {
    return {
      status: 402,
      paid: false,
      error: "Payment Required",
      priceUSD,
      currency: challenge.currency,
      challenge,
      paymentHeader: "PAYMENT-SIGNATURE",
      message: `Tool 'mcp_pay_paid_options_screener' requires $${priceUSD.toFixed(2)} ${challenge.currency}. Sign the challenge and retry with paymentSignature.`,
    };
  }

  // Verify payment signature
  const verification = await paymentService.verifyPayment(
    { "PAYMENT-SIGNATURE": input.paymentSignature },
    challenge,
  );

  if (!verification.valid || !verification.receipt) {
    return {
      status: 402,
      error: "Payment Verification Failed",
      reason: verification.reason || "Invalid payment signature.",
      challenge,
    };
  }

  // Issue #3907: record the payment BEFORE the long call — a
  // job reaped/failed mid-execution otherwise leaves no payment
  // trace (tool_executed audits only on success, below).
  context.audit("agentic_payment.tool_paid_started", "trading", {
    tool: "mcp_pay_paid_options_screener",
    price: priceUSD,
    receiptId: verification.receipt.receiptId,
    txHash: verification.receipt.txHash,
  });

  // Payment verified: execute options screen. Issue #959: the
  // assembled filter validates through the ONE shared options-filter
  // schema before the engine sees it.
  // #1728 input aliases (additive spellings, not mode behavior):
  // the REST filter's underlyingSymbols list and the REST GET
  // query's `symbol` are accepted alongside the MCP `underlying`.
  // Precedence: explicit list > underlying > symbol.
  const underlyingList =
    input.underlyingSymbols && input.underlyingSymbols.length > 0
      ? input.underlyingSymbols.map((s) => String(s).toUpperCase().trim()).filter(Boolean)
      : input.underlying
        ? [input.underlying.toUpperCase().trim()]
        : input.symbol
          ? [input.symbol.toUpperCase().trim()]
          : undefined;
  const parsedFilter = parseOptionScreenerFilter({
    underlyingSymbols: underlyingList,
    maxUnderlyings: input.maxUnderlyings,
    contractType: input.contractType,
    minDelta: input.minDelta,
    maxDelta: input.maxDelta,
    minDte: input.minDte,
    maxDte: input.maxDte,
    minVolume: input.minVolume,
    minOpenInterest: input.minOpenInterest,
    maxSpreadPct: input.maxSpreadPct,
    maxQuoteAgeSeconds: input.maxQuoteAgeSeconds,
    limit: input.limit,
  });
  if (!parsedFilter.ok) {
    return { status: 400, error: parsedFilter.error };
  }
  // Issue #982: the paid tool executes through UnifiedOptionsService
  // (the service the REST routes call); its screen data is the raw
  // screen result the response below is built from.
  // Issue #1185: context.sessionId is the bound caller identity
  // (post-#180) — used directly, never a synthetic fallback.
  const service = new UnifiedOptionsService(context.env, context.sessionId, undefined, context.orm);
  const serviceResponse = await service.execute({
    action: "screen",
    channel: "mcp",
    filter: parsedFilter.value,
    symbols: parsedFilter.value.underlyingSymbols,
    limit: parsedFilter.value.limit,
  });
  const result = serviceResponse.data;

  context.audit("agentic_payment.tool_executed", "trading", {
    tool: "mcp_pay_paid_options_screener",
    price: priceUSD,
    receiptId: verification.receipt.receiptId,
    txHash: verification.receipt.txHash,
  });

  // #1728: rest mode returns exactly the REST options-scan envelope
  // (success/service/receipt/screenResult); mcp mode (legacy)
  // returns the flat MCP envelope below.
  if (screenerMode === "rest") {
    const failed = result.status === "error";
    return {
      success: !failed,
      service: serviceDef.name,
      receipt: verification.receipt,
      screenResult: result,
      ...(failed
        ? {
            error:
              result.validationError ||
              result.fetchErrors?.[0]?.reason ||
              "Options screen failed upstream; no data could be fetched.",
          }
        : {}),
    };
  }

  return {
    status: 200,
    paid: true,
    receipt: verification.receipt,
    matchesCount: result.matchedCount,
    totalMatches: result.totalMatches,
    screenStatus: result.status,
    rejectionCount: result.rejectionCount,
    ...(result.status === "error"
      ? {
          error:
            result.validationError ||
            result.fetchErrors?.[0]?.reason ||
            "Options screen failed upstream; no data could be fetched.",
        }
      : {}),
    ...(result.fetchErrors && result.fetchErrors.length > 0
      ? { fetchErrors: result.fetchErrors }
      : {}),
    ...(result.warnings && result.warnings.length > 0 ? { warnings: result.warnings } : {}),
    quoteQuality: result.quoteQuality,
    contracts: result.contracts,
    timestamp: new Date().toISOString(),
  };
}

export async function executePaidMarketResearch(
  input: { symbol?: string; paymentSignature?: string; mode?: string },
  context: McpToolContext,
) {
  // #1728: the research switch governs the paid RESPONSE ENVELOPE
  // only (same boundaries as the screener switch above).
  const researchMode = resolveAgenticPaymentsCommandMode(context, "research", input.mode, "mcp");
  const paymentService = new ETradeAgenticPaymentService(
    context.orm,
    context.env,
    context.sessionId,
  );
  const serviceDef = TRADING_PAID_SERVICES.MARKET_RESEARCH;
  // #5609 (G-7): the price is the approved catalogue price for
  // "market-research". No approved price → refuse before minting a
  // challenge: a challenge cannot be minted without a price.
  const priceUSD = await getApprovedPremiumPrice(context.env, "market-research");
  if (priceUSD === null) {
    return {
      status: 503,
      error: "PriceUnavailable",
      message: "No approved price is set for this premium service; the tool cannot charge.",
    };
  }
  const extractedNonce = paymentService.extractNonce(input.paymentSignature);
  const challenge = paymentService.createX402Challenge(
    serviceDef.resource,
    priceUSD,
    serviceDef.description,
    extractedNonce,
  );

  if (!input.paymentSignature) {
    return {
      status: 402,
      paid: false,
      error: "Payment Required",
      priceUSD,
      currency: challenge.currency,
      challenge,
      paymentHeader: "PAYMENT-SIGNATURE",
      message: `Tool 'mcp_pay_paid_market_research' requires $${priceUSD.toFixed(2)} ${challenge.currency}. Sign the challenge and retry with paymentSignature.`,
    };
  }

  const verification = await paymentService.verifyPayment(
    { "PAYMENT-SIGNATURE": input.paymentSignature },
    challenge,
  );

  if (!verification.valid || !verification.receipt) {
    return {
      status: 402,
      error: "Payment Verification Failed",
      reason: verification.reason || "Invalid payment signature.",
      challenge,
    };
  }

  // Issue #3907: record the payment BEFORE the long call — a
  // job reaped/failed mid-execution otherwise leaves no payment
  // trace (tool_executed audits only on success, below).
  context.audit("agentic_payment.tool_paid_started", "research", {
    tool: "mcp_pay_paid_market_research",
    price: priceUSD,
    receiptId: verification.receipt.receiptId,
    txHash: verification.receipt.txHash,
  });

  const marketDataResearch = new MarketDataResearchService(context.env);
  const report = await marketDataResearch.generateResearchReport(input.symbol || "NVDA");

  context.audit("agentic_payment.tool_executed", "research", {
    tool: "mcp_pay_paid_market_research",
    price: priceUSD,
    receiptId: verification.receipt.receiptId,
    symbol: input.symbol || "NVDA",
  });

  // #1728: rest mode returns exactly the REST market-research
  // envelope; mcp mode (legacy) returns the flat MCP envelope.
  if (researchMode === "rest") {
    return {
      success: true,
      service: serviceDef.name,
      receipt: verification.receipt,
      report,
    };
  }
  return {
    status: 200,
    paid: true,
    receipt: verification.receipt,
    report,
  };
}

export async function executeAgenticWalletStatus(
  input: { action?: "status" | "set_limit"; limitUSD?: number; limit?: number; mode?: string },
  context: McpToolContext,
) {
  // #1728: the wallet switch. Mode "rest" adopts the route
  // contract: status is raw, set_limit validates (missing /
  // negative / NaN → the route's 400 message, as a throw on this
  // transport), honors the `limit` alias, audits
  // agentic_payment.limit_updated, and returns the route POST
  // shape. Mode "mcp" (legacy) keeps the wrapped status, the
  // message-string set_limit shape, the silent status fall-through
  // on a missing limit, and no audit. The balance stays simulated
  // and per-identity scoped in both modes.
  const walletMode = resolveAgenticPaymentsCommandMode(context, "wallet", input.mode, "mcp");
  const paymentService = new ETradeAgenticPaymentService(
    context.orm,
    context.env,
    context.sessionId,
  );

  if (input.action === "set_limit") {
    if (walletMode === "rest") {
      const raw = input.limitUSD !== undefined ? input.limitUSD : input.limit;
      const limit = Number(raw);
      if (raw === undefined || !Number.isFinite(limit) || limit < 0) {
        throw new BusinessError("Invalid limitUSD. Must be non-negative number.");
      }
      paymentService.setAutoApproveLimit(limit);
      context.audit("agentic_payment.limit_updated", "payments", { limitUSD: limit });
      return {
        success: true,
        autoApproveLimitUSD: limit,
      };
    }
    if (input.limitUSD !== undefined) {
      paymentService.setAutoApproveLimit(input.limitUSD);
      return {
        success: true,
        message: `Agentic payment auto-approval limit set to $${input.limitUSD.toFixed(2)} USD.`,
        autoApproveLimitUSD: input.limitUSD,
      };
    }
  }

  const status = await paymentService.getWalletStatus();
  if (walletMode === "rest") {
    return status;
  }
  return {
    success: true,
    ...status,
  };
}

export async function executeCheckPaymentBudget(
  input: { operation: string; amountCents: number },
  context: McpToolContext,
): Promise<PaymentBudgetGatewayResult> {
  const actingLogin = context.actingLogin?.();
  await recordDoorHop(context, "mcp_pay_check_payment_budget", "PaymentsAgent");
  const result = await checkPaymentBudgetViaGateway(context.env, actingLogin, input);
  context.audit("mcp_pay_check_payment_budget", "mcp", {
    actingLogin: actingLogin ?? null,
    operation: input.operation,
    amountCents: input.amountCents,
    agentId: result.agentId,
    allowed: result.allowed,
  });
  return result;
}

export async function executeGetPaymentBudget(
  input: { operation?: string; amountCents?: number },
  context: McpToolContext,
): Promise<PaymentBudgetGatewayResult> {
  const actingLogin = context.actingLogin?.();
  await recordDoorHop(context, "mcp_pay_get_payment_budget", "PaymentsAgent");
  const op = input.operation ?? "mcp_pay_paid_options_screener";
  const amount = input.amountCents ?? 5;
  const result = await checkPaymentBudgetViaGateway(context.env, actingLogin, {
    operation: op,
    amountCents: amount,
  });
  context.audit("mcp_pay_get_payment_budget", "mcp", {
    actingLogin: actingLogin ?? null,
    operation: op,
    amountCents: amount,
    agentId: result.agentId,
    allowed: result.allowed,
  });
  return result;
}

export async function executeGetPaymentsOverview(
  input: { limit?: number },
  context: McpToolContext,
): Promise<PaymentsOverviewGatewayResult> {
  const actingLogin = context.actingLogin?.();
  await recordDoorHop(context, "mcp_pay_get_payments_overview", "PaymentsAgent");
  const result = await getPaymentsOverviewViaGateway(context.env, actingLogin, input.limit);
  context.audit("mcp_pay_get_payments_overview", "mcp", {
    actingLogin: actingLogin ?? null,
    todaySpentCents: result.todaySpentCents,
    count: result.recentPayments.length,
  });
  return result;
}

/** Served tool name -> core handler. The one dispatch the gateway,
 *  chat turn, /mcp, async executor and payments REST routes share. */
export const SUPRAPAY_HANDLERS: Record<
  string,
  (input: any, context: McpToolContext) => Promise<any>
> = {
  mcp_pay_draft_payment: executeDraftPayment,
  mcp_pay_confirm_payment_draft: executeConfirmPaymentDraft,
  mcp_pay_get_payment_gateways: executeGetPaymentGateways,
  mcp_pay_get_transactions: executeGetTransactions,
  mcp_pay_paid_options_screener: executePaidOptionsScreener,
  mcp_pay_paid_market_research: executePaidMarketResearch,
  mcp_pay_agentic_wallet_status: executeAgenticWalletStatus,
  mcp_pay_check_payment_budget: executeCheckPaymentBudget,
  mcp_pay_get_payment_budget: executeGetPaymentBudget,
  mcp_pay_get_payments_overview: executeGetPaymentsOverview,
};

export function isSupraPayToolName(name: string): boolean {
  return name in SUPRAPAY_HANDLERS;
}

export interface SupraPayExecutionInput {
  env: Env;
  orm?: DatabaseORM;
  sessionId: string;
  principal?: McpToolContext["principal"];
  actingLogin?: () => string | undefined;
  traceparent?: () => string | undefined;
  permissionPort?: McpToolContext["permissionPort"];
  permissionDecisionSink?: ObservabilitySink;
  executionContext?: McpToolContext["executionContext"];
  scopedPaymentsModes?: McpToolContext["scopedPaymentsModes"];
  storage?: McpToolContext["storage"];
  asyncJobId?: string;
  signal?: AbortSignal;
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  audit: McpToolContext["audit"];
  submitJob?: (
    job: AsyncJobSubmission,
  ) => Promise<{ jobId: string; status: "queued"; statusUrl: string }>;
  getJob?: (jobId: string) => unknown | Promise<unknown>;
  listJobs?: () => unknown[] | Promise<unknown[]>;
}

const defaultPermissionPort = createProductionMcpPermissionPort();

/**
 * Execute one SupraPay operation directly (no command registry):
 * build the facade exactly as executePlatformCommand did, then run
 * the same mcp:payments permission gate the registry gate runner
 * applied, so scope behavior is preserved on every surface.
 */
export async function executeSupraPayTool(
  toolName: string,
  args: Record<string, any>,
  input: SupraPayExecutionInput,
): Promise<any> {
  const handler = SUPRAPAY_HANDLERS[toolName];
  if (!handler) {
    throw new BusinessError(`MCP Tool '${toolName}' is not registered`);
  }
  const facade = new McpSystemFacade(input.env, input.orm, input.sessionId);
  const context = {
    ...(input as unknown as McpToolContext),
    facade,
    permissionDecisionSink: input.permissionDecisionSink ?? createObservabilitySink(input.env),
  } as McpToolContext;
  const port = context.permissionPort ?? defaultPermissionPort;
  const principal = context.principal ?? { kind: "system" as const, login: null };
  return executeWithPermissionGate({
    port,
    principal,
    toolName,
    sessionId: context.sessionId,
    audit: context.audit,
    decisionSink: context.permissionDecisionSink,
    executionContext: context.executionContext,
    run: (executionId) => handler(args ?? {}, { ...context, executionId }),
  });
}
