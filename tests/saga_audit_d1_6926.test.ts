/**
 * Issue #6926 — the saga audit read is D1 (readSagaAuditRowsFromD1),
 * not the ORCHESTRATOR_AGENT stub.
 *
 * Pinned here: the read is agent-scoped (agent=saga) and newest
 * first; the stored payload JSON TEXT parses back to an object
 * (the D1 read contract: payload reads back as the stored JSON
 * TEXT string, never parsed — the reader parses, with a {raw}
 * fallback for unparseable payloads); rows with a non-object
 * payload are skipped; an unbound AGENT_DB fails loud by name.
 * The writer side is unchanged: S1's recordSagaAudit still posts
 * through the stub (the write transport), so these rows are the
 * same rows the stub used to serve.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "../src/data/d1AuditEventAdapter";
import { readSagaAuditRowsFromD1 } from "../src/workflows/sagaJourneyGate";

async function plantRows(
  mock: MockD1Database,
  rows: Array<{ type: string; payload: unknown; createdAt: string }>,
): Promise<void> {
  const store = new D1AuditEventStore(createD1AuditEventDb(mock as never));
  let n = 0;
  for (const row of rows) {
    n += 1;
    await store.create({
      id: `evt_${n}`,
      sessionId: "sess-1",
      type: row.type,
      agent: "saga",
      payload: row.payload as Record<string, unknown>,
      createdAt: row.createdAt,
    } as never);
  }
}

describe("readSagaAuditRowsFromD1 (#6926)", () => {
  it("reads only saga rows, newest first, with the payload parsed", async () => {
    const mock = new MockD1Database();
    await plantRows(mock, [
      {
        type: "saga.journey_prompted",
        payload: { sagaId: "saga-1", userLogin: "alice" },
        createdAt: "2026-11-30T10:00:00.000Z",
      },
      {
        type: "saga.journey_decided",
        payload: { sagaId: "saga-1", decidingSurface: "panel" },
        createdAt: "2026-11-30T11:00:00.000Z",
      },
    ]);
    // A non-saga row in the same table is never returned.
    const otherStore = new D1AuditEventStore(createD1AuditEventDb(mock as never));
    await otherStore.create({
      id: "evt_other",
      sessionId: "sess-1",
      type: "saga.journey_prompted",
      agent: "orchestrator",
      payload: { sagaId: "saga-1", userLogin: "alice" },
      createdAt: "2026-11-30T12:00:00.000Z",
    } as never);

    const rows = await readSagaAuditRowsFromD1({ AGENT_DB: mock } as never);
    expect(rows.map((r) => r.type)).toEqual([
      "saga.journey_decided",
      "saga.journey_prompted",
    ]);
    expect(rows[0].payload).toEqual({ sagaId: "saga-1", decidingSurface: "panel" });
    expect(rows[1].payload).toEqual({ sagaId: "saga-1", userLogin: "alice" });
  });

  it("an unparseable payload reads back under {raw}, never throws the read", async () => {
    const mock = new MockD1Database();
    // A string payload: the store writes it verbatim, so the reader
    // sees unparseable text and falls back to {raw}.
    const store = new D1AuditEventStore(createD1AuditEventDb(mock as never));
    await store.create({
      id: "evt_raw",
      sessionId: "sess-1",
      type: "saga.journey_prompted",
      agent: "saga",
      payload: "not-json{{{",
      createdAt: "2026-11-30T10:00:00.000Z",
    } as never);
    const rows = await readSagaAuditRowsFromD1({ AGENT_DB: mock } as never);
    expect(rows).toHaveLength(1);
    expect(rows[0].payload).toEqual({ raw: "not-json{{{" });
  });

  it("rows with a non-object payload are skipped", async () => {
    const mock = new MockD1Database();
    // Plant the null-payload row with a raw insert: the D1 audit
    // store normalizes a null payload to {} at write time, so the
    // reader's null-skip only shows for a column that literally
    // holds "null" (a row another writer left behind).
    const store = new D1AuditEventStore(createD1AuditEventDb(mock as never));
    await store.create({
      id: "evt_ok",
      sessionId: "sess-1",
      type: "saga.journey_prompted",
      agent: "saga",
      payload: { sagaId: "saga-1", userLogin: "alice" },
      createdAt: "2026-11-30T11:00:00.000Z",
    } as never);
    mock.sqlite
      .prepare(
        "INSERT INTO mas_events (id, session_id, type, agent, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        "evt_null",
        "sess-1",
        "saga.journey_prompted",
        "saga",
        "null",
        "2026-11-30T10:00:00.000Z",
      );
    const rows = await readSagaAuditRowsFromD1({ AGENT_DB: mock } as never);
    expect(rows.map((r) => r.id)).toEqual(["evt_ok"]);
  });

  it("fails loud by name when AGENT_DB is unbound", async () => {
    await expect(readSagaAuditRowsFromD1({} as never)).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
  });

  it("an empty D1 table reads as an empty list, never the DO rows", async () => {
    const mock = new MockD1Database();
    expect(await readSagaAuditRowsFromD1({ AGENT_DB: mock } as never)).toEqual([]);
  });
});
