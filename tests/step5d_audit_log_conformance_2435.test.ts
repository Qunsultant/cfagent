// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  createD1AuditDb,
  D1AuditStore,
  ensureIaaaAuditSchema,
} from "../src/data/d1AuditAdapter";
import {
  createWiredAuditStore,
  IAAA_AUDIT_ARCHIVE_KEY_PREFIX,
} from "../src/security/iaaaAuditStore";
import {
  recordAuditAccess,
  recordAuditEvent,
  verifyChain,
  type AuditStore,
  type CreateIaaaAuditEventInput,
  type IaaaAuditEvent,
} from "../src/security/iaaaAudit";
import { createInMemoryAuditPorts } from "../src/data/createAuditPorts";
import { InMemoryAuditLogAdapter } from "../src/data/inMemoryAuditLogAdapter";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

/**
 * Issue #2435 (#1976 step 5d) — AuditLog port conformance.
 * #7080 moves the conformance target from the DO compositions
 * to the D1 store.
 *
 * The §9 5d characterization rows, run against the audit
 * family's two remaining compositions:
 *
 *  - D1: createWiredAuditStore returns the D1 audit store
 *    (src/data/d1AuditAdapter.ts) unconditionally — the
 *    AUDIT_PORTS_ENABLED flag and both DO compositions are
 *    gone, so there is exactly one production composition;
 *  - the port's in-memory adapter, which mirrors the retired
 *    DO op's caps, clamps, rotation and storeFull signal over
 *    its own map (a test double, not a production store).
 *
 * Rows: genesis chaining; verifyChain(list()); the D1 store's
 * no-cap behaviour (the old rotation/cap boundary rows pinned
 * the DO substrates' 22,000-event bound, which does not exist
 * on D1 — the boundary rows now assert appends past the old
 * caps all succeed); corrupt bytes failing loud and left
 * untouched; the F-18 concurrency pin (parallel
 * recordAuditEvent calls produce one unforked chain) on the D1
 * store and on the in-memory adapter; backend's append()
 * refusing a caller-chained event; the no-backend fail-visible
 * parity (an unbound AGENT_DB throws at the factory — a
 * configuration error, never a silent DO fallback); audit-access
 * events recorded through the port.
 *
 * #CDO-mha7
 */

// ---------------------------------------------------------------------------
// Harnesses
// ---------------------------------------------------------------------------

async function freshD1(): Promise<{
  d1: MockD1Database;
  db: ReturnType<typeof createD1AuditDb>;
  store: D1AuditStore;
}> {
  const d1 = new MockD1Database();
  const db = createD1AuditDb(d1 as unknown as D1Database);
  await ensureIaaaAuditSchema(db);
  return { d1, db, store: new D1AuditStore(db) };
}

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

const CAPS = { liveMax: 5, segmentSize: 2, maxArchiveSegments: 2 }; // totalCap = 9

// ---------------------------------------------------------------------------
// Flag removed (#7080)
// ---------------------------------------------------------------------------

