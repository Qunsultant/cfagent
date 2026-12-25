/**
 * Issue #359-15: characterization for the screener + research route extraction.
 *
 * Pins (a) the route inventory and relative order of the extracted handler in
 * src/server/routes/handlers/screenerResearch.ts - the matching order in routeRequest
 * is load-bearing, so the module must match the (path, method) pairs in the
 * same sequence as the original inline blocks; (b) the single delegation
 * call site in orchestrator.ts, at the exact original position (after the
 * market-data compare/screen delegation, before the task schedules block); (c)
 * behavior with mocked orchestrator helpers passed through the context:
 * owned paths return a Response (200 / 400 / 404 / 503 exactly as before),
 * non-owned paths return null (the orchestrator keeps routing) - the
 * handler ends with an explicit `return null`, never undefined (slice
 * #359-08 caught a missing-return-null bug on exactly this); (d) the #308
 * canonical seam stays orchestrator-owned: runResearchAndPublish arrives
 * via the context and is invoked with identical arguments (trigger source +
 * userLogin); (e) the research trigger imports
 * (triggerManualResearch/triggerScheduledResearch, shouldFireResearchTick,
 * RESEARCH_SCHEDULED_LAST_RUN_KEY) moved WITH the blocks out of
 * orchestrator.ts. Issue #6503 — the scheduled-tick route is retired:
 * nightly research is a stored schedule now, so the tick tests below
 * assert the path is no longer owned instead of its guard behavior.
 *
 * LANDMARK RULE (#405): position assertions anchor to DELEGATION CALLS or
 * own-domain markers, never to a neighboring domain's inline comments or
 * blocks. The delegation's lower bound (preceding position) anchors to the
 * handleMarketDataCompareScreenRoutes(...) delegation call - the reciprocal note
 * slice #359-14 left in tests/market_data_research_routes_extraction.test.ts. The
 * upper bound (the task schedules block) is NOT asserted here: it is slice
 * #359-16's domain and still inline; slice #379 must anchor its schedules
 * delegation's lower bound to the handleScreenerResearchRoutes(...)
 * delegation call when it extracts that block (reciprocal of this note).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";

import {
  handleScreenerResearchRoutes,
  type ScreenerResearchRouteDeps,
} from "../src/server/routes/handlers/screenerResearch";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditReportDb,
  D1AuditReportAdapter,
  ensureAuditReportSchema,
} from "../src/data/d1AuditReportAdapter";
import type { CanonicalReportRow } from "../src/data/auditReportPorts";
import { createScreenerService } from "../src/supra/suprares/core/screenerService";
import { doorScreener } from "./screenerDoorTestHelper";

/** #7838/#7949: screener runs/reports serve through the generated door. */
const legacyScreener = (
  ctx: ScreenerResearchRouteDeps,
  request: Request,
  path: string,
  userLogin: string,
) =>
  doorScreener(
    createScreenerService(ctx.env as never, { audit: () => {} }),
    path.includes("/runs") ? "api_screener_history_list" : "api_screener_report_pdf_download",
    request,
    userLogin,
    ctx.env,
  );

/** Issue #7131 — the D1 ledger tenant the rewritten read tests seed. */
const D1_TENANT = "tenant-7131";

/**
 * Issue #7131 — one canonical screener report row in a fresh D1
 * (the SupraRec ledger the read surface serves from now), ready
 * for the handler's `env`. The body is a ScreenerRunResult: the
 * timestamp + universe are what screenerRunResultFromReportBody
 * requires; the pdfKey is what /screener/reports.pdf serves from R2.
 */
function screenerRow(overrides: Partial<CanonicalReportRow> = {}): CanonicalReportRow {
  return {
    tenantId: D1_TENANT,
    workspaceId: D1_TENANT,
    reportId: "rep-r1",
    runId: "screener:2026-12-03T00:00:00.000Z",
    generationId: null,
    title: "Market screen — Technology",
    source: "screener",
    summary: "Scanned 100 symbols, 3 matched.",
    body: JSON.stringify({
      timestamp: "2026-12-03T00:00:00.000Z",
      universe: "nasdaq100",
      success: true,
      totalScanned: 100,
      matchedCount: 3,
      opportunities: [],
      trigger: "manual",
      pdfKey: "screener:r1",
    }),
    createdAtMs: Date.parse("2026-12-03T00:00:00.000Z"),
    updatedAtMs: Date.parse("2026-12-03T00:00:00.000Z"),
    version: 1,
    provenanceWriter: "test",
    provenanceSourceDo: "Orchestrator",
    provenanceSourceVersion: "1",
    linkedJobRunId: null,
    userLogin: "s1",
    bodyR2Key: null,
    ...overrides,
  };
}

