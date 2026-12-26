// @generated from operation definitions (#8769) — DO NOT EDIT by hand; regenerate from definitions.
import { describe, expect, it } from "vitest";
import { TRADING_DOORS } from "../../../../src/supra/supraexe/doors/tradingMcpTools";

describe("supraexe gateway definitions (#8769)", () => {
  it("every operation is one defineOperation definition with api/mcp names", () => {
    expect(TRADING_DOORS.length).toBeGreaterThan(0);
    for (const op of TRADING_DOORS) {
      expect(op.apiName.length).toBeGreaterThan(0);
      expect(op.mcpName.length).toBeGreaterThan(0);
      expect(op.permission).toBeDefined();
      expect(op.service.name.length).toBeGreaterThan(0);
    }
  });
});
