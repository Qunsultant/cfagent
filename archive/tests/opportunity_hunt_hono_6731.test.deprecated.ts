// superseded-by: tests/opportunity_hunt_hono_6731.test.ts (#8070 archive absorption, Joint-Successors #8763)
// @vitest-environment node
/**
 * Issue #6731 — Opportunity Hunt API on Hono in the Worker.
 *
 * Route tests run the REAL hunt evaluator over mocked persisted bars,
 * so the setups asserted here are the evaluator's own answers, not
 * fixtures of the route (same bars as the DO-route suite,
 * tests/opportunity_hunt_6273.test.tsx). The replay-parity test calls
 * the DO route and the Hono route with the SAME mocked bars and
 * compares the bodies: the move must not change what the hunt
 * returns. The report test writes the canonical row to a real
 * in-memory D1 (MockD1Database) and reads it back through the D1
 * adapter — the DO mas_reports store is never written.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (c: any) => c }));

// #7412 — one sync mock of the @supra/tap barrel. Two mocks on main
// (one per feed module) collapsed onto the barrel by the rewrite, so the
// second replaced the first and the barrel mock lacked
// FEED_PIPELINE_CATALOG (read at module scope by analyzePipelineJobs)
// and createFeedDatasetAdapter. An async importOriginal mock does NOT
// work here: the barrel's graph pulls the source under test in while
// the factory awaits, so the source binds the real functions and the
// test's mocks never apply (proven by scratch). FEED_PIPELINE_CATALOG
// is [] because these tests stub the feed layer and never exercise the
// quotes path; analyzePipelineJobs only filters it at module scope.
vi.mock("@supra/tap", () => ({
  createFeedDatasetAdapter: vi.fn(),
  buildFeedJobRegistry: vi.fn(),
  readPersistedTechnicalsBars: vi.fn(),
  YAHOO_TECHNICALS_JOB_ID: "yahoo-technicals",
  FEED_PIPELINE_CATALOG: [],
}));

vi.mock("@supra/sec/gateway/resolveApiCaller", () => ({
  resolveApiCaller: vi.fn(),
}));

// Spread the real barrel (#7800): the import graph now reaches
// registerSupraDocMcpTools through commands.ts, so a one-export mock
// no longer satisfies it. Only runReportPipeline is stubbed.
vi.mock("@supra/doc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@supra/doc")>()),
  runReportPipeline: vi.fn(),
}));

import { createFeedDatasetAdapter } from "@supra/tap";
import {
  buildFeedJobRegistry,
  readPersistedTechnicalsBars,
} from "@supra/tap";
import { resolveApiCaller } from "@supra/sec/gateway/resolveApiCaller";
import { runReportPipeline } from "@supra/doc";
import { handleHuntApiRoutes } from "../src/api/huntHonoApp";
import {
  handleOpportunityHuntRoutes,
  type OpportunityHuntRouteDeps,
} from "../src/server/routes/handlers/opportunityHunt";
import { handleCoreLateRoutes } from "../src/server/routes/core";
import {
  JOB_DEFINITION_SPECS,
  listJobDefinitionSpecs,
  resolveJobDefinitionSpec,
} from "../src/supra/supraflo/seeds/jobDefinitionCatalog";
import { API_ENDPOINT_CATALOG } from "../src/client/iaaaEndpointCatalog";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import {
  OpportunityHuntResultSchema,
} from "../src/api/opportunityHuntSchemas";
import type { OpportunityHuntResult } from "../src/services/opportunityHunt";
import type { YahooDailyBar } from "../src/trading/technicals";
import { MockD1Database } from "./mock-d1";
import {
  createD1AuditReportDb,
  D1AuditReportAdapter,
} from "../src/data/d1AuditReportAdapter";
import { resolveIaaaTenant } from "@supra/sec/gateway/iaaaGithubEndToEnd";

const CALLER = { userLogin: "test-user", principalKind: "session" as const, session: null };
// Issue #6935 S1 (D30/D31): the download routes read the PDF bytes
// from R2 directly — the test env carries a fake REPORTS_BUCKET
// (same shape as the fake in tests/blob_store_1777.test.ts),
// seeded per test under the R2 key; no ReportAssetAgent stub.
function makeFakeBucket() {
  const objects = new Map<string, { bytes: Uint8Array; fileName: string }>();
  return {
    objects,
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
const HUNT_BUCKET = makeFakeBucket();
// Issue #6734 — the routes write their run records to D1, so the
// test env carries a real mock D1 (a bare {} has no prepare and the
// record write would fail the request closed).
const HUNT_ENV = {
  AGENT_DB: new MockD1Database(),
  REPORTS_BUCKET: HUNT_BUCKET,
} as never;

const doCtx: OpportunityHuntRouteDeps = {
  env: HUNT_ENV,
  getOrm: () => undefined,
  readSettingRaw: () => null,
};

function bars(closes: number[]): YahooDailyBar[] {
  return closes.map((close, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, "0")}`,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1000,
  }));
}

function mockBars(
  bySymbol: Map<string, YahooDailyBar[]>,
  stale = false,
) {
  vi.mocked(readPersistedTechnicalsBars).mockResolvedValue({
    barsBySymbol: bySymbol,
    label: "Persisted technicals bars",
    asOf: "2026-11-23T00:00:00.000Z",
    universeIndex: "NASDAQ-100",
    universeLabel: "Nasdaq-100",
    ageSeconds: 60,
    stale,
  } as never);
}

function mockDipBars() {
  mockBars(
    new Map([
      // 2% dip on the latest bar: enters the family strategies.
      ["AAAA", bars([...Array(14).fill(100), 98])],
      // Flat series: scanned, no setups.
      ["BBBB", bars(Array(15).fill(100))],
      // Too few bars: skipped.
      ["CCCC", bars([100, 101, 102])],
    ]),
  );
}

function huntResult(overrides: Partial<OpportunityHuntResult> = {}): OpportunityHuntResult {
  return {
    scanned: 2,
    skipped: 0,
    setups: [
      {
        symbol: "AAA",
        strategy: "sma_crossover",
        direction: "entry",
        lastClose: 100,
        detail: "(Fast SMA 101.00 > Slow 99.00)",
        levels: { entryLow: 99.5, entryHigh: 100.5, stopLoss: 95, takeProfit: 110 },
      },
      {
        symbol: "AAA",
        strategy: "mean_reversion",
        direction: "exit",
        lastClose: 100,
        detail: "(close 3.0% above entry)",
        entryPrice: 97,
      },
    ],
    summary:
      "Opportunity hunt: 2 setup(s) across 1 symbol(s), 1 entries, 1 exit — AAA:sma_crossover, AAA:mean_reversion",
    asOf: "2026-11-24T14:14:00.000Z",
    holdingsStatus: { available: true, broker: "alpaca" },
    seriesBySymbol: {
      AAA: [95, 96, 97, 98, 99, 100],
    },
    ...overrides,
  };
}

const huntReq = (method: string, path: string, body?: unknown) =>
  new Request(`https://agent.openaimp.com${path}`, {
    method,
    ...(body !== undefined
      ? {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });

beforeEach(() => {
  vi.clearAllMocks();
  HUNT_BUCKET.objects.clear();
  vi.mocked(resolveApiCaller).mockResolvedValue(CALLER);
  vi.mocked(createFeedDatasetAdapter).mockReturnValue({} as never);
  vi.mocked(buildFeedJobRegistry).mockReturnValue(new Map() as never);
});

describe("POST /api/opportunity-hunt/run (Hono, issue #6731)", () => {
  it("runs the hunt with no body (the panel posts no body) and returns the full result", async () => {
    mockDipBars();
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.ok).toBe(true);
    expect(body.scanned).toBe(2);
    expect(body.skipped).toBe(1);
    // The 2% dip enters the three mean-reversion-family strategies
    // (the same three the DO-route suite pins for these bars); the
    // sma_crossover rule never fires here — fast == slow == 100 on
    // every bar before the dip, so fast is never above slow.
    expect(body.setups.map((s: { symbol: string; strategy: string }) => `${s.symbol}:${s.strategy}`)).toEqual([
      "AAAA:breakout",
      "AAAA:mean_reversion",
      "AAAA:rsi_reversal",
    ]);
    const familyLevels = {
      entryLow: 97.51,
      entryHigh: 98.49,
      stopLoss: 95.06,
      takeProfit: 100.94,
    };
    for (const setup of body.setups) {
      expect(setup.lastClose).toBe(98);
      expect(setup.levels).toEqual(familyLevels);
    }
  });

  it("runs synchronously for an explicit sync executionMode", async () => {
    mockDipBars();
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run", { executionMode: "sync" }),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(res!.status).toBe(200);
    expect((await res!.json()).ok).toBe(true);
  });

  it("refuses async with a coded 501 — async has no executor in this phase", async () => {
    mockDipBars();
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run", { executionMode: "async" }),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(res!.status).toBe(501);
    const body = await res!.json();
    expect(body).toEqual({
      ok: false,
      code: "async_execution_unavailable",
      error: expect.stringContaining("no executor"),
    });
  });

  it("refuses an unknown executionMode with the repo error shape", async () => {
    mockDipBars();
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run", { executionMode: "queued" }),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(res!.status).toBe(400);
    const body = await res!.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("invalid_request");
    expect(typeof body.error).toBe("string");
  });

  it("answers 401 with the hunt code when no caller resolves", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    mockDipBars();
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(res!.status).toBe(401);
    expect(await res!.json()).toEqual({
      ok: false,
      code: "unauthenticated",
      error: expect.stringContaining("user login"),
    });
  });

  it("fails loud with the coded error when the bars are missing", async () => {
    mockBars(new Map(), true);
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(res!.status).toBe(500);
    const body = await res!.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("opportunity_hunt_no_bars");
  });

  it("returns null for a non-hunt path so dispatch falls through", async () => {
    const res = await handleHuntApiRoutes(
      huntReq("GET", "/api/v2/me"),
      HUNT_ENV,
      "/api/v2/me",
    );
    expect(res).toBeNull();
  });
});

describe("POST /api/opportunity-hunt/run with immutable request headers (issue #7047 Part 2)", () => {
  // The Workers runtime gives the incoming request immutable headers:
  // any .set() on them throws "Can't modify immutable headers". A Request
  // built in the test runtime has mutable headers, so reproduce production
  // with a Request subclass whose headers getter returns a Headers whose
  // set() throws — get() still works, so validation keeps reading the
  // request normally. The panel posts no body, so the no-body run is the
  // exact production path that failed.
  class ImmutableHeadersRequest extends Request {
    override get headers(): Headers {
      const headers = new Headers();
      headers.set = () => {
        throw new TypeError("Can't modify immutable headers");
      };
      return headers;
    }
  }

  it("runs the hunt when the incoming request's headers refuse mutation", async () => {
    mockDipBars();
    const res = await handleHuntApiRoutes(
      new ImmutableHeadersRequest(
        "https://agent.openaimp.com/api/opportunity-hunt/run",
        { method: "POST" },
      ),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect((await res!.json()).ok).toBe(true);
  });
});

describe("replay parity: Hono route vs DO route (issue #6731)", () => {
  it("returns the same result for the same bars", async () => {
    mockDipBars();
    const doRes = await handleOpportunityHuntRoutes(undefined, undefined, doCtx, new Request("https://agent.internal/opportunity-hunt/run", {
        method: "POST",
        // Production always sets this header (the Worker fallthrough
        // sets it from the verified session); the Hono route sets it
        // from the resolved caller. Parity compares the two with the
        // same caller identity.
        headers: { "x-user-login": "test-user" },
      }), new URL("https://agent.internal/opportunity-hunt/run"), "/opportunity-hunt/run", "s1");
    expect(doRes).not.toBeNull();
    expect(doRes!.status).toBe(200);
    const doBody = await doRes!.json();

    mockDipBars();
    const honoRes = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(honoRes).not.toBeNull();
    expect(honoRes!.status).toBe(200);
    const honoBody = await honoRes!.json();

    // asOf is the call's own timestamp, so it is compared separately
    // (a valid ISO string on both sides) and stripped for the rest.
    expect(typeof doBody.asOf).toBe("string");
    expect(Number.isNaN(Date.parse(doBody.asOf))).toBe(false);
    expect(typeof honoBody.asOf).toBe("string");
    expect(Number.isNaN(Date.parse(honoBody.asOf))).toBe(false);
    const { asOf: _doAsOf, ...doRest } = doBody;
    const { asOf: _honoAsOf, ...honoRest } = honoBody;
    expect(honoRest).toEqual(doRest);
  });
});

describe("POST /api/opportunity-hunt/report (Hono, issue #6731)", () => {
  it("generates the report and writes the canonical row to D1, never the DO store", async () => {
    const mockDb = new MockD1Database();
    const env = { AGENT_DB: mockDb as never };
    const result = huntResult();
    vi.mocked(runReportPipeline).mockResolvedValue({
      pdfStatus: "generated",
      pdfKey: "report:pdf:opportunity-hunt:gen-1",
      generationId: "gen-1",
    } as never);
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/report", { result }),
      env,
      "/api/opportunity-hunt/report",
    );
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body).toEqual({
      ok: true,
      pdfKey: "report:pdf:opportunity-hunt:gen-1",
      generationId: "gen-1",
      reportUrl:
        "/api/opportunity-hunt/report.pdf?key=report%3Apdf%3Aopportunity-hunt%3Agen-1",
    });
    const adapter = new D1AuditReportAdapter(
      createD1AuditReportDb(mockDb as never),
    );
    const row = await adapter.latestReportByGeneration(
      resolveIaaaTenant(env as never),
      "gen-1",
      "test-user",
    );
    expect(row).not.toBeNull();
    expect(row!.source).toBe("opportunity-hunt");
    expect(row!.runId).toBe(`opportunity-hunt:manual:${result.asOf}`);
    expect(row!.title).toBe(
      `Opportunity Hunt report — ${result.asOf.slice(0, 10)}`,
    );
    expect(row!.generationId).toBe("gen-1");
    const storedBody = JSON.parse(row!.body);
    expect(storedBody.setups).toHaveLength(2);
    expect(storedBody.summary).toBe(result.summary);
  });

  it("refuses a malformed result with the DO route's invalid_hunt_result code", async () => {
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/report", {
        result: { scanned: 1 },
      }),
      HUNT_ENV,
      "/api/opportunity-hunt/report",
    );
    expect(res!.status).toBe(400);
    const body = await res!.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("invalid_hunt_result");
  });

  it("answers 401 when no caller resolves, before any body validation", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/report", { result: "junk" }),
      HUNT_ENV,
      "/api/opportunity-hunt/report",
    );
    expect(res!.status).toBe(401);
    expect((await res!.json()).code).toBe("unauthenticated");
  });

  it("answers 502 when generation fails, never a fabricated link", async () => {
    vi.mocked(runReportPipeline).mockResolvedValue({
      pdfStatus: "failed",
      pdfError: "PDF engine down",
    } as never);
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/report", {
        result: huntResult(),
      }),
      HUNT_ENV,
      "/api/opportunity-hunt/report",
    );
    expect(res!.status).toBe(502);
    const body = await res!.json();
    expect(body.code).toBe("report_generation_failed");
    expect(body.error).toBe("PDF engine down");
  });
});

describe("GET /api/opportunity-hunt/report.pdf (Hono, issue #6731)", () => {
  const pdfBytes = new TextEncoder().encode("%PDF-1.4 fake");
  const key = "report:pdf:opportunity-hunt:gen-1";

  it("serves the PDF bytes for a hunt-namespaced key", async () => {
    HUNT_BUCKET.objects.set(key, {
      bytes: pdfBytes,
      fileName: "opportunity-hunt-2026-11-24.pdf",
    });
    const res = await handleHuntApiRoutes(
      huntReq("GET", `/api/opportunity-hunt/report.pdf?key=${encodeURIComponent(key)}`),
      HUNT_ENV,
      "/api/opportunity-hunt/report.pdf",
    );
    expect(res!.status).toBe(200);
    expect(res!.headers.get("content-type")).toBe("application/pdf");
    expect(res!.headers.get("content-disposition")).toContain(
      "opportunity-hunt-2026-11-24.pdf",
    );
    expect(new Uint8Array(await res!.arrayBuffer())).toEqual(pdfBytes);
  });

  it("refuses a missing key with missing_key", async () => {
    const res = await handleHuntApiRoutes(
      huntReq("GET", "/api/opportunity-hunt/report.pdf"),
      HUNT_ENV,
      "/api/opportunity-hunt/report.pdf",
    );
    expect(res!.status).toBe(400);
    expect((await res!.json()).code).toBe("missing_key");
  });

  it("refuses an out-of-namespace key with invalid_key", async () => {
    const res = await handleHuntApiRoutes(
      huntReq(
        "GET",
        "/api/opportunity-hunt/report.pdf?key=report%3Apdf%3Ascreener%3Ax",
      ),
      HUNT_ENV,
      "/api/opportunity-hunt/report.pdf",
    );
    expect(res!.status).toBe(400);
    expect((await res!.json()).code).toBe("invalid_key");
  });

  it("answers 404 when no report exists for the key", async () => {
    const res = await handleHuntApiRoutes(
      huntReq("GET", `/api/opportunity-hunt/report.pdf?key=${encodeURIComponent(key)}`),
      HUNT_ENV,
      "/api/opportunity-hunt/report.pdf",
    );
    expect(res!.status).toBe(404);
    expect((await res!.json()).code).toBe("report_not_found");
  });

  it("answers 401 when no caller resolves", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const res = await handleHuntApiRoutes(
      huntReq("GET", `/api/opportunity-hunt/report.pdf?key=${encodeURIComponent(key)}`),
      HUNT_ENV,
      "/api/opportunity-hunt/report.pdf",
    );
    expect(res!.status).toBe(401);
    expect((await res!.json()).code).toBe("unauthenticated");
  });
});

describe("GET /opportunity-hunt/report.pdf (DO route, issue #6935 S1 D31)", () => {
  const pdfBytes = new TextEncoder().encode("%PDF-1.4 fake");
  const key = "report:pdf:opportunity-hunt:gen-1";
  const doDownloadReq = () =>
    new Request(
      `https://agent.internal/opportunity-hunt/report.pdf?key=${encodeURIComponent(key)}`,
      {
        method: "GET",
        headers: { "x-user-login": "test-user" },
      },
    );

  it("serves the PDF bytes for a hunt-namespaced key, from R2", async () => {
    HUNT_BUCKET.objects.set(key, {
      bytes: pdfBytes,
      fileName: "opportunity-hunt-2026-11-24.pdf",
    });
    const res = await handleOpportunityHuntRoutes(
      undefined,
      undefined,
      doCtx,
      doDownloadReq(),
      new URL(
        `https://agent.internal/opportunity-hunt/report.pdf?key=${encodeURIComponent(key)}`,
      ),
      "/opportunity-hunt/report.pdf",
      "s1",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.headers.get("content-type")).toBe("application/pdf");
    expect(res!.headers.get("content-disposition")).toContain(
      "opportunity-hunt-2026-11-24.pdf",
    );
    expect(new Uint8Array(await res!.arrayBuffer())).toEqual(pdfBytes);
  });

  it("answers 404 when no report exists for the key", async () => {
    const res = await handleOpportunityHuntRoutes(
      undefined,
      undefined,
      doCtx,
      doDownloadReq(),
      new URL(
        `https://agent.internal/opportunity-hunt/report.pdf?key=${encodeURIComponent(key)}`,
      ),
      "/opportunity-hunt/report.pdf",
      "s1",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(404);
    expect((await res!.json()).code).toBe("report_not_found");
  });
});

describe("Worker mount (issue #6731)", () => {
  it("claims the hunt paths in handleCoreLateRoutes before the DO fallthrough", async () => {
    mockDipBars();
    const path = "/api/opportunity-hunt/run";
    const res = await handleCoreLateRoutes(
      huntReq("POST", path),
      // Issue #6734 — the route writes its run record to D1, so
      // the env carries a real mock D1 (an unbound env fails the
      // request closed by design — the #6102 fail-closed rule).
      { ENVIRONMENT: "TEST", AGENT_DB: new MockD1Database() } as never,
      new URL(`https://agent.openaimp.com${path}`),
      path,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.scanned).toBe(2);
  });

  it("leaves non-hunt /api/* paths on the fallthrough (401 JSON when unauthenticated)", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const path = "/api/research/run";
    const res = await handleCoreLateRoutes(
      huntReq("POST", path),
      { ENVIRONMENT: "TEST" } as never,
      new URL(`https://agent.openaimp.com${path}`),
      path,
    );
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("UNAUTHORIZED");
  });
});

describe("hunt job definition + catalog + spec (issue #6731)", () => {
  it("resolves the opportunity-hunt definition: feed → evaluate → generate → deliver, sync", () => {
    const raw = JOB_DEFINITION_SPECS["opportunity-hunt"];
    expect(raw).toBeDefined();
    const spec = resolveJobDefinitionSpec(raw);
    expect(spec.id).toBe("opportunity-hunt");
    expect(spec.shortId).toBe("opphunt");
    expect(spec.stages.map((s) => `${s.kind}:${s.step}`)).toEqual([
      "feed:feed.pull",
      "evaluate:evaluate.opportunity-hunt",
      "generate:generate.apply",
      "deliver:deliver.apply",
    ]);
    expect(spec.executionMode?.delivery).toBe("sync");
    expect(spec.executionMode?.concurrency).toBe("sequential");
    expect(spec.schedule?.enabled).toBe(false);
    expect(
      listJobDefinitionSpecs().some((s) => s.id === "opportunity-hunt"),
    ).toBe(true);
  });

  it("registers the three hunt routes in the endpoint catalog", () => {
    for (const [id, method, path] of [
      ["opportunity-hunt-run", "POST", "/api/opportunity-hunt/run"],
      ["opportunity-hunt-report", "POST", "/api/opportunity-hunt/report"],
      ["opportunity-hunt-report-pdf", "GET", "/api/opportunity-hunt/report.pdf"],
    ] as const) {
      const entry = API_ENDPOINT_CATALOG.find((e) => e.id === id);
      expect(entry).toBeDefined();
      expect(entry!.method).toBe(method);
      expect(entry!.path).toBe(path);
      expect(entry!.kind).toBe("http");
      expect(entry!.auth).toBe("session-or-service-token");
    }
  });

  it("hunt operations are in the platform document (no not-yet-specified marker, #7706)", () => {
    const spec = getPlatformOpenApiDocument();
    const paths = spec.paths as Record<string, Record<string, any>>;
    const run = paths["/api/opportunity-hunt/run"];
    expect(run.post).toBeDefined();
    expect(JSON.stringify(run.post)).not.toContain(
      "schema: not yet specified",
    );
    expect(
      run.post.requestBody.content["application/json"].schema,
    ).toBeDefined();
    expect(
      run.post.responses["200"].content["application/json"].schema,
    ).toBeDefined();
    expect(paths["/api/opportunity-hunt/report"].post).toBeDefined();
    expect(paths["/api/opportunity-hunt/report.pdf"].get).toBeDefined();
    expect(
      paths["/api/opportunity-hunt/report.pdf"].get.requestBody,
    ).toBeUndefined();
  });

  it("the zod result schema accepts the panel's result and refuses a malformed one", () => {
    expect(OpportunityHuntResultSchema.safeParse(huntResult()).success).toBe(
      true,
    );
    const malformed = huntResult();
    delete (malformed.setups[0] as Record<string, unknown>).detail;
    expect(OpportunityHuntResultSchema.safeParse(malformed).success).toBe(
      false,
    );
  });
});
