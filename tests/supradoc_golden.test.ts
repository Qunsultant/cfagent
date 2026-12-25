import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import * as XLSX from "@e965/xlsx";
import { generateReport } from "../src/supra/supradoc/core/engine";
import { verifySupraDocServe } from "../src/supra/supradoc/adapters/serve";
import { writeSupraDocReport } from "../src/supra/supradoc/adapters/writer";
import type { SupraDocGenerateRequest } from "../src/supra/supradoc/core/types";
import type { GenerateJobDefinition } from "@supra/doc";
import type { AnalyzedDatasetArtifact } from "../src/data/analyzedDatasetPorts";
import type { DataProviderId, IndexId } from "../src/trading";
import type { ScreenerRunResult } from "../src/supra/suprares/ports/screenerPorts";
import type { GoalDrivenScreenResult } from "../src/services/goalDrivenScreen";
import type { ResearchReport } from "../src/services/researchPipeline";
import type { DiscoveryReportInput } from "../src/trading/discoveryReportData";

// SupraDoc determinism goldens (#7152, J5): identical input +
// identical configuration ⇒ identical report bodies, across the
// type × format matrix — for every format the existing renderers
// cover. A format with no renderer yet is FAILED BY NAME in the
// matrix, never silently skipped.
//
// pdf-lib stamps CreationDate/ModificationDate from the wall clock
// when a generator does not set them (verified 2026-12-03: two
// saves 2s apart differ in bytes; with fixed dates they are
// byte-identical). The engine therefore normalizes bespoke PDF
// dates from config.finishedAtIso (the generateJobs renderPdf
// precedent, which already sets dates from finishedAt) — so a
// bespoke PDF is byte-identical for identical input + config, and
// its creation date reads back as finishedAtIso.

