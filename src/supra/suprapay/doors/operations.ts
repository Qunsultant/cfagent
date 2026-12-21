/**
 * SupraPay one-schema door registry (#7793 payment slice).
 * SSOT for both doors, following the SupraTik precedent
 * (src/supra/supratik/doors/operations.ts, #7843 naming):
 * api_pay_<operation> (Hono/OpenAPI, /api/v2/pay/...) and the MCP
 * tool are generated from this one operations array; register
 * directly via server.registerTool from this capability home —
 * no PlatformCommandRegistry, no command layer.
 *
 * NAMING GAP, stated plainly: the MCP served names are the
 * pre-existing tool names (draft_payment, paid_options_screener,
 * check_payment_budget, ...), NOT mcp_pay_<operation>. Renaming
 * would break live chat/catalogue consumers that address these
 * tools by served name (chat prompts tool_openaimp_draft_payment,
 * agent registry command lists, payments REST routes, async-job
 * payloads, product-access and scope declarations). The API names
 * follow api_pay_<operation>; aligning the MCP names to
 * mcp_pay_<operation> needs a coordinated consumer rename slice.
 * Scope is mcp:payments for every operation, exactly as before.
 */
import { z } from "zod";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  declareToolScope,
  resolveToolScope,
} from "@supra/sec/authz/mcpPermissionPorts";
import { optionScreenerFilterFields } from "../../../trading";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import {
  SUPRAPAY_HANDLERS,
  executeSupraPayTool,
  type SupraPayExecutionInput,
} from "../core/paymentOperations";

export const SUPRAPAY_SLUG = "pay" as const;
export const apiNameFor = (operation: string) => "api_pay_" + operation;
/** Intended MCP name under #7843; not yet the served name (see header). */
export const mcpNameFor = (operation: string) => "mcp_pay_" + operation;

export const payOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type PayOutput = z.infer<typeof payOutputSchema>;

export interface PayDoorOperation {
  operation: string;
  apiName: string;
  /** Served MCP tool name (legacy name kept; see header gap). */
  mcpName: string;
  description: string;
  scope: "mcp:payments";
  method: "get" | "post";
  path: string;
  inputSchema: z.ZodObject<z.ZodRawShape>;
  outputSchema: typeof payOutputSchema;
  handler: (input: Record<string, unknown>, context: McpToolContext) => Promise<unknown>;
}

function define(args: {
  operation: string;
  servedName: string;
  description: string;
  method: "get" | "post";
  inputSchema: z.ZodObject<z.ZodRawShape>;
}): PayDoorOperation {
  const handler = SUPRAPAY_HANDLERS[args.servedName];
  if (!handler) throw new BusinessError(`SupraPay operation ${args.servedName} has no core handler`);
  return {
    operation: args.operation,
    apiName: apiNameFor(args.operation),
    mcpName: args.servedName,
    description: args.description,
    scope: "mcp:payments",
    method: args.method,
    path: "/api/v2/pay/" + apiNameFor(args.operation),
    inputSchema: args.inputSchema,
    outputSchema: payOutputSchema,
    handler: (input, context) => handler(input, context),
  };
}

