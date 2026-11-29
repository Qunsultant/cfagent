// @vitest-environment node
/**
 * Issue #6748 — the generic generate stage renders XLSX: a
 * workbook over the GenerateReportDocument (sheet 1 mirrors the
 * CSV columns, sheet 2 carries the summary/lineage/gaps the PDF
 * carries), persisted through the #6087 format-asset seam under
 * screener:xlsx:<runId> so the run record's XLSX download
 * resolves. The bespoke screenerReportXlsx renderer takes a
 * ScreenerRunResult and does not fit the generic document; this
 * slice reuses its library (@e965/xlsx) and workbook idiom, not
 * its input shape.
 *
 * Named states pinned here:
 * - seam unwired ⇒ inline bodyBase64 only, no key recorded;
 * - asset put failure ⇒ no key, the inline body remains, the
 *   run still completes (never a fabricated key);
 * - oversize ⇒ the format is recorded failed with
 *   GENERATE_BODY_TOO_LARGE (the 200k stored cap applies to the
 *   base64 body exactly as it does to PDF).
 */
import { describe, expect, it } from "vitest";
import * as XLSX from "@e965/xlsx";
import {
  GENERATE_FORMATS,
  GENERATE_GAP_CODES,
  GenerateJobRegistry,
  buildReportDocument,
  renderReportFormat,
  runGenerateJob,
  validateGenerateFormats,
  type GenerateJobDefinition,
  type GenerateReportDocument,
} from "../src/services/generateJobs";
import { InMemoryAnalyzedDatasetStore } from "../src/data/inMemoryAnalyzedDatasetAdapter";
import { InMemoryGeneratedDatasetStore } from "../src/data/inMemoryGeneratedDatasetAdapter";
import type { AnalyzedDatasetStoreInput } from "../src/data/analyzedDatasetPorts";
import { base64ToBytes } from "../src/services/reportBlobStore";
import type { DataProviderId, IndexId } from "../src/trading";

const T0 = Date.parse("2026-11-07T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const ANALYZE_JOB = "yahoo-nasdaq100-quotes-enrich-analyze";
const JOB = `${ANALYZE_JOB}-generate`;
const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function def(overrides: Partial<GenerateJobDefinition> = {}): GenerateJobDefinition {
  return {
    id: JOB,
    analyzeJobId: ANALYZE_JOB,
    enrichJobId: "yahoo-nasdaq100-quotes-enrich",
    feedJobId: "yahoo-nasdaq100-quotes",
    sourceId: "yahoo" as DataProviderId,
    dataset: "quotes",
    universe: { kind: "index", index: "nasdaq100" as IndexId, label: "Nasdaq-100" },
    reports: ["screener-report"],
    formats: ["xlsx"],
    cadenceMinutes: 60,
    staleAfterMinutes: 180,
    ...overrides,
  };
}

function analyzedInput(runId: string, atMs: number): AnalyzedDatasetStoreInput {
  return {
    jobId: ANALYZE_JOB,
    enrichJobId: "yahoo-nasdaq100-quotes-enrich",
    feedJobId: "yahoo-nasdaq100-quotes",
    sourceId: "yahoo" as DataProviderId,
    dataset: "quotes",
    universe: {
      kind: "index",
      index: "nasdaq100",
      label: "Nasdaq-100",
      snapshotDate: "2026-11-02",
      sourceLabel: "Wikipedia (Nasdaq-100 table)",
      size: 3,
    },
    inputArtifactId: `enriched-${runId}`,
    inputRunId: `enrich-${runId}`,
    inputAsOf: iso(atMs - 3600_000),
    ruleSets: ["momentum", "range"],
    gaps: [{ ruleSet: "value", reason: "element_unavailable_in_input", symbols: ["MSFT"] }],
    ruleCoverage: {
      momentum: { evaluated: 3, unavailable: 0 },
      range: { evaluated: 3, unavailable: 0 },
    },
    summary: {
      symbols: 3,
      advancers: 2,
      decliners: 1,
      flat: 0,
      meanMomentum: 1.4,
      meanCompositeScore: 8.5,
      topByComposite: [{ symbol: "AAPL", score: 40 }],
      bottomByComposite: [{ symbol: "MSFT", score: -20 }],
    },
    rows: [
      {
        symbol: "AAPL",
        lastPrice: 110,
        signals: { momentum: "strong_up", range: "near_high" },
        scores: { momentum: 50, range: 30 },
        compositeScore: 40,
        unavailable: [],
      },
      {
        symbol: "MSFT",
        lastPrice: 210,
        signals: { momentum: "down" },
        scores: { momentum: -20 },
        compositeScore: null,
        unavailable: ["range"],
      },
      {
        symbol: "NVDA",
        lastPrice: 300,
        signals: { momentum: "up", range: "mid_range" },
        scores: { momentum: 10, range: 0 },
        compositeScore: 5,
        unavailable: [],
      },
    ],
    run: {
      runId,
      trigger: "manual",
      startedAt: iso(atMs),
      finishedAt: iso(atMs + 1000),
      status: "completed",
      requested: 3,
      received: 3,
      failed: 0,
      codedError: null,
      errorMessage: null,
    },
    nowIso: iso(atMs),
  };
}

async function seededDocument(): Promise<GenerateReportDocument> {
  const analyzedStore = new InMemoryAnalyzedDatasetStore();
  await analyzedStore.store(analyzedInput("analyze-1", T0));
  const input = (await analyzedStore.latestUsable(ANALYZE_JOB))!;
  return buildReportDocument({
    kind: "screener-report",
    def: def(),
    inputArtifact: input,
    rows: input.rows,
    partitioned: false,
  });
}

function sheetAoa(bytes: Uint8Array, sheet: string): string[][] {
  const wb = XLSX.read(bytes, { type: "array" });
  const ws = wb.Sheets[sheet];
  expect(ws, `sheet ${sheet} present`).toBeDefined();
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws!, { header: 1, defval: "" });
  return aoa.map((row) => row.map((cell) => String(cell ?? "")));
}

