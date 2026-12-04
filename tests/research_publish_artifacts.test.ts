/**
 * SupraDoc #7152: the research publish leg consumes the generate
 * stage's output — it no longer generates.
 *
 * The old generateAndStoreResearchReport (PDF via generateReportStage,
 * workbook/CSV via the ResearchAgent seam, row via
 * storeReportAtGeneration) was removed; the generate.apply stage body
 * owns generation + the canonical row, and runResearchAndPublish
 * consumes its publication. The canonical-row pins moved to
 * tests/supradoc_ooda_generate.test.ts.
 *
 * Pins (consumer contract):
 *  - a passed publication is consumed as-is: no second document, no
 *    second row;
 *  - a raw generate.apply step output maps into the publication shape
 *    (formats matrix + per-format keys);
 *  - a refused stage surfaces loudly on the generate stage, and the
 *    canonical row is still written by the stage before its throw
 *    (the leg cannot name its id on total failure — a known gap).
 *
 * Known gap (coordinator decision needed): the stage-written row
 * carries source "research" (the SupraDoc type), where the old leg
 * wrote "options_research" — the read side routes research downloads
 * and summaries on source === "options_research"
 * (scheduledReports.ts, runSummaries.ts, runDetails.ts). The writer
 * (writer.ts, not this slice's file) or the read side must reconcile
 * the label before the swap lands.
 */
import { describe, expect, it } from "vitest";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { listScheduledReports } from "../src/services/scheduledReports";
import { runResearchAndPublish } from "../src/agents/orchestrator/researchPublish";

function report() {
  return {
    runId: "run-1",
    generationId: "research:manual:2026-10-28T19:00:00.000Z",
    trigger: "manual",
    userLogin: "tester",
    createdAt: "2026-10-28T19:00:00.000Z",
    rulesVersion: "v1",
    configSnapshot: {},
    regime: { regime: "risk_on", notes: [] },
    summary: "1 qualified idea.",
    ideas: [],
    watchlist: [],
    rejected: [],
    stats: { universeSize: 1, qualified: 0 },
    oodaTrace: [],
    stageTrace: [],
  } as any;
}

// #6101 step 8: the research publish seam stores through the D1
// canonical seam via ctx.env, so the context binds a fresh
// MockD1Database (the DO mas_reports table is frozen).
function depsFor(sql: MockSqlStorage) {
  const mock = new MockD1Database();
  const env = { AGENT_DB: mock as unknown as never };
  return {
    env,
    ensureTables: () => sql as any,
    getOrm: () => ({}) as any,
    getResearchAgent: () => ({}) as any,
  } as any;
}

describe("runResearchAndPublish generate stage consumes the stage's publication (#7152)", () => {
  it("consumes a passed publication as-is: no second document, no second row", async () => {
    const sql = new MockSqlStorage();
    const deps = depsFor(sql);
    const publication = {
      reportId: "rep-1",
      created: true,
      artifacts: {
        pdfStatus: "generated" as const,
        pdfKey: "report:pdf:research:abc12345",
        xlsxStatus: "generated" as const,
        xlsxKey: "report:xlsx:research:abc12345",
        csvStatus: "generated" as const,
        csvKey: "report:csv:research:abc12345",
      },
    };

    const result = await runResearchAndPublish(undefined, undefined, deps, 0, "manual", "tester", {
      stage: "generate",
      report: report(),
      publication,
    });

    expect(result).toMatchObject({
      success: true,
      reportId: "rep-1",
      created: true,
      artifacts: publication.artifacts,
    });
    expect(result.report).toEqual(report());
    // The leg consumed the stage's output — it wrote nothing itself.
    expect(await listScheduledReports(deps.env, { userLogin: "tester" })).toHaveLength(0);
  });

  it("maps a raw generate.apply step output into the publication", async () => {
    const sql = new MockSqlStorage();
    const deps = depsFor(sql);

    const result = await runResearchAndPublish(undefined, undefined, deps, 0, "manual", "tester", {
      stage: "generate",
      report: report(),
      publication: {
        reportId: "rep-2",
        created: false,
        formats: {
          pdf: { status: "generated" },
          xlsx: { status: "generated" },
          csv: { status: "failed", error: "csv renderer refused" },
        },
        pdfKey: "report:pdf:research:def",
        xlsxKey: "report:xlsx:research:def",
      } as any,
    });

    expect(result).toMatchObject({
      success: true,
      reportId: "rep-2",
      created: false,
      artifacts: {
        pdfStatus: "generated",
        pdfKey: "report:pdf:research:def",
        xlsxStatus: "generated",
        xlsxKey: "report:xlsx:research:def",
        csvStatus: "failed",
        csvError: "csv renderer refused",
      },
    });
  });

  it("a refused stage surfaces loudly, and the canonical row is still written", async () => {
    const sql = new MockSqlStorage();
    // Every blob put throws (an R2 outage): each format fails, the
    // row still stores carrying the failures, and the stage refuses
    // outright — the generate stage's job is generation, so its
    // failure surfaces instead of returning failed artifacts.
    const mock = new MockD1Database();
    const deps = {
      env: {
        AGENT_DB: mock as unknown as never,
        REPORTS_BUCKET: {
          put: async () => {
            throw new Error("r2 down");
          },
          get: async () => null,
        },
      },
      ensureTables: () => sql as any,
      getOrm: () => ({}) as any,
      getResearchAgent: () => ({}) as any,
    } as any;

    await expect(
      runResearchAndPublish(undefined, undefined, deps, 0, "manual", "tester", {
        stage: "generate",
        report: report(),
      }),
    ).rejects.toThrow(/SUPRADOC_GENERATE_FAILED/);

    // The stage wrote the canonical row before refusing — the run
    // is never lost because its documents were. (The leg cannot
    // name the row's id on total failure.)
    const rows = await listScheduledReports(deps.env, { userLogin: "tester" });
    expect(rows).toHaveLength(1);
    const body = JSON.parse(String(rows[0].body));
    expect(body.formats).toMatchObject([
      { format: "pdf", status: "failed" },
      { format: "xlsx", status: "failed" },
      { format: "csv", status: "failed" },
    ]);
  });
});
