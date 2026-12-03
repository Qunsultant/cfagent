import { describe, it, expect, vi } from "vitest";
import { fetchScreenerPdf } from "../src/events/screenerPublishers";

/**
 * #333: fetchScreenerPdf must return a real PDF on a healthy path —
 * never null from a swallowed error.
 *
 * Issue #6935 S1 (D29): the PDF is read from R2 directly via
 * getReportPdf with the R2-only meta shim — no ScreenerAgent DO stub.
 * The fake bucket below stands in for REPORTS_BUCKET (same shape as
 * the fake in tests/blob_store_1777.test.ts); objects are seeded under
 * their R2 key (r2KeyForStorageKey: `screener:pdf:<id>` reads as
 * `stocks/pdf/<id>`, `report:pdf:<type>:<id>` reads as itself).
 */

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46]); // %PDF

function makeFakeBucket(
  objects = new Map<string, { bytes: Uint8Array; fileName: string }>(),
  onGet?: (key: string) => void,
) {
  return {
    objects,
    async get(key: string) {
      onGet?.(key);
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

function makeDeps(bucket?: unknown) {
  return {
    env: bucket ? { REPORTS_BUCKET: bucket } : {},
    userLogin: "tester",
  } as any;
}

// #3515 S3 batch 9: fetchScreenerPdf now logs via the structured
// logger, whose fallback sink writes every event as one JSON line via
// console.info. Parse those lines into structured events (batch-3
// pattern) instead of reading raw console.warn/error lines.
function structuredEvents(info: ReturnType<typeof vi.spyOn>): Array<{
  operation: string;
  level: string;
  fields: Record<string, unknown>;
}> {
  const events: Array<{
    operation: string;
    level: string;
    fields: Record<string, unknown>;
  }> = [];
  for (const call of info.mock.calls) {
    try {
      const parsed = JSON.parse(String(call[0])) as {
        operation?: unknown;
        level?: unknown;
        fields?: unknown;
      };
      if (parsed && typeof parsed.operation === "string") {
        events.push({
          operation: parsed.operation,
          level: typeof parsed.level === "string" ? parsed.level : "",
          fields:
            parsed.fields && typeof parsed.fields === "object"
              ? (parsed.fields as Record<string, unknown>)
              : {},
        });
      }
    } catch {
      // Non-JSON console.info lines are not structured events.
    }
  }
  return events;
}

describe("#333 fetchScreenerPdf", () => {
  it("returns the run PDF by key on a healthy path", async () => {
    const bucket = makeFakeBucket(
      new Map([
        ["stocks/pdf/a.pdf", { bytes: PDF_BYTES, fileName: "a.pdf" }],
      ]),
    );
    const pdf = await fetchScreenerPdf(makeDeps(bucket), "screener:pdf:a.pdf");
    expect(pdf).not.toBeNull();
    expect(pdf!.fileName).toBe("a.pdf");
    expect(Array.from(pdf!.bytes.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
  });

  it("returns the pipeline-keyed PDF by key (report:pdf: family)", async () => {
    const bucket = makeFakeBucket(
      new Map([
        [
          "report:pdf:screener:abcd1234",
          { bytes: PDF_BYTES, fileName: "market-screen.pdf" },
        ],
      ]),
    );
    const pdf = await fetchScreenerPdf(
      makeDeps(bucket),
      "report:pdf:screener:abcd1234",
    );
    expect(pdf).not.toBeNull();
    expect(pdf!.fileName).toBe("market-screen.pdf");
  });

  it("returns null (never stale) when no key is given (#801)", async () => {
    const bucket = makeFakeBucket(
      new Map([
        ["stocks/pdf/latest.pdf", { bytes: PDF_BYTES, fileName: "latest.pdf" }],
      ]),
    );
    const pdf = await fetchScreenerPdf(makeDeps(bucket));
    // Issue #801: must NOT fall back to latest — a missing key means no attachment,
    // not someone else's report.
    expect(pdf).toBeNull();
  });

  it("logs the error and returns null when pdfStatus is failed (#822)", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const bucket = makeFakeBucket(
      new Map([
        [
          "report:pdf:screener:should-not-fetch",
          { bytes: PDF_BYTES, fileName: "should-not-fetch.pdf" },
        ],
      ]),
    );
    const pdf = await fetchScreenerPdf(
      makeDeps(bucket),
      "report:pdf:screener:should-not-fetch",
      "failed",
      "PDF lib crashed",
    );
    expect(pdf).toBeNull();
    const failed = structuredEvents(info).filter(
      (e) => e.operation === "screenerPublishers.pdf_generation_failed"
    );
    expect(failed).toHaveLength(1);
    expect(failed[0]?.level).toBe("error");
    expect(String(failed[0]?.fields?.message ?? "")).toContain("PDF generation failed");
    info.mockRestore();
  });

  it("returns null (not throw) when the R2 read fails, and logs it", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const bucket = {
      async get() {
        throw new Error("R2 unreachable");
      },
    };
    const pdf = await fetchScreenerPdf(makeDeps(bucket), "report:pdf:screener:k");
    expect(pdf).toBeNull();
    // getReportPdf logs the failed direct-R2 read on its own seam
    // and returns null; fetchScreenerPdf never throws for a read miss.
    const failed = structuredEvents(info).filter(
      (e) => e.operation === "report_blob.direct_r2_read_failed"
    );
    expect(failed).toHaveLength(1);
    expect(failed[0]?.level).toBe("warn");
    expect(String(failed[0]?.fields?.error ?? "")).toBe("R2 unreachable");
    info.mockRestore();
  });

  it("returns null when REPORTS_BUCKET is unbound (no R2 to read)", async () => {
    const pdf = await fetchScreenerPdf(makeDeps(), "report:pdf:screener:k");
    expect(pdf).toBeNull();
  });
});
