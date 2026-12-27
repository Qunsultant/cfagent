// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  SUPRADOC_DOORS,
  SUPRADOC_MCP_TOOLS,
  isSupraDocTool,
} from "../../../../src/supra/supradoc/doors/mcpTools";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../../../../src/supra/supraflo/core/asyncJobModes";
import { readFileSync, existsSync as existsSync7827 } from "node:fs";
import { join } from "node:path";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import { readDoorInput } from "../../supra/supravia/core/doorInput";

/**
 * Generated mirrored contract (#8578 slice 1): cases generated
 * from the one definition registry (SUPRADOC_DOORS) — every door
 * carries schema/permission/named service and an immutable
 * operationId; projections derive from the definition.
 */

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
    expect(SUPRADOC_MCP_TOOLS.map((o) => o.scope)).toEqual([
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

describe("supradoc seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "supradoc");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

// @generated from operation definitions (#8769) — DO NOT EDIT by hand; regenerate from definitions.
import { describe, expect, it } from "vitest";
import { SUPRADOC_DOORS } from "../../../../src/supra/supradoc/doors/mcpTools";

describe("supradoc gateway definitions (#8769)", () => {
  it("every operation is one defineOperation definition with api/mcp names", () => {
    expect(SUPRADOC_DOORS.length).toBeGreaterThan(0);
    for (const op of SUPRADOC_DOORS) {
      expect(op.apiName.length).toBeGreaterThan(0);
      expect(op.mcpName.length).toBeGreaterThan(0);
      expect(op.permission).toBeDefined();
      expect(op.service.name.length).toBeGreaterThan(0);
    }
describe("SupraDoc door input residency (#8716)", () => {
  it("reads door input from the SupraVia capability home", async () => {
    await expect(
      readDoorInput({
        method: "POST",
        url: "https://example.invalid/api/v2/doc",
        text: async () => JSON.stringify({ action: "list" }),
      }),
    ).resolves.toEqual({ ok: true, input: { action: "list" } });
  });
});
