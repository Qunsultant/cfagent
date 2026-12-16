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
 *
 * Mars correction 2026-12-11: SupraTik is the ONLY scheduling
 * capability, as a SERVICE — the retirement code lives in the
 * SupraTik service home (src/supra/supratik/), never SupraFlo
 * (SupraFlo executes jobs; it does not own alarms/schedules) and
 * never an agent/DO. One responsibility per class/file (SRP): the
 * Orchestrator class holds no retirement logic, it calls the
 * service's retireAsyncJobAlarmsOnStart from onStart.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { retireAsyncJobAlarms, retireAsyncJobAlarmsOnStart } from "../src/supra/supratik/index";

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

  it("onStart helper recovers first, then retires on that result", async () => {
    const h = host([
      { id: "a1", callback: "executeAsyncJob", payload: { jobId: "job-rearmed" } },
      { id: "a2", callback: "executeAsyncJob", payload: { jobId: "job-failed" } },
    ]);
    const order: string[] = [];
    const result = await retireAsyncJobAlarmsOnStart({
      recoverQueued: async () => {
        order.push("recover");
        return { rearmedJobIds: ["job-rearmed"], failedJobIds: ["job-failed"] };
      },
      listSchedules: async () => {
        order.push("list");
        return h.listSchedules();
      },
      cancelSchedule: async (id: string) => {
        order.push(`cancel:${id}`);
        return h.cancelSchedule(id);
      },
    });
    expect(order[0]).toBe("recover");
    expect(result.cancelled).toEqual(["a1"]);
    expect(result.remaining).toEqual(["a2"]);
  });

  it("source pins: Orchestrator async arming is remote, retirement is a SupraTik service call, shims stay until proven", () => {
    const orch = readFileSync("src/agents/orchestrator.ts", "utf8");
    const ctx = orch.slice(orch.indexOf("private asyncJobsContext()"));
    const body = ctx.slice(0, ctx.indexOf("private autopilotContext()"));
    expect(body).toContain("this.scheduledAgentSchedule().schedule(when, callback, payload, options)");
    expect(body).not.toContain("this.schedule(when");
    // Retirement runs on onStart, as one SupraTik service call — the
    // class holds no retirement logic (SRP): no recovery/retire/log
    // block here, no SupraFlo retirement import.
    expect(orch).toContain("retireAsyncJobAlarmsOnStart({");
    expect(orch).not.toContain("retireAsyncJobAlarms(");
    // Shims are NOT deleted in this slice.
    expect(orch).toContain("async executeAsyncJob(payload: AsyncJobPayload");
    expect(orch).toContain("async sweepStaleAsyncJobs(payload?: unknown)");
    expect(orch).toContain("this.scheduledAgentCallbacks().executeAsyncJob(payload, schedule)");
    // The retirement code lives in the SupraTik service home only.
    const floJobs = readFileSync("src/supra/supraflo/core/asyncJobs.ts", "utf8");
    expect(floJobs).not.toContain("retireAsyncJobAlarms");
    expect(floJobs).not.toContain("ASYNC_JOB_ALARM_CALLBACKS");
    const floBarrel = readFileSync("src/supra/supraflo/index.ts", "utf8");
    expect(floBarrel).not.toContain("retireAsyncJobAlarms");
    const floCatalogue = readFileSync("src/supra/supraflo/core/asyncJobCatalogue.ts", "utf8");
    expect(floCatalogue).not.toContain("retireAsyncJobAlarms");
    // The lazy ScheduledAgent door proxy is SupraTik service code (SRP),
    // not Orchestrator class logic.
    expect(orch).toContain("createLazyScheduledAgentStub<T>(this.env.SCHEDULED_AGENT)");
    expect(orch).not.toContain("new Proxy(");
    const door = readFileSync("src/supra/supratik/doors/scheduledAgentDoor.ts", "utf8");
    expect(door).toContain("export function createLazyScheduledAgentStub");
    const tik = readFileSync("src/supra/supratik/core/asyncJobAlarmRetirement.ts", "utf8");
    expect(tik).toContain("export async function retireAsyncJobAlarms(");
    expect(tik).toContain("export async function retireAsyncJobAlarmsOnStart(");
  });
});
