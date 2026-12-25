import { describe, expect, it } from "vitest";
import { generateReport } from "../../../../src/supra/supradoc/core/engine";
import { createDefaultSupraDocRegistries } from "../../../../src/supra/supradoc/core/contentRenderers";
import {
  SUPRADOC_UNKNOWN_FORMAT,
  SUPRADOC_UNKNOWN_TYPE,
} from "../../../../src/supra/supradoc/core/registry";
import type {
  SupraDocGenerateRequest,
  SupraDocJournal,
} from "../../../../src/supra/supradoc/core/types";
import { writeSupraDocReport } from "../../../../src/supra/supradoc/adapters/writer";
import { verifySupraDocServe } from "../../../../src/supra/supradoc/adapters/serve";
import { fetchSupraDocArtifact } from "../../../../src/supra/supradoc/adapters/fetch";
import {
  GENERATE_APPLY_STEP,
  registerSupraDocGenerateStep,
  type SupraDocGenerateStepDeps,
} from "../../../../src/supra/supradoc/core/generateApply";

import { GenerateJobRegistry } from "@supra/doc";
import type { GenerateJobDefinition } from "@supra/doc";
import { JobStepRegistry, type JobStepContext } from "../../../../src/supra/supraflo/core/jobPipelineSteps";

import { InMemoryAnalyzedDatasetStore } from "../../../../src/data/inMemoryAnalyzedDatasetAdapter";
import { InMemoryGeneratedDatasetStore } from "../../../../src/data/inMemoryGeneratedDatasetAdapter";
import type {
  AnalyzedDatasetArtifact,
  AnalyzedDatasetStoreInput,
} from "../../../../src/data/analyzedDatasetPorts";
import type { DataProviderId, IndexId } from "../../../../src/trading";
import type { ScreenerRunResult } from "../../../../src/supra/suprares/ports/screenerPorts";
import type { GoalDrivenScreenResult } from "../../../../src/services/goalDrivenScreen";
import type { ResearchReport } from "../../../../src/services/researchPipeline";
import type { DiscoveryReportInput } from "../../../../src/trading/discoveryReportData";

// SupraDoc engine (#7152): generateReport resolves the type's content
// renderer and each requested format's renderer; a failed format never
// kills the run (the options-assembler semantics, #2621 P0); every
// generated artifact carries a SHA-256; one OTEL span rides the
// existing job.stage.step journal seam per render.

const T0 = Date.parse("2026-11-07T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const ANALYZE_JOB = "yahoo-quotes-enrich-analyze";
const JOB = `${ANALYZE_JOB}-generate`;
const FINISHED_AT = "2026-11-07T12:00:00.000Z";

function def(): GenerateJobDefinition {
  return {
    id: JOB,
    analyzeJobId: ANALYZE_JOB,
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
    jobId: ANALYZE_JOB,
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
      standouts: [],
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
        compositeScore: -20,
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
      runId: "analyze-1",
      trigger: "manual",
      startedAt: iso(T0),
      finishedAt: iso(T0 + 1000),
      status: "completed",
      requested: 3,
      received: 3,
      failed: 0,
      codedError: null,
      errorMessage: null,
    },
    createdAt: iso(T0),
  } as unknown as AnalyzedDatasetArtifact;
}

function analyzedInput(): AnalyzedDatasetStoreInput {
  const artifact = analyzedArtifact();
  const { id, createdAt, ...rest } = artifact as unknown as Record<string, unknown>;
  void id;
  void createdAt;
  return { ...rest, nowIso: iso(T0) } as unknown as AnalyzedDatasetStoreInput;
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
    totalScanned: 3,
    matchedCount: 1,
    opportunities: [stock("AAPL", 110, 40, "BULLISH_MOMENTUM")],
    allStocks: [
      stock("AAPL", 110, 40, "BULLISH_MOMENTUM"),
      stock("MSFT", 210, -20, "BEARISH_MOMENTUM"),
      stock("NVDA", 300, 5, "NEUTRAL"),
    ],
    filterSummary: "momentum + range",
  } as unknown as ScreenerRunResult;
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

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function recordingJournal(): { journal: SupraDocJournal; calls: Array<{ name: string; meta?: unknown }> } {
  const calls: Array<{ name: string; meta?: unknown }> = [];
  return {
    calls,
    journal: {
      do: async (name, fn, meta) => {
        calls.push({ name, meta });
        return fn();
      },
    },
  };
}