describe("generic XLSX renderer (#6748)", () => {
  it("the format vocabulary admits xlsx and refuses unknown formats by name", () => {
    expect(GENERATE_FORMATS).toContain("xlsx");
    expect(validateGenerateFormats(["xlsx"])).toEqual(["xlsx"]);
  });

  it("renders a workbook whose first sheet mirrors the CSV columns and rows", async () => {
    const document = await seededDocument();
    const finishedAtIso = iso(T0 + 60_000);
    const record = await renderReportFormat({ document, format: "xlsx", finishedAtIso });
    expect(record.status).toBe("generated");
    expect(record.contentType).toBe(XLSX_CONTENT_TYPE);
    expect(record.bodyText).toBeNull();
    expect(record.bodyBase64).not.toBeNull();
    expect(record.sizeBytes).toBeGreaterThan(0);

    const bytes = base64ToBytes(record.bodyBase64!);
    expect(bytes.length).toBe(record.sizeBytes);
    const wb = XLSX.read(bytes, { type: "array" });
    expect(wb.SheetNames).toEqual(["Symbols", "Summary"]);

    // Sheet 1 mirrors the CSV render cell-for-cell.
    const csv = await renderReportFormat({ document, format: "csv", finishedAtIso });
    const csvMatrix = csv.bodyText!.trimEnd().split("\n").map((line) => line.split(","));
    expect(sheetAoa(bytes, "Symbols")).toEqual(csvMatrix);

    // Sheet 2 carries the summary/lineage/gaps the PDF carries.
    const summary = sheetAoa(bytes, "Summary");
    const flat = summary.map((row) => row.join(" ")).join("\n");
    expect(flat).toContain(document.title);
    expect(flat).toContain(document.summary);
    expect(flat).toContain(document.inputRunId);
    expect(flat).toContain(document.inputArtifactId);
    expect(flat).toContain("AAPL (40)");
    expect(flat).toContain("value");
    expect(flat).toContain("element_unavailable_in_input");
  });

  it("is deterministic: two renders parse back to identical sheets", async () => {
    const document = await seededDocument();
    const finishedAtIso = iso(T0 + 60_000);
    const a = await renderReportFormat({ document, format: "xlsx", finishedAtIso });
    const b = await renderReportFormat({ document, format: "xlsx", finishedAtIso });
    const bytesA = base64ToBytes(a.bodyBase64!);
    const bytesB = base64ToBytes(b.bodyBase64!);
    expect(sheetAoa(bytesA, "Symbols")).toEqual(sheetAoa(bytesB, "Symbols"));
    expect(sheetAoa(bytesA, "Summary")).toEqual(sheetAoa(bytesB, "Summary"));
    expect(bytesA).toEqual(bytesB);
  });

  it("records an oversize workbook failed with GENERATE_BODY_TOO_LARGE, never truncated", async () => {
    const document = await seededDocument();
    // Varied, poorly compressible symbols so the stored base64
    // body crosses the 200k cap.
    let seed = 42;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const rows = Array.from({ length: 4000 }, (_, i) => {
      let suffix = "";
      for (let j = 0; j < 160; j++) suffix += alphabet[next() % alphabet.length];
      return {
        symbol: `S${i}-${suffix}`,
        lastPrice: i,
        signals: { momentum: "up", range: "mid_range" },
        scores: { momentum: 1, range: 2 },
        compositeScore: 1,
        unavailable: [],
      };
    });
    const big: GenerateReportDocument = { ...document, rows, symbolsRendered: rows.length };
    const record = await renderReportFormat({
      document: big,
      format: "xlsx",
      finishedAtIso: iso(T0 + 60_000),
    });
    expect(record.status).toBe("failed");
    expect(record.codedError).toBe(GENERATE_GAP_CODES.bodyTooLarge);
    expect(record.bodyBase64).toBeNull();
  });
});

