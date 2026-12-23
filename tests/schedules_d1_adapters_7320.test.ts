// @vitest-environment node
/**
 * Issue #7320 slice 2 — the two remaining schedules stores live in D1:
 *  - pending approvals: `pending_schedule_approvals` (migration 0000),
 *    via the D1 port — the DO KV-list home is gone, D1 starts empty,
 *    no rows are copied from the DO (NO-COPY).
 *  - tick history: `schedule_tick_history` (migration 0002), via the
 *    D1 tick adapter — append-only, reads capped at 50, newest first.
 *
 * Both ports fail closed when AGENT_DB is unbound (no DO fallback).
 * The kind is stored literally — the DO adapter collapsed every
 * non-goal kind to "sdk" on read; the D1 port does not.
 */
import { describe, it, expect } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createD1PendingScheduleApprovalPort } from "../src/supra/supratik/adapters/d1PendingScheduleApprovalsAdapter";
import { createD1ScheduleTickHistoryAdapter } from "../src/supra/supratik/adapters/d1ScheduleTickHistoryAdapter";
import type { PendingScheduleApproval } from "../src/services/agentScheduleCapability";
import type { ScheduleTick } from "../src/schedule";

const mockDb = () => new MockD1Database() as unknown as D1Database;

const approvalEntry = (
  overrides: Partial<PendingScheduleApproval> = {},
): PendingScheduleApproval => ({
  id: "pending-1",
  kind: "workflow-stage",
  requestedBy: "OpenAIMP",
  agentId: "agent-1",
  requestedAt: "2026-12-08T10:00:00.000Z",
  definition: { jobId: "job-1", nodePath: "stage-1" },
  approvalReasons: ["budget crossed the threshold"],
  status: "pending",
  ...overrides,
});

const tick = (timestamp: string, goalsEvaluated = 1): ScheduleTick => ({
  timestamp,
  goalsEvaluated,
  jobsCreated: 0,
  jobsSkipped: 0,
  errors: [],
});

describe("D1 pending-approvals port (#7320 slice 2)", () => {
  it("load starts empty on a fresh D1 (NO-COPY: nothing is seeded)", async () => {
    const port = createD1PendingScheduleApprovalPort({ d1: mockDb() });
    expect(await port.load()).toEqual([]);
  });

  it("insert then load round-trips the literal kind (no sdk collapse)", async () => {
    const port = createD1PendingScheduleApprovalPort({ d1: mockDb() });
    await port.insert(approvalEntry({ id: "pending-ws", kind: "workflow-stage" }));
    await port.insert(approvalEntry({ id: "pending-loop", kind: "agentic-loop" }));
    const rows = await port.load();
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.kind)).toEqual(["workflow-stage", "agentic-loop"]);
    expect(rows[0]).toMatchObject({
      id: "pending-ws",
      requestedBy: "OpenAIMP",
      definition: { jobId: "job-1", nodePath: "stage-1" },
      approvalReasons: ["budget crossed the threshold"],
      status: "pending",
    });
  });

  it("duplicate insert rejects with the list-helper message", async () => {
    const port = createD1PendingScheduleApprovalPort({ d1: mockDb() });
    await port.insert(approvalEntry());
    await expect(port.insert(approvalEntry())).rejects.toThrow(
      "A pending approval with id 'pending-1' already exists.",
    );
  });

  it("decide approves a pending row once and returns it stamped", async () => {
    const port = createD1PendingScheduleApprovalPort({ d1: mockDb() });
    await port.insert(approvalEntry());
    const decided = await port.decide(
      "pending-1",
      "approved",
      "approver",
      "2026-12-08T11:00:00.000Z",
    );
    expect(decided).toMatchObject({
      id: "pending-1",
      status: "approved",
      decidedBy: "approver",
      decidedAt: "2026-12-08T11:00:00.000Z",
    });
    expect((await port.load())[0].status).toBe("approved");
  });

  it("decide on an already-decided row rejects", async () => {
    const port = createD1PendingScheduleApprovalPort({ d1: mockDb() });
    await port.insert(approvalEntry());
    await port.decide("pending-1", "rejected", "approver", "2026-12-08T11:00:00.000Z");
    await expect(
      port.decide("pending-1", "approved", "approver", "2026-12-08T11:01:00.000Z"),
    ).rejects.toThrow("Pending approval 'pending-1' is already decided (rejected).");
  });

  it("decide on a missing id rejects", async () => {
    const port = createD1PendingScheduleApprovalPort({ d1: mockDb() });
    await expect(
      port.decide("pending-nope", "approved", "approver", "2026-12-08T11:00:00.000Z"),
    ).rejects.toThrow("No pending approval with id 'pending-nope'.");
  });

  it("fail-closed: unbound AGENT_DB throws, no DO fallback", () => {
    expect(() =>
      createD1PendingScheduleApprovalPort({ d1: undefined }),
    ).toThrow("Pending approvals unavailable: AGENT_DB is not bound on this host.");
  });
});

describe("D1 schedule tick history (#7320 slice 2)", () => {
  it("listRecent starts empty on a fresh D1 (NO-COPY: nothing is seeded)", async () => {
    const store = createD1ScheduleTickHistoryAdapter({ d1: mockDb() });
    expect(await store.listRecent(20)).toEqual([]);
  });

  it("record then listRecent returns newest first", async () => {
    const store = createD1ScheduleTickHistoryAdapter({ d1: mockDb() });
    await store.recordTick(tick("2026-12-08T10:00:00.000Z", 1));
    await store.recordTick(tick("2026-12-08T10:30:00.000Z", 2));
    await store.recordTick(tick("2026-12-08T11:00:00.000Z", 0));
    const rows = await store.listRecent(20);
    expect(rows.map((row) => row.timestamp)).toEqual([
      "2026-12-08T11:00:00.000Z",
      "2026-12-08T10:30:00.000Z",
      "2026-12-08T10:00:00.000Z",
    ]);
    expect(rows[0]).toMatchObject({ goalsEvaluated: 0, jobsCreated: 0, errors: [] });
  });

  it("listRecent caps at 50 (the cap the DO list applied)", async () => {
    const store = createD1ScheduleTickHistoryAdapter({ d1: mockDb() });
    for (let i = 0; i < 55; i++) {
      await store.recordTick(
        tick(`2026-12-08T${String(Math.floor(i / 2)).padStart(2, "0")}:${String((i % 2) * 30).padStart(2, "0")}:00.000Z`, i),
      );
    }
    expect(await store.listRecent(100)).toHaveLength(50);
  });

  it("listRecent respects a smaller limit", async () => {
    const store = createD1ScheduleTickHistoryAdapter({ d1: mockDb() });
    for (let i = 0; i < 5; i++) {
      await store.recordTick(tick(`2026-12-08T10:0${i}:00.000Z`, i));
    }
    expect(await store.listRecent(2)).toHaveLength(2);
  });

  it("fail-closed: unbound AGENT_DB throws, no DO fallback", () => {
    expect(() =>
      createD1ScheduleTickHistoryAdapter({ d1: undefined }),
    ).toThrow("Schedule tick history unavailable: AGENT_DB is not bound on this host.");
  });
});
