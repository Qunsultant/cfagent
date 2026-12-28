// @vitest-environment node
/**
 * Generated mirrored contract (#8578 slice 1): cases generated
 * from the one definition registry (SUPRARSI_BROWSER_DOORS) — every door
 * carries schema/permission/named service and an immutable
 * operationId; projections derive from the definition.
 */
import { describe, expect, it } from "vitest";

describe("SupraRsi browser doors one definition (#8578)", () => {
  it("every door is a frozen one definition with derived projections", () => {
    expect(SUPRARSI_BROWSER_DOORS.length).toBeGreaterThan(0);
    for (const door of SUPRARSI_BROWSER_DOORS) {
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
    expect(new Set(SUPRARSI_BROWSER_DOORS.map((d) => d.operationId)).size).toBe(
      SUPRARSI_BROWSER_DOORS.length,
    );
  });
});

// Retired manual test moved here on generated equivalence (#8578):
// tests/snap_doors_suprapub.test.ts (titles preserved).
/** #8388 snap extraction parity: corrected homes, scopes/HITL/execution + identity-flag removal. */
import { SUPRAPUB_DOOR_OPERATIONS } from "@supra/pub/doors";
import {
  SUPRARSI_BROWSER_DOORS,
  SUPRARSI_BROWSER_OPERATIONS,
} from "../../../../src/supra/suprarsi/doors/browserToolMcpTools";
import { TRADING_DOORS } from "../../../../src/supra/supraexe/doors/tradingMcpTools";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../../../../src/supra/supraflo/core/asyncJobModes";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("snap extraction corrected homes (#8388)", () => {
  it("dispatch is the SupraPub registry operation only, mcp:write/sync", () => {
    const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === "pub_slack_transaction_snap");
    expect(op).toBeDefined();
    expect(op!.scope).toBe("mcp:write");
    expect(op!.method).toBe("post");
    expect(op!.path).toBe("/api/v2/pub/slack-transaction-snaps");
    expect(isSynchronousMcpTool("pub_slack_transaction_snap")).toBe(true);
    // Approval ticket is not a SupraPub operation any more.
    expect(
      SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === "pub_slack_pre_trade_approval"),
    ).toBeUndefined();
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
    const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === "pub_slack_transaction_snap")!;
    expect(JSON.stringify(op.inputSchema)).not.toContain("humanApproved");
    for (const door of SUPRARSI_BROWSER_DOORS) {
      expect(JSON.stringify(door.inputSchema), door.mcpName).not.toContain("humanApproved");
    }
    const ticket = TRADING_DOORS.find((d) => d.mcpName === "slack_send_pre_trade_approval")!;
    expect(JSON.stringify(ticket.inputSchema)).not.toContain("proposerDid");
  });
  it("Browser tools declare in SupraRSI with parity scopes", () => {
    expect(SUPRARSI_BROWSER_DOORS.map((d) => d.mcpName)).toEqual([
      "browser_snap_transaction",
      "browser_capture_page",
      "browser_scrape_tables",
    ]);
    expect(SUPRARSI_BROWSER_OPERATIONS.map((o) => o.scope)).toEqual([
      "mcp:write",
      "mcp:write",
      "mcp:read",
    ]);
    for (const door of SUPRARSI_BROWSER_DOORS) {
      expect(door.capability).toBe("suprarsi");
      expect(door.hitl).toBe("none");
      expect(door.execution).toBe("sync");
      expect(isSynchronousMcpTool(door.mcpName)).toBe(true);
      const scope = "scope" in door.auth ? door.auth.scope : undefined;
      expect(scope).toBe(MCP_TOOL_SCOPES[door.mcpName as keyof typeof MCP_TOOL_SCOPES]);
    }
  });
  it("meshDoors carries no Batch C code", () => {
    const text = readFileSync(join(process.cwd(), "src/agents/orchestrator/meshDoors.ts"), "utf8");
    expect(text).not.toMatch(
      /sendTransactionSnapViaDoor|capturePageSnapshotViaDoor|scrapePageTablesViaDoor|dispatchTransactionSnapViaDoor|sendPreTradeApprovalTicketViaDoor|SlackAgentDoorStub|BrowserAgentDoorStub/,
    );
  });
});

// @generated from operation definitions (#8769) — DO NOT EDIT by hand; regenerate from definitions.
import { describe, expect, it } from "vitest";
import { SUPRARSI_BROWSER_DOORS } from "../../../../src/supra/suprarsi/doors/browserToolMcpTools";

describe("suprarsi gateway definitions (#8769)", () => {
  it("every operation is one defineOperation definition with api/mcp names", () => {
    expect(SUPRARSI_BROWSER_DOORS.length).toBeGreaterThan(0);
    for (const op of SUPRARSI_BROWSER_DOORS) {
      expect(op.apiName.length).toBeGreaterThan(0);
      expect(op.mcpName.length).toBeGreaterThan(0);
      expect(op.permission).toBeDefined();
      expect(op.service.name.length).toBeGreaterThan(0);
    }
  });
});
