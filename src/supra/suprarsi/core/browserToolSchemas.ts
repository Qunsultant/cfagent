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
import { transactionSnapSchema } from "../../suprapub/core/snapDoorSchemas";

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
