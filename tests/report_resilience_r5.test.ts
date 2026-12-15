/**
 * Issue #1278 (#1173 R5): PDF resilience + provenance integrity +
 * regeneration.
 *
 * A. runReportPipeline retries PDF generation under the R1 pipeline
 *    policy (retry.report) — a null asset from generatePdfAsset (its
 *    failure contract: it never throws) counts as a failed attempt —
 *    and the recorded pdfError carries the FAILURE_REPORT_PDF_GENERATION catalog code.
 * B. The stock screener PDF's provenance lines are built from the
 *    run's actual provider (no more hardcoded "E*TRADE live snapshots"
 *    on Yahoo runs), and partial technicals coverage is stated in the
 *    methodology so blank MACD/Gap columns are explained.
 * C. regenerateLatestReport re-renders the latest run's PDF — the
 *    #1123-deferred regeneration path. #5828: the ScreenerAgent DO
 *    (and its LATEST/HISTORY storage) is deleted; the live home is
 *    the SupraRes doors (createScreenerDoors): the latest run is
 *    read from the D1 canonical records, re-rendered through the
 *    SupraDoc engine, stored through the writer door (latest
 *    pointer included), and the canonical row's pdf fields refresh
 *    in place when AGENT_DB is bound.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

/* ------------------------------------------------------------------ */
/* Mocks                                                               */
/* ------------------------------------------------------------------ */

const hoisted = vi.hoisted(() => ({
  engineCalls: [] as any[],
  engineResult: null as any,
}));

// The doors regenerate through the SupraDoc engine; mock it so the
// success/failure outcomes are controlled exactly as the old
// pipeline mock controlled them.
vi.mock("../src/supra/supradoc/core/engine", () => ({
  generateReport: vi.fn(async (request: any) => {
    hoisted.engineCalls.push(request);
    return hoisted.engineResult;
  }),
}));

import { screenerProvenanceLines } from "../src/trading/screenerReportPdf";
import { createScreenerDoors } from "../src/supra/suprares/doors/screenerDoors";
import type { ScheduledReportHit } from "../src/services/scheduledReports";

/* Part A (pipeline retry) lives in tests/report_pipeline_retry_r5.test.ts:
 * it needs the REAL pipeline module, which this file does not use. */

describe("B. screener PDF provenance lines (#1278)", () => {
  it("E*TRADE runs keep the live-snapshot provenance", () => {
    const lines = screenerProvenanceLines({ provider: "etrade" } as any);
    expect(lines.quotesLine).toContain("E*TRADE live snapshots");
    expect(lines.methodologyQuotes).toContain("E*TRADE live snapshots (primary)");
    expect(lines.methodologyQuotes).toContain("No fallback data substituted");
    expect(lines.technicalsNote).toBeUndefined();
  });

  it("Yahoo runs name Yahoo as the quote source — no E*TRADE claim, no 'no fallback' claim", () => {
    const lines = screenerProvenanceLines({ provider: "yahoo" } as any);
    expect(lines.quotesLine).toContain("Yahoo Finance quotes (delayed)");
    expect(lines.quotesLine).not.toContain("E*TRADE");
    expect(lines.methodologyQuotes).toContain("Yahoo Finance");
    expect(lines.methodologyQuotes).not.toContain("E*TRADE live");
    expect(lines.methodologyQuotes).not.toContain("No fallback data substituted");
  });

  it("partial technicals coverage is stated with counts; full coverage adds no note", () => {
    const partial = screenerProvenanceLines({
      provider: "yahoo",
      technicalsCoverage: { symbols: 98, withMacd: 25, withGap: 25 },
    } as any);
    expect(partial.technicalsNote).toContain("25 of 98");
    const full = screenerProvenanceLines({
      provider: "etrade",
      technicalsCoverage: { symbols: 98, withMacd: 98, withGap: 98 },
    } as any);
    expect(full.technicalsNote).toBeUndefined();
  });

  it("a missing provider defaults to the E*TRADE wording (legacy stored runs)", () => {
    const lines = screenerProvenanceLines({} as any);
    expect(lines.quotesLine).toContain("E*TRADE live snapshots");
  });
});

/* ------------------------------------------------------------------ */
/* C. Regeneration (#5828: SupraRes doors over D1 canonical records)  */
/* ------------------------------------------------------------------ */

const FAILED_RUN = {
  timestamp: "2026-10-23T13:05:29.000Z",
  trigger: "manual",
  provider: "yahoo",
  universe: "nasdaq100",
  sector: "ALL",
  success: true,
  totalScanned: 25,
  matchedCount: 25,
  opportunities: [],
  allStocks: [],
  discoveryMessage: "",
  pdfStatus: "failed",
  pdfError: "render blew up",
};

/** The D1 canonical record for the stored latest run (owner-scoped). */
function latestHit(userLogin = "test-owner"): ScheduledReportHit {
  return {
    id: "r1",
    runId: `screener:${FAILED_RUN.timestamp}`,
    title: "Market screen",
    source: "screener",
    summary: "summary",
    body: JSON.stringify(FAILED_RUN),
    createdAt: FAILED_RUN.timestamp,
    generationId: `screener:${FAILED_RUN.timestamp}`,
    userLogin,
    bodyR2Key: null,
    fanoutOutcome: null,
  };
}