function screenerRequest(
  formats: SupraDocGenerateRequest["formats"],
  overrides: Partial<SupraDocGenerateRequest> = {},
): SupraDocGenerateRequest {
  return {
    type: "screener",
    formats,
    analyzedArtifact: analyzedArtifact(),
    config: { finishedAtIso: FINISHED_AT },
    generationId: "gen-screener-1",
    userLogin: "tester",
    generateJob: def(),
    result: screenerResult(),
    ...overrides,
  };
}

describe("request refusal", () => {
  it("refuses an unknown report type by name with its code", async () => {
    await expect(
      generateReport({ ...screenerRequest(["pdf"]), type: "teaser" as never }),
    ).rejects.toMatchObject({ code: SUPRADOC_UNKNOWN_TYPE });
    await expect(
      generateReport({ ...screenerRequest(["pdf"]), type: "teaser" as never }),
    ).rejects.toThrow(/teaser/);
  });

  it("refuses an unknown format by name with its code", async () => {
    await expect(
      generateReport(screenerRequest(["pdf", "html" as never])),
    ).rejects.toMatchObject({ code: SUPRADOC_UNKNOWN_FORMAT });
    await expect(
      generateReport(screenerRequest(["pdf", "html" as never])),
    ).rejects.toThrow(/html/);
  });

  it("refuses an empty format list", async () => {
    await expect(generateReport(screenerRequest([]))).rejects.toThrow(/format/);
  });

  it("dedupes a repeated format, keeping first-seen order", async () => {
    const result = await generateReport(screenerRequest(["pdf", "json", "pdf"]));
    expect(result.outcomes.map((o) => o.format)).toEqual(["pdf", "json"]);
  });
});

describe("screener generation", () => {
  it("renders the bespoke PDF with key, file name, SHA-256 and %PDF bytes", async () => {
    const result = await generateReport(screenerRequest(["pdf"]));
    expect(result.outcomes).toHaveLength(1);
    const [pdf] = result.outcomes;
    expect(pdf.status).toBe("generated");
    expect(pdf.key).toBe("report:pdf:screener:gen-screener-1");
    expect(pdf.fileName).toMatch(/\.pdf$/);
    expect(pdf.contentType).toBe("application/pdf");
    expect(pdf.body).toBeInstanceOf(Uint8Array);
    expect(Array.from((pdf.body as Uint8Array).slice(0, 4))).toEqual([
      0x25, 0x50, 0x44, 0x46,
    ]);
    expect(pdf.sha256).toBe(await sha256Hex(pdf.body as Uint8Array));
  });

  it("renders the document-model formats from the analyzed artifact", async () => {
    const result = await generateReport(
      screenerRequest(["json", "markdown", "csv", "xlsx"]),
    );
    expect(result.outcomes.map((o) => o.status)).toEqual([
      "generated",
      "generated",
      "generated",
      "generated",
    ]);
    const byFormat = new Map(result.outcomes.map((o) => [o.format, o]));
    const json = JSON.parse(byFormat.get("json")!.body as string) as {
      title: string;
    };
    expect(json.title).toContain("Market screen");
    expect(byFormat.get("markdown")!.body as string).toContain("Market screen");
    expect(byFormat.get("csv")!.body as string).toContain("AAPL");
    expect(byFormat.get("xlsx")!.body).toBeInstanceOf(Uint8Array);
    for (const outcome of result.outcomes) {
      const body =
        typeof outcome.body === "string"
          ? new TextEncoder().encode(outcome.body)
          : (outcome.body as Uint8Array);
      expect(outcome.sha256).toBe(await sha256Hex(body));
    }
  });

  it("markdown renders canonically with no document model (#7800 advertised format; json is the stored form)", async () => {
    const result = await generateReport(
      screenerRequest(["json", "markdown"], {
        analyzedArtifact: { not: "an analyzed artifact" },
        generateJob: undefined,
      }),
    );
    const byFormat = new Map(result.outcomes.map((o) => [o.format, o]));
    // json is the stored form (the canonical payload envelope) — it
    // renders from title/summary/result with no document model.
    expect(byFormat.get("json")!.status).toBe("generated");
    expect(byFormat.get("markdown")!.status).toBe("generated");
    expect(byFormat.get("markdown")!.body as string).toContain("#");
  });
});

