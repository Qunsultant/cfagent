// @vitest-environment node
/**
 * #8103 — Stock Screener v2 Run screen blocked by
 * "must NOT have additional properties" after #8064.
 *
 * Root cause pin: the page form data carries the delivery
 * selection (pushToSlack, generatePdf, #8018) but the generated
 * run form schema picked only universe/providerId/dataMode from
 * the strict operation schema (additionalProperties: false
 * retained), so RJSF/AJV refused submit before any request.
 *
 * This pin derives the generated form schema from the REAL door
 * schema (StockScreenRequestSchema as published JSON Schema),
 * validates the exact page form data with the same AJV
 * validator the page uses, and proves the exact page payload
 * is accepted by the strict server schema + parser and that a
 * dispatch-level run is recorded. One definition: page form
 * data and wire body both come from buildStockScreenRunPayload.
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { z } from "zod";
import validator from "@rjsf/validator-ajv8";
import { StockScreenRequestSchema } from "../src/supra/suprares/doors/screenerSchemas";
import { parseStockScreenRequest } from "../src/trading/screeningSchemas";
import { executeScreenerOperation } from "../src/supra/suprares/doors/screenerRoutes";
import { createScreenerService } from "../src/supra/suprares/core/screenerService";
import { STOCK_SCREENER_DELIVERY_DEFAULTS } from "../src/config/stockScreenerDelivery";
import {
  buildStockScreenRunPayload,
  deriveGeneratedSection,
  EQUITY_GENERATED_SECTIONS,
  projectFormDataToSchema,
} from "@supra/exp";

/** The exact selection the v2 page submits by default. */
const PAGE_SELECTION = {
  universe: "NASDAQ100",
  providerId: "yahoo",
  dataMode: "yahoo-only" as const,
  pushToSlack: STOCK_SCREENER_DELIVERY_DEFAULTS.pushToSlack,
  generatePdf: STOCK_SCREENER_DELIVERY_DEFAULTS.generatePdf,
};

/** OpenAPI document carrying the real published door schema. */
function publishedDoc() {
  // Mirror the real published document: the operation body is a
  // $ref into components/schemas, dereferenced by the surface.
  const generated = z.toJSONSchema(StockScreenRequestSchema as never) as Record<string, any>;
  const requestSchema = generated.$defs.StockScreenRequest;
  return {
    openapi: "3.1.0",
    components: { schemas: { StockScreenRequest: requestSchema } },
    paths: {
      "/api/v2/screener/screens": {
        post: {
          requestBody: {
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/StockScreenRequest" } },
            },
          },
          responses: {
            "200": {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { stocks: { type: "array", items: { type: "object" } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}

describe("#8103 generated run form accepts the exact page form data", () => {
  it("AJV (the page validator) accepts page form data against the derived form schema", () => {
    const descriptor = EQUITY_GENERATED_SECTIONS.find(
      (section) => section.id === "invhub.equity.new-screen",
    )!;
    const derived = deriveGeneratedSection(publishedDoc(), descriptor);
    expect(derived.formSchema).toBeTruthy();
    const formData = buildStockScreenRunPayload(PAGE_SELECTION);
    const result = validator.validateFormData(formData, derived.formSchema as never);
    expect(result.errors.map((e) => e.message)).toEqual([]);
    // Delivery selection is presented in the generated form,
    // derived from the operation schema — not stripped away.
    const properties = derived.formSchema?.properties as Record<string, unknown>;
    expect(Object.keys(properties)).toEqual([
      "universe",
      "providerId",
      "dataMode",
      "pushToSlack",
      "generatePdf",
    ]);
  });

  it("extra caller formData keys can never AJV-block a generated form (projection)", () => {
    const descriptor = EQUITY_GENERATED_SECTIONS.find(
      (section) => section.id === "invhub.equity.new-screen",
    )!;
    const derived = deriveGeneratedSection(publishedDoc(), descriptor);
    const projected = projectFormDataToSchema(
      { ...buildStockScreenRunPayload(PAGE_SELECTION), staleLegacyField: true },
      derived.formSchema,
    );
    expect(projected).not.toHaveProperty("staleLegacyField");
    const result = validator.validateFormData(projected, derived.formSchema as never);
    expect(result.errors.map((e) => e.message)).toEqual([]);
  });
});

describe("#8103 exact page payload accepted by strict server schema + dispatch", () => {
  it("payload keys are a subset of the door schema and parse strict-clean", () => {
    const payload = buildStockScreenRunPayload(PAGE_SELECTION);
    const declared = Object.keys(
      (StockScreenRequestSchema as unknown as { shape: Record<string, unknown> }).shape,
    );
    for (const key of Object.keys(payload)) expect(declared).toContain(key);
    expect(StockScreenRequestSchema.safeParse(payload).success).toBe(true);
    const parsed = parseStockScreenRequest(payload);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.universe).toBe("NASDAQ100");
      expect(parsed.value.dataMode).toBe("yahoo-only");
      expect(parsed.value.pushToSlack).toBe(PAGE_SELECTION.pushToSlack);
      expect(parsed.value.generatePdf).toBe(PAGE_SELECTION.generatePdf);
    }
  });

  it("dispatch-level run with the exact page payload is recorded", async () => {
    let spec: any;
    const recorded = {
      timestamp: "2026-12-21T00:00:00.000Z",
      sector: "ALL",
      universe: "NASDAQ100",
      success: true,
      totalScanned: 100,
      matchedCount: 1,
      opportunities: [{ symbol: "NVDA" }],
      pdfKey: "screener:pdf:8103",
    };
    const service = createScreenerService(
      {
        FEATURE_MONETIZATION: "off",
        SLACK_WEBHOOK_URL: "https://hooks.example.invalid/x",
        SCREENER_EMAIL_TO: "a@example.com",
      } as never,
      {
        audit: () => {},
        runStockScreenViaEngine: (async (args: any) => {
          spec = args.spec;
          return {
            results: [
              {
                success: true,
                universe: "NASDAQ100",
                provider: "yahoo",
                sector: "ALL",
                timestamp: recorded.timestamp,
                totalScanned: 100,
                matchedCount: 1,
                opportunities: [{ symbol: "NVDA" }],
                allStocks: [{ symbol: "NVDA", companyName: "NVIDIA" }],
                filterSummary: "NASDAQ100",
                discoveryMessage: "",
                pdfKey: "screener:pdf:8103",
                pdfStatus: "generated",
              },
            ],
          };
        }) as never,
        latestRuns: async () => [recorded] as never,
      },
    );
    const caller = { userLogin: "alice", principalKind: "service-token" };
    const req = new Request("https://platform.internal/api/v2/screener/screens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildStockScreenRunPayload(PAGE_SELECTION)),
    });
    const res = await executeScreenerOperation(
      "api_screener_screen_run",
      req,
      {} as never,
      undefined,
      caller,
      {
        service,
        classifyCaller: async () => "consumer" as const,
      },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.totalScanned).toBe(100);
    expect(spec.delivery.pushToSlack).toBe(PAGE_SELECTION.pushToSlack);
    expect(spec.delivery.generatePdf).toBe(PAGE_SELECTION.generatePdf);

    const history = await executeScreenerOperation(
      "api_screener_history_list",
      new Request("https://platform.internal/api/v2/screener/runs"),
      {} as never,
      undefined,
      caller,
      { service, classifyCaller: async () => "consumer" as const },
    );
    expect(history.status).toBe(200);
    const hbody = (await history.json()) as Record<string, any>;
    expect(hbody.result).toHaveLength(1);
    expect(hbody.result[0].pdfKey).toBe("screener:pdf:8103");
  });
});
