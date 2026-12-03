/**
 * Issue #2442 S3: remaining E*TRADE token consumers must resolve identity
 * through the #2386 seam, the way the panel and (via #2440) the guard do.
 *
 * Before this slice, these four call sites read login-scoped + unscoped
 * keys only, so a token stored under an internal-id or alias-login key
 * was invisible to them while the panel showed connected:
 * - ScheduledTasksService.autoRenewETradeTokens (read + renew)
 * - autopilot balance-snapshot verdict (fetchBrokerBalanceSnapshot)
 * - broker diagnostics verdict (handleEtradeDiagnostics)
 * - Worker 03:00 renewal pass (renewAllStoredETradeTokens)
 * Each test pins the fix against the real store (fake SessionStore):
 * internal-id or alias-login token + alias record resolves, no alias
 * record keeps exactly today's behavior, and an unknown login never
 * reads another login's token. The ETradeRestClient data leg is NOT
 * touched here (S2, #2441 owns it); these tests spy its methods only
 * so the verdict, not the client, is what is pinned.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import {
  createD1BrokerKv,
  createD1CredentialDb,
} from "../src/data/d1CredentialAdapter";
import { createFieldEncryptionService } from "../src/security/fieldEncryption";
import {
  D1LoginAliasStore,
  createD1SessionDb,
} from "../src/data/d1SessionAdapter";
import { ScheduledTasksService } from "../src/services/scheduledTasks";
import { fetchBrokerBalanceSnapshot } from "../src/agents/orchestrator/autopilot";
import { handleEtradeDiagnostics } from "../src/server/routes/handlers/etradeBrokerDiagnostics";
import {
  renewAllStoredETradeTokens,
  getStoredTokens,
  getMidnightEtUtcMs,
} from "../src/security/etradeOAuth";
import { ETradeRestClient } from "../src/trading";
import type { Env } from "../src/types";

const LOGIN = "s3user";
const OTHER = "s3other";
const INTERNAL_ID = "user-s3-1";
const ALIAS_LOGIN = "s3user-old";

function freshToken(userLogin: string, storedAt?: string) {
  return {
    accessToken: "at",
    accessTokenSecret: "as",
    storedAt: storedAt ?? new Date().toISOString(),
    environment: "TEST",
    userLogin,
  };
}

function expiredToken(userLogin: string) {
  return freshToken(userLogin, new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString());
}

/**
 * #7126 (#6803 Credentials family): alias + token seeds land in D1
 * now — alias rows through the D1 alias store, token rows through
 * the D1 broker kv (exact key + JSON value, so a seeded storedAt
 * is preserved). The SESSION_STORE fake stays as the binding only.
 */
async function seedAlias(env: Env, login: string, internalId: string, aliasLogin: string) {
  const aliases = new D1LoginAliasStore(
    createD1SessionDb(env.AGENT_DB as unknown as D1Database),
  );
  // #7126: the alias (pre-rename) login-kind row is recorded
  // FIRST — D1 derives the user-row's login from the earliest
  // login-kind row for the user (resolveLoginByUserId), so the
  // pre-rename login stays the alias login the token candidates
  // try (etradeOAuth tokenCandidateKeys). The DO fixture carried
  // the alias login in the user-row's value; D1 carries it as
  // the earliest login-kind row, exactly as a real rename leaves
  // it (old login row stays, new login row is added).
  await aliases.record({
    aliasKey: `iaaa-alias:login:${aliasLogin}`,
    internalUserId: internalId,
    kind: "login",
    createdAtMs: 1,
  });
  await aliases.record({
    aliasKey: `iaaa-alias:login:${login}`,
    internalUserId: internalId,
    kind: "login",
    createdAtMs: 1,
  });
  await aliases.record({
    aliasKey: `iaaa-alias:user:${internalId}`,
    internalUserId: internalId,
    kind: "user",
    createdAtMs: 1,
  });
}

async function seedBrokerKey(env: Env, key: string, value: unknown): Promise<void> {
  const broker = createD1BrokerKv(
    createD1CredentialDb(env.AGENT_DB as unknown as D1Database),
    createFieldEncryptionService(env),
  );
  await broker.put(key, typeof value === "string" ? value : JSON.stringify(value));
}

