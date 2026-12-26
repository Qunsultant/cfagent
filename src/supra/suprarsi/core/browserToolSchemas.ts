/**
 * SupraRSI Browser tool schemas — field-level zod in the core,
 * one schema generating API + MCP (#8388). Mars ruling
 * 2026-12-23: agent tools belong to SupraRSI (all eight
 * Agentic-Tools); Browser snap/capture/scrape are SupraRSI
 * doors, Slack dispatch stays SupraPub. No humanApproved flag
 * (caller-asserted approval is a forgery surface), no
 * webhookUrl (env-configured delivery only).
 */
import { z } from "zod";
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
  legs: z.array(z.object({
    action: z.string().min(1).describe("Leg action"),
    symbol: z.string().min(1).describe("Leg symbol"),
    strike: z.number().optional().describe("Leg strike (optional)"),
    expiry: z.string().optional().describe("Leg expiry (optional)"),
    type: z.string().optional().describe("Leg type (optional)"),
  })).optional().describe("Option legs (optional)"),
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
export const BrowserScrapeTablesInputSchema = z.object({
  url: z.string().min(1).describe("The page URL to scrape"),
});
