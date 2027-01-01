// Generation: generated mirrored suite; retired equivalent manual test tests/issue_7217_supratik_options_stores.test.ts moved same PR (#8141, check (r)), titles/assertions preserved
import { describe, expect, it } from "vitest";
import { buildOptionsDiscoveryPorts } from "../../../../src/data/createOptionsDiscoveryPorts";
import { isDelegatedScheduleExecutionPath } from "../../../../src/supra/supratik/doors/schedulesHandler";

describe("issue #7217 — SupraTik options-discovery D1 store move", () => {
  it("fails closed at point of use instead of selecting a DO fallback", async () => {
    const ports = await buildOptionsDiscoveryPorts({}, { sql: {} as never });
    await expect(ports.scanRuns.list({})).rejects.toThrow(/no DO fallback/);
    await expect(ports.discoveryRuns.list({})).rejects.toThrow(/no DO fallback/);
    await expect(ports.discoverySetupRuns.list()).rejects.toThrow(/no DO fallback/);
    await expect(ports.discoveryAlerts.list("scope")).rejects.toThrow(/no DO fallback/);
    await expect(ports.feedSnapshots.latest("u", "AAPL")).rejects.toThrow(/no DO fallback/);
  });

  it("the three options-discovery trigger routes are no longer delegated", () => {
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-options-analysis")).toBe(false);
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-discovery")).toBe(false);
    expect(isDelegatedScheduleExecutionPath("/api/schedules/trigger-iv-collection")).toBe(false);
  });
});
