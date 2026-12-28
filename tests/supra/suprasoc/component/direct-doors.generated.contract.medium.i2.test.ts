/**
 * #7793 BIZ/TENANT slice — call-proving pin for the SupraSoc
 * direct doors. The five retired registry commands
 * (manage_categories / manage_referrals / manage_external_ads /
 * get_revenue_summary / manage_tenants) are generated from the one
 * SUPRASOC_DOOR_OPERATIONS array: api_soc_* REST routes and
 * mcp_soc_* MCP tools, registered directly from the SupraSoc home
 * (BizHub; slug soc — SupraSub is FinHub billing servicing and no
 * "biz" home exists). Proof is in code: every surface below is
 * actually invoked, not merely named.
 */
import { describe, it, expect, vi } from "vitest";
import { zodSchemaToJsonSchema } from "../../../../src/api/commercialSchemas";
import {
  BIZCOPILOT_TENANT_TOOL_ACTIONS,
  ManageTenantsInputSchema,
  manageTenants,
} from "@supra/soc";
import {
  MCP_PERMISSION_DENIED_CODE,
  createInMemoryMcpPermissionPort,
  createProductionMcpPermissionPort,
  scopesForIaaaRoles,
} from "@supra/sec/authz/mcpPermissionPorts";
import { buildMcpCatalog } from "../../../../src/mcps/openaimp/catalog";
import { isSynchronousMcpTool } from "../../../../src/supra/supraflo/core/asyncJobModes";
import { buildOrchestratorSystemPrompt } from "../../../../src/agents/chatPrompt";
import { BIZCOPILOT_TENANTS_PAGE_URL } from "../../../../src/services/bizCopilotTenants";
import type {
  CommercialStore,
  TenantSettingsRecord,
  CommercialAccountRecord,
} from "../../../../src/data/commercialPorts";
import type { TenantDirectory } from "../../../../src/data/tenantDirectoryPorts";
import type { StoreOperators, StoreOperatorEntry } from "@supra/sec";
import type { McpToolContext } from "../../../../src/patterns/interfaces";
import { FakeD1Database } from "../../../helpers/fakeD1";
import type { Env } from "../../../../src/types";
import { existsSync, readFileSync } from "node:fs";
import { OpenAPIHono } from "@hono/zod-openapi";
import {
  SUPRASOC_DOOR_OPERATIONS,
  SUPRASOC_BIZ_MCP_TOOL_METADATA,
  registerSupraSocBizMcpTools,
  registerV2SupraSocRoutes,
  socApiNameFor,
  socMcpNameFor,
} from "@supra/soc";
import { McpToolFactory } from "../../../../src/mcps/openaimp/commands";
import { MCP_TOOLS, executeMCPTool } from "../../../../src/mcps/openaimp";
import { V2_MCP_TOOL_METADATA } from "../../../../src/mcps/v2/server";
import { V2ErrorSchema } from "../../../../src/api/v2/schemas";
import { resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { DatabaseORM } from "../../../../src/orm";
import { MockSqlStorage } from "../../../mock-sql";
import { MockD1Database } from "../../../mock-d1";

const EXPECTED = [
  ["manage_categories", "mcp:write"],
  ["manage_referrals", "mcp:write"],
  ["manage_external_ads", "mcp:write"],
  ["get_revenue_summary", "mcp:admin"],
  ["manage_tenants", "mcp:admin"],
] as const;

function ctx() {
  // #7530 DO-exit: DatabaseORM composes over the D1 AGENT_DB binding;
  // orm and env share one MockD1Database (ads_revenue_modes pattern).
  const d1 = new MockD1Database();
  const orm = new DatabaseORM(d1 as never);
  const audit = vi.fn();
  return {
    orm,
    audit,
    context: {
      env: { AGENT_DB: d1 },
      orm,
      sessionId: "sess-7793",
      actingLogin: () => "op@example.com",
      audit,
    } as never,
  };
}

describe("#7793 SupraSoc direct doors", () => {
  it("one operations array derives api_soc_/mcp_soc_ names, paths, scopes", () => {
    expect(SUPRASOC_DOOR_OPERATIONS.map((op) => [op.operation, op.permissionScope])).toEqual(
      EXPECTED.map(([operation, scope]) => [operation, scope]),
    );
    for (const op of SUPRASOC_DOOR_OPERATIONS) {
      expect(op.apiName).toBe(socApiNameFor(op.operation));
      expect(op.mcpName).toBe(socMcpNameFor(op.operation));
      expect(op.path).toBe(`/api/v2/soc/${op.apiName}`);
      expect(resolveToolScope(op.mcpName) ?? op.permissionScope).toBe(op.permissionScope);
    }
    expect(SUPRASOC_BIZ_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      EXPECTED.map(([operation]) => socMcpNameFor(operation)),
    );
    expect(V2_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      expect.arrayContaining(EXPECTED.map(([operation]) => socMcpNameFor(operation))),
    );
  });

  it("registry holds none of the five; openaimp catalog carries the direct tools", () => {
    for (const [operation] of EXPECTED) {
      expect(McpToolFactory.getTool(operation)).toBeUndefined();
      expect(McpToolFactory.getTool(socMcpNameFor(operation))).toBeUndefined();
      expect(MCP_TOOLS.map((t) => t.name)).toContain(socMcpNameFor(operation));
    }
    const commandsSrc = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    expect(commandsSrc).not.toContain("ManageCategoriesCommand");
    expect(commandsSrc).not.toContain("ManageTenantsCommand");
    expect(existsSync("src/mcps/openaimp/bizCopilotTenantCommands.ts")).toBe(false);
    expect(existsSync("archive/src/mcps/openaimp/bizCopilotTenantCommands.deprecated.ts")).toBe(
      true,
    );
  });

  it("executeMCPTool dispatches directly to the core (categories + revenue + tenants)", async () => {
    const { context, audit } = ctx();
    const created = await executeMCPTool(
      "mcp_soc_manage_categories",
      { action: "create", name: "Dev Tools" },
      context,
    );
    expect(created.success).toBe(true);
    expect(created.category.name).toBe("Dev Tools");
    expect(audit).toHaveBeenCalledWith(
      "category.created",
      "orchestrator",
      expect.objectContaining({ name: "Dev Tools" }),
    );

    const revenue = await executeMCPTool("mcp_soc_get_revenue_summary", {}, context);
    expect(revenue).toHaveProperty("grossRevenue");

    const referral = await executeMCPTool(
      "mcp_soc_manage_referrals",
      { action: "create", title: "T", url: "https://x.example" },
      context,
    );
    expect(referral.success).toBe(true);

    const ad = await executeMCPTool(
      "mcp_soc_manage_external_ads",
      { action: "create", title: "Ad", targetUrl: "https://ad.example" },
      context,
    );
    expect(ad.success).toBe(true);

    // Tenants: no acting login fails closed inside the executor (401
    // outcome), proving the door reached the tenant core.
    const { context: anon } = ctx();
    const outcome = await executeMCPTool("mcp_soc_manage_tenants", { action: "list" }, {
      ...(anon as object),
      actingLogin: undefined,
    } as never);
    expect(String(outcome)).toContain('"status":403');
  });

  it("registerSupraSocBizMcpTools registers all five on an MCP server and calls through", async () => {
    const registered = new Map<string, (args: unknown) => Promise<unknown>>();
    const fakeServer = {
      registerTool: (name: string, _cfg: unknown, handler: never) => {
        registered.set(name, handler);
      },
    };
    registerSupraSocBizMcpTools(fakeServer as never, { AGENT_DB: new MockD1Database() } as never, {
      userLogin: "op@example.com",
      principalKind: "session",
    });
    expect([...registered.keys()].sort()).toEqual(
      EXPECTED.map(([operation]) => socMcpNameFor(operation)).sort(),
    );
    const result = (await registered.get("mcp_soc_manage_categories")!({
      action: "list",
    })) as { content: Array<{ text: string }> };
    const output = JSON.parse(result.content[0].text);
    expect(output.operation).toBe("manage_categories");
    expect(output.apiName).toBe("api_soc_manage_categories");
    expect(output.data).toHaveProperty("categories");
  });

  it("API routes generated from the same array answer api_soc_* calls", async () => {
    const app = new OpenAPIHono();
    app.use("*", async (c, next) => {
      c.set("caller" as never, { userLogin: "op@example.com", principalKind: "session" } as never);
      await next();
    });
    registerV2SupraSocRoutes(app as never, V2ErrorSchema);
    const res = await app.request(
      "/api/v2/soc/api_soc_manage_categories",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "list" }),
      },
      { AGENT_DB: new MockD1Database() } as never,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.operation).toBe("manage_categories");
    expect(body.mcpName).toBe("mcp_soc_manage_categories");
    expect(body.data).toHaveProperty("categories");
  });
});

