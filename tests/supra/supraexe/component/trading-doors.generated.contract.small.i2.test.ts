// @vitest-environment node
/**
 * Generated mirrored contract (#8578 slice 1): cases generated
 * from the one definition registry (TRADING_DOORS) — every door
 * carries schema/permission/named service and an immutable
 * operationId; projections derive from the definition.
 */
import { describe, expect, it } from "vitest";

describe("SupraExe trading doors one definition (#8578)", () => {
  it("every door is a frozen one definition with derived projections", () => {
    expect(TRADING_DOORS.length).toBeGreaterThan(0);
    for (const door of TRADING_DOORS) {
      expect(door.operationId).toBe(door.apiName);
      expect(Object.isFrozen(door)).toBe(true);
      expect(Object.isFrozen(door.schema)).toBe(true);
      expect(Object.isFrozen(door.permission)).toBe(true);
      expect(Object.isFrozen(door.service)).toBe(true);
      expect(door.service.name).toContain(".");
      expect(door.handler).toBe(door.service.execute);
      expect(door.hitl).toBe(door.permission.hitl);
      expect(door.inputSchema).toBeTruthy();
      expect(door.scope).toBe(
        "scope" in door.permission && door.permission.scope === "mcp:read" ? "read" : "write",
      );
    }
    expect(new Set(TRADING_DOORS.map((d) => d.operationId)).size).toBe(TRADING_DOORS.length);
  });
});

// Retired manual test moved here on generated equivalence (#8578):
// tests/trading_doors_supraexe.test.ts (titles preserved).
import {
  TRADING_DOORS,
  TRADING_OPERATIONS,
} from "../../../../src/supra/supraexe/doors/tradingMcpTools";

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
