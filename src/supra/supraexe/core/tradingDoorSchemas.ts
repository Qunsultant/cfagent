/**
 * SupraExe trading door schemas — field-level zod in the service
 * core, one schema generating API + MCP (extraction rule 4).
 * Shapes copied verbatim from the retired mesh-door command
 * classes; no field widened or narrowed in the move.
 */
import { z } from "zod";

export const tradeActionSchema = z.enum(["BUY", "SELL", "BUY_TO_COVER", "SELL_SHORT"]);
export const tradeOrderTypeSchema = z.enum(["MARKET", "LIMIT", "STOP", "STOP_LIMIT"]);

export const ProposeStockTradeInputSchema = z.object({
  symbol: z.string().min(1).describe("The stock symbol"),
  action: tradeActionSchema.describe("BUY, SELL, BUY_TO_COVER, or SELL_SHORT"),
  quantity: z.number().positive().describe("Share quantity"),
  orderType: tradeOrderTypeSchema.optional().describe("Order type (optional)"),
  limitPrice: z.number().positive().optional().describe("Limit price (optional)"),
  stopPrice: z.number().positive().optional().describe("Stop price (optional)"),
  provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
});

export const optionLegSchema = z.object({
  underlyingSymbol: z.string().min(1).describe("The leg's underlying symbol"),
  securityType: z.literal("OPTN").describe("Leg security type (OPTN)"),
  side: z.enum(["BUY", "SELL"]).describe("Leg side"),
  quantity: z.number().positive().describe("Leg quantity"),
  optionType: z.enum(["CALL", "PUT"]).optional().describe("CALL or PUT (optional)"),
  strike: z.number().positive().optional().describe("Strike price (optional)"),
  expirationDate: z.string().optional().describe("Expiration date (optional)"),
});

export const ProposeOptionsTradeInputSchema = z.object({
  symbol: z.string().min(1).describe("The underlying symbol"),
  action: tradeActionSchema.describe("BUY, SELL, BUY_TO_COVER, or SELL_SHORT"),
  quantity: z.number().positive().describe("Contract quantity"),
  optionLegs: z.array(optionLegSchema).min(1).describe("The option legs (at least one)"),
  orderType: tradeOrderTypeSchema.optional().describe("Order type (optional)"),
  limitPrice: z.number().positive().optional().describe("Limit price (optional)"),
  stopPrice: z.number().positive().optional().describe("Stop price (optional)"),
  strategyNetDebit: z.number().optional().describe("Strategy net debit (optional)"),
  provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
});

export const GetTradingAccountsInputSchema = z.object({
  provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
});

export const GetTradingPositionsInputSchema = z.object({
  accountKey: z.string().min(1).optional().describe("Account key (optional)"),
  provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
});

export const GetTradingQuoteInputSchema = z.object({
  symbol: z.string().min(1).describe("The symbol to quote"),
  provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
});

export const StartTradeApprovalInputSchema = z.object({
  orderId: z.string().min(1).describe("The proposal's order id"),
  provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
});

export const DecideTradeApprovalInputSchema = z.object({
  workflowId: z.string().min(1).describe("The approval run's workflowId"),
  decision: z.enum(["approved", "rejected"]).describe("approved or rejected"),
  reason: z.string().min(1).optional().describe("Decision reason (optional)"),
});

export const GetTradeApprovalStatusInputSchema = z.object({
  workflowId: z.string().min(1).describe("The approval run's workflowId"),
});

/**
 * #8388: pre-trade approval ticket (ex mesh-door command).
 * No proposerDid field — derived server-side from the acting
 * login in the door; identity is never caller-supplied.
 */
export const SlackSendPreTradeApprovalInputSchema = z.object({
  draft: z.object({
    orderId: z.string().min(1).describe("The draft order id"),
    symbol: z.string().min(1).describe("The draft symbol"),
    action: tradeActionSchema.describe("The draft action"),
    quantity: z.number().positive().describe("The draft quantity"),
    orderType: tradeOrderTypeSchema.optional().describe("Order type (optional)"),
    limitPrice: z.number().positive().optional().describe("Limit price (optional)"),
    estimatedPrice: z.union([z.number(), z.string()]).optional().describe("Estimated price (optional)"),
    estimatedTotal: z.union([z.number(), z.string()]).optional().describe("Estimated total (optional)"),
    commission: z.union([z.number(), z.string()]).optional().describe("Commission (optional)"),
    expiresAt: z.string().optional().describe("Expiry (optional)"),
    notes: z.string().optional().describe("Notes (optional)"),
  }).describe("The order draft"),
  channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
  threadTs: z.string().min(1).optional().describe("Thread timestamp (optional)"),
});