function envWithStore(extra: Record<string, unknown> = {}) {
  const fake = makeFakeSessionStore();
  const env = {
    SESSION_STORE: fake.namespace,
    // #7126: the token store lives on D1 — fresh MockD1Database
    // plus the field-encryption key.
    AGENT_DB: new MockD1Database() as unknown as D1Database,
    IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    ...extra,
  } as unknown as Env;
  return { fake, env };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("S3 autoRenewETradeTokens identity pass-through", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("oauth_problem=token_rejected", { status: 401 }),
    );
  });
  it("internal-id token + alias record → read hits (renewal attempted, not 'no tokens')", async () => {
    const { env } = envWithStore();
    await seedAlias(env, LOGIN, INTERNAL_ID, ALIAS_LOGIN);
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN));
    const service = new ScheduledTasksService(env, undefined, LOGIN);
    const res = await service.autoRenewETradeTokens(LOGIN, "TEST");
    // No consumer creds in env, so the renewal itself declines — but the
    // read must have hit: 'renewal rejected', never 'No active tokens'.
    expect(res.success).toBe(false);
    expect(res.error).toContain("renewal rejected");
  });

  it("internal-id token, NO alias record → today's behavior: 'No active tokens'", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN));
    const service = new ScheduledTasksService(env, undefined, LOGIN);
    const res = await service.autoRenewETradeTokens(LOGIN, "TEST");
    expect(res.success).toBe(true);
    expect((res.data as { renewed: boolean }).renewed).toBe(false);
    expect((res.data as { message: string }).message).toContain("No active");
  });

  it("alias-login token + alias records → read hits", async () => {
    const { env } = envWithStore();
    await seedAlias(env, LOGIN, INTERNAL_ID, ALIAS_LOGIN);
    await seedBrokerKey(env, `etrade:token:TEST:${ALIAS_LOGIN}`, freshToken(LOGIN));
    const service = new ScheduledTasksService(env, undefined, LOGIN);
    const res = await service.autoRenewETradeTokens(LOGIN, "TEST");
    expect(res.success).toBe(false);
    expect(res.error).toContain("renewal rejected");
  });

  it("login-key token, no alias → today's behavior preserved (read hits)", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:TEST:${LOGIN}`, freshToken(LOGIN));
    const service = new ScheduledTasksService(env, undefined, LOGIN);
    const res = await service.autoRenewETradeTokens(LOGIN, "TEST");
    expect(res.success).toBe(false);
    expect(res.error).toContain("renewal rejected");
  });

  it("unknown login + another login's token → 'No active', never sideways", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:TEST:${OTHER}`, freshToken(OTHER));
    const service = new ScheduledTasksService(env, undefined, LOGIN);
    const res = await service.autoRenewETradeTokens("ghost", "TEST");
    expect(res.success).toBe(true);
    expect((res.data as { renewed: boolean }).renewed).toBe(false);
    expect((res.data as { message: string }).message).toContain("No active");
  });
});

describe("S3 autopilot balance-snapshot verdict identity pass-through", () => {
  function spyClient() {
    vi.spyOn(ETradeRestClient.prototype, "fetchAccounts").mockResolvedValue([
      { accountKey: "k1", accountId: "a1" },
    ] as never);
    vi.spyOn(ETradeRestClient.prototype, "fetchBalance").mockResolvedValue({
      balance: 42,
    } as never);
  }

  it("internal-id token + alias record → snapshot returned", async () => {
    const { env } = envWithStore();
    await seedAlias(env, LOGIN, INTERNAL_ID, ALIAS_LOGIN);
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN));
    spyClient();
    const snap = await fetchBrokerBalanceSnapshot(undefined, undefined, { env } as never, LOGIN, "TEST");
    expect(snap).toEqual({ balance: 42 });
  });

  it("internal-id token, NO alias record → null (today's behavior)", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN));
    spyClient();
    const snap = await fetchBrokerBalanceSnapshot(undefined, undefined, { env } as never, LOGIN, "TEST");
    expect(snap).toBeNull();
  });

  it("unknown login + another login's token → null, never sideways", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:TEST:${OTHER}`, freshToken(OTHER));
    spyClient();
    const snap = await fetchBrokerBalanceSnapshot(undefined, undefined, { env } as never, "ghost", "TEST");
    expect(snap).toBeNull();
  });
});

describe("S3 broker diagnostics verdict identity pass-through", () => {
  function spyClient() {
    vi.spyOn(ETradeRestClient.prototype, "fetchAccounts").mockResolvedValue([
      { accountKey: "k1", accountId: "a1" },
    ] as never);
    vi.spyOn(ETradeRestClient.prototype, "fetchBalance").mockResolvedValue({
      balance: 42,
    } as never);
  }

  async function runDiagnostics(env: Env, login: string) {
    const req = new Request("https://agent.test/api/etrade/diagnostics", {
      headers: { "x-user-login": login },
    });
    const res = await handleEtradeDiagnostics(req, "test-session", { env } as never, "TEST");
    return (await res.json()) as any;
  }

  it("internal-id token + alias record → healthy", async () => {
    const { env } = envWithStore();
    await seedAlias(env, LOGIN, INTERNAL_ID, ALIAS_LOGIN);
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN));
    spyClient();
    const body = await runDiagnostics(env, LOGIN);
    expect(body.status).toBe("healthy");
    expect(body.oauthToken.present).toBe(true);
  });

  it("internal-id token, NO alias record → auth_required (today's behavior)", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN));
    spyClient();
    const body = await runDiagnostics(env, LOGIN);
    expect(body.status).toBe("auth_required");
    expect(body.oauthToken.present).toBe(false);
  });

  it("unknown login + another login's token → auth_required, never sideways", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:TEST:${OTHER}`, freshToken(OTHER));
    spyClient();
    const body = await runDiagnostics(env, "ghost");
    expect(body.status).toBe("auth_required");
  });
});

