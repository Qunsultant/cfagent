import { describe, expect, it } from "vitest";
import { TRADING_DOORS, TRADING_OPERATIONS } from "../src/supra/supraexe/doors/tradingMcpTools";

describe("SupraExe trading Declared Doors parity", () => {
  it("preserves names, scopes, HITL, execution parity (sync x4, queued reads x4)", () => {
    expect(
      TRADING_DOORS.map((d) => [
        d.mcpName,
        "scope" in d.auth ? d.auth.scope : "public",
        d.hitl,
        d.execution,
      ]),
    ).toEqual([
      ["propose_stock_trade", "mcp:trade", "none", "sync"],
      ["propose_options_trade", "mcp:trade", "none", "sync"],
      ["get_trading_accounts", "mcp:read", "none", "supraflo"],
      ["get_trading_positions", "mcp:read", "none", "supraflo"],
      ["get_trading_quote", "mcp:read", "none", "supraflo"],
      ["start_trade_approval", "mcp:trade", "approval", "sync"],
      ["decide_trade_approval", "mcp:trade", "approval", "sync"],
      ["get_trade_approval_status", "mcp:read", "none", "supraflo"],
      ["slack_send_pre_trade_approval", "mcp:trade", "approval", "sync"],
    ]);
    expect(TRADING_OPERATIONS).toHaveLength(9);
  });
});
