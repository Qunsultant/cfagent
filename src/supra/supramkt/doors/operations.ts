/**
 * SupraMkt one-schema door registry (#7793). SSOT for both doors:
 * api_mkt_<operation> (Hono/OpenAPI) and mcp_mkt_<operation> (MCP
 * tool) share the identical remainder, generated from this one
 * registry (slug mkt, naming convention #7843, pattern
 * src/supra/supratik/doors/operations.ts). The operation remainder
 * is the moved core body's own name; no legacy name, alias
 * (the 9 foss_* DeprecatedToolAlias registrations are removed,
 * not renamed), fallback, command registry, or SupraFlo layer
 * sits between a client and the operation. UX consumes the API
 * directly, MCP clients and agents consume the tool directly.
 *
 * Broker-neutral: tenant / broker / user stay distinct, the
 * selected broker/mode in Settings governs or the operation
 * refuses by name (no fallback broker), paper-first defaults
 * live in the core bodies, and FILLED/EXECUTED is reported only
 * on an explicit broker success signal (honesty contract in the
 * moved core).
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  declareToolScope,
  resolveToolScope,
} from "@supra/sec/authz/mcpPermissionPorts";
import { z } from "zod";
import { SUPRAMKT_OPERATION_SCOPES } from "./mktNames";
import type { Env } from "../../../types";
import { executeSupraMktOperation } from "../adapters";
import type {
  SupraMktCaller,
  SupraMktOverrides,
  SupraMktOperationPort,
  SupraMktScope,
} from "../ports";
import {
  MarketDataGetQuoteCommand,
  MarketDataFundamentalsCommand,
  MarketDataHistoricalBarsCommand,
  MarketDataResearchCommand,
  AlpacaSnapshotCommand,
  AlpacaAccountCommand,
  AlpacaPositionsCommand,
  AlpacaOrdersCommand,
  AlpacaPlaceOrderCommand,
  AlpacaExecuteOrderCommand,
  AlpacaPlaceBracketLadderCommand,
  AlpacaCancelBracketLadderCommand,
  AlpacaGetQuoteCommand,
  AlpacaGetOptionChainCommand,
  AlpacaPreviewOrderCommand,
} from "../core/marketData";
import {
  ETradeMarketScanCommand,
  ETradeGetQuoteCommand,
  ETradePreviewOrderCommand,
  ETradeExecuteOrderCommand,
  ETradeGetPositionsCommand,
  ETradeAuthStatusCommand,
  ETradeAccountDiscoveryCommand,
  ETradeOrdersCommand,
  ETradeCancelOrderCommand,
} from "../core/etrade";
import {
  PublicGetQuoteCommand,
  PublicAccountCommand,
  PublicPreviewOrderCommand,
  PublicPlaceOrderCommand,
  PublicOrdersCommand,
  PublicCancelOrderCommand,
} from "../core/publicBroker";
import {
  AlpacaCancelOrderCommand,
  AlpacaReplaceOrderCommand,
  AlpacaExerciseOptionCommand,
  AlpacaCancelTickerCommand,
  AlpacaCancelAllCommand,
} from "../core/cancelOrder";
import {
  BrokerOrderCancelCommand,
  BrokerOrderReplaceCommand,
  BrokerOrderPreviewCommand,
  BrokerOrderCreateCommand,
  BrokerOrdersListCommand,
  BrokerOrderCancelTickerCommand,
  BrokerOrderCancelAllCommand,
} from "../core/brokerOrder";
import {
  BrokerAccountBindingCommand,
} from "../core/accountBinding";
import {
  TradingLimitsCommand,
} from "../core/tradingLimits";

export const SUPRAMKT_SLUG = "mkt" as const;
export const apiNameFor = (operation: string) => "api_mkt_" + operation;
export const mcpNameFor = (operation: string) => "mcp_mkt_" + operation;

export const mktOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type MktOutput = z.infer<typeof mktOutputSchema>;

export interface MktDoorOperation {
  operation: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: SupraMktScope;
  method: "get" | "post";
  path: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: typeof mktOutputSchema;
  /** The moved core body (port) behind this door. */
  body: SupraMktOperationPort;
  handler: (
    env: Env,
    input: Record<string, unknown>,
    caller: SupraMktCaller,
    overrides?: SupraMktOverrides,
  ) => Promise<MktOutput>;
}

function define(body: SupraMktOperationPort): MktDoorOperation {
  const operation = body.name;
  const scope = SUPRAMKT_OPERATION_SCOPES[
    operation as keyof typeof SUPRAMKT_OPERATION_SCOPES
  ] as SupraMktScope;
  if (!scope) {
    throw new Error(`SupraMkt operation ${operation} has no scope declaration in doors/mktNames.ts`);
  }
  const mcpName = mcpNameFor(operation);
  return {
    operation,
    apiName: apiNameFor(operation),
    mcpName,
    description: body.description,
    scope,
    method: scope === "mcp:read" ? "get" : "post",
    path: "/api/v2/mkt/" + apiNameFor(operation),
    inputSchema: body.zodSchema as z.ZodTypeAny,
    outputSchema: mktOutputSchema,
    body,
    handler: async (env, input, caller, overrides) => ({
      operation,
      apiName: apiNameFor(operation),
      mcpName,
      data: await executeSupraMktOperation(
        mcpName,
        body,
        env,
        input,
        caller,
        overrides,
      ),
    }),
  };
}

