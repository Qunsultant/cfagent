/**
 * Issue #4515 (BizCopilot slice 1) — the deterministic tenant
 * branch: intent parsing + in-process execution through the Tenants
 * page's own routes.
 *
 * The fakes below are the route handler's own test seams
 * (commercial / directory / operators) over one shared in-memory
 * world, so the executor is exercised through the real handler —
 * gate, idempotent create, settings merge, and 404/403 outcomes
 * included — not through a stub of it.
 */
import { describe, it, expect } from "vitest";
import {
  BIZCOPILOT_TENANTS_PAGE_URL,
  executeBizCopilotTenantIntent,
  type BizCopilotTenantIntent,
} from "../src/services/bizCopilotTenants";
import type { CommercialStore, TenantSettingsRecord, CommercialAccountRecord } from "../src/data/commercialPorts";
import type { TenantDirectory } from "../src/data/tenantDirectoryPorts";
import type { StoreOperators, StoreOperatorEntry } from "../src/data/storeOperatorsPorts";

const OPERATOR = "op@example.com";
const NON_OPERATOR = "mallory@example.com";

function settingsRow(tenantId: string, overrides: Partial<TenantSettingsRecord> = {}): TenantSettingsRecord {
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

/** One shared world backing the store + directory fakes (the real union: settings rows + account rows). */
function makeWorld() {
  const settings = new Map<string, TenantSettingsRecord>();
  const accounts = new Map<string, CommercialAccountRecord>();
  const commercial = {
    getAccount: async (userId: string) => accounts.get(userId) ?? null,
    getTenantAdsEnabled: async (tenantId: string) =>
      settings.get(tenantId)?.adsEnabled ?? true,
    setTenantAdsEnabled: async (tenantId: string, adsEnabled: boolean) => {
      const row = settings.get(tenantId) ?? settingsRow(tenantId);
      row.adsEnabled = adsEnabled;
      settings.set(tenantId, row);
      return row;
    },
    getTenantAutoRefresh: async (tenantId: string) => {
      const row = settings.get(tenantId);
      return { enabled: row?.autoRefreshEnabled ?? false, intervalS: row?.autoRefreshIntervalS ?? 15 };
    },
    setTenantAutoRefresh: async (tenantId: string, autoRefresh: { enabled: boolean; intervalS: number }) => {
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
      [...accounts.values()].filter((a) => a.tenantId === tenantId).map((a) => a.id).sort(),
  };
  const operators: Pick<StoreOperators, "listOperators"> = {
    listOperators: async () =>
      [{ login: OPERATOR }] as unknown as StoreOperatorEntry[],
  };
  return {
    settings,
    accounts,
    deps: (userLogin: string) => ({
      env: {},
      userLogin,
      commercial,
      directory,
      operators,
    }),
  };
}

function parseResult(context: string): Record<string, unknown> {
  const marker = context.startsWith("BIZCOPILOT_TENANT_RESULT: ")
    ? "BIZCOPILOT_TENANT_RESULT: "
    : "BIZCOPILOT_TENANT_ERROR: ";
  expect(context.startsWith(marker)).toBe(true);
  return JSON.parse(context.slice(marker.length)) as Record<string, unknown>;
}


describe("BizCopilot tenant execution through the page's routes (#4515)", () => {
  it("lists tenants with settings + member counts and the page link", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    world.accounts.set("alice", accountRow("alice", "acme"));
    const context = await executeBizCopilotTenantIntent({ action: "list" }, world.deps(OPERATOR));
    const parsed = parseResult(context);
    expect(parsed["action"]).toBe("list");
    expect(parsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    const result = parsed["result"] as { tenants: Array<Record<string, unknown>> };
    expect(result.tenants).toHaveLength(1);
    expect(result.tenants[0]).toMatchObject({ tenantId: "acme", memberCount: 1 });
  });

  it("creates a tenant (settings row with store defaults) and is idempotent on retry", async () => {
    const world = makeWorld();
    const first = await executeBizCopilotTenantIntent(
      { action: "create", tenantId: "acme" },
      world.deps(OPERATOR),
    );
    const firstParsed = parseResult(first);
    expect(firstParsed["action"]).toBe("create");
    expect(firstParsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    const tenant = (firstParsed["result"] as { tenant: Record<string, unknown> }).tenant;
    expect(tenant).toMatchObject({
      tenantId: "acme",
      adsEnabled: true,
      autoRefreshEnabled: false,
      autoRefreshIntervalS: 15,
    });
    const second = await executeBizCopilotTenantIntent(
      { action: "create", tenantId: "acme" },
      world.deps(OPERATOR),
    );
    expect(parseResult(second)["result"]).toEqual(firstParsed["result"]);
    expect(world.settings.size).toBe(1);
  });

  it("reads a tenant's detail with account members", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    world.accounts.set("alice", accountRow("alice", "acme"));
    const context = await executeBizCopilotTenantIntent(
      { action: "detail", tenantId: "acme" },
      world.deps(OPERATOR),
    );
    const parsed = parseResult(context);
    const tenant = (parsed["result"] as { tenant: Record<string, unknown> }).tenant;
    expect(tenant).toMatchObject({ tenantId: "acme" });
    expect(tenant["members"]).toHaveLength(1);
    expect((tenant["members"] as Array<Record<string, unknown>>)[0]).toMatchObject({
      userId: "alice",
      hasAccount: true,
    });
  });

  it("updates ads directly and merges auto-refresh / provider fields over the stored settings", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    const ads = await executeBizCopilotTenantIntent(
      { action: "settings-update", tenantId: "acme", patch: { adsEnabled: false } },
      world.deps(OPERATOR),
    );
    expect(
      ((parseResult(ads)["result"] as { tenant: Record<string, unknown> }).tenant)["adsEnabled"],
    ).toBe(false);
    expect(world.settings.get("acme")?.adsEnabled).toBe(false);

    const refresh = await executeBizCopilotTenantIntent(
      { action: "settings-update", tenantId: "acme", patch: { autoRefreshEnabled: true } },
      world.deps(OPERATOR),
    );
    const refreshTenant = (parseResult(refresh)["result"] as { tenant: Record<string, unknown> }).tenant;
    expect(refreshTenant).toMatchObject({ autoRefreshEnabled: true, autoRefreshIntervalS: 15 });

    const interval = await executeBizCopilotTenantIntent(
      { action: "settings-update", tenantId: "acme", patch: { autoRefreshIntervalS: 30 } },
      world.deps(OPERATOR),
    );
    const intervalTenant = (parseResult(interval)["result"] as { tenant: Record<string, unknown> }).tenant;
    expect(intervalTenant).toMatchObject({ autoRefreshEnabled: true, autoRefreshIntervalS: 30 });

    const provider = await executeBizCopilotTenantIntent(
      { action: "settings-update", tenantId: "acme", patch: { dataProviderId: "alpaca" } },
      world.deps(OPERATOR),
    );
    const providerTenant = (parseResult(provider)["result"] as { tenant: Record<string, unknown> }).tenant;
    expect(providerTenant).toMatchObject({ dataProviderId: "alpaca", brokerId: "etrade" });
  });

  it("surfaces an unknown tenant as an explicit error outcome", async () => {
    const world = makeWorld();
    const context = await executeBizCopilotTenantIntent(
      { action: "detail", tenantId: "ghost" },
      world.deps(OPERATOR),
    );
    expect(context.startsWith("BIZCOPILOT_TENANT_ERROR: ")).toBe(true);
    const parsed = parseResult(context);
    expect(parsed["status"]).toBe(404);
    expect(parsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
  });

  it("enforces the store-operator gate: a non-operator gets a 403 outcome, never the data", async () => {
    const world = makeWorld();
    world.settings.set("acme", settingsRow("acme"));
    const context = await executeBizCopilotTenantIntent(
      { action: "list" },
      world.deps(NON_OPERATOR),
    );
    expect(context.startsWith("BIZCOPILOT_TENANT_ERROR: ")).toBe(true);
    expect(parseResult(context)["status"]).toBe(403);
  });

  it("fails closed without a verified login", async () => {
    const world = makeWorld();
    const context = await executeBizCopilotTenantIntent({ action: "list" }, world.deps(""));
    expect(context.startsWith("BIZCOPILOT_TENANT_ERROR: ")).toBe(true);
    expect(parseResult(context)["status"]).toBe(401);
  });

  it("refuses membership writes without calling any route", async () => {
    const world = makeWorld();
    const intent: BizCopilotTenantIntent = {
      action: "membership-write-refused",
      tenantId: "acme",
      userId: "alice",
    };
    const context = await executeBizCopilotTenantIntent(intent, world.deps(OPERATOR));
    const parsed = parseResult(context);
    expect(parsed["refused"]).toBe(true);
    expect(parsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    expect(world.settings.size).toBe(0);
  });

  it("answers a needs-identifier intent with the question and the page link, calling no route (#4701)", async () => {
    const world = makeWorld();
    const context = await executeBizCopilotTenantIntent(
      { action: "needs-identifier", command: "create", tenantId: null },
      world.deps(OPERATOR),
    );
    expect(context.startsWith("BIZCOPILOT_TENANT_RESULT: ")).toBe(true);
    const parsed = parseResult(context);
    expect(parsed["action"]).toBe("needs-identifier");
    expect(parsed["command"]).toBe("create");
    expect(parsed["tenantId"]).toBeNull();
    expect(parsed["needsIdentifier"]).toBe(true);
    expect(parsed["ask"]).toContain("Create tenant acme");
    expect(parsed["pageUrl"]).toBe(BIZCOPILOT_TENANTS_PAGE_URL);
    expect(world.settings.size).toBe(0);
  });

  it("names the exact settings change in a settings-update ask (#4701)", async () => {
    const world = makeWorld();
    const context = await executeBizCopilotTenantIntent(
      {
        action: "needs-identifier",
        command: "settings-update",
        tenantId: null,
        patch: { adsEnabled: false },
      },
      world.deps(OPERATOR),
    );
    const parsed = parseResult(context);
    expect(parsed["ask"]).toContain("Turn ads off for tenant acme");
    expect(world.settings.size).toBe(0);
  });
});

