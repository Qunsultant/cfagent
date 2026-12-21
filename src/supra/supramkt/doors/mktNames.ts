/**
 * SupraMkt operation names + scopes leaf (#7793).
 *
 * One definition, no imports: the operations registry
 * (doors/operations.ts) derives each door's scope from this record,
 * and the SupraSec permission registry derives its static
 * MCP_TOOL_SCOPES entries from it (the screenerNames precedent), so
 * scope resolution never depends on which module a consumer imported
 * first. Trade scope is preserved exactly as the moved registry
 * commands declared it.
 */
export type SupraMktOperationScope = "mcp:read" | "mcp:write" | "mcp:trade";

export const SUPRAMKT_OPERATION_SCOPES = {
  market_data_get_quote: "mcp:read",
  market_data_company_fundamentals: "mcp:read",
  market_data_historical_bars: "mcp:read",
  market_data_research: "mcp:read",
  alpaca_snapshot: "mcp:read",
  alpaca_account: "mcp:read",
  alpaca_positions: "mcp:read",
  alpaca_orders: "mcp:read",
  alpaca_place_order: "mcp:trade",
  alpaca_execute_order: "mcp:trade",
  alpaca_place_bracket_ladder: "mcp:trade",
  alpaca_cancel_bracket_ladder: "mcp:trade",
  alpaca_get_quote: "mcp:read",
  alpaca_get_option_chain: "mcp:read",
  alpaca_preview_order: "mcp:trade",
  etrade_market_scan: "mcp:read",
  etrade_get_quote: "mcp:read",
  etrade_preview_order: "mcp:trade",
  etrade_execute_order: "mcp:trade",
  etrade_get_positions: "mcp:read",
  etrade_auth_status: "mcp:read",
  etrade_account_discovery: "mcp:read",
  etrade_orders: "mcp:read",
  etrade_cancel_order: "mcp:trade",
  public_get_quote: "mcp:read",
  public_account: "mcp:read",
  public_preview_order: "mcp:trade",
  public_place_order: "mcp:trade",
  public_orders: "mcp:read",
  public_cancel_order: "mcp:trade",
  alpaca_cancel_order: "mcp:trade",
  alpaca_replace_order: "mcp:trade",
  alpaca_exercise_option: "mcp:trade",
  alpaca_cancel_ticker: "mcp:trade",
  alpaca_cancel_all: "mcp:trade",
  broker_order_cancel: "mcp:trade",
  broker_order_replace: "mcp:trade",
  broker_order_preview: "mcp:trade",
  broker_order_create: "mcp:trade",
  broker_orders_list: "mcp:read",
  broker_order_cancel_ticker: "mcp:trade",
  broker_order_cancel_all: "mcp:trade",
  broker_account_binding: "mcp:write",
  trading_limits: "mcp:trade",
} as const satisfies Record<string, SupraMktOperationScope>;

export type SupraMktOperationName = keyof typeof SUPRAMKT_OPERATION_SCOPES;

export const SUPRAMKT_OPERATION_NAMES = Object.keys(
  SUPRAMKT_OPERATION_SCOPES,
) as SupraMktOperationName[];

export function mktMcpToolName(operation: string): string {
  return "mcp_mkt_" + operation;
}
