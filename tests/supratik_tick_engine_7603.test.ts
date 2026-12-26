// @vitest-environment node
/**
 * Issue #7603 — the portable goal-tick engine (first slice of the
 * #7602 dispatcher move). The evaluation loop that lived inline in
 * `ScheduledAgent.onCron` runs behind explicit ports
 * (src/supra/supratik/ports/tick.ts) in
 * src/supra/supratik/core/tickEngine.ts, with zero firer,
 * behaviour, record, or provenance change.
 *
 * Pins, over fake ports:
 * - not-due / paused goals are not fired and leave no record;
 * - a denied firing claim and a denied budget check skip with the
 *   exact tick errors and skipped records the inline loop wrote;
 * - success stamps lastRun, failure leaves the goal due;
 * - a run record that does not land is a tick error (#6293);
 * - watchdog → save → tick-record ordering, watchdog failures
 *   included;
 * - the alarm-gate skip and the goal-load refusal record their
 *   tick and return without firing (or resolving tenant/halt);
 * - portability: the engine and its ports touch no DO storage, no
 *   agent binding, and no schedule-arming API.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { runGoalTick } from "../src/supra/supratik/core/tickEngine";
import type {
  GoalTickEnginePorts,
} from "../src/supra/supratik/ports/tick";
import type { ScheduledGoal } from "../src/schedule";
import type { JobRunRecord } from "../src/supra/supraflo/core/jobRunRecords";

const NOW = new Date("2026-12-12T12:00:00.000Z");

function goal(overrides: Partial<ScheduledGoal> = {}): ScheduledGoal {
  return {
    id: "goal-1",
    name: "Goal One",
    cron: "0 12 * * *",
    operation: "some.operation",
    budgetCents: 100,
    enabled: true,
    ...overrides,
  };
}

interface FakePorts {
  ports: GoalTickEnginePorts;
  calls: string[];
  records: Array<Omit<JobRunRecord, "system">>;
  savedGoals: ScheduledGoal[][];
  recordedTicks: Array<{ errors: string[] }>;
  logs: Array<{ event: string; fields: Record<string, unknown> }>;
}

function fakePorts(
  goals: ScheduledGoal[],
  overrides: Partial<GoalTickEnginePorts> = {},
): FakePorts {
  const calls: string[] = [];
  const records: Array<Omit<JobRunRecord, "system">> = [];
  const savedGoals: ScheduledGoal[][] = [];
  const recordedTicks: Array<{ errors: string[] }> = [];
  const logs: Array<{ event: string; fields: Record<string, unknown> }> = [];
  const ports: GoalTickEnginePorts = {
    checkAlarmGate: async () => {
      calls.push("alarmGate");
      return { kind: "not-alarm" };
    },
    loadGoals: async () => {
      calls.push("loadGoals");
      return { goals, records: [] };
    },
    resolveTickContext: async () => {
      calls.push("resolveTickContext");
      return { tenantId: "tenant-1", governedHalted: false };
    },
    hasPendingApproval: async () => {
      calls.push("hasPendingApproval");
      return false;
    },
    claimFiring: async () => {
      calls.push("claimFiring");
      return { claimed: true, runId: "goal:goal-1:1" };
    },
    releaseFiring: async () => {
      calls.push("releaseFiring");
    },
    checkBudget: async () => {
      calls.push("checkBudget");
      return { allowed: true };
    },
    budgetAgentId: "budget-bucket",
    executeGoal: async (g, ctx) => {
      calls.push("executeGoal");
      g.lastRun = ctx.now.toISOString();
      ctx.tick.jobsCreated++;
      await ctx.recordGoalRun("success", { descriptor: "job:job-1" });
    },
    recordJobRun: async (record) => {
      calls.push("recordJobRun");
      records.push(record);
      return true;
    },
    runWatchdog: async () => {
      calls.push("runWatchdog");
      return { errors: [] };
    },
    saveGoals: async (saved) => {
      calls.push("saveGoals");
      savedGoals.push(saved);
    },
    recordTick: async (tick) => {
      calls.push("recordTick");
      recordedTicks.push(tick);
    },
    logTickError: (event, fields) => {
      calls.push("logTickError");
      logs.push({ event, fields });
    },
    ...overrides,
  };
  return { ports, calls, records, savedGoals, recordedTicks, logs };
}

describe("SupraTik goal-tick engine (#7603)", () => {
  it("not-due and paused goals do not fire and leave no record", async () => {
    const notDue = goal({ id: "not-due", cron: "0 13 * * *" });
    const paused = goal({ id: "paused", enabled: false });
    const fake = fakePorts([notDue, paused]);

    const { tick, alarmUserLogin } = await runGoalTick(
      { now: NOW },
      fake.ports,
    );

    expect(tick.goalsEvaluated).toBe(1);
    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(0);
    expect(tick.errors).toEqual([]);
    expect(alarmUserLogin).toBeNull();
    expect(fake.records).toEqual([]);
    expect(fake.calls).not.toContain("executeGoal");
    expect(fake.calls).not.toContain("claimFiring");
    // The tick still watchdogs, saves, and records.
    expect(fake.calls.slice(-3)).toEqual([
      "runWatchdog",
      "saveGoals",
      "recordTick",
    ]);
  });

  it("claim-denied goal is skipped with the in-flight error and record", async () => {
    const fake = fakePorts([goal()], {
      claimFiring: async () => ({ claimed: false, runId: "goal:goal-1:99" }),
    });

    const { tick } = await runGoalTick({ now: NOW }, fake.ports);

    expect(tick.jobsSkipped).toBe(1);
    expect(tick.jobsCreated).toBe(0);
    expect(tick.errors).toEqual([
      "goal-1: already in flight (run goal:goal-1:99, status running)",
    ]);
    expect(fake.records).toHaveLength(1);
    expect(fake.records[0]).toMatchObject({
      jobId: "goal-1",
      outcome: "skipped",
      detail: "already in flight: run goal:goal-1:99 (status running)",
      triggeredBy: "scheduled",
      scheduleId: "goal-1",
    });
    expect(fake.calls).not.toContain("checkBudget");
    expect(fake.calls).not.toContain("executeGoal");
    expect(fake.calls).not.toContain("releaseFiring");
  });

  it("budget-denied goal is skipped, claim released, never executed", async () => {
    const fake = fakePorts([goal()], {
      checkBudget: async (input) => {
        expect(input).toEqual({
          operation: "some.operation",
          amountCents: 100,
          agentId: "budget-bucket",
        });
        return { allowed: false, reason: "over cap" };
      },
    });

    const { tick } = await runGoalTick({ now: NOW }, fake.ports);

    expect(tick.jobsSkipped).toBe(1);
    expect(tick.errors).toEqual(["goal-1: budget check rejected: over cap"]);
    expect(fake.records[0]).toMatchObject({
      outcome: "skipped",
      detail: "budget check rejected: over cap",
    });
    expect(fake.calls).not.toContain("executeGoal");
    expect(fake.calls).toContain("releaseFiring");
  });

  it("success stamps lastRun and orders claim → budget → execute → release → watchdog → save → record", async () => {
    const g = goal();
    const fake = fakePorts([g]);

    const { tick } = await runGoalTick({ now: NOW }, fake.ports);

    expect(tick).toMatchObject({
      timestamp: NOW.toISOString(),
      goalsEvaluated: 1,
      jobsCreated: 1,
      jobsSkipped: 0,
      errors: [],
    });
    expect(g.lastRun).toBe(NOW.toISOString());
    expect(fake.savedGoals[0][0].lastRun).toBe(NOW.toISOString());
    expect(fake.records[0]).toMatchObject({
      jobId: "goal-1",
      operation: "some.operation",
      started: NOW.toISOString(),
      outcome: "success",
      descriptor: "job:job-1",
      triggeredBy: "scheduled",
      scheduleId: "goal-1",
      asyncJobId: null,
      workflowId: null,
    });
    const order = [
      "claimFiring",
      "checkBudget",
      "executeGoal",
      "releaseFiring",
      "runWatchdog",
      "saveGoals",
      "recordTick",
    ];
    const positions = order.map((name) => fake.calls.indexOf(name));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions.every((p) => p >= 0)).toBe(true);
  });

  it("failure leaves the goal due: error, skipped counter, failure record, claim released", async () => {
    const g = goal();
    const fake = fakePorts([g], {
      executeGoal: async () => {
        throw new Error("branch exploded");
      },
    });

    const { tick } = await runGoalTick({ now: NOW }, fake.ports);

    expect(tick.jobsCreated).toBe(0);
    expect(tick.jobsSkipped).toBe(1);
    expect(tick.errors).toEqual(["goal-1: branch exploded"]);
    expect(g.lastRun).toBeUndefined();
    expect(fake.records[0]).toMatchObject({
      outcome: "failure",
      error: "branch exploded",
    });
    expect(fake.calls).toContain("releaseFiring");
  });

  it("a run record that does not land is a tick error (#6293)", async () => {
    const fake = fakePorts([goal()], {
      recordJobRun: async () => false,
    });

    const { tick } = await runGoalTick({ now: NOW }, fake.ports);

    expect(tick.jobsCreated).toBe(1);
    expect(tick.errors).toEqual([
      "goal-1: run record did not land (ledger write failed)",
    ]);
  });

  it("watchdog errors join the tick; a watchdog throw still saves and records after it", async () => {
    const withErrors = fakePorts([goal()], {
      runWatchdog: async () => ({ errors: ["goal-1: missed-fire alert"] }),
    });
    const first = await runGoalTick({ now: NOW }, withErrors.ports);
    expect(first.tick.errors).toEqual(["goal-1: missed-fire alert"]);

    const throwing = fakePorts([goal()], {
      runWatchdog: async () => {
        throwing.calls.push("runWatchdog");
        throw new Error("watchdog down");
      },
    });
    const second = await runGoalTick({ now: NOW }, throwing.ports);
    expect(second.tick.errors).toEqual([
      "schedule watchdog failed: watchdog down",
    ]);
    expect(throwing.calls.slice(-3)).toEqual([
      "runWatchdog",
      "saveGoals",
      "recordTick",
    ]);
  });

  it("alarm-gate skip records the tick and never loads goals", async () => {
    const fake = fakePorts([goal()], {
      checkAlarmGate: async () => ({
        kind: "skip",
        detail: "service user is not provisioned — heartbeat tick skipped",
      }),
    });

    const { tick, alarmUserLogin } = await runGoalTick(
      { now: NOW },
      fake.ports,
    );

    expect(tick.errors).toEqual([
      "service user is not provisioned — heartbeat tick skipped",
    ]);
    expect(alarmUserLogin).toBeNull();
    expect(fake.recordedTicks).toHaveLength(1);
    expect(fake.calls).not.toContain("loadGoals");
    expect(fake.calls).not.toContain("executeGoal");
  });

  it("goal-load failure records the refusal and never resolves tenant/halt", async () => {
    const fake = fakePorts([goal()], {
      checkAlarmGate: async () => ({ kind: "proceed", userLogin: "svc" }),
      loadGoals: async () => {
        throw new Error("AGENT_DB is not bound");
      },
    });

    const { tick, alarmUserLogin } = await runGoalTick(
      { now: NOW },
      fake.ports,
    );

    expect(tick.errors).toEqual([
      "Scheduled goals could not be loaded: AGENT_DB is not bound",
    ]);
    // No riders ride a refused tick, even on a provisioned alarm.
    expect(alarmUserLogin).toBeNull();
    expect(fake.logs).toEqual([
      {
        event: "scheduledAgent.goals_load_failed",
        fields: {
          message:
            "[ScheduledAgent][onCron] Scheduled goals could not be loaded: AGENT_DB is not bound",
        },
      },
    ]);
    expect(fake.recordedTicks).toHaveLength(1);
    expect(fake.calls).not.toContain("resolveTickContext");
    expect(fake.calls).not.toContain("runWatchdog");
  });

  it("pending agentic-loop approval skips before the claim; a read failure records failure", async () => {
    const loopGoal = goal({ executionMode: "agentic-loop" });
    const pending = fakePorts([loopGoal], {
      hasPendingApproval: async () => true,
    });
    const first = await runGoalTick({ now: NOW }, pending.ports);
    expect(first.tick.jobsSkipped).toBe(1);
    expect(first.tick.errors).toEqual([]);
    expect(pending.records[0]).toMatchObject({
      outcome: "skipped",
      detail: "agentic-loop continuation is waiting for owner approval",
    });
    expect(pending.calls).not.toContain("claimFiring");

    const failing = fakePorts([goal({ executionMode: "agentic-loop" })], {
      hasPendingApproval: async () => {
        throw new Error("approvals unreadable");
      },
    });
    const second = await runGoalTick({ now: NOW }, failing.ports);
    expect(second.tick.jobsSkipped).toBe(1);
    expect(second.tick.errors).toEqual([
      "goal-1: could not read pending agentic-loop approvals: approvals unreadable",
    ]);
    expect(failing.records[0]).toMatchObject({
      outcome: "failure",
      error:
        "could not read pending agentic-loop approvals: approvals unreadable",
    });
    expect(failing.calls).not.toContain("claimFiring");
  });

  it("a forced goal fires past enabled/due and records as manual", async () => {
    const g = goal({ enabled: false, cron: "0 13 * * *" });
    const fake = fakePorts([g]);

    const { tick } = await runGoalTick(
      { now: NOW, forceGoalId: "goal-1" },
      fake.ports,
    );

    expect(tick.jobsCreated).toBe(1);
    expect(fake.records[0]).toMatchObject({ triggeredBy: "manual" });
  });

  it("portability pin: engine and ports touch no DO storage, agent binding, or schedule-arming API", () => {
    const stripComments = (src: string) =>
      src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n");
    for (const file of [
      "src/supra/supratik/core/tickEngine.ts",
      "src/supra/supratik/ports/tick.ts",
    ]) {
      const src = stripComments(
        readFileSync(path.resolve(__dirname, "..", file), "utf8"),
      );
      expect(src, `${file} must not touch ctx.storage`).not.toContain(
        "ctx.storage",
      );
      expect(src, `${file} must not name an *_AGENT binding`).not.toMatch(
        /\b[A-Z][A-Z0-9]*_AGENT\b/,
      );
      expect(src, `${file} must not arm schedules`).not.toMatch(
        /\b(scheduleEvery|listSchedules|cancelSchedule)\b/,
      );
      expect(src, `${file} must not arm an alarm`).not.toMatch(/\balarm\s*\(/);
    }
    // #7606: the agent file is a thin wrapper; the goal-execution
    // service consumes the engine, and the host imports SupraTik
    // through the barrel only.
    const host = readFileSync(
      path.resolve(__dirname, "..", "src/agents/scheduled-agent.ts"),
      "utf8",
    );
    expect(host).toContain('from "@supra/tik"');
    expect(host).not.toMatch(/from ["']\.\.\/supra\/supratik\//);
    const goalExecution = readFileSync(
      path.resolve(
        __dirname,
        "..",
        "src/supra/supratik/core/goalExecution.ts",
      ),
      "utf8",
    );
    expect(goalExecution).toContain("runGoalTick");
    const barrel = readFileSync(
      path.resolve(__dirname, "..", "src/supra/supratik/index.ts"),
      "utf8",
    );
    expect(barrel).toContain('export * from "./core/tickEngine"');
  });
});