async function seededD1(rows: CanonicalReportRow[]): Promise<MockD1Database> {
  const mock = new MockD1Database();
  const db = createD1AuditReportDb(mock as any);
  await ensureAuditReportSchema(db);
  const adapter = new D1AuditReportAdapter(db);
  for (const row of rows) await adapter.recordReport(row);
  return mock;
}

/** Issue #7131 — the R2 fake (same shape as tests/adapter-s5-1779.test.ts). */
function fakeBucket(objects: Map<string, { bytes: Uint8Array; fileName: string }>) {
  return {
    async get(key: string) {
      const obj = objects.get(key);
      if (!obj) return null;
      return {
        async arrayBuffer() {
          return obj.bytes.buffer.slice(
            obj.bytes.byteOffset,
            obj.bytes.byteOffset + obj.bytes.byteLength,
          ) as ArrayBuffer;
        },
        async text() {
          return new TextDecoder().decode(obj.bytes);
        },
        httpMetadata: { contentType: "application/pdf" },
        customMetadata: { fileName: obj.fileName },
      };
    },
  };
}

const src = (rel: string) => readFileSync(`src/${rel}`, "utf8");

const baseCtx = (overrides: Partial<ScreenerResearchRouteDeps> = {}): ScreenerResearchRouteDeps =>
  ({
    getScreenerDoors: vi.fn(),
    getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "test_user" })),
    // Issue #6355 - the feed/enrich stages now run for real (their steps
    // carry userLogin), so the fixture provides the agent the production
    // route always has, with an empty feed/enrich.
    getResearchExecutor: vi.fn(
      () =>
        ({
          runFeedStage: async (input: { runId?: string }) => ({
            runId: input.runId ?? "r1",
            asOf: new Date().toISOString(),
            regime: null,
            universe: "nasdaq100",
            universeError: null,
            symbols: [],
            quotes: [],
            universeSize: 0,
            quotesRetrieved: 0,
          }),
          runEnrichStage: async (feed: unknown, input: { runId?: string }) => ({
            runId: input.runId ?? "r1",
            asOf: new Date().toISOString(),
            feed,
            bySymbol: {},
          }),
        }) as any,
    ),
    runResearchAndPublish: vi.fn(async () => ({ success: true })),
    readSettingRaw: vi.fn(() => null),
    writeSetting: vi.fn(),
    ...overrides,
  }) as unknown as ScreenerResearchRouteDeps;

