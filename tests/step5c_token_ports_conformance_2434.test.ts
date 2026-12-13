// @vitest-environment node
/**
 * Issue #2434 (#1976 step 5c) — OAuth token family port
 * conformance + façade characterization.
 *
 * The SAME port suite runs against (a) the production D1
 * composition (createTokenPorts over iaaa_broker_tokens,
 * encrypted at rest; raw seeds/reads go through the D1
 * broker kv, aliases through the D1 alias store) and (b)
 * the in-memory adapter. The family's §9 characterization
 * rows are then run through the REAL family façades
 * (security/etradeOAuth.ts, security/publicOAuth.ts) with
 * TOKEN_PORTS_ENABLED absent and set — the flag was removed
 * in #7385, so both runs must behave identically on the one
 * D1 composition, and a token stored in one run must read
 * identically in the other (no key or value shape changes).
 * The §3.2/§3.3 behaviours (candidate resolution order,
 * expired-read revocation, the midnight-ET renewal window,
 * cache rules, PAT verify-before-store) are pinned in both.
 *
 * Sabotage pins: an expired read that does not revoke, a
 * candidate-order swap, and a cache write that ignores the
 * invalidation epoch each turn this suite red.
 *
 * Fixture token values are synthetic labels, never
 * credential-shaped literals.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import {
  createInMemoryTokenPorts,
  createTokenPorts,
} from "../src/data/createTokenPorts";
import { createKvBackedTokenFamily } from "../src/data/tokenFamilyKvImpl";
import { claimPortFromEnv } from "../src/data/d1ClaimAdapter";
import type { KvLike } from "../src/security/kvResilience";
import { InMemoryTokenFamilyAdapter } from "../src/data/inMemoryTokenFamilyAdapter";
import type {
  TokenFamilyHost,
  TokenFamilyPorts,
} from "../src/data/tokenPorts";
import {
  getETradeAuthStatus,
  getMidnightEtUtcMs,
  getStoredTokens,
  getValidTokens,
  isTokenExpiredEt,
  renewAllStoredETradeTokens,
  renewETradeAccessToken,
  revokeStoredTokens,
  storeAccessTokens,
  type ETradeTokenSet,
} from "../src/security/etradeOAuth";
import {
  connectPublicPersonalToken,
  getPublicConnectionStatus,
  getPublicOAuthPending,
  getStoredPublicTokens,
  publicTokenKey,
  resolvePublicCredentialRef,
  revokeStoredPublicTokens,
  storePublicPersonalToken,
  suggestedPublicCredentialRef,
  type PublicOAuthPending,
  type PublicTokenSet,
} from "../src/security/publicOAuth";
import { __resetTokenCache } from "../src/security/etradeTokenCache";
import {
  createD1BrokerKv,
  createD1CredentialDb,
} from "../src/data/d1CredentialAdapter";
import { createFieldEncryptionService } from "../src/security/fieldEncryption";
import {
  D1LoginAliasStore,
  createD1SessionDb,
} from "../src/data/d1SessionAdapter";
import { MockD1Database } from "./mock-d1";
import type { Env } from "../src/types";

const LOGIN = "trader-5c@example.com";
const OTHER = "other-5c@example.com";
const ALIAS = "pre-rename-5c";
const INTERNAL_ID = "v1:5c0123456789abcdef";

const fx = (label: string) => `fixture-${label}-${crypto.randomUUID()}`;

function tokenSet(overrides: Partial<ETradeTokenSet> = {}): ETradeTokenSet {
  return {
    accessToken: fx("access"),
    accessTokenSecret: fx("secret"),
    storedAt: new Date().toISOString(),
    environment: "TEST",
    userLogin: LOGIN,
    ...overrides,
  };
}

/* --------------------- port-level compositions ---------------------- */

interface Composition {
  ports: TokenFamilyPorts;
  seedRaw: (bucket: string, key: string, value: string) => Promise<void>;
  rawGet: (bucket: string, key: string) => Promise<string | null>;
  rawDelete: (bucket: string, key: string) => Promise<void>;
  setAlias: (internalUserId: string, aliasLogin: string) => Promise<void>;
}

/**
 * The production composition: createTokenPorts over a fresh
 * MockD1Database. Raw access goes through the D1 broker kv
 * (the same encrypted store the ports read), so a seeded
 * storedAt / corrupt value is exactly what resolution sees;
 * the bucket argument is vestigial — broker keys are
 * self-prefixed in the one iaaa_broker_tokens table.
 * Aliases land in the D1 alias store the composition's host
 * lookup reads (login row first, then the user row).
 */
