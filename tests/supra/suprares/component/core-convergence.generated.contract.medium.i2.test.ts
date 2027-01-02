// Generation: generated mirrored suite; retired equivalent manual test tests/suprares_core_convergence_8007.test.ts moved same PR (#8141, check (r)), titles/assertions preserved
/**
 * Issue #8007 — SupraRes core convergence pins.
 *
 * The screener doors' pure decisions and the strategy vocabulary
 * derivation moved into core/ (screenerRunSelection,
 * screenerArtifactPlan, strategyVocabulary). These tests pin the
 * behavior the doors shipped with before the move: login
 * precedence, limit normalization, run selection, latest-key
 * picking (including the job-pipeline rule and the owner-scoped
 * no-merge rule), task owner filtering, quota tenant resolution,
 * artifact keys and the strategy-report leg plan, the regenerated
 * PDF outcome, and the vocabulary derivation (retired-alias
 * filtering, research-name indexing).
 */
import { describe, expect, it } from "vitest";
import {
  SCREENER_DEFAULT_HISTORY_LIMIT,
  SCREENER_REPORT_SCAN_LIMIT,
  filterTasksForOwner,
  mergeSummariesForLatestKey,
  normalizeScreenerLimit,
  ownerCheckedTask,
  parseScreenerHistoryArgs,
  pickLatestArtifactKey,
  resolveQuotaTenantId,
  resolveLogin,
  selectScreenerResults,
  taskScanLimit,
  type RunSummaryLike,
} from "../../../../src/supra/suprares/core/screenerRunSelection";
import {
  SCREENER_LATEST_KEYS,
  artifactIdSuffix,
  optionsArtifactKey,
  pdfOutcomeFromGenerated,
  screenerGenerationId,
  screenerPdfArtifactKey,
  strategyArtifactKey,
  strategyReportLegPlan,
} from "../../../../src/supra/suprares/core/screenerArtifactPlan";
import {
  allResearchStructureNamesOf,
  buildOptionsStrategyVocabulary,
  catalogIdsForResearchStructureIn,
  indexVocabularyById,
  indexVocabularyByResearchName,
  researchStructureForCatalogIdIn,
  vocabularyEntryById,
  vocabularyEntryByResearchName,
  type StrategyDefinitionFileLike,
} from "../../../../src/supra/suprares/core/strategyVocabulary";
import type { ScreenerRunResult } from "../../../../src/supra/suprares/ports/screenerPorts";

describe("resolveLogin (#8007)", () => {
  it("prefers the per-call override over bound and service logins", () => {
    expect(resolveLogin("carol", "bob", () => "svc")).toBe("carol");
  });

  it("falls back to the bound login, then the service login", () => {
    expect(resolveLogin(undefined, "bob", () => "svc")).toBe("bob");
    expect(resolveLogin(null, undefined, () => "svc")).toBe("svc");
    expect(resolveLogin(undefined, undefined, () => null)).toBeNull();
  });

  it("resolves the service login lazily", () => {
    let calls = 0;
    const service = () => {
      calls += 1;
      return "svc";
    };
    expect(resolveLogin("carol", "bob", service)).toBe("carol");
    expect(calls).toBe(0);
    expect(resolveLogin(undefined, undefined, service)).toBe("svc");
    expect(calls).toBe(1);
  });
});

describe("normalizeScreenerLimit / parseScreenerHistoryArgs (#8007)", () => {
  it("defaults absent, zero, and NaN limits", () => {
    expect(normalizeScreenerLimit(undefined)).toBe(SCREENER_DEFAULT_HISTORY_LIMIT);
    expect(normalizeScreenerLimit(0)).toBe(SCREENER_DEFAULT_HISTORY_LIMIT);
    expect(normalizeScreenerLimit(Number.NaN)).toBe(SCREENER_DEFAULT_HISTORY_LIMIT);
  });

  it("floors fractions and clamps to at least 1", () => {
    expect(normalizeScreenerLimit(2.7)).toBe(2);
    expect(normalizeScreenerLimit(-3)).toBe(1);
    expect(normalizeScreenerLimit(500)).toBe(500);
  });

  it("parses the (userLoginOrLimit, limitArg) shape", () => {
    expect(parseScreenerHistoryArgs("alice", 5)).toEqual({
      loginOverride: "alice",
      limit: 5,
    });
    expect(parseScreenerHistoryArgs(7)).toEqual({
      loginOverride: undefined,
      limit: 7,
    });
    expect(parseScreenerHistoryArgs(null, undefined)).toEqual({
      loginOverride: undefined,
      limit: SCREENER_DEFAULT_HISTORY_LIMIT,
    });
    expect(parseScreenerHistoryArgs()).toEqual({
      loginOverride: undefined,
      limit: SCREENER_DEFAULT_HISTORY_LIMIT,
    });
  });
});

