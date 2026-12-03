/**
 * Issue #2442 S3: schedule-create preflight must resolve identity through
 * the #2386 seam. Before this slice it read login-scoped + unscoped keys
 * only, so a schedule create for an already-connected account 409'd when
 * the token lived under an internal-id or alias-login key. Mirrors the
 * tests/schedules_create_route.test.ts harness (mocked agent bases).
 * Issue #3121 (SupraTik phase 1, completion sweep): the create route
 * moved home to ScheduledAgent in item 1 — these tests drive
 * ScheduledAgent.onRequest now.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { makeFakeSessionStore } from "./fake-session-store";
import {
  createD1BrokerKv,
  createD1CredentialDb,
} from "../src/data/d1CredentialAdapter";
import { createFieldEncryptionService } from "../src/security/fieldEncryption";
import {
  D1LoginAliasStore,
  createD1SessionDb,
} from "../src/data/d1SessionAdapter";

/**
 * #7126 (#6803 Credentials family): token and alias seeds land in
 * D1 now — broker rows through the D1 broker kv (exact key + JSON
 * value, so a storedAt from the fixture is preserved), alias rows
 * through the D1 alias store (kind from the key prefix).
 */
async function seedBrokerKey(env: Env, key: string, value: string): Promise<void> {
  const broker = createD1BrokerKv(
    createD1CredentialDb(env.AGENT_DB as unknown as D1Database),
    createFieldEncryptionService(env),
  );
  await broker.put(key, value);
}

async function seedAliasRow(
  env: Env,
  key: string,
  record: { githubLogin: string; internalUserId: string; recordedAtMs: number },
): Promise<void> {
  const aliases = new D1LoginAliasStore(
    createD1SessionDb(env.AGENT_DB as unknown as D1Database),
  );
  await aliases.record({
    aliasKey: key,
    internalUserId: record.internalUserId,
    kind: key.startsWith("iaaa-alias:user:") ? "user" : "login",
    createdAtMs: record.recordedAtMs,
  });
}

vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  };
});

vi.mock("agents", () => {
  return {
    Agent: class MockAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
      async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
        return { id: "mock-schedule" };
      }
      async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
        return { id: "mock-schedule" };
      }
    },
  };
});
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { createD1CommercialDb, ensureCommercialSchema } from "../src/data/d1CommercialAdapter";
import { upsertAccountBinding } from "../src/services/accountBindings";

const LOGIN = "s3user";
const INTERNAL_ID = "user-s3-1";
const ALIAS_LOGIN = "s3user-old";

function freshToken(userLogin: string) {
  return JSON.stringify({
    accessToken: "at",
    accessTokenSecret: "as",
    storedAt: new Date().toISOString(),
    environment: "TEST",
    userLogin,
  });
}

function aliasRecord(githubLogin: string, internalUserId: string) {
  return { githubLogin, internalUserId, recordedAtMs: 1, source: "wired-login" };
}

async function makeAgent(seeds: Array<{ ns: string; key: string; value: unknown }>) {
  const sql = new MockSqlStorage();
  const ctx = {
    storage: { sql },
    id: { toString: () => "s3-schedules-route-test" },
  } as any;
  const agent: any = Object.create(ScheduledAgent.prototype);
  agent.ctx = ctx;
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  agent.env = {
    APP_ENV: "TEST",
    SESSION_STORE: sessionStoreNs,
    // #6503 — the schedules create route persists the row in the
    // D1 unified store (fail-closed without AGENT_DB: 503).
    AGENT_DB: new MockD1Database(),
    // #7126 (#6803 Credentials family): broker token writes are
    // encrypted at rest — the env carries the field-encryption key.
    IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  } as any;
  // #7126: token + alias seeds land in D1 now (the
  // account_bindings entry is interpreted as D1 below, as before).
  for (const s of seeds) {
    if (s.ns === "etrade") {
      await seedBrokerKey(agent.env, s.key, s.value as string);
    } else if (s.ns === "sessions" && s.key.startsWith("iaaa-alias:")) {
      await seedAliasRow(agent.env, s.key, s.value as any);
    }
  }
  // #6503 — binding AGENT_DB also makes the commercial adapter
  // real, so the create route reads the tenant broker selection
  // from D1 instead of falling back to the legacy E*TRADE leg:
  // with no selection stored the tenant resolves to the vocabulary
  // default (alpaca) and creation refuses 409 for want of an
  // Alpaca credential. These tests pin creation for the bound
  // E*TRADE paper account, so seed the tenant's selection as
  // etrade (tenant "primary", the IAAA default) — same shape as
  // tests/schedules_create_route.test.ts.
  const d1 = agent.env.AGENT_DB as MockD1Database;
  await ensureCommercialSchema(createD1CommercialDb(d1 as never));
  d1.sqlite
    .prepare(
      "INSERT OR REPLACE INTO agent_tenant_settings (tenant_id, ads_enabled, updated_at_ms, broker_id) VALUES ('primary', 0, ?, 'etrade')",
    )
    .run(Date.now());
  if (seeds.some((s) => s.ns === "account_bindings")) {
    // #6874: seed the bound E*TRADE paper account into D1 (same
    // stock + options pair as the old DO seed).
    for (const binding of [
      { broker: "etrade", mode: "paper", accountType: "stock", scope: "tenant", accountId: "ET-123" },
      { broker: "etrade", mode: "paper", accountType: "options", scope: "tenant", accountId: "ET-123" },
    ] as const) {
      await upsertAccountBinding(agent.env, LOGIN, binding);
    }
  }
  agent.schedule = async (when: any, callback: string, payload: any, options: any) => {
    return { id: "real-schedule-1", callback, payload };
  };
  agent.scheduleEvery = async (intervalSeconds: number, callback: string, payload: any) => {
    return { id: "real-interval-1", callback, payload };
  };
  return agent;
}

