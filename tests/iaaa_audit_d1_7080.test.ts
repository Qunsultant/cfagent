// @vitest-environment node
/**
 * Issue #7080 (#6803 Audit family) — the canonical IAAA audit
 * store on D1: append-atomic with the hash chain, list in chain
 * order, chain verification, corruption loud, unbound AGENT_DB
 * a configuration error, and the IAAA Admin Overview reading D1.
 *
 * TDD Red: this suite names the D1 contract before the
 * implementation exists. It runs against an in-memory SQLite
 * double (the shared tests/mock-d1.ts MockD1Database) through
 * the repo's D1 adapter pattern (createDrizzleD1Db +
 * applyMigrations + a versioned migration constant).
 *
 * Contract under test:
 *  - Migration 0104 creates iaaa_audit_events and the Drizzle
 *    schema mapping agrees with its DDL (drift pin: if they
 *    drift, the migration wins and this test is the alarm).
 *  - appendAtomic chains from null and list returns chain
 *    order; verifyChain passes over D1-appended events.
 *  - A tampered event fails verification (the stored bytes
 *    still list; the chain does not verify).
 *  - A corrupt event_json throws loud on list, bytes untouched.
 *  - Unbound AGENT_DB throws from createWiredAuditStore (a
 *    configuration error, never a DO fallback); the removed
 *    AUDIT_PORTS_ENABLED flag is ignored — a flag-on env still
 *    returns the D1 store.
 *  - Seq-conflict retry: parallel appends serialize into one
 *    unforked chain (the seq PRIMARY KEY is the arbiter).
 *  - append() throws (append through recordAuditEvent).
 *  - One store: events written through createWiredAuditStore
 *    read identically through a fresh D1AuditStore on the same
 *    D1, and vice versa.
 *  - The IAAA Admin Overview lists D1 events (same 100-event
 *    window, same tenant scoping, same columns).
 */
