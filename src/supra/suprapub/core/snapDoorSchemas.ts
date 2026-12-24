/**
 * SupraPub snap door schemas — field-level zod in the service
 * core, one schema generating API + MCP (extraction rule 4,
 * #8388). Shapes copied from the retired mesh-door command
 * classes, with one deliberate narrowing: the caller-supplied
 * `humanApproved` flag is REMOVED. A caller asserting its own
 * human approval is a forgery surface (identity/approval flags
 * are never caller-supplied — the decide_trade_approval
 * precedent); the door never forwards it, so a snap can never
 * claim an approval no flow recorded. No webhookUrl field:
 * delivery targets are env configuration only (#2351 policy).
 */
import { z } from "zod";

export const transactionSnapLegSchema = z.object({
  action: z.string().min(1).describe("Leg action"),
  symbol: z.string().min(1).describe("Leg symbol"),
  strike: z.number().optional().describe("Leg strike (optional)"),
  expiry: z.string().optional().describe("Leg expiry (optional)"),
  type: z.string().optional().describe("Leg type (optional)"),
});

export const transactionSnapSchema = z.object({
  transactionId: z.string().min(1).describe("The transaction id"),
  symbol: z.string().min(1).describe("The transaction symbol"),
  action: z.string().min(1).describe("The transaction action, e.g. BUY"),
  quantity: z.number().describe("The transaction quantity"),
  status: z.string().min(1).describe("The transaction status, e.g. executed"),
  price: z.number().optional().describe("Execution price (optional)"),
  orderType: z.string().optional().describe("Order type (optional)"),
  totalValue: z.number().optional().describe("Total value (optional)"),
  environment: z.string().optional().describe("Environment label (optional)"),
  accountKey: z.string().optional().describe("Account key (optional)"),
  commission: z.number().optional().describe("Commission (optional)"),
  timestamp: z.string().optional().describe("Transaction timestamp (optional)"),
  notes: z.string().optional().describe("Notes (optional)"),
  legs: z.array(transactionSnapLegSchema).optional().describe("Option legs (optional)"),
});

export const BrowserSnapTransactionInputSchema = z.object({
  transaction: transactionSnapSchema.describe("The transaction to snap"),
  channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
  caption: z.string().optional().describe("Caption (optional)"),
});

export const BrowserCapturePageInputSchema = z.object({
  url: z.string().min(1).describe("The page URL to capture"),
  caption: z.string().optional().describe("Caption (optional)"),
  channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
});

export const SlackDispatchTransactionSnapInputSchema = z.object({
  transaction: transactionSnapSchema.describe("The transaction to snap"),
  channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
  caption: z.string().optional().describe("Caption (optional)"),
});