describe("per-format non-fatal outcomes", () => {
  it("a failed format never kills the run (research csv has no renderer yet)", async () => {
    const result = await generateReport({
      type: "research",
      formats: ["pdf", "csv"],
      analyzedArtifact: researchReport(),
      config: { finishedAtIso: FINISHED_AT },
      generationId: "gen-research-1",
      userLogin: "tester",
    });
    expect(result.outcomes).toHaveLength(2);
    const byFormat = new Map(result.outcomes.map((o) => [o.format, o]));
    expect(byFormat.get("pdf")!.status).toBe("generated");
    expect(byFormat.get("csv")!.status).toBe("failed");
    expect(byFormat.get("csv")!.error).toMatch(/csv/);
    expect(byFormat.get("csv")!.body).toBeUndefined();
  });

  it("a throwing format renderer becomes a failed outcome, not a thrown run", async () => {
    const throwing = createDefaultSupraDocRegistries();
    throwing.registerFormatRenderer("pdf", async () => {
      throw new Error("boom: the PDF renderer failed");
    });
    const result = await generateReport(screenerRequest(["pdf", "json"]), {
      registries: throwing,
    });
    const byFormat = new Map(result.outcomes.map((o) => [o.format, o]));
    expect(byFormat.get("pdf")!.status).toBe("failed");
    expect(byFormat.get("pdf")!.error).toContain("boom");
    expect(byFormat.get("json")!.status).toBe("generated");
  });
});

describe("OTEL span per render", () => {
  it("journals one span per requested format, including failed ones", async () => {
    const { journal, calls } = recordingJournal();
    await generateReport(
      {
        type: "research",
        formats: ["pdf", "csv"],
        analyzedArtifact: researchReport(),
        config: { finishedAtIso: FINISHED_AT },
        generationId: "gen-research-otel",
        userLogin: "tester",
      },
      { journal },
    );
    expect(calls.map((c) => c.name)).toEqual([
      "supradoc.render:research:pdf",
      "supradoc.render:research:csv",
    ]);
    for (const call of calls) {
      expect(call.meta).toMatchObject({ runId: "gen-research-otel" });
    }
  });

  it("renders without a journal (no second tracing path is built)", async () => {
    const result = await generateReport(screenerRequest(["json"]));
    expect(result.outcomes[0].status).toBe("generated");
  });
});

describe("chat and ux formats", () => {
  it("chat is id + summary + link, no dedicated renderer", async () => {
    const result = await generateReport(
      screenerRequest(["chat"], { canonicalReportId: "rep-123" }),
    );
    const [chat] = result.outcomes;
    expect(chat.status).toBe("generated");
    expect(chat.chat).toEqual({
      canonicalReportId: "rep-123",
      summary: expect.any(String),
      link: "/api/reports/rep-123",
    });
    expect(chat.body).toBeUndefined();
    expect((chat.chat!.summary as string).length).toBeGreaterThan(0);
  });

  it("chat fails by name without a canonical report id", async () => {
    const result = await generateReport(screenerRequest(["chat"]));
    expect(result.outcomes[0].status).toBe("failed");
    expect(result.outcomes[0].error).toMatch(/canonical report id/i);
  });

  it("ux verifies through the serve seam", async () => {
    const result = await generateReport(screenerRequest(["ux"], { canonicalReportId: "rep-123" }), {
      verifyServe: async () => ({ verified: true }),
    });
    expect(result.outcomes[0].status).toBe("generated");
    expect(result.outcomes[0].verified).toBe(true);
  });

  it("ux fails by name with no serve seam wired", async () => {
    const result = await generateReport(screenerRequest(["ux"]));
    expect(result.outcomes[0].status).toBe("failed");
    expect(result.outcomes[0].error).toMatch(/serve/i);
  });

  it("ux reports a failed verification as a failed outcome", async () => {
    const result = await generateReport(screenerRequest(["ux"], { canonicalReportId: "rep-missing" }), {
      verifyServe: async () => ({
        verified: false,
        reason: "Canonical report rep-missing not found",
      }),
    });
    expect(result.outcomes[0].status).toBe("failed");
    expect(result.outcomes[0].error).toContain("rep-missing");
  });
});

