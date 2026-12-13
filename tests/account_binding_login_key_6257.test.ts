// Issue #6257 — Settings-written account bindings are keyed by login,
// not by the session id (#6874: the keying survived the move from the
// SessionStore DO to D1, the DO migration is gone). The D1 tables start
// empty — a fresh read returns empty bindings and the default registry,
// and a save through the service/route persists in D1 and reads back
// through the D1 path. This file's env carries AGENT_DB only, no
// the deleted session-store binding, so any DO read would fail loudly instead of passing.
import { describe, it, expect } from "vitest";
import { MockD1Database } from "./mock-d1";
import { routeRequest, type RouteRequestDeps } from "../src/supra/supravia/index";
import { handleAccountBindingRoutes } from "../src/server/routes/handlers/accountBindings";
import {
  getBrokerAssetAccountRegistry,
  listAccountBindings,
  resolveUserAccountBinding,
  updateBrokerAssetAccountRegistry,
  upsertAccountBinding,
} from "../src/services/accountBindings";
import type { Env } from "../src/types";

const LOGIN = "openaimp";
const OTHER_LOGIN = "other-user";
const SESSION_ID = "0123456789abcdef".repeat(4); // 64-hex, stands in for the session id
const ACCOUNT_ID = "913e836a-1d2d-4956-8f28-2ac262a272bd";

function makeEnv() {
  return { AGENT_DB: new MockD1Database() } as unknown as Env;
}

async function seedBinding(env: Env, identity: string, scope: "tenant" | "schedule", accountId = ACCOUNT_ID) {
  const res = await upsertAccountBinding(env, identity, {
    broker: "alpaca",
    mode: "paper",
    accountType: "stock",
    scope,
    accountId,
  });
  expect(res.ok).toBe(true);
  return res;
}

function makeRouteDeps(env: Env) {
  return {
    env,
    ctx: { waitUntil: () => {}, storage: { sql: {} } },
    sessionKey: () => SESSION_ID,
    ensureTables: () => ({}),
    notifySettingsChanged: () => {},
    dataProviderPorts: async () => ({ config: null, captures: null }),
  } as unknown as RouteRequestDeps;
}

