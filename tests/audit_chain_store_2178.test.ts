import { describe, it, expect } from "vitest";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { DatabaseORM, verifyStoredAuditChain } from "../src/orm";
import { createAuditEventAdapter } from "../src/data/createAuditEventPorts";
import { ensureAuditChainColumns } from "../src/orm/schema";
import type { AuditEvent } from "../src/types";

function makeOrm() {
  // #7530: chained writes go through the D1 audit-event adapter;
  // orm.events is the read-only reader over the same D1 database.
  const db = new MockD1Database();
  const orm = new DatabaseORM(db as never);
  const events = createAuditEventAdapter({ AGENT_DB: db })!;
  return { db, orm, events };
}

function event(id: string, type: string, payload: Record<string, unknown>): AuditEvent {
  return {
    id,
    sessionId: "sess-1",
    type,
    agent: "orchestrator",
    payload,
    createdAt: new Date().toISOString(),
  };
}

describe("audit chain store (issue #2178 S1)", () => {
  it("migration adds the chain columns to a pre-chain table", () => {
    const sql = new MockSqlStorage();
    const before = Array.from(sql.exec(`PRAGMA table_info(mas_events)`)) as Array<{ name: string }>;
    expect(before.map((c) => c.name)).not.toContain("previous_event_hash");
    expect(before.map((c) => c.name)).not.toContain("event_hash");
    ensureAuditChainColumns(sql);
    const after = Array.from(sql.exec(`PRAGMA table_info(mas_events)`)) as Array<{ name: string }>;
    expect(after.map((c) => c.name)).toContain("previous_event_hash");
    expect(after.map((c) => c.name)).toContain("event_hash");
    // Idempotent: a second run adds nothing.
    ensureAuditChainColumns(sql);
    const again = Array.from(sql.exec(`PRAGMA table_info(mas_events)`)) as Array<{ name: string }>;
    expect(again.filter((c) => c.name === "event_hash")).toHaveLength(1);
  });

  it("chained inserts link and verify", async () => {
    const { orm, events } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await events.create(event("a3", "followup.schedule_failed", { jobId: "j1" }));
    const rows = await orm.events.findMany({});
    expect(rows).toHaveLength(3);
    expect(rows[0].previousEventHash).toBeNull();
    expect(rows[0].eventHash).toBeTruthy();
    expect(rows[1].previousEventHash).toBe(rows[0].eventHash);
    expect(rows[2].previousEventHash).toBe(rows[1].eventHash);
    expect(await verifyStoredAuditChain(orm)).toBe(true);
  });

  it("record payloads are stored as JSON text, not [object Object]", async () => {
    const { db, orm, events } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1", principalKind: "session" }));
    const stored = (await orm.events.findById("a1"))!;
    const raw = db.sqlite
      .prepare(`SELECT payload FROM mas_events WHERE id = ?`)
      .all("a1") as Array<{ payload: unknown }>;
    expect(typeof raw[0].payload).toBe("string");
    expect(raw[0].payload).toContain("j1");
    expect(raw[0].payload).not.toContain("[object Object]");
    // #7530: the D1 reader parses the stored JSON text back to an object.
    expect(stored.payload).toEqual(JSON.parse(raw[0].payload as string));
  });

  it("pre-chain rows are a genesis boundary, not a failure", async () => {
    const { db, orm, events } = makeOrm();
    // A pre-chain row, written the old way (no chain columns).
    // D1 chain order is (created_at, id): the pre-chain row must
    // predate the chained rows to be a genesis boundary.
    db.sqlite.prepare(`INSERT INTO mas_events (id, session_id, type, agent, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run("old-1", "sess-1", "legacy.event", "orchestrator", JSON.stringify({ legacy: true }), "2026-01-01T00:00:00.000Z");
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    expect(await verifyStoredAuditChain(orm)).toBe(true);
  });

  it("a bypass writer after chaining started fails verification", async () => {
    const { db, orm, events } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    db.sqlite.prepare(`INSERT INTO mas_events (id, session_id, type, agent, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run("bypass-1", "sess-1", "bypass.event", "orchestrator", JSON.stringify({ bypass: true }), new Date().toISOString());
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    expect(await verifyStoredAuditChain(orm)).toBe(false);
  });

  it("a tampered payload fails verification", async () => {
    const { db, orm, events } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    db.sqlite.prepare(`UPDATE mas_events SET payload = ? WHERE id = ?`).run(JSON.stringify({ jobId: "tampered" }), "a1");
    expect(await verifyStoredAuditChain(orm)).toBe(false);
  });
});