const req = (method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
  new Request(`https://agent.internal${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(headers || {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

const urlOf = (path: string) => new URL(`https://agent.internal${path}`);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("screener + research route inventory (extraction #378)", () => {
  it("the route conditions appear in the module in the original relative order", () => {
    const moduleSrc = src("server/routes/handlers/screenerResearch.ts");
    const markers = [
      // #7838: /screener/latest + report.pdf moved to the SupraRes
      // service; the handler inventory starts at options reports.
      'path.endsWith("/options/report.pdf") && request.method === "GET"',
      'path.endsWith("/research/run") && request.method === "POST"',
      'path.endsWith("/research/latest") && request.method === "GET"',
      'path.endsWith("/research/history") && request.method === "GET"',
      'path.endsWith("/research/settings") && request.method === "GET"',
      'path.endsWith("/research/settings") && request.method === "POST"',
      'path.endsWith("/research/evaluate") && request.method === "POST"',
    ];
    let last = -1;
    for (const marker of markers) {
      const idx = moduleSrc.indexOf(marker, last + 1);
      expect(idx, `expected route marker in module: ${marker}`).toBeGreaterThan(-1);
      expect(idx, `route marker out of order: ${marker}`).toBeGreaterThan(last);
      last = idx;
    }
  });

  it("the original inline blocks are gone from orchestrator.ts; one delegation stands at the original position", () => {
    const orchSrc = src("agents/orchestrator.ts");
    const dispatchSrc = src("supra/supravia/routeDispatch.ts");
    expect(dispatchSrc).toContain("handleScreenerResearchRoutes(execution, universal, ");
    // No leftover inline conditions for these paths.
    for (const cond of [
      'path.endsWith("/screener/reports.pdf")',
      'path.endsWith("/options/report.pdf")',
      'path.endsWith("/research/run")',
      'path.endsWith("/research/scheduled-tick")',
      'path.endsWith("/research/latest")',
      'path.endsWith("/research/history")',
      'path.endsWith("/research/settings")',
      'path.endsWith("/research/evaluate")',
    ]) {
      expect(orchSrc, `inline condition should be gone: ${cond}`).not.toContain(cond);
    }
    // The research trigger imports moved with the blocks.
    expect(orchSrc).not.toContain("triggerManualResearch");
    // Scheduled research execution remains a class-owned callback;
    // only the HTTP route implementation moved into this handler.
    expect(orchSrc).not.toContain("RESEARCH_SCHEDULED_LAST_RUN_KEY");
    expect(orchSrc).not.toContain("shouldFireResearchTick");
    // The delegation is invoked after the market-data compare/screen delegation
    // (slice #359-14's reciprocal note: anchor to the delegation call).
    const compareScreenIdx = dispatchSrc.indexOf(
      "handleMarketDataCompareScreenRoutes(execution, universal, ",
    );
    const mineIdx = dispatchSrc.indexOf("handleScreenerResearchRoutes(execution, universal, ");
    expect(compareScreenIdx, "market-data screening delegation must exist").toBeGreaterThan(-1);
    expect(mineIdx, "screener/research delegation must exist").toBeGreaterThan(-1);
    expect(
      mineIdx,
      "delegation must come after the market-data screening delegation",
    ).toBeGreaterThan(compareScreenIdx);
    // Context wiring is present: orchestrator-owned helpers arrive via the object.
    expect(dispatchSrc).toContain(
      "getScreenerDoors: (userLogin?: string) => deps.getScreenerDoors(userLogin)",
    );
    expect(dispatchSrc).toContain("runResearchAndPublish: (trigger, userLogin, selection) =>");
    expect(dispatchSrc).toContain("deps.runResearchAndPublish(trigger, userLogin, selection)");
    expect(dispatchSrc).toContain("if (screenerResearchResponse) return screenerResearchResponse;");
  });

  it("the module ends its handler with an explicit return null for non-owned paths", () => {
    const moduleSrc = src("server/routes/handlers/screenerResearch.ts");
    expect(moduleSrc).toContain("return null;");
  });
});

