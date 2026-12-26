/**
 * Issue #1278 (#1173 R5) part A: runReportPipeline retries PDF
 * generation under the R1 pipeline policy (retry.report). The
 * in-process generator `generateReportPdf` throws on failure, so a
 * throw counts as a failed attempt. The recorded pdfError carries
 * the FAILURE_REPORT_PDF_GENERATION catalog code (R4).
 *
 * Issue #6935 S1 (D32): the controllable seam is the generator
 * (../trading generateScreenerPdf, reached via the pipeline's
 * dynamic import), not the ReportAssetAgent helper — the pipeline
 * no longer delegates to the agent.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const hoisted = vi.hoisted(() => ({
  generatorCalls: 0,
  generatorQueue: [] as Array<Uint8Array | Error>,
}));

vi.mock("../src/supra/supradoc/core/renderers/screenerReportPdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/supra/supradoc/core/renderers/screenerReportPdf")>();
  return {
    ...actual,
    generateScreenerPdf: vi.fn(async () => {
      hoisted.generatorCalls++;
      const next = hoisted.generatorQueue.shift();
      if (next instanceof Error) throw next;
      return next ?? new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    }),
  };
});

import { runReportPipeline } from "@supra/doc";

const INPUT = {
  type: "screener" as const,
  trigger: "manual" as const,
  result: { provider: "yahoo", timestamp: "2026-10-23T13:05:29.000Z" },
  userLogin: "default_trader",
  title: "Market screen — NASDAQ100",
  summary: "Scanned 25 symbols, 25 matched.",
  timestamp: "2026-10-23T13:05:29.000Z",
};

const FAST = {
  PIPELINE_REPORT_RETRY_BASE_DELAY_MS: "1",
  PIPELINE_REPORT_RETRY_MAX_DELAY_MS: "2",
};

const storage = {
  put: async () => {},
  get: async () => undefined,
};

// Fake REPORTS_BUCKET (same shape as the fake in
// tests/blob_store_1777.test.ts): putReportPdf writes the bytes
// here under the pipeline key.
function makeBucket() {
  const objects = new Map<string, { bytes: Uint8Array; fileName: string }>();
  return {
    objects,
    async put(key: string, value: Uint8Array | string, options?: Record<string, unknown>) {
      const bytes =
        typeof value === "string" ? new TextEncoder().encode(value) : value;
      objects.set(key, {
        bytes,
        fileName:
          (options?.customMetadata as { fileName?: string } | undefined)
            ?.fileName ?? "report.pdf",
      });
    },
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

describe("runReportPipeline retry (#1278 R5-A)", () => {
  beforeEach(() => {
    hoisted.generatorCalls = 0;
    hoisted.generatorQueue = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("retries a failed generation and succeeds within the policy attempts", async () => {
    hoisted.generatorQueue = [
      new Error("boom 1"),
      new Error("boom 2"),
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    ];
    const bucket = makeBucket();
    const out = await runReportPipeline(
      { REPORTS_BUCKET: bucket, ...FAST, PIPELINE_REPORT_RETRY_ATTEMPTS: "3" } as any,
      storage as any,
      INPUT as any
    );
    expect(out.pdfStatus).toBe("generated");
    expect(out.pdfKey).toMatch(/^report:pdf:screener:[0-9a-f]{8}$/);
    expect(hoisted.generatorCalls).toBe(3);
  });

  it("gives up after the default report attempts (2) and records a FAILURE_REPORT_PDF_GENERATION-coded error", async () => {
    hoisted.generatorQueue = [new Error("boom 1"), new Error("boom 2")];
    const bucket = makeBucket();
    const out = await runReportPipeline(
      { REPORTS_BUCKET: bucket, ...FAST } as any,
      storage as any,
      INPUT as any,
    );
    expect(out.pdfStatus).toBe("failed");
    expect(out.pdfKey).toBe("");
    expect(hoisted.generatorCalls).toBe(2);
    expect(out.pdfError).toContain("[FAILURE_REPORT_PDF_GENERATION]");
  });

  it("honors PIPELINE_REPORT_RETRY_ATTEMPTS=1 (single attempt, no retry)", async () => {
    hoisted.generatorQueue = [new Error("boom 1")];
    const bucket = makeBucket();
    const out = await runReportPipeline(
      { REPORTS_BUCKET: bucket, ...FAST, PIPELINE_REPORT_RETRY_ATTEMPTS: "1" } as any,
      storage as any,
      INPUT as any
    );
    expect(out.pdfStatus).toBe("failed");
    expect(hoisted.generatorCalls).toBe(1);
  });

  it("a first-attempt success performs exactly one generation call", async () => {
    const bucket = makeBucket();
    const out = await runReportPipeline(
      { REPORTS_BUCKET: bucket, ...FAST } as any,
      storage as any,
      INPUT as any,
    );
    expect(out.pdfStatus).toBe("generated");
    expect(hoisted.generatorCalls).toBe(1);
  });
});
