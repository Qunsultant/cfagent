/**
 * Issue #255 (Assessment P1, part of #143): mas_messages retention.
 *
 * The scheduled() handler's nightly cron triggers
 * runStorageRetention() against the Orchestrator agent's DatabaseORM
 * (see src/supra/suprasec/core/audit/storageRetention.ts). Rows older than the window go
 * away oldest-first in bounded batches with a per-run cap, and one
 * mas_events row records each run.
 *
 * Harness: FakeD1Database + DatabaseORM (tests/mock-sql.ts). The mock was
 * extended (issue #255) to support <, >, <=, >= in WHERE so the retention
 * cutoff predicate behaves like real SQLite.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseORM } from "../src/orm";
import { FakeD1Database } from "./helpers/fakeD1";
import { STORAGE_RETENTION_DEFAULT_DAYS, resolveRetentionDays, runStorageRetention, type StorageRetentionOptions } from "@supra/sec/audit/storageRetention";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "../src/data/d1AuditEventAdapter";
import type { AuditEvent } from "../src/types";

const FIXED_NOW = new Date("2026-10-18T12:00:00.000Z").getTime();
const DAY = 86_400_000;
const isoDaysAgo = (days: number) => new Date(FIXED_NOW - days * DAY).toISOString();

let orm: DatabaseORM;
let seq = 0;
// #6102: the summary row lands in D1 now — one shared mock per test
// plus the writer the pass requires (fail-closed without it).
let d1: { mock: MockD1Database; store: D1AuditEventStore };
let writer: (record: AuditEvent) => Promise<void>;

async function runPass(
  o: DatabaseORM,
  options: Omit<StorageRetentionOptions, "writeAuditEvent" | "auditEvents"> = {},
) {
  return runStorageRetention(o, {
    ...options,
    writeAuditEvent: writer,
    auditEvents: d1.store,
  });
}

function makeOrm(): DatabaseORM {
  const sql = new FakeD1Database();
  const o = new DatabaseORM(sql as never);
  return o;
}

async function seedMessage(daysAgo: number): string {
  const id = `msg_${seq++}`;
  await orm.messages.create({
    id,
    sessionId: "sess_retention_test",
    role: "user",
    content: `message ${daysAgo}d old`,
    agent: "chat",
    createdAt: isoDaysAgo(daysAgo),
  });
  return id;
}

beforeEach(() => {
  seq = 0;
  orm = makeOrm();
  const mock = new MockD1Database();
  d1 = { mock, store: new D1AuditEventStore(createD1AuditEventDb(mock as never)) };
  writer = async (record: AuditEvent) => {
    await d1.store.create(record);
  };
});

describe("resolveRetentionDays", () => {
  it("defaults to 90 when unset, blank, or unparseable", async () => {
    expect(resolveRetentionDays(undefined)).toBe(STORAGE_RETENTION_DEFAULT_DAYS);
    expect(resolveRetentionDays(null)).toBe(STORAGE_RETENTION_DEFAULT_DAYS);
    expect(resolveRetentionDays("")).toBe(STORAGE_RETENTION_DEFAULT_DAYS);
    expect(resolveRetentionDays("not-a-number")).toBe(STORAGE_RETENTION_DEFAULT_DAYS);
  });
  it("parses string values", async () => {
    expect(resolveRetentionDays("30")).toBe(30);
  });
  it("passes numbers through and honors <= 0 as 'disabled'", async () => {
    expect(resolveRetentionDays(7)).toBe(7);
    expect(resolveRetentionDays(0)).toBe(0);
    expect(resolveRetentionDays(-1)).toBe(-1);
  });
});

describe("runStorageRetention", () => {
  it("prunes rows older than the default 90d window and keeps fresh rows", async () => {
    const oldId = await seedMessage(91);
    const freshId1 = await seedMessage(10);
    const freshId2 = await seedMessage(1);

    const res = await runPass(orm, { now: () => FIXED_NOW });

    expect(res.skipped).toBe(false);
    expect(res.pruned).toBe(1);
    expect(res.windowDays).toBe(90);
    expect(res.cutoffIso).toBe(isoDaysAgo(90));
    expect(await orm.messages.findById(oldId)).toBeNull();
    expect(await orm.messages.findById(freshId1)).not.toBeNull();
    expect(await orm.messages.findById(freshId2)).not.toBeNull();
  });

  it("never deletes an unexpired row: a row exactly at the cutoff survives (#2928)", async () => {
    const atCutoffId = await seedMessage(90);
    const olderId = await seedMessage(91);
    const freshId = await seedMessage(10);

    const res = await runPass(orm, { now: () => FIXED_NOW });

    expect(res.pruned).toBe(1);
    expect(res.cutoffIso).toBe(isoDaysAgo(90));
    expect(await orm.messages.findById(olderId)).toBeNull();
    expect(await orm.messages.findById(atCutoffId)).not.toBeNull();
    expect(await orm.messages.findById(freshId)).not.toBeNull();
  });

  it("honors a custom window", async () => {
    const oldId = await seedMessage(40);
    const freshId = await seedMessage(20);

    const res = await runPass(orm, { retentionDays: 30, now: () => FIXED_NOW });

    expect(res.pruned).toBe(1);
    expect(await orm.messages.findById(oldId)).toBeNull();
    expect(await orm.messages.findById(freshId)).not.toBeNull();
  });

  it("prunes oldest first across batches", async () => {
    for (const d of [200, 150, 120, 100]) await seedMessage(d);
    const freshId = await seedMessage(5);

    const res = await runPass(orm, {
      now: () => FIXED_NOW,
      batchSize: 2,
      maxPerRun: 100,
    });

    expect(res.pruned).toBe(4);
    expect(res.capped).toBe(false);
    expect(await orm.messages.count()).toBe(1);
    expect(await orm.messages.findById(freshId)).not.toBeNull();
  });

  it("respects the per-run cap and flags it", async () => {
    for (let i = 0; i < 5; i++) await seedMessage(100 + i);

    const first = await runPass(orm, {
      now: () => FIXED_NOW,
      maxPerRun: 3,
    });
    expect(first.pruned).toBe(3);
    expect(first.capped).toBe(true);
    expect(await orm.messages.count()).toBe(2);

    const second = await runPass(orm, {
      now: () => FIXED_NOW,
      maxPerRun: 3,
    });
    expect(second.pruned).toBe(2);
    expect(second.capped).toBe(false);
    expect(await orm.messages.count()).toBe(0);
  });

  it("is disabled when the window is <= 0: nothing touched, no audit event", async () => {
    const id1 = await seedMessage(300);
    const id2 = await seedMessage(1);

    for (const window of [0, -5]) {
      const res = await runPass(orm, { retentionDays: window, now: () => FIXED_NOW });
      expect(res.skipped).toBe(true);
      expect(res.pruned).toBe(0);
      expect(res.cutoffIso).toBeNull();
    }
    expect(await orm.messages.findById(id1)).not.toBeNull();
    expect(await orm.messages.findById(id2)).not.toBeNull();
    expect(
      await d1.store.findMany({ where: { type: "STORAGE_RETENTION" } })
    ).toHaveLength(0);
  });

  it("records one mas_events row per run with the run summary", async () => {
    await seedMessage(95);
    await seedMessage(2);

    const res = await runPass(orm, { now: () => FIXED_NOW });

    // #6102: the summary row lands in D1 now.
    const events = await d1.store.findMany({ where: { type: "STORAGE_RETENTION" } });
    expect(events).toHaveLength(1);
    const [ev] = events;
    expect(ev.agent).toBe("orchestrator");
    expect(ev.sessionId).toBe("system");
    // #2178 S1: stored payload is JSON text — parse the stored form.
    const payload = JSON.parse(ev.payload as unknown as string) as Record<string, unknown>;
    expect(payload.pruned).toBe(1);
    expect(payload.windowDays).toBe(90);
    expect(payload.cutoffIso).toBe(res.cutoffIso);
    expect(payload.capped).toBe(false);
    expect(ev.id).toMatch(/^retention_/);
  });

  it("still records an audit event when nothing was pruned", async () => {
    await seedMessage(1);

    const res = await runPass(orm, { now: () => FIXED_NOW });

    expect(res.pruned).toBe(0);
    // #6102: the summary row lands in D1 now.
    const events = await d1.store.findMany({ where: { type: "STORAGE_RETENTION" } });
    expect(events).toHaveLength(1);
    expect((JSON.parse(events[0].payload as unknown as string) as Record<string, unknown>).pruned).toBe(0);
  });
});
