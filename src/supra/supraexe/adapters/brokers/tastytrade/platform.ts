/**
 * Tastytrade EXECUTION adapter (SupraExe; split from the mixed
 * SupraTap platform, #8042, owner ruling: data in SupraTap,
 * execution in SupraExe).
 *
 * Composes the SupraTap data platform (status/accounts/positions/
 * quotes/order history) and adds the write path only: order preview
 * (dry-run), human-approved execution, placement, and cancel.
 * Human approval before any trade execution; method bodies moved
 * unchanged from the SupraTap platform.
 */
import type {
  BrokerCancelOrderResult,
  BrokerOrderDraft,
  BrokerOrderExecutionResult,
} from "../../../../../types";
import type {
  ExpectedTradeTerms,
  ITradingPlatform,
  OrderPreviewParams,
  PlaceOrderParams,
} from "../../../../../trading/interfaces";
import {
  AGENT_DIDS,
  createDidAttestationSync,
  getUserDid,
} from "../../../../../agents/did";
import { TastytradeDataPlatform } from "../../../../supratap/adapters/brokers/tastytrade/platform";

function toTastytradeTimeInForce(tif?: string): "Day" | "GTC" | "IOC" | "FOK" {
  switch ((tif ?? "day").toLowerCase()) {
    case "gtc":
      return "GTC";
    case "ioc":
      return "IOC";
    case "fok":
      return "FOK";
    default:
      return "Day";
  }
}

function toTastytradeOrderType(
  orderType?: string,
): "Market" | "Limit" | "Stop" | "Stop Limit" {
  switch ((orderType ?? "MARKET").toUpperCase()) {
    case "LIMIT":
      return "Limit";
    case "STOP":
      return "Stop";
    case "STOP_LIMIT":
      return "Stop Limit";
    default:
      return "Market";
  }
}

function toTastytradeAction(
  action?: string,
): "Buy to Open" | "Sell to Close" | "Buy to Close" | "Sell to Open" {
  switch ((action ?? "BUY").toUpperCase()) {
    case "SELL":
      return "Sell to Close";
    case "BUY_TO_COVER":
      return "Buy to Close";
    case "SELL_SHORT":
      return "Sell to Open";
    default:
      return "Buy to Open";
  }
}

