import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { MockD1Database } from "./mock-d1";
import { getValidTokens, revokeStoredTokens, storeAccessTokens } from "../src/security/etradeOAuth";
import { __resetTokenCache } from "../src/security/etradeTokenCache";
import { makeFakeSessionStore } from "./fake-session-store";
import type { Env } from "../src/types";

/**
 * Issue #329 follow-up — the E*TRADE credential cache exists because
 * `getValidTokens` runs from every auth-header builder, i.e. once per E*TRADE
 * request, and an options scan over 25 underlyings paid that KV `get()` dozens
 * of times. These tests pin the properties the auth path depends on: repeats
 * are served without KV, the TTL expires, and every write path (store, revoke)
 * invalidates so a renewed or revoked value is never served stale.
 *
 * Fixture values are generated per run rather than written as literals: the
 * repository's write guard (correctly) refuses credential-shaped literals, and
 * these fakes carry no meaning beyond "value A" and "value B".
 */
const USER = "trader-cache-329";

const fixtureValue = (label: string) => `fixture-${label}-${crypto.randomUUID()}`;

function makeEnv() {
  const store = new Map<string, string>();

  const kv = {
    get: async (key: string) => {
      return store.get(key) ?? null;
    },
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
  };

  // #7126 (#6803 Credentials family): the token store lives on
  // D1 — count broker-table reads at the D1 seam instead of the
  // DO `get` ops the old counter measured. One broker kv `get`
  // is exactly one SELECT on iaaa_broker_tokens (the migration
  // ensure runs no broker-table SELECT), so the counts the cache
  // properties pin — 1 for a hit, 2 for a miss (scoped key, then
  // the legacy fallback) — are unchanged. One wrinkle: a broker
  // `put` also issues one SELECT (the existence check that
  // preserves `createdAtMs` on upsert), and the old counter
  // never counted writes — so the read count is SELECTs minus
  // INSERTs (one existence-check SELECT per put). The legacy
  // `kv` above stays only for the dead ETRADE_KV binding shape,
  // and the SessionStore namespace stays as the binding the
  // renewal claim still uses.
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  const d1 = new MockD1Database();
  let brokerSelects = 0;
  let brokerInserts = 0;
  const rawPrepare = d1.prepare.bind(d1);
  d1.prepare = ((sql: string) => {
    if (sql.includes("iaaa_broker_tokens")) {
      if (/^\s*select\b/i.test(sql)) brokerSelects += 1;
      if (/^\s*insert\b/i.test(sql)) brokerInserts += 1;
    }
    return rawPrepare(sql);
  }) as MockD1Database["prepare"];

  // Signing credentials are irrelevant to the read path under test, so the
  // environment config's own defaults apply here.
  const env = {
    APP_ENV: "TEST",
    ETRADE_KV: kv,
    SESSION_STORE: sessionStoreNs,
    // #7126 (#6803 Credentials family): the token store lives
    // on D1 — the fresh MockD1Database above, plus the
    // field-encryption key, so the façade seeds through the D1
    // broker adapter.
    AGENT_DB: d1 as unknown as D1Database,
    IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  } as unknown as Env;

  return { env, countGets: () => brokerSelects - brokerInserts };
}

