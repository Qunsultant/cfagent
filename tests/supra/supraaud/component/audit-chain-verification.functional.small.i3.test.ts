/**
 * Issue #2437 — checkpointed audit-chain verification.
 *
 * The nightly retention pass verifies the mas_events chain (#3156), but the
 * result was never persisted and every run did an unbounded full-table
 * scan. This pins the checkpointed replacement: the first run establishes
 * a genesis-anchored checkpoint in mas_settings, later runs read only the
 * post-checkpoint window, a tampered window row fails loud with an alert
 * and does NOT advance the checkpoint, and the GET status route surfaces
 * the persisted record.
 */
import { describe, it, expect, vi } from "vitest";
import { MockD1Database } from "../../../mock-d1";
import { DatabaseORM } from "../../../../src/orm";
import type { AuditEvent } from "../../../../src/types";
import { diagnoseAuditChainWindow } from "@supra/sec/audit/auditChain";
import {
  AUDIT_CHAIN_LAST_VERIFICATION_KEY,
  parseAuditChainVerificationRecord,
  verifyStoredAuditChainAndAlertCheckpointedD1Async,
} from "@supra/aud";
import { createAuditEventAdapter } from "@supra/aud";
import { createSettingsPort } from "../../../../src/data/createSettingsPorts";
import type { AsyncEventLogPort } from "../../../../src/data/asyncEventLogPorts";
import { handleAuditRoutes, type AuditRouteDeps } from "../../../../src/server/routes/handlers/audit";

