/**
 * Issue #7216 — the SupraTik retention-data move: the retention
 * pass's D1 legs.
 *
 * The D1 tables (mas_messages, mas_memory, mas_job_outcomes,
 * mas_settings, agent_reports) already exist on main
 * (0000_initial_schema.sql) — this PR re-points the retention
 * pass's legs to D1 through the adapters in
 * src/data/d1RetentionAdapters.ts, and leaves the DO legs pruning
 * the still-live DO home until the writers move (follow-up
 * sub-issues under #7216). The DO legs are NOT a fallback for the
 * D1 legs and vice versa — each leg prunes only its own home.
 *
 * Harness: MockD1Database (tests/mock-d1.ts) for the D1 side,
 * MockSqlStorage + DatabaseORM for the DO side (the
 * tests/storage-retention.test.ts shape).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseORM } from "../src/orm";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "../src/data/d1AuditEventAdapter";
import {
  agentReports,
  masJobOutcomes,
  masMemory,
  masMessages,
} from "../src/data/drizzleSchema";
import {
  createD1RetentionDb,
  createRetentionMemoryD1,
  createRetentionMessagesD1,
  createRetentionSettingsD1,
  d1SnapshotTables,
  dumpD1SnapshotTables,
  listReportBodyKeysD1,
  maybePruneJobOutcomesD1,
  pruneJobOutcomesD1,
  resolveRetentionD1,
  type RetentionD1Db,
} from "../src/data/d1RetentionAdapters";
import { runStorageRetention } from "@supra/sec/audit/storageRetention";
import { loadIdpProfileConfigAsync } from "@supra/sec/config/idpProfileConfig";
import {
  AUDIT_CHAIN_LAST_VERIFICATION_KEY,
  verifyStoredAuditChainAndAlertCheckpointedD1Async,
} from "../src/services/auditChainVerification";
import type { AuditEvent } from "../src/types";

const FIXED_NOW = new Date("2026-10-18T12:00:00.000Z").getTime();
const DAY = 86_400_000;
const isoDaysAgo = (days: number) => new Date(FIXED_NOW - days * DAY).toISOString();

let mock: MockD1Database;
let db: RetentionD1Db;
let orm: DatabaseORM;
let seq = 0;

async function seedD1Message(daysAgo: number): Promise<string> {
  const id = `d1msg_${seq++}`;
  await db.insert(masMessages).values({
    id,
    sessionId: "sess_retention_d1_7216",
    role: "user",
    content: `d1 message ${daysAgo}d old`,
    agent: "chat",
    createdAt: isoDaysAgo(daysAgo),
  });
  return id;
}

async function seedD1Memory(daysAgo: number): Promise<string> {
  const key = `d1mem_${seq++}`;
  await db.insert(masMemory).values({
    key,
    value: `memory ${daysAgo}d old`,
    updatedAt: isoDaysAgo(daysAgo),
  });
  return key;
}

async function seedD1JobOutcome(daysAgo: number): Promise<string> {
  const id = `d1job_${seq++}`;
  await db.insert(masJobOutcomes).values({
    id,
    kind: "test",
    status: "done",
    createdAt: isoDaysAgo(daysAgo),
  });
  return id;
}

async function seedD1Report(bodyR2Key: string | null): Promise<string> {
  const reportId = `d1rep_${seq++}`;
  await db.insert(agentReports).values({
    tenantId: "t1",
    workspaceId: "w1",
    reportId,
    runId: `run_${reportId}`,
    title: "test report",
    source: "test",
    summary: "summary",
    body: "{}",
    createdAtMs: FIXED_NOW,
    updatedAtMs: FIXED_NOW,
    version: 1,
    provenanceWriter: "test",
    provenanceSourceDo: "test",
    provenanceSourceVersion: "1",
    bodyR2Key,
  });
  return reportId;
}

function makeOrm(): DatabaseORM {
  const sql = new MockSqlStorage();
  const o = new DatabaseORM(sql);
  o.initializeSchema("sess_retention_d1_7216");
  return o;
}

beforeEach(() => {
  seq = 0;
  mock = new MockD1Database();
  db = createD1RetentionDb(mock as never);
  orm = makeOrm();
});

describe("D1 retention messages adapter (#7216)", () => {
  it("round-trips idsCreatedBefore + delete, oldest-first", async () => {
    const messages = createRetentionMessagesD1(db);
    const oldId = await seedD1Message(91);
    const olderId = await seedD1Message(120);
    await seedD1Message(10);

    const ids = await messages.idsCreatedBefore(isoDaysAgo(90), 10);
    // Oldest first: the 120d row before the 91d row; the fresh row absent.
    expect(ids).toEqual([olderId, oldId]);

    await messages.delete(oldId);
    const remaining = await messages.idsCreatedBefore(isoDaysAgo(90), 10);
    expect(remaining).toEqual([olderId]);
  });

  it("honors the limit", async () => {
    const messages = createRetentionMessagesD1(db);
    await seedD1Message(100);
    await seedD1Message(101);
    await seedD1Message(102);
    expect(await messages.idsCreatedBefore(isoDaysAgo(90), 2)).toHaveLength(2);
  });
});

describe("D1 retention memory adapter (#7216)", () => {
  it("round-trips keysUpdatedBefore + delete, oldest-first", async () => {
    const memory = createRetentionMemoryD1(db);
    const oldKey = await seedD1Memory(91);
    const olderKey = await seedD1Memory(120);
    await seedD1Memory(10);

    const keys = await memory.keysUpdatedBefore(isoDaysAgo(90), 10);
    expect(keys).toEqual([olderKey, oldKey]);

    await memory.delete(oldKey);
    expect(await memory.keysUpdatedBefore(isoDaysAgo(90), 10)).toEqual([olderKey]);
  });
});

describe("D1 retention settings adapter (#7216)", () => {
  it("round-trips get/set (upsert)", async () => {
    const settings = createRetentionSettingsD1(db);
    expect(await settings.get("missing-key")).toBeNull();
    await settings.set("k1", "v1");
    expect(await settings.get("k1")).toBe("v1");
    await settings.set("k1", "v2");
    expect(await settings.get("k1")).toBe("v2");
  });
});

describe("runStorageRetention with D1 legs (#7216)", () => {
  async function runPass(options: {
    messagesD1?: ReturnType<typeof createRetentionMessagesD1> | null;
    memoryD1?: ReturnType<typeof createRetentionMemoryD1> | null;
    maxPerRun?: number;
    memoryRetentionDays?: number;
  } = {}) {
    const d1Audit = new D1AuditEventStore(createD1AuditEventDb(mock as never));
    return runStorageRetention(orm, {
      now: () => FIXED_NOW,
      writeAuditEvent: async (record: AuditEvent) => {
        await d1Audit.create(record);
      },
      auditEvents: d1Audit,
      messagesD1: options.messagesD1 ?? null,
      memoryD1: options.memoryD1 ?? null,
      maxPerRun: options.maxPerRun,
      memoryRetentionDays: options.memoryRetentionDays,
    });
  }

  it("prunes D1 rows through the D1 legs while the DO legs prune only DO rows", async () => {
    await seedD1Message(91);
    const d1FreshMsg = await seedD1Message(10);
    await seedD1Memory(91);
    const d1FreshMem = await seedD1Memory(10);
    // DO-side rows, same ages: the DO legs prune these, the D1 legs must not count them.
    const doOldMsgId = `domsg_${seq++}`;
    orm.messages.create({
      id: doOldMsgId,
      sessionId: "sess_retention_d1_7216",
      role: "user",
      content: "do message 91d old",
      agent: "chat",
      createdAt: isoDaysAgo(91),
    });
    orm.memory.create({
      key: `domem_${seq++}`,
      value: "do memory 91d old",
      updatedAt: isoDaysAgo(91),
    });

    const res = await runPass({
      messagesD1: createRetentionMessagesD1(db),
      memoryD1: createRetentionMemoryD1(db),
      // The memory window defaults to 365d; the seeded rows are 91d
      // old, so pin the window to 90d for both memory legs.
      memoryRetentionDays: 90,
    });

    // DO leg counts only DO rows; D1 leg counts only D1 rows.
    expect(res.pruned).toBe(1);
    expect(res.d1MessagesPruned).toBe(1);
    expect(res.d1MessagesSkipped).toBe(false);
    expect(res.memoryPruned).toBe(1);
    expect(res.d1MemoryPruned).toBe(1);
    expect(res.d1MemorySkipped).toBe(false);
    // The D1 rows are gone; the fresh D1 rows survive.
    expect(await createRetentionMessagesD1(db).idsCreatedBefore(isoDaysAgo(90), 10)).toEqual([]);
    expect((await db.select().from(masMessages)).map((r) => r.id)).toEqual([
      d1FreshMsg,
    ]);
    expect((await db.select().from(masMemory)).map((r) => r.key)).toEqual([
      d1FreshMem,
    ]);
    expect(orm.messages.findById(doOldMsgId)).toBeNull();
  });

  it("skips the D1 legs (flagged) when no D1 ports are passed", async () => {
    await seedD1Message(91);
    await seedD1Memory(91);

    const res = await runPass();

    expect(res.d1MessagesPruned).toBe(0);
    expect(res.d1MessagesSkipped).toBe(true);
    expect(res.d1MemoryPruned).toBe(0);
    expect(res.d1MemorySkipped).toBe(true);
    // Nothing was pruned from D1 without the ports.
    expect(await db.select().from(masMessages)).toHaveLength(1);
    expect(await db.select().from(masMemory)).toHaveLength(1);
  });

  it("caps the D1 prune at maxPerRun", async () => {
    await seedD1Message(100);
    await seedD1Message(101);
    await seedD1Message(102);

    const res = await runPass({
      messagesD1: createRetentionMessagesD1(db),
      memoryD1: createRetentionMemoryD1(db),
      maxPerRun: 2,
    });

    expect(res.d1MessagesPruned).toBe(2);
    expect(await db.select().from(masMessages)).toHaveLength(1);
  });
});

describe("D1 job-outcomes prune (#7216)", () => {
  it("prunes by age, then caps to the newest rows", async () => {
    await seedD1JobOutcome(200);
    await seedD1JobOutcome(100);
    const fresh = await seedD1JobOutcome(10);

    const byAge = await pruneJobOutcomesD1(db, { retentionDays: 90 });
    expect(byAge.deletedByAge).toBe(2);
    expect(byAge.deletedByCap).toBe(0);
    expect((await db.select().from(masJobOutcomes)).map((r) => r.id)).toEqual([fresh]);

    // Cap: 3 old rows, keep 1 — the age leg takes all three (all
    // older than 90d), so the cap leg has nothing left to do.
    await seedD1JobOutcome(100);
    await seedD1JobOutcome(101);
    await seedD1JobOutcome(102);
    const capped = await pruneJobOutcomesD1(db, { retentionDays: 90, keepRows: 2 });
    expect(capped.deletedByAge).toBe(3);
    expect(capped.deletedByCap).toBe(0);
    expect((await db.select().from(masJobOutcomes)).map((r) => r.id)).toEqual([fresh]);
  });

  it("caps without an age prune when everything is fresh", async () => {
    const newest = await seedD1JobOutcome(1);
    await seedD1JobOutcome(2);
    await seedD1JobOutcome(3);

    const pruned = await pruneJobOutcomesD1(db, { retentionDays: 90, keepRows: 1 });
    expect(pruned.deletedByAge).toBe(0);
    expect(pruned.deletedByCap).toBe(2);
    expect((await db.select().from(masJobOutcomes)).map((r) => r.id)).toEqual([newest]);
  });

  it("maybePrune guards on the 24h watermark", async () => {
    await seedD1JobOutcome(100);
    // maybePrune mirrors the DO store's boolean contract: true =
    // pruned (watermark stamped), false = skipped or failed.
    const first = await maybePruneJobOutcomesD1(db, FIXED_NOW);
    expect(first).toBe(true);

    // A second call inside the interval is skipped, not re-run.
    await seedD1JobOutcome(101);
    const second = await maybePruneJobOutcomesD1(db, FIXED_NOW);
    expect(second).toBe(false);
    expect(await db.select().from(masJobOutcomes)).toHaveLength(1);
  });
});

describe("D1 report body keys (#7216)", () => {
  it("lists non-null body_r2_key values from D1 agent_reports", async () => {
    await seedD1Report("reports/a.json");
    await seedD1Report(null);
    await seedD1Report("reports/b.json");
    expect(await listReportBodyKeysD1(db)).toEqual([
      "reports/a.json",
      "reports/b.json",
    ]);
  });
});

describe("D1 snapshot enumeration/dump (#7216)", () => {
  it("enumerates the drizzle schema tables (single source of truth)", () => {
    const names = d1SnapshotTables().map((t) => t.name);
    expect(names).toContain("mas_messages");
    expect(names).toContain("mas_memory");
    expect(names).toContain("mas_settings");
    expect(names).toContain("mas_job_outcomes");
    expect(names).toContain("agent_reports");
    for (const name of names) expect(name).toMatch(/^[A-Za-z0-9_]+$/);
  });

  it("dumps a named subset with drizzle-mapped rows", async () => {
    const msgId = await seedD1Message(5);
    const memKey = await seedD1Memory(5);
    const subset = d1SnapshotTables().filter((t) =>
      ["mas_messages", "mas_memory"].includes(t.name),
    );
    const dumped = await dumpD1SnapshotTables(db, subset, 5001);
    // Schema enumeration order after the #7895 substrate allocation:
    // mas_memory (SupraKno) precedes mas_messages (SupraRec).
    expect(dumped.map((t) => t.table)).toEqual(["mas_memory", "mas_messages"]);
    const messages = dumped.find((t) => t.table === "mas_messages")!;
    expect(messages.rows).toHaveLength(1);
    expect((messages.rows[0] as Record<string, unknown>).id).toBe(msgId);
    // Drizzle-mapped camelCase, unlike the DO leg's raw snake_case rows.
    expect((messages.rows[0] as Record<string, unknown>).createdAt).toBe(
      isoDaysAgo(5),
    );
    const memory = dumped.find((t) => t.table === "mas_memory")!;
    expect((memory.rows[0] as Record<string, unknown>).key).toBe(memKey);
  });
});

describe("resolveRetentionD1 (#7216)", () => {
  it("returns the bundle when AGENT_DB is bound, null when unbound", () => {
    expect(resolveRetentionD1({ AGENT_DB: mock as never })).not.toBeNull();
    expect(resolveRetentionD1({})).toBeNull();
    expect(resolveRetentionD1({ AGENT_DB: undefined })).toBeNull();
  });
});

describe("D1 checkpointed audit-chain verification, async settings (#7216)", () => {
  function makeChain() {
    const store = new D1AuditEventStore(createD1AuditEventDb(mock as never));
    const settings = createRetentionSettingsD1(db);
    return { store, settings };
  }

  async function seedEvent(store: D1AuditEventStore, id: string): Promise<void> {
    await store.create({
      id,
      sessionId: "s1",
      type: "TEST_EVENT",
      agent: "orchestrator",
      payload: { n: id },
      createdAt: new Date().toISOString(),
    });
  }

  it("verifies from genesis and persists a d1 checkpoint in D1 settings", async () => {
    const { store, settings } = makeChain();
    await seedEvent(store, "e1");
    await seedEvent(store, "e2");

    const result = await verifyStoredAuditChainAndAlertCheckpointedD1Async(
      store,
      (key) => settings.get(key),
      (key, value) => settings.set(key, value),
    );

    expect(result).toMatchObject({
      valid: true,
      alertRecorded: false,
      windowed: false,
      rowsChecked: 2,
    });
    expect(result.checkpoint).toMatchObject({
      valid: true,
      rowsChecked: 2,
      tailRowId: 2,
      anchorKind: "genesis",
      chain: "d1",
    });
    const stored = JSON.parse(
      (await settings.get(AUDIT_CHAIN_LAST_VERIFICATION_KEY)) as string,
    ) as Record<string, unknown>;
    expect(stored.chain).toBe("d1");
  });

  it("verifies windowed on the second run and re-anchors on a DO checkpoint", async () => {
    const { store, settings } = makeChain();
    await seedEvent(store, "e1");
    await seedEvent(store, "e2");
    const run = () =>
      verifyStoredAuditChainAndAlertCheckpointedD1Async(
        store,
        (key) => settings.get(key),
        (key, value) => settings.set(key, value),
      );
    await run();
    await seedEvent(store, "e3");

    const second = await run();
    expect(second).toMatchObject({ valid: true, windowed: true, rowsChecked: 1 });
    expect(second.checkpoint).toMatchObject({
      tailRowId: 3,
      anchorKind: "checkpoint",
      chain: "d1",
    });

    // A stored DO-chain record is discarded: full re-verify from genesis.
    await settings.set(
      AUDIT_CHAIN_LAST_VERIFICATION_KEY,
      JSON.stringify({
        verifiedAt: new Date().toISOString(),
        valid: true,
        rowsChecked: 1,
        tailRowId: 1,
        tailHash: "deadbeef",
        anchorKind: "checkpoint",
        chain: "do",
      }),
    );
    const reanchored = await run();
    expect(reanchored).toMatchObject({
      valid: true,
      windowed: false,
      rowsChecked: 3,
    });
    expect(reanchored.checkpoint).toMatchObject({
      anchorKind: "genesis",
      chain: "d1",
    });
  });
});

describe("loadIdpProfileConfigAsync (#7216)", () => {
  it("loads D1 overrides and fails closed on invalid keys", async () => {
    const settings = createRetentionSettingsD1(db);
    const readSetting = (key: string) => settings.get(key);

    // No overrides: shipped defaults (retentionDays 0 = retain).
    expect(await loadIdpProfileConfigAsync(readSetting)).toMatchObject({
      retentionDays: 0,
      storeAll: true,
    });

    await settings.set("idp_profile.retention_days", "30");
    await settings.set(
      "idp_profile.attribute_set",
      JSON.stringify({ storeAll: false, excludedAttributes: ["email"] }),
    );
    const loaded = await loadIdpProfileConfigAsync(readSetting);
    expect(loaded).toMatchObject({
      retentionDays: 30,
      storeAll: false,
      excludedAttributes: ["email"],
    });

    // An unparsable attribute set falls back to the default, and never
    // poisons the retention-days override.
    await settings.set("idp_profile.attribute_set", "{not json");
    const fallback = await loadIdpProfileConfigAsync(readSetting);
    expect(fallback).toMatchObject({ retentionDays: 30, storeAll: true });
  });
});
