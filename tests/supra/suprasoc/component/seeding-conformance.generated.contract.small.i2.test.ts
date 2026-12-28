/**
 * Generated mirrored suite (#7827 seeding conformance, check (r)):
 * seeding assertion derived from the generated seed index, plus
 * flat manual test tests/bizcopilot_mcp_7466.test.ts retired into this home
 * title-preserved on generated equivalence.
 */
import { describe, expect, it } from "vitest";
import { existsSync as existsSync7827 } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import { McpToolFactory } from "../../../../src/mcps/openaimp/commands";
import {
  ManageAccountsInputSchema,
  ManageChannelsCommand,
  ManageChannelsInputSchema,
  SUPRASOC_BIZCOPILOT_OPERATIONS,
  SUPRASOC_MCP_TOOL_METADATA,
  buildAccountIntent,
  buildChannelIntent,
} from "../../../../src/supra/suprasoc/doors/bizCopilotMcpTools";
import { MCP_TOOL_SCOPES } from "../../../../src/supra/suprasec/core/authz/mcpPermissionPorts";
import { MCP_TOOLS } from "../../../../src/mcps/openaimp";
import { buildMcpCatalog } from "../../../../src/mcps/openaimp/catalog";
import { isSynchronousMcpTool } from "../../../../src/supra/supraflo/core/asyncJobModes";

/**
 * Issue #7466 (BizCopilot out of Orchestrator, parent #7456) — the
 * manage_accounts / manage_channels MCP tools: registration, scope,
 * synchronous declaration, intent building, and fail-closed identity.
 * Executor behavior itself is pinned by the #4516/#4517 suites, which
 * now build intents through these tools' builders.
 */

describe("BizCopilot account/channel MCP tools (#7466)", () => {
  it("registers manage_accounts and manage_channels exactly once, as SupraSoc doors not platform commands", () => {
    // #7793 shrink-only: no McpToolFactory / command-registry
    // registration — the tools live in the SupraSoc capability
    // service and join catalog/chat discovery from its registry.
    const factoryNames = McpToolFactory.getAllTools().map((t) => t.name);
    for (const name of ["manage_accounts", "manage_channels"]) {
      expect(factoryNames.filter((n) => n === name)).toHaveLength(0);
      expect(MCP_TOOLS.map((t) => t.name).filter((n) => n === name)).toHaveLength(1);
      expect(buildMcpCatalog().tools.map((t) => t.name).filter((n) => n === name)).toHaveLength(1);
      expect(buildMcpCatalog().tools.find((t) => t.name === name)?.scope).toBe("mcp:admin");
      expect(MCP_TOOL_SCOPES[name]).toBe("mcp:admin");
      expect(isSynchronousMcpTool(name)).toBe(true);
      expect(SUPRASOC_BIZCOPILOT_OPERATIONS.map((op) => op.name).filter((n) => n === name)).toHaveLength(1);
      expect(SUPRASOC_MCP_TOOL_METADATA.map((t) => t.name).filter((n) => n === name)).toHaveLength(1);
    }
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

describe("suprasoc seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprasoc");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});
