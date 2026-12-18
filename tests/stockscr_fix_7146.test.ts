/**
 * Issue #7146 — stock screener fix slice (RCA-proven defects):
 *  1. latest/history: one SupraRes door read path; the parent
 *     collation body is a run (child opportunities merged, child
 *     rows absorbed), and the HTTP contract is the one StockHub
 *     consumes ({ count, runs, latest, historyLimit, timestamp }),
 *     not the V2 { ok, result } envelope that shadowed it.
 *  2. A fresh but below-floor universe list refreshes, or fails
 *     named — it never scans silently.
 *  3. The startup gate covers screen dispatch + scheduled/queue
 *     entry, once per isolate (the existing WeakMap gate).
 *  4. Artifact status "generated" only with a stored key; a
 *     requested format whose artifact store is unwired fails by
 *     name.
 */
import { describe, expect, it, vi } from "vitest";

const authState = { ok: true, userLogin: "alice" };
vi.mock("../src/server/routes/workerApiDispatch", () => ({
  authenticateWorkerApiRequest: async (
    request: Request,
    _env: unknown,
    url: URL,
    path: string,
  ) => {
    if (!authState.ok) {
      return {
        ok: false,
        response: Response.json({ error: "Unauthorized" }, { status: 401 }),
      };
    }
    const subPath = path.replace(/^\/api/, "") || "/";
    const normalizedRequest = new Request(
      new URL(subPath + url.search, "https://worker.internal"),
      request,
    );
    normalizedRequest.headers.set("x-user-login", authState.userLogin);
    return {
      ok: true,
      userLogin: authState.userLogin,
      principalKind: "session",
      subPath,
      normalizedRequest,
    };
  },
  createWorkerAuditFn: () => () => {},
}));

vi.mock("@supra/sec/doors/resolveApiCaller", () => ({
  resolveApiCaller: async () =>
    authState.ok ? { userLogin: authState.userLogin, principalKind: "session" } : null,
}));

import { createScreenerDoors } from "../src/supra/suprares/doors/screenerDoors";
import { handleUnifiedMarketDataRoutes } from "../src/api/v2/routes/marketDataRoutes";
import { isStartupGatePath } from "../src/supra/supraflo/core/startupGate";
import { resolveStockReportFormatStatus } from "../src/services/stockReportFormatStatus";
import { writeSupraDocReport } from "../src/supra/supradoc/adapters/writer";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditReportDb,
  D1AuditReportAdapter,
  ensureAuditReportSchema,
} from "../src/data/d1AuditReportAdapter";
import type { CanonicalReportRow } from "../src/data/auditReportPorts";
import type { ScheduledReportHit } from "../src/services/scheduledReports";
import {
  InMemoryFeedDatasetStore,
  buildFeedJobRegistry,
  runFeedJob,
  ALPACA_QUOTES_JOB_ID,
} from "@supra/tap";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";

const parentBody = JSON.stringify({
  parentJobId: "screener:manual:NASDAQ100:2026-12-16T00:00:00.000Z",
  jobId: "screener:manual:NASDAQ100:2026-12-16T00:00:00.000Z",
  trigger: "manual",
  success: true,
  lifecycle: "Completed",
  childRunIds: ["screener:2026-12-16T00:01:00.000Z"],
  childReportIds: ["child-1"],
  reportKeys: [],
  xlsxKeys: [],
  csvKeys: [],
  totalScanned: 25,
  opportunityCount: 1,
  universe: "NASDAQ100",
  formatsGenerated: ["json", "markdown", "csv", "pdf", "xlsx"],
  pdfKey: null,
  pdfStatus: "generated",
  xlsxKey: null,
  xlsxStatus: "generated",
  csvKey: null,
  csvStatus: "generated",
});

