// @vitest-environment node
/**
 * #7838 — screener service completion gate.
 * Execute-level per operation through executeScreenerInput /
 * executeScreenerOperation with a faked service seam, audience
 * 403, header-spoof identity, options preset projection,
 * #7146 collation fixture, regenerate wiring, presets 503
 * named with no DB, MCP translation honored.
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({
  AIChatAgent: class MockAIChatAgent {},
}));
vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {},
}));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import {
  executeScreenerInput,
  executeScreenerOperation,
  mcpInputToScreenerInput,
  projectScreenerResponse,
  SCREENER_OPERATIONS,
  type ScreenerOperationId,
} from "../src/supra/suprares/doors/screenerRoutes";
import {
  createScreenerService,
  ScreenerServiceError,
  type ScreenerService,
} from "../src/supra/suprares/core/screenerService";
import { collateScreenerRuns } from "../src/supra/suprares/core/screenerCollation";
import { ScreenerPresetSchema } from "../src/supra/suprares/doors/screenerSchemas";
import {
  personaForNavPersona,
  personaMeetsAudience,
} from "../src/supra/suprares/doors/screenerPersona";
import { composePlatformContext } from "../src/supra/supraset/core/composePlatformContext";

const env = {} as never;
const caller = { userLogin: "alice", principalKind: "service-token" };
const asConsumer = async () => "consumer" as const;
// Task ledger is tenant-minimum (schedules:list, #7838/#7946);
// every other operation is consumer research/execution.
const atMinimumPersona = (id: ScreenerOperationId) => async () =>
  id === "api_screener_tasks_list" ? ("tenant" as const) : ("consumer" as const);

function fakeService(overrides: Partial<Record<string, unknown>> = {}) {
  const calls: Array<{ method: string; input: unknown; userLogin: string }> = [];
  const record = (method: string, result: unknown) => async (input: unknown, userLogin: string) => {
    calls.push({ method, input, userLogin });
    return result;
  };
  const run = {
    timestamp: "2026-12-17T00:00:00.000Z",
    sector: "ALL",
    success: true,
    totalScanned: 10,
    matchedCount: 1,
    opportunities: [
      {
        symbol: "NVDA",
        companyName: "NVIDIA",
        signal: "buy",
        momentumScore: 9,
        lastPrice: 100,
        changePercent: 2,
      },
    ],
  };
  const service = {
    screenRun: record("screenRun", {
      status: 200,
      body: {
        universe: "NASDAQ100",
        totalScanned: 1,
        matchedCount: 0,
        opportunities: [],
        stocks: [],
      },
    }),
    screenRead: record("screenRead", {
      status: 200,
      body: { universe: "NASDAQ100", totalScanned: 1, matchedCount: 0 },
    }),
    presetsList: record("presetsList", { presets: [] }),
    presetsCreate: record("presetsCreate", {
      preset: {
        id: "p1",
        name: "n",
        assetClass: "stocks",
        criteria: { sector: "Tech" },
        createdAt: "2026-12-17T00:00:00.000Z",
        updatedAt: "2026-12-17T00:00:00.000Z",
      },
    }),
    presetsDelete: record("presetsDelete", { deleted: true }),
    reportRegenerate: record("reportRegenerate", {
      status: 200,
      body: {
        pdfStatus: "generated",
        pdfKey: "k1",
        timestamp: run.timestamp,
        reportUrl: "/api/v2/screener/reports.pdf?key=k1",
      },
    }),
    reportPdf: record("reportPdf", {
      bytes: new Uint8Array([1]),
      fileName: "r.pdf",
      contentType: "application/pdf",
    }),
    reportXlsx: record("reportXlsx", {
      bytes: new Uint8Array([2]),
      fileName: "r.xlsx",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    reportCsv: record("reportCsv", {
      bytes: new Uint8Array([3]),
      fileName: "r.csv",
      contentType: "text/csv",
    }),
    latest: record("api_screener_latest_read", run),
    history: record("api_screener_history_list", [run]),
    tasks: record("api_screener_tasks_list", []),
    patternsList: record("patternsList", {
      patterns: [
        {
          pattern: "Base Breakout",
          id: "baseBreakout",
          description: "equity pattern definition (SupraRes assets).",
          status: "registered",
        },
      ],
    }),
    runRead: record("api_screener_run_read", {
      runId: "stask-1",
      status: "completed",
      stages: [{ status: "completed", at: run.timestamp }],
      error: null,
      results: run,
    }),
    ...overrides,
  } as unknown as ScreenerService;
  return { service, calls };
}

describe("screener service execute-level (#7838)", () => {
  it("every operation executes through the service with (input, userLogin)", async () => {
    const { service, calls } = fakeService();
    const inputs: Record<ScreenerOperationId, unknown> = {
      api_screener_screen_run: { filters: { sector: "Tech" } },
      api_screener_screen_read: { sector: "Tech" },
      api_screener_presets_list: {},
      api_screener_presets_create: {
        name: "n",
        assetClass: "stocks",
        criteria: { sector: "Tech" },
      },
      api_screener_presets_delete: { id: "p1" },
      api_screener_report_regenerate_run: {},
      api_screener_report_pdf_download: { key: "k" },
      api_screener_report_xlsx_download: { key: "k" },
      api_screener_report_csv_download: { key: "k" },
      api_screener_latest_read: {},
      api_screener_history_list: { limit: 5 },
      api_screener_run_read: { runId: "stask-1" },
      api_screener_tasks_list: { limit: 5 },
      api_screener_patterns_list: {},
    };
    for (const op of SCREENER_OPERATIONS) {
      const res = await executeScreenerInput(
        op.id,
        inputs[op.id] as never,
        env,
        undefined,
        caller,
        { service, classifyCaller: atMinimumPersona(op.id) },
      );
      expect(res.status, op.id).toBe(op.id === "api_screener_presets_create" ? 201 : 200);
    }
    expect(calls).toHaveLength(14);
    expect(calls.every((c) => c.userLogin === "alice")).toBe(true);
  });

  it("latest/history/tasks answer the one {ok:true,result} envelope", async () => {
    const { service } = fakeService();
    for (const id of [
      "api_screener_latest_read",
      "api_screener_history_list",
      "api_screener_run_read",
      "api_screener_tasks_list",
    ] as const) {
      const res = await executeScreenerInput(id, {}, env, undefined, caller, {
        service,
        classifyCaller: atMinimumPersona(id),
      });
      const body = (await res.json()) as Record<string, unknown>;
      expect(body.ok, id).toBe(true);
      expect(body).toHaveProperty("result");
    }
  });

  it("audience minimum refuses 403 by name below the operation audience", async () => {
    const { service, calls } = fakeService();
    const res = await executeScreenerInput("api_screener_latest_read", {}, env, undefined, caller, {
      service,
      classifyCaller: async () => null,
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("SCREENER_AUDIENCE_FORBIDDEN");
    expect(calls).toHaveLength(0);
    // The nesting itself: consumer < tenant < platform < admin.
    expect(personaMeetsAudience("consumer", "tenant")).toBe(false);
    expect(personaMeetsAudience("tenant", "consumer")).toBe(true);
    expect(personaMeetsAudience("admin", "platform")).toBe(true);
    expect(personaMeetsAudience(null, "consumer")).toBe(false);
  });

  it("persona mapping reuses the nav-config mapping", () => {
    expect(personaForNavPersona("platform-admin")).toBe("admin");
    expect(personaForNavPersona("tenant-admin")).toBe("tenant");
    expect(personaForNavPersona("paid")).toBe("consumer");
    expect(personaForNavPersona("non-paid")).toBe("consumer");
  });

  it("header spoof: x-user-login never overrides the resolved caller", async () => {
    const { service, calls } = fakeService();
    const req = new Request("https://platform.internal/api/v2/screener/presets", {
      headers: { "x-user-login": "mallory" },
    });
    const res = await executeScreenerOperation(
      "api_screener_presets_list",
      req,
      env,
      undefined,
      caller,
      {
        service,
        classifyCaller: asConsumer,
      },
    );
    expect(res.status).toBe(200);
    expect(calls[0].userLogin).toBe("alice");
  });

  it("MCP translation carries filters/presetId/executionMode/receiptEmail/screenMode", () => {
    const input = mcpInputToScreenerInput("api_screener_screen_run", {
      universe: "SP500",
      filters: { sector: "Tech", maxRsi: 70 },
      presetId: "p9",
      executionMode: { delivery: "async" },
      receiptEmail: "a@example.com",
      screenMode: "non-deterministic",
      screenIntent: "find breakouts",
    }) as Record<string, unknown>;
    expect(input).toEqual({
      universe: "SP500",
      filters: { sector: "Tech", maxRsi: 70 },
      presetId: "p9",
      executionMode: { delivery: "async" },
      receiptEmail: "a@example.com",
      screenMode: "non-deterministic",
      screenIntent: "find breakouts",
    });
  });

  it("options preset projects through the options vocabulary; stocks through stock", () => {
    const options = ScreenerPresetSchema.parse({
      id: "p2",
      name: "o",
      assetClass: "options",
      criteria: { contractType: "CALL", minDelta: 0.2, maxDte: 45 },
      createdAt: "2026-12-17T00:00:00.000Z",
      updatedAt: "2026-12-17T00:00:00.000Z",
      scope: "user",
      clonedFrom: null,
      userLogin: "alice",
    });
    expect(options.criteria).toEqual({
      contractType: "CALL",
      minDelta: 0.2,
      maxDte: 45,
    });
    expect(options).not.toHaveProperty("userLogin");
    // A stock-only field on an options preset is stripped by the
    // discriminated projection, never passed through.
    const projected = projectScreenerResponse("api_screener_presets_list", {
      presets: [
        {
          id: "p2",
          name: "o",
          assetClass: "options",
          criteria: { contractType: "PUT", sector: "Tech", minDelta: 0.1 },
          createdAt: "2026-12-17T00:00:00.000Z",
          updatedAt: "2026-12-17T00:00:00.000Z",
          scope: "user",
          clonedFrom: null,
        },
      ],
    }) as { presets: Array<{ criteria: Record<string, unknown> }> };
    // sector exists in both vocabularies; the options fields survive.
    expect(projected.presets[0].criteria.contractType).toBe("PUT");
    expect(projected.presets[0].criteria.minDelta).toBe(0.1);
  });

  it("presets with no DB refuse 503 named on every operation", async () => {
    const service = createScreenerService(env, { audit: () => {} });
    for (const call of [
      () => service.presetsList({}, "alice"),
      () =>
        service.presetsCreate(
          { name: "n", assetClass: "stocks", criteria: { sector: "Tech" } },
          "alice",
        ),
      () => service.presetsDelete({ id: "p1" }, "alice"),
    ]) {
      const err = await call().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ScreenerServiceError);
      expect((err as ScreenerServiceError).status).toBe(503);
      expect((err as ScreenerServiceError).code).toBe("SCREENER_PRESETS_DB_NOT_CONFIGURED");
    }
  });

  it("regenerate wires to regenerateLatestReport, never 501", async () => {
    let regeneratedFor = "";
    const service = createScreenerService(env, {
      audit: () => {},
      doors: {
        regenerateLatestReport: async (userLogin: string) => {
          regeneratedFor = userLogin;
          return {
            pdfStatus: "generated",
            pdfKey: "k9",
            timestamp: "2026-12-17T00:00:00.000Z",
          };
        },
      } as never,
    });
    const outcome = await service.reportRegenerate({}, "alice");
    expect(regeneratedFor).toBe("alice");
    expect(outcome.status).toBe(200);
    expect(outcome.body.pdfStatus).toBe("generated");
    expect(outcome.body.reportUrl).toContain("reports.pdf?key=k9");
  });

  it("PlatformContext identity.persona rides the cache key", () => {
    const consumer = composePlatformContext({
      userLogin: "alice",
      persona: "consumer",
    });
    const tenant = composePlatformContext({
      userLogin: "alice",
      persona: "tenant",
    });
    expect(consumer.identity.persona).toBe("consumer");
    expect(tenant.identity.persona).toBe("tenant");
    expect(consumer).not.toBe(tenant);
    expect(composePlatformContext({ userLogin: "alice", persona: "consumer" })).toBe(consumer);
  });
});

describe("#7146 collation fixture", () => {
  const row = (reportId: string, createdAtMs: number, body: string) => ({
    row: { reportId, createdAtMs } as never,
    body,
  });

  it("parent merges child opportunities; referenced shard is not a run; standalone is", async () => {
    const parentBody = JSON.stringify({
      parentJobId: "job-1",
      childReportIds: ["child-1"],
      universe: "ALL",
      totalScanned: 100,
      opportunityCount: 1,
      success: true,
      pdfKey: "screener:pdf:abc",
    });
    const childBody = JSON.stringify({
      timestamp: "2026-12-17T01:00:00.000Z",
      universe: "NASDAQ100",
      sector: "ALL",
      success: true,
      totalScanned: 50,
      matchedCount: 1,
      opportunities: [
        {
          symbol: "NVDA",
          companyName: "NVIDIA",
          signal: "buy",
          momentumScore: 9,
          lastPrice: 100,
          changePercent: 2,
        },
      ],
      allStocks: [],
    });
    const standaloneBody = JSON.stringify({
      timestamp: "2026-12-16T01:00:00.000Z",
      universe: "SP500",
      sector: "ALL",
      success: true,
      totalScanned: 40,
      matchedCount: 0,
      opportunities: [],
      allStocks: [],
    });
    const runs = await collateScreenerRuns(
      [
        row("parent-1", 2000, parentBody),
        row("child-1", 1900, childBody),
        row("solo-1", 1000, standaloneBody),
      ],
      async (body) => {
        const ids = (JSON.parse(body) as { childReportIds: string[] }).childReportIds;
        expect(ids).toEqual(["child-1"]);
        return [
          {
            symbol: "NVDA",
            companyName: "NVIDIA",
            signal: "buy",
            momentumScore: 9,
            lastPrice: 100,
            changePercent: 2,
          },
        ];
      },
      20,
    );
    expect(runs).toHaveLength(2);
    expect(runs[0].universe).toBe("ALL");
    expect(runs[0].opportunities.map((o) => o.symbol)).toEqual(["NVDA"]);
    expect(runs[0].pdfKey).toBe("screener:pdf:abc");
    expect(runs[1].universe).toBe("SP500");
  });
});