export const SUPRAPAY_DOOR_OPERATIONS: PayDoorOperation[] = [
  define({
    operation: "draft_payment",
    servedName: "draft_payment",
    description: "Prepare an explicit human-authorized payment intent draft (charge, refund, invoice) with Agent Decentralized Identifier (DID) attestation across Stripe, PayPal, or Lemon Squeezy.",
    method: "post",
    inputSchema: z.object({
  amount: z.number().positive().describe("Payment amount in dollars (e.g. 25.00)"),
  currency: z.string().default("USD").describe("Currency code (default: USD)"),
  customer: z.string().min(1).describe("Customer name or organization"),
  gateway: z.enum(["stripe", "paypal", "lemonsqueezy", "sandbox"]).default("stripe").describe("Payment gateway processor"),
  action: z.enum(["charge", "refund", "invoice"]).default("charge").describe("Payment action type"),
  description: z.string().optional().describe("Order description or note"),
  mode: z.string().optional().describe("#1728 run-level PAYMENTS_CREATE_MODE override (mcp | rest)"),
}),
  }),
  define({
    operation: "confirm_payment_draft",
    servedName: "confirm_payment_draft",
    description: "Authorize or reject a pending payment draft using Human-in-the-Loop (HITL) approval with cryptographic verification.",
    method: "post",
    inputSchema: z.object({
  draftId: z.string().describe("The unique payment draft identifier (e.g. pay_12345)"),
  decision: z.enum(["approved", "rejected"]).describe("Human authorization decision"),
  note: z.string().optional().describe("Optional review note or justification"),
  mode: z.string().optional().describe("#1728 run-level PAYMENTS_CONFIRM_MODE override (mcp | rest)"),
}),
  }),
  define({
    operation: "get_payment_gateways",
    servedName: "get_payment_gateways",
    description: "Query multi-gateway processor statuses (Stripe, PayPal, Lemon Squeezy) and registered agent W3C DID identifiers.",
    method: "get",
    inputSchema: z.object({}),
  }),
  define({
    operation: "get_transactions",
    servedName: "get_transactions",
    description: "Query settled payment transactions, drafts, and cryptographic proof signatures from the mas_transactions ledger.",
    method: "get",
    inputSchema: z.object({
  limit: z.number().optional().default(50).describe("Maximum number of transactions to return"),
  status: z.string().optional().describe("Filter by status: completed, awaiting_confirmation, rejected"),
  mode: z.string().optional().describe("#1728 run-level PAYMENTS_TRANSACTIONS_MODE override (mcp | rest)"),
}),
  }),
  define({
    operation: "paid_options_screener",
    servedName: "paid_options_screener",
    description: "Screen live option chains with explicit DTE, Greeks, liquidity, spread, and quote-age inputs. Supply an underlying or a maximum-underlyings limit. Requires Cloudflare Agentic Payment at the approved catalogue price.",
    method: "post",
    inputSchema: z.object({
  underlying: z.string().optional().describe("Optional underlying ticker; omit to discover from current all-exchange listings"),
  maxUnderlyings: optionScreenerFilterFields.maxUnderlyings.describe("Required for broad scans; maximum underlying symbols to query (clamped to 20)"),
  contractType: optionScreenerFilterFields.contractType.describe("Optional option type; omitted screens both"),
  minDelta: optionScreenerFilterFields.minDelta.unwrap().min(0).max(1).optional().describe("Minimum absolute delta (0.0 to 1.0)"),
  maxDelta: optionScreenerFilterFields.maxDelta.unwrap().min(0).max(1).optional().describe("Maximum absolute delta (0.0 to 1.0)"),
  minDte: optionScreenerFilterFields.minDte.describe("Minimum days to expiration"),
  maxDte: optionScreenerFilterFields.maxDte.unwrap().min(1).optional().describe("Maximum days to expiration (defaults to 90 when no DTE bounds are supplied)"),
  minVolume: optionScreenerFilterFields.minVolume.describe("Minimum daily contract volume"),
  minOpenInterest: optionScreenerFilterFields.minOpenInterest.unwrap().int().min(0).optional().describe("Minimum open interest"),
  maxSpreadPct: optionScreenerFilterFields.maxSpreadPct.describe("Maximum bid/ask spread as percent of midpoint"),
  maxQuoteAgeSeconds: optionScreenerFilterFields.maxQuoteAgeSeconds.describe("Quote age reference for freshness labels; does not discard stale rows"),
  limit: optionScreenerFilterFields.limit.describe("Maximum contracts to return (clamped to 500); omitted returns up to 500 matches"),
  paymentSignature: z.string().optional().describe("x402 PAYMENT-SIGNATURE proof (base64 JSON or hex)"),
  underlyingSymbols: z.array(z.string()).optional().describe("#1728 input alias: REST filter spelling for the underlying list"),
  symbol: z.string().optional().describe("#1728 input alias: REST GET query spelling for a single underlying"),
  mode: z.string().optional().describe("#1728 run-level PREMIUM_SCREENER_MODE override (mcp | rest)"),
}),
  }),
  define({
    operation: "paid_market_research",
    servedName: "paid_market_research",
    description: "Generate deep institutional equity research report. Requires Cloudflare Agentic Payment at the approved catalogue price. Supply paymentSignature or call without to receive 402 challenge.",
    method: "post",
    inputSchema: z.object({
  symbol: z.string().optional().default("NVDA").describe("Stock ticker symbol (e.g. NVDA, AAPL)"),
  paymentSignature: z.string().optional().describe("x402 PAYMENT-SIGNATURE proof (base64 JSON or hex)"),
  mode: z.string().optional().describe("#1728 run-level PREMIUM_RESEARCH_MODE override (mcp | rest)"),
}),
  }),
  define({
    operation: "agentic_wallet_status",
    servedName: "agentic_wallet_status",
    description: "Check Cloudflare Agentic Payments (x402/MPP) wallet status, auto-approval threshold, and transaction metrics. NOTE: the balance is a SIMULATED local-ledger figure (a $50.00 local starting credit plus/minus locally recorded entries) — this service does not read any on-chain wallet balance.",
    method: "post",
    inputSchema: z.object({
  action: z.enum(["status", "set_limit"]).optional().default("status").describe("Action to perform"),
  limitUSD: z.number().optional().describe("New auto-approval threshold in USD (e.g. 0.10)"),
  limit: z.number().optional().describe("#1728 input alias (rest mode): same as limitUSD, the REST POST spelling"),
  mode: z.string().optional().describe("#1728 run-level AGENTIC_WALLET_MODE override (mcp | rest)"),
}),
  }),
  define({
    operation: "check_payment_budget",
    servedName: "check_payment_budget",
    description: "Ask PaymentsAgent whether a proposed spend is within budget: evaluates the BudgetGuard against the orchestrator spend bucket (the bucket chat-executed spend is attributed to in the ledger). A check records nothing. The verdict, including a denial's reason, is the guard's own. Requires the chat turn's acting identity.",
    method: "post",
    inputSchema: z.object({
  operation: z.string().min(1).describe("The budget-guarded operation name"),
  amountCents: z.number().int().positive().describe("The proposed spend, in cents"),
}),
  }),
  define({
    operation: "get_payment_budget",
    servedName: "get_payment_budget",
    description: "Retrieve current payment budget and remaining spend allowance for agentic tools (e.g. options screener, market research, search.query, nlq.execute). Evaluates against BudgetGuard and the user's commercial tier. Requires the chat turn's acting identity.",
    method: "get",
    inputSchema: z.object({
  operation: z.string().optional().describe("The budget-guarded operation name (defaults to 'paid_options_screener')."),
  amountCents: z.number().int().positive().optional().describe("The proposed spend, in cents (defaults to 5)."),
}),
  }),
  define({
    operation: "get_payments_overview",
    servedName: "get_payments_overview",
    description: "Read the payments overview through PaymentsAgent: total spent today (cents) and the most recent payments from the ledger of record. Read-only. Requires the chat turn's acting identity.",
    method: "get",
    inputSchema: z.object({
  limit: z.number().int().positive().max(50).optional().describe("Recent payments to include (default 10)"),
}),
  }),
];