// Retired manual equivalent folded in on generated equivalence (#8643):
// tests/bizcopilot_tenants_mcp_4741.test.ts titles preserved below.

const OPERATOR = "op@example.com";
const NON_OPERATOR = "mallory@example.com";

function settingsRow(
  tenantId: string,
  overrides: Partial<TenantSettingsRecord> = {},
): TenantSettingsRecord {
  return {
    tenantId,
    adsEnabled: true,
    updatedAtMs: 0,
    autoRefreshEnabled: false,
    autoRefreshIntervalS: 15,
    dataProviderId: "etrade",
    brokerId: "etrade",
    // Issue #5423: per-step timeout, null = unconfigured (same as the adapters' fresh row).
    turnStepTimeoutMs: null,
    // Issue #5425: SLO thresholds, null = unconfigured (same as the adapters' fresh row).
    sloUptimeTargetRatio: null,
    sloP95LatencyMaxMs: null,
    ...overrides,
  };
}

function accountRow(userId: string, tenantId: string): CommercialAccountRecord {
  return {
    id: userId,
    tenantId,
    tier: "Free",
    creditsUSD: 0,
    includedRuns: 0,
    updatedAtMs: 0,
  };
}

/** One shared world backing the store + directory fakes (same shape as #4515). */
function makeWorld() {
  const settings = new Map<string, TenantSettingsRecord>();
  const accounts = new Map<string, CommercialAccountRecord>();
  const commercial = {
    getAccount: async (userId: string) => accounts.get(userId) ?? null,
    getTenantAdsEnabled: async (tenantId: string) => settings.get(tenantId)?.adsEnabled ?? true,
    setTenantAdsEnabled: async (tenantId: string, adsEnabled: boolean) => {
      const row = settings.get(tenantId) ?? settingsRow(tenantId);
      row.adsEnabled = adsEnabled;
      settings.set(tenantId, row);
      return row;
    },
    getTenantAutoRefresh: async (tenantId: string) => {
      const row = settings.get(tenantId);
      return {
        enabled: row?.autoRefreshEnabled ?? false,
        intervalS: row?.autoRefreshIntervalS ?? 15,
      };
    },
    setTenantAutoRefresh: async (
      tenantId: string,
      autoRefresh: { enabled: boolean; intervalS: number },
    ) => {
      const row = settings.get(tenantId) ?? settingsRow(tenantId);
      row.autoRefreshEnabled = autoRefresh.enabled;
      row.autoRefreshIntervalS = autoRefresh.intervalS;
      settings.set(tenantId, row);
      return row;
    },
    getTenantProviders: async (tenantId: string) => {
      const row = settings.get(tenantId);
      return {
        dataProviderId: row?.dataProviderId ?? "etrade",
        brokerId: row?.brokerId ?? "etrade",
      };
    },
    setTenantProviders: async (
      tenantId: string,
      providers: { dataProviderId: string; brokerId: string },
    ) => {
      const row = settings.get(tenantId) ?? settingsRow(tenantId);
      row.dataProviderId = providers.dataProviderId;
      row.brokerId = providers.brokerId;
      settings.set(tenantId, row);
      return row;
    },
    // Issue #5423: per-step timeout (null = unconfigured — the
    // route's readSettings calls the getter on every read).
    getTenantTurnStepTimeoutMs: async (tenantId: string) =>
      settings.get(tenantId)?.turnStepTimeoutMs ?? null,
    setTenantTurnStepTimeoutMs: async (tenantId: string, timeoutMs: number) => {
      const row = settings.get(tenantId) ?? settingsRow(tenantId);
      row.turnStepTimeoutMs = timeoutMs;
      settings.set(tenantId, row);
      return row;
    },
    // Issue #5425: SLO thresholds (null = unconfigured — the
    // route's readSettings calls the getters on every read).
    getTenantSloUptimeTargetRatio: async (tenantId: string) =>
      settings.get(tenantId)?.sloUptimeTargetRatio ?? null,
    setTenantSloUptimeTargetRatio: async (tenantId: string, ratio: number) => {
      const row = settings.get(tenantId) ?? settingsRow(tenantId);
      row.sloUptimeTargetRatio = ratio;
      settings.set(tenantId, row);
      return row;
    },
    getTenantSloP95LatencyMaxMs: async (tenantId: string) =>
      settings.get(tenantId)?.sloP95LatencyMaxMs ?? null,
    setTenantSloP95LatencyMaxMs: async (tenantId: string, maxMs: number) => {
      const row = settings.get(tenantId) ?? settingsRow(tenantId);
      row.sloP95LatencyMaxMs = maxMs;
      settings.set(tenantId, row);
      return row;
    },
  } as unknown as CommercialStore;
  const directory: TenantDirectory = {
    listTenantIds: async () => {
      const ids = new Set<string>(settings.keys());
      for (const account of accounts.values()) ids.add(account.tenantId);
      return [...ids].sort();
    },
    listTenantMembers: async (tenantId: string) =>
      [...accounts.values()]
        .filter((a) => a.tenantId === tenantId)
        .map((a) => a.id)
        .sort(),
  };
  const operators: Pick<StoreOperators, "listOperators"> = {
    listOperators: async () => [{ login: OPERATOR }] as unknown as StoreOperatorEntry[],
  };
  return {
    settings,
    accounts,
    seams: {
      commercial,
      directory,
      operators,
    },
  };
}