describe("S3 Worker 03:00 renewal pass identity pass-through", () => {
  function renewEnv() {
    return envWithStore({
      ET_API_KEY: "sandbox_consumer_key_123",
      ET_API_SECRET: "sandbox_consumer_secret_456",
      ET_BASE_URL: "https://apisb.etrade.com/v1",
    });
  }

  function stubRenewUpstream() {
    return vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("Access Token has been renewed", { status: 200 }));
  }

  it("internal-id entry + alias record → renewed, upstream called once", async () => {
    const { env } = renewEnv();
    await seedAlias(env, LOGIN, INTERNAL_ID, ALIAS_LOGIN);
    // #2587: anchor the seed inside the current ET day. isTokenExpiredEt
    // expires a token at the ET midnight after it was stored, so a plain
    // now−1h seed falls on the previous ET day between 00:00–01:00 ET and
    // the renewal pass correctly skips it as expired. Use one hour ago
    // when that is the same ET day; otherwise just after today's ET
    // midnight (capped at now so the refreshed-token ordering assertion
    // below still holds in the first minute of the ET day).
    const nowMs = Date.now();
    const seededAtMs = Math.max(
      nowMs - 3600 * 1000,
      Math.min(getMidnightEtUtcMs(nowMs) + 60 * 1000, nowMs),
    );
    const seededAt = new Date(seededAtMs).toISOString();
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN, seededAt));
    const fetchSpy = stubRenewUpstream();
    const counts = await renewAllStoredETradeTokens(env);
    expect(counts).toEqual({ renewed: 1, skipped: 0, failed: 0 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe(
      "https://apisb.etrade.com/oauth/renew_access_token"
    );
    const refreshed = await getStoredTokens(env, LOGIN, "TEST", { internalUserId: INTERNAL_ID });
    expect(refreshed).not.toBeNull();
    expect(new Date(refreshed!.storedAt).getTime()).toBeGreaterThan(new Date(seededAt).getTime());
  });

  it("internal-id entry, NO alias record → failed, upstream never called", async () => {
    const { env } = renewEnv();
    await seedBrokerKey(env, `etrade:token:TEST:${INTERNAL_ID}`, freshToken(LOGIN));
    const fetchSpy = stubRenewUpstream();
    const counts = await renewAllStoredETradeTokens(env);
    expect(counts).toEqual({ renewed: 0, skipped: 0, failed: 1 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("login-key entry, no alias → today's behavior preserved (renewed)", async () => {
    const { env } = renewEnv();
    await seedBrokerKey(env, `etrade:token:TEST:${LOGIN}`, freshToken(LOGIN));
    const fetchSpy = stubRenewUpstream();
    const counts = await renewAllStoredETradeTokens(env);
    expect(counts).toEqual({ renewed: 1, skipped: 0, failed: 0 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("orphan entry + another login's token → failed, other's token untouched", async () => {
    const { env } = renewEnv();
    // Entry key suffix 'zzz' is no login's key: the value names LOGIN,
    // but LOGIN has no login key and no alias record, so the renewal
    // must miss — never by reading the other login's token. The other
    // login's token sits under an unscoped key (listed, regex-skipped).
    await seedBrokerKey(env, "etrade:token:TEST:zzz", freshToken(LOGIN));
    await seedBrokerKey(env, `etrade:token:${OTHER}`, freshToken(OTHER));
    const fetchSpy = stubRenewUpstream();
    const counts = await renewAllStoredETradeTokens(env);
    expect(counts).toEqual({ renewed: 0, skipped: 0, failed: 1 });
    expect(fetchSpy).not.toHaveBeenCalled();
    const other = await getStoredTokens(env, OTHER, "TEST");
    expect(other?.accessToken).toBe("at");
  });

  it("expired entry → skipped, upstream never called (skip rule preserved)", async () => {
    const { env } = renewEnv();
    await seedBrokerKey(env, `etrade:token:TEST:${LOGIN}`, expiredToken(LOGIN));
    const fetchSpy = stubRenewUpstream();
    const counts = await renewAllStoredETradeTokens(env);
    expect(counts).toEqual({ renewed: 0, skipped: 1, failed: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("unscoped entry → regex skip, counted nowhere (skip rule preserved)", async () => {
    const { env } = renewEnv();
    await seedBrokerKey(env, `etrade:token:${LOGIN}`, freshToken(LOGIN));
    const fetchSpy = stubRenewUpstream();
    const counts = await renewAllStoredETradeTokens(env);
    expect(counts).toEqual({ renewed: 0, skipped: 0, failed: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
