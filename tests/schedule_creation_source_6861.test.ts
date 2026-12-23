/**
 * Issue #6861 slice 1 — one schedule-creation path, enforced.
 *
 * A schedule row is created only with a recorded source (kind +
 * job identity + arming origin): the shared ID helper mints
 * generated row ids, the unified creators refuse a row with no
 * source, and the heartbeat alarm carries its source at arming
 * and in the display rule. Legacy rows already stored without a
 * source are untouched — this refuses creation, it never rewrites
 * history.
 */
import { describe, expect, it } from "vitest";
import {
  buildScheduleProvenance,
  generateScheduleId,
  HEARTBEAT_ALARM_ORIGIN,
  stampScheduleProvenance,
  systemProvenance,
} from "../src/services/consolidatedScheduling";
import { agentScheduleProvenance } from "../src/services/agentScheduleCapability";
import { createGoalScheduleService } from "../src/supra/supratik/core/goalScheduleService";
import {
  createWorkflowStageSchedule,
  pausedScreenScheduleToRecord,
  pausedWorkflowStageScheduleToRecord,
  requireScheduleSource,
  resolveScheduleSource,
} from "../src/services/unifiedScheduleManagement";
import type { UnifiedScheduleRecord } from "../src/supra/supratik/ports/unifiedSchedulePorts";
import type { Env } from "../src/types";

function userPayload(login: string): Record<string, unknown> {
  return {
    universe: "NASDAQ100",
    provenance: buildScheduleProvenance({ origin: "user", createdBy: login }),
  };
}