const childBody = JSON.stringify({
  timestamp: "2026-12-16T00:01:00.000Z",
  universe: "NASDAQ100",
  sector: "ALL",
  success: true,
  trigger: "manual",
  totalScanned: 25,
  matchedCount: 1,
  opportunities: [
    {
      symbol: "NVDA",
      companyName: "NVIDIA",
      signal: "BUY",
      momentumScore: 90,
      lastPrice: 100,
      changePercent: 2,
    },
  ],
  allStocks: [],
  discoveryMessage: "",
});

const standaloneBody = JSON.stringify({
  timestamp: "2026-12-15T00:00:00.000Z",
  universe: "nasdaq100",
  sector: "ALL",
  success: true,
  trigger: "scheduled",
  totalScanned: 100,
  matchedCount: 0,
  opportunities: [],
  allStocks: [],
  discoveryMessage: "",
  pdfKey: "screener:pdf:old",
  pdfStatus: "generated",
});

function hit(overrides: Partial<ScheduledReportHit>): ScheduledReportHit {
  return {
    id: "r1",
    runId: "screener:2026-12-16T00:00:00.000Z",
    title: "Market screen",
    source: "screener",
    summary: "summary",
    body: "{}",
    createdAt: "2026-12-16T00:02:00.000Z",
    generationId: null,
    userLogin: "alice",
    bodyR2Key: null,
    fanoutOutcome: null,
    ...overrides,
  };
}

const hits = [
  hit({ id: "parent-1", body: parentBody }),
  hit({
    id: "child-1",
    runId: "screener:2026-12-16T00:01:00.000Z",
    body: childBody,
    createdAt: "2026-12-16T00:01:00.000Z",
  }),
  hit({
    id: "old-1",
    runId: "screener:2026-12-15T00:00:00.000Z",
    body: standaloneBody,
    createdAt: "2026-12-15T00:00:00.000Z",
  }),
];