async function postCreate(agent: any) {
  const res = await agent.onRequest(
    new Request("https://agent.test/api/schedules/create", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-login": LOGIN },
      body: JSON.stringify({
        scheduleType: "cron",
        // Issue #6482 — a yearly cron: the identity preflight these
        // tests pin runs after the floor, so the fixture must pass
        // it first — a daily cron's shortest gap is below the
        // monthly floor and is refused before the preflight runs.
        cron: "0 3 1 1 *",
        callback: "autonomousMarketScreen",
        payload: { universe: "NASDAQ100", maxItems: 100 },
      }),
    })
  );
  return { status: res.status, body: (await res.json()) as any };
}

function aliasSeeds() {
  return [
    // #7126: the alias (pre-rename) login-kind row comes FIRST —
    // D1 derives the user-row's login from the earliest login-kind
    // row for the user (resolveLoginByUserId), so the pre-rename
    // login stays the alias login the token candidates try
    // (etradeOAuth tokenCandidateKeys). The DO fixture carried the
    // alias login in the user-row's value; D1 carries it as the
    // earliest login-kind row, exactly as a real rename leaves it
    // (old login row stays, new login row is added).
    { ns: "sessions", key: `iaaa-alias:login:${ALIAS_LOGIN}`, value: aliasRecord(ALIAS_LOGIN, INTERNAL_ID) },
    { ns: "sessions", key: `iaaa-alias:login:${LOGIN}`, value: aliasRecord(LOGIN, INTERNAL_ID) },
    { ns: "sessions", key: `iaaa-alias:user:${INTERNAL_ID}`, value: aliasRecord(ALIAS_LOGIN, INTERNAL_ID) },
  ];
}

// Issue #5100 (F3 of #5094): creation of an account-scoped schedule
// refuses when the tenant has no binding — the success-path tests seed
// the bound E*TRADE paper account under the trusted login.
// makeAgent interprets this entry as a D1 seed (#6874); it is never
// written to the SessionStore DO.
function bindingSeeds() {
  return [
    {
      ns: "account_bindings",
      key: `acctbind:v1:${LOGIN}`,
      value: JSON.stringify([
        { broker: "etrade", mode: "paper", accountType: "stock", scope: "tenant", accountId: "ET-123" },
        { broker: "etrade", mode: "paper", accountType: "options", scope: "tenant", accountId: "ET-123" },
      ]),
    },
  ];
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("S3 schedule-create preflight identity pass-through", () => {
  it("internal-id token + alias records → create succeeds (no 409)", async () => {
    const agent = await makeAgent([
      ...aliasSeeds(),
      ...bindingSeeds(),
      { ns: "etrade", key: `etrade:token:TEST:${INTERNAL_ID}`, value: freshToken(LOGIN) },
    ]);
    const { status, body } = await postCreate(agent);
    expect(status).toBe(200);
    expect(body.success).toBe(true);
  });

  it("internal-id token, NO alias records → 409 (today's behavior)", async () => {
    const agent = await makeAgent([
      { ns: "etrade", key: `etrade:token:TEST:${INTERNAL_ID}`, value: freshToken(LOGIN) },
    ]);
    const { status, body } = await postCreate(agent);
    expect(status).toBe(409);
    expect(body.error).toContain("Connect an E*TRADE account");
  });

  it("alias-login token + alias records → create succeeds", async () => {
    const agent = await makeAgent([
      ...aliasSeeds(),
      ...bindingSeeds(),
      { ns: "etrade", key: `etrade:token:TEST:${ALIAS_LOGIN}`, value: freshToken(LOGIN) },
    ]);
    const { status, body } = await postCreate(agent);
    expect(status).toBe(200);
    expect(body.success).toBe(true);
  });

  it("login-key token, no alias → today's behavior preserved (create succeeds)", async () => {
    const agent = await makeAgent([
      ...bindingSeeds(),
      { ns: "etrade", key: `etrade:token:TEST:${LOGIN}`, value: freshToken(LOGIN) },
    ]);
    const { status, body } = await postCreate(agent);
    expect(status).toBe(200);
    expect(body.success).toBe(true);
  });

  it("no token under any key → 409", async () => {
    const agent = await makeAgent([]);
    const { status, body } = await postCreate(agent);
    expect(status).toBe(409);
    expect(body.error).toContain("Connect an E*TRADE account");
  });
});
