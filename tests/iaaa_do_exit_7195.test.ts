// @vitest-environment node
/**
 * Issue #7195 (#6803 DO-exit slice) — the last sessionStore-served
 * security state moves to D1: the identity alias lookup by login,
 * the user email destination store, the delegations-handler
 * membership store, and the atomic claim store (the renewal
 * single-flight claim, proven to serialize on D1).
 *
 * TDD Red: this suite names the D1 contract before the
 * implementation exists. It runs against an in-memory SQLite
 * double (the shared tests/mock-d1.ts MockD1Database) through
 * the repo's D1 adapter pattern (createDrizzleD1Db +
 * applyMigrations + a versioned migration constant) — except
 * the concurrency proof, which runs against a FILE-backed
 * SQLite database with one connection per claimant, because a
 * single shared in-memory connection cannot faithfully simulate
 * two concurrent D1 transactions (a second BEGIN on the same
 * connection is not a second transaction).
 *
 * Contract under test:
 *  - Migration 0113 creates iaaa_claims and
 *    iaaa_user_email_destinations and the Drizzle schema
 *    mapping agrees with its DDL (drift pin: if they drift,
 *    the migration wins and this test is the alarm).
 *  - Claim round-trip: consume → duplicate → release →
 *    consume again; getClaim reads the winner's value.
 *  - Expiry: a TTL'd claim is consumable again after it expires.
 *  - CONCURRENCY PROOF: N concurrent consumes for one key,
 *    each on its own file-backed connection, yield exactly one
 *    "consumed" and N-1 "duplicate" — D1's batch() serializes
 *    the claim (the #7126 "D1 has no atomic CAS" note was about
 *    a native CAS primitive, not about batch atomicity).
 *  - The same-value trap: two claimants passing the SAME value
 *    (the renewal lock's constant "1") still yield exactly one
 *    winner — the outcome is the INSERT's change count, never
 *    a re-read of the row's value.
 *  - Email destination round-trip over D1: set → get → clear.
 *  - Alias lookup over D1: a recorded login alias resolves to
 *    the internal user id; an unknown login resolves to null.
 *  - Fail-closed unbound AGENT_DB: createBucketPorts with no
 *    AGENT_DB yields a ClaimPort whose consume is "unavailable"
 *    (never a win, never a duplicate), and the email
 *    destination store throws (a configuration error, never a
 *    DO fallback).
 */