function parseOutcome(context: string): Record<string, unknown> {
  const marker = context.startsWith("BIZCOPILOT_TENANT_RESULT: ")
    ? "BIZCOPILOT_TENANT_RESULT: "
    : "BIZCOPILOT_TENANT_ERROR: ";
  expect(context.startsWith(marker)).toBe(true);
  return JSON.parse(context.slice(marker.length)) as Record<string, unknown>;
}

function toolContext(
  userLogin: string | undefined,
  audits: Array<{ type: string; payload: Record<string, unknown> }>,
): McpToolContext {
  return {
    env: {},
    orm: {} as never,
    sessionId: "sess-4741",
    actingLogin: userLogin === undefined ? undefined : () => userLogin,
    audit: (type, _agent, payload) => audits.push({ type, payload }),
  } as McpToolContext;
}

async function runTool(
  input: Record<string, unknown>,
  userLogin: string | undefined,
  world: ReturnType<typeof makeWorld>,
  audits: Array<{ type: string; payload: Record<string, unknown> }> = [],
): Promise<string> {
  return manageTenants(input, toolContext(userLogin, audits) as never, world.seams);
}

describe("registration (#4741)", () => {
  it("registers mcp_soc_manage_tenants direct from SupraSoc, not the factory (#7793)", () => {
    expect(McpToolFactory.getTool("mcp_soc_manage_tenants")).toBeUndefined();
    expect(McpToolFactory.getTool("mcp_soc_manage_tenants")).toBeUndefined();
    const ops = SUPRASOC_DOOR_OPERATIONS.filter((op) => op.mcpName === "mcp_soc_manage_tenants");
    expect(ops).toHaveLength(1);
    expect(ops[0].apiName).toBe("api_soc_manage_tenants");
  });

  it("exposes the tool in tools/list", () => {
    expect(MCP_TOOLS.map((t) => t.name)).toContain("mcp_soc_manage_tenants");
  });

  it("declares the mcp:admin scope and the synchronous classification", () => {
    expect(resolveToolScope("mcp_soc_manage_tenants")).toBe("mcp:admin");
    expect(isSynchronousMcpTool("mcp_soc_manage_tenants")).toBe(true);
  });

  it("adds the tool to the served MCP catalogue", () => {
    // #6438: the explorer reads GET /api/mcp/catalog, so the served
    // catalogue is the assertion — and the category is now the tool's
    // permission scope, as served (no hand-written "System & Audit").
    const entry = buildMcpCatalog().tools.find((t) => t.name === "mcp_soc_manage_tenants");
    expect(entry).toBeDefined();
    expect(entry!.scope).toBe("mcp:admin");
  });

  it("carries the six-action enum in the schema", () => {
    expect((zodSchemaToJsonSchema(ManageTenantsInputSchema) as any).required).toEqual(["action"]);
    expect(
      (
        (zodSchemaToJsonSchema(ManageTenantsInputSchema) as any).properties as Record<
          string,
          { enum?: string[] }
        >
      )["action"]?.enum,
    ).toEqual([...BIZCOPILOT_TENANT_TOOL_ACTIONS]);
    expect(BIZCOPILOT_TENANT_TOOL_ACTIONS).toEqual([
      "list",
      "create",
      "detail",
      "settings-read",
      "settings-update",
      "membership-write-refused",
    ]);
  });
});