describe("selectScreenerResults (#8007)", () => {
  const result = (ts: string) =>
    ({ timestamp: ts }) as unknown as ScreenerRunResult;
  const rows = [
    { hit: { id: "1" }, body: "screener-a" },
    { hit: { id: "2" }, body: "options-b" },
    { hit: { id: "3" }, body: "screener-broken" },
    { hit: { id: "4" }, body: "screener-b" },
    { hit: { id: "5" }, body: "screener-c" },
  ];
  const kindOf = (row: { body: string }) =>
    row.body.startsWith("screener") ? "screener" : "options_scanner";
  const parse = (body: string) =>
    body === "screener-broken" ? null : result(body);

  it("keeps only screener rows that parse, newest first", () => {
    expect(selectScreenerResults(rows, 10, kindOf, parse)).toEqual([
      result("screener-a"),
      result("screener-b"),
      result("screener-c"),
    ]);
  });

  it("stops at the limit", () => {
    expect(selectScreenerResults(rows, 2, kindOf, parse)).toEqual([
      result("screener-a"),
      result("screener-b"),
    ]);
  });
});

describe("latest artifact key selection (#8007)", () => {
  const row = (overrides: Partial<RunSummaryLike>): RunSummaryLike => ({
    kind: "screener",
    source: "screener",
    pdfKey: null,
    xlsxKey: null,
    csvKey: null,
    ...overrides,
  });

  it("picks the first row of the kind carrying the key", () => {
    const rows = [
      row({ pdfKey: null }),
      row({ kind: "options_scanner", pdfKey: "options:pdf:x" }),
      row({ pdfKey: "screener:pdf:y" }),
    ];
    expect(pickLatestArtifactKey(rows, "screener", "pdfKey")).toBe("screener:pdf:y");
    expect(pickLatestArtifactKey(rows, "options_scanner", "pdfKey")).toBe("options:pdf:x");
    expect(pickLatestArtifactKey(rows, "screener", "csvKey")).toBeNull();
  });

  it("lets a job-pipeline row answer a screener-kind read", () => {
    const rows = [row({ kind: "report", source: "job-pipeline", xlsxKey: "screener:xlsx:j" })];
    expect(pickLatestArtifactKey(rows, "screener", "xlsxKey")).toBe("screener:xlsx:j");
    expect(pickLatestArtifactKey(rows, "options_scanner", "xlsxKey")).toBeNull();
  });

  it("never merges job rows into an owner-scoped read", () => {
    const canonical = [row({ pdfKey: "screener:pdf:mine" })];
    const jobs = [row({ pdfKey: "screener:pdf:theirs" })];
    const merge = (lists: RunSummaryLike[][]) => lists.flat();
    expect(
      mergeSummariesForLatestKey(canonical, jobs, "alice", merge, SCREENER_REPORT_SCAN_LIMIT),
    ).toEqual(canonical);
    expect(
      mergeSummariesForLatestKey(canonical, jobs, undefined, merge, SCREENER_REPORT_SCAN_LIMIT),
    ).toEqual([...canonical, ...jobs]);
  });
});

