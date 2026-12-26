// @vitest-environment node
/**
 * #7838/#7946 — persona door enforcement + parameterized run
 * lookup + enrich migration pins.
 * Audience is derived by audience rule
 * (consumer research/execution only; schedules/jobs tenant+;
 * workflows platform+; platform-admin admin), enforced
 * server-side at the v2/MCP door, the A2A dispatch, and the
 * InvHub strategy-profile door with a coded refusal.
 * GET /api/v2/screener/runs/{runId} answers status/stages/
 * error/results from the ledger, coded 404 when unknown.
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { readFileSync } from "node:fs";
import {
  executeScreenerInput,
  SCREENER_OPERATIONS,
} from "../../../../src/supra/suprares/doors/screenerRoutes";
import {
  minimumPersonaForSurface,
  SCREENER_AUDIENCE_FORBIDDEN,
} from "../../../../src/supra/suprares/doors/screenerPersona";
import { dispatchScreenerA2A } from "../../../../src/supra/suprares/doors/screenerA2aDoors";
import { handleStrategyProfileReads } from "../../../../src/supra/suprares/doors/strategyProfileDoors";
import {
  createScreenerService,
  ScreenerServiceError,
  type ScreenerService,
} from "../../../../src/supra/suprares/core/screenerService";

const env = {} as never;
const caller = { userLogin: "alice", principalKind: "api-key" };

describe("persona composition derivation (#7946)", () => {
  it("consumer research/execution, tenant schedules, platform workflows, admin platform-admin", () => {
    expect(minimumPersonaForSurface("stock-screener-v2:screener")).toBe("consumer");
    expect(minimumPersonaForSurface("stock-screener-v2:runs")).toBe("consumer");
    expect(minimumPersonaForSurface("options-screener:strategy-panel")).toBe("consumer");
    expect(minimumPersonaForSurface("schedules:list")).toBe("tenant");
    expect(minimumPersonaForSurface("workflow-runs:workflows")).toBe("platform");
    expect(minimumPersonaForSurface("platform-admin:tenants")).toBe("admin");
    expect(minimumPersonaForSurface("no-such-surface")).toBeNull();
  });

  it("every screener operation audience is its surface derivation", () => {
    // #7949 shape: id = api_<remainder>, persona/audience/scope
    // declared once in op.access. The surface each operation
    // serves is pinned here so the declared persona must still
    // equal its nav-composition derivation (#7838/#7946):
    // research/execution consumer, task ledger (schedules:list)
    // tenant — never widened to consumer.
    const surfaceByName: Record<string, string> = {
      screener_screen_run: "stock-screener-v2:screener",
      screener_screen_read: "stock-screener-v2:screener",
      screener_presets_list: "stock-hub:presets",
      screener_presets_create: "stock-hub:presets",
      screener_presets_delete: "stock-hub:presets",
      screener_report_regenerate_run: "stock-screener-v2:runs",
      screener_report_pdf_download: "stock-screener-v2:runs",
      screener_report_xlsx_download: "stock-screener-v2:runs",
      screener_report_csv_download: "stock-screener-v2:runs",
      screener_latest_read: "stock-screener-v2:runs",
      screener_run_read: "stock-screener-v2:runs",
      screener_history_list: "stock-screener-v2:runs",
      screener_tasks_list: "schedules:list",
    };
    expect(Object.keys(surfaceByName).sort()).toEqual(
      SCREENER_OPERATIONS.map((o) => o.name).sort(),
    );
    for (const op of SCREENER_OPERATIONS) {
      expect(op.access.persona, op.id).toBe(minimumPersonaForSurface(surfaceByName[op.name]));
    }
    const tasks = SCREENER_OPERATIONS.find((o) => o.id === "api_screener_tasks_list");
    expect(tasks?.access.persona).toBe("tenant");
  });

  it("consumer is refused the task ledger by coded 403; tenant passes", async () => {
    const service = {
      tasks: async () => [],
    } as unknown as ScreenerService;
    const refused = await executeScreenerInput(
      "api_screener_tasks_list",
      {},
      env,
      undefined,
      caller,
      {
        service,
        classifyCaller: async () => "consumer",
      },
    );
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe(SCREENER_AUDIENCE_FORBIDDEN);
    const allowed = await executeScreenerInput(
      "api_screener_tasks_list",
      {},
      env,
      undefined,
      caller,
      {
        service,
        classifyCaller: async () => "tenant",
      },
    );
    expect(allowed.status).toBe(200);
  });

  it("A2A list_tasks refuses a consumer principal, coded", async () => {
    const data = await dispatchScreenerA2A(
      { SERVICE_USER_LOGIN: "svc" } as never,
      { operation: "screener.list_tasks" },
      {
        doors: {
          getLatest: async () => null,
          getHistory: async () => [],
          listScreenerTasks: async () => [],
        },
        classifyCaller: async () => "consumer",
      },
    );
    expect(data.ok).toBe(false);
    expect(data.code).toBe("forbidden");
    expect((data.result as { code: string }).code).toBe(SCREENER_AUDIENCE_FORBIDDEN);
  });

  it("InvHub strategy-profile door refuses unclassified, coded, before store read", async () => {
    let read = false;
    const res = await handleStrategyProfileReads(
      {
        store: {
          list: async () => {
            read = true;
            return [];
          },
          get: async () => {
            read = true;
            return null;
          },
        } as never,
        broker: "alpaca" as never,
        environment: "paper",
        userLogin: "alice",
        d1Bound: true,
        persona: null,
      },
      { profiles: true, profileId: null },
    );
    expect(res?.status).toBe(403);
    expect((await res!.json()).code).toBe(SCREENER_AUDIENCE_FORBIDDEN);
    expect(read).toBe(false);
  });
});

describe("parameterized run lookup (#7838)", () => {
  const run = {
    timestamp: "2026-12-20T00:00:00.000Z",
    sector: "ALL",
    success: true,
    totalScanned: 25,
    matchedCount: 2,
    opportunities: [],
  };
  const task = {
    id: "stask-1",
    idempotencyKey: "k1",
    trigger: "manual",
    universe: "NASDAQ100",
    sector: "ALL",
    userLogin: "alice",
    status: "running",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:01:00.000Z",
    heartbeatAt: "2026-12-20T00:01:00.000Z",
    history: [
      { status: "queued", at: "2026-12-20T00:00:00.000Z" },
      { status: "running", at: "2026-12-20T00:00:30.000Z", note: "shard 1/4" },
    ],
  };

  function serviceWith(doors: Record<string, unknown>, runs = [run]) {
    return createScreenerService(env, {
      doors: doors as never,
      latestRuns: async () => runs as never,
    });
  }

  it("in-flight task: status + stages, results null, error null", async () => {
    const service = serviceWith({ getScreenerTask: async () => task }, []);
    const out = await service.runRead({ runId: "stask-1" }, "alice");
    expect(out.status).toBe("running");
    expect(out.stages.map((s) => s.status)).toEqual(["queued", "running"]);
    expect(out.error).toBeNull();
    expect(out.results).toBeNull();
  });

  it("canonical screener:<timestamp>: completed with results", async () => {
    const service = serviceWith({ getScreenerTask: async () => null });
    const out = await service.runRead({ runId: `screener:${run.timestamp}` }, "alice");
    expect(out.status).toBe("completed");
    expect(out.results?.matchedCount).toBe(2);
  });

  it("unknown runId is a coded 404", async () => {
    const service = serviceWith({ getScreenerTask: async () => null }, []);
    await expect(service.runRead({ runId: "stask-nope" }, "alice")).rejects.toMatchObject({
      status: 404,
      code: "SCREENER_RUN_NOT_FOUND",
    } satisfies Partial<ScreenerServiceError>);
  });

  it("door: GET runs/{runId} generated from registry, consumer audience", () => {
    const op = SCREENER_OPERATIONS.find((o) => o.id === "api_screener_run_read");
    expect(op?.name).toBe("screener_run_read");
    expect(op?.method).toBe("get");
    expect(op?.path).toBe("/api/v2/screener/runs/{runId}");
    expect(op?.mcpTool).toBe("mcp_screener_run_read");
    expect(op?.access.persona).toBe("consumer");
  });
});

describe("enrich migration (#7838)", () => {
  it("idempotent DDL-only table + indexes, no seed DML, no runtime DDL", () => {
    const sql = readFileSync(
      "src/data/migrations/20261220044000_job_enriched_datasets_7838.sql",
      "utf8",
    );
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `job_enriched_datasets`");
    for (const idx of [
      "idx_job_enriched_datasets_job",
      "idx_job_enriched_datasets_job_id",
      "idx_job_enriched_datasets_feed_job_id",
      "idx_job_enriched_datasets_source_id",
    ]) {
      expect(sql).toContain(`CREATE INDEX IF NOT EXISTS \`${idx}\``);
    }
    expect(sql).toContain("REFERENCES `job_pipeline_definitions`(`job_id`)");
    expect(sql).toContain("REFERENCES `agent_data_providers`(`id`)");
    const body = sql.replace(/--.*$/gm, "");
    expect(body).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/im);
  });
});