describe("goal-screen and discovery", () => {
  it("renders goal-screen pdf/csv/xlsx from the goal-screen generators", async () => {
    const result = await generateReport({
      type: "goal-screen",
      formats: ["pdf", "csv", "xlsx"],
      analyzedArtifact: goalScreenResult(),
      config: { finishedAtIso: FINISHED_AT },
      generationId: "gen-goal-1",
      userLogin: "tester",
    });
    expect(result.outcomes.map((o) => o.status)).toEqual([
      "generated",
      "generated",
      "generated",
    ]);
    const byFormat = new Map(result.outcomes.map((o) => [o.format, o]));
    expect(byFormat.get("csv")!.body as string).toContain("NVDA");
    expect(byFormat.get("pdf")!.fileName).toBe("goal-screen-income-bullish.pdf");
  });

  it("renders discovery pdf from the discovery generator", async () => {
    const result = await generateReport({
      type: "discovery",
      formats: ["pdf"],
      analyzedArtifact: discoveryInput(),
      config: { finishedAtIso: FINISHED_AT },
      generationId: "gen-disc-1",
      userLogin: "tester",
    });
    expect(result.outcomes[0].status).toBe("generated");
    expect(Array.from((result.outcomes[0].body as Uint8Array).slice(0, 4))).toEqual([
      0x25, 0x50, 0x44, 0x46,
    ]);
  });
});

describe("writer seam", () => {
  it("persists generated bytes under their keys and stores the canonical row", async () => {
    const puts: Array<{ key: string; bytes: Uint8Array }> = [];
    const stored: unknown[] = [];
    const result = await generateReport(screenerRequest(["pdf", "json"]));
    const written = await writeSupraDocReport(
      {
        putFormat: async (key, bytes) => {
          puts.push({ key, bytes });
        },
        storeReport: async (input) => {
          stored.push(input);
          return {
            reportId: "rep-1",
            created: true,
            fanout: { outcome: "stored_inline", code: "REPORT_FANOUT_STORED" },
          } as never;
        },
      },
      { request: screenerRequest(["pdf", "json"]), result },
    );
    expect(puts.map((p) => p.key)).toEqual([
      "report:pdf:screener:gen-screener-1",
      "report:json:screener:gen-screener-1",
    ]);
    expect(written.canonical?.reportId).toBe("rep-1");
    expect(stored).toHaveLength(1);
    const body = (stored[0] as { body: { formats: Array<{ format: string; sha256?: string }> } }).body;
    expect(body.formats.map((f) => f.format)).toEqual(["pdf", "json"]);
    expect(body.formats.every((f) => typeof f.sha256 === "string")).toBe(true);
  });

  it("keeps key with inline bytes when no blob store is wired (#7800)", async () => {
    const result = await generateReport(screenerRequest(["json"]));
    const written = await writeSupraDocReport(
      {
        storeReport: async () => null,
      },
      { request: screenerRequest(["json"]), result },
    );
    expect(written.canonical).toBeNull();
    expect(written.outcomes[0].key).toBe("report:json:screener:gen-screener-1");
    expect((written.outcomes[0] as { inlineBase64?: string }).inlineBase64).toBeTruthy();
    expect(written.outcomes[0].status).toBe("generated");
  });

  it("fails a requested format by name when no artifact key was minted (#7146)", async () => {
    const result = await generateReport(screenerRequest(["json"]));
    const keyless = {
      ...result,
      outcomes: result.outcomes.map((o) => ({ ...o, key: undefined })),
    };
    const written = await writeSupraDocReport(
      { storeReport: async () => null },
      { request: screenerRequest(["json"]), result: keyless },
    );
    expect(written.outcomes[0].key).toBeUndefined();
    expect(written.outcomes[0].status).toBe("failed");
    expect(written.outcomes[0].error).toMatch(/ARTIFACT_KEY_MISSING/);
  });

  it("a failing blob put fails only that format", async () => {
    const result = await generateReport(screenerRequest(["pdf", "json"]));
    const written = await writeSupraDocReport(
      {
        putFormat: async (key) => {
          if (key.includes(":pdf:")) throw new Error("R2 unavailable");
        },
        storeReport: async () => ({ reportId: "rep-1", created: true } as never),
      },
      { request: screenerRequest(["pdf", "json"]), result },
    );
    const byFormat = new Map(written.outcomes.map((o) => [o.format, o]));
    expect(byFormat.get("pdf")!.status).toBe("failed");
    expect(byFormat.get("json")!.status).toBe("generated");
  });
});

