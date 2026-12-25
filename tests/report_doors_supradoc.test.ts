/** #8358 reports extraction parity: Declared Doors name/scope/HITL/execution. */
import { describe, expect, it } from "vitest";
import { SUPRADOC_DOORS, SUPRADOC_MCP_OPERATIONS, isSupraDocTool } from "../src/supra/supradoc/doors/mcpTools";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../src/supra/supraflo/core/asyncJobModes";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("SupraDoc report Declared Doors (#8358)", () => {
  it("names/scopes/HITL/execution parity", () => {
    expect(SUPRADOC_DOORS.map((d) => d.mcpName)).toEqual([
      "list_report_assets", "get_report_asset", "generate_report_asset",
    ]);
    for (const door of SUPRADOC_DOORS) {
      expect(door.hitl).toBe("none");
      expect(door.execution).toBe("sync");
      expect(isSynchronousMcpTool(door.mcpName)).toBe(true);
      const scope = "scope" in door.auth ? door.auth.scope : undefined;
      expect(scope).toBe(MCP_TOOL_SCOPES[door.mcpName as keyof typeof MCP_TOOL_SCOPES]);
      expect(isSupraDocTool(door.mcpName)).toBe(true);
    }
    expect(SUPRADOC_MCP_OPERATIONS.map((o) => o.scope)).toEqual([
      "mcp:read", "mcp:read", "mcp:write",
    ]);
  });
  it("meshDoors carries no report code", () => {
    const text = readFileSync(join(__dirname, "../src/agents/orchestrator/meshDoors.ts"), "utf8");
    expect(text).not.toMatch(/ReportAssetViaDoor|listSupraDocReportAssets|@supra\/doc/);
  });
});