describe("generateScheduleId (#6861 slice 1)", () => {
  it("mints platform-wide generated ids: sch_ plus a UUID, unique per call", () => {
    const first = generateScheduleId();
    const second = generateScheduleId();
    expect(first).toMatch(/^sch_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(second).toMatch(/^sch_/);
    expect(second).not.toBe(first);
  });
});

describe("heartbeat source (#6861 slice 1)", () => {
  it("the live heartbeat row reads System / onCron / heartbeat alarm, with or without the stamp", () => {
    // The live MOwF6uim7 row was armed with an empty payload: the
    // callback names the job, so the row reads its source anyway.
    expect(
      resolveScheduleSource({ id: "MOwF6uim7", callback: "onCron", payload: {} }),
    ).toEqual({ kind: "system", job: "onCron", origin: "heartbeat alarm" });
    // A newly armed row carries the stamped system provenance for
    // the same origin; the display triple is identical.
    const stamped = stampScheduleProvenance({}, systemProvenance(HEARTBEAT_ALARM_ORIGIN));
    expect(
      resolveScheduleSource({ id: "sch_new-heartbeat", callback: "onCron", payload: stamped }),
    ).toEqual({ kind: "system", job: "onCron", origin: "heartbeat alarm" });
    expect(HEARTBEAT_ALARM_ORIGIN).toBe("heartbeat alarm");
  });

  it("a row with no callback identity and no provenance still reads Unknown (control)", () => {
    expect(
      resolveScheduleSource({ id: "row-x", callback: "no-such-callback", payload: {} }),
    ).toEqual({ kind: "unknown", job: "no-such-callback", origin: "not recorded" });
  });
});

describe("requireScheduleSource (#6861 slice 1)", () => {
  it("refuses a row with no source", () => {
    expect(() =>
      requireScheduleSource({ id: "row-x", kind: "screen", callback: "autonomousMarketScreen", payload: {} }),
    ).toThrow(/recorded source/i);
  });

  it("refuses a row whose kind and job resolve but whose origin is not recorded", () => {
    // A workflow stage names its kind and job from the jobId, but
    // without provenance its origin is "not recorded" — that is
    // not a complete source.
    expect(() =>
      requireScheduleSource({
        id: "row-stage",
        kind: "workflow-stage",
        callback: "runWorkflowStage",
        jobId: "jobdef:demo",
        payload: { jobId: "jobdef:demo" },
      }),
    ).toThrow(/recorded source/i);
    // Same for a pipeline job without provenance.
    expect(() =>
      requireScheduleSource({
        id: "row-pipe",
        kind: "screen",
        callback: "runPipelineJobSchedule",
        payload: { jobId: "jobdef:demo" },
      }),
    ).toThrow(/recorded source/i);
  });

  it("accepts a stamped source in each origin, and the seeded structural rule", () => {
    expect(
      requireScheduleSource({
        id: "row-user",
        kind: "screen",
        callback: "autonomousMarketScreen",
        payload: userPayload("alice"),
      }),
    ).toEqual({ kind: "user-created", job: "autonomousMarketScreen", origin: "user alice" });
    expect(
      requireScheduleSource({
        id: "row-agent",
        kind: "screen",
        callback: "autonomousMarketScreen",
        payload: { provenance: agentScheduleProvenance("nlq", "alice", "2026-12-05T00:00:00.000Z") },
      }),
    ).toEqual({
      kind: "agent-created",
      job: "autonomousMarketScreen",
      origin: "agent nlq",
      agent: "nlq",
    });
    expect(
      requireScheduleSource({
        id: "row-system",
        kind: "screen",
        callback: "autonomousMarketScreen",
        payload: { provenance: systemProvenance("strategy-scan-baseline") },
      }),
    ).toEqual({
      kind: "system",
      job: "autonomousMarketScreen",
      origin: "system · strategy-scan-baseline",
    });
    expect(
      requireScheduleSource({ id: "opportunity-hunt", kind: "goal", operation: "search.opportunity_hunt" }),
    ).toEqual({ kind: "seeded", job: "opportunity-hunt", origin: "ScheduledAgent tick", agent: "ScheduledAgent" });
    expect(
      requireScheduleSource({
        id: "row-stage",
        kind: "workflow-stage",
        callback: "runWorkflowStage",
        jobId: "jobdef:demo",
        payload: {
          jobId: "jobdef:demo",
          provenance: agentScheduleProvenance("schedules-api", "alice", "2026-12-05T00:00:00.000Z"),
        },
      }),
    ).toEqual({ kind: "workflow", job: "jobdef:demo", origin: "agent schedules-api", workflow: "jobdef:demo" });
  });
});

describe("paused record builders (#6861 slice 1)", () => {
  it("refuse a screen record with no source, mint a sch_ id with one", () => {
    expect(() =>
      pausedScreenScheduleToRecord(
        { callback: "autonomousMarketScreen", type: "interval", intervalSeconds: 3600, payload: {}, ownerLogin: "alice" },
        "2026-12-05T00:00:00.000Z",
      ),
    ).toThrow(/recorded source/i);
    const record = pausedScreenScheduleToRecord(
      {
        callback: "autonomousMarketScreen",
        type: "interval",
        intervalSeconds: 3600,
        payload: userPayload("alice"),
        ownerLogin: "alice",
      },
      "2026-12-05T00:00:00.000Z",
    );
    expect(record.id).toMatch(/^sch_/);
    expect(record.kind).toBe("screen");
    expect(record.state).toBe("paused");
    expect(
      resolveScheduleSource({
        id: record.id,
        kind: record.kind,
        callback: record.callback,
        payload: (record.definition as Record<string, unknown>).payload,
      }),
    ).toEqual({ kind: "user-created", job: "autonomousMarketScreen", origin: "user alice" });
  });

  it("refuse a workflow-stage record with no provenance, mint a sch_ id with one", () => {
    const base = {
      jobId: "jobdef:demo",
      nodePath: "root.stage",
      stageId: "stage",
      callback: "runWorkflowStage",
      timing: { type: "cron", cron: "0 6 * * *" } as const,
      ownerLogin: "alice",
    };
    expect(() =>
      pausedWorkflowStageScheduleToRecord(
        { ...base, payload: { jobId: "jobdef:demo" } },
        "2026-12-05T00:00:00.000Z",
      ),
    ).toThrow(/recorded source/i);
    const record = pausedWorkflowStageScheduleToRecord(
      {
        ...base,
        payload: {
          jobId: "jobdef:demo",
          provenance: agentScheduleProvenance("schedules-api", "alice", "2026-12-05T00:00:00.000Z"),
        },
      },
      "2026-12-05T00:00:00.000Z",
    );
    expect(record.id).toMatch(/^sch_/);
    expect(record.kind).toBe("workflow-stage");
    expect(record.provenance).toEqual(
      expect.objectContaining({ origin: "agent", createdBy: "alice", agentId: "schedules-api" }),
    );
  });
});

describe("createWorkflowStageSchedule derives its source from the owner (#6861 slice 1)", () => {
  function makeStore() {
    const saved: UnifiedScheduleRecord[] = [];
    return {
      saved,
      store: {
        save: async (record: UnifiedScheduleRecord) => {
          saved.push(record);
        },
        get: async (id: string) => saved.find((r) => r.id === id),
        list: async () => [...saved],
      } as unknown as Parameters<typeof createWorkflowStageSchedule>[0]["store"],
    };
  }

  const base = {
    jobId: "job-1",
    nodePath: "stage-1",
    stageId: "stage-1",
    callback: "runWorkflowStage",
    timing: { type: "interval", intervalSeconds: 2_592_000 } as const,
  };

  it("derives the user stamp from ownerLogin when the payload carries none", async () => {
    const { store, saved } = makeStore();
    const created = await createWorkflowStageSchedule(
      { store, alarms: {} as never },
      { ...base, ownerLogin: "venus" },
      "2026-12-05T00:00:00.000Z",
    );
    expect(created.ok).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.provenance).toEqual(
      expect.objectContaining({ origin: "user", createdBy: "venus" }),
    );
    expect(saved[0]?.id).toMatch(/^sch_/);
  });

  it("keeps a supplied agent stamp over the derived user stamp", async () => {
    const { store, saved } = makeStore();
    const created = await createWorkflowStageSchedule(
      { store, alarms: {} as never },
      {
        ...base,
        ownerLogin: "venus",
        payload: {
          jobId: "job-1",
          provenance: agentScheduleProvenance("schedules-api", "venus", "2026-12-05T00:00:00.000Z"),
        },
      },
      "2026-12-05T00:00:00.000Z",
    );
    expect(created.ok).toBe(true);
    expect(saved[0]?.provenance).toEqual(
      expect.objectContaining({ origin: "agent", agentId: "schedules-api" }),
    );
  });

  it("refuses a stage create with neither owner nor provenance", async () => {
    const { store, saved } = makeStore();
    await expect(
      createWorkflowStageSchedule(
        { store, alarms: {} as never },
        { ...base, payload: { jobId: "job-1" } },
        "2026-12-05T00:00:00.000Z",
      ),
    ).rejects.toThrow(/recorded source/i);
    expect(saved).toHaveLength(0);
  });
});

