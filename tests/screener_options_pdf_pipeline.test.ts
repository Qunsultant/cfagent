import { describe, it, expect, vi } from "vitest";
import { generateOptionsPdf, optionsPdfFileName } from "@supra/doc";
import { generateScreenerPdf, screenerPdfFileName } from "@supra/doc";
import { fetchSupraDocArtifact } from "../src/supra/supradoc/adapters/fetch";
import { r2KeyForStorageKey } from "@supra/doc/storage";
import { deliverScreenerToSlackA2A } from "@supra/pub";
import { handleScreenerResearchRoutes as handleScreenerResearchRoutesOnly } from "../src/server/routes/handlers/screenerResearch";
import { createScreenerService } from "../src/supra/suprares/core/screenerService";
import { doorScreener } from "./screenerDoorTestHelper";

/** #7838/#7949: screener runs/reports serve through the generated door. */
async function handleScreenerResearchRoutes(
  execution: never,
  universal: never,
  ctx: any,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
) {
  const doorId = path.includes("/api/v2/screener/runs")
    ? ("api_screener_latest_read" as const)
    : path.endsWith("/api/v2/screener/reports.pdf")
      ? ("api_screener_report_pdf_download" as const)
      : path.endsWith("/api/v2/screener/reports.xlsx")
        ? ("api_screener_report_xlsx_download" as const)
        : path.endsWith("/api/v2/screener/reports.csv")
          ? ("api_screener_report_csv_download" as const)
          : path.endsWith("/api/v2/screener/reports:regenerate")
            ? ("api_screener_report_regenerate_run" as const)
            : null;
  if (doorId) {
    return doorScreener(
      createScreenerService(ctx.env ?? {}, { audit: () => {} }),
      doorId,
      request,
      request.headers.get("x-user-login") || sessionId,
      ctx.env ?? {},
    );
  }
  return handleScreenerResearchRoutesOnly(execution, universal, ctx, request, url, path, sessionId);
}
import type { OptionScreenResult, ScreenerRunResult } from "../src/types";

vi.mock("agents", () => ({
  Agent: class {},
}));

// #1958: agent classes extend PortThink, whose @cloudflare/think
// base needs workerd schemes the node vitest harness cannot load. Stub
// the base (same idiom as the "agents" mock above); this file's
// assertions are about the PDF pipeline, not the Think runtime.
vi.mock("@cloudflare/think", () => ({
  Think: class {},
}));

vi.mock("@supra/pay", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  getCfpayConfig: vi.fn((env: any) =>
    env?.CFPAY_A2A_TOKEN ? { token: env.CFPAY_A2A_TOKEN } : null,
  ),
  cfpayPostFileToSlack: vi.fn(async (_config, params) => ({
    ok: true,
    file: { id: "F123", name: params.filename, title: params.title },
  })),
  cfpayPostToSlack: vi.fn(async () => ({ ok: true })),
}));

