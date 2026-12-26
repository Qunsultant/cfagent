// @generated from operation definitions (#8769) — DO NOT EDIT by hand; regenerate from definitions.
import { describe, expect, it } from "vitest";
import { OPTIONS_COPILOT_DOORS } from "../../../../src/supra/suprares/doors/optionsCopilotMcpTools";

describe("suprares gateway definitions (#8769)", () => {
  it("every operation is one defineOperation definition with api/mcp names", () => {
    expect(OPTIONS_COPILOT_DOORS.length).toBeGreaterThan(0);
    for (const op of OPTIONS_COPILOT_DOORS) {
      expect(op.apiName.length).toBeGreaterThan(0);
      expect(op.mcpName.length).toBeGreaterThan(0);
      expect(op.permission).toBeDefined();
      expect(op.service.name.length).toBeGreaterThan(0);
    }
  });
});
