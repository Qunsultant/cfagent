/**
 * Issue #7320 — AOP outcome-message pins (SW-52, PROPOSED): the service
 * composes the outcome (`code` + `message`), the API/MCP layer carries
 * it, the UI renders it verbatim — never from UX. These pins cover the
 * client side of the rule and the service side of the trigger outcome
 * (the bulk outcome matrix lives in tests/bulk_schedules_5878.test.ts;
 * the route carriage in tests/bulk_schedules_routes_5878.test.ts and
 * tests/schedules_manage_routes.test.ts).
 *
 * - `serviceMessage` is structural, never textual: only a thrown
 *   failure carrying a response body with a string `message`/`error`
 *   counts as the service's message. A transport failure and a
 *   client-composed throw carry no body, so they never reach the page.
 * - SchedulesPanel renders no `err.message` into user-facing state:
 *   every remaining `err.message` in the file is an OTEL log line or
 *   a comment. No client-composed outcome copy remains (trigger toast,
 *   cadence toast, bulk summary); the IAAA gate classifies by status.
 * - The schedules handler carries the service outcome through
 *   (bulk + single trigger + PUT) and records the SW-40/41/42 cutover
 *   dependency: no zod schema defines these results yet, so the old
 *   router carries them until slice 2 cuts the family over.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serviceMessage } from "../src/client/jobsApi";
import { triggerUnifiedSchedule } from "../src/services/unifiedScheduleManagement";
import { InMemoryUnifiedScheduleStore } from "../src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter";

function read(rel: string): string {
  return readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
}

describe("serviceMessage (#7320)", () => {
  it("returns the body's message when present", () => {
    const err = new Error("unused") as Error & { data?: unknown };
    err.data = { message: "The live feed is paused — resume it before triggering." };
    expect(serviceMessage(err)).toBe("The live feed is paused — resume it before triggering.");
  });

  it("returns the body's error when there is no message (adapter shape { ok: false, code, error })", () => {
    const err = new Error("unused") as Error & { data?: unknown };
    err.data = {
      ok: false,
      code: "schedule.paused",
      error: "Schedule is paused — resume it before triggering.",
    };
    expect(serviceMessage(err)).toBe("Schedule is paused — resume it before triggering.");
  });

  it("returns null for a transport failure: no body, no service message", () => {
    expect(serviceMessage(new Error("Failed to fetch"))).toBeNull();
    expect(serviceMessage(new TypeError("Load failed"))).toBeNull();
    expect(serviceMessage("bare string")).toBeNull();
    expect(serviceMessage(null)).toBeNull();
    expect(serviceMessage(undefined)).toBeNull();
  });

  it("returns null when the body carries no usable message", () => {
    const emptyBody = new Error("HTTP 500") as Error & { data?: unknown };
    emptyBody.data = {};
    expect(serviceMessage(emptyBody)).toBeNull();
    const emptyError = new Error("HTTP 500") as Error & { data?: unknown };
    emptyError.data = { error: "" };
    expect(serviceMessage(emptyError)).toBeNull();
    const nonString = new Error("HTTP 500") as Error & { data?: unknown };
    nonString.data = { error: 500 };
    expect(serviceMessage(nonString)).toBeNull();
  });
});

describe("triggerUnifiedSchedule outcome (#7320)", () => {
  it("carries code + message on success: the UI toasts message verbatim", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save({
      id: "sched-stocks",
      kind: "screen",
      state: "active",
      callback: "autonomousMarketScreen",
      definition: {
        type: "cron",
        callback: "autonomousMarketScreen",
        cron: "30 7 * * 1-5",
        payload: { universe: "NASDAQ100" },
      },
      alarmId: "alarm-stocks",
      createdAt: "2026-11-21T08:00:00.000Z",
      updatedAt: "2026-11-21T08:00:00.000Z",
    });
    const alarms = {
      get: async () => ({
        id: "alarm-stocks",
        callback: "autonomousMarketScreen",
        payload: { universe: "NASDAQ100" },
      }),
    };
    const result = await triggerUnifiedSchedule({ store, alarms }, "sched-stocks", async () => {});
    expect(result).toEqual({
      ok: true,
      scheduleId: "sched-stocks",
      callback: "autonomousMarketScreen",
      code: "schedule.triggered",
      message: "Triggered autonomousMarketScreen",
    });
  });
});

describe("SchedulesPanel renders no err.message and no client-composed outcome copy (#7320)", () => {
  const panel = read("../src/client/SchedulesPanel.tsx");

  it("every err.message in the file is an OTEL log line or a comment, never user-facing state", () => {
    const lines = panel.split("\n");
    const offending = lines.filter((line, index) => {
      if (!line.includes("err.message")) return false;
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*")) return false;
      // OTEL log call may wrap: log.warn( on a preceding line of the
      // same statement (Prettier formatting) still classifies it.
      const context = lines.slice(Math.max(0, index - 3), index + 1).join("\n");
      if (context.includes("log.warn(")) return false;
      return true;
    });
    expect(offending).toEqual([]);
  });

  it("contains no client-composed outcome copy", () => {
    expect(panel).not.toContain("Triggered ${");
    expect(panel).not.toContain("Cadence updated for ${");
    expect(panel).not.toContain("bulkSummaryLine");
    expect(panel).not.toContain("bulkSummaryTitle");
  });

  it("renders the service message verbatim for trigger, cadence, and bulk", () => {
    expect(panel).toContain("toast.success(result.message)");
    expect(panel).toContain("toast.success(updated.message)");
    expect(panel).toContain("title={bulkResult.message}");
    expect(panel).toContain("serviceMessage(err)");
    expect(panel).toContain("SERVICE_UNREACHABLE_MESSAGE");
  });

  it("classifies the IAAA gate by status, never by matching message text", () => {
    expect(panel).toContain("status === 403");
    expect(panel).not.toContain("/403|Forbidden/");
  });
});

describe("schedules handler carries the service outcome (#7320)", () => {
  const handler = read("../src/supra/supratik/doors/schedulesHandler.ts");

  it("bulk response carries code + message from the summary", () => {
    expect(handler).toContain("code: summary.code,");
    expect(handler).toContain("message: summary.message,");
  });

  it("single-trigger response carries code + message from the service", () => {
    expect(handler).toContain("code: result.code,");
    expect(handler).toContain("message: result.message,");
  });

  it("all three PUT success returns carry the composed cadence outcome", () => {
    expect(handler.match(/code: "schedule\.updated",/g)).toHaveLength(3);
    expect(handler).toContain("message: `Cadence updated for ${scheduleId}`");
  });

  it("records the SW-40/41/42 cutover dependency instead of hand-writing a schema", () => {
    expect(handler).toContain("SW-40/41/42");
    expect(handler).toContain("slice 2");
  });
});

describe("iaaaAdminApi failure carries status + body (#7320)", () => {
  const api = read("../src/supra/supraexp/hubs/exphub/security/iaaaAdminApi.ts");

  // #7390 slice 7: `send()` became `apiTyped()` when the module moved
  // to the typed client — same ApiFailure contract (status + parsed
  // body on the thrown error), new variable names.
  it("apiTyped() attaches the HTTP status and the parsed body, so callers classify structurally", () => {
    expect(api).toContain("err.status = response.status;");
    expect(api).toContain("err.data = body;");
  });
});
