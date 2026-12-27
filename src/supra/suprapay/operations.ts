/**
 * SupraPay one-definition operations (#8030 successor, gateway
 * #8769/#8842). Each of the ten payment operations is defined ONCE
 * here (schema + permission + service); the one Hono middleware
 * gateway generates the api_pay_<operation> REST/OpenAPI surface
 * (registerApiOperations) and registerMcpOperations generates the
 * MCP tool from the same definition — no doors, no hand
 * registerTool loop, no manual catalogue, no command registry.
 *
 * Grandfathered served names, recorded once per defineOperation:
 * the MCP names stay the pre-existing served names
 * (draft_payment, paid_options_screener, ...) because live chat,
 * catalogue, budget-product and scope consumers address them by
 * that name; renaming to mcp_pay_<operation> is a separate
 * coordinated consumer-rename slice, explicitly not silently
 * claimed here. Scope is mcp:payments for every operation,
 * exactly as before; confirm_payment_draft keeps HITL confirm.
 * Handlers live in ./core/paymentOperations (moved, never copied).
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import {
  defineOperation,
  operationCatalogueDeclaration,
  operationMcpToolMetadata,
  readGatewayInput,
  registerApiOperations,
  registerMcpOperations,
  type AnyOperationDeclaration,
  type OperationCaller,
} from "@supra/via/gateway";
import { optionScreenerFilterFields } from "../../trading";
import type { Env } from "../../types";
import type { McpToolContext } from "../../patterns/interfaces";
import { executeSupraPayTool } from "./core/paymentOperations";

export const SUPRAPAY_SLUG = "pay" as const;
export const apiNameFor = (operation: string) => "api_pay_" + operation;
/** Canonical MCP name under #7843; served names are grandfathered (header). */
export const mcpNameFor = (operation: string) => "mcp_pay_" + operation;

export const payOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type PayOutput = z.infer<typeof payOutputSchema>;

function define(args: {
  operation: string;
  servedName: string;
  description: string;
  method: "get" | "post";
  hitl?: "none" | "confirm";
  inputSchema: z.ZodObject<z.ZodRawShape>;
}): AnyOperationDeclaration {
  return defineOperation({
    capability: "suprapay",
    slug: SUPRAPAY_SLUG,
    operation: args.operation,
    mcpName: args.servedName,
    method: args.method,
    path: "/api/v2/pay/" + apiNameFor(args.operation),
    description: args.description,
    schema: { input: { body: args.inputSchema }, output: payOutputSchema },
    permission: { scope: "mcp:payments", mode: "session", hitl: args.hitl ?? "none" },
    service: {
      name: `supraPayService.${args.operation}`,
      execute: async (
        input: Record<string, unknown>,
        context: McpToolContext,
      ): Promise<PayOutput> => {
        const data = await executeSupraPayTool(args.servedName, input, {
          env: context.env,
          sessionId: context.sessionId,
          principal: { kind: "session", login: context.sessionId },
          actingLogin: context.actingLogin,
          audit: context.audit,
        });
        return {
          operation: args.operation,
          apiName: apiNameFor(args.operation),
          mcpName: args.servedName,
          data,
        };
      },
    },
    execution: "sync",
    audit: { event: `suprapay.${args.operation}` },
    limits: { rateLimit: { max: 600, windowMs: 60_000 } },
    source: "suprapay/operations.ts:SUPRAPAY_OPERATIONS",
  }) as AnyOperationDeclaration;
}