function makeOrm() {
  const db = new MockD1Database();
  const orm = new DatabaseORM(db as never);
  const events = createAuditEventAdapter({ AGENT_DB: db })!;
  const settings = createSettingsPort(db as never);
  const verify = () =>
    verifyStoredAuditChainAndAlertCheckpointedD1Async(
      events,
      (key) => settings.get(key),
      (key, value) => settings.set(key, value),
    );
  const execSql = (q: string, ...args: unknown[]) =>
    db.sqlite.prepare(q).run(...(args as never[]));
  return { db, orm, events, settings, verify, execSql };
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

async function chainRows(events: AsyncEventLogPort) {
  return (await events.readChainWindow(0)).map((r) => ({
    id: r.id,
    sessionId: r.sessionId,
    type: r.type,
    agent: r.agent,
    payload: typeof r.payload === "string" ? r.payload : JSON.stringify(r.payload ?? {}),
    createdAt: r.createdAt,
    previousEventHash: r.previousEventHash ?? null,
    eventHash: r.eventHash ?? "",
  }));
}

async function tamperAlerts(
  events: AsyncEventLogPort,
): Promise<Array<{ payload: Record<string, unknown> }>> {
  return (await events.findMany({}))
    .filter((r) => r.type === "audit.tamper_detected")
    .map((r) => ({
      payload:
        typeof r.payload === "string"
          ? (JSON.parse(r.payload) as Record<string, unknown>)
          : (r.payload as Record<string, unknown>),
    }));
}

async function storedRecord(settings: ReturnType<typeof createSettingsPort>) {
  return parseAuditChainVerificationRecord(
    await settings.get(AUDIT_CHAIN_LAST_VERIFICATION_KEY),
  );
}

describe("audit chain window diagnosis (#2437)", () => {
  it("anchors on the given tail hash instead of genesis", async () => {
    const { events } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await events.create(event("a3", "followup.schedule_failed", { jobId: "j1" }));
    const rows = await chainRows(events);
    // The tail window [a2, a3] verifies against a1's hash.
    expect(diagnoseAuditChainWindow(rows.slice(1), rows[0].eventHash)).toEqual({
      valid: true,
      brokenIndex: null,
      reason: null,
    });
    // A wrong anchor fails at the first window row.
    const wrong = diagnoseAuditChainWindow(rows.slice(1), "deadbeef");
    expect(wrong.valid).toBe(false);
    expect(wrong.brokenIndex).toBe(0);
    expect(wrong.reason).toMatch(/previousEventHash mismatch/);
    // A null anchor is the genesis case, identical to the full walk.
    expect(diagnoseAuditChainWindow(rows, null)).toEqual({
      valid: true,
      brokenIndex: null,
      reason: null,
    });
  });
});

describe("checkpointed verification (#2437)", () => {
  it("first run establishes a genesis checkpoint with the tail position", async () => {
    const { events, settings, verify, execSql } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await events.create(event("a3", "followup.schedule_failed", { jobId: "j1" }));
    const result = await verify();
    expect(result.valid).toBe(true);
    expect(result.windowed).toBe(false);
    expect(result.rowsChecked).toBe(3);
    expect(result.alertRecorded).toBe(false);
    expect(result.checkpoint.valid).toBe(true);
    expect(result.checkpoint.anchorKind).toBe("genesis");
    expect(result.checkpoint.tailRowId).toBe(3);
    const rows = await chainRows(events);
    expect(result.checkpoint.tailHash).toBe(rows[2].eventHash);
    // The record is persisted: a later read finds the same checkpoint.
    expect(await storedRecord(settings)).toMatchObject({
      valid: true,
      rowsChecked: 3,
      tailRowId: 3,
      tailHash: rows[2].eventHash,
      anchorKind: "genesis",
    });
  });

  it("later runs read only the post-checkpoint window", async () => {
    const { events, settings, verify, execSql } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await events.create(event("a3", "followup.schedule_failed", { jobId: "j1" }));
    await verify();
    await events.create(event("a4", "goal_screen.workflow_submitted", { jobId: "j2" }));
    await events.create(event("a5", "goal_screen.run_failed", { jobId: "j2" }));

    const windowSpy = vi.spyOn(events, "readChainWindow");
    const result = await verify();
    expect(result.valid).toBe(true);
    expect(result.windowed).toBe(true);
    expect(result.rowsChecked).toBe(2);
    expect(result.checkpoint.anchorKind).toBe("checkpoint");
    expect(result.checkpoint.tailRowId).toBe(5);
    // The only mas_events read is the bounded window query, bound to the
    // checkpoint tail — no full-table scan on the second run.
    expect(windowSpy).toHaveBeenCalledTimes(1);
    expect(windowSpy).toHaveBeenCalledWith(3);
    windowSpy.mockRestore();
    const rows = await chainRows(events);
    expect(result.checkpoint.tailHash).toBe(rows[4].eventHash);
  });

  it("an empty window verifies clean and refreshes verifiedAt without moving the tail", async () => {
    const { events, settings, verify, execSql } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    const first = await verify();
    const second = await verify();
    expect(second.valid).toBe(true);
    expect(second.windowed).toBe(true);
    expect(second.rowsChecked).toBe(0);
    expect(second.checkpoint.tailRowId).toBe(first.checkpoint.tailRowId);
    expect(second.checkpoint.tailHash).toBe(first.checkpoint.tailHash);
    expect(second.checkpoint.verifiedAt >= first.checkpoint.verifiedAt).toBe(true);
  });

  it("sabotage: a tampered window row fails loud, alerts, and does NOT advance the checkpoint", async () => {
    const { events, settings, verify, execSql } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await events.create(event("a3", "followup.schedule_failed", { jobId: "j1" }));
    const first = await verify();
    await events.create(event("a4", "goal_screen.workflow_submitted", { jobId: "j2" }));
    await events.create(event("a5", "goal_screen.run_failed", { jobId: "j2" }));
    execSql(
      `UPDATE mas_events SET payload = ? WHERE id = ?`,
      JSON.stringify({ jobId: "tampered" }),
      "a5",
    );
    const result = await verify();
    expect(result.valid).toBe(false);
    expect(result.windowed).toBe(true);
    expect(result.alertRecorded).toBe(true);
    expect(result.alertId).toMatch(/^tamper_/);
    // brokenIndex is window-relative (a5 is the second window row);
    // brokenRowId names the exact row for the runbook.
    expect(result.brokenIndex).toBe(1);
    expect(result.checkpoint.brokenRowId).toBe(5);
    expect(result.checkpoint.valid).toBe(false);
    // The checkpoint tail is NOT advanced past the break.
    expect(result.checkpoint.tailRowId).toBe(first.checkpoint.tailRowId);
    expect(result.checkpoint.tailHash).toBe(first.checkpoint.tailHash);
    // The alert row itself is recorded on the chain.
    const alerts = await tamperAlerts(events);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].payload.brokenIndex).toBe(1);
    expect(String(alerts[0].payload.reason)).toMatch(/hash/i);
    // The persisted record is the failed attempt at the old tail.
    expect(await storedRecord(settings)).toMatchObject({
      valid: false,
      tailRowId: 3,
      brokenRowId: 5,
    });
  });

  it("a corrupt stored checkpoint falls back to a full verification", async () => {
    const { events, settings, verify, execSql } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await verify();
    await settings.set(AUDIT_CHAIN_LAST_VERIFICATION_KEY, "not-json{");
    const result = await verify();
    expect(result.valid).toBe(true);
    expect(result.windowed).toBe(false);
    expect(result.checkpoint.anchorKind).toBe("genesis");
    expect(result.checkpoint.tailRowId).toBe(2);
  });

  it("genesis-pruned first run fails strict: no second genesis is invented", async () => {
    const { events, settings, verify, execSql } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await events.create(event("a3", "followup.schedule_failed", { jobId: "j1" }));
    // The retention prune deleted the genesis row before any checkpoint
    // existed: the surviving chain's first row links to a deleted
    // predecessor, so the prefix is unverifiable — a loud failure, not a
    // silent re-anchor.
    execSql(`DELETE FROM mas_events WHERE id = ?`, "a1");
    const result = await verify();
    expect(result.valid).toBe(false);
    expect(result.alertRecorded).toBe(true);
    expect(result.checkpoint.tailRowId).toBeNull();
  });
});

