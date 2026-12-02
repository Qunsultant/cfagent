// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  createD1AuditDb,
  D1AuditStore,
  ensureIaaaAuditSchema,
} from "../src/data/d1AuditAdapter";
import {
  recordAuditEvent,
  verifyChain,
  type AuditStore,
  type CreateIaaaAuditEventInput,
  type IaaaAuditEvent,
} from "../src/security/iaaaAudit";
import { createWiredAuditStore } from "../src/security/iaaaAuditStore";
import { createInMemoryAuditPorts } from "../src/data/createAuditPorts";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

/**
 * Issue #3251 (O1) — audit append-substrate pin: the append-only
 * table. #7080 moves the table from the SessionStore DO SQLite
 * to D1 (migration 0104).
 *
 * What this pins now (the DO rows — segment cost shape,
 * migration, the 22,000 cap — pinned the removed DO substrate
 * and are gone with it):
 *
 *  - a table append is O(1)-shaped: tail point-read + one row
 *    insert — one row per event, seq 1-based, chained from the
 *    tail, at any fill level (100 rows and 21,999 rows alike);
 *  - the three Phase 0 §3.3 indexes exist (tenant_id,
 *    actor_id, action);
 *  - NO cap on D1: an append at the old 22,000 fill succeeds
 *    (the old cap refused it);
 *  - F-18 concurrency holds on the in-memory table mirror (the
 *    test double keeps mirroring the old op shape);
 *  - the wired factory writes the D1 table.
 *
 * The table substrate is NOT a second store: one D1 table, one
 * chain, one owner, one purpose — one row per event. Zero data
 * migration: the DO table's rows stay in the DO, unread.
 */

function auditInput(action: string, timestamp: number): CreateIaaaAuditEventInput {
  return {
    timestamp,
    type: "auth.login",
    actorPrincipalId: "user-1",
    actorType: "human",
    initiatingPrincipalId: "user-1",
    tenantId: "tenant-1",
    correlationId: `corr-${action}`,
    action,
    decision: "allow",
    policyVersion: "iaaa-audit-1",
    outcome: "succeeded",
  };
}

async function appendN(
  store: AuditStore,
  n: number,
  start: number,
  tsBase: number,
): Promise<void> {
  for (let i = 0; i < n; i++) {
    const r = await recordAuditEvent(
      store,
      auditInput(`event:${start + i}`, tsBase + i),
    );
    expect(r.ok).toBe(true);
  }
}

async function freshStore() {
  const d1 = new MockD1Database();
  const db = createD1AuditDb(d1 as unknown as D1Database);
  await ensureIaaaAuditSchema(db);
  return { d1, db, store: new D1AuditStore(db) };
}

/** Seed table rows directly (bypasses the port: the rows'
 *  hashes are dummies — append never verifies them, and this
 *  test measures the append shape, not the chain). */
function seedTableRows(d1: MockD1Database, fromSeq: number, toSeq: number): void {
  const insert = d1.sqlite.prepare(
    "INSERT INTO iaaa_audit_events (seq, event_json, prev_hash, event_hash, created_at_ms, tenant_id, actor_id, action) VALUES (?, ?, ?, ?, ?, 'tenant-1', 'user-1', ?)",
  );
  d1.sqlite.exec("BEGIN");
  try {
    for (let seq = fromSeq; seq <= toSeq; seq++) {
      const event = {
        ...auditInput(`seed:${seq}`, 9_000_000 + seq),
        id: `seed-event-${seq}`,
        previousEventHash: seq > 1 ? `seed-hash-${seq - 1}` : null,
        eventHash: `seed-hash-${seq}`,
      };
      insert.run(
        seq,
        JSON.stringify(event),
        event.previousEventHash,
        event.eventHash,
        9_000_000 + seq,
        `seed:${seq}`,
      );
    }
    d1.sqlite.exec("COMMIT");
  } catch (err) {
    d1.sqlite.exec("ROLLBACK");
    throw err;
  }
}

describe("audit append table substrate (#3251 O1, D1 — #7080)", () => {
  it("a table append adds exactly one row, chained from the tail, at any fill", async () => {
    const { d1, store } = await freshStore();
    // Fill: 100 rows seeded directly.
    seedTableRows(d1, 1, 100);
    const result = await recordAuditEvent(store, auditInput("event:100", 9_100_000));
    expect(result.ok).toBe(true);
    const rows = d1.sqlite
      .prepare("SELECT seq, event_json FROM iaaa_audit_events ORDER BY seq")
      .all() as Array<{ seq: number; event_json: string }>;
    expect(rows).toHaveLength(101);
    expect(rows[100].seq).toBe(101);
    const appended = JSON.parse(rows[100].event_json) as IaaaAuditEvent;
    expect(appended.action).toBe("event:100");
    expect(appended.previousEventHash).toBe("seed-hash-100");
    if (result.ok) expect(result.event.previousEventHash).toBe("seed-hash-100");
  });

  it("the three Phase 0 §3.3 indexes exist on the D1 table", async () => {
    const { d1 } = await freshStore();
    const indexes = d1.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'iaaa_audit_events' ORDER BY name",
      )
      .all() as Array<{ name: string }>;
    expect(indexes.map((i) => i.name)).toEqual([
      "iaaa_audit_events_action_idx",
      "iaaa_audit_events_actor_id_idx",
      "iaaa_audit_events_tenant_id_idx",
    ]);
  });

  it("no cap on D1: an append at the old 22,000 fill succeeds", async () => {
    const { d1, store } = await freshStore();
    // Fill the store to the old cap (21,999 rows) by seeding.
    seedTableRows(d1, 1, 21_999);
    const result = await recordAuditEvent(
      store,
      auditInput("event:21999", 9_219_999),
    );
    expect(result.ok).toBe(true);
    const count = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM iaaa_audit_events")
      .get() as { n: number };
    expect(count.n).toBe(22_000);
    const tail = d1.sqlite
      .prepare("SELECT event_json FROM iaaa_audit_events WHERE seq = 22000")
      .get() as { event_json: string };
    expect((JSON.parse(tail.event_json) as IaaaAuditEvent).action).toBe(
      "event:21999",
    );
    expect(
      (JSON.parse(tail.event_json) as IaaaAuditEvent).previousEventHash,
    ).toBe("seed-hash-21999");
  });

  it("F-18 holds on the in-memory table mirror: parallel appends, one unforked chain", async () => {
    const mirror = createInMemoryAuditPorts({ substrate: "table" });
    const count = 40;
    const results = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        recordAuditEvent(mirror, auditInput(`auth.login:${i}`, 8_400_000 + i)),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const events = await mirror.list();
    expect(events).toHaveLength(count);
    expect(new Set(events.map((e) => e.id)).size).toBe(count);
    expect(await verifyChain(events)).toBe(true);
    // The mirror's table holds the rows; no segment bytes exist.
    const adapter = mirror as unknown as {
      tableEvents: () => IaaaAuditEvent[];
      rawValue: (key: string) => string | null;
    };
    expect(adapter.tableEvents()).toHaveLength(count);
    expect(adapter.rawValue("iaaa-audit:events")).toBeNull();
  });

  it("the wired factory writes the D1 table", async () => {
    const { d1 } = await freshStore();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const store = createWiredAuditStore(env);
    await appendN(store, 3, 0, 8_500_000);
    const events = await store.list();
    expect(events).toHaveLength(3);
    expect(await verifyChain(events)).toBe(true);
    const count = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM iaaa_audit_events")
      .get() as { n: number };
    expect(count.n).toBe(3);
  });
});