describe("screener + research behavior (extraction #378)", () => {
  it("returns null for paths it does not own", async () => {
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      baseCtx(),
      req("GET", "/nope"),
      urlOf("/nope"),
      "/nope",
      "s1",
    );
    expect(res).toBeNull();
    const res2 = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      baseCtx(),
      req("POST", "/screener/latest"),
      urlOf("/screener/latest"),
      "/screener/latest",
      "s1",
    );
    expect(res2).toBeNull(); // wrong method -> not owned
  });

  it("GET /api/v2/screener/runs returns history from the D1 ledger (#7131)", async () => {
    // Issue #7131 — the read surface serves the SupraRec D1
    // canonical rows (source "screener") now, never the
    // ScreenerAgent DO history (frozen and unread). The owner
    // login is the session id ("s1": no x-user-login header).
    const mock = await seededD1([screenerRow()]);
    const ctx = baseCtx({
      env: {
        AGENT_DB: mock,
        IAAA_TENANT_ID: D1_TENANT,
        SCREENER_CONFIG: JSON.stringify({ acquisition: { historyLimit: 7 } }),
      },
    });
    const res = await legacyScreener(
      ctx,
      req("GET", "/api/v2/screener/runs"),
      "/api/v2/screener/runs",
      "s1",
    );
    expect(res).not.toBeNull();
    const body = await (res as Response).json();
    expect(body.ok).toBe(true);
    expect(body.result).toHaveLength(1);
    expect(body.result[0].timestamp).toBe("2026-12-03T00:00:00.000Z");
    expect(body.result[0].universe).toBe("nasdaq100");
  });

  it("GET /api/v2/screener/reports.pdf returns 404 when no report exists, 200 PDF bytes when it does (#7131)", async () => {
    // Issue #7131 — the missing case is an empty D1 ledger (no
    // run, so no pdfKey) -> 404; the found case is a D1 row
    // carrying a pdfKey + the bytes in R2 under that key
    // (r2KeyForStorageKey("screener:r1") = "stocks/r1").
    const emptyMock = await seededD1([]);
    const missing = baseCtx({ env: { AGENT_DB: emptyMock, IAAA_TENANT_ID: D1_TENANT } });
    const res404 = await legacyScreener(
      missing,
      req("GET", "/api/v2/screener/reports.pdf"),
      "/api/v2/screener/reports.pdf",
      "s1",
    );
    expect((res404 as Response).status).toBe(404);
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    const mock = await seededD1([screenerRow()]);
    const bucket = fakeBucket(
      new Map([["stocks/r1", { bytes: pdfBytes, fileName: "screener.pdf" }]]),
    );
    const found = baseCtx({
      env: { AGENT_DB: mock, IAAA_TENANT_ID: D1_TENANT, REPORTS_BUCKET: bucket },
    });
    const res200 = await legacyScreener(
      found,
      req("GET", "/api/v2/screener/reports.pdf"),
      "/api/v2/screener/reports.pdf",
      "s1",
    );
    expect((res200 as Response).status).toBe(200);
    expect((res200 as Response).headers.get("content-type")).toBe("application/pdf");
    expect((res200 as Response).headers.get("content-disposition")).toContain("screener.pdf");
    expect(new Uint8Array(await (res200 as Response).arrayBuffer())).toEqual(pdfBytes);
  });

  it("GET /options/report.pdf looks up the keyed options PDF through the ScreenerAgent", async () => {
    const getOptionsPdfByKey = vi.fn(async (k: string) => ({
      bytes: new Uint8Array([1]),
      fileName: `${k}.pdf`,
    }));
    const ctx = baseCtx({ getScreenerDoors: vi.fn(() => ({ getOptionsPdfByKey }) as any) });
    const path = "/options/report.pdf?key=abc123";
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("GET", path),
      urlOf(path),
      "/options/report.pdf",
      "s1",
    );
    expect((res as Response).status).toBe(200);
    expect(getOptionsPdfByKey).toHaveBeenCalledWith("abc123");
  });

  it("POST /research/run triggers the orchestrator-owned pipeline with the manual trigger", async () => {
    const runResearchAndPublish = vi.fn(async () => ({ success: true, reportId: "rep-1" }));
    const ctx = baseCtx({ runResearchAndPublish: runResearchAndPublish as any });
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/run"),
      urlOf("/research/run"),
      "/research/run",
      "sess-9",
    );
    expect((res as Response).status).toBe(200);
    // Issue #5911 — the dispatched run id is handed to the pipeline, so the
    // report cannot mint a second one.
    // Issue #6036 — the dispatch carries the resolved venue (never an
    // unvalidated requested string), alongside the #5911 run id.
    expect(runResearchAndPublish).toHaveBeenCalledWith("manual", "sess-9", {
      runId: expect.stringMatching(/^run:[a-z0-9]+-[a-z0-9]+$/),
      brokerId: "alpaca",
      mode: "paper",
      // Issue #6355 - feed/enrich now run, so the call carries them and stage.
      feed: expect.objectContaining({ universe: "nasdaq100", quotes: [] }),
      enrich: expect.objectContaining({ bySymbol: {} }),
      stage: "analyze",
    });
    expect(await (res as Response).json()).toMatchObject({
      success: true,
      reportId: "rep-1",
      trigger: "manual",
      cutoverMode: "engine",
    });
  });

  it("POST /research/run uses x-user-login when present", async () => {
    const runResearchAndPublish = vi.fn(async () => ({ success: true }));
    const ctx = baseCtx({ runResearchAndPublish: runResearchAndPublish as any });
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/run", undefined, { "x-user-login": "trader42" }),
      urlOf("/research/run"),
      "/research/run",
      "sess-9",
    );
    expect((res as Response).status).toBe(200);
    expect(runResearchAndPublish).toHaveBeenCalledWith("manual", "trader42", {
      runId: expect.stringMatching(/^run:[a-z0-9]+-[a-z0-9]+$/),
      brokerId: "alpaca",
      mode: "paper",
      // Issue #6355 - feed/enrich now run, so the call carries them and stage.
      feed: expect.objectContaining({ universe: "nasdaq100", quotes: [] }),
      enrich: expect.objectContaining({ bySymbol: {} }),
      stage: "analyze",
    });
  });

  it("POST /research/scheduled-tick is retired: the path is no longer owned", async () => {
    const runResearchAndPublish = vi.fn();
    const writeSetting = vi.fn();
    const ctx = baseCtx({ runResearchAndPublish: runResearchAndPublish as any, writeSetting });
    // Issue #6503 — nightly research is a real stored schedule now,
    // fired through runResearchSchedule; the tick route is gone, so
    // the handler returns null (the orchestrator keeps routing) and
    // nothing runs and no guard marker is written.
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/scheduled-tick", undefined, { "x-user-login": "cronbot" }),
      urlOf("/research/scheduled-tick"),
      "/research/scheduled-tick",
      "s1",
    );
    expect(res).toBeNull();
    expect(runResearchAndPublish).not.toHaveBeenCalled();
    expect(writeSetting).not.toHaveBeenCalled();
  });

  it("GET /research/latest returns a null latest when no agent is configured", async () => {
    const ctx = baseCtx({ getResearchExecutor: vi.fn(() => null) });
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("GET", "/research/latest"),
      urlOf("/research/latest"),
      "/research/latest",
      "s1",
    );
    expect((res as Response).status).toBe(200);
    expect(await (res as Response).json()).toEqual({ latest: null });
  });

  it("GET /research/settings returns 503 when the ResearchExecutor binding is missing", async () => {
    const ctx = baseCtx({ getResearchExecutor: vi.fn(() => null) });
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("GET", "/research/settings"),
      urlOf("/research/settings"),
      "/research/settings",
      "s1",
    );
    expect((res as Response).status).toBe(503);
  });

  it("POST /research/settings saves through the agent", async () => {
    const saveConfig = vi.fn(async (p: any) => ({ ok: true, saved: p }));
    const ctx = baseCtx({ getResearchExecutor: vi.fn(() => ({ saveConfig }) as any) });
    const res = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/settings", { pmccEnabled: false }),
      urlOf("/research/settings"),
      "/research/settings",
      "s1",
    );
    expect((res as Response).status).toBe(200);
    expect(saveConfig).toHaveBeenCalledWith({ pmccEnabled: false });
  });

  it("POST /research/evaluate requires runId and otherwise returns the evaluation", async () => {
    const evaluateRun = vi.fn(async () => ({ score: 0.9 }));
    const ctx = baseCtx({ getResearchExecutor: vi.fn(() => ({ evaluateRun }) as any) });
    const bad = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/evaluate", {}),
      urlOf("/research/evaluate"),
      "/research/evaluate",
      "s1",
    );
    expect((bad as Response).status).toBe(400);
    const good = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/evaluate", { runId: "r1" }),
      urlOf("/research/evaluate"),
      "/research/evaluate",
      "s1",
    );
    expect((good as Response).status).toBe(200);
    expect(await (good as Response).json()).toEqual({ evaluation: { score: 0.9 } });
    expect(evaluateRun).toHaveBeenCalledWith("r1", "s1");
  });

  it("research dispatch and stage control run without ctx.getOrm() (DO-exit D1)", async () => {
    const getOrm = vi.fn(() => undefined as any);
    const runResearchAndPublish = vi.fn(async () => ({ success: true }));
    const ctx = baseCtx({ getOrm, runResearchAndPublish: runResearchAndPublish as any });

    const runRes = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/run"),
      urlOf("/research/run"),
      "/research/run",
      "sess-sql",
    );
    expect((runRes as Response).status).toBe(200);
    expect(getOrm).not.toHaveBeenCalled();

    const stageRes = await handleScreenerResearchRoutes(
      undefined,
      undefined,
      ctx,
      req("POST", "/research/runs/r-sql-1/stages/analyze", { op: "status" }),
      urlOf("/research/runs/r-sql-1/stages/analyze"),
      "/research/runs/r-sql-1/stages/analyze",
      "sess-sql",
    );
    expect((stageRes as Response).status).toBe(200);
    expect(getOrm).not.toHaveBeenCalled();
  });
});