describe("fetch and serve seams", () => {
  it("fetch returns bytes + file name + SHA-256, and null for a missing key", async () => {
    const bytes = new TextEncoder().encode("pdf-bytes");
    const fetched = await fetchSupraDocArtifact(
      {
        getReport: async (key) =>
          key === "report:pdf:screener:gen-1"
            ? { bytes, fileName: "screener.pdf" }
            : null,
      },
      "report:pdf:screener:gen-1",
    );
    expect(fetched?.fileName).toBe("screener.pdf");
    expect(fetched?.sha256).toBe(await sha256Hex(bytes));
    expect(
      await fetchSupraDocArtifact(
        {
          getReport: async () => null,
        },
        "report:pdf:screener:nope",
      ),
    ).toBeNull();
  });

  it("serve verifies the row and every artifact hash, and names a tampered key", async () => {
    const result = await generateReport(screenerRequest(["pdf", "json"]));
    const good = await verifySupraDocServe(
      {
        findCanonicalReport: async (id) => (id === "rep-1" ? { id } : null),
        resolveArtifact: async (key) => {
          const outcome = result.outcomes.find((o) => o.key === key)!;
          return outcome.body as Uint8Array | string;
        },
      },
      { canonicalReportId: "rep-1", outcomes: result.outcomes },
    );
    expect(good.verified).toBe(true);

    const tampered = await verifySupraDocServe(
      {
        findCanonicalReport: async (id) => (id === "rep-1" ? { id } : null),
        resolveArtifact: async (key) => {
          if (key === "report:pdf:screener:gen-screener-1") {
            return new TextEncoder().encode("tampered");
          }
          const outcome = result.outcomes.find((o) => o.key === key)!;
          return outcome.body as Uint8Array | string;
        },
      },
      { canonicalReportId: "rep-1", outcomes: result.outcomes },
    );
    expect(tampered.verified).toBe(false);
    expect(tampered.reason).toContain("report:pdf:screener:gen-screener-1");
  });

  it("serve refuses when there is nothing to verify", async () => {
    const verdict = await verifySupraDocServe({}, {});
    expect(verdict.verified).toBe(false);
    expect(verdict.reason).toMatch(/Nothing to verify/);
  });
});