function d1Composition(): Composition {
  const env = {
    APP_ENV: "TEST",
    AGENT_DB: new MockD1Database() as unknown as D1Database,
    IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  } as unknown as Env;
  const broker = createD1BrokerKv(
    createD1CredentialDb(env.AGENT_DB as unknown as D1Database),
    createFieldEncryptionService(env),
  );
  const aliases = new D1LoginAliasStore(
    createD1SessionDb(env.AGENT_DB as unknown as D1Database),
  );
  return {
    ports: createTokenPorts(env),
    seedRaw: async (_bucket, key, value) => {
      await broker.put(key, value);
    },
    rawGet: async (_bucket, key) => broker.get(key),
    rawDelete: async (_bucket, key) => {
      await broker.delete(key);
    },
    setAlias: async (internalUserId, aliasLogin) => {
      const nowMs = Date.now();
      await aliases.record({
        aliasKey: `iaaa-alias:login:${aliasLogin}`,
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
    },
  };
}

function memoryComposition(): Composition {
  const adapter = new InMemoryTokenFamilyAdapter();
  return {
    ports: adapter,
    seedRaw: async (bucket, key, value) => adapter.seedRaw(bucket, key, value),
    rawGet: async (bucket, key) => adapter.rawValue(bucket, key),
    rawDelete: async (bucket, key) => adapter.deleteRaw(bucket, key),
    setAlias: async (id, alias) => adapter.setAlias(id, alias),
  };
}

const compositions: Array<[string, () => Composition]> = [
  ["D1 adapter over iaaa_broker_tokens", d1Composition],
  ["in-memory adapter", memoryComposition],
];

describe.each(compositions)(
  "token family conformance — %s",
  (_name, makeComposition) => {
    beforeEach(() => {
      __resetTokenCache();
    });
    afterEach(() => {
      __resetTokenCache();
    });

    it("declares legacyFallback: false (KV is not part of the store)", () => {
      expect(makeComposition().ports.legacyFallback).toBe(false);
    });

    it("storeAccessTokens writes ONLY the environment-scoped key, in the stored shape", async () => {
      const c = makeComposition();
      await c.ports.etrade.storeAccessTokens(LOGIN, fx("a"), fx("s"), {
        overrideEnv: "TEST",
      });
      const raw = await c.rawGet("etrade", `etrade:token:TEST:${LOGIN}`);
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw!) as ETradeTokenSet;
      expect(parsed.userLogin).toBe(LOGIN);
      expect(parsed.environment).toBe("TEST");
      expect(typeof parsed.storedAt).toBe("string");
      // No unscoped write (the #329 P3 rule).
      expect(await c.rawGet("etrade", `etrade:token:${LOGIN}`)).toBeNull();
    });

    it("identity store dual-writes the internal-id scoped key", async () => {
      const c = makeComposition();
      await c.ports.etrade.storeAccessTokens(LOGIN, fx("a"), fx("s"), {
        overrideEnv: "TEST",
        identity: { internalUserId: INTERNAL_ID },
      });
      expect(await c.rawGet("etrade", `etrade:token:TEST:${LOGIN}`)).not.toBeNull();
      expect(await c.rawGet("etrade", `etrade:token:TEST:${INTERNAL_ID}`)).not.toBeNull();
    });

    it("resolution order: internal-id → alias → login (scoped), corrupt candidates skipped", async () => {
      const c = makeComposition();
      await c.setAlias(INTERNAL_ID, ALIAS);
      const loginTok = tokenSet({ accessToken: fx("login") });
      const aliasTok = tokenSet({ accessToken: fx("alias"), userLogin: ALIAS });
      const internalTok = tokenSet({ accessToken: fx("internal") });
      await c.seedRaw("etrade", `etrade:token:TEST:${LOGIN}`, JSON.stringify(loginTok));
      await c.seedRaw("etrade", `etrade:token:TEST:${ALIAS}`, JSON.stringify(aliasTok));
      await c.seedRaw("etrade", `etrade:token:TEST:${INTERNAL_ID}`, JSON.stringify(internalTok));

      const opts = { overrideEnv: "TEST", identity: { internalUserId: INTERNAL_ID } };
      const first = await c.ports.etrade.resolveTokenSet(LOGIN, opts);
      expect(first?.tokens.accessToken).toBe(internalTok.accessToken);
      expect(first?.key).toBe(`etrade:token:TEST:${INTERNAL_ID}`);

      await c.rawDelete("etrade", `etrade:token:TEST:${INTERNAL_ID}`);
      const second = await c.ports.etrade.resolveTokenSet(LOGIN, opts);
      expect(second?.tokens.accessToken).toBe(aliasTok.accessToken);
      expect(second?.key).toBe(`etrade:token:TEST:${ALIAS}`);

      // A corrupt candidate never blocks the healthy fallback.
      await c.seedRaw("etrade", `etrade:token:TEST:${ALIAS}`, "{corrupt");
      const third = await c.ports.etrade.resolveTokenSet(LOGIN, opts);
      expect(third?.tokens.accessToken).toBe(loginTok.accessToken);
      expect(third?.key).toBe(`etrade:token:TEST:${LOGIN}`);
    });

    it("request-token secret: scoped + unscoped write, candidate read incl. alias fallback", async () => {
      const c = makeComposition();
      await c.ports.etrade.storeRequestTokenSecret(LOGIN, fx("rt"), fx("rs"), {
        overrideEnv: "TEST",
      });
      expect(await c.rawGet("etrade", `etrade:req_token:TEST:${LOGIN}`)).not.toBeNull();
      expect(await c.rawGet("etrade", `etrade:req_token:${LOGIN}`)).not.toBeNull();
      const read = await c.ports.etrade.getRequestTokenSecret(LOGIN, {
        overrideEnv: "TEST",
      });
      expect(read?.requestToken).toBeTruthy();

      // Secret stored only under the alias login resolves via identity.
      await c.setAlias(INTERNAL_ID, ALIAS);
      await c.ports.etrade.storeRequestTokenSecret(ALIAS, fx("rt2"), fx("rs2"), {
        overrideEnv: "TEST",
      });
      const viaAlias = await c.ports.etrade.getRequestTokenSecret(LOGIN, {
        overrideEnv: "TEST",
        identity: { internalUserId: INTERNAL_ID },
      });
      expect(viaAlias?.requestToken).toBeTruthy();
    });

    it("revokeStoredTokens deletes the full enumerated set and nothing else", async () => {
      const c = makeComposition();
      await c.setAlias(INTERNAL_ID, ALIAS);
      const logins = [LOGIN, LOGIN.toLowerCase(), LOGIN.toUpperCase(), INTERNAL_ID, ALIAS];
      const keys: string[] = [];
      for (const l of logins) {
        keys.push(
          `etrade:token:PROD:${l}`,
          `etrade:token:TEST:${l}`,
          `etrade:req_token:PROD:${l}`,
          `etrade:req_token:TEST:${l}`,
          `etrade:token:${l}`,
          `etrade:req_token:${l}`,
        );
      }
      for (const k of keys) await c.seedRaw("etrade", k, JSON.stringify(tokenSet()));
      const otherKey = `etrade:token:TEST:${OTHER}`;
      await c.seedRaw("etrade", otherKey, JSON.stringify(tokenSet({ userLogin: OTHER })));

      await c.ports.etrade.revokeStoredTokens(LOGIN, {
        identity: { internalUserId: INTERNAL_ID },
      });
      for (const k of keys) expect(await c.rawGet("etrade", k)).toBeNull();
      expect(await c.rawGet("etrade", otherKey)).not.toBeNull();
    });

    it("getValidTokens: identity-aware reads bypass the isolate cache", async () => {
      const c = makeComposition();
      const set = tokenSet();
      await c.seedRaw("etrade", `etrade:token:TEST:${LOGIN}`, JSON.stringify(set));
      const first = await c.ports.etrade.getValidTokens(LOGIN, { overrideEnv: "TEST" });
      expect(first?.accessToken).toBe(set.accessToken);
      // Delete behind the cache's back: the identity-less read is
      // still served the cached verdict, the identity-aware read
      // sees the store truth (#2386).
      await c.rawDelete("etrade", `etrade:token:TEST:${LOGIN}`);
      const cached = await c.ports.etrade.getValidTokens(LOGIN, { overrideEnv: "TEST" });
      expect(cached?.accessToken).toBe(set.accessToken);
      const fresh = await c.ports.etrade.getValidTokens(LOGIN, {
        overrideEnv: "TEST",
        identity: { internalUserId: INTERNAL_ID },
      });
      expect(fresh).toBeNull();
    });

    it("getValidTokens: the unscoped-environment guard applies only to unscoped hits", async () => {
      const c = makeComposition();
      const prodSet = tokenSet({ environment: "PROD" });
      await c.seedRaw("etrade", `etrade:token:${LOGIN}`, JSON.stringify(prodSet));
      // Resolved environment is TEST; the only copy is an unscoped
      // PROD token — it must not count.
      expect(
        await c.ports.etrade.getValidTokens(LOGIN, { overrideEnv: "TEST" }),
      ).toBeNull();

      const testSet = tokenSet({ environment: "TEST", accessToken: fx("t") });
      await c.seedRaw("etrade", `etrade:token:${OTHER}`, JSON.stringify(testSet));
      expect(
        (await c.ports.etrade.getValidTokens(OTHER, { overrideEnv: "TEST" }))
          ?.accessToken,
      ).toBe(testSet.accessToken);
    });

    it("getValidTokens: an expired read revokes the full set, invalidates cache, returns null (§3.2)", async () => {
      const c = makeComposition();
      await c.setAlias(INTERNAL_ID, ALIAS);
      const expired = tokenSet({
        storedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
      });
      const keys = [
        `etrade:token:TEST:${LOGIN}`,
        `etrade:token:PROD:${LOGIN}`,
        `etrade:token:${LOGIN}`,
        `etrade:req_token:TEST:${LOGIN}`,
        `etrade:token:TEST:${INTERNAL_ID}`,
        `etrade:token:TEST:${ALIAS}`,
      ];
      for (const k of keys) await c.seedRaw("etrade", k, JSON.stringify(expired));
      const otherKey = `etrade:token:TEST:${OTHER}`;
      await c.seedRaw("etrade", otherKey, JSON.stringify(tokenSet({ userLogin: OTHER })));

      const res = await c.ports.etrade.getValidTokens(LOGIN, {
        overrideEnv: "TEST",
        identity: { internalUserId: INTERNAL_ID },
      });
      expect(res).toBeNull();
      for (const k of keys) expect(await c.rawGet("etrade", k)).toBeNull();
      expect(await c.rawGet("etrade", otherKey)).not.toBeNull();
      // Cache was invalidated by the revocation: an identity-less
      // read still resolves to null, never a resurrected verdict.
      expect(
        await c.ports.etrade.getValidTokens(LOGIN, { overrideEnv: "TEST" }),
      ).toBeNull();
    });

    it("getValidTokens: the midnight-ET boundary — 23:59:59 ET serves, 00:00:00 ET revokes", async () => {
      const c = makeComposition();
      const midnightToday = getMidnightEtUtcMs(Date.now());
      const midnightTomorrow = getMidnightEtUtcMs(midnightToday + 36 * 3600 * 1000);
      const stored = tokenSet({
        storedAt: new Date(midnightToday + 12 * 3600 * 1000).toISOString(),
      });
      await c.seedRaw("etrade", `etrade:token:TEST:${LOGIN}`, JSON.stringify(stored));
      vi.useFakeTimers();
      try {
        vi.setSystemTime(midnightTomorrow - 1000);
        expect(
          (await c.ports.etrade.getValidTokens(LOGIN, { overrideEnv: "TEST" }))
            ?.accessToken,
        ).toBe(stored.accessToken);
        vi.setSystemTime(midnightTomorrow);
        // Identity-aware read (cache bypass) at the boundary.
        expect(
          await c.ports.etrade.getValidTokens(LOGIN, {
            overrideEnv: "TEST",
            identity: { internalUserId: INTERNAL_ID },
          }),
        ).toBeNull();
        expect(await c.rawGet("etrade", `etrade:token:TEST:${LOGIN}`)).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("scope presence: per-scope booleans, corrupt counts as present", async () => {
      const c = makeComposition();
      await c.ports.etrade.storeAccessTokens(LOGIN, fx("a"), fx("s"), {
        overrideEnv: "TEST",
        identity: { internalUserId: INTERNAL_ID },
      });
      await c.seedRaw("etrade", `etrade:token:${LOGIN}`, "{corrupt-but-present");
      const presence = await c.ports.etrade.getTokenScopePresence(LOGIN, {
        overrideEnv: "TEST",
        identity: { internalUserId: INTERNAL_ID },
      });
      expect(presence).toEqual({
        loginScoped: true,
        unscoped: true,
        internalId: true,
        aliasLogin: false,
      });
    });

    it("listTokenEntries lists only the requested prefix", async () => {
      const c = makeComposition();
      await c.seedRaw("etrade", `etrade:token:TEST:${LOGIN}`, JSON.stringify(tokenSet()));
      await c.seedRaw(
        "etrade",
        `etrade:token:PROD:${OTHER}`,
        JSON.stringify(tokenSet({ userLogin: OTHER, environment: "PROD" })),
      );
      await c.seedRaw("etrade", `etrade:req_token:TEST:${LOGIN}`, JSON.stringify({}));
      const entries = await c.ports.etrade.listTokenEntries("etrade:token:");
      expect(entries?.map((e) => e.key).sort()).toEqual([
        `etrade:token:PROD:${OTHER}`,
        `etrade:token:TEST:${LOGIN}`,
      ]);
    });

    it("public: token set store → get → delete round-trip; corrupt reads null", async () => {
      const c = makeComposition();
      const set: PublicTokenSet = {
        kind: "personal",
        accessToken: fx("pat"),
        storedAt: new Date().toISOString(),
        userLogin: LOGIN,
      };
      await c.ports.public.storeTokenSet(set);
      expect(await c.ports.public.getTokenSet(LOGIN)).toEqual(set);
      expect(await c.rawGet("public", publicTokenKey(LOGIN))).not.toBeNull();

      await c.seedRaw("public", publicTokenKey(OTHER), "{corrupt");
      expect(await c.ports.public.getTokenSet(OTHER)).toBeNull();
      await c.seedRaw("public", publicTokenKey(OTHER), JSON.stringify({ nope: 1 }));
      expect(await c.ports.public.getTokenSet(OTHER)).toBeNull();

      await c.ports.public.deleteTokenSet(LOGIN);
      expect(await c.ports.public.getTokenSet(LOGIN)).toBeNull();
    });

    it("public: pending-flow record round-trip", async () => {
      const c = makeComposition();
      const pending: PublicOAuthPending = {
        state: "state-5c",
        codeVerifier: fx("verifier"),
        clientId: "https://app.example/.well-known/oauth-client-id-metadata-document",
        issuer: "https://issuer.example",
        tokenEndpoint: "https://issuer.example/token",
        redirectUri: "https://app.example/auth/public/callback",
        userLogin: LOGIN,
        createdAt: 1_000,
      };
      await c.ports.public.storePending(pending);
      expect(await c.ports.public.getPending("state-5c")).toEqual(pending);
      await c.ports.public.deletePending("state-5c");
      expect(await c.ports.public.getPending("state-5c")).toBeNull();
    });

    it("public: readRefRecord reads the referenced bucket/key, null on miss", async () => {
      const c = makeComposition();
      await c.seedRaw("public", publicTokenKey(LOGIN), "{\"accessToken\":\"x\"}");
      expect(await c.ports.public.readRefRecord("public", publicTokenKey(LOGIN))).toBe(
        "{\"accessToken\":\"x\"}",
      );
      expect(await c.ports.public.readRefRecord("public", "public:token:ghost")).toBeNull();
      // A namespace outside the credential buckets is refused
      // fail-closed by the D1 composition (it names a store
      // this family does not own); the in-memory adapter has
      // no such restriction, so only the D1 run pins the throw.
      if (_name.startsWith("D1")) {
        await expect(
          c.ports.public.readRefRecord("some_other_ns", "k1"),
        ).rejects.toThrow(/cannot serve namespace/);
      }
    });
  },
);

/* ------------- composition root: flag removed (#7385) -------------- */

describe("TOKEN_PORTS_ENABLED removed — D1 composition is unconditional (#7385)", () => {
  it("composes from D1 whether the flag is absent, off, or on; unbound AGENT_DB throws", () => {
    for (const flag of [undefined, "0", "false", "true", " ON "]) {
      const env = {
        APP_ENV: "TEST",
        AGENT_DB: new MockD1Database() as unknown as D1Database,
        IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
        ...(flag ? { TOKEN_PORTS_ENABLED: flag } : {}),
      } as unknown as Env;
      expect(createTokenPorts(env).legacyFallback).toBe(false);
    }
    expect(createInMemoryTokenPorts().legacyFallback).toBe(false);
    // No fallback composition remains: an unbound AGENT_DB is a
    // configuration error, named as such.
    expect(() => createTokenPorts({} as Env)).toThrow(/AGENT_DB is not bound/);
  });

  it("claims compose from D1 via claimPortFromEnv: consume once, duplicate, release, re-consume", async () => {
    const env = {
      AGENT_DB: new MockD1Database() as unknown as D1Database,
    } as unknown as Env;
    const claims = claimPortFromEnv(env);
    expect(await claims.consume("etrade", "lock:5c", "1", 120)).toBe("consumed");
    expect(await claims.consume("etrade", "lock:5c", "1", 120)).toBe("duplicate");
    await claims.release("etrade", "lock:5c");
    expect(await claims.consume("etrade", "lock:5c", "1", 120)).toBe("consumed");
    // Unbound AGENT_DB fails closed as unavailable, never a win.
    expect(
      await claimPortFromEnv({} as Env).consume("etrade", "lock:5c", "1", 120),
    ).toBe("unavailable");
  });
});

/* --------------- epoch guard under a delayed store read -------------- */

describe("getValidTokens epoch guard (D1 composition, delayed read)", () => {
  beforeEach(() => __resetTokenCache());
  afterEach(() => __resetTokenCache());

  it("a read in flight across a revocation does not resurrect the token in cache (#1218)", async () => {
    const env = {
      APP_ENV: "TEST",
      AGENT_DB: new MockD1Database() as unknown as D1Database,
      IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    } as unknown as Env;
    const broker = createD1BrokerKv(
      createD1CredentialDb(env.AGENT_DB as unknown as D1Database),
      createFieldEncryptionService(env),
    );
    // Delay the first broker get: snapshot its value now,
    // deliver it only after release — a read in flight across
    // the revocation below.
    let release: (() => void) | null = null;
    let armed = true;
    const delayedKv: KvLike = {
      get: async (key: string) => {
        const snapshot = await broker.get(key);
        if (armed) {
          armed = false;
          return new Promise<string | null>((resolve) => {
            release = () => resolve(snapshot);
          });
        }
        return snapshot;
      },
      put: (key: string, value: string, opts?: unknown) =>
        broker.put(key, value, opts as never),
      delete: (key: string) => broker.delete(key),
    } as unknown as KvLike;
    const host: TokenFamilyHost = {
      envName: (o) => (o ? o.toUpperCase() : "TEST"),
      aliasLogin: async () => null,
    };
    const ports = createKvBackedTokenFamily({
      etradeKv: delayedKv,
      publicKv: broker,
      listEtrade: (prefix) => broker.listEntries(prefix),
      bucketKv: () => broker,
      host,
    });
    const set = tokenSet();
    await broker.put(`etrade:token:TEST:${LOGIN}`, JSON.stringify(set));

    const inFlight = ports.etrade.getValidTokens(LOGIN, { overrideEnv: "TEST" });
    // Let the read reach the delayed get, then revoke underneath it.
    await vi.waitFor(() => expect(release).not.toBeNull());
    await ports.etrade.revokeStoredTokens(LOGIN, {});
    release!();
    const landed = await inFlight;
    expect(landed?.accessToken).toBe(set.accessToken);
    // The stale landing must NOT have been cached: the next read
    // goes back to the store and finds the revocation's truth.
    expect(await broker.get(`etrade:token:TEST:${LOGIN}`)).toBeNull();
    expect(
      await ports.etrade.getValidTokens(LOGIN, { overrideEnv: "TEST" }),
    ).toBeNull();
  });
});

/* ------------- dual-run façade characterization (§9, 5c) ------------- */

// The flag was removed in #7385: both states run the one D1
// composition, and the characterization must be identical.
const flagStates: Array<[string, string | undefined]> = [
  ["flag absent (ignored)", undefined],
  ["flag set (ignored)", "true"],
];

function facadeEnv(
  flag?: string,
  // #7126 (#6803 Credentials family): both compositions read the
  // SAME D1 table now, so the cross-composition test shares one
  // D1 + one field-encryption key across its two envs (a different
  // key could not decrypt what the other composition wrote).
  // A single-env test gets a fresh kit per call.
  shared?: { d1: MockD1Database; key: string },
): Env {
  const kit = shared ?? {
    d1: new MockD1Database(),
    key: randomBytes(32).toString("base64"),
  };
  return {
    APP_ENV: "TEST",
    ET_API_KEY: "test-consumer-key",
    ET_API_SECRET: "test-consumer-secret",
    ET_BASE_URL: "https://apisb.etrade.com/v1",
    AGENT_DB: kit.d1 as unknown as D1Database,
    IAAA_FIELD_ENCRYPTION_KEY: kit.key,
    ...(flag ? { TOKEN_PORTS_ENABLED: flag } : {}),
  } as unknown as Env;
}

/**
 * #7126: broker rows live in the D1 iaaa_broker_tokens table —
 * seed one exact key through the broker kv directly (the façade
 * always stamps "now", so a custom storedAt needs the direct
 * put), and read row existence straight from the test's
 * MockD1Database (node:sqlite).
 */
async function seedBrokerKey(env: Env, key: string, value: unknown): Promise<void> {
  const broker = createD1BrokerKv(
    createD1CredentialDb(env.AGENT_DB as unknown as D1Database),
    createFieldEncryptionService(env),
  );
  await broker.put(key, typeof value === "string" ? value : JSON.stringify(value));
}

function brokerRowExists(env: Env, key: string): boolean {
  const d1 = env.AGENT_DB as unknown as MockD1Database;
  return (
    d1.sqlite.prepare("SELECT id FROM iaaa_broker_tokens WHERE id = ?").get(key) !==
    undefined
  );
}

/** #7126: alias rows land in the D1 alias store (login + user kind). */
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

describe("5c façade characterization dual-run (§9, flag removed)", () => {
  beforeEach(() => {
    __resetTokenCache();
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
    __resetTokenCache();
  });

  it.each(flagStates)(
    "%s: store → status/getValid round-trip; scoped key shape unchanged",
    async (_n, flag) => {
      const env = facadeEnv(flag);
      await storeAccessTokens(env, LOGIN, fx("a"), fx("s"));
      expect(brokerRowExists(env, `etrade:token:TEST:${LOGIN}`)).toBe(true);
      expect(brokerRowExists(env, `etrade:token:${LOGIN}`)).toBe(false);
      expect((await getValidTokens(env, LOGIN))?.accessToken).toBeTruthy();
      expect((await getETradeAuthStatus(env, LOGIN)).authenticated).toBe(true);
      expect((await getETradeAuthStatus(env, OTHER)).authenticated).toBe(false);
    },
  );

  it.each(flagStates)(
    "%s: identity + alias resolution and full revoke through the façade",
    async (_n, flag) => {
      const env = facadeEnv(flag);
      // #7126: the alias lives in the D1 alias store now.
      await recordD1Alias(env, ALIAS, INTERNAL_ID);
      await storeAccessTokens(env, ALIAS, fx("alias-tok"), fx("alias-secret"));
      const identity = { internalUserId: INTERNAL_ID };
      expect((await getValidTokens(env, LOGIN, undefined, identity))?.accessToken)
        .toBeTruthy();
      await revokeStoredTokens(env, LOGIN, undefined, identity);
      expect(await getValidTokens(env, LOGIN, undefined, identity)).toBeNull();
      expect(await getStoredTokens(env, ALIAS)).toBeNull();
    },
  );

  it.each(flagStates)(
    "%s: expired read revokes through the façade (§3.2)",
    async (_n, flag) => {
      const env = facadeEnv(flag);
      const expired = tokenSet({
        storedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
      });
      await seedBrokerKey(env, `etrade:token:TEST:${LOGIN}`, expired);
      await seedBrokerKey(env, `etrade:token:${LOGIN}`, expired);
      expect(await getValidTokens(env, LOGIN)).toBeNull();
      expect(brokerRowExists(env, `etrade:token:TEST:${LOGIN}`)).toBe(false);
      expect(brokerRowExists(env, `etrade:token:${LOGIN}`)).toBe(false);
    },
  );

  it("a token stored with the flag absent reads identically with it set, and vice versa", async () => {
    // #7126: one shared D1 + key across the two compositions —
    // both read the same D1 table now.
    const kit = { d1: new MockD1Database(), key: randomBytes(32).toString("base64") };
    const offEnv = facadeEnv(undefined, kit);
    const onEnv = facadeEnv("true", kit);
    await storeAccessTokens(offEnv, LOGIN, fx("cross"), fx("cross-secret"));
    const viaOn = await getValidTokens(onEnv, LOGIN);
    expect(viaOn?.userLogin).toBe(LOGIN);

    await revokeStoredTokens(onEnv, LOGIN);
    expect(await getValidTokens(offEnv, LOGIN)).toBeNull();

    const cross2 = fx("cross2");
    await storeAccessTokens(onEnv, LOGIN, cross2, fx("cross2-secret"));
    expect((await getValidTokens(offEnv, LOGIN))?.accessToken).toBe(cross2);
    expect(await getStoredTokens(offEnv, LOGIN)).not.toBeNull();
  });

  it.each(flagStates)(
    "%s: renewal window — 23:59:59 ET renews, 00:00:00 ET is TOKEN_EXPIRED (§3.3)",
    async (_n, flag) => {
      const midnightToday = getMidnightEtUtcMs(Date.now());
      const midnightTomorrow = getMidnightEtUtcMs(midnightToday + 36 * 3600 * 1000);
      const storedMs = midnightToday + 12 * 3600 * 1000; // today 12:00 ET

      // 23:59:59 ET: still the stored day — renewal proceeds.
      {
          const env = facadeEnv(flag);
        await seedBrokerKey(
          env,
          `etrade:token:TEST:${LOGIN}`,
          tokenSet({ storedAt: new Date(storedMs).toISOString() }),
        );
        const fetchSpy = vi
          .spyOn(globalThis, "fetch")
          .mockResolvedValue(
            new Response(
              "oauth_token=renewed-fixture&oauth_token_secret=renewed-secret-fixture",
              { status: 200 },
            ),
          );
        vi.useFakeTimers();
        vi.setSystemTime(midnightTomorrow - 1000);
        const renewed = await renewETradeAccessToken(env, LOGIN);
        vi.useRealTimers();
        expect(renewed).not.toBeNull();
        expect(fetchSpy).toHaveBeenCalled();
        fetchSpy.mockRestore();
      }

      // 00:00:00 ET next day: expired — no upstream call, no renewal,
      // and the expired set is revoked by the attempt.
      {
          const env = facadeEnv(flag);
        await seedBrokerKey(
          env,
          `etrade:token:TEST:${LOGIN}`,
          tokenSet({ storedAt: new Date(storedMs).toISOString() }),
        );
        const fetchSpy = vi.spyOn(globalThis, "fetch");
        vi.useFakeTimers();
        vi.setSystemTime(midnightTomorrow);
        const renewed = await renewETradeAccessToken(env, LOGIN);
        vi.useRealTimers();
        expect(renewed).toBeNull();
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(brokerRowExists(env, `etrade:token:TEST:${LOGIN}`)).toBe(false);
        fetchSpy.mockRestore();
      }
    },
  );

  it.each(flagStates)(
    "%s: bulk renewal lists via the token prefix and skips expired entries",
    async (_n, flag) => {
      const env = facadeEnv(flag);
      await seedBrokerKey(env, `etrade:token:TEST:${LOGIN}`, tokenSet());
      await seedBrokerKey(
        env,
        `etrade:token:TEST:${OTHER}`,
        tokenSet({
          userLogin: OTHER,
          storedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
        }),
      );
      await seedBrokerKey(env, `etrade:req_token:TEST:${LOGIN}`, { requestToken: "r" });
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(
          new Response(
            "oauth_token=renewed-fixture&oauth_token_secret=renewed-secret-fixture",
            { status: 200 },
          ),
        );
      const result = await renewAllStoredETradeTokens(env);
      expect(result).toEqual({ renewed: 1, skipped: 1, failed: 0 });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      fetchSpy.mockRestore();
    },
  );

  it.each(flagStates)(
    "%s: Public PAT verify-before-store — an unverifiable token is never stored",
    async (_n, flag) => {
      const env = facadeEnv(flag);
      const badFetch = vi
        .fn()
        .mockResolvedValue(new Response("nope", { status: 500 })) as never;
      await expect(
        connectPublicPersonalToken(env, LOGIN, fx("pat"), badFetch),
      ).rejects.toThrow();
      expect(await getStoredPublicTokens(env, LOGIN)).toBeNull();

      const goodFetch = vi.fn().mockResolvedValue(
        Response.json({
          jsonrpc: "2.0",
          id: 1,
          result: { tools: [{ name: "get_quote" }] },
        }),
      ) as never;
      const connected = await connectPublicPersonalToken(env, LOGIN, fx("pat"), goodFetch);
      expect(connected.toolCount).toBe(1);
      const stored = await getStoredPublicTokens(env, LOGIN);
      expect(stored?.kind).toBe("personal");
      // #4035: verification is evidence, not a boolean.
      expect(stored?.verifiedTools).toEqual(["get_quote"]);
      expect(typeof stored?.verifiedAt).toBe("string");
      const status = await getPublicConnectionStatus(env, LOGIN);
      expect(status.connected).toBe(true);
      expect(status.verifiedAt).toBe(stored?.verifiedAt);
      expect(status.toolCount).toBe(1);
      expect(status.tools).toEqual(["get_quote"]);
    },
  );

  it.each(flagStates)(
    "%s: Public façade round-trip + credential-ref resolution with named errors",
    async (_n, flag) => {
      const env = facadeEnv(flag);
      await storePublicPersonalToken(env, LOGIN, fx("pat"));
      expect((await getStoredPublicTokens(env, LOGIN))?.kind).toBe("personal");

      const ok = await resolvePublicCredentialRef(
        env,
        LOGIN,
        suggestedPublicCredentialRef(LOGIN),
      );
      expect(ok.ok).toBe(true);

      const noRef = await resolvePublicCredentialRef(env, LOGIN, null);
      expect(noRef.ok).toBe(false);
      if (!noRef.ok) expect(noRef.error).toContain("no credential reference");

      const incomplete = await resolvePublicCredentialRef(env, LOGIN, "sessionstore:public");
      expect(incomplete.ok).toBe(false);
      if (!incomplete.ok) expect(incomplete.error).toContain("not a complete sessionstore reference");

      const ghost = await resolvePublicCredentialRef(
        env,
        LOGIN,
        "sessionstore:public:public:token:ghost",
      );
      expect(ghost.ok).toBe(false);
      if (!ghost.ok) expect(ghost.error).toContain("no Public token is stored");

      await seedBrokerKey(env, "public:token:broken", "{not a token set");
      const broken = await resolvePublicCredentialRef(
        env,
        LOGIN,
        "sessionstore:public:public:token:broken",
      );
      expect(broken.ok).toBe(false);
      if (!broken.ok) expect(broken.error).toContain("is not a Public token set");

      await revokeStoredPublicTokens(env, LOGIN);
      expect(await getStoredPublicTokens(env, LOGIN)).toBeNull();
    },
  );

  it.each(flagStates)("%s: Public pending record reads through the façade", async (_n, flag) => {
    const env = facadeEnv(flag);
    const pending: PublicOAuthPending = {
      state: "state-5c-facade",
      codeVerifier: fx("verifier"),
      clientId: "https://app.example/.well-known/oauth-client-id-metadata-document",
      issuer: "https://issuer.example",
      tokenEndpoint: "https://issuer.example/token",
      redirectUri: "https://app.example/auth/public/callback",
      userLogin: LOGIN,
      createdAt: 1_000,
    };
    await seedBrokerKey(env, "public:oauth_pending:state-5c-facade", pending);
    expect(await getPublicOAuthPending(env, "state-5c-facade")).toEqual(pending);
    expect(await getPublicOAuthPending(env, "missing")).toBeNull();
  });
});

/* ---------------- midnight-ET predicate boundary pins ---------------- */

describe("midnight-ET window predicate (caller-supplied clock seam)", () => {
  it("23:59:59 ET on the stored day is not expired; 00:00:00 ET next day is", () => {
    const midnightToday = getMidnightEtUtcMs(Date.now());
    const midnightTomorrow = getMidnightEtUtcMs(midnightToday + 36 * 3600 * 1000);
    const storedIso = new Date(midnightToday + 12 * 3600 * 1000).toISOString();
    expect(isTokenExpiredEt(storedIso, midnightTomorrow - 1000)).toBe(false);
    expect(isTokenExpiredEt(storedIso, midnightTomorrow)).toBe(true);
  });
});