const T0 = Date.parse("2026-11-07T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const FINISHED_AT = "2026-11-07T12:00:00.000Z";

function def(): GenerateJobDefinition {
  return {
    id: "yahoo-quotes-enrich-analyze-generate",
    analyzeJobId: "yahoo-quotes-enrich-analyze",
    enrichJobId: "yahoo-quotes-enrich",
    feedJobId: "yahoo-quotes",
    sourceId: "yahoo" as DataProviderId,
    dataset: "quotes",
    universe: { kind: "index", index: "nasdaq100" as IndexId, label: "Nasdaq-100" },
    reports: ["screener-report"],
    formats: ["json", "markdown", "csv", "pdf"],
    cadenceMinutes: 60,
    staleAfterMinutes: 180,
  };
}

function analyzedArtifact(): AnalyzedDatasetArtifact {
  return {
    id: "analyzed-1",
    jobId: "yahoo-quotes-enrich-analyze",
    enrichJobId: "yahoo-quotes-enrich",
    feedJobId: "yahoo-quotes",
    sourceId: "yahoo",
    dataset: "quotes",
    universe: {
      kind: "index",
      index: "nasdaq100",
      label: "Nasdaq-100",
      snapshotDate: "2026-11-02",
      sourceLabel: "Wikipedia (Nasdaq-100 table)",
      size: 3,
    },
    inputArtifactId: "enriched-1",
    inputRunId: "enrich-1",
    inputAsOf: iso(T0 - 3600_000),
    ruleSets: ["momentum", "range"],
    gaps: [],
    ruleCoverage: { momentum: { evaluated: 3, unavailable: 0 } },
    summary: {
      symbols: 3,
      advancers: 2,
      decliners: 1,
      flat: 0,
      meanMomentum: 1.4,
      meanCompositeScore: 8.5,
      topByComposite: [{ symbol: "AAPL", score: 40 }],
      bottomByComposite: [{ symbol: "MSFT", score: -20 }],
      standouts: [],
    },
    rows: [
      {
        symbol: "AAPL",
        lastPrice: 110,
        signals: { momentum: "strong_up" },
        scores: { momentum: 50 },
        compositeScore: 40,
        unavailable: [],
      },
      {
        symbol: "MSFT",
        lastPrice: 210,
        signals: { momentum: "down" },
        scores: { momentum: -20 },
        compositeScore: -20,
        unavailable: [],
      },
    ],
    run: {
      runId: "analyze-1",
      trigger: "manual",
      startedAt: iso(T0),
      finishedAt: iso(T0 + 1000),
      status: "completed",
      requested: 2,
      received: 2,
      failed: 0,
      codedError: null,
      errorMessage: null,
    },
    createdAt: iso(T0),
  } as unknown as AnalyzedDatasetArtifact;
}

function screenerResult(): ScreenerRunResult {
  const stock = (symbol: string, lastPrice: number, screenScore: number, signal: string) => ({
    symbol,
    companyName: symbol,
    sector: "Technology",
    lastPrice,
    changePercent: 1.5,
    rsi14: 62.4,
    source: "yahoo",
    indicators: { screenScore, sentiment: "positive" },
    factorGrades: { quantRating: "A", value: "B", momentum: "A" },
    technicals: { rsi14: 62.4, macdHistogram: 0.12, gapPercent: 0.5 },
    peRatio: 28.5,
    signal,
  });
  return {
    timestamp: iso(T0),
    trigger: "manual",
    provider: "yahoo",
    universe: "nasdaq100",
    sector: "Technology",
    success: true,
    totalScanned: 2,
    matchedCount: 1,
    opportunities: [stock("AAPL", 110, 40, "BULLISH_MOMENTUM")],
    allStocks: [
      stock("AAPL", 110, 40, "BULLISH_MOMENTUM"),
      stock("MSFT", 210, -20, "BEARISH_MOMENTUM"),
    ],
    filterSummary: "momentum + range",
  } as unknown as ScreenerRunResult;
}

function optionsResult(): unknown {
  return {
    totalUnderlyingsScanned: 1,
    totalContractsEvaluated: 1,
    matchedCount: 1,
    filterApplied: {},
    filterSummary: "bullish, balanced",
    contracts: [
      {
        underlyingSymbol: "TSLA",
        symbol: "TSLA",
        underlyingPrice: 250,
        optionType: "call",
        strikePrice: 260,
        expirationDate: "2026-12-18",
        daysToExpiration: 41,
        moneyness: "OTM",
        bid: 1.2,
        ask: 1.4,
        lastPrice: 1.3,
        spreadPct: 15.4,
        volume: 120,
        openInterest: 900,
        volumeOiRatio: 0.13,
        impliedVolatility: 0.42,
        delta: 0.35,
        gamma: 0.02,
        theta: -0.05,
        vega: 0.11,
        quoteFreshness: "FRESH",
        technicalSignal: "bullish",
        highlightReason: "",
      },
    ],
    scannedAt: iso(T0),
    status: "matches_found",
  };
}

function researchReport(): ResearchReport {
  return {
    runId: "run-335-test",
    generationId: "gen-1",
    trigger: "scheduled",
    userLogin: "tester",
    createdAt: iso(T0),
    rulesVersion: "v1",
    configSnapshot: { minScore: 20, maxIdeas: 5 },
    regime: { regime: "chop", notes: ["mixed signals"], asOf: 0 },
    summary: "Test run summary.",
    ideas: [],
    watchlist: [],
    rejected: [],
    stats: {
      universeSize: 101,
      quotesRetrieved: 100,
      candidatesEvaluated: 50,
      chainsFetched: 10,
      chainsCalibrated: 10,
      qualified: 0,
      watchlist: 0,
      rejected: 0,
      unverified: 0,
      oodaIterations: 2,
      durationMs: 1000,
    },
    oodaTrace: [],
    stageTrace: [],
    evaluationFeedback: { closed: true },
  } as unknown as ResearchReport;
}

function huntResult(): unknown {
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
    ],
    summary: "Opportunity hunt: 1 setup across 1 symbol, 1 entry",
    asOf: iso(T0),
    holdingsStatus: { available: true, broker: "alpaca" },
    seriesBySymbol: { AAA: [95, 96, 97, 98, 99, 100] },
  };
}

function goalScreenResult(): GoalDrivenScreenResult {
  return {
    goalKind: "income",
    outlook: "bullish",
    status: "complete",
    completedAt: iso(T0),
    hits: [{ assetClass: "stocks", providerId: "yahoo", symbol: "NVDA" }],
    counts: {
      stocksScanned: 6604,
      stocksMatched: 1,
      optionsUnderlyingsScanned: 1,
      optionsContractsMatched: 0,
      hits: 1,
    },
  } as unknown as GoalDrivenScreenResult;
}

function discoveryInput(): DiscoveryReportInput {
  return {
    runId: "disc-1",
    createdAt: iso(T0),
    trigger: "scheduled",
    inputModel: "saved-request",
    status: "completed",
    summary: "1 symbol: 1 completed.",
    symbols: ["NVDA"],
    matchedCount: 1,
    totalScanned: 1,
    outcomes: [
      {
        symbol: "NVDA",
        status: "completed",
        request: { symbol: "NVDA", thesis: "bullish", riskProfile: "balanced" },
        ranked: [],
        bestTrade: { status: "recommended", best: null, alternatives: [] },
        screenedOut: [],
        error: undefined,
      },
    ],
  } as unknown as DiscoveryReportInput;
}

function bodyBytes(body: Uint8Array | string | undefined): Uint8Array | undefined {
  if (body === undefined) return undefined;
  return typeof body === "string" ? new TextEncoder().encode(body) : body;
}

