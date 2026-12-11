// @vitest-environment node
/**
 * #7506 (slice 2c) — async-job alarm host move + retirement.
 * Arming (submit / recovery / early-fire re-arm / retry / followups)
 * goes through the one AsyncJobsDeps.schedule dep, which the
 * Orchestrator now binds to ScheduledAgent/SupraTik (the item-7 NLQ
 * precedent); leftover Orchestrator alarms retire on onStart only
 * after queued rows re-armed remotely. The deprecated forwarding
 * shims STAY: deletion needs a post-deploy inventory showing no
 * armed alarm targets the Orchestrator (#6566 crash risk).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { retireAsyncJobAlarms } from "../src/supra/supraflo/index";

function host(rows: Array<Record<string, unknown>>, failIds = new Set<string>()) {
  let alarms = [...rows];
  return {
    listSchedules: async () => [...alarms],
    cancelSchedule: async (id: string) => {
      if (failIds.has(id)) throw new Error("cancel failed");
      const before = alarms.length;
      alarms = alarms.filter((a) => a.id !== id);
      return alarms.length < before;
    },
    current: () => alarms,
  };
}

describe("#7506 async-job alarm retirement", () => {
  it("cancels re-armed, terminal and sweep alarms; keeps a failed re-arm and other callbacks", async () => {
    const h = host([
      { id: "a1", callback: "executeAsyncJob", payload: { jobId: "job-rearmed" } },
      { id: "a2", callback: "executeAsyncJob", payload: { jobId: "job-terminal" } },
      { id: "a3", callback: "executeAsyncJob", payload: { jobId: "job-failed" } },
      { id: "a4", callback: "sweepStaleAsyncJobs", payload: {} },
      { id: "a5", callback: "autonomousOptionsAnalysis", payload: { userLogin: "owner" } },
    ]);
    const result = await retireAsyncJobAlarms(h, {
      rearmedJobIds: ["job-rearmed"],
      failedJobIds: ["job-failed"],
    });
    expect(result.cancelled.sort()).toEqual(["a1", "a2", "a4"]);
    // Proof is the re-list, not the cancel calls.
    expect(result.remaining).toEqual(["a3"]);
    expect(h.current().map((a) => a.id).sort()).toEqual(["a3", "a5"]);
  });

  it("a cancel failure is reported remaining, never silently dropped", async () => {
    const h = host(
      [{ id: "a1", callback: "sweepStaleAsyncJobs", payload: {} }],
      new Set(["a1"]),
    );
    const result = await retireAsyncJobAlarms(h, { rearmedJobIds: [], failedJobIds: [] });
    expect(result).toEqual({ cancelled: [], remaining: ["a1"] });
  });

  it("source pins: Orchestrator async arming is remote, shims stay until proven", () => {
    const orch = readFileSync("src/agents/orchestrator.ts", "utf8");
    const ctx = orch.slice(orch.indexOf("private asyncJobsContext()"));
    const body = ctx.slice(0, ctx.indexOf("private autopilotContext()"));
    expect(body).toContain("const schedule = this.scheduledAgentSchedule();");
    expect(body).toContain("schedule.schedule(when, callback, payload, options)");
    expect(body).not.toContain("this.schedule(when");
    // Retirement runs on onStart, after recovery, with its result.
    expect(orch).toContain("const recovery = await this.recoverQueuedAsyncJobs();");
    expect(orch).toContain("retireAsyncJobAlarms(");
    // Shims are NOT deleted in this slice.
    expect(orch).toContain("async executeAsyncJob(payload: AsyncJobPayload");
    expect(orch).toContain("async sweepStaleAsyncJobs(payload?: unknown)");
    expect(orch).toContain("this.scheduledAgentCallbacks().executeAsyncJob(payload, schedule)");
  });
});
