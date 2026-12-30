/**
 * #7406 slice B — NLQ scheduling port home move.
 * Proxy: ScheduledAgentScheduleStub (typed remote scheduler stub).
 * Adapter: nlqSchedulingPort (SDK scheduler -> NLQSchedulingPort).
 * Facade: exported only through the @supra/tik barrel.
 * Behaviour unchanged; stock/social product ports stay orchestrator.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { nlqSchedulingPort } from "@supra/tik";

describe("supratik nlq scheduling port (#7406 slice B)", () => {
  it("Adapter delegates schedule/scheduleEvery/cancel/list unchanged", async () => {
    const calls: unknown[] = [];
    const port = nlqSchedulingPort(undefined, undefined, {
      schedule: async (...a: unknown[]) => {
        calls.push(["schedule", ...a]);
        return { id: "s1" };
      },
      scheduleEvery: async (...a: unknown[]) => {
        calls.push(["scheduleEvery", ...a]);
        return { id: "s2" };
      },
      cancelSchedule: async (id: string) => {
        calls.push(["cancel", id]);
        return true;
      },
      listSchedules: async () => [{ id: "s1" }],
    });
    await expect(port.schedule(60, "cb", { x: 1 })).resolves.toEqual({ id: "s1" });
    await expect(port.scheduleEvery(300, "cb2")).resolves.toEqual({ id: "s2" });
    await expect(port.cancelSchedule("s1")).resolves.toBe(true);
    await expect(port.listSchedules()).resolves.toEqual([{ id: "s1" }]);
    expect(calls[0]).toEqual(["schedule", 60, "cb", { x: 1 }, undefined]);
  });

  it("no legacy shim: orchestrator nlqPorts no longer defines/exports the scheduling port", () => {
    const src = readFileSync("src/supra/supravia/core/copilotPorts.ts", "utf8");
    expect(src).not.toContain("export function nlqSchedulingPort");
    expect(src).not.toContain("export type ScheduledAgentScheduleStub");
    expect(src).toContain("export function copilotStockScreenPort");
    const home = readFileSync("src/supra/supratik/ports/nlqScheduling.ts", "utf8");
    expect(home).toContain("Proxy");
    expect(home).toContain("Adapter");
    expect(home).toContain("Facade");
  });
});