describe("Generate / Store / Serve / Deliver: Options & Stock Screener PDF Pipeline", () => {
  describe("1. Generate: optionsReportPdf", () => {
    it("generates a valid PDF for contract screens (OptionScreenResult)", async () => {
      const mockResult: OptionScreenResult = {
        totalUnderlyingsScanned: 2,
        totalContractsEvaluated: 10,
        matchedCount: 1,
        filterApplied: { underlyingSymbols: ["NVDA", "AAPL"] },
        filterSummary: "delta >= 0.30",
        contracts: [
          {
            symbol: "NVDA_261023C200",
            underlyingSymbol: "NVDA",
            expirationDate: "2026-10-23",
            strikePrice: 200,
            optionType: "CALL",
            delta: 0.45,
            impliedVolatility: 0.35,
            bid: 12.5,
            ask: 13.0,
          },
        ],
        scannedAt: "2026-10-21T06:00:00.000Z",
        status: "matches_found",
      };

      const bytes = await generateOptionsPdf(mockResult);
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBeGreaterThan(100);
      // Valid PDF magic bytes: %PDF
      expect(Array.from(bytes.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
    });

    it("generates a valid PDF for opportunities scans (OpportunityScanResult shape)", async () => {
      const mockOppResult = {
        scanned: 5,
        withTrades: 3,
        opportunities: [
          {
            symbol: "NVDA",
            underlyingPrice: 217.23,
            targetPrice: 235.0,
            targetSource: "resistance",
            targetEmUnits: 1.2,
            score: 85,
            gateBucket: "fit",
            gateReasons: [],
            pick: {
              symbol: "NVDA",
              strategyType: "BULL_CALL_SPREAD",
              strategyName: "Bull Call Spread",
              description: "Long 215C / Short 235C",
              reasoning: "Strong momentum with defined risk",
            },
          },
        ],
        skipped: [],
        truncatedSymbols: 0,
        assumptions: [],
        mode: "per_name_best",
        generatedAt: "2026-10-21T06:00:00.000Z",
      };

      const bytes = await generateOptionsPdf(mockOppResult);
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBeGreaterThan(100);
      expect(Array.from(bytes.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
    });

    it("optionsPdfFileName handles missing scannedAt safely", () => {
      const nameFromTimestamp = optionsPdfFileName({
        timestamp: "2026-10-21T07:00:00.000Z",
        universe: "nasdaq100",
      });
      expect(nameFromTimestamp).toContain("options-scan_nasdaq100");
      expect(nameFromTimestamp).toContain("2026-10-21T07-00-00Z");

      const nameFromGeneratedAt = optionsPdfFileName({ generatedAt: "2026-10-21T08:00:00.000Z" });
      expect(nameFromGeneratedAt).toContain("2026-10-21T08-00-00Z");

      const nameEmpty = optionsPdfFileName({});
      expect(nameEmpty).toMatch(
        /^options-scan_options_adhoc_\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z_adhoc\.pdf$/,
      );
    });
  });

  describe("2. Generate: screenerReportPdf", () => {
    it("generates a valid PDF for stock screener results", async () => {
      const mockResult: ScreenerRunResult = {
        timestamp: "2026-10-21T06:00:00.000Z",
        universe: "NASDAQ100",
        sector: "TECH",
        success: true,
        totalScanned: 100,
        expectedCount: 100,
        matchedCount: 2,
        opportunities: [
          {
            symbol: "NVDA",
            companyName: "NVIDIA Corp",
            lastPrice: 217.23,
            changePercent: 3.5,
            signal: "BULLISH_MOMENTUM",
            momentumScore: 82,
            indicators: {
              sentiment: "bullish",
              directional: true,
              rangeZone: "breakout",
              valueZone: "neutral",
              screenScore: 88,
              summary: "Strong breakout",
            },
            factorGrades: {
              value: "B",
              momentum: "A+",
              growth: "A",
              profitability: "A+",
              revisions: "A",
              quantRating: "Strong Buy",
              gradedFactors: [],
            },
            technicals: {
              rsi14: 64,
              macdLine: 2.5,
              macdSignal: "bullish",
              macdHistogram: 0.8,
              macdCrossing: "bullish",
            },
          },
        ],
        allStocks: [],
        discoveryMessage: "Found 2 opportunities",
      };

      const bytes = await generateScreenerPdf(mockResult);
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBeGreaterThan(100);
      expect(Array.from(bytes.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);

      const fileName = screenerPdfFileName(mockResult);
      expect(fileName).toContain("market-screen_nasdaq100");
    });
  });

  describe("3. Store: the one SupraDoc fetch", () => {
    it("fetchSupraDocArtifact returns null safely when binding is missing", async () => {
      const res = await fetchSupraDocArtifact({ env: {} as never }, "some-key");
      expect(res).toBeNull();
    });

    it("fetchSupraDocArtifact retrieves stored asset when binding is present", async () => {
      // SupraDoc (#7152/#7214): reads go R2-direct through the one
      // SupraDoc fetch — no ReportAssetAgent DO. The stub bucket holds
      // the object under the R2 key the blob store derives from the
      // storage key; the R2-only meta shim returns no meta, so the
      // direct-R2 path serves it.
      const mockBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
      const env = {
        REPORTS_BUCKET: {
          get: vi.fn(async (key: string) =>
            key === r2KeyForStorageKey("report:pdf:options:123")
              ? {
                  arrayBuffer: async () => mockBytes.buffer as ArrayBuffer,
                  customMetadata: { fileName: "test.pdf" },
                }
              : null,
          ),
        },
      };

      const asset = await fetchSupraDocArtifact({ env: env as never }, "report:pdf:options:123");
      expect(asset).not.toBeNull();
      expect(asset?.fileName).toBe("test.pdf");
      expect(asset?.bytes).toEqual(mockBytes);
    });
  });

  describe("4. Serve: UI Download Endpoints (/api/v2/screener/reports.pdf & /api/options/report.pdf)", () => {
    it("serves screener PDF report with correct headers and status 200", async () => {
      const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x01, 0x02]);
      // Issue #7131 — GET /screener/report.pdf reads the bytes from
      // R2 (REPORTS_BUCKET) by the storage key now, never the
      // ScreenerAgent DO blob store: the fake bucket holds the PDF
      // under the key the request names (r2KeyForStorageKey leaves
      // a bare key unchanged).
      const bucket = {
        async get(key: string) {
          if (key !== "key-stock-1") return null;
          return {
            async arrayBuffer() {
              return pdfBytes.buffer.slice(
                pdfBytes.byteOffset,
                pdfBytes.byteOffset + pdfBytes.byteLength,
              ) as ArrayBuffer;
            },
            async text() {
              return new TextDecoder().decode(pdfBytes);
            },
            httpMetadata: { contentType: "application/pdf" },
            customMetadata: { fileName: "screener-report.pdf" },
          };
        },
      };

      const ctx: any = {
        env: { REPORTS_BUCKET: bucket },
        getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "alice" })),
      };

      const req = new Request(
        "https://agent.openaimp.com/api/v2/screener/reports.pdf?key=key-stock-1",
        {
          method: "GET",
          headers: { "x-user-login": "alice" },
        },
      );
      const url = new URL(req.url);

      const res = await doorScreener(
        createScreenerService(ctx.env, { audit: () => {} }),
        "api_screener_report_pdf_download",
        req,
        "alice",
        ctx.env,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      expect(res.headers.get("Content-Disposition")).toContain(
        'attachment; filename="screener-report.pdf"',
      );
      expect(res.headers.get("Content-Length")).toBe(String(pdfBytes.length));

      const body = new Uint8Array(await res.arrayBuffer());
      expect(body).toEqual(pdfBytes);
    });

    it("serves options PDF report with correct headers and status 200", async () => {
      const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x99]);
      const mockScreenerAgent = {
        getOptionsPdfByKey: vi.fn(async (key: string) =>
          key === "key-opt-1" ? { bytes: pdfBytes, fileName: "options-scan.pdf" } : null,
        ),
      };

      const ctx: any = {
        getScreenerDoors: vi.fn(() => mockScreenerAgent),
        getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "alice" })),
      };

      const req = new Request("https://agent.openaimp.com/api/options/report.pdf?key=key-opt-1", {
        method: "GET",
        headers: { "x-user-login": "alice" },
      });
      const url = new URL(req.url);

      const res = (await handleScreenerResearchRoutes(
        undefined,
        undefined,
        ctx,
        req,
        url,
        "/api/options/report.pdf",
        "s1",
      )) as Response;
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      expect(res.headers.get("Content-Disposition")).toContain(
        'attachment; filename="options-scan.pdf"',
      );
      expect(res.headers.get("Content-Length")).toBe(String(pdfBytes.length));
    });

    it("returns 404 when key is not found", async () => {
      const mockScreenerAgent = {
        getOptionsPdfByKey: vi.fn(async () => null),
      };

      const ctx: any = {
        getScreenerDoors: vi.fn(() => mockScreenerAgent),
        getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "alice" })),
      };

      const req = new Request(
        "https://agent.openaimp.com/api/options/report.pdf?key=non-existent",
        {
          method: "GET",
        },
      );
      const url = new URL(req.url);

      const res = (await handleScreenerResearchRoutes(
        undefined,
        undefined,
        ctx,
        req,
        url,
        "/api/options/report.pdf",
        "s1",
      )) as Response;
      expect(res.status).toBe(404);
    });
  });

  describe("5. Deliver: Slack A2A delivery with PDF attachment", () => {
    it("delivers PDF over A2A to Slack channel with file attachment", async () => {
      const env = {
        CFPAY_A2A_TOKEN: "mock-a2a-token",
        SCREENER_SLACK_CHANNEL: "C123SCREENER",
      };
      const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x01, 0x02]);

      const deliveryResult = await deliverScreenerToSlackA2A(env, {
        text: "Options screener completed",
        channel: "C123SCREENER",
        pdf: {
          bytes: pdfBytes,
          fileName: "options-scan.pdf",
          title: "Options Scanner Report",
          comment: "Options screener report PDF",
        },
      });

      expect(deliveryResult.ok).toBe(true);
      const { cfpayPostFileToSlack } = await import("@supra/pay");
      expect(cfpayPostFileToSlack).toHaveBeenCalledWith(
        expect.objectContaining({ token: "mock-a2a-token" }),
        expect.objectContaining({
          channel: "C123SCREENER",
          filename: "options-scan.pdf",
          title: "Options Scanner Report",
        }),
      );
    });
  });
});