describe("AUDIT_PORTS_ENABLED flag removed (#7080)", () => {
  it("a flag-on env still returns the D1 store (the flag is ignored)", async () => {
    const { d1 } = await freshD1();
    const envOn = {
      AGENT_DB: d1 as unknown as D1Database,
      AUDIT_PORTS_ENABLED: "1",
    } as unknown as Env;
    const store = createWiredAuditStore(envOn);
    const result = await recordAuditEvent(store, auditInput("event:0", 1_000_000));
    expect(result.ok).toBe(true);
    const rows = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM iaaa_audit_events")
      .get() as { n: number };
    expect(rows.n).toBe(1);
    expect(await verifyChain(await store.list())).toBe(true);
  });

  it("a flag-off env returns the same D1 store (one composition, no flag)", async () => {
    const { d1 } = await freshD1();
    const envOff = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const store = createWiredAuditStore(envOff);
    const result = await recordAuditEvent(store, auditInput("event:0", 1_100_000));
    expect(result.ok).toBe(true);
    expect(await store.list()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Genesis and chaining (D1 + in-memory)
// ---------------------------------------------------------------------------

describe("audit log conformance — genesis and chaining (D1 + in-memory)", () => {
  it("the first event chains from null and the chain verifies (D1)", async () => {
    const { store } = await freshD1();
    const first = await recordAuditEvent(store, auditInput("event:0", 1_000_000));
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.event.previousEventHash).toBeNull();
    await appendN(store, 3, 1, 1_000_001);
    const events = await store.list();
    expect(events).toHaveLength(4);
    expect(await verifyChain(events)).toBe(true);
  });

  it("the first event chains from null and the chain verifies (wired factory)", async () => {
    const { d1 } = await freshD1();
    const store = createWiredAuditStore({
      AGENT_DB: d1 as unknown as D1Database,
    } as unknown as Env);
    const first = await recordAuditEvent(store, auditInput("event:0", 1_050_000));
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.event.previousEventHash).toBeNull();
    await appendN(store, 3, 1, 1_050_001);
    const events = await store.list();
    expect(events).toHaveLength(4);
    expect(await verifyChain(events)).toBe(true);
  });

  it("in-memory adapter: genesis, chaining, verifyChain", async () => {
    const store = createInMemoryAuditPorts();
    const first = await recordAuditEvent(store, auditInput("event:0", 1_100_000));
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.event.previousEventHash).toBeNull();
    await appendN(store, 4, 1, 1_100_001);
    const events = await store.list();
    expect(events).toHaveLength(5);
    expect(await verifyChain(events)).toBe(true);
  });
});

describe("audit log conformance — no cap on D1; rotation and cap boundaries (in-memory only)", () => {
  it("D1: appends past the old caps all succeed, chain intact, nothing deleted", async () => {
    const { store } = await freshD1();
    // The old small-caps totalCap was 9; the D1 table has no cap.
    await appendN(store, CAPS.liveMax + 1, 0, 2_000_000);
    let events = await store.list();
    expect(events).toHaveLength(CAPS.liveMax + 1);
    expect(events[0].action).toBe("event:0");
    expect(await verifyChain(events)).toBe(true);
    await appendN(store, 6, 6, 2_000_006);
    events = await store.list();
    expect(events).toHaveLength(12);
    expect(events[0].action).toBe("event:0");
    expect(events[11].action).toBe("event:11");
    expect(await verifyChain(events)).toBe(true);
  });

  // The in-memory adapter mirrors the retired DO op's rotation
  // and caps, so its boundary rows survive as the double's pin.
  async function boundaryRun(make: () => AuditStore) {
    const store = make();
    // liveMax-1 events: nothing has rotated.
    await appendN(store, CAPS.liveMax - 1, 0, 2_000_000);
    let events = await store.list();
    expect(events).toHaveLength(CAPS.liveMax - 1);
    expect(await verifyChain(events)).toBe(true);
    // liveMax events: still no rotation (rotation is past liveMax).
    await appendN(store, 1, 4, 2_000_004);
    events = await store.list();
    expect(events).toHaveLength(CAPS.liveMax);
    expect(await verifyChain(events)).toBe(true);
    // Past liveMax: rotation preserves order and the chain.
    await appendN(store, 1, 5, 2_000_005);
    events = await store.list();
    expect(events).toHaveLength(CAPS.liveMax + 1);
    expect(events[0].action).toBe("event:0");
    expect(await verifyChain(events)).toBe(true);
    // Up to totalCap (9): every append succeeds, nothing deleted.
    await appendN(store, 3, 6, 2_000_006);
    events = await store.list();
    expect(events).toHaveLength(9);
    expect(events[0].action).toBe("event:0");
    expect(events[8].action).toBe("event:8");
    expect(await verifyChain(events)).toBe(true);
    // totalCap+1: refusal as AUDIT_STORE_FULL data; nothing written.
    const full = await recordAuditEvent(store, auditInput("event:9", 2_000_009));
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.code).toBe("AUDIT_STORE_FULL");
    const after = await store.list();
    expect(after).toHaveLength(9);
    expect(await verifyChain(after)).toBe(true);
  }

  it("in-memory adapter", async () => {
    const adapter = new InMemoryAuditLogAdapter(CAPS);
    await boundaryRun(() => adapter);
    // The adapter's raw seams show the same key layout as the DO.
    const seg = adapter.rawValue(`${IAAA_AUDIT_ARCHIVE_KEY_PREFIX}000000`);
    expect(seg).not.toBeNull();
    expect((JSON.parse(seg!) as unknown[]).length).toBe(CAPS.segmentSize);
  });
});

describe("audit log conformance — corruption fails loud, bytes untouched", () => {
  it("corrupt D1 row: append refused as data, list throws, bytes untouched", async () => {
    const { d1, store } = await freshD1();
    d1.sqlite
      .prepare(
        "INSERT INTO iaaa_audit_events (seq, event_json, prev_hash, event_hash, created_at_ms, tenant_id, actor_id, action) VALUES (1, '{not json', NULL, 'abc', 3000000, 'tenant-1', 'user-1', 'event:0')",
      )
      .run();
    const result = await recordAuditEvent(store, auditInput("event:0", 3_000_000));
    expect(result.ok).toBe(false);
    await expect(store.list()).rejects.toThrow(/corrupt/);
    const raw = d1.sqlite
      .prepare("SELECT event_json FROM iaaa_audit_events WHERE seq = 1")
      .get() as { event_json: string };
    expect(raw.event_json).toBe("{not json");
  });

  it("corrupt archive segment: in-memory adapter fails loud too", async () => {
    const adapter = new InMemoryAuditLogAdapter(CAPS);
    await appendN(adapter, 7, 0, 3_200_000);
    adapter.seedRaw(`${IAAA_AUDIT_ARCHIVE_KEY_PREFIX}000000`, "{corrupt segment");
    const result = await recordAuditEvent(adapter, auditInput("event:7", 3_200_007));
    expect(result.ok).toBe(false);
    await expect(adapter.list()).rejects.toThrow(/corrupt/);
    expect(adapter.rawValue(`${IAAA_AUDIT_ARCHIVE_KEY_PREFIX}000000`)).toBe(
      "{corrupt segment",
    );
  });
});

describe("audit log conformance — append() can never store a caller-chained event", () => {
  it("the port store's append() throws and stores nothing", async () => {
    const { store } = await freshD1();
    const chained: IaaaAuditEvent = {
      ...auditInput("forged:0", 4_000_000),
      id: "forged-id",
      previousEventHash: null,
      eventHash: "forged-hash",
    };
    await expect(store.append(chained)).rejects.toThrow(/appendAtomic/);
    expect(await store.list()).toHaveLength(0);
    const mem = createInMemoryAuditPorts();
    await expect(mem.append(chained)).rejects.toThrow(/appendAtomic/);
    expect(await mem.list()).toHaveLength(0);
  });
});

describe("audit log conformance — no backend fails visible", () => {
  it("createWiredAuditStore with no AGENT_DB throws (configuration error)", () => {
    expect(() => createWiredAuditStore({} as unknown as Env)).toThrow(
      /AGENT_DB is not bound/,
    );
    expect(() =>
      createWiredAuditStore({
        AUDIT_PORTS_ENABLED: "1",
      } as unknown as Env),
    ).toThrow(/AGENT_DB is not bound/);
  });
});

describe("audit log conformance — audit-access events through the port", () => {
  it("recordAuditAccess appends a chained access event (D1)", async () => {
    const { store } = await freshD1();
    await appendN(store, 2, 0, 6_500_000);
    const access = await recordAuditAccess(store, {
      timestamp: 6_500_002,
      access: "audit.read",
      readerPrincipalId: "admin-1",
      actorType: "human",
      initiatingPrincipalId: "admin-1",
      tenantId: "tenant-1",
      correlationId: "corr-access-1",
    });
    expect(access.ok).toBe(true);
    const events = await store.list();
    expect(events).toHaveLength(3);
    expect(events[2].type).toBe("audit.read");
    expect(await verifyChain(events)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// F-18 concurrency pins
// ---------------------------------------------------------------------------

describe("audit log conformance — F-18 concurrency (D1 store)", () => {
  it("parallel recordAuditEvent calls produce one unforked chain", async () => {
    const { store } = await freshD1();
    const count = 40;
    const results = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        recordAuditEvent(store, auditInput(`auth.login:${i}`, 7_000_000 + i)),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const events = await store.list();
    expect(events).toHaveLength(count);
    expect(new Set(events.map((e) => e.id)).size).toBe(count);
    expect(new Set(events.map((e) => e.action)).size).toBe(count);
    expect(await verifyChain(events)).toBe(true);
  });
});

describe("audit log conformance — F-18 concurrency (in-memory adapter)", () => {
  it("parallel appends serialize into one unforked chain", async () => {
    const store = createInMemoryAuditPorts();
    const count = 40;
    const results = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        recordAuditEvent(store, auditInput(`auth.login:${i}`, 8_000_000 + i)),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const events = await store.list();
    expect(events).toHaveLength(count);
    expect(new Set(events.map((e) => e.id)).size).toBe(count);
    expect(await verifyChain(events)).toBe(true);
  });
});