describe("addGoal requires a recorded source (#6861 slice 1)", () => {
  function makeService(): ReturnType<typeof createGoalScheduleService> {
    const saved: UnifiedScheduleRecord[] = [];
    const fakeStore = {
      listByKind: async () => [...saved],
      save: async (record: UnifiedScheduleRecord) => {
        const i = saved.findIndex((r) => r.id === record.id);
        if (i >= 0) saved[i] = record;
        else saved.push(record);
      },
      listByState: async () => [],
    } as unknown as Parameters<typeof createGoalScheduleService>[0]["store"];
    return createGoalScheduleService({
      env: { AGENT_DB: null } as unknown as Env,
      store: fakeStore,
    });
  }

  const goal = {
    id: "my-goal",
    name: "My goal",
    cron: "0 6 * * *",
    operation: "search.query",
    budgetCents: 100,
  };

  it("refuses a goal with neither provenance nor actor", async () => {
    const service = makeService();
    await expect(service.addGoal({ ...goal })).rejects.toThrow(/recorded source/i);
  });

  it("derives the user stamp from the acting principal and stores it", async () => {
    const service = makeService();
    const created = await service.addGoal({ ...goal, actor: "alice" });
    expect(created.provenance).toEqual(
      expect.objectContaining({ origin: "user", createdBy: "alice" }),
    );
    expect(
      resolveScheduleSource({
        id: created.id,
        kind: "goal",
        operation: created.operation,
        provenance: created.provenance,
      }),
    ).toEqual({ kind: "user-created", job: "search.query", origin: "user alice" });
  });

  it("keeps a caller-supplied agent stamp verbatim", async () => {
    const service = makeService();
    const stamp = agentScheduleProvenance("nlq", "alice", "2026-12-05T00:00:00.000Z");
    const created = await service.addGoal({ ...goal, provenance: stamp });
    expect(created.provenance).toEqual(stamp);
  });

  it("keeps the earlier refusals ahead of the source refusal", async () => {
    const service = makeService();
    await expect(
      service.addGoal({ ...goal, operation: "nope.nope" }),
    ).rejects.toThrow(/Unknown operation/);
    await expect(
      service.addGoal({ ...goal, id: "bad-cron", cron: "not-a-cron" }),
    ).rejects.toThrow(/Cron must/);
    await expect(
      service.addGoal({ ...goal, id: "hourly-x", cron: "0 * * * *" }),
    ).rejects.toThrow(/opt-in/i);
  });

  it("an agentic-loop goal with an actor but no stamp still requires the recorded owner login", async () => {
    const service = makeService();
    await expect(
      service.addGoal({ ...goal, executionMode: "agentic-loop", actor: "alice" }),
    ).rejects.toThrow(/recorded owner login/i);
  });
});
