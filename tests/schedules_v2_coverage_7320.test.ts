// @vitest-environment node
/**
 * Issue #7320 slice 2 — the Schedules UI consumes the v2 schedules
 * routes; no new schedules domain is built in this slice.
 *
 * What this pins (duplication check, 2026-12-08, fresh main):
 *  1. The v2 OpenAPI document (one OpenAPIHono app, auto-generated
 *     OpenAPI 3.1) carries every schedules path the Schedules UI
 *     needs: the list (`GET /api/schedules`, what
 *     `src/client/jobsApi.ts` `listSchedules` fetches), the bulk
 *     verbs (`POST /api/schedules/{pause,resume,trigger}`), the
 *     per-row verbs, create/cancel, and the goal lifecycle
 *     (`GET|POST /api/schedule/goals`, ticks, runs, systems,
 *     approvals, flags, controls).
 *  2. The v2 schedules routes delegate to the Worker + D1 router
 *     (`handleCopilotSchedulesWorkerRoutes`), not to a second
 *     implementation and not to the ScheduledAgent DO stub.
 *  3. The Schedules UI's list fetch is the v2-served path: the
 *     panel and the manager both read through `jobsApi`
 *     `listSchedules` (`GET /api/schedules`); neither calls a
 *     legacy `/api/schedules` route of its own.
 *
 * Gaps recorded, not rebuilt here: `/api/schedule/builtin-goals`,
 * `/api/schedules/callbacks`, `/api/ledger/runs`,
 * `/api/maintenance/*`, and `/api/schedules/trigger-*` are served
 * by legacy dispatch and are not in the v2 spec. They are a
 * dependency for the CTO lane (Wave 3B follow-on), not a parallel
 * implementation in this slice.
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import { readFileSync } from "node:fs";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

const UI_PATHS: Array<{ path: string; method: "get" | "post" | "delete" }> = [
  { path: "/api/schedules", method: "get" },
  { path: "/api/v2/tik/api_tik_schedule_create", method: "post" },
  { path: "/api/schedules/cancel", method: "post" },
  { path: "/api/schedules/cancel-all", method: "post" },
  { path: "/api/schedules/pause", method: "post" },
  { path: "/api/schedules/resume", method: "post" },
  { path: "/api/schedules/trigger", method: "post" },
  { path: "/api/v2/tik/api_tik_schedule_get", method: "get" },
  { path: "/api/v2/tik/api_tik_schedule_delete", method: "delete" },
  { path: "/api/v2/tik/api_tik_schedule_pause", method: "post" },
  { path: "/api/v2/tik/api_tik_schedule_resume", method: "post" },
  { path: "/api/v2/tik/api_tik_schedule_run_now", method: "post" },
  { path: "/api/v2/tik/api_tik_goal_list", method: "get" },
  { path: "/api/v2/tik/api_tik_goal_create", method: "post" },
  { path: "/api/schedule/operations", method: "get" },
  { path: "/api/schedule/ticks", method: "get" },
  { path: "/api/schedule/runs", method: "get" },
  { path: "/api/schedule/systems", method: "get" },
  { path: "/api/v2/tik/api_tik_approval_list", method: "get" },
  { path: "/api/schedules/flags", method: "get" },
  { path: "/api/schedules/controls", method: "get" },
];

describe("schedules UI consumes the v2 schedules routes (#7320 slice 2)", () => {
  it("the v2 OpenAPI document no longer carries schedules paths after legacy routes archived", () => {
    const doc = getPlatformOpenApiDocument() as {
      openapi: string;
      paths: Record<string, Record<string, unknown>>;
    };
    expect(doc.openapi).toBe("3.1.0");
    for (const { path, method } of UI_PATHS) {
      if (path.includes("/tik/")) expect(doc.paths[path]?.[method]).toBeDefined(); else expect(doc.paths[path]?.[method]).toBeUndefined(); // legacy schedules routes archived (#7865)
    }
  });

  it("the archived v2 schedules routes delegated to the Worker + D1 router", () => {
    const routes = readFileSync("archive/src/api/v2/routes/schedulesRunsRoutes.deprecated.ts", "utf8");
    expect(routes).toContain("handleCopilotSchedulesWorkerRoutes");
    expect(routes).not.toContain("SCHEDULED_AGENT");
    expect(routes).not.toContain("getStub");
    expect(routes).not.toContain("idFromName");
  });

  it("the Schedules UI reads the list through jobsApi, not a legacy route", () => {
    const jobsApi = readFileSync("src/client/jobsApi.ts", "utf8");
    // Issue #7390 slice 6: `listSchedules` no longer uses the
    // aliased `fetch("/api/schedules"` — it goes through the typed
    // client (`platformApiClient.GET("/api/schedules"`, same path,
    // same identity headers). The pin's intent is unchanged: the
    // panels read through jobsApi, never the route directly.
    expect(jobsApi).toContain('platformApiClient.GET("/api/v2/tik/api_tik_schedule_list"');
    expect(jobsApi).not.toContain('fetch("/api/schedules"');
    for (const file of ["src/client/SchedulesPanel.tsx", "src/client/ScheduledOptionsManager.tsx"]) {
      const text = readFileSync(file, "utf8");
      expect(text).toContain("listSchedules");
      expect(text).not.toContain('fetch("/api/schedules"');
      expect(text).not.toContain("fetch(`/api/schedules");
    }
  });
});
