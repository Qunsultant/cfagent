/**
 * Issue #3121 (SupraTik phase 1, completion sweep) — the orchestrator's
 * routeRequest schedules branch is narrowed to the delegated execution
 * triggers.
 *
 * What this pins:
 *  1. The predicate: only trigger-retention (POST) is a delegated
 *     execution path (#7217 moved the options-analysis/discovery/IV
 *     triggers' stores to D1, so ScheduledAgent serves them directly);
 *     the management family (create/list/trigger-screen
 *     /:id/trigger/feed-snapshot) is not.
 *  2. The gate: handleSchedulesRoutes with serveOnlyDelegatedExecutionPaths
 *     returns null for every non-delegated schedules path — the caller
 *     falls through to its Not-found terminus instead of serving a
 *     split-brain management surface. The gate short-circuits before
 *     any store, alarm, or schedule call (the stubs below throw if
 *     touched).
 *  3. The wiring: the orchestrator's routeRequest sets the flag; the
 *     scheduler's routes context does not (it serves the full family).
 *  4. The retirement the create-route list test used to pin indirectly:
 *     migrateLegacyScreenSchedules cancels the legacy token-renewal +
 *     IV alarms and preserves account-owned screens; the orchestrator's
 *     onRequest baseline still calls it per authenticated request.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  handleSchedulesRoutes,
  isDelegatedScheduleExecutionPath,
  type SchedulesRouteDeps,
} from "../src/supra/supratik/doors/schedulesHandler";
import {
  migrateLegacyScreenSchedules,
  LEGACY_SCHEDULE_MIGRATION_KEY,
  type ScheduleMaintenanceDeps,
} from "../src/supra/suprares/core/screenerBaselineBinding";

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), "utf8");

describe("isDelegatedScheduleExecutionPath (completion sweep)", () => {
  it.each(["/api/schedules/trigger-retention"])("delegates %s", (path) => {
    expect(isDelegatedScheduleExecutionPath(path)).toBe(true);
  });

  it.each([
    "/api/schedules",
    "/api/schedules/create",
    "/api/schedules/trigger-screen",
    "/api/schedules/trigger-renew",
    "/api/schedules/feed-snapshot",
    "/api/schedules/some-id/trigger",
    "/api/schedules/controls",
    "/api/schedules/runs",
    // #7217: discovery stores live in D1; ScheduledAgent serves these
    // triggers directly, no orchestrator delegation.
    "/api/schedules/trigger-options-analysis",
    "/api/schedules/trigger-discovery",
    "/api/schedules/trigger-iv-collection",
  ])("does not delegate %s", (path) => {
    expect(isDelegatedScheduleExecutionPath(path)).toBe(false);
  });
});

describe("handleSchedulesRoutes with serveOnlyDelegatedExecutionPaths", () => {
  function narrowedCtx(): SchedulesRouteDeps {
    const boom = async (): Promise<never> => {
      throw new Error("narrowed host must not reach the store/alarms");
    };
    return {
      env: {},
      agentCtx: { storage: { sql: {} } },
      audit: () => undefined,
      listSchedules: boom,
      cancelSchedule: boom,
      getScheduleById: async () => undefined,
      schedule: boom,
      scheduleEvery: boom,
      getScreenerExecutionContext: async () => undefined,
      getOrm: () => {
        throw new Error("narrowed host must not reach the ORM");
      },
      creatableScheduleCallbacks: [],
      accountScopedScheduleCallbacks: new Set<string>(),
      runScheduleCallback: boom,
      serveOnlyDelegatedExecutionPaths: true,
    } as unknown as SchedulesRouteDeps;
  }

  it.each([
    ["GET", "/api/schedules"],
    ["POST", "/api/schedules/create"],
    ["POST", "/api/schedules/trigger-screen"],
    ["GET", "/api/schedules/trigger-retention"],
  ])("returns null for %s %s", async (method, path) => {
    const req = new Request(`https://agent.test${path}`, { method });
    const res = await handleSchedulesRoutes(
      undefined,
      undefined,
      narrowedCtx(),
      req,
      new URL(`https://agent.test${path}`),
      path,
      "session-1",
    );
    expect(res).toBeNull();
  });
});

describe("narrowed-branch wiring (source pins)", () => {
  it("the orchestrator's routeRequest sets serveOnlyDelegatedExecutionPaths", () => {
    expect(src("supra/supravia/routeDispatch.ts")).toContain(
      "serveOnlyDelegatedExecutionPaths: true,",
    );
  });

  it("ScheduledAgent's routes context does not set the flag (full family)", () => {
    expect(src("agents/scheduled-agent.ts")).not.toContain("serveOnlyDelegatedExecutionPaths");
  });

  it("the gate lives in the routes module, not inline in routeRequest", () => {
    expect(src("supra/supratik/doors/schedulesHandler.ts")).toContain(
      // #6983: the routes module's bag param was renamed ctx -> deps by an
      // earlier retirement; the gate reads the same field off deps.
      "deps.serveOnlyDelegatedExecutionPaths",
    );
    expect(src("supra/supravia/routeDispatch.ts")).not.toContain(
      "isDelegatedScheduleExecutionPath",
    );
  });
});

describe("migrateLegacyScreenSchedules (the retirement, kept on the orchestrator)", () => {
  function makeCtx(alarms: Array<Record<string, unknown>>) {
    const stored = new Map<string, unknown>();
    const cancelled: string[] = [];
    const ctx: ScheduleMaintenanceDeps = {
      agentCtx: {
        storage: {
          get: async (key: string) => stored.get(key),
          put: async (key: string, value: unknown) => {
            stored.set(key, value);
          },
        },
      },
      env: {},
      listSchedules: async () => alarms as never,
      cancelSchedule: async (id: string) => {
        cancelled.push(id);
        return true;
      },
      schedule: async () => ({}) as never,
      audit: () => undefined,
    } as unknown as ScheduleMaintenanceDeps;
    return { ctx, stored, cancelled };
  }

  const login = "sweep_user";
  const alarms = [
    {
      id: "legacy-stock-screen",
      callback: "autonomousMarketScreen",
      cron: "5 * * * *",
      payload: { userLogin: login, trigger: "scheduled", universe: "NASDAQ100", maxItems: 100 },
    },
    {
      id: "legacy-options-screen",
      callback: "autonomousOptionsAnalysis",
      cron: "35 * * * *",
      payload: { userLogin: login, trigger: "scheduled", pushToSlack: true },
    },
    {
      id: "legacy-token-renewal",
      callback: "autoRenewETradeTokens",
      payload: { userLogin: login },
    },
    {
      id: "legacy-iv-collection",
      callback: "collectIvHistory",
      cron: "15 22 * * 1-5",
      payload: { userLogin: login },
    },
    // Another user's legacy alarms are not this request's to retire.
    {
      id: "other-user-renewal",
      callback: "autoRenewETradeTokens",
      payload: { userLogin: "someone-else" },
    },
  ];

  it("cancels only the caller's legacy maintenance alarms and preserves the screens", async () => {
    const { ctx, stored, cancelled } = makeCtx(alarms);
    await migrateLegacyScreenSchedules(undefined, undefined, ctx, LEGACY_SCHEDULE_MIGRATION_KEY, {
      userLogin: login,
      environment: "TEST",
    });
    expect(cancelled).toEqual(["legacy-token-renewal", "legacy-iv-collection"]);
    expect(stored.get(`${LEGACY_SCHEDULE_MIGRATION_KEY}:${login}:TEST`)).toBeDefined();
  });

  it("is a one-shot per user+environment (flag set, second run cancels nothing)", async () => {
    const { ctx, cancelled } = makeCtx(alarms);
    await migrateLegacyScreenSchedules(undefined, undefined, ctx, LEGACY_SCHEDULE_MIGRATION_KEY, {
      userLogin: login,
      environment: "TEST",
    });
    await migrateLegacyScreenSchedules(undefined, undefined, ctx, LEGACY_SCHEDULE_MIGRATION_KEY, {
      userLogin: login,
      environment: "TEST",
    });
    expect(cancelled).toEqual(["legacy-token-renewal", "legacy-iv-collection"]);
  });

  it("the orchestrator's onRequest baseline still calls it per authenticated request (source pin)", () => {
    expect(src("agents/orchestrator.ts")).toContain(
      "await this.migrateLegacyScreenSchedules(context);",
    );
  });
});
