// @vitest-environment node
/**
 * #8018 — Stock Screener v2 E2E run leg (stream D).
 * Authenticated dispatch pin: deterministic run through the
 * generated door -> SupraRes service -> one engine seam, with
 * delivery selection from config/UX, report artifacts, recorded
 * history, and catalogued coded failures. Never 401/404 as proof.
 * Live localhost proof is owed separately (deploys paused).
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { executeScreenerOperation } from "../src/supra/suprares/doors/screenerRoutes";
import { createScreenerService } from "../src/supra/suprares/core/screenerService";
import { resolveOutcome } from "../src/outcomes/outcomeAspects";
import { STOCK_SCREENER_DELIVERY_DEFAULTS } from "../src/config/stockScreenerDelivery";
import { listStockScreenerRuns, runStockScreen } from "@supra/exp";

const caller = { userLogin: "alice", principalKind: "service-token" };
const asConsumer = async () => "consumer" as const;

function engineResult(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    universe: "NASDAQ100",
    provider: "yahoo",
    sector: "ALL",
    timestamp: "2026-12-20T00:00:00.000Z",
    totalScanned: 100,
    matchedCount: 1,
    opportunities: [{ symbol: "NVDA" }],
    allStocks: [{ symbol: "NVDA", companyName: "NVIDIA" }],
    filterSummary: "NASDAQ100",
    discoveryMessage: "",
    pdfKey: "screener:pdf:abc",
    pdfStatus: "generated",
    xlsxKey: "screener:xlsx:abc",
    xlsxStatus: "generated",
    ...overrides,
  };
}

function dispatchService(engine: (args: any) => Promise<any>) {
  const recorded = {
    timestamp: "2026-12-20T00:00:00.000Z",
    sector: "ALL",
    universe: "NASDAQ100",
    success: true,
    totalScanned: 100,
    matchedCount: 1,
    opportunities: [{ symbol: "NVDA" }],
    pdfKey: "screener:pdf:abc",
    xlsxKey: "screener:xlsx:abc",
  };
  return createScreenerService(
    {
      FEATURE_MONETIZATION: "off",
      SLACK_WEBHOOK_URL: "https://hooks.example.invalid/x",
      SCREENER_EMAIL_TO: "a@example.com",
    } as never,
    {
      audit: () => {},
      runStockScreenViaEngine: engine as never,
      latestRuns: async () => [recorded] as never,
      reportBlob: async () => ({ bytes: new Uint8Array([37, 80, 68, 70]), fileName: "report.pdf" }),
    },
  );
}

describe("#8018 authenticated dispatch: deterministic run recorded + reports + delivery", () => {
  it("run carries config/UX delivery into the engine spec and returns artifacts", async () => {
    let spec: any;
    const service = dispatchService(async (args: any) => {
      spec = args.spec;
      return { results: [engineResult()] };
    });
    const req = new Request("https://platform.internal/api/v2/screener/screens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        universe: "NASDAQ100",
        dataMode: "yahoo-only",
        providerId: "yahoo",
        pushToSlack: STOCK_SCREENER_DELIVERY_DEFAULTS.pushToSlack,
        generatePdf: STOCK_SCREENER_DELIVERY_DEFAULTS.generatePdf,
      }),
    });
    const res = await executeScreenerOperation(
      "api_screener_screen_run",
      req,
      {} as never,
      undefined,
      caller,
      {
        service,
        classifyCaller: asConsumer,
      },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.totalScanned).toBe(100);
    expect(body.pdfKey).toBe("screener:pdf:abc");
    expect(body.reportUrl).toContain("reports.pdf?key=");
    expect(body.xlsxUrl).toContain("reports.xlsx?key=");
    // Delivery legs: resolved on, Slack + email configured, PDF on.
    expect(spec.deliver).toBe(true);
    expect(spec.delivery.pushToSlack).toBe(true);
    expect(spec.delivery.emailTo).toBe("a@example.com");
    expect(spec.delivery.generatePdf).toBe(true);
    expect(spec.deliverSkipReason).toBeUndefined();
  });

  it("recorded run reads back through history and the report download", async () => {
    const service = dispatchService(async () => ({ results: [engineResult()] }));
    const history = await executeScreenerOperation(
      "api_screener_history_list",
      new Request("https://platform.internal/api/v2/screener/runs"),
      {} as never,
      undefined,
      caller,
      { service, classifyCaller: asConsumer },
    );
    expect(history.status).toBe(200);
    const hbody = (await history.json()) as Record<string, any>;
    expect(hbody.ok).toBe(true);
    expect(hbody.result).toHaveLength(1);
    expect(hbody.result[0].pdfKey).toBe("screener:pdf:abc");

    const pdf = await executeScreenerOperation(
      "api_screener_report_pdf_download",
      new Request("https://platform.internal/api/v2/screener/reports.pdf?key=screener%3Apdf%3Aabc"),
      {} as never,
      undefined,
      caller,
      { service, classifyCaller: asConsumer },
    );
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toContain("application/pdf");
  });

  it("provider failure is a catalogued coded 502, never a hidden generic", async () => {
    const service = dispatchService(async () => ({
      results: [engineResult({ success: false, error: "feed down", pdfKey: undefined })],
    }));
    const req = new Request("https://platform.internal/api/v2/screener/screens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ universe: "NASDAQ100", dataMode: "yahoo-only", providerId: "yahoo" }),
    });
    const res = await executeScreenerOperation(
      "api_screener_screen_run",
      req,
      {} as never,
      undefined,
      caller,
      {
        service,
        classifyCaller: asConsumer,
      },
    );
    expect(res.status).toBe(502);
    const body = (await res.json()) as Record<string, any>;
    expect(typeof body.code).toBe("string");
    expect(resolveOutcome(body.code).entry, body.code).toBeTruthy();
  });

  it("audience refusal code resolves in the outcome catalog", async () => {
    const service = dispatchService(async () => ({ results: [engineResult()] }));
    const res = await executeScreenerOperation(
      "api_screener_history_list",
      new Request("https://platform.internal/api/v2/screener/runs"),
      {} as never,
      undefined,
      caller,
      { service, classifyCaller: async () => null },
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, any>;
    expect(body.code).toBe("SCREENER_AUDIENCE_FORBIDDEN");
    expect(resolveOutcome(body.code).entry).toBeTruthy();
  });

  it("unbound run ledger is a catalogued coded 503, not silent 0 runs", async () => {
    const service = createScreenerService({} as never, { audit: () => {} });
    const res = await executeScreenerOperation(
      "api_screener_history_list",
      new Request("https://platform.internal/api/v2/screener/runs"),
      {} as never,
      undefined,
      caller,
      { service, classifyCaller: asConsumer },
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, any>;
    expect(body.code).toBe("SCREENER_RUN_LEDGER_NOT_CONFIGURED");
    expect(resolveOutcome(body.code).entry).toBeTruthy();
  });
});

describe("#8018 one client seam", () => {
  it("run body carries the UX delivery selection, never hardcoded off", async () => {
    let url = "";
    let sent: any;
    const fetchFn = async (u: string, init?: any) => {
      url = u;
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ totalScanned: 3, matchedCount: 1, stocks: [] }), {
        status: 200,
      });
    };
    const out = await runStockScreen(
      {
        universe: "NASDAQ100",
        providerId: "yahoo",
        dataMode: "yahoo-only",
        pushToSlack: true,
        generatePdf: true,
      },
      fetchFn as never,
    );
    expect(out.ok).toBe(true);
    expect(url).toBe("/api/v2/screener/screens");
    expect(sent.pushToSlack).toBe(true);
    expect(sent.generatePdf).toBe(true);
  });

  it("coded failure surfaces the catalogued coded message", async () => {
    const fetchFn = async () =>
      new Response(JSON.stringify({ error: "raw detail", code: "SCREENER_AUDIENCE_FORBIDDEN" }), {
        status: 403,
      });
    const out = await runStockScreen(
      {
        universe: "NASDAQ100",
        providerId: "yahoo",
        dataMode: "yahoo-only",
        pushToSlack: true,
        generatePdf: true,
      },
      fetchFn as never,
    );
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("SCREENER_AUDIENCE_FORBIDDEN");
      expect(out.message).toContain("SCREENER_AUDIENCE_FORBIDDEN");
      expect(out.message).not.toContain("raw detail");
    }
  });

  it("history failure surfaces its code instead of empty runs", async () => {
    const fetchFn = async () =>
      new Response(JSON.stringify({ error: "x", code: "SCREENER_RUN_LEDGER_NOT_CONFIGURED" }), {
        status: 503,
      });
    const out = await listStockScreenerRuns(fetchFn as never);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.message).toContain("SCREENER_RUN_LEDGER_NOT_CONFIGURED");
  });
});