describe("Issue #6257 — account bindings keyed by login, not session id (D1, #6874)", () => {
  it("clean cutover: a fresh D1 reads empty bindings and the default registry", async () => {
    const env = makeEnv();

    expect(await listAccountBindings(env, LOGIN)).toEqual([]);

    const registry = await getBrokerAssetAccountRegistry(env, LOGIN);
    expect(registry.assetTypes).not.toContain("commodities");
    expect(registry.accountTypes).toContain("stock");

    // The resolver finds nothing on a fresh D1 — no legacy data is read.
    const resolved = await resolveUserAccountBinding(env, LOGIN, {
      broker: "alpaca",
      mode: "paper",
      accountType: "stock",
      scope: "schedule",
    });
    expect(resolved.found).toBe(false);
  });

  it("bindings are keyed by login: two logins never see each other's bindings", async () => {
    const env = makeEnv();
    await seedBinding(env, LOGIN, "tenant");
    await seedBinding(env, LOGIN, "schedule");
    await seedBinding(env, OTHER_LOGIN, "tenant", "other-account-id");

    const loginBindings = await listAccountBindings(env, LOGIN);
    expect(loginBindings.map((b) => b.scope).sort()).toEqual(["schedule", "tenant"]);
    expect(loginBindings.every((b) => b.accountId === ACCOUNT_ID)).toBe(true);

    const otherBindings = await listAccountBindings(env, OTHER_LOGIN);
    expect(otherBindings).toHaveLength(1);
    expect(otherBindings[0].accountId).toBe("other-account-id");
  });

  it("upsert replaces the same slot and keeps the other slots", async () => {
    const env = makeEnv();
    await seedBinding(env, LOGIN, "tenant");
    await seedBinding(env, LOGIN, "schedule");

    await seedBinding(env, LOGIN, "tenant", "replacement-account-id");

    const bindings = await listAccountBindings(env, LOGIN);
    expect(bindings).toHaveLength(2);
    expect(bindings.find((b) => b.scope === "tenant")?.accountId).toBe("replacement-account-id");
    expect(bindings.find((b) => b.scope === "schedule")?.accountId).toBe(ACCOUNT_ID);
  });

  it("a stored registry patch reads back under the login key", async () => {
    const env = makeEnv();
    const patchRes = await updateBrokerAssetAccountRegistry(env, LOGIN, {
      addAssetType: "commodities",
      addAccountType: "sep_ira",
      upsertBroker: {
        id: "global_fx",
        label: "Global FX & Commodities",
        enabled: true,
        modes: ["paper", "live"],
        assetTypes: ["commodities"],
      },
    });
    expect(patchRes.ok).toBe(true);

    const registry = await getBrokerAssetAccountRegistry(env, LOGIN);
    expect(registry.assetTypes).toContain("commodities");
    expect(registry.accountTypes).toContain("sep_ira");
    expect(registry.brokers.some((b) => b.id === "global_fx")).toBe(true);

    // The patch is login-keyed: another login still sees defaults.
    const otherRegistry = await getBrokerAssetAccountRegistry(env, OTHER_LOGIN);
    expect(otherRegistry.assetTypes).not.toContain("commodities");
  });

  it("route GET on a fresh D1 returns empty bindings (no migration, no legacy read)", async () => {
    const env = makeEnv();

    const res = await handleAccountBindingRoutes(
      new Request("https://example.com/broker/account-binding", { method: "GET" }),
      new URL("https://example.com/broker/account-binding"),
      "/broker/account-binding",
      LOGIN,
      { env },
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { bindings: Array<{ scope: string }> };
    expect(body.bindings).toEqual([]);
  });

  it("route PUT writes under the login key, not another key", async () => {
    const env = makeEnv();
    const res = await handleAccountBindingRoutes(
      new Request("https://example.com/broker/account-binding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          broker: "alpaca",
          mode: "paper",
          accountType: "stock",
          scope: "tenant",
          accountId: ACCOUNT_ID,
        }),
      }),
      new URL("https://example.com/broker/account-binding"),
      "/broker/account-binding",
      LOGIN,
      { env },
    );
    expect(res?.status).toBe(200);
    expect((await listAccountBindings(env, LOGIN)).length).toBe(1);
    expect((await listAccountBindings(env, OTHER_LOGIN)).length).toBe(0);

    // The save persisted in D1 and reads back through the D1 path.
    const resolved = await resolveUserAccountBinding(env, LOGIN, {
      broker: "alpaca",
      mode: "paper",
      accountType: "stock",
      scope: "tenant",
    });
    expect(resolved.found).toBe(true);
    expect(resolved.binding?.accountId).toBe(ACCOUNT_ID);
  });

  it("routeRequest passes the verified login to the binding route (wiring)", async () => {
    const env = makeEnv();
    await seedBinding(env, LOGIN, "tenant");
    await seedBinding(env, LOGIN, "schedule");

    const deps = makeRouteDeps(env);

    const res = await routeRequest(
      deps,
      new Request("https://example.com/broker/account-binding", {
        method: "GET",
        headers: { "x-user-login": "OpenAIMP" },
      }),
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { bindings: Array<{ scope: string }> };
    expect(body.bindings.map((b) => b.scope).sort()).toEqual(["schedule", "tenant"]);
  });

  it("routeRequest falls back to the session id when no verified login header is present", async () => {
    const env = makeEnv();
    await seedBinding(env, SESSION_ID, "tenant");

    const deps = makeRouteDeps(env);

    const res = await routeRequest(
      deps,
      new Request("https://example.com/broker/account-binding", { method: "GET" }),
    );
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { bindings: Array<{ scope: string }> };
    expect(body.bindings.map((b) => b.scope)).toEqual(["tenant"]);

    // The fallback key is the session id: the login key stays empty.
    expect((await listAccountBindings(env, LOGIN)).length).toBe(0);
  });
});