import { describe, expect, it, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getTableColumns } from "drizzle-orm";
import {
  createD1ClaimDb,
  createD1ClaimPort,
  ensureIaaaClaimsSchema,
} from "../src/data/d1ClaimAdapter";
import {
  createD1UserEmailDestinationDb,
  createD1UserEmailDestinationKv,
  ensureIaaaUserEmailDestinationsSchema,
} from "../src/data/d1UserEmailDestinationAdapter";
import {
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";
import {
  iaaaClaims,
  iaaaIdentityAliases,
  iaaaUserEmailDestinations,
} from "../src/data/drizzleSchema";
import { createD1SessionDb, createD1SessionFamilyPorts } from "../src/data/d1SessionAdapter";
import { createD1AliasKv } from "../src/security/d1AliasKv";
import { lookupInternalUserIdByLogin } from "../src/security/iaaaMigration";
import {
  createBucketPorts,
  d1ClaimPortFromEnv,
} from "../src/data/createBucketPorts";
import {
  userEmailDestinationStore,
} from "../src/services/userEmailDestination";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { TEST_TIMEOUTS } from "../config/timeouts";

const LOGIN = "do-exit-user-7195";
const USER_ID = `v1:${"c".repeat(64)}`;
const T0 = Date.parse("2026-12-05T12:00:00.000Z");

/** A D1Database stand-in over a FILE-backed SQLite database. */
class FileD1Database {
  readonly sqlite: DatabaseSync;
  constructor(filePath: string) {
    this.sqlite = new DatabaseSync(filePath);
    // Contending writers wait briefly for the lock (500ms) instead
    // of failing immediately — the faithful shape of D1 serializing
    // concurrent batches server-side. The timeout is short on
    // purpose: a longer wait lets one slow holder stall every
    // contender for the full timeout, while the adapter's busy
    // retry (short backoff) is the backstop, not the mechanism.
    this.sqlite.exec("PRAGMA busy_timeout = 500");
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: {
                changes: info.changes,
                last_row_id: info.lastInsertRowid,
              },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
  }
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
  close(): void {
    this.sqlite.close();
  }
}

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

async function freshClaimPort() {
  const d1 = new MockD1Database();
  const db = createD1ClaimDb(d1 as unknown as D1Database);
  const port = createD1ClaimPort(db);
  await ensureIaaaClaimsSchema(db);
  return { d1, db, port };
}

describe("DO-exit slice on D1 (#7195)", () => {
  it("migration 0113 creates iaaa_claims + iaaa_user_email_destinations and the Drizzle schema agrees with its DDL", async () => {
    const { db } = await freshClaimPort();
    expect(Object.keys(getTableColumns(iaaaClaims)).sort()).toEqual([
      "bucket",
      "expiresAtMs",
      "key",
      "value",
    ]);
    expect(
      Object.keys(getTableColumns(iaaaUserEmailDestinations)).sort(),
    ).toEqual(["email", "updatedAtMs", "updatedBy", "userLogin"]);
    // The migration constant is registered and applies cleanly twice.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("claim round-trip: consume → duplicate → release → consume again; getClaim reads the winner's value", async () => {
    const { port } = await freshClaimPort();
    await expect(
      port.consume("payments", "tx-1", "owner-a"),
    ).resolves.toBe("consumed");
    await expect(
      port.consume("payments", "tx-1", "owner-b"),
    ).resolves.toBe("duplicate");
    await expect(port.getClaim("payments", "tx-1")).resolves.toBe("owner-a");
    await port.release("payments", "tx-1");
    await expect(port.getClaim("payments", "tx-1")).resolves.toBeNull();
    await expect(
      port.consume("payments", "tx-1", "owner-b"),
    ).resolves.toBe("consumed");
    await expect(port.getClaim("payments", "tx-1")).resolves.toBe("owner-b");
  });

  it("expiry: a TTL'd claim is consumable again after it expires", async () => {
    const { port } = await freshClaimPort();
    await expect(
      port.consume("etrade", "lock-1", "1", 1),
    ).resolves.toBe("consumed");
    await expect(port.consume("etrade", "lock-1", "1", 1)).resolves.toBe(
      "duplicate",
    );
    await new Promise((r) => setTimeout(r, 1100));
    await expect(
      port.consume("etrade", "lock-1", "1", 1),
    ).resolves.toBe("consumed");
  });

  it("CONCURRENCY PROOF: N concurrent consumes on separate file-backed connections yield exactly one winner", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iaaa-do-exit-7195-"));
    tempDirs.push(dir);
    const filePath = join(dir, "claims.db");
    // One setup connection applies the schema; the claimants'
    // ensureSchema then sees it as applied and skips.
    const setup = new FileD1Database(filePath);
    try {
      const setupDb = createD1ClaimDb(setup as unknown as D1Database);
      await applyMigrations(setupDb as unknown as MigrationDb);
    } finally {
      setup.close();
    }
    const N = 8;
    const dbs: FileD1Database[] = [];
    try {
      const ports = Array.from({ length: N }, () => {
        const d1 = new FileD1Database(filePath);
        dbs.push(d1);
        return createD1ClaimPort(
          createD1ClaimDb(d1 as unknown as D1Database),
        );
      });
      // Pre-warm each port's schema-ensure SEQUENTIALLY, so the
      // concurrent section does no DDL: the schema is already
      // applied (as in production, where migrations run at
      // deploy), and a concurrent first-time ensure would
      // contend on the schema lock. The pre-warm claims a
      // dummy key, then releases it.
      for (const p of ports) {
        await p.consume("payments", "warmup", "1");
        await p.release("payments", "warmup");
      }
      const outcomes = await Promise.all(
        ports.map((p, i) => p.consume("etrade", "renew-lock", `caller-${i}`, 120)),
      );
      expect(outcomes.filter((o) => o === "consumed")).toHaveLength(1);
      expect(outcomes.filter((o) => o === "duplicate")).toHaveLength(N - 1);
      expect(outcomes.filter((o) => o === "unavailable")).toHaveLength(0);
    } finally {
      for (const d1 of dbs) d1.close();
    }
  }, TEST_TIMEOUTS.iaaaDoExitConcurrencyProofMs);

  it("the same-value trap: claimants passing the SAME value still yield exactly one winner", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iaaa-do-exit-7195-"));
    tempDirs.push(dir);
    const filePath = join(dir, "claims.db");
    const setup = new FileD1Database(filePath);
    try {
      const setupDb = createD1ClaimDb(setup as unknown as D1Database);
      await applyMigrations(setupDb as unknown as MigrationDb);
    } finally {
      setup.close();
    }
    const dbs: FileD1Database[] = [];
    try {
      const ports = Array.from({ length: 4 }, () => {
        const d1 = new FileD1Database(filePath);
        dbs.push(d1);
        return createD1ClaimPort(
          createD1ClaimDb(d1 as unknown as D1Database),
        );
      });
      // Pre-warm each port's schema-ensure sequentially (see
      // the concurrency proof above — no DDL in the race).
      for (const p of ports) {
        await p.consume("payments", "warmup", "1");
        await p.release("payments", "warmup");
      }
      // The renewal lock's value is the constant "1" for every
      // claimant — a re-read of the row's value cannot tell the
      // winner from the loser, so the outcome must be the
      // INSERT's change count.
      const outcomes = await Promise.all(
        ports.map((p) => p.consume("etrade", "renew-lock-same", "1", 120)),
      );
      expect(outcomes.filter((o) => o === "consumed")).toHaveLength(1);
      expect(outcomes.filter((o) => o === "duplicate")).toHaveLength(3);
    } finally {
      for (const d1 of dbs) d1.close();
    }
  }, TEST_TIMEOUTS.iaaaDoExitSameValueTrapMs);

  it("email destination round-trip over D1: set → get → clear", async () => {
    const d1 = new MockD1Database();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const db = createD1UserEmailDestinationDb(d1 as unknown as D1Database);
    await ensureIaaaUserEmailDestinationsSchema(db);
    const store = userEmailDestinationStore(env);
    await expect(store.get(LOGIN)).resolves.toBeNull();
    const record = await store.set(LOGIN, "owner@example.com", "test-7195");
    expect(record.email).toBe("owner@example.com");
    await expect(store.get(LOGIN)).resolves.toBe("owner@example.com");
    await store.clear(LOGIN);
    await expect(store.get(LOGIN)).resolves.toBeNull();
    // The KvLike behind the store round-trips the prefixed key.
    const kv = createD1UserEmailDestinationKv(db);
    await kv.put(`user-email-destination:${LOGIN}`, JSON.stringify({
      email: "kv@example.com",
      updatedAt: new Date().toISOString(),
      updatedBy: "test-7195",
    }));
    await expect(store.get(LOGIN)).resolves.toBe("kv@example.com");
  });

  it("alias lookup over D1: a recorded login alias resolves; an unknown login is null", async () => {
    const d1 = new MockD1Database();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const sessionDb = createD1SessionFamilyPorts(env);
    // The alias table lives under migration 0096 (Sessions family).
    const sessionDrizzle = createD1SessionDb(d1 as unknown as D1Database);
    await applyMigrations(sessionDrizzle as unknown as MigrationDb);
    await sessionDrizzle.insert(iaaaIdentityAliases).values({
      aliasKey: `iaaa-alias:login:${LOGIN}`,
      internalUserId: USER_ID,
      kind: "login",
      createdAtMs: T0,
    });
    const kv = createD1AliasKv(sessionDb.aliases);
    await expect(lookupInternalUserIdByLogin(kv, LOGIN)).resolves.toBe(
      USER_ID,
    );
    await expect(
      lookupInternalUserIdByLogin(kv, "nobody-7195"),
    ).resolves.toBeNull();
  });

  it("fail-closed unbound AGENT_DB: the ClaimPort is unavailable (never a win, never a duplicate)", async () => {
    const env = {} as Env;
    expect(d1ClaimPortFromEnv(env)).toBeNull();
    const ports = createBucketPorts(env);
    await expect(
      ports.claims.consume("payments", "tx-unbound", "v"),
    ).resolves.toBe("unavailable");
    await expect(ports.claims.release("payments", "tx-unbound")).resolves.toBeUndefined();
    expect(() => userEmailDestinationStore(env)).toThrow(/AGENT_DB is not bound/);
  });
});
