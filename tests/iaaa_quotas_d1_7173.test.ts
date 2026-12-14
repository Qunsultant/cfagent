// @vitest-environment node
/**
 * Issue #7173 (#6803 Quotas family) — the consolidated
 * per-user quota counter on D1 (`iaaa_user_quotas`), the
 * one consolidated quota adapter, and the retirement of the
 * DO-backed sync quota path.
 *
 * TDD Red: this suite names the D1 contract before the
 * implementation exists. It runs against an in-memory SQLite
 * double (the shared tests/mock-d1.ts MockD1Database) through
 * the repo's D1 adapter pattern (createDrizzleD1Db +
 * applyMigrations + a versioned migration constant).
 *
 * Contract under test:
 *  - Migration 0108 creates iaaa_user_quotas and the Drizzle
 *    schema mapping agrees with its DDL (drift pin: if they
 *    drift, the migration wins and this test is the alarm).
 *  - Consolidated counter store: recordUsage → readUsage →
 *    setLimit (preserves used) → listUsage round-trip.
 *  - D1 quota round-trip through the consolidated port:
 *    probe → charge → probe shows the usage, and the
 *    consolidated counter row shows the same usage (the
 *    derived projection), with the tier limit and the
 *    window bounds.
 *  - Idempotent re-charge: the same run id charges once.
 *  - Limit enforcement: a charge at the limit refuses
 *    (charged:false) and the usage stays at the limit.
 *  - Overrides: grantOverride → probe lists it, and
 *    listOverrides returns it.
 *  - A login alias is not itself the tenant-user master row:
 *    the adapter reconciles that master from the existing stable
 *    identity before charging, retaining the ledger FK. Without
 *    either source, the gate fails closed before writing a charge.
 *  - Fail-closed unbound AGENT_DB: chargePremiumQuota with
 *    no AGENT_DB returns QUOTA_UNAVAILABLE (never an
 *    unenforced proceed), and the async gate maps a
 *    throwing port to QUOTA_UNAVAILABLE.
 *  - Per-user session cap (10) is a derived count over the
 *    session entries, not a counter table: enforceSessionCap
 *    over ten active entries evicts the oldest.
 */
import { describe, expect, it } from "vitest";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import {
  createD1QuotaDb,
  createD1QuotaPort,
  D1QuotaStore,
  ensureIaaaQuotasSchema,
  quotaWindowId,
} from "../src/data/d1QuotaAdapter";
import {
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";
import {
  iaaaIdentityAliases,
  iaaaUserQuotas,
  users,
} from "../src/data/drizzleSchema";
import { quotaWindowBounds } from "@supra/sec/throttle/userRequestQuota";
import { deriveInternalUserId } from "@supra/sec/identity/identityBinding";
import {
  chargePremiumQuota,
  premiumQuotaGateAsync,
} from "../src/services/premiumQuota";
import { DEFAULT_MAX_CONCURRENT_SESSIONS_PER_USER, enforceSessionCap } from "@supra/sec/sessions/sessionCap";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

const TENANT = "primary";
const LOGIN = "quota-user-7173";
const USER_ID = `v1:${"b".repeat(64)}`;
const T0 = Date.parse("2026-12-04T12:00:00.000Z");
const WINDOW_KIND = "daily" as const;
const WINDOW_KEY = "D:2026-12-04";
const WINDOW = quotaWindowId(TENANT, WINDOW_KIND, WINDOW_KEY);

async function freshDb() {
  const d1 = new MockD1Database();
  const db = createD1QuotaDb(d1 as unknown as D1Database);
  // The alias table lives under migration 0096 (Sessions
  // family) — production D1 already has it; the fresh test
  // D1 applies it so the login→user resolution exists.
  await applyMigrations(db as unknown as MigrationDb);
  await ensureIaaaQuotasSchema(db);
  return { d1, db };
}

async function freshPort() {
  const { d1, db } = await freshDb();
  const port = createD1QuotaPort(d1 as unknown as D1Database);
  await port.ensureSchema();
  return { d1, db, port };
}

/** Record the login→user alias the login flow would have written. */
async function recordAlias(db: ReturnType<typeof createD1QuotaDb>) {
  await db.insert(iaaaIdentityAliases).values({
    aliasKey: `iaaa-alias:login:${LOGIN}`,
    internalUserId: USER_ID,
    kind: "login",
    createdAtMs: T0,
  });
}

function chargeInput(runId: string, limit: number, nowMs = T0) {
  return {
    tenantId: TENANT,
    userLogin: LOGIN,
    windowKind: WINDOW_KIND,
    windowKey: WINDOW_KEY,
    kind: "screen",
    runId,
    nowMs,
    limit,
  };
}

/** One session record as the store holds it (cf. #2836 parsing). */
function sessionRecord(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    githubLogin: "octocat",
    githubName: "Octo Cat",
    createdAt: 1_000_000,
    firstCreatedAt: 1_000_000,
    lastActivityMs: 1_000_000,
    internalUserId: "user-1",
    ...overrides,
  });
}

