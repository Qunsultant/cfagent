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
  type CreateIaaaAuditEventInput,
  type IaaaAuditEvent,
} from "../src/security/iaaaAudit";
import { MockD1Database } from "./mock-d1";

/**
 * Issue #1760 — the audit store's read-modify-write race, closed by a
 * transactional append. #7080 moves the atomic store to D1.
 *
 * The production guarantee has two halves, and this suite is honest
 * about which half it proves:
 *
 * 1. The append itself is ONE D1 insert: the store reads the tail,
 *    chains the event, and inserts seq = tail.seq + 1. No
 *    client-side list-then-link step exists on this path, so there
 *    is no interleaving window for a second appender to slip into.
 * 2. The seq PRIMARY KEY is the arbiter under concurrency: a
 *    seq-conflict insert failure retries the whole step bounded
 *    (re-read tail, recompute hash, re-insert; max 5 attempts).
 *    Same-instance appends additionally serialize through the
 *    store's promise-chain gate (the in-memory adapter's shape),
 *    so one instance never burns its retry budget on itself;
 *    distinct instances still race on the key, and the retry is
 *    what orders those (pinned in
 *    tests/iaaa_audit_d1_7080.test.ts).
 *
 * What the concurrency test therefore proves: under parallel client
 * appends, no event is lost and the chain never forks. The
 * contrasting Red evidence for the legacy path (a delaying Kv store
 * under parallel recordAuditEvent calls loses events / forks the
 * chain) is recorded in the #1760 PR body, not as a committed test
 * — a test asserting loss on the legacy path would be
 * timing-fragile by construction.
 *
 * The DO store's 22,000-event cap does NOT carry to D1: the table
 * is append-only with no cap, so the old rotation/cap rows are
 * replaced here by a no-cap row (appends past the old totalCap
 * all succeed).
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

async function freshStore() {
  const d1 = new MockD1Database();
  const db = createD1AuditDb(d1 as unknown as D1Database);
  await ensureIaaaAuditSchema(db);
  return { d1, db, store: new D1AuditStore(db) };
}

describe("atomic audit backend (#1760, D1 — #7080)", () => {
  it("parallel appends lose no events and fork no chain", async () => {
    const { store } = await freshStore();
    const count = 40;
    const results = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        recordAuditEvent(store, auditInput(`auth.login:${i}`, 1_000_000 + i)),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const events = await store.list();
    expect(events).toHaveLength(count);
    expect(new Set(events.map((e) => e.id)).size).toBe(count);
    expect(new Set(events.map((e) => e.action)).size).toBe(count);
    expect(await verifyChain(events)).toBe(true);
  });

  it("no capacity cap on D1: appends past the old totalCap all succeed, nothing deleted", async () => {
    const { store } = await freshStore();
    // The old DO totalCap in the small-caps shape was 9 events;
    // the D1 table has no cap at all.
    for (let i = 0; i < 30; i++) {
      const result = await recordAuditEvent(store, auditInput(`event:${i}`, 2_000_000 + i));
      expect(result.ok).toBe(true);
    }
    const events = await store.list();
    expect(events).toHaveLength(30);
    expect(await verifyChain(events)).toBe(true);
    // The first event survives: nothing was deleted.
    expect(events[0].action).toBe("event:0");
    expect(events[29].action).toBe("event:29");
  });

  it("a corrupt row fails visible and the corrupt bytes are left untouched", async () => {
    const { d1, store } = await freshStore();
    d1.sqlite
      .prepare(
        "INSERT INTO iaaa_audit_events (seq, event_json, prev_hash, event_hash, created_at_ms, tenant_id, actor_id, action) VALUES (1, '{not json', NULL, 'abc', 3000000, 'tenant-1', 'user-1', 'auth.login:0')",
      )
      .run();
    await expect(store.list()).rejects.toThrow(/corrupt/);
    const result = await recordAuditEvent(store, auditInput("auth.login:0", 3_000_000));
    expect(result.ok).toBe(false);
    const raw = d1.sqlite
      .prepare("SELECT event_json FROM iaaa_audit_events WHERE seq = 1")
      .get() as { event_json: string };
    expect(raw.event_json).toBe("{not json");
  });

  it("an empty store chains the first event from null", async () => {
    const { store } = await freshStore();
    const result = await recordAuditEvent(store, auditInput("auth.login:0", 4_000_000));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.event.previousEventHash).toBeNull();
    }
    expect(await verifyChain(await store.list())).toBe(true);
  });

  it("append() throws: append through recordAuditEvent (appendAtomic), not append()", async () => {
    const { store } = await freshStore();
    const event: IaaaAuditEvent = {
      ...auditInput("forged:0", 5_000_000),
      id: "forged-id",
      previousEventHash: null,
      eventHash: "forged-hash",
    };
    await expect(store.append(event)).rejects.toThrow(/appendAtomic/);
    expect(await store.list()).toHaveLength(0);
  });
});
