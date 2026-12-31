// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
import { describe, expect, it } from "vitest";
import { SUPRATIK_OPERATION_LIST, SUPRATIK_GATEWAY_OPERATIONS, apiNameFor, mcpNameFor } from "../src/supra/supratik/gateway/operations";

describe("SupraTik one-schema gateway parity (#7853)", () => {
  it("has 48 operations with identical api/mcp remainder", () => {
    expect(SUPRATIK_GATEWAY_OPERATIONS).toHaveLength(48);
    for (const op of SUPRATIK_GATEWAY_OPERATIONS) {
      expect(op.apiName).toBe(apiNameFor(op.operation));
      expect(op.mcpName).toBe(mcpNameFor(op.operation));
      expect(op.apiName.replace("api_tik_", "")).toBe(op.mcpName.replace("mcp_tik_", ""));
      expect(op.path).toBe("/api/v2/tik/" + op.apiName);
    }
  });
  it("every API operation has a same-remainder MCP tool and vice versa", () => {
    const api = SUPRATIK_OPERATION_LIST.map((o) => o.apiName.replace("api_tik_", "")).sort();
    const mcp = SUPRATIK_OPERATION_LIST.map((o) => o.mcpName.replace("mcp_tik_", "")).sort();
    expect(api).toEqual(mcp);
    expect(new Set(api).size).toBe(48);
  });
  it("keeps goal and schedule gateway separate", () => {
    const ops = SUPRATIK_GATEWAY_OPERATIONS.map((o) => o.operation);
    expect(ops).toContain("goal_create");
    expect(ops).toContain("schedule_create");
    expect(ops.filter((o) => o.startsWith("goal_"))).toHaveLength(9);
    expect(ops.filter((o) => o.startsWith("schedule_"))).toHaveLength(21);
  });
  it("catalogue and health handlers answer without legacy", async () => {
    const catalogue = SUPRATIK_GATEWAY_OPERATIONS.find((o) => o.operation === "catalogue");
    const out = await catalogue?.handler({} as never, {});
    expect(out?.apiName).toBe("api_tik_catalogue");
    expect(out?.mcpName).toBe("mcp_tik_catalogue");
  });
});
