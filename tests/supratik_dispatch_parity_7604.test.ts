/**
 * #7604/#7605 dispatch parity — behaviour proof (SupraIVV QA):
 * the firer never claims a due record Worker dispatch cannot
 * execute (retention, watchdog, pipeline), and executable
 * callbacks still fire exactly once. Goal records execute on
 * the Worker SupraTik runtime since #8473, so a due goal with
 * an id + operation is dispatchable and fires.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { InMemoryUnifiedScheduleStore } from "../src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter";
import type { UnifiedScheduleRecord } from "../src/supra/supratik/ports/unifiedSchedulePorts";
import { fireDueUnifiedSchedules } from "../src/supra/supratik/core/fireDueUnifiedSchedules";
import { canDispatchScheduleCallbackFromWorker } from "../src/supra/supratik/core/dispatchScheduleCallback";

const NOW = new Date("2026-12-22T12:00:00.000Z");

function due(partial: Partial<UnifiedScheduleRecord>): UnifiedScheduleRecord {
  return {
    id: "r1", kind: "screen", state: "active",
    callback: "autonomousMarketScreen",
    definition: { type: "interval", intervalSeconds: 3600, callback: "autonomousMarketScreen", payload: {} },
    alarmId: null, pausedAt: null,
    createdAt: "2026-12-22T10:00:00.000Z", updatedAt: "2026-12-22T10:00:00.000Z",
    ...partial,
  } as UnifiedScheduleRecord;
}

describe("#7604 dispatch parity guard", () => {
  it("predicate: executable callbacks and goals yes; retention/watchdog/pipeline no", () => {
    expect(canDispatchScheduleCallbackFromWorker("autonomousMarketScreen", {})).toBe(true);
    expect(canDispatchScheduleCallbackFromWorker("sweepStaleAsyncJobs", {})).toBe(true);
    for (const cb of ["retention", "watchdogMissedSchedules", "runPipelineJobSchedule"])
      expect(canDispatchScheduleCallbackFromWorker(cb, {})).toBe(false);
    expect(canDispatchScheduleCallbackFromWorker("__goal", { operation: "social.publish", scheduleId: "goal" })).toBe(true);
    expect(canDispatchScheduleCallbackFromWorker("__goal", { operation: "social.publish" })).toBe(false);
    expect(canDispatchScheduleCallbackFromWorker("__goal", {})).toBe(false);
  });

  it("due unexecutable records are skipped unclaimed; executable fires once", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const records = [
      due({ id: "ok" }),
      due({ id: "ret", callback: "retention", definition: { type: "interval", intervalSeconds: 3600, callback: "retention" } }),
      due({ id: "goal", kind: "goal" as never, callback: undefined, definition: { cron: "0 * * * *", operation: "social.publish" } }),
    ];
    for (const r of records) await store.save(r);
    const dispatch = vi.fn(async () => undefined);
    const result = await fireDueUnifiedSchedules(
      { store, dispatch, canDispatch: canDispatchScheduleCallbackFromWorker }, NOW);
    expect(result.fired).toBe(2);
    expect(result.unhandled).toBe(1);
    expect(dispatch).toHaveBeenCalledTimes(2);
    // unclaimed: updatedAt/lastFiredAt untouched, still due next tick
    for (const id of ["ret"]) {
      const stored = await store.get(id);
      expect(stored?.updatedAt).toBe("2026-12-22T10:00:00.000Z");
      expect(stored?.definition.lastFiredAt).toBeUndefined();
    }
  });
});