describe("schema validation (#4741)", () => {
  it("rejects an unknown action", async () => {
    const world = makeWorld();
    await expect(runTool({ action: "delete" }, OPERATOR, world)).rejects.toThrow();
  });

  it("asks for the tenant id instead of calling without it (no fall-through denial)", async () => {
    const world = makeWorld();
    for (const action of [
      "create",
      "detail",
      "settings-read",
      "settings-update",
      "membership-write-refused",
    ]) {
      await expect(runTool({ action }, OPERATOR, world)).rejects.toThrow(
        `tenantId is required for action '${action}'`,
      );
    }
    expect(world.settings.size).toBe(0);
  });

  it("requires a user id for the membership refusal and a patch field for settings-update", async () => {
    const world = makeWorld();
    await expect(
      runTool({ action: "membership-write-refused", tenantId: "acme" }, OPERATOR, world),
    ).rejects.toThrow("userId is required for action 'membership-write-refused'");
    await expect(
      runTool({ action: "settings-update", tenantId: "acme" }, OPERATOR, world),
    ).rejects.toThrow("at least one settings field is required for action 'settings-update'");
    expect(world.settings.size).toBe(0);
  });
});

describe("executor reuse — all six activities via the tool (#4741)", () => {
  it("lists tenants through the page's own routes", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    world.accounts.set("alice@example.com", accountRow("alice@example.com", "acme"));
    const audits: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const outcome = await runTool({ action: "list" }, OPERATOR, world, audits);
    const parsed = parseOutcome(outcome);
    expect(parsed["action"]).toBe("list");
    expect(parsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      type: "bizcopilot.tenant_action_executed",
      payload: { action: "list", tenantId: null, via: "mcp_tool" },
    });
  });

  it("creates a tenant and audits the action", async () => {
    const world = makeWorld();
    const audits: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const outcome = await runTool({ action: "create", tenantId: "acme" }, OPERATOR, world, audits);
    const parsed = parseOutcome(outcome);
    expect(parsed["action"]).toBe("create");
    expect(parsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    expect(world.settings.has("acme")).toBe(true);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      type: "bizcopilot.tenant_action_executed",
      payload: { action: "create", tenantId: "acme", via: "mcp_tool" },
    });
  });

  it("reads detail and settings through the tool", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    world.accounts.set("alice@example.com", accountRow("alice@example.com", "acme"));
    const detail = parseOutcome(
      await runTool({ action: "detail", tenantId: "acme" }, OPERATOR, world),
    );
    expect(detail["action"]).toBe("detail");
    expect(detail["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    const settings = parseOutcome(
      await runTool({ action: "settings-read", tenantId: "acme" }, OPERATOR, world),
    );
    expect(settings["action"]).toBe("settings-read");
    expect(settings["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
  });

  it("updates settings directly for ads and merges over stored settings for providers", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    const adsOff = parseOutcome(
      await runTool(
        { action: "settings-update", tenantId: "acme", adsEnabled: false },
        OPERATOR,
        world,
      ),
    );
    expect(adsOff["action"]).toBe("settings-update");
    expect(world.settings.get("acme")?.adsEnabled).toBe(false);
    // Provider change merges: the stored ads value survives the read-then-merge.
    await runTool(
      { action: "settings-update", tenantId: "acme", dataProviderId: "alpaca" },
      OPERATOR,
      world,
    );
    expect(world.settings.get("acme")?.dataProviderId).toBe("alpaca");
    expect(world.settings.get("acme")?.adsEnabled).toBe(false);
    expect(world.settings.get("acme")?.brokerId).toBe("etrade");
  });

  it("refuses membership writes deterministically, with no route call", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    const outcome = await runTool(
      { action: "membership-write-refused", tenantId: "acme", userId: "bob@example.com" },
      OPERATOR,
      world,
    );
    const parsed = parseOutcome(outcome);
    expect(parsed["action"]).toBe("membership-write-refused");
    expect(parsed["refused"]).toBe(true);
    expect(parsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    expect(world.settings.get("acme")).toEqual(settingsRow("acme"));
  });
});