describe("window read (#2437)", () => {
  it("reads only rows after the given rowid, in insertion order", async () => {
    const { events, settings, verify, execSql } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await events.create(event("a3", "followup.schedule_failed", { jobId: "j1" }));
    const window = await events.readChainWindow(1);
    expect(window.map((r) => r.id)).toEqual(["a2", "a3"]);
    expect(window.map((r) => r.rowid)).toEqual([2, 3]);
    expect(await events.readChainWindow(3)).toEqual([]);
  });
});

describe("checkpoint record parse (#2437)", () => {
  it("round-trips a valid record and rejects corrupt values", async () => {
    const record = {
      verifiedAt: "2026-11-17T10:00:00.000Z",
      valid: true,
      rowsChecked: 3,
      tailRowId: 3,
      tailHash: "abc",
      anchorKind: "genesis",
      brokenIndex: null,
      brokenRowId: null,
      reason: null,
      chain: "d1",
    };
    expect(parseAuditChainVerificationRecord(JSON.stringify(record))).toEqual(record);
    expect(parseAuditChainVerificationRecord(null)).toBeNull();
    expect(parseAuditChainVerificationRecord("not-json{")).toBeNull();
    expect(parseAuditChainVerificationRecord(JSON.stringify({ ...record, tailRowId: "3" }))).toBeNull();
    expect(parseAuditChainVerificationRecord(JSON.stringify({ ...record, anchorKind: "surviving" }))).toBeNull();
    expect(parseAuditChainVerificationRecord(JSON.stringify({ valid: true }))).toBeNull();
    // #6102: a record without a chain marker predates the D1 cutover —
    // it is not a D1 checkpoint (the D1 verifier re-anchors from genesis).
    const { chain: _dropped, ...preCutover } = record;
    expect(parseAuditChainVerificationRecord(JSON.stringify(preCutover))).toBeNull();
    expect(parseAuditChainVerificationRecord(JSON.stringify({ ...record, chain: "do" }))).toEqual({
      ...record,
      chain: "do",
    });
  });
});

describe("GET /api/audit/chain-verification (#2437)", () => {
  const auditCtx = (db: MockD1Database, orm: DatabaseORM): AuditRouteDeps =>
    ({
      getOrm: () => orm,
      env: { AGENT_DB: db },
      audit: vi.fn(),
      recordAudit: vi.fn(),
    }) as unknown as AuditRouteDeps;

  const get = (path: string) =>
    new Request(`https://agent.internal${path}`, { method: "GET" });

  it("reports never verified when no checkpoint exists", async () => {
    const { db, orm, events, verify } = makeOrm();
    const res = await handleAuditRoutes(
      undefined,
      undefined,
      auditCtx(db, orm),
      get("/api/audit/chain-verification"),
      new URL("https://agent.internal/api/audit/chain-verification"),
      "/api/audit/chain-verification",
      "s1",
    );
    expect((res as Response).status).toBe(200);
    expect(await (res as Response).json()).toEqual({
      verified: false,
      reason: "never verified",
    });
  });

  it("returns the persisted record after a verification run", async () => {
    const { db, orm, events, verify } = makeOrm();
    await events.create(event("a1", "goal_screen.workflow_submitted", { jobId: "j1" }));
    await events.create(event("a2", "goal_screen.run_failed", { jobId: "j1" }));
    await verify();
    const res = await handleAuditRoutes(
      undefined,
      undefined,
      auditCtx(db, orm),
      get("/api/audit/chain-verification"),
      new URL("https://agent.internal/api/audit/chain-verification"),
      "/api/audit/chain-verification",
      "s1",
    );
    expect((res as Response).status).toBe(200);
    const body = (await (res as Response).json()) as Record<string, unknown>;
    expect(body).toMatchObject({ verified: true, valid: true, tailRowId: 2, rowsChecked: 2 });
  });
});