export class TastytradeTradingPlatform
  extends TastytradeDataPlatform
  implements ITradingPlatform
{
  async previewOrder(params: OrderPreviewParams): Promise<BrokerOrderDraft> {
    const accountNumber = await this.resolveDefaultAccountNumber();
    const symbol = params.symbol.trim().toUpperCase();
    const action = params.action ?? params.orderAction ?? "BUY";
    const orderType = params.orderType ?? "LIMIT";

    const dryRunBody = {
      "time-in-force": toTastytradeTimeInForce(params.timeInForce),
      "order-type": toTastytradeOrderType(orderType),
      ...(params.limitPrice !== undefined
        ? { price: String(params.limitPrice) }
        : {}),
      ...(params.stopPrice !== undefined
        ? { "stop-trigger": String(params.stopPrice) }
        : {}),
      legs: [
        {
          "instrument-type":
            params.assetClass === "options" ? "Equity Option" : "Equity",
          symbol,
          quantity: params.quantity,
          action: toTastytradeAction(action),
        },
      ],
    };

    const preview = await this.apiRequest<{
      order?: { id?: string | number };
      "buying-power-effect"?: { "change-in-buying-power"?: string | number };
      "fee-calculation"?: { "total-fees"?: string | number };
      warnings?: Array<{ message?: string }>;
    }>(`/accounts/${encodeURIComponent(accountNumber)}/orders/dry-run`, {
      method: "POST",
      body: JSON.stringify(dryRunBody),
    });

    const estPrice = params.limitPrice ?? params.stopPrice ?? 0;
    const orderId = `tt-draft-${crypto.randomUUID()}`;
    const bpChange = Math.abs(
      Number(preview["buying-power-effect"]?.["change-in-buying-power"] ?? 0) ||
        0,
    );
    const commission = Math.abs(
      Number(preview["fee-calculation"]?.["total-fees"] ?? 0) || 0,
    );
    const estimatedTotal = bpChange || estPrice * params.quantity;
    const authorizerDid = getUserDid(this.userLogin);
    const attestation = createDidAttestationSync({
      draftId: orderId,
      action,
      amount: estimatedTotal,
      currency: "USD",
      customer: `Tastytrade:${symbol}`,
      gateway: this.tradingSide() === "live" ? "live" : "sandbox",
      proposerDid: AGENT_DIDS.TRADING,
      authorizerDid,
    });

    const draft: BrokerOrderDraft = {
      orderId,
      previewId: preview.order?.id ? String(preview.order.id) : orderId,
      symbol,
      action,
      orderAction: action,
      orderType,
      quantity: params.quantity,
      estimatedPrice: estPrice,
      limitPrice: params.limitPrice,
      stopPrice: params.stopPrice,
      term:
        (params.timeInForce ?? "day").toLowerCase() === "gtc"
          ? "GOOD_UNTIL_CANCEL"
          : "GOOD_FOR_DAY",
      estimatedCommission: commission,
      estimatedTotal,
      status: "previewed",
      proposerDid: AGENT_DIDS.TRADING,
      authorizerDid,
      proofSignature: attestation.signature,
      previewMessage: `Tastytrade dry-run verified for ${params.quantity} ${symbol}.`,
      broker: "tastytrade",
      previewNotes: Array.isArray(preview.warnings)
        ? preview.warnings
            .map((w) => w.message)
            .filter(Boolean)
            .join("; ") || undefined
        : undefined,
    };

    if (this.orm?.trades) {
      await this.orm.trades.create({
        id: draft.orderId,
        sessionId: params.sessionId || this.userLogin,
        symbol: draft.symbol,
        action: draft.action,
        orderType: draft.orderType,
        quantity: draft.quantity,
        price: draft.estimatedPrice,
        totalValue: draft.estimatedTotal,
        status: draft.status,
        orderRef: draft.previewId,
        stopPrice: draft.stopPrice,
        timeInForce: params.timeInForce,
        proposerDid: draft.proposerDid,
        authorizerDid: draft.authorizerDid,
        proofSignature: draft.proofSignature,
        previewNotes: draft.previewNotes,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    return draft;
  }

  async executeOrder(
    orderId: string,
    authorizerDid: string,
    decision: "approved" | "rejected",
    expectedTerms?: ExpectedTradeTerms,
  ): Promise<BrokerOrderExecutionResult> {
    const nowIso = new Date().toISOString();
    if (decision === "rejected") {
      return {
        success: false,
        orderId,
        executionId: `tt-rej-${orderId}`,
        brokerOrderRef: "",
        authorizerDid,
        status: "rejected",
        symbol: expectedTerms?.symbol ?? "",
        action: expectedTerms?.action ?? "BUY",
        quantity: expectedTerms?.quantity ?? 0,
        executionPrice: 0,
        totalSettled: 0,
        message: "Tastytrade order rejected by human approver.",
        timestamp: nowIso,
      };
    }

    const stored = (await this.orm?.trades?.findById(orderId)) as
      | {
          symbol: string;
          action: string;
          quantity: number;
          orderType: string;
          limitPrice?: number | null;
          stopPrice?: number | null;
          estimatedPrice?: number | null;
          previewId?: string | null;
        }
      | null
      | undefined;
    if (!stored) {
      return {
        success: false,
        orderId,
        executionId: `tt-err-${orderId}`,
        brokerOrderRef: "",
        authorizerDid,
        status: "failed",
        symbol: expectedTerms?.symbol ?? "",
        action: expectedTerms?.action ?? "BUY",
        quantity: expectedTerms?.quantity ?? 0,
        executionPrice: 0,
        totalSettled: 0,
        message: `Order draft ${orderId} not found.`,
        timestamp: nowIso,
      };
    }

    if (expectedTerms) {
      const priceDiff = Math.abs(
        (stored.limitPrice ?? stored.estimatedPrice ?? 0) - expectedTerms.price,
      );
      if (
        stored.symbol !== expectedTerms.symbol ||
        stored.action !== expectedTerms.action ||
        stored.quantity !== expectedTerms.quantity ||
        priceDiff > 0.01
      ) {
        return {
          success: false,
          orderId,
          executionId: `tt-err-${orderId}`,
          brokerOrderRef: "",
          authorizerDid,
          status: "failed",
          symbol: stored.symbol,
          action: stored.action,
          quantity: stored.quantity,
          executionPrice: 0,
          totalSettled: 0,
          message:
            "Order draft terms changed after approval; refusing execution.",
          timestamp: nowIso,
        };
      }
    }

    return this.placeOrderRemote({
      orderId,
      symbol: stored.symbol,
      action: stored.action as PlaceOrderParams["action"],
      quantity: stored.quantity,
      orderType: stored.orderType,
      limitPrice: stored.limitPrice ?? undefined,
      stopPrice: stored.stopPrice ?? undefined,
      previewId: stored.previewId ?? undefined,
      userLogin: this.userLogin,
    });
  }

  async placeOrderRemote(
    params: PlaceOrderParams,
  ): Promise<BrokerOrderExecutionResult> {
    const accountNumber = await this.resolveDefaultAccountNumber();
    const symbol = params.symbol.trim().toUpperCase();
    const nowIso = new Date().toISOString();
    const estPrice = Number(params.limitPrice ?? params.stopPrice ?? 0);
    const body = {
      "time-in-force": toTastytradeTimeInForce(params.timeInForce),
      "order-type": toTastytradeOrderType(params.orderType),
      ...(params.limitPrice !== undefined
        ? { price: String(params.limitPrice) }
        : {}),
      ...(params.stopPrice !== undefined
        ? { "stop-trigger": String(params.stopPrice) }
        : {}),
      legs: [
        {
          "instrument-type": "Equity",
          symbol,
          quantity: params.quantity,
          action: toTastytradeAction(params.action),
        },
      ],
    };

    try {
      const placed = await this.apiRequest<{
        order?: { id?: string | number; status?: string };
      }>(`/accounts/${encodeURIComponent(accountNumber)}/orders`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      const brokerOrderId = placed.order?.id
        ? String(placed.order.id)
        : params.orderId;
      const did = getUserDid(this.userLogin);
      const attestation = createDidAttestationSync({
        draftId: brokerOrderId,
        action: params.action,
        amount: estPrice * params.quantity,
        currency: "USD",
        customer: `Tastytrade:${symbol}`,
        gateway: this.tradingSide() === "live" ? "live" : "sandbox",
        proposerDid: AGENT_DIDS.TRADING,
        authorizerDid: did,
      });

      return {
        success: true,
        orderId: params.orderId,
        executionId: `tt-exec-${brokerOrderId}`,
        brokerOrderRef: brokerOrderId,
        authorizerDid: did,
        status: "submitted",
        symbol,
        action: params.action,
        quantity: params.quantity,
        executionPrice: estPrice,
        totalSettled: estPrice * params.quantity,
        didAttestation: {
          proposerDid: AGENT_DIDS.TRADING,
          authorizerDid: did,
          signature: attestation.signature,
        },
        message: `Tastytrade accepted order ${brokerOrderId} for ${params.quantity} ${symbol}.`,
        timestamp: nowIso,
      };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Tastytrade order placement failed.";
      return {
        success: false,
        orderId: params.orderId,
        executionId: `tt-fail-${params.orderId}`,
        brokerOrderRef: "",
        status: "failed",
        symbol,
        action: params.action,
        quantity: params.quantity,
        executionPrice: 0,
        totalSettled: 0,
        message,
        timestamp: nowIso,
      };
    }
  }

  async cancelOrderRemote(
    orderId: string | number,
    accountKey?: string,
  ): Promise<BrokerCancelOrderResult> {
    const accountNumber = await this.resolveDefaultAccountNumber(accountKey);
    const nowIso = new Date().toISOString();
    try {
      await this.apiRequest<unknown>(
        `/accounts/${encodeURIComponent(accountNumber)}/orders/${encodeURIComponent(String(orderId))}`,
        { method: "DELETE" },
      );
      return {
        success: true,
        orderId: String(orderId),
        message: `Tastytrade cancelled order ${orderId}.`,
        timestamp: nowIso,
      };
    } catch (error) {
      return {
        success: false,
        orderId: String(orderId),
        message:
          error instanceof Error ? error.message : "Tastytrade cancel failed.",
        timestamp: nowIso,
      };
    }
  }
}