describe("task owner filtering (#8007)", () => {
  const tasks = [
    { id: "t1", userLogin: "alice" },
    { id: "t2", userLogin: "bob" },
    { id: "t3", userLogin: "alice" },
  ];

  it("filters to the owner and caps", () => {
    expect(filterTasksForOwner(tasks, "alice", 10).map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(filterTasksForOwner(tasks, "alice", 1).map((t) => t.id)).toEqual(["t1"]);
    expect(filterTasksForOwner(tasks, "carol", 10)).toEqual([]);
  });

  it("scans at least the report scan limit", () => {
    expect(taskScanLimit(5)).toBe(SCREENER_REPORT_SCAN_LIMIT);
    expect(taskScanLimit(500)).toBe(500);
  });

  it("owner-checks a single task", () => {
    expect(ownerCheckedTask(tasks[0], "alice")).toBe(tasks[0]);
    expect(ownerCheckedTask(tasks[0], "bob")).toBeNull();
    expect(ownerCheckedTask(null, "alice")).toBeNull();
  });
});

describe("resolveQuotaTenantId (#8007)", () => {
  const base = {
    hasPlatformContext: false,
    contextTenantId: "tenant-ctx",
    login: "alice",
  };

  it("prefers an explicit tenant", () => {
    expect(resolveQuotaTenantId({ ...base, inputTenantId: "t1" })).toBe("t1");
  });

  it("bills the context tenant when a tenant or context is bound", () => {
    expect(resolveQuotaTenantId({ ...base, depsTenantId: "t2" })).toBe("tenant-ctx");
    expect(resolveQuotaTenantId({ ...base, hasPlatformContext: true })).toBe("tenant-ctx");
  });

  it("falls back to the login as its own tenant", () => {
    expect(resolveQuotaTenantId(base)).toBe("alice");
    expect(resolveQuotaTenantId({ ...base, depsTenantId: "" })).toBe("alice");
  });
});

describe("artifact plan (#8007)", () => {
  it("mints the shipped key families", () => {
    expect(artifactIdSuffix("12345678-9abc-def0")).toBe("12345678");
    expect(optionsArtifactKey("xlsx", "abcd1234")).toBe("options:xlsx:abcd1234");
    expect(optionsArtifactKey("csv", "abcd1234")).toBe("options:csv:abcd1234");
    expect(strategyArtifactKey("pdf", "abcd1234")).toBe("options:pdf:strategy:abcd1234");
    expect(screenerPdfArtifactKey("abcd1234")).toBe("screener:pdf:abcd1234");
    expect(screenerGenerationId("2026-12-20T00:00:00.000Z")).toBe(
      "screener:2026-12-20T00:00:00.000Z",
    );
    expect(SCREENER_LATEST_KEYS.screenerPdf).toBe("screener:latest.pdf");
    expect(SCREENER_LATEST_KEYS.optionsCsv).toBe("options:latest.csv");
  });

  it("plans the strategy report's three legs", () => {
    const legs = strategyReportLegPlan("abcd1234");
    expect(legs.map((l) => l.format)).toEqual(["pdf", "xlsx", "csv"]);
    expect(legs[0]).toEqual({
      format: "pdf",
      key: "options:pdf:strategy:abcd1234",
      contentType: "application/pdf",
      errorCode: null,
      title: "Strategy report (PDF)",
    });
    expect(legs[1].errorCode).toBe("FAILURE_REPORT_XLSX_GENERATION");
    expect(legs[2].errorCode).toBe("FAILURE_REPORT_CSV_GENERATION");
    expect(legs[2].title).toBe("Strategy report (CSV)");
  });

  it("shapes the regenerated PDF outcome", () => {
    expect(
      pdfOutcomeFromGenerated([
        { format: "xlsx", status: "generated", body: new Uint8Array([1]) },
        { format: "pdf", status: "generated", body: "PDF", fileName: "r.pdf" },
      ]),
    ).toEqual({
      ok: true,
      bytes: new TextEncoder().encode("PDF"),
      fileName: "r.pdf",
    });
    expect(
      pdfOutcomeFromGenerated([
        { format: "pdf", status: "generated", body: new Uint8Array([2, 3]) },
      ]),
    ).toEqual({
      ok: true,
      bytes: new Uint8Array([2, 3]),
      fileName: "screener-report.pdf",
    });
    expect(
      pdfOutcomeFromGenerated([{ format: "pdf", status: "failed", error: "boom" }]),
    ).toEqual({ ok: false, error: "boom" });
    expect(pdfOutcomeFromGenerated([])).toEqual({ ok: false, error: undefined });
  });
});

describe("strategy vocabulary derivation (#8007)", () => {
  const files: StrategyDefinitionFileLike[] = [
    {
      id: "cash_secured_put",
      name: "Cash Secured Put",
      definition: {
        details: {
          theses: ["bullish"],
          category: "income",
          aliases: ["CSP", "Short Put"],
          researchNames: ["cash secured put"],
          researchOutlooks: ["bullish"],
          researchOrder: 3,
          researchGate: null,
          legs: [{ action: "sell", type: "put" }],
        },
      },
    },
    {
      id: "leaps_call",
      name: "LEAPS Call",
      definition: {
        details: {
          theses: ["bullish", "large_move"],
          category: "directional",
          aliases: ["Long Call", "LEAPS"],
          researchNames: ["leaps call", "long-dated call"],
          researchOutlooks: ["bullish"],
          researchOrder: 1,
          legs: [{ action: "buy", type: "call" }, "junk"],
        },
      },
    },
    {
      id: "no_research",
      name: "No Research",
      definition: { details: { researchNames: [] } },
    },
  ];

  it("derives entries, dropping retired aliases and research-less files", () => {
    const vocab = buildOptionsStrategyVocabulary(files);
    expect(vocab.map((e) => e.id)).toEqual(["cash_secured_put", "leaps_call"]);
    expect(vocab[0].aliases).toEqual(["CSP"]);
    expect(vocab[1].aliases).toEqual(["LEAPS"]);
    expect(vocab[0].label).toBe("Cash Secured Put");
    expect(vocab[0].specs).toEqual([{ action: "sell", type: "put" }]);
    expect(vocab[1].specs).toEqual([{ action: "buy", type: "call" }, {}]);
    expect(vocab[1].researchGate).toBeNull();
    expect(vocab[1].researchOrder).toBe(1);
  });

  it("indexes and looks up by id and research name", () => {
    const vocab = buildOptionsStrategyVocabulary(files);
    const byId = indexVocabularyById(vocab);
    const byName = indexVocabularyByResearchName(vocab);
    expect(vocabularyEntryById(byId, "leaps_call")?.label).toBe("LEAPS Call");
    expect(vocabularyEntryById(byId, "missing")).toBeUndefined();
    expect(vocabularyEntryByResearchName(byName, "long-dated call")?.id).toBe("leaps_call");
    expect(catalogIdsForResearchStructureIn(byName, "cash secured put")).toEqual([
      "cash_secured_put",
    ]);
    expect(catalogIdsForResearchStructureIn(byName, "unknown")).toEqual([]);
    expect(researchStructureForCatalogIdIn(byId, "leaps_call")).toBe("leaps call");
    expect(researchStructureForCatalogIdIn(byId, "missing")).toBeNull();
    expect(allResearchStructureNamesOf(vocab)).toEqual([
      "cash secured put",
      "leaps call",
      "long-dated call",
    ]);
  });
});