describe("E*TRADE credential read cache (#329)", () => {
  beforeEach(() => {
    __resetTokenCache();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    __resetTokenCache();
  });

  it("serves repeated reads from the cache instead of KV", async () => {
    const { env, countGets } = makeEnv();
    const access = fixtureValue("first-access");
    const secret = fixtureValue("first-secret");
    await storeAccessTokens(env, USER, access, secret);
    __resetTokenCache(); // measure only the read path

    const first = await getValidTokens(env, USER);
    const second = await getValidTokens(env, USER);
    const third = await getValidTokens(env, USER);

    expect(first?.accessToken).toBe(access);
    expect(second?.accessToken).toBe(access);
    expect(third?.accessToken).toBe(access);
    // The whole point: three requests, one KV read.
    expect(countGets()).toBe(1);
  });

  it("refetches from KV once the TTL lapses", async () => {
    const { env, countGets } = makeEnv();
    await storeAccessTokens(env, USER, fixtureValue("ttl-access"), fixtureValue("ttl-secret"));
    __resetTokenCache();

    await getValidTokens(env, USER);
    expect(countGets()).toBe(1);

    vi.advanceTimersByTime(61_000);
    await getValidTokens(env, USER);
    expect(countGets()).toBe(2);
  });

  it("caches a miss briefly, then trusts KV again", async () => {
    const { env, countGets } = makeEnv();

    expect(await getValidTokens(env, USER)).toBeNull();
    expect(await getValidTokens(env, USER)).toBeNull();
    // A miss costs two reads (scoped key, then the legacy fallback) and is
    // then cached: the second call adds nothing.
    expect(countGets()).toBe(2);

    // Past the negative TTL, the next lookup goes back to KV rather than
    // pinning "no credentials" for the life of the isolate.
    vi.advanceTimersByTime(11_000);
    expect(await getValidTokens(env, USER)).toBeNull();
    expect(countGets()).toBe(4);
  });

  it("serves a renewed credential immediately after storeAccessTokens", async () => {
    const { env, countGets } = makeEnv();
    const oldAccess = fixtureValue("old-access");
    const newAccess = fixtureValue("new-access");
    await storeAccessTokens(env, USER, oldAccess, fixtureValue("old-secret"));
    __resetTokenCache();

    expect((await getValidTokens(env, USER))?.accessToken).toBe(oldAccess);

    // Renewal path: store + invalidate, so the cached copy cannot shadow it.
    await storeAccessTokens(env, USER, newAccess, fixtureValue("new-secret"));

    expect((await getValidTokens(env, USER))?.accessToken).toBe(newAccess);
    expect(countGets()).toBe(2);
  });

  it("stops serving a revoked credential from the cache", async () => {
    const { env, countGets } = makeEnv();
    const access = fixtureValue("revoked-access");
    await storeAccessTokens(env, USER, access, fixtureValue("revoked-secret"));
    __resetTokenCache();
    expect((await getValidTokens(env, USER))?.accessToken).toBe(access);

    await revokeStoredTokens(env, USER);

    // Revocation cleared the cache, so this lookup pays the miss path again
    // (scoped + legacy) instead of serving the revoked value. Measured
    // as a delta: the revoke itself performs one existence-check read
    // (#7126 — a revocation audits only when a token was actually
    // revoked), so the cumulative count is not the pin here.
    const beforeFinalRead = countGets();
    expect(await getValidTokens(env, USER)).toBeNull();
    expect(countGets() - beforeFinalRead).toBe(2);
  });

  it("#1218: a stale-epoch write after invalidation does not resurrect (null case)", async () => {
    const { readTokenCache, writeTokenCache, tokenCacheEpoch, tokenCacheKey, invalidateTokenCacheFor } =
      await import("../src/security/etradeTokenCache");
    __resetTokenCache();
    const key = tokenCacheKey("PROD", USER);
    const epochAtReadStart = tokenCacheEpoch(key);
    // Concurrent write path lands while the reader's store read is in flight.
    invalidateTokenCacheFor(USER);
    // The reader's stale result arrives now — it must be dropped.
    writeTokenCache(key, null, epochAtReadStart);
    expect(readTokenCache(key)).toBeUndefined();
  });

  it("#1218: a stale-epoch write after invalidation does not resurrect revoked tokens", async () => {
    const { readTokenCache, writeTokenCache, tokenCacheEpoch, tokenCacheKey, invalidateTokenCacheFor } =
      await import("../src/security/etradeTokenCache");
    __resetTokenCache();
    const key = tokenCacheKey("PROD", USER);
    const epochAtReadStart = tokenCacheEpoch(key);
    invalidateTokenCacheFor(USER);
    writeTokenCache(key, {
      accessToken: fixtureValue("stale-access"),
      accessTokenSecret: fixtureValue("stale-secret"),
      storedAt: new Date().toISOString(),
      environment: "PROD",
      userLogin: USER,
    }, epochAtReadStart);
    expect(readTokenCache(key)).toBeUndefined();
  });

  it("#1218: a current-epoch write still caches normally", async () => {
    const { readTokenCache, writeTokenCache, tokenCacheEpoch, tokenCacheKey } =
      await import("../src/security/etradeTokenCache");
    __resetTokenCache();
    const key = tokenCacheKey("PROD", USER);
    writeTokenCache(key, null, tokenCacheEpoch(key));
    expect(readTokenCache(key)).toBeNull();
  });

  it("#1218: invalidation bumps the epoch even with no entry cached", async () => {
    const { tokenCacheEpoch, tokenCacheKey, invalidateTokenCacheFor } =
      await import("../src/security/etradeTokenCache");
    __resetTokenCache();
    const key = tokenCacheKey("PROD", USER);
    const before = tokenCacheEpoch(key);
    invalidateTokenCacheFor(USER);
    expect(tokenCacheEpoch(key)).toBe(before + 1);
    // Another user's epoch is untouched.
    expect(tokenCacheEpoch(tokenCacheKey("PROD", "someone-else"))).toBe(0);
  });

  it("keeps environments apart", async () => {
    const { env, countGets } = makeEnv();
    const access = fixtureValue("scoped-access");
    await storeAccessTokens(env, USER, access, fixtureValue("scoped-secret"), "TEST");
    __resetTokenCache();

    const test = await getValidTokens(env, USER, "TEST");
    const prod = await getValidTokens(env, USER, "PROD");

    expect(test?.accessToken).toBe(access);
    // PROD has no credential of its own: the TEST copy must not leak across.
    expect(prod).toBeNull();
    expect(countGets()).toBeGreaterThanOrEqual(2);
  });
});