describe("quotas family on D1 (#7173)", () => {
  it("migration 0108 creates iaaa_user_quotas and the Drizzle schema agrees with its DDL", async () => {
    const { db } = await freshDb();
    await ensureIaaaQuotasSchema(db);
    expect(Object.keys(getTableColumns(iaaaUserQuotas)).sort()).toEqual([
      "internalUserId",
      "limit",
      "used",
      "window",
      "windowEndMs",
      "windowStartMs",
    ]);
    // The migration constant is registered and applies cleanly twice.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("consolidated counter store: record → read → setLimit (preserves used) → list", async () => {
    const { db } = await freshDb();
    const store = new D1QuotaStore(db);
    const bounds = quotaWindowBounds(WINDOW_KIND, T0);
    expect(await store.readUsage({ internalUserId: USER_ID, window: WINDOW })).toBeNull();

    const recorded = await store.recordUsage({
      internalUserId: USER_ID,
      window: WINDOW,
      used: 3,
      limit: 10,
      windowStartMs: bounds.startMs,
      windowEndMs: bounds.endMs,
    });
    expect(recorded).toEqual({
      internalUserId: USER_ID,
      window: WINDOW,
      used: 3,
      limit: 10,
      windowStartMs: bounds.startMs,
      windowEndMs: bounds.endMs,
    });
    expect(await store.readUsage({ internalUserId: USER_ID, window: WINDOW })).toEqual(recorded);

    // A limit change preserves the recorded usage.
    const limited = await store.setLimit({
      internalUserId: USER_ID,
      window: WINDOW,
      limit: 70,
      windowStartMs: bounds.startMs,
      windowEndMs: bounds.endMs,
    });
    expect(limited.used).toBe(3);
    expect(limited.limit).toBe(70);

    const listed = await store.listUsage({ internalUserId: USER_ID });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toEqual(limited);
    expect(await store.listUsage({ internalUserId: "v1:nobody" })).toEqual([]);
  });

  it("D1 quota round-trip: probe → charge → usage visible in the probe and in the consolidated counter", async () => {
    const { db, port } = await freshPort();
    await recordAlias(db);
    const bounds = quotaWindowBounds(WINDOW_KIND, T0);

    const before = await port.probe({
      tenantId: TENANT,
      userLogin: LOGIN,
      windowKind: WINDOW_KIND,
      windowKey: WINDOW_KEY,
      nowMs: T0,
    });
    expect(before.usage).toBe(0);
    expect(before.overrides).toEqual([]);
    expect(before.alreadyCounted).toBe(false);

    const charged = await port.chargeWindowIfBelowLimit(chargeInput("run-1", 10));
    expect(charged).toEqual({ usage: 1, charged: true });

    const after = await port.probe({
      tenantId: TENANT,
      userLogin: LOGIN,
      windowKind: WINDOW_KIND,
      windowKey: WINDOW_KEY,
      runId: "run-1",
      nowMs: T0,
    });
    expect(after.usage).toBe(1);
    expect(after.alreadyCounted).toBe(true);

    // The consolidated counter is the derived projection of
    // the same charge: same usage, the tier limit, the
    // window bounds.
    const counter = await port.readConsolidatedUsage({
      internalUserId: USER_ID,
      window: WINDOW,
    });
    expect(counter).toEqual({
      internalUserId: USER_ID,
      window: WINDOW,
      used: 1,
      limit: 10,
      windowStartMs: bounds.startMs,
      windowEndMs: bounds.endMs,
    });
  });

  it("idempotent re-charge: the same run id charges once", async () => {
    const { db, port } = await freshPort();
    await recordAlias(db);
    expect(await port.chargeWindowIfBelowLimit(chargeInput("run-1", 10))).toEqual({
      usage: 1,
      charged: true,
    });
    expect(await port.chargeWindowIfBelowLimit(chargeInput("run-1", 10))).toEqual({
      usage: 1,
      charged: true,
    });
    const counter = await port.readConsolidatedUsage({
      internalUserId: USER_ID,
      window: WINDOW,
    });
    expect(counter?.used).toBe(1);
  });

  it("limit enforcement: a charge at the limit refuses and the usage stays at the limit", async () => {
    const { db, port } = await freshPort();
    await recordAlias(db);
    expect(await port.chargeWindowIfBelowLimit(chargeInput("run-1", 2))).toEqual({
      usage: 1,
      charged: true,
    });
    expect(await port.chargeWindowIfBelowLimit(chargeInput("run-2", 2))).toEqual({
      usage: 2,
      charged: true,
    });
    expect(await port.chargeWindowIfBelowLimit(chargeInput("run-3", 2))).toEqual({
      usage: 2,
      charged: false,
    });
    const counter = await port.readConsolidatedUsage({
      internalUserId: USER_ID,
      window: WINDOW,
    });
    expect(counter?.used).toBe(2);
    expect(counter?.limit).toBe(2);
  });

  it("overrides: grant → probe lists it, listOverrides returns it", async () => {
    const { port } = await freshPort();
    const granted = await port.grantOverride({
      tenantId: TENANT,
      userLogin: LOGIN,
      windowKind: WINDOW_KIND,
      windowKey: WINDOW_KEY,
      extraRuns: 5,
      grantedBy: "admin-7173",
      reason: "test override",
      createdMs: T0,
      expiresMs: null,
    });
    expect(granted.extraRuns).toBe(5);
    expect(granted.grantedBy).toBe("admin-7173");
    const probe = await port.probe({
      tenantId: TENANT,
      userLogin: LOGIN,
      windowKind: WINDOW_KIND,
      windowKey: WINDOW_KEY,
      nowMs: T0,
    });
    expect(probe.overrides).toHaveLength(1);
    expect(probe.overrides[0]?.extraRuns).toBe(5);
    const listed = await port.listOverrides({ tenantId: TENANT, userLogin: LOGIN });
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(granted.id);
  });

  it("no alias and no tenant-user master: refuses before writing a charge", async () => {
    const { db, port } = await freshPort();
    await expect(
      port.chargeWindowIfBelowLimit({
        ...chargeInput("run-1", 10),
        userLogin: "never-signed-in-7173",
      }),
    ).rejects.toThrow("Quota identity is unavailable for this tenant user.");
    const probe = await port.probe({
      tenantId: TENANT,
      userLogin: "never-signed-in-7173",
      windowKind: WINDOW_KIND,
      windowKey: WINDOW_KEY,
      nowMs: T0,
    });
    expect(probe.usage).toBe(0);
  });

  it("retains the ledger FK and reconciles the missing tenant-user master from a verified alias", async () => {
    const { d1, db, port } = await freshPort();
    d1.sqlite.exec("PRAGMA foreign_keys = ON");
    await recordAlias(db);
    const foreignKeys = await db.all(
      sql.raw("PRAGMA foreign_key_list(user_request_quota_charges)"),
    );
    expect(foreignKeys).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "users",
          from: "tenant_id",
          to: "tenant_id",
        }),
        expect.objectContaining({
          table: "users",
          from: "user_login",
          to: "user_login",
        }),
      ]),
    );

    const charged = await port.chargeWindowIfBelowLimit(chargeInput("run-strict-fk", 10));
    expect(charged).toEqual({ usage: 1, charged: true });
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.tenantId, TENANT), eq(users.userLogin, LOGIN)))
      .limit(1);
    expect(user?.internalUserId).toBe(USER_ID);
  });

  it("provisions a tenant-user master from a verified payer identity with the ledger FK enforced", async () => {
    const { d1, db } = await freshDb();
    d1.sqlite.exec("PRAGMA foreign_keys = ON");
    const payer = `0x${"7".repeat(40)}`;
    const payerLogin = `x402:${payer}`;
    const internalUserId = await deriveInternalUserId("x402", payer);
    const port = createD1QuotaPort(d1 as unknown as D1Database, {
      resolveVerifiedIdentity: async (userLogin) =>
        userLogin === payerLogin ? internalUserId : null,
    });
    await port.ensureSchema();

    await expect(
      port.chargeWindowIfBelowLimit({
        ...chargeInput("run-verified-payer", 10),
        userLogin: payerLogin,
      }),
    ).resolves.toEqual({ usage: 1, charged: true });

    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.tenantId, TENANT), eq(users.userLogin, payerLogin)))
      .limit(1);
    expect(user?.internalUserId).toBe(internalUserId);
    expect(
      await db
        .select()
        .from(iaaaIdentityAliases)
        .where(eq(iaaaIdentityAliases.aliasKey, `iaaa-alias:login:${payerLogin}`)),
    ).toHaveLength(0);

    expect(() =>
      d1.sqlite
        .prepare(
          "INSERT INTO user_request_quota_charges (tenant_id, user_login, window_kind, window_key, kind, run_id, charged_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(TENANT, "orphan-user-7173", WINDOW_KIND, WINDOW_KEY, "screen", "orphan-run", T0),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("uses an existing tenant-user master when no login alias is available", async () => {
    const { db, port } = await freshPort();
    const userLogin = "existing-user-7173";
    await db.insert(users).values({
      tenantId: TENANT,
      userLogin,
      internalUserId: USER_ID,
      createdAt: new Date(T0).toISOString(),
    });

    const charged = await port.chargeWindowIfBelowLimit({
      ...chargeInput("run-existing-user", 10),
      userLogin,
    });
    expect(charged).toEqual({ usage: 1, charged: true });
    expect(
      await port.readConsolidatedUsage({
        internalUserId: USER_ID,
        window: WINDOW,
      }),
    ).toMatchObject({ used: 1 });
  });

  it("fail-closed unbound AGENT_DB: chargePremiumQuota returns QUOTA_UNAVAILABLE, never an unenforced proceed", async () => {
    const outcome = await chargePremiumQuota({
      env: {} as Env,
      userLogin: LOGIN,
      kind: "optionsScan",
      runId: "run-7173",
      nowMs: T0,
    });
    expect(outcome).toEqual({
      ok: false,
      code: "QUOTA_UNAVAILABLE",
      reason: "AGENT_DB unbound: user request quota ledger unavailable",
    });
  });

  it("fail-closed async gate: a throwing port maps to QUOTA_UNAVAILABLE", async () => {
    const outcome = await premiumQuotaGateAsync({
      port: {
        ensureSchema: async () => {
          throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
        },
        probe: async () => {
          throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
        },
        chargeWindowIfBelowLimit: async () => {
          throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
        },
        grantOverride: async () => {
          throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
        },
        listOverrides: async () => {
          throw new Error("AGENT_DB unbound: user request quota ledger unavailable");
        },
      },
      policy: { enabled: true, daily: 10, weekly: 70, monthly: 300, invalid: [] },
      tenantId: TENANT,
      userLogin: LOGIN,
      kind: "optionsScan",
      runId: "run-7173",
      nowMs: T0,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.code).toBe("QUOTA_UNAVAILABLE");
      expect(outcome.reason).toMatch(/AGENT_DB unbound/);
    }
  });

  it("per-user session cap (10) is a derived count over the session entries, not a counter table", async () => {
    expect(DEFAULT_MAX_CONCURRENT_SESSIONS_PER_USER).toBe(10);
    const deleted: string[] = [];
    const entries = Array.from({ length: 10 }, (_, i) => ({
      key: `00000000-0000-0000-0000-${String(i + 1).padStart(12, "0")}`,
      value: sessionRecord({
        createdAt: 1_000_000 + i,
        firstCreatedAt: 1_000_000 + i,
        lastActivityMs: 1_000_000 + i,
      }),
    }));
    // Ten active sessions at the cap of 10: the next login
    // evicts the oldest — the count comes from the entries
    // themselves, and there is no counter table to consult.
    const result = await enforceSessionCap({
      listEntries: async () => entries,
      deleteSession: async (id: string) => void deleted.push(id),
      internalUserId: "user-1",
      cap: DEFAULT_MAX_CONCURRENT_SESSIONS_PER_USER,
      nowMs: 2_000_000,
      idleTimeoutMs: 8 * 60 * 60 * 1000,
    });
    expect(result.activeCountBefore).toBe(10);
    expect(result.evictedSessionIds).toEqual([entries[0].key]);
    expect(deleted).toEqual([entries[0].key]);
  });
});