function bodiesEqual(a: Uint8Array | string | undefined, b: Uint8Array | string | undefined): boolean {
  const ab = bodyBytes(a);
  const bb = bodyBytes(b);
  if (ab === undefined || bb === undefined) return ab === bb;
  return Buffer.from(ab).equals(Buffer.from(bb));
}

describe("determinism across the type × format matrix", () => {
  const cases: Array<{
    name: string;
    request: SupraDocGenerateRequest;
    expectGenerated: string[];
  }> = [
    {
      name: "screener",
      request: {
        type: "screener",
        formats: ["pdf", "xlsx", "csv", "json", "markdown"],
        analyzedArtifact: analyzedArtifact(),
        config: { finishedAtIso: FINISHED_AT },
        generationId: "golden-screener",
        userLogin: "tester",
        generateJob: def(),
        result: screenerResult(),
      },
      expectGenerated: ["pdf", "xlsx", "csv", "json", "markdown"],
    },
    {
      name: "options",
      request: {
        type: "options",
        formats: ["pdf", "xlsx", "csv", "json"],
        analyzedArtifact: optionsResult(),
        config: { finishedAtIso: FINISHED_AT },
        generationId: "golden-options",
        userLogin: "tester",
      },
      expectGenerated: ["pdf", "xlsx", "csv", "json"],
    },
    {
      name: "research",
      request: {
        type: "research",
        formats: ["pdf", "json"],
        analyzedArtifact: researchReport(),
        config: { finishedAtIso: FINISHED_AT },
        generationId: "golden-research",
        userLogin: "tester",
      },
      expectGenerated: ["pdf", "json"],
    },
    {
      name: "opportunity-hunt",
      request: {
        type: "opportunity-hunt",
        formats: ["pdf", "json"],
        analyzedArtifact: huntResult(),
        config: { finishedAtIso: FINISHED_AT },
        generationId: "golden-hunt",
        userLogin: "tester",
      },
      expectGenerated: ["pdf", "json"],
    },
    {
      name: "goal-screen",
      request: {
        type: "goal-screen",
        formats: ["pdf", "xlsx", "csv", "json"],
        analyzedArtifact: goalScreenResult(),
        config: { finishedAtIso: FINISHED_AT },
        generationId: "golden-goal",
        userLogin: "tester",
      },
      expectGenerated: ["pdf", "xlsx", "csv", "json"],
    },
    {
      name: "discovery",
      request: {
        type: "discovery",
        formats: ["pdf", "json"],
        analyzedArtifact: discoveryInput(),
        config: { finishedAtIso: FINISHED_AT },
        generationId: "golden-disc",
        userLogin: "tester",
      },
      expectGenerated: ["pdf", "json"],
    },
  ];

  it.each(cases)(
    "$name: identical input + config renders identical bodies",
    async ({ request, expectGenerated }) => {
      const first = await generateReport(request);
      const second = await generateReport(request);
      expect(first.outcomes.map((o) => o.format)).toEqual(
        second.outcomes.map((o) => o.format),
      );
      for (const outcome of first.outcomes) {
        const twin = second.outcomes.find((o) => o.format === outcome.format)!;
        expect(outcome.status).toBe("generated");
        expect(twin.status).toBe("generated");
        expect(
          bodiesEqual(outcome.body, twin.body),
          `${request.type}/${outcome.format}: bodies differ across identical runs`,
        ).toBe(true);
        expect(outcome.sha256).toBe(twin.sha256);
        expect(outcome.key).toBe(twin.key);
      }
      expect(first.outcomes.map((o) => o.format).sort()).toEqual(
        [...expectGenerated].sort(),
      );
    },
  );

  it("screener xlsx round-trips the analyzed rows deterministically", async () => {
    const first = await generateReport({
      type: "screener",
      formats: ["xlsx"],
      analyzedArtifact: analyzedArtifact(),
      config: { finishedAtIso: FINISHED_AT },
      generationId: "golden-screener-xlsx",
      userLogin: "tester",
      generateJob: def(),
      result: screenerResult(),
    });
    const bytes = first.outcomes[0].body as Uint8Array;
    const wb = XLSX.read(bytes, { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];
    expect(rows.length).toBeGreaterThan(1);
    expect(JSON.stringify(rows)).toContain("AAPL");
  });

  it("a bespoke PDF's creation date is the configured finishedAt, not the wall clock", async () => {
    const result = await generateReport({
      type: "screener",
      formats: ["pdf"],
      analyzedArtifact: analyzedArtifact(),
      config: { finishedAtIso: FINISHED_AT },
      generationId: "golden-screener-pdf-date",
      userLogin: "tester",
      generateJob: def(),
      result: screenerResult(),
    });
    const loaded = await PDFDocument.load(result.outcomes[0].body as Uint8Array, {
      // pdf-lib's load defaults updateMetadata:true, which overwrites
      // ModDate with now in memory — the bytes carry the fixed dates,
      // so assert against the bytes as written, not a mutating load.
      updateMetadata: false,
    });
    expect(loaded.getCreationDate()?.toISOString()).toBe(FINISHED_AT);
    expect(loaded.getModificationDate()?.toISOString()).toBe(FINISHED_AT);
  });
});

describe("formats with no renderer fail by name, never silently", () => {
  const unsupported: Array<{
    type: SupraDocGenerateRequest["type"];
    formats: SupraDocGenerateRequest["formats"];
    artifact: unknown;
  }> = [
    // Markdown is NOT here: it is an advertised selectable format
    // for every type (#7800), so the canonical payload renders it
    // (asserted below) — only formats with no renderer fail by name.
    { type: "research", formats: ["csv", "xlsx"], artifact: researchReport() },
    { type: "opportunity-hunt", formats: ["csv", "xlsx"], artifact: huntResult() },
    { type: "discovery", formats: ["csv", "xlsx"], artifact: discoveryInput() },
  ];

  it.each(unsupported)(
    "$type $formats: every unsupported format is a failed outcome naming the format",
    async ({ type, formats, artifact }) => {
      const result = await generateReport({
        type,
        formats,
        analyzedArtifact: artifact,
        config: { finishedAtIso: FINISHED_AT },
        generationId: `golden-unsupported-${type}`,
        userLogin: "tester",
      });
      expect(result.outcomes).toHaveLength(formats.length);
      for (const outcome of result.outcomes) {
        expect(outcome.status).toBe("failed");
        expect(outcome.error).toMatch(new RegExp(outcome.format));
        expect(outcome.body).toBeUndefined();
      }
    },
  );

  it.each([
    { type: "research" as const, artifact: researchReport() },
    { type: "opportunity-hunt" as const, artifact: huntResult() },
    { type: "discovery" as const, artifact: discoveryInput() },
    { type: "goal-screen" as const, artifact: goalScreenResult() },
    { type: "options" as const, artifact: optionsResult() },
  ])("$type markdown: advertised format renders the canonical payload", async ({ type, artifact }) => {
    const result = await generateReport({
      type,
      formats: ["markdown"],
      analyzedArtifact: artifact,
      config: { finishedAtIso: FINISHED_AT },
      generationId: `golden-markdown-${type}`,
      userLogin: "tester",
    });
    expect(result.outcomes).toHaveLength(1);
    expect(result.outcomes[0].status).toBe("generated");
    expect(result.outcomes[0].body).toBeTruthy();
  });

  it("the research workbook seam is named as the reason (DO-resident, OODA slice owns it)", async () => {
    const result = await generateReport({
      type: "research",
      formats: ["xlsx"],
      analyzedArtifact: researchReport(),
      config: { finishedAtIso: FINISHED_AT },
      generationId: "golden-research-xlsx",
      userLogin: "tester",
    });
    expect(result.outcomes[0].status).toBe("failed");
    expect(result.outcomes[0].error).toMatch(/workbook|ResearchExecutor/i);
  });
});

describe("SHA-256 recorded at write, verified at serve", () => {
  it("a written report verifies; a tampered artifact does not", async () => {
    const request: SupraDocGenerateRequest = {
      type: "screener",
      formats: ["pdf", "json"],
      analyzedArtifact: analyzedArtifact(),
      config: { finishedAtIso: FINISHED_AT },
      generationId: "golden-hash",
      userLogin: "tester",
      generateJob: def(),
      result: screenerResult(),
    };
    const result = await generateReport(request);
    const blobs = new Map<string, Uint8Array>();
    const written = await writeSupraDocReport(
      {
        putFormat: async (key, bytes) => {
          blobs.set(key, bytes);
        },
        storeReport: async () => ({ reportId: "rep-1", created: true } as never),
      },
      { request, result },
    );
    expect(written.canonical?.reportId).toBe("rep-1");

    const verdict = await verifySupraDocServe(
      {
        findCanonicalReport: async (id) => (id === "rep-1" ? { id } : null),
        resolveArtifact: async (key) => blobs.get(key) ?? null,
      },
      { canonicalReportId: "rep-1", outcomes: written.outcomes },
    );
    expect(verdict.verified).toBe(true);

    blobs.set(
      "report:pdf:screener:golden-hash",
      new TextEncoder().encode("tampered"),
    );
    const tampered = await verifySupraDocServe(
      {
        findCanonicalReport: async (id) => (id === "rep-1" ? { id } : null),
        resolveArtifact: async (key) => blobs.get(key) ?? null,
      },
      { canonicalReportId: "rep-1", outcomes: written.outcomes },
    );
    expect(tampered.verified).toBe(false);
    expect(tampered.reason).toContain("report:pdf:screener:golden-hash");
  });
});
