/**
 * Issue #2440: scheduled E*TRADE guard must resolve tokens through
 * identity, the way #2391 did for status/renew/revoke.
 *
 * The guard bound its token lookup and renewal WITHOUT identity, so
 * it only tried login-scoped + unscoped keys. A token stored under
 * an internal-id or alias-login key was visible to the panel and
 * invisible to the guard (FAILURE_AUTH_NO_SESSION on scheduled runs
 * for an already-connected account). These tests pin the fix:
 * identity threads through preflight → guard → bound deps → the
 * scheduled call site, and absence of a resolvable identity keeps
 * exactly today's behavior (fail closed, never sideways).
 */
import { describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { MockD1Database } from "./mock-d1";
import {
  bindETradeAuthPreflightDeps,
  guardScheduledETradeAuth,
  preflightETradeAuth,
  type ETradeAuthPreflightDeps,
} from "../src/services/etradeAuthPreflight";
import type { ETradeTokenIdentity } from "../src/security/etradeOAuth";
import {
  revokeStoredTokens,
  storeAccessTokens,
} from "../src/security/etradeOAuth";
import {
  createD1BrokerKv,
  createD1CredentialDb,
} from "../src/data/d1CredentialAdapter";
import { createFieldEncryptionService } from "../src/security/fieldEncryption";
import {
  createD1SessionDb,
  D1LoginAliasStore,
} from "../src/data/d1SessionAdapter";
import { ScheduledTasksService } from "../src/services/scheduledTasks";
import type { Env } from "../src/types";
import { makeFakeSessionStore } from "./fake-session-store";

const LOGIN = "venus";
const INTERNAL_ID = "user-venus-1";
const ALIAS_LOGIN = "venus-old";

function expiredToken() {
  return {
    accessToken: "at",
    accessSecret: "as",
    storedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
  };
}

function envWithStore() {
  const fake = makeFakeSessionStore();
  // #7126 (#6803 Credentials family): tokens and aliases live
  // on D1 — the env binds a fresh MockD1Database plus the
  // field-encryption key. (The guard is fail-open by design:
  // any store error returns "not blocked", so these tests only
  // mean anything when the seeds actually land in D1.)
  const env = {
    SESSION_STORE: fake.namespace,
    AGENT_DB: new MockD1Database() as unknown as D1Database,
    IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  } as unknown as Env;
  return { fake, env };
}

/**
 * #7126: record the alias in the D1 alias store (both rows the
 * D1 alias kv reconstructs the LoginAlias from).
 */
async function recordD1Alias(env: Env, login: string, internalUserId: string): Promise<void> {
  const aliases = new D1LoginAliasStore(
    createD1SessionDb(env.AGENT_DB as unknown as D1Database),
  );
  const nowMs = Date.now();
  await aliases.record({
    aliasKey: `iaaa-alias:login:${login}`,
    internalUserId,
    kind: "login",
    createdAtMs: nowMs,
  });
  await aliases.record({
    aliasKey: `iaaa-alias:user:${internalUserId}`,
    internalUserId,
    kind: "user",
    createdAtMs: nowMs,
  });
}

/**
 * #7126: seed a token under the internal-id key ONLY — the
 * façade writes the login twin too, so the identity-less
 * revoke drops it (it deletes exactly the login-scoped key
 * set; the internal-id key is only in the set when the
 * identity is passed).
 */
async function seedInternalIdTokenOnly(env: Env): Promise<void> {
  await storeAccessTokens(env, LOGIN, "at", "as", "PROD", {
    internalUserId: INTERNAL_ID,
  });
  await revokeStoredTokens(env, LOGIN);
}

/**
 * #7126: seed a token under one exact D1 broker key with a
 * caller-chosen storedAt — the façade always stamps "now",
 * so an expired seed needs the direct put.
 */
async function seedBrokerKey(
  env: Env,
  key: string,
  token: { accessToken: string; accessSecret: string; storedAt: string },
): Promise<void> {
  const broker = createD1BrokerKv(
    createD1CredentialDb(env.AGENT_DB as unknown as D1Database),
    createFieldEncryptionService(env),
  );
  await broker.put(
    key,
    JSON.stringify({
      accessToken: token.accessToken,
      accessTokenSecret: token.accessSecret,
      storedAt: token.storedAt,
      environment: "PROD",
      userLogin: key.split(":").pop(),
    }),
  );
}

function deps(over: Partial<ETradeAuthPreflightDeps>): ETradeAuthPreflightDeps {
  return {
    getTokens: async () => ({ storedAt: new Date().toISOString() }),
    renew: async () => ({ storedAt: new Date().toISOString() }),
    isExpired: () => false,
    now: () => Date.now(),
    ...over,
  };
}

describe("preflightETradeAuth identity forwarding", () => {
  it("forwards identity to getTokens", async () => {
    const getTokens = vi.fn(async () => ({ storedAt: new Date().toISOString() }));
    const identity: ETradeTokenIdentity = { internalUserId: INTERNAL_ID };
    const res = await preflightETradeAuth(
      deps({ getTokens }),
      LOGIN,
      "PROD",
      identity
    );
    expect(res).toEqual({ status: "ok", renewed: false });
    expect(getTokens).toHaveBeenCalledWith(LOGIN, "PROD", identity);
  });

  it("forwards identity to renew when the token is expired", async () => {
    const renew = vi.fn(async () => ({ storedAt: new Date().toISOString() }));
    const identity: ETradeTokenIdentity = { internalUserId: INTERNAL_ID };
    const res = await preflightETradeAuth(
      deps({ isExpired: () => true, renew }),
      LOGIN,
      "PROD",
      identity
    );
    expect(res).toEqual({ status: "ok", renewed: true });
    expect(renew).toHaveBeenCalledWith(LOGIN, "PROD", identity);
  });

  it("without identity, getTokens and renew are called identity-less (today's behavior)", async () => {
    const getTokens = vi.fn(async () => ({ storedAt: new Date().toISOString() }));
    const res = await preflightETradeAuth(deps({ getTokens }), LOGIN, "PROD");
    expect(res).toEqual({ status: "ok", renewed: false });
    expect(getTokens).toHaveBeenCalledWith(LOGIN, "PROD", undefined);
  });
});

describe("guardScheduledETradeAuth identity forwarding", () => {
  it("passes opts.identity through to the preflight deps", async () => {
    const getTokens = vi.fn(async () => ({ storedAt: new Date().toISOString() }));
    const identity: ETradeTokenIdentity = { internalUserId: INTERNAL_ID };
    const res = await guardScheduledETradeAuth({
      env: {} as Env,
      userLogin: LOGIN,
      environment: "PROD",
      kind: "options",
      label: "options screen",
      deps: deps({ getTokens }),
      identity,
      sendSlackAlert: async () => {},
    });
    expect(res.blocked).toBe(false);
    expect(getTokens).toHaveBeenCalledWith(LOGIN, "PROD", identity);
  });
});

describe("bound deps against the real store (D1)", () => {
  it("token under an internal-id key only + identity → guard ok", async () => {
    const { env } = envWithStore();
    await seedInternalIdTokenOnly(env);
    const res = await guardScheduledETradeAuth({
      env,
      userLogin: LOGIN,
      environment: "PROD",
      kind: "options",
      label: "options screen",
      deps: bindETradeAuthPreflightDeps(env),
      identity: { internalUserId: INTERNAL_ID },
      sendSlackAlert: async () => {},
    });
    expect(res.blocked).toBe(false);
  });

  it("token under an internal-id key only, NO identity → blocked no-session (today's blind spot, preserved)", async () => {
    const { env } = envWithStore();
    await seedInternalIdTokenOnly(env);
    const res = await guardScheduledETradeAuth({
      env,
      userLogin: LOGIN,
      environment: "PROD",
      kind: "options",
      label: "options screen",
      deps: bindETradeAuthPreflightDeps(env),
      sendSlackAlert: async () => {},
    });
    expect(res.blocked).toBe(true);
    if (res.blocked) expect(res.error).toContain("no stored session");
  });

  it("token under an alias-login key only + identity → guard ok (alias resolved via the alias record)", async () => {
    const { env } = envWithStore();
    // One call: the login-kind row for the old login AND the
    // user-kind row (githubLogin = the old login) — the read
    // resolves the internal id to the alias login, then reads
    // the token under the alias-login key.
    await recordD1Alias(env, ALIAS_LOGIN, INTERNAL_ID);
    await storeAccessTokens(env, ALIAS_LOGIN, "at", "as", "PROD");
    const res = await guardScheduledETradeAuth({
      env,
      userLogin: LOGIN,
      environment: "PROD",
      kind: "options",
      label: "options screen",
      deps: bindETradeAuthPreflightDeps(env),
      identity: { internalUserId: INTERNAL_ID },
      sendSlackAlert: async () => {},
    });
    expect(res.blocked).toBe(false);
  });

  it("no token under any key + identity → blocked no-session in PROD", async () => {
    const { env } = envWithStore();
    const res = await guardScheduledETradeAuth({
      env,
      userLogin: LOGIN,
      environment: "PROD",
      kind: "options",
      label: "options screen",
      deps: bindETradeAuthPreflightDeps(env),
      identity: { internalUserId: INTERNAL_ID },
      sendSlackAlert: async () => {},
    });
    expect(res.blocked).toBe(true);
    if (res.blocked) expect(res.error).toContain("no stored session");
  });

  it("unknown login + another login's token → blocked, never sideways", async () => {
    const { env } = envWithStore();
    await storeAccessTokens(env, "other-login", "at", "as", "PROD");
    const res = await guardScheduledETradeAuth({
      env,
      userLogin: "ghost",
      environment: "PROD",
      kind: "options",
      label: "options screen",
      deps: bindETradeAuthPreflightDeps(env),
      identity: { internalUserId: "ghost-id" },
      sendSlackAlert: async () => {},
    });
    expect(res.blocked).toBe(true);
    if (res.blocked) expect(res.error).toContain("no stored session");
  });

  it("expired token + identity-carrying renewal → guard ok (bound renew forwards identity)", async () => {
    const { env } = envWithStore();
    await seedBrokerKey(env, `etrade:token:PROD:${INTERNAL_ID}`, expiredToken());
    const renew = vi.fn(async () => ({ storedAt: new Date().toISOString() }));
    const res = await guardScheduledETradeAuth({
      env,
      userLogin: LOGIN,
      environment: "PROD",
      kind: "options",
      label: "options screen",
      deps: {
        ...bindETradeAuthPreflightDeps(env),
        renew,
      },
      identity: { internalUserId: INTERNAL_ID },
      sendSlackAlert: async () => {},
    });
    expect(res.blocked).toBe(false);
    expect(renew).toHaveBeenCalledWith(LOGIN, "PROD", { internalUserId: INTERNAL_ID });
  });
});

describe("scheduled call site (ScheduledTasksService.guardScheduledAuth)", () => {
  it("resolves the run-as login to identity: internal-id token + alias record → not blocked", async () => {
    const { env } = envWithStore();
    await recordD1Alias(env, LOGIN, INTERNAL_ID);
    await seedInternalIdTokenOnly(env);
    const service = new ScheduledTasksService(env, undefined, LOGIN);
    const res = await (service as unknown as {
      guardScheduledAuth: (
        userLogin: string,
        environment: string | undefined,
        kind: "stock" | "options",
        label: string
      ) => Promise<{ blocked: boolean }>;
    }).guardScheduledAuth(LOGIN, "PROD", "options", "options screen");
    expect(res.blocked).toBe(false);
  });

  it("no resolvable identity → today's behavior: internal-id token missed → blocked", async () => {
    const { env } = envWithStore();
    await seedInternalIdTokenOnly(env);
    const service = new ScheduledTasksService(env, undefined, LOGIN);
    const res = await (service as unknown as {
      guardScheduledAuth: (
        userLogin: string,
        environment: string | undefined,
        kind: "stock" | "options",
        label: string
      ) => Promise<{ blocked: boolean }>;
    }).guardScheduledAuth(LOGIN, "PROD", "options", "options screen");
    expect(res.blocked).toBe(true);
  });
});