describe("permission coverage (#4741)", () => {
  it("a non-operator gets a 403 outcome and nothing is mutated", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    const before = JSON.stringify([...world.settings.entries()]);
    const list = parseOutcome(await runTool({ action: "list" }, NON_OPERATOR, world));
    expect(list["status"]).toBe(403);
    const create = parseOutcome(
      await runTool({ action: "create", tenantId: "evil" }, NON_OPERATOR, world),
    );
    expect(create["status"]).toBe(403);
    expect(world.settings.has("evil")).toBe(false);
    expect(JSON.stringify([...world.settings.entries()])).toBe(before);
  });

  it("fails closed without a verified login", async () => {
    const world = makeWorld();
    const outcome = parseOutcome(await runTool({ action: "list" }, undefined, world));
    expect(outcome["status"]).toBe(401);
  });

  it("the gate denies an unknown principal before the command runs", async () => {
    const sql = new FakeD1Database();
    const orm = new DatabaseORM(sql as never);
    const auditLogs: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const mockEnv = { AI: {}, ORCHESTRATOR_AGENT: {}, AGENT_SESSIONS: {} } as unknown as Env;
    await expect(
      executeMCPTool(
        "mcp_soc_manage_tenants",
        { action: "list" },
        {
          env: mockEnv,
          orm,
          sessionId: "session_1",
          audit: (type, _agent, payload) => auditLogs.push({ type, payload }),
          principal: { kind: "unknown", login: null },
          permissionPort: createInMemoryMcpPermissionPort(),
        },
      ),
    ).rejects.toMatchObject({ code: MCP_PERMISSION_DENIED_CODE });
    expect(auditLogs.some((l) => l.type === "mcp.permission_denied")).toBe(true);
  });

  it("the production port allows a session principal today (recorded defaults — the route gate is the enforcement)", async () => {
    const port = createProductionMcpPermissionPort();
    const decision = await port.authorize(
      { kind: "session", login: NON_OPERATOR },
      "mcp_soc_manage_tenants",
    );
    expect(decision).toMatchObject({ allowed: true, scope: "mcp:admin" });
  });

  it("the GAP-4 adapter derives mcp:admin only from platform-privilege permissions", () => {
    expect(scopesForIaaaRoles([])).not.toContain("mcp:admin");
    // member holds task/artifact permissions only — no audit:read, no mcp:admin.
    expect(scopesForIaaaRoles(["member"])).not.toContain("mcp:admin");
    expect(scopesForIaaaRoles(["platform-admin"])).toContain("mcp:admin");
    expect(scopesForIaaaRoles(["auditor"])).toContain("mcp:admin");
  });

  it("the adapter governs the gate once a role resolver is threaded", async () => {
    const memberPort = createInMemoryMcpPermissionPort({
      resolveRoles: async () => ["member"],
    });
    const memberDecision = await memberPort.authorize(
      { kind: "session", login: NON_OPERATOR },
      "mcp_soc_manage_tenants",
    );
    expect(memberDecision.allowed).toBe(false);
    const adminPort = createInMemoryMcpPermissionPort({
      resolveRoles: async () => ["platform-admin"],
    });
    const adminDecision = await adminPort.authorize(
      { kind: "session", login: OPERATOR },
      "mcp_soc_manage_tenants",
    );
    expect(adminDecision).toMatchObject({ allowed: true, scope: "mcp:admin" });
  });
});

describe("steering (#4741)", () => {
  it("steers BizCopilot turns to the tool and requires the id", () => {
    const prompt = buildOrchestratorSystemPrompt({
      route: { agent: "orchestrator", confidence: 1, reason: "test" },
      memoryContext: "",
      vectorContext: "",
      optionsResearchContext: "",
      isAutoOptionsResearchRequest: false,
    });
    expect(prompt).toContain("'tool_openaimp_mcp_soc_manage_tenants'");
    expect(prompt).toContain("the tenant id is required");
  });
});

describe("gateway absorption (#8769)", () => {
  it("five biz operations are gateway definitions, frozen, canonical names", () => {
    for (const op of SUPRASOC_DOOR_OPERATIONS) {
      expect(Object.isFrozen(op)).toBe(true);
      expect(op.source).toContain("SUPRASOC_DOOR_OPERATIONS");
    }
  });
});