export const SUPRAPAY_OPERATIONS: AnyOperationDeclaration[] = [
  define({
    operation: "draft_payment",
    servedName: "draft_payment",
    description:
      "Prepare an explicit human-authorized payment intent draft (charge, refund, invoice) with Agent Decentralized Identifier (DID) attestation across Stripe, PayPal, or Lemon Squeezy.",
    method: "post",
    inputSchema: z.object({
      amount: z.number().positive().describe("Payment amount in dollars (e.g. 25.00)"),
      currency: z.string().default("USD").describe("Currency code (default: USD)"),
      customer: z.string().min(1).describe("Customer name or organization"),
      gateway: z
        .enum(["stripe", "paypal", "lemonsqueezy", "sandbox"])
        .default("stripe")
        .describe("Payment gateway processor"),
      action: z
        .enum(["charge", "refund", "invoice"])
        .default("charge")
        .describe("Payment action type"),
      description: z.string().optional().describe("Order description or note"),
      mode: z
        .string()
        .optional()
        .describe("#1728 run-level PAYMENTS_CREATE_MODE override (mcp | rest)"),
    }),
  }),
  define({
    operation: "confirm_payment_draft",
    servedName: "confirm_payment_draft",
    description:
      "Authorize or reject a pending payment draft using Human-in-the-Loop (HITL) approval with cryptographic verification.",
    method: "post",
    hitl: "confirm",
    inputSchema: z.object({
      draftId: z.string().describe("The unique payment draft identifier (e.g. pay_12345)"),
      decision: z.enum(["approved", "rejected"]).describe("Human authorization decision"),
      note: z.string().optional().describe("Optional review note or justification"),
      mode: z
        .string()
        .optional()
        .describe("#1728 run-level PAYMENTS_CONFIRM_MODE override (mcp | rest)"),
    }),
  }),
  define({
    operation: "get_payment_gateways",
    servedName: "get_payment_gateways",
    description:
      "Query multi-gateway processor statuses (Stripe, PayPal, Lemon Squeezy) and registered agent W3C DID identifiers.",
    method: "get",
    inputSchema: z.object({}),
  }),
  define({
    operation: "get_transactions",
    servedName: "get_transactions",
    description:
      "Query settled payment transactions, drafts, and cryptographic proof signatures from the mas_transactions ledger.",
    method: "get",
    inputSchema: z.object({
      limit: z.number().optional().default(50).describe("Maximum number of transactions to return"),
      status: z
        .string()
        .optional()
        .describe("Filter by status: completed, awaiting_confirmation, rejected"),
      mode: z
        .string()
        .optional()
        .describe("#1728 run-level PAYMENTS_TRANSACTIONS_MODE override (mcp | rest)"),
    }),
  }),
  define({
    operation: "paid_options_screener",
    servedName: "paid_options_screener",
    description:
      "Screen live option chains with explicit DTE, Greeks, liquidity, spread, and quote-age inputs. Supply an underlying or a maximum-underlyings limit. Requires Cloudflare Agentic Payment at the approved catalogue price.",
    method: "post",
    inputSchema: z.object({
      underlying: z
        .string()
        .optional()
        .describe(
          "Optional underlying ticker; omit to discover from current all-exchange listings",
        ),
      maxUnderlyings: optionScreenerFilterFields.maxUnderlyings.describe(
        "Required for broad scans; maximum underlying symbols to query (clamped to 20)",
      ),
      contractType: optionScreenerFilterFields.contractType.describe(
        "Optional option type; omitted screens both",
      ),
      minDelta: optionScreenerFilterFields.minDelta
        .unwrap()
        .min(0)
        .max(1)
        .optional()
        .describe("Minimum absolute delta (0.0 to 1.0)"),
      maxDelta: optionScreenerFilterFields.maxDelta
        .unwrap()
        .min(0)
        .max(1)
        .optional()
        .describe("Maximum absolute delta (0.0 to 1.0)"),
      minDte: optionScreenerFilterFields.minDte.describe("Minimum days to expiration"),
      maxDte: optionScreenerFilterFields.maxDte
        .unwrap()
        .min(1)
        .optional()
        .describe("Maximum days to expiration (defaults to 90 when no DTE bounds are supplied)"),
      minVolume: optionScreenerFilterFields.minVolume.describe("Minimum daily contract volume"),
      minOpenInterest: optionScreenerFilterFields.minOpenInterest
        .unwrap()
        .int()
        .min(0)
        .optional()
        .describe("Minimum open interest"),
      maxSpreadPct: optionScreenerFilterFields.maxSpreadPct.describe(
        "Maximum bid/ask spread as percent of midpoint",
      ),
      maxQuoteAgeSeconds: optionScreenerFilterFields.maxQuoteAgeSeconds.describe(
        "Quote age reference for freshness labels; does not discard stale rows",
      ),
      limit: optionScreenerFilterFields.limit.describe(
        "Maximum contracts to return (clamped to 500); omitted returns up to 500 matches",
      ),
      paymentSignature: z
        .string()
        .optional()
        .describe("x402 PAYMENT-SIGNATURE proof (base64 JSON or hex)"),
      underlyingSymbols: z
        .array(z.string())
        .optional()
        .describe("#1728 input alias: REST filter spelling for the underlying list"),
      symbol: z
        .string()
        .optional()
        .describe("#1728 input alias: REST GET query spelling for a single underlying"),
      mode: z
        .string()
        .optional()
        .describe("#1728 run-level PREMIUM_SCREENER_MODE override (mcp | rest)"),
    }),
  }),
  define({
    operation: "paid_market_research",
    servedName: "paid_market_research",
    description:
      "Generate deep institutional equity research report. Requires Cloudflare Agentic Payment at the approved catalogue price. Supply paymentSignature or call without to receive 402 challenge.",
    method: "post",
    inputSchema: z.object({
      symbol: z
        .string()
        .optional()
        .default("NVDA")
        .describe("Stock ticker symbol (e.g. NVDA, AAPL)"),
      paymentSignature: z
        .string()
        .optional()
        .describe("x402 PAYMENT-SIGNATURE proof (base64 JSON or hex)"),
      mode: z
        .string()
        .optional()
        .describe("#1728 run-level PREMIUM_RESEARCH_MODE override (mcp | rest)"),
    }),
  }),
  define({
    operation: "agentic_wallet_status",
    servedName: "agentic_wallet_status",
    description:
      "Check Cloudflare Agentic Payments (x402/MPP) wallet status, auto-approval threshold, and transaction metrics. NOTE: the balance is a SIMULATED local-ledger figure (a $50.00 local starting credit plus/minus locally recorded entries) — this service does not read any on-chain wallet balance.",
    method: "post",
    inputSchema: z.object({
      action: z
        .enum(["status", "set_limit"])
        .optional()
        .default("status")
        .describe("Action to perform"),
      limitUSD: z.number().optional().describe("New auto-approval threshold in USD (e.g. 0.10)"),
      limit: z
        .number()
        .optional()
        .describe("#1728 input alias (rest mode): same as limitUSD, the REST POST spelling"),
      mode: z
        .string()
        .optional()
        .describe("#1728 run-level AGENTIC_WALLET_MODE override (mcp | rest)"),
    }),
  }),
  define({
    operation: "check_payment_budget",
    servedName: "check_payment_budget",
    description:
      "Ask PaymentsAgent whether a proposed spend is within budget: evaluates the BudgetGuard against the orchestrator spend bucket (the bucket chat-executed spend is attributed to in the ledger). A check records nothing. The verdict, including a denial's reason, is the guard's own. Requires the chat turn's acting identity.",
    method: "post",
    inputSchema: z.object({
      operation: z.string().min(1).describe("The budget-guarded operation name"),
      amountCents: z.number().int().positive().describe("The proposed spend, in cents"),
    }),
  }),
  define({
    operation: "get_payment_budget",
    servedName: "get_payment_budget",
    description:
      "Retrieve current payment budget and remaining spend allowance for agentic tools (e.g. options screener, market research, search.query, nlq.execute). Evaluates against BudgetGuard and the user's commercial tier. Requires the chat turn's acting identity.",
    method: "get",
    inputSchema: z.object({
      operation: z
        .string()
        .optional()
        .describe("The budget-guarded operation name (defaults to 'paid_options_screener')."),
      amountCents: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("The proposed spend, in cents (defaults to 5)."),
    }),
  }),
  define({
    operation: "get_payments_overview",
    servedName: "get_payments_overview",
    description:
      "Read the payments overview through PaymentsAgent: total spent today (cents) and the most recent payments from the ledger of record. Read-only. Requires the chat turn's acting identity.",
    method: "get",
    inputSchema: z.object({
      limit: z
        .number()
        .int()
        .positive()
        .max(50)
        .optional()
        .describe("Recent payments to include (default 10)"),
    }),
  }),
];

