import { describe, expect, it } from "vitest";
import { SUPRATIK_DOOR_CATALOGUE, SUPRATIK_DOOR_OPERATIONS, apiNameFor, mcpNameFor } from "../src/supra/supratik/doors/operations";

describe("SupraTik one-schema doors parity (#7853)", () => {
  it("has 34 operations with identical api/mcp remainder", () => {
    expect(SUPRATIK_DOOR_OPERATIONS).toHaveLength(34);
    for (const op of SUPRATIK_DOOR_OPERATIONS) {
      expect(op.apiName).toBe(apiNameFor(op.operation));
      expect(op.mcpName).toBe(mcpNameFor(op.operation));
      expect(op.apiName.replace("api_tik_", "")).toBe(op.mcpName.replace("mcp_tik_", ""));
      expect(op.path).toBe("/api/v2/tik/" + op.apiName);
    }
  });
  it("every API operation has a same-remainder MCP tool and vice versa", () => {
    const api = SUPRATIK_DOOR_CATALOGUE.map((o) => o.apiName.replace("api_tik_", "")).sort();
    const mcp = SUPRATIK_DOOR_CATALOGUE.map((o) => o.mcpName.replace("mcp_tik_", "")).sort();
    expect(api).toEqual(mcp);
    expect(new Set(api).size).toBe(34);
  });
  it("keeps goal and schedule doors separate", () => {
    const ops = SUPRATIK_DOOR_OPERATIONS.map((o) => o.operation);
    expect(ops).toContain("goal_create");
    expect(ops).toContain("schedule_create");
    expect(ops.filter((o) => o.startsWith("goal_"))).toHaveLength(8);
    expect(ops.filter((o) => o.startsWith("schedule_"))).toHaveLength(12);
  });
  it("catalogue and health handlers answer without legacy", async () => {
    const catalogue = SUPRATIK_DOOR_OPERATIONS.find((o) => o.operation === "catalogue");
    const out = await catalogue?.handler({} as never, {});
    expect(out?.apiName).toBe("api_tik_catalogue");
    expect(out?.mcpName).toBe("mcp_tik_catalogue");
  });
});