import { describe, expect, it } from "vitest";
import { getTableColumns } from "drizzle-orm";
import {
  createD1AuditDb,
  D1AuditStore,
  ensureIaaaAuditSchema,
  rowToAuditEvent,
} from "../src/data/d1AuditAdapter";
import {
  DRIZZLE_MIGRATIONS,
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";
import { externalTableSql } from "../src/data/externalDdl";
import { iaaaAuditEvents } from "../src/data/drizzleSchema";
import {
  computeEventHash,
  recordAuditEvent,
  verifyChain,
  type CreateIaaaAuditEventInput,
  type IaaaAuditEvent,
} from "../src/security/iaaaAudit";
import { createWiredAuditStore } from "../src/security/iaaaAuditStore";
import { buildAdminOverview } from "../src/security/iaaaAdminOverview";
import { createMemoryMembershipStore } from "../src/security/authorization";
import type { Membership } from "../src/security/authorization";
import type { KvLike } from "../src/security/kvResilience";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const TENANT = "primary";
const T0 = Date.parse("2026-12-02T12:00:00.000Z");

function auditInput(
  action: string,
  timestamp: number,
  overrides: Partial<CreateIaaaAuditEventInput> = {},
): CreateIaaaAuditEventInput {
  return {
    timestamp,
    type: "auth.login",
    actorPrincipalId: "user-1",
    actorType: "human",
    initiatingPrincipalId: "user-1",
    tenantId: TENANT,
    correlationId: `corr-${action}`,
    action,
    decision: "allow",
    policyVersion: "iaaa-audit-1",
    outcome: "succeeded",
    ...overrides,
  };
}

async function freshDb() {
  const d1 = new MockD1Database();
  const db = createD1AuditDb(d1 as unknown as D1Database);
  await ensureIaaaAuditSchema(db);
  return { d1, db, store: new D1AuditStore(db) };
}

function mapKv(): KvLike {
  const store = new Map<string, string>();
  return {
    get: async (key) => store.get(key) ?? null,
    put: async (key, value) => {
      store.set(key, value);
    },
    delete: async (key) => {
      store.delete(key);
    },
  };
}

function platformAdminMembership(userId: string): Membership {
  return {
    membershipId: `m-${userId.slice(0, 8)}`,
    internalUserId: userId,
    tenantId: TENANT,
    roleBindings: [
      { role: "platform-admin", scope: "platform", grantedBy: "system:bootstrap-genesis" },
    ],
    createdBy: "system:bootstrap",
    createdAtMs: T0 - 1000,
  };
}

describe("audit family on D1 (#7080)", () => {
  it("migration 0104 creates iaaa_audit_events and the Drizzle schema agrees with its DDL", async () => {
    const { db } = await freshDb();
    // The migration applied without error (ensure is idempotent).
    await ensureIaaaAuditSchema(db);
    // Drift pin: the Drizzle mapping and the migration DDL agree on columns.
    expect(Object.keys(getTableColumns(iaaaAuditEvents)).sort()).toEqual([
      "action",
      "actorId",
      "createdAtMs",
      "eventHash",
      "eventJson",
      "prevHash",
      "seq",
      "tenantId",
    ]);
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] /* #7385 migration 0011 */);
    expect(externalTableSql("iaaa_audit_events")).toContain("iaaa_audit_events");
    // applyMigrations records the migration hashes exactly once.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("appendAtomic chains from null, list returns chain order, verifyChain passes", async () => {
    const { store } = await freshDb();
    const first = await recordAuditEvent(store, auditInput("event:0", T0));
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.event.previousEventHash).toBeNull();
    const second = await recordAuditEvent(store, auditInput("event:1", T0 + 1));
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.event.previousEventHash).toBe(
        first.ok ? first.event.eventHash : null,
      );
    }
    const events = await store.list();
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.action)).toEqual(["event:0", "event:1"]);
    expect(await verifyChain(events)).toBe(true);
  });

  it("the D1 table holds one row per event with the typed projection filled", async () => {
    const { d1, store } = await freshDb();
    const result = await recordAuditEvent(store, auditInput("event:0", T0));
    expect(result.ok).toBe(true);
    const rows = d1.sqlite
      .prepare(
        "SELECT seq, event_json, prev_hash, event_hash, created_at_ms, tenant_id, actor_id, action FROM iaaa_audit_events ORDER BY seq",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].seq).toBe(1);
    expect(rows[0].prev_hash).toBeNull();
    expect(rows[0].event_hash).toBe(
      result.ok ? result.event.eventHash : null,
    );
    expect(rows[0].created_at_ms).toBe(T0);
    expect(rows[0].tenant_id).toBe(TENANT);
    expect(rows[0].actor_id).toBe("user-1");
    expect(rows[0].action).toBe("event:0");
    expect(JSON.parse(rows[0].event_json as string)).toEqual(
      result.ok ? result.event : null,
    );
  });

  it("a tampered event fails verification (the bytes still list; the chain does not verify)", async () => {
    const { d1, store } = await freshDb();
    await recordAuditEvent(store, auditInput("event:0", T0));
    await recordAuditEvent(store, auditInput("event:1", T0 + 1));
    // Tamper with the first event's action in place (the stored
    // hash no longer matches the bytes).
    const row = d1.sqlite
      .prepare("SELECT event_json FROM iaaa_audit_events WHERE seq = 1")
      .get() as { event_json: string };
    const tampered = { ...JSON.parse(row.event_json), action: "event:forged" };
    d1.sqlite
      .prepare("UPDATE iaaa_audit_events SET event_json = ? WHERE seq = 1")
      .run(JSON.stringify(tampered));
    const events = await store.list();
    expect(events).toHaveLength(2);
    expect(events[0].action).toBe("event:forged");
    expect(await verifyChain(events)).toBe(false);
  });

  it("a corrupt event_json throws loud on list and the bytes survive untouched", async () => {
    const { d1, store } = await freshDb();
    d1.sqlite
      .prepare(
        "INSERT INTO iaaa_audit_events (seq, event_json, prev_hash, event_hash, created_at_ms, tenant_id, actor_id, action) VALUES (1, '{not json', NULL, 'abc', ?, 'primary', 'user-1', 'x')",
      )
      .run(T0);
    await expect(store.list()).rejects.toThrow(/corrupt/);
    const raw = d1.sqlite
      .prepare("SELECT event_json FROM iaaa_audit_events WHERE seq = 1")
      .get() as { event_json: string };
    expect(raw.event_json).toBe("{not json");
  });

  it("rowToAuditEvent refuses a row whose eventHash disagrees with its typed column", async () => {
    const { store } = await freshDb();
    const result = await recordAuditEvent(store, auditInput("event:0", T0));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = {
      seq: 1,
      eventJson: JSON.stringify(result.event),
      prevHash: null,
      eventHash: "forged-hash",
      createdAtMs: T0,
      tenantId: TENANT,
      actorId: "user-1",
      action: "event:0",
    };
    expect(() => rowToAuditEvent(row)).toThrow(/corrupt/);
  });

  it("createWiredAuditStore throws on an unbound AGENT_DB (configuration error, never a DO fallback)", () => {
    expect(() => createWiredAuditStore({} as unknown as Env)).toThrow(
      /AGENT_DB is not bound/,
    );
    expect(() =>
      createWiredAuditStore({ AGENT_DB: undefined } as unknown as Env),
    ).toThrow(/AGENT_DB is not bound/);
  });

  it("the removed AUDIT_PORTS_ENABLED flag is ignored: a flag-on env still returns the D1 store", async () => {
    const { d1 } = await freshDb();
    const env = {
      AGENT_DB: d1 as unknown as D1Database,
      AUDIT_PORTS_ENABLED: "1",
    } as unknown as Env;
    const store = createWiredAuditStore(env);
    const result = await recordAuditEvent(store, auditInput("event:0", T0));
    expect(result.ok).toBe(true);
    const rows = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM iaaa_audit_events")
      .get() as { n: number };
    expect(rows.n).toBe(1);
  });

  it("append() throws: append through recordAuditEvent (appendAtomic), not append()", async () => {
    const { store } = await freshDb();
    const event: IaaaAuditEvent = {
      ...auditInput("forged:0", T0),
      id: "forged-id",
      previousEventHash: null,
      eventHash: "forged-hash",
    };
    await expect(store.append(event)).rejects.toThrow(/appendAtomic/);
    expect(await store.list()).toHaveLength(0);
  });

  it("one store: wired and direct stores on the same D1 see the same chain", async () => {
    const { d1, db } = await freshDb();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const wired = createWiredAuditStore(env);
    const direct = new D1AuditStore(db);
    await recordAuditEvent(wired, auditInput("event:0", T0));
    await recordAuditEvent(direct, auditInput("event:1", T0 + 1));
    const viaWired = await wired.list();
    const viaDirect = await direct.list();
    expect(viaWired).toHaveLength(2);
    expect(viaDirect).toHaveLength(2);
    expect(viaWired.map((e) => JSON.stringify(e))).toEqual(
      viaDirect.map((e) => JSON.stringify(e)),
    );
    expect(await verifyChain(viaWired)).toBe(true);
  });

  it("seq-conflict retry: parallel appends serialize into one unforked chain", async () => {
    const { db } = await freshDb();
    // Two stores on the same D1, appending concurrently from the
    // same empty tail: both read seq 0, both try seq 1 — the
    // loser retries from the new tail instead of forking.
    const storeA = new D1AuditStore(db);
    const storeB = new D1AuditStore(db);
    const [a, b] = await Promise.all([
      recordAuditEvent(storeA, auditInput("event:a", T0)),
      recordAuditEvent(storeB, auditInput("event:b", T0 + 1)),
    ]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const events = await storeA.list();
    expect(events).toHaveLength(2);
    expect(await verifyChain(events)).toBe(true);
    // Forty parallel appends through one store: nothing lost,
    // nothing forked.
    const count = 40;
    const results = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        recordAuditEvent(storeA, auditInput(`event:${i}`, T0 + 100 + i)),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const all = await storeA.list();
    expect(all).toHaveLength(2 + count);
    expect(new Set(all.map((e) => e.id)).size).toBe(2 + count);
    expect(await verifyChain(all)).toBe(true);
  });

  it("the IAAA Admin Overview lists D1 events (tenant-scoped, newest first)", async () => {
    const { store } = await freshDb();
    await recordAuditEvent(store, auditInput("event:old", T0));
    await recordAuditEvent(
      store,
      auditInput("event:new", T0 + 1000, { tenantId: "other-tenant" }),
    );
    await recordAuditEvent(store, auditInput("event:newest", T0 + 2000));
    const membershipStore = createMemoryMembershipStore();
    await membershipStore.put(platformAdminMembership(ADMIN_ID));
    const result = await buildAdminOverview(
      {
        membershipStore,
        auditStore: store,
        kv: mapKv(),
        tenantId: TENANT,
        nowMs: T0 + 3000,
      },
      { callerInternalUserId: ADMIN_ID },
    );
    expect(result.allowed).toBe(true);
    if (!result.allowed) return;
    // Only this tenant's events, newest first; the other
    // tenant's event is not in the view.
    expect(result.recentAuditEvents.map((e) => e.action)).toEqual([
      "event:newest",
      "event:old",
    ]);
    expect(result.recentAuditEvents[0].actorPrincipalId).toBe("user-1");
  });

  it("computeEventHash is the chain: a D1 event's hash recomputes from its own bytes", async () => {
    const { store } = await freshDb();
    const result = await recordAuditEvent(store, auditInput("event:0", T0));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { eventHash, ...rest } = result.event;
    expect(await computeEventHash(rest)).toBe(eventHash);
  });
});