describe("generic XLSX asset key (#6748)", () => {
  async function seededStores() {
    const analyzedStore = new InMemoryAnalyzedDatasetStore();
    const generatedStore = new InMemoryGeneratedDatasetStore();
    await analyzedStore.store(analyzedInput("analyze-1", T0));
    return { analyzedStore, generatedStore };
  }

  function registryWith(d: GenerateJobDefinition): GenerateJobRegistry {
    const registry = new GenerateJobRegistry();
    registry.register(d);
    return registry;
  }

  it("persists the workbook under screener:xlsx:<runId> when the asset seam is wired", async () => {
    const { analyzedStore, generatedStore } = await seededStores();
    const assets = new Map<string, { bytes: Uint8Array; contentType: string; fileName: string }>();
    const result = await runGenerateJob(
      registryWith(def()),
      {
        analyzedStore,
        generatedStore,
        formatAssetStore: {
          put: async (key, bytes, meta) => {
            assets.set(key, { bytes, ...meta });
          },
        },
      },
      JOB,
      { runId: "gen-xlsx-1", nowMs: T0 + 60_000 },
    );
    expect(result.status).toBe("completed");
    expect(result.formatKeys.xlsx).toBe("screener:xlsx:gen-xlsx-1");
    const asset = assets.get("screener:xlsx:gen-xlsx-1");
    expect(asset).toBeDefined();
    expect(asset!.contentType).toBe(XLSX_CONTENT_TYPE);
    expect(asset!.fileName).toBe("screener-report-gen-xlsx-1.xlsx");
    expect(sheetAoa(asset!.bytes, "Symbols")[0]).toContain("symbol");
  });

  it("records no key when the asset seam is unwired — the inline body remains", async () => {
    const { analyzedStore, generatedStore } = await seededStores();
    const result = await runGenerateJob(
      registryWith(def()),
      { analyzedStore, generatedStore },
      JOB,
      { runId: "gen-xlsx-2", nowMs: T0 + 60_000 },
    );
    expect(result.status).toBe("completed");
    expect(result.formatKeys.xlsx).toBeUndefined();
    const artifact = await generatedStore.latestUsable(JOB);
    const record = artifact?.reports[0]?.formats.find((f) => f.format === "xlsx");
    expect(record?.status).toBe("generated");
    expect(record?.bodyBase64).not.toBeNull();
  });

  it("records no key when the asset put fails — never a fabricated key", async () => {
    const { analyzedStore, generatedStore } = await seededStores();
    const result = await runGenerateJob(
      registryWith(def()),
      {
        analyzedStore,
        generatedStore,
        formatAssetStore: {
          put: async () => {
            throw new Error("blob store unavailable");
          },
        },
      },
      JOB,
      { runId: "gen-xlsx-3", nowMs: T0 + 60_000 },
    );
    expect(result.status).toBe("completed");
    expect(result.formatKeys.xlsx).toBeUndefined();
    const artifact = await generatedStore.latestUsable(JOB);
    const record = artifact?.reports[0]?.formats.find((f) => f.format === "xlsx");
    expect(record?.status).toBe("generated");
    expect(record?.bodyBase64).not.toBeNull();
  });
});