/** Look up a definition by its grandfathered served MCP name. */
export function payOperationByServedName(name: string): AnyOperationDeclaration | undefined {
  return SUPRAPAY_OPERATIONS.find((op) => op.mcpName === name);
}

/** SupraReg catalogue projection, derived from the one definition. */
export const SUPRAPAY_CATALOGUE = SUPRAPAY_OPERATIONS.map(operationCatalogueDeclaration);

export const SUPRAPAY_MCP_TOOL_METADATA = operationMcpToolMetadata(SUPRAPAY_OPERATIONS);

/**
 * MCP tools generated from the same definitions through the one
 * gateway registrar (#8769): SupraSec mcp:payments gate, audit and
 * trace once. Static scope declarations already name the served
 * tools; registration refuses on any disagreement.
 */
export function registerSupraPayMcpTools(
  server: McpServer,
  env: Env,
  caller: OperationCaller,
): void {
  registerMcpOperations(server, env, caller, SUPRAPAY_OPERATIONS);
}

/** REST surface in the capability home (#8716 residency): the API
 * app supplies only its error schema port. */
export function registerV2SupraPayRoutes(
  app: OpenAPIHono<V2HonoEnv>,
  errorSchema: z.ZodTypeAny,
): void {
  registerApiOperations(app, SUPRAPAY_OPERATIONS, {
    tags: ["SupraPay"],
    errorSchema,
    readInput: readGatewayInput,
  });
}
