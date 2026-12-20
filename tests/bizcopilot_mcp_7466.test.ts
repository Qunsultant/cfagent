/**
 * Issue #7466 (BizCopilot out of Orchestrator, parent #7456) — the
 * manage_accounts / manage_channels MCP tools: registration, scope,
 * synchronous declaration, intent building, and fail-closed identity.
 * Executor behavior itself is pinned by the #4516/#4517 suites, which
 * now build intents through these tools' builders.
 */
import { describe, it, expect } from "vitest";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import {
  ManageAccountsCommand,
  ManageAccountsInputSchema,
  buildAccountIntent,
} from "../src/mcps/openaimp/bizCopilotAccountCommands";
import {
  ManageChannelsCommand,
  ManageChannelsInputSchema,
  buildChannelIntent,
} from "../src/mcps/openaimp/bizCopilotChannelCommands";
import { MCP_TOOL_SCOPES } from "../src/supra/suprasec/core/authz/mcpPermissionPorts";
import { MCP_TOOLS } from "../src/mcps/openaimp";
import { buildMcpCatalog } from "../src/mcps/openaimp/catalog";
import { isSynchronousMcpTool } from "../src/config/asyncJobModes";

describe("BizCopilot account/channel MCP tools (#7466)", () => {
  it("registers manage_accounts and manage_channels exactly once", () => {
    const names = McpToolFactory.getAllTools().map((t) => t.name);
    for (const name of ["manage_accounts", "manage_channels"]) {
      expect(names.filter((n) => n === name)).toHaveLength(1);
      expect(MCP_TOOLS.map((t) => t.name)).toContain(name);
      expect(buildMcpCatalog().tools.map((t) => t.name)).toContain(name);
      expect(MCP_TOOL_SCOPES[name]).toBe("mcp:admin");
      expect(isSynchronousMcpTool(name)).toBe(true);
    }
    expect(McpToolFactory.getTool("manage_accounts")).toBeInstanceOf(ManageAccountsCommand);
    expect(McpToolFactory.getTool("manage_channels")).toBeInstanceOf(ManageChannelsCommand);
  });

  it("builds account intents and refuses missing identifiers", () => {
    expect(buildAccountIntent({ action: "lookup", userId: "a@example.com" })).toEqual({
      action: "lookup",
      userId: "a@example.com",
    });
    expect(
      buildAccountIntent({ action: "grant-free-access", userId: "a@example.com", kind: "lifetime" }),
    ).toEqual({
      action: "grant-free-access",
      userId: "a@example.com",
      kind: "lifetime",
      reason: null,
      expiresRaw: null,
    });
    expect(ManageAccountsInputSchema.safeParse({ action: "lookup", userId: " " }).success).toBe(false);
    expect(
      ManageAccountsInputSchema.safeParse({ action: "grant-subscription", userId: "a@example.com" }).success,
    ).toBe(false);
    expect(
      ManageAccountsInputSchema.safeParse({ action: "grant-free-access", userId: "a@example.com" }).success,
    ).toBe(false);
  });

  it("builds channel intents and refuses missing identifiers", () => {
    expect(buildChannelIntent({ action: "show", tenantId: "acme" })).toEqual({
      action: "show",
      tenantId: "acme",
    });
    expect(buildChannelIntent({ action: "disable", tenantId: "acme", channel: "slack" })).toEqual({
      action: "disable",
      tenantId: "acme",
      channel: "slack",
    });
    expect(ManageChannelsInputSchema.safeParse({ action: "show", tenantId: "" }).success).toBe(false);
    expect(ManageChannelsInputSchema.safeParse({ action: "enable", tenantId: "acme" }).success).toBe(false);
  });

  it("manage_channels fails closed with no acting login", async () => {
    const audits: string[] = [];
    const outcome = await new ManageChannelsCommand().execute(
      { action: "show", tenantId: "acme" },
      {
        env: {},
        actingLogin: () => "",
        audit: (type: string) => audits.push(type),
      } as never,
    );
    expect(outcome.startsWith("BIZCOPILOT_CHANNEL_ERROR: ")).toBe(true);
    expect(outcome).toContain("401");
    expect(audits).toContain("bizcopilot.channel_action_executed");
  });
});