/** Resolve a door operation by its mcp_mkt_* name (#7793). */
export function supraMktOperation(mcpName: string): MktDoorOperation | undefined {
  return SUPRAMKT_DOOR_OPERATIONS.find((op) => op.mcpName === mcpName);
}

/** The moved core body behind an mcp_mkt_* door (#7793). */
export function supraMktOperationBody(
  mcpName: string,
): SupraMktOperationPort | undefined {
  return supraMktOperation(mcpName)?.body;
}

/** The 44 market/broker operations moved off the registry (#7793). */
export const SUPRAMKT_DOOR_OPERATIONS: MktDoorOperation[] = [
  define(new MarketDataGetQuoteCommand()),
  define(new MarketDataFundamentalsCommand()),
  define(new MarketDataHistoricalBarsCommand()),
  define(new MarketDataResearchCommand()),
  define(new AlpacaSnapshotCommand()),
  define(new AlpacaAccountCommand()),
  define(new AlpacaPositionsCommand()),
  define(new AlpacaOrdersCommand()),
  define(new AlpacaPlaceOrderCommand()),
  define(new AlpacaExecuteOrderCommand()),
  define(new AlpacaPlaceBracketLadderCommand()),
  define(new AlpacaCancelBracketLadderCommand()),
  define(new AlpacaGetQuoteCommand()),
  define(new AlpacaGetOptionChainCommand()),
  define(new AlpacaPreviewOrderCommand()),
  define(new ETradeMarketScanCommand()),
  define(new ETradeGetQuoteCommand()),
  define(new ETradePreviewOrderCommand()),
  define(new ETradeExecuteOrderCommand()),
  define(new ETradeGetPositionsCommand()),
  define(new ETradeAuthStatusCommand()),
  define(new ETradeAccountDiscoveryCommand()),
  define(new ETradeOrdersCommand()),
  define(new ETradeCancelOrderCommand()),
  define(new PublicGetQuoteCommand()),
  define(new PublicAccountCommand()),
  define(new PublicPreviewOrderCommand()),
  define(new PublicPlaceOrderCommand()),
  define(new PublicOrdersCommand()),
  define(new PublicCancelOrderCommand()),
  define(new AlpacaCancelOrderCommand()),
  define(new AlpacaReplaceOrderCommand()),
  define(new AlpacaExerciseOptionCommand()),
  define(new AlpacaCancelTickerCommand()),
  define(new AlpacaCancelAllCommand()),
  define(new BrokerOrderCancelCommand()),
  define(new BrokerOrderReplaceCommand()),
  define(new BrokerOrderPreviewCommand()),
  define(new BrokerOrderCreateCommand()),
  define(new BrokerOrdersListCommand()),
  define(new BrokerOrderCancelTickerCommand()),
  define(new BrokerOrderCancelAllCommand()),
  define(new BrokerAccountBindingCommand()),
  define(new TradingLimitsCommand()),
];

export const SUPRAMKT_DOOR_CATALOGUE = SUPRAMKT_DOOR_OPERATIONS.map(
  (op) => ({
    operation: op.operation,
    apiName: op.apiName,
    mcpName: op.mcpName,
    method: op.method,
    path: op.path,
    scope: op.scope,
    description: op.description,
  }),
);

/** MCP metadata derived from the registry — never hand-listed. */
export const SUPRAMKT_MCP_TOOL_METADATA = SUPRAMKT_DOOR_OPERATIONS.map(
  (op) => ({
    name: op.mcpName,
    scope: (op.scope === "mcp:read" ? "mcp:read" : "mcp:write") as
      | "mcp:read"
      | "mcp:write",
    executionMode: "sync" as const,
    description: op.description,
  }),
);

// Declare at module load so every door (API route, MCP tool,
// catalogue) resolves scopes without a separate registration step.
declareSupraMktToolScopes();

/** Scopes are static, derived in SupraSec from doors/mktNames.ts; this remains an idempotent no-op check for existing callers. */
export function declareSupraMktToolScopes(): void {
  for (const op of SUPRAMKT_DOOR_OPERATIONS) {
    if (!resolveToolScope(op.mcpName)) {
      declareToolScope(op.mcpName, op.scope);
    }
  }
}

/**
 * Register every SupraMkt MCP tool directly from this home —
 * composed in src/mcps/v2/server.ts. Input is validated by the
 * operation's own schema before the handler runs; output is
 * parsed by the one output schema so REST and MCP cannot drift.
 */
export function registerSupraMktMcpTools(
  server: McpServer,
  env: Env,
  caller: SupraMktCaller,
): void {
  declareSupraMktToolScopes();
  for (const op of SUPRAMKT_DOOR_OPERATIONS) {
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const input = op.inputSchema.parse(args ?? {}) as Record<
          string,
          unknown
        >;
        const output = op.outputSchema.parse(
          await op.handler(env, input, caller),
        );
        return {
          content: [{ type: "text" as const, text: JSON.stringify(output) }],
        };
      },
    );
  }
}