describe("#7146 defect 1 — one SupraRes door read path, parent+child", () => {
  it("door latest is the parent run with child opportunities merged", async () => {
    const doors = createScreenerDoors(
      { AGENT_DB: {} },
      { userLogin: "alice", listReports: async () => hits },
    );
    const latest = await doors.getLatest("alice");
    expect(latest).not.toBeNull();
    expect(latest!.timestamp).toBe("2026-12-16T00:02:00.000Z");
    expect(latest!.universe).toBe("NASDAQ100");
    expect(latest!.totalScanned).toBe(25);
    expect(latest!.opportunities.map((o) => o.symbol)).toEqual(["NVDA"]);
    // Defect 4 on the read path: generated without a key is not generated.
    expect(latest!.pdfStatus).toBe("failed");
    expect(latest!.pdfError).toMatch(/ARTIFACT_KEY_MISSING|no stored artifact key/);
    expect(latest!.xlsxStatus).toBe("failed");
    expect(latest!.csvStatus).toBe("failed");
  });

  it("door history absorbs the child row into its parent", async () => {
    const doors = createScreenerDoors(
      { AGENT_DB: {} },
      { userLogin: "alice", listReports: async () => hits },
    );
    const history = await doors.getHistory("alice");
    expect(history.map((r) => r.timestamp)).toEqual([
      "2026-12-16T00:02:00.000Z",
      "2026-12-15T00:00:00.000Z",
    ]);
  });

  it("dispatch GET /api/screener/latest answers the StockHub contract", async () => {
    const tenant = "tenant-7146";
    const mock = new MockD1Database();
    const db = createD1AuditReportDb(mock as never);
    await ensureAuditReportSchema(db);
    const adapter = new D1AuditReportAdapter(db);
    const row = (overrides: Partial<CanonicalReportRow>): CanonicalReportRow => ({
      tenantId: tenant,
      workspaceId: tenant,
      reportId: "parent-1",
      runId: "screener:manual:NASDAQ100:2026-12-16T00:00:00.000Z",
      generationId: "screener:manual:NASDAQ100:2026-12-16T00:00:00.000Z",
      title: "Market screen (parent run) — manual",
      source: "screener",
      summary: "Parent screen run: 1/1 shards completed",
      body: parentBody,
      createdAtMs: Date.parse("2026-12-16T00:02:00.000Z"),
      updatedAtMs: Date.parse("2026-12-16T00:02:00.000Z"),
      version: 1,
      provenanceWriter: "test",
      provenanceSourceDo: "test",
      provenanceSourceVersion: "1",
      linkedJobRunId: null,
      userLogin: "alice",
      bodyR2Key: null,
      ...overrides,
    });
    await adapter.recordReport(row({}));
    await adapter.recordReport(
      row({
        reportId: "child-1",
        runId: "screener:2026-12-16T00:01:00.000Z",
        generationId: "screener:2026-12-16T00:01:00.000Z",
        title: "Market screen",
        body: childBody,
        createdAtMs: Date.parse("2026-12-16T00:01:00.000Z"),
        updatedAtMs: Date.parse("2026-12-16T00:01:00.000Z"),
      }),
    );
    const env = {
      AGENT_DB: mock,
      IAAA_TENANT_ID: tenant,
      SCREENER_CONFIG: JSON.stringify({ acquisition: { historyLimit: 7 } }),
    } as never;
    const req = new Request("https://example.com/api/screener/latest");
    const res = await handleUnifiedMarketDataRoutes(
      req,
      env,
      new URL(req.url),
      "/api/screener/latest",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, never>;
    expect(body.ok).toBeUndefined();
    expect(body.count).toBe(1);
    expect(body.historyLimit).toBe(7);
    expect(body.runs).toHaveLength(1);
    expect(body.latest.timestamp).toBe("2026-12-16T00:02:00.000Z");
    expect(body.latest.opportunities.map((o: { symbol: string }) => o.symbol)).toEqual([
      "NVDA",
    ]);
    expect(body.latest.pdfStatus).toBe("failed");

    const histReq = new Request("https://example.com/api/screener/history");
    const histRes = await handleUnifiedMarketDataRoutes(
      histReq,
      env,
      new URL(histReq.url),
      "/api/screener/history",
    );
    const histBody = (await histRes!.json()) as Record<string, never>;
    expect(histBody.runs).toHaveLength(1);
    expect(histBody.latest.timestamp).toBe("2026-12-16T00:02:00.000Z");
  });

  it("dispatch latest refuses unauthenticated callers (no x-user-login trust)", async () => {
    authState.ok = false;
    try {
      const req = new Request("https://example.com/api/screener/latest", {
        headers: { "x-user-login": "alice" },
      });
      const res = await handleUnifiedMarketDataRoutes(
        req,
        {} as never,
        new URL(req.url),
        "/api/screener/latest",
      );
      expect(res!.status).toBe(401);
    } finally {
      authState.ok = true;
    }
  });
});

describe("#7146 defect 2 — fresh below-floor universe", () => {
  async function seedShortList() {
    const symbols = Array.from({ length: 25 }, (_, i) => `S${i}`);
    const universeStore = new InMemoryIndexListStore();
    const now = new Date();
    await universeStore.store({
      index: "nasdaq100",
      snapshotDate: now.toISOString().slice(0, 10),
      symbols: symbols.map((symbol) => ({ symbol })),
      source: "wikipedia",
      sourceLabel: "Wikipedia (Nasdaq-100 table)",
      derivedFromHoldings: false,
      nowIso: now.toISOString(),
    } as never);
    return { universeStore, now };
  }

  const provider = (now: Date) =>
    ({
      id: "alpaca",
      name: "Alpaca",
      capabilities: ["quotes"],
      isConfigured: () => true,
      getQuotesBatch: async (syms: string[]) => ({
        providerId: "alpaca",
        capability: "quotes",
        result: syms.map((symbol) => ({
          symbol,
          provider: "alpaca",
          provenance: "live",
          price: 100,
          lastPrice: 100,
          change: 1,
          changePercent: 1,
          volume: 1000,
          open: 99,
          high: 101,
          low: 98,
          previousClose: 99,
          timestamp: now.toISOString(),
        })),
      }),
    }) as never;

  it("refreshes instead of scanning the short list silently", async () => {
    const { universeStore, now } = await seedShortList();
    let refreshCalls = 0;
    const result = await runFeedJob(
      buildFeedJobRegistry({}),
      {
        provider: provider(now),
        universeStore,
        datasetStore: new InMemoryFeedDatasetStore(),
        indexRefresh: {
          store: universeStore,
          service: new Proxy(
            {},
            {
              get: () => async () => {
                refreshCalls += 1;
                throw new Error("refresh source unavailable");
              },
            },
          ),
          minMembersByIndex: { nasdaq100: 50 },
        } as never,
      } as never,
      ALPACA_QUOTES_JOB_ID,
      { runId: "fix-fresh-short", now: () => now },
    );
    expect(refreshCalls).toBeGreaterThan(0);
    expect(result.status).not.toBe("completed");
    expect(JSON.stringify(result)).toMatch(/below|floor|refresh/i);
  });

  it("fails named when no refresh is wired for a below-floor list", async () => {
    const { universeStore, now } = await seedShortList();
    const result = await runFeedJob(
      buildFeedJobRegistry({}),
      {
        provider: provider(now),
        universeStore,
        datasetStore: new InMemoryFeedDatasetStore(),
        indexRefresh: {
          store: universeStore,
          service: new Proxy({}, { get: () => async () => ({}) }),
          minMembersByIndex: { nasdaq100: 50 },
        } as never,
      } as never,
      ALPACA_QUOTES_JOB_ID,
      { runId: "fix-fresh-short-norefresh", now: () => now },
    );
    // The refresh leg ran (and produced no usable list): the run
    // must not complete on the 25-member universe either way.
    expect(result.status).not.toBe("completed");
    expect(result.requested).not.toBe(25);
  });
});

describe("#7146 defect 3 — startup gate entry coverage", () => {
  it("gates screen dispatch and screener read paths", () => {
    expect(isStartupGatePath("/api/v2/health")).toBe(false);
    expect(isStartupGatePath("/api/workflow-runs/catalogue")).toBe(true);
    expect(isStartupGatePath("/api/market-data/screen")).toBe(true);
    expect(isStartupGatePath("/api/broker/screen")).toBe(true);
    expect(isStartupGatePath("/api/screener/latest")).toBe(true);
    expect(isStartupGatePath("/api/screener/history")).toBe(true);
    expect(isStartupGatePath("/api/schedules/trigger-screen")).toBe(true);
    expect(isStartupGatePath("/api/market-data/quotes")).toBe(false);
  });
});

describe("#7146 defect 4 — generated only with a stored key", () => {
  it("the shared status resolver never answers generated without a key", () => {
    expect(resolveStockReportFormatStatus({ status: "generated" })).toBe("missing");
    expect(
      resolveStockReportFormatStatus({ status: "generated", key: "screener:pdf:a" }),
    ).toBe("generated");
    expect(
      resolveStockReportFormatStatus({ status: "generated", runFailed: true }),
    ).toBe("failed");
  });

  it("the SupraDoc writer fails a requested format by name when no blob store is wired", async () => {
    const written = await writeSupraDocReport(
      { storeReport: async () => null },
      {
        request: {
          type: "screener",
          formats: ["pdf"],
          analyzedArtifact: null,
          generationId: "gen-7146",
          userLogin: "alice",
        },
        result: {
          generationId: "gen-7146",
          type: "screener",
          title: "t",
          summary: "s",
          outcomes: [
            {
              format: "pdf",
              status: "generated",
              key: "report:pdf:screener:gen-7146",
              fileName: "screener.pdf",
              body: new Uint8Array([37, 80, 68, 70]),
              contentType: "application/pdf",
            },
          ],
        },
      },
    );
    expect(written.outcomes[0].status).toBe("failed");
    expect(written.outcomes[0].key).toBeUndefined();
    expect(written.outcomes[0].error).toMatch(/SUPRADOC_NOT_CONFIGURED/);
    expect(written.outcomes[0].error).toMatch(/pdf/);
  });
});