export const SUPRAPAY_DOOR_CATALOGUE = SUPRAPAY_DOOR_OPERATIONS.map((op) => ({
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  method: op.method,
  path: op.path,
  scope: op.scope,
  description: op.description,
}));

export const SUPRAPAY_MCP_TOOL_METADATA = SUPRAPAY_DOOR_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

export function payOperationByServedName(name: string): PayDoorOperation | undefined {
  return SUPRAPAY_DOOR_OPERATIONS.find((op) => op.mcpName === name);
}

/** Caller shape the v2 hosts supply (session/api-key identity). */
export interface SupraPayCaller {
  userLogin: string;
  principalKind: string;
}

function executionInputFor(env: Env, caller: SupraPayCaller): SupraPayExecutionInput {
  return {
    env,
    sessionId: caller.userLogin,
    principal: {
      kind: caller.principalKind === "session" ? ("session" as const) : ("api-key" as const),
      login: caller.userLogin,
    },
    actingLogin: () => caller.userLogin,
    audit: () => {},
  };
}

/**
 * Direct MCP registration from the SupraPay home (#7793): one
 * server.registerTool per operation, scope declared here
 * (guarded: the static mcp:payments declarations in SupraSec
 * already name these served tools, and static declarations are
 * immutable — declareToolScope would throw on re-declaration).
 */
export function registerSupraPayMcpTools(
  server: McpServer,
  env: Env,
  caller: SupraPayCaller,
): void {
  for (const op of SUPRAPAY_DOOR_OPERATIONS) {
    if (!resolveToolScope(op.mcpName)) {
      declareToolScope(op.mcpName, op.scope);
    }
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const input = op.inputSchema.parse(args ?? {}) as Record<string, unknown>;
        const data = await executeSupraPayTool(op.mcpName, input, executionInputFor(env, caller));
        return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
      },
    );
  }
}

/** API-door execution: same operation, same schema, envelope out. */
export async function executeSupraPayApiOperation(
  op: PayDoorOperation,
  env: Env,
  caller: SupraPayCaller,
  input: Record<string, unknown>,
): Promise<PayOutput> {
  const parsed = op.inputSchema.parse(input) as Record<string, unknown>;
  const data = await executeSupraPayTool(op.mcpName, parsed, executionInputFor(env, caller));
  return payOutputSchema.parse({
    operation: op.operation,
    apiName: op.apiName,
    mcpName: op.mcpName,
    data,
  });
}