function makeDoors(hits: ScheduledReportHit[]) {
  const listCalls: Array<{ userLogin?: string; limit: number }> = [];
  const puts: Array<{
    key: string;
    fileName: string;
    bytes: Uint8Array;
    contentType: string;
    latestKey?: string;
  }> = [];
  const doors = createScreenerDoors(
    {},
    {
      // Issue #1185: regeneration runs under the recorded owner —
      // the bound login, never a default identity.
      userLogin: "test-owner",
      listReports: async (opts) => {
        listCalls.push(opts);
        return hits.filter((h) => !opts.userLogin || h.userLogin === opts.userLogin);
      },
      putArtifact: async (input) => {
        puts.push(input);
        return { key: input.key, fileName: input.fileName, sha256: "0".repeat(64) };
      },
    },
  );
  return { doors, listCalls, puts };
}

describe("C. doors.regenerateLatestReport (#1278, #5828)", () => {
  beforeEach(() => {
    hoisted.engineCalls.length = 0;
    hoisted.engineResult = {
      generationId: `screener:${FAILED_RUN.timestamp}`,
      type: "screener",
      outcomes: [
        {
          format: "pdf",
          status: "generated",
          body: new Uint8Array([1, 2, 3]),
          fileName: "market-screen.pdf",
        },
      ],
    };
  });

  it("regenerates the stored latest run's PDF and stores it with the latest pointer", async () => {
    const { doors, listCalls, puts } = makeDoors([latestHit()]);

    const out = await doors.regenerateLatestReport();
    expect(out.pdfStatus).toBe("generated");
    expect(out.pdfKey).toMatch(/^screener:pdf:/);
    expect(out.timestamp).toBe(FAILED_RUN.timestamp);
    // The latest run was read owner-scoped from the canonical records.
    expect(listCalls).toHaveLength(1);
    expect(listCalls[0]?.userLogin).toBe("test-owner");
    // The engine re-rendered that run (not a re-screen).
    expect(hoisted.engineCalls).toHaveLength(1);
    expect(hoisted.engineCalls[0].type).toBe("screener");
    expect(hoisted.engineCalls[0].formats).toEqual(["pdf"]);
    expect(hoisted.engineCalls[0].result.timestamp).toBe(FAILED_RUN.timestamp);
    expect(hoisted.engineCalls[0].userLogin).toBe("test-owner");
    // Stored under the screener pdf family + latest pointer — the
    // DO LATEST/HISTORY write-back is gone with the DO (#5828);
    // the canonical row refresh rides AGENT_DB (unbound here).
    expect(puts).toHaveLength(1);
    expect(puts[0]?.key).toBe(out.pdfKey);
    expect(puts[0]?.latestKey).toBe("screener:latest.pdf");
    expect(puts[0]?.contentType).toBe("application/pdf");
    expect(puts[0]?.bytes).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("reports the engine's failure and stores nothing when regeneration still fails", async () => {
    hoisted.engineResult = {
      generationId: `screener:${FAILED_RUN.timestamp}`,
      type: "screener",
      outcomes: [
        {
          format: "pdf",
          status: "failed",
          error: "[FAILURE_REPORT_PDF_GENERATION] The PDF report could not be generated. — still broken",
        },
      ],
    };
    const { doors, puts } = makeDoors([latestHit()]);

    const out = await doors.regenerateLatestReport();
    expect(out.pdfStatus).toBe("failed");
    expect(out.pdfError).toContain("FAILURE_REPORT_PDF_GENERATION");
    expect(out.pdfError).toContain("still broken");
    expect(out.timestamp).toBe(FAILED_RUN.timestamp);
    expect(puts).toHaveLength(0);
  });

  it("a store failure is reported as a failed regeneration, never claimed generated", async () => {
    const doors = createScreenerDoors(
      {},
      {
        userLogin: "test-owner",
        listReports: async () => [latestHit()],
        putArtifact: async () => {
          throw new Error("SUPRADOC_NOT_CONFIGURED: REPORTS_BUCKET is not bound");
        },
      },
    );
    const out = await doors.regenerateLatestReport();
    expect(out.pdfStatus).toBe("failed");
    expect(out.pdfError).toContain("REPORTS_BUCKET");
    expect(out.pdfKey).toBeUndefined();
  });

  it("with no stored run, reports a coded failure and never calls the engine", async () => {
    const { doors, puts } = makeDoors([]);
    const out = await doors.regenerateLatestReport();
    expect(out.pdfStatus).toBe("failed");
    expect(out.pdfError).toContain("FAILURE_REPORT_ARTIFACT_MISSING");
    expect(hoisted.engineCalls).toHaveLength(0);
    expect(puts).toHaveLength(0);
  });

  it("another owner's run is never regenerated under the bound login", async () => {
    const { doors } = makeDoors([latestHit("someone-else")]);
    const out = await doors.regenerateLatestReport();
    expect(out.pdfStatus).toBe("failed");
    expect(out.pdfError).toContain("FAILURE_REPORT_ARTIFACT_MISSING");
    expect(hoisted.engineCalls).toHaveLength(0);
  });
});
