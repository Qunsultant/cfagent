/**
 * Issue #1641 (parent #1638, doc §5) — one report pipeline serves
 * stock, options, AND research runs.
 *
 * Gap pinned here: the unified pipeline's input type was only
 * "screener" | "options", and generateReportStage mapped
 * anything-not-screener to the "options" asset — so a research input
 * would silently generate an OPTIONS pdf. Research publish also
 * bypassed the stage entirely (direct generatePdfAsset call: no
 * retry policy, no pdfStatus/pdfError contract).
 *
 * Issue #6935 S1 (D32): the stage generates in-process via
 * generateReportPdf, so the routing is asserted on the generator
 * dispatch (generateResearchPdf called, generateOptionsPdf never)
 * with a fake REPORTS_BUCKET — not on the ReportAssetAgent helper.
 *
 * #1209 scope finding (recorded on #1641 before building): #1209 is
 * a DELIVERY tracker (A2A Slack drops, badge seams), not the report
 * generation tracker — this issue is the tracker, #1209 related only.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const hoisted = vi.hoisted(() => ({
  researchCalls: [] as Array<unknown>,
  researchQueue: [] as Array<Uint8Array | Error>,
  optionsCalls: 0,
}));

// Issue #7800: the generators live in the SupraDoc home and
// reportPipeline dynamic-imports them from core/renderers/*, so
// those modules are the controllable seams (one mock per renderer;
// every other export stays real).
vi.mock("../src/supra/supradoc/core/renderers/researchReportPdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/supra/supradoc/core/renderers/researchReportPdf")>();
  return {
    ...actual,
    generateResearchPdf: vi.fn(async (result: unknown) => {
      hoisted.researchCalls.push(result);
      const next = hoisted.researchQueue.shift();
      if (next instanceof Error) throw next;
      return next ?? new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    }),
  };
});

vi.mock("../src/supra/supradoc/core/renderers/optionsReportPdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/supra/supradoc/core/renderers/optionsReportPdf")>();
  return {
    ...actual,
    generateOptionsPdf: vi.fn(async () => {
      hoisted.optionsCalls++;
      return new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    }),
  };
});

import { generateReportStage, runReportPipeline } from "@supra/doc";

const INPUT = {
  type: "research",
  trigger: "manual",
  result: { title: "research run" },
  userLogin: "alice",
  title: "Options research",
  summary: "summary",
  timestamp: "2026-10-26T12:00:00.000Z",
} as const;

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

beforeEach(() => {
  hoisted.researchCalls.length = 0;
  hoisted.researchQueue.length = 0;
  hoisted.optionsCalls = 0;
});

describe("unified pipeline serves research runs (#1641 §5)", () => {
  it("generateReportStage routes a research input to the research asset, not options", async () => {
    const bucket = makeBucket();
    const out = await generateReportStage({ REPORTS_BUCKET: bucket } as any, INPUT as any);
    expect(hoisted.researchCalls).toHaveLength(1);
    expect(hoisted.researchCalls[0]).toEqual({ title: "research run" });
    expect(hoisted.optionsCalls).toBe(0);
    expect(out.pdfStatus).toBe("generated");
    expect(out.pdfKey).toMatch(/^report:pdf:research:[0-9a-f]{8}$/);
    expect(out.generationId).toBe("research:manual:2026-10-26T12:00:00.000Z");
    expect(bucket.objects.get(out.pdfKey)?.bytes).toEqual(
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    );
  });

  it("runReportPipeline (fused entry) serves research identically", async () => {
    const bucket = makeBucket();
    const out = await runReportPipeline(
      { REPORTS_BUCKET: bucket } as any,
      { put: async () => {}, get: async () => undefined } as any,
      INPUT as any
    );
    expect(hoisted.researchCalls).toHaveLength(1);
    expect(hoisted.optionsCalls).toBe(0);
    expect(out.pdfStatus).toBe("generated");
    expect(out.pdfKey).toMatch(/^report:pdf:research:[0-9a-f]{8}$/);
  });

  it("research generation failure is coded and never thrown", async () => {
    hoisted.researchQueue.push(new Error("research render blew up"));
    const bucket = makeBucket();
    const out = await generateReportStage(
      { REPORTS_BUCKET: bucket, PIPELINE_REPORT_RETRY_ATTEMPTS: "1" } as any,
      INPUT as any,
    );
    expect(out.pdfStatus).toBe("failed");
    expect(out.pdfKey).toBe("");
    expect(out.pdfError ?? "").toMatch(/^\[FAILURE_REPORT_PDF_GENERATION\]/);
  });
});
