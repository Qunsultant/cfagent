/** #8388 snap extraction parity: Declared Doors name/scope/HITL/execution + identity-flag removal. */
import { describe, expect, it } from "vitest";
import { SUPRAPUB_SNAP_DOORS, SUPRAPUB_SNAP_OPERATIONS, isSupraPubSnapTool } from "../src/supra/suprapub/doors/snapMcpTools";
import { TRADING_DOORS } from "../src/supra/supraexe/doors/tradingMcpTools";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../src/supra/supraflo/core/asyncJobModes";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("SupraPub snap Declared Doors (#8388)", () => {
  it("names/scopes/HITL/execution parity", () => {
    expect(SUPRAPUB_SNAP_DOORS.map((d) => d.mcpName)).toEqual([
      "slack_dispatch_transaction_snap",
    ]);
    for (const door of SUPRAPUB_SNAP_DOORS) {
      expect(door.hitl).toBe("none");
      expect(door.execution).toBe("sync");
      expect(isSynchronousMcpTool(door.mcpName)).toBe(true);
      const scope = "scope" in door.auth ? door.auth.scope : undefined;
      expect(scope).toBe("mcp:write");
      expect(scope).toBe(MCP_TOOL_SCOPES[door.mcpName as keyof typeof MCP_TOOL_SCOPES]);
      expect(isSupraPubSnapTool(door.mcpName)).toBe(true);
    }
    expect(SUPRAPUB_SNAP_OPERATIONS.map((o) => o.scope)).toEqual(["mcp:write"]);
  });
  it("approval ticket is a SupraExe Declared Door, mcp:trade/HITL approval/sync", () => {
    const ticket = TRADING_DOORS.find((d) => d.mcpName === "slack_send_pre_trade_approval");
    expect(ticket).toBeDefined();
    expect("scope" in ticket!.auth ? ticket!.auth.scope : undefined).toBe("mcp:trade");
    expect(ticket!.hitl).toBe("approval");
    expect(ticket!.execution).toBe("sync");
    expect(isSynchronousMcpTool("slack_send_pre_trade_approval")).toBe(true);
  });
  it("caller-supplied humanApproved/proposerDid are not door schema fields", () => {
    for (const door of SUPRAPUB_SNAP_DOORS) {
      expect(JSON.stringify(door.inputSchema), door.mcpName).not.toContain("humanApproved");
    }
    const ticket = TRADING_DOORS.find((d) => d.mcpName === "slack_send_pre_trade_approval")!;
    expect(JSON.stringify(ticket.inputSchema)).not.toContain("proposerDid");
  });
  it("Browser tools declare in SupraRSI with parity scopes", () => {
    expect(SUPRARSI_BROWSER_DOORS.map((d) => d.mcpName)).toEqual([
      "browser_snap_transaction", "browser_capture_page", "browser_scrape_tables",
    ]);
    expect(SUPRARSI_BROWSER_OPERATIONS.map((o) => o.scope)).toEqual([
      "mcp:write", "mcp:write", "mcp:read",
    ]);
    for (const door of SUPRARSI_BROWSER_DOORS) {
      expect(door.capability).toBe("suprarsi");
      expect(door.hitl).toBe("none");
      expect(door.execution).toBe("sync");
    }
  });

  it("meshDoors carries no Batch C code", () => {
    const text = readFileSync(join(__dirname, "../src/agents/orchestrator/meshDoors.ts"), "utf8");
    expect(text).not.toMatch(/sendTransactionSnapViaDoor|capturePageSnapshotViaDoor|scrapePageTablesViaDoor|dispatchTransactionSnapViaDoor|sendPreTradeApprovalTicketViaDoor|SlackAgentDoorStub|BrowserAgentDoorStub/);
  });
});
