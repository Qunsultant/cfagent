import { describe, expect, it } from "vitest";
import { buildOptionsDiscoveryPorts } from "../src/data/createOptionsDiscoveryPorts";
import { isDelegatedScheduleExecutionPath } from "../src/server/routes/handlers/schedules";

describe("issue #7217 — SupraTik options-discovery D1 store move", () => {
  it("fails closed instead of selecting a DO fallback", async () => {
    await expect(
      buildOptionsDiscoveryPorts({}, { sql: {} as never }),
    ).rejects.toThrow(/no DO fallback/);
  });

  it("the three options-discovery trigger routes are no longer delegated", () => {
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-options-analysis")).toBe(false);
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-discovery")).toBe(false);
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-iv-collection")).toBe(false);
  });
});
