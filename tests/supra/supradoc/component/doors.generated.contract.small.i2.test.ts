// @vitest-environment node
/**
 * Generated mirrored contract (#8578 slice 1): cases generated
 * from the one definition registry (SUPRADOC_DOORS) — every door
 * carries schema/permission/named service and an immutable
 * operationId; projections derive from the definition.
 */
import { describe, expect, it } from "vitest";

describe("SupraDoc doors one definition (#8578)", () => {
  it("every door is a frozen one definition with derived projections", () => {
    expect(SUPRADOC_DOORS.length).toBeGreaterThan(0);
    for (const door of SUPRADOC_DOORS) {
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
    expect(new Set(SUPRADOC_DOORS.map((d) => d.operationId)).size).toBe(SUPRADOC_DOORS.length);
  });
});

// Retired manual test moved here on generated equivalence (#8578):
// tests/report_doors_supradoc.test.ts (titles preserved).
/** #8358 reports extraction parity: Declared Doors name/scope/HITL/execution. */
import {
  SUPRADOC_DOORS,
  SUPRADOC_MCP_OPERATIONS,
  isSupraDocTool,
} from "../../../../src/supra/supradoc/doors/mcpTools";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../../../../src/supra/supraflo/core/asyncJobModes";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("SupraDoc report Declared Doors (#8358)", () => {
  it("names/scopes/HITL/execution parity", () => {
    expect(SUPRADOC_DOORS.map((d) => d.mcpName)).toEqual([
      "list_report_assets",
      "get_report_asset",
      "generate_report_asset",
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
      "mcp:read",
      "mcp:read",
      "mcp:write",
    ]);
  });
  it("meshDoors carries no report code", () => {
    const text = readFileSync(join(process.cwd(), "src/agents/orchestrator/meshDoors.ts"), "utf8");
    expect(text).not.toMatch(/ReportAssetViaDoor|listSupraDocReportAssets|@supra\/doc/);
  });
});