describe("generate.apply step", () => {
  async function seededStore() {
    const analyzedStore = new InMemoryAnalyzedDatasetStore();
    await analyzedStore.store(analyzedInput());
    return analyzedStore;
  }

  function stepDeps(analyzedStore: InMemoryAnalyzedDatasetStore): {
    deps: SupraDocGenerateStepDeps;
    generatedStore: InMemoryGeneratedDatasetStore;
  } {
    const registry = new GenerateJobRegistry();
    registry.register(def());
    const generatedStore = new InMemoryGeneratedDatasetStore();
    return {
      deps: {
        registry,
        analyzedStore,
        generatedStore,
        writer: {
          putFormat: async () => {},
          storeReport: async () => ({ reportId: "rep-1", created: true } as never),
        },
      },
      generatedStore,
    };
  }

  function ctx(overrides: Partial<JobStepContext> = {}): JobStepContext {
    return {
      jobId: JOB,
      runId: "step-run-1",
      nodePath: "",
      kind: "generate",
      stepIndex: 0,
      item: null,
      itemIndex: null,
      items: [],
      shardKey: null,
      params: { generateJobId: JOB, type: "screener", formats: ["json", "pdf"], userLogin: "tester" },
      input: null,
      now: iso(T0 + 60_000),
      trigger: "manual",
      runKind: "original",
      ...overrides,
    };
  }

  it("runs the engine then the writer and persists the generated artifact (generate-job output shape)", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    const { deps, generatedStore } = stepDeps(analyzedStore);
    registerSupraDocGenerateStep(registry, deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    // The hand-off carries the family run result (the route/door shape);
    // the bespoke PDF renders from it while the document formats render
    // from the persisted analyzed artifact.
    const { output, counts, refs } = await handler(
      ctx({ input: screenerResult() }),
    );
    const out = output as Record<string, unknown>;
    expect(out["generateJobId"]).toBe(JOB);
    expect(out["generateRunId"]).toBe("step-run-1");
    expect(out["status"]).toBe("completed");
    expect(out["reportId"]).toBe("rep-1");
    expect(out["artifactId"]).toBeTruthy();
    expect(out["reportsGenerated"]).toEqual(["screener-report"]);
    expect(out["formatsGenerated"]).toEqual(["json", "pdf"]);
    expect(out["canonical"]).toEqual({ "screener-report": "stored" });
    expect(out["payload"]).toBeTruthy();
    expect(counts).toMatchObject({
      requested: 2,
      received: 2,
      failed: 0,
      reportsGenerated: 1,
      formatsGenerated: 2,
    });
    expect(refs).toMatchObject({ reportId: "rep-1" });
    // The generated artifact is persisted: one report, two formats,
    // the pipeline run id, the analyzed lineage. The blob key carries
    // the generation id (the stored input artifact's id).
    const artifact = await generatedStore.latestUsable(JOB);
    expect(out["pdfKey"]).toBe(
      `report:pdf:screener:pipeline-generate:${JOB}:${artifact?.inputArtifactId}`,
    );
    expect(artifact?.run.runId).toBe("step-run-1");
    expect(artifact?.inputArtifactId).toBeTruthy();
    expect(artifact?.reports).toHaveLength(1);
    expect(artifact?.reports[0]?.formats.map((f) => f.format)).toEqual([
      "json",
      "pdf",
    ]);
    expect(artifact?.reports[0]?.canonical.status).toBe("stored");
  });

  it("renders the document formats when the hand-off carries no family result — the PDF renders from the document, the run still ships", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    const { deps, generatedStore } = stepDeps(analyzedStore);
    registerSupraDocGenerateStep(registry, deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    // The real market-chain hand-off is the analyze step's output
    // (ids + counts), not a family run result — no ScreenerRunResult
    // exists on this path, so the bespoke PDF has nothing to render
    // and the pdf format renders the document PDF instead (the pdf
    // dispatch, #7174 — the input shape selects the renderer up
    // front, not a fallback).
    const { output, counts } = await handler(
      ctx({
        input: {
          analyzeRunId: "analyze-1",
          artifactId: "analyzed-1",
          status: "completed",
        },
      }),
    );
    const out = output as Record<string, unknown>;
    expect(out["status"]).toBe("completed");
    expect(counts).toMatchObject({ requested: 2, received: 2, failed: 0 });
    const artifact = await generatedStore.latestUsable(JOB);
    expect(out["pdfKey"]).toBe(
      `report:pdf:screener:pipeline-generate:${JOB}:${artifact?.inputArtifactId}`,
    );
    expect(artifact?.reports[0]?.formats.map((f) => f.format)).toEqual([
      "json",
      "pdf",
    ]);
    expect(
      artifact?.reports[0]?.formats.every((f) => f.status === "generated"),
    ).toBe(true);
  });

  it("a type-only step with no family result and no document fails the bespoke PDF by name, the run still ships", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    registerSupraDocGenerateStep(registry, stepDeps(analyzedStore).deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    // No generate job (no document model) and no family run result:
    // the bespoke PDF has nothing to render, so the pdf outcome
    // fails by name while the json outcome still ships.
    const { output, counts } = await handler(
      ctx({
        params: { type: "screener", formats: ["json", "pdf"] },
        input: {
          analyzeRunId: "analyze-1",
          artifactId: "analyzed-1",
          status: "completed",
        },
      }),
    );
    const out = output as Record<string, unknown>;
    expect(out["status"]).toBe("completed");
    expect(counts).toMatchObject({ requested: 2, received: 1, failed: 1 });
    const formats = out["formats"] as Record<
      string,
      { status: string; error?: string }
    >;
    expect(formats["json"].status).toBe("generated");
    expect(formats["pdf"].status).toBe("failed");
    expect(formats["pdf"].error).toMatch(/family run result/i);
    expect(out["pdfKey"]).toBeUndefined();
  });

  it("refuses an unknown type by name", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    registerSupraDocGenerateStep(registry, stepDeps(analyzedStore).deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    await expect(
      handler(ctx({ params: { generateJobId: JOB, type: "teaser", formats: ["pdf"] } })),
    ).rejects.toThrow(/teaser/);
  });

  it("a generate-job step resolves its type from its report kinds through the recorded mapping", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    registerSupraDocGenerateStep(registry, stepDeps(analyzedStore).deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    // #7174: the kinds resolve the type (screener-report → screener);
    // no explicit params.type is needed — the mapping is the
    // contract, not a silent inference.
    const { output } = await handler(
      ctx({ params: { generateJobId: JOB, reports: ["screener-report"] } }),
    );
    const out = output as Record<string, unknown>;
    expect(out["generateJobId"]).toBe(JOB);
    expect(out["status"]).toBe("completed");
    expect(out["reportsGenerated"]).toEqual(["screener-report"]);
  });

  it("refuses a missing type (a step with no generate job and no type has nothing to resolve from)", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    registerSupraDocGenerateStep(registry, stepDeps(analyzedStore).deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    await expect(
      handler(ctx({ params: { formats: ["json"] } })),
    ).rejects.toThrow(/type/);
  });

  it("refuses an unknown generate job by name", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    registerSupraDocGenerateStep(registry, stepDeps(analyzedStore).deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    await expect(
      handler(ctx({ params: { generateJobId: "nope", type: "screener", formats: ["pdf"] } })),
    ).rejects.toThrow(/nope/);
  });

  it("fails the step when every requested format fails", async () => {
    const analyzedStore = await seededStore();
    const registry = new JobStepRegistry();
    registerSupraDocGenerateStep(registry, stepDeps(analyzedStore).deps);
    const handler = registry.resolve(GENERATE_APPLY_STEP);
    // The hand-off carries no ResearchReport (input defaults to
    // null), so the research tabular legs fail by name — csv and
    // xlsx both, and the step refuses naming the format. (Before
    // the workbook seam moved off the DO, research csv had no
    // renderer at all; now it renders through the one tabular
    // renderer, so the all-fail fixture is a hand-off that is not
    // a report, not a missing renderer.) The step is type-only
    // (no generate job) so its type comes from params.
    await expect(
      handler(
        ctx({
          params: { type: "research", formats: ["csv", "xlsx"] },
        }),
      ),
    ).rejects.toThrow(/csv/);
  });
});
