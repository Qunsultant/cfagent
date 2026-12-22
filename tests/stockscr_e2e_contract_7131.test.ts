// @vitest-environment node
/**
 * Issue #7131 / #7146 — screener end-to-end contract pin.
 *
 * The sole-goal user path, proven at the deterministic seams a user
 * exercises, mocked providers only (no network, no Durable Objects):
 *
 *   feed job definition resolves via the catalogue
 *     → screen dispatch identity is the seeded stable definition
 *     → latest/history collates the parent run with child
 *       opportunities merged (shards are not runs)
 *     → report artifacts are honest: "generated" only with a
 *       stored key; a requested-but-unstored format never reads
 *       as generated.
 *
 * What already existed on main (not duplicated here):
 *   - tests/job_definition_seeds_7146.test.ts — seed completeness.
 *   - tests/screen_dispatch_stable_job_7146.test.ts — dispatch flow.
 *   - tests/stockscr_7146_pins.test.ts / stockscr_runtime_invariants_7131
 *     — static file-content pins.
 *   - tests/stock_report_artifacts_2911.test.ts — generator + status
 *     vocabulary in isolation.
 * The missing leg was the chained contract: the same run identity
 * and artifact keys surviving feed → dispatch → collation → report
 * status, behaviorally. That chain is this file.
 *
 * Legs marked `it.fails` are genuinely broken on main today and are
 * fixed by the separate #7146 slice (PR #7923, merge-held): a
 * recorded "generated" status with no stored key still surfaces as
 * generated. The assertion is the contract; when #7923 lands these
 * flip to `it` unchanged — never weaken them to green.
 */
import { describe, expect, it } from "vitest";
import { FEED_PIPELINE_CATALOG, resolveFeedJob } from "@supra/tap";
import { jobDefinitionSeedJobIds } from "../src/supra/supraflo/core/catalogueDefinitions";
import { collateScreenerRuns } from "../src/supra/suprares/core/screenerCollation";
import { resolveStockReportFormatStatus } from "../src/supra/supradoc/core/stockReportFormatStatus";
import type { CanonicalReportRow } from "../src/data/auditReportPorts";

const PARENT_AT = Date.parse("2026-12-20T14:00:00.000Z");
const CHILD_AT = PARENT_AT - 60_000;

function row(reportId: string, createdAtMs: number, body: string): CanonicalReportRow {
  return {
    tenantId: "tenant-contract",
    workspaceId: "workspace-contract",
    reportId,
    runId: reportId,
    generationId: null,
    title: "Market screen — NASDAQ100",
    source: "screener",
    summary: "",
    body,
    createdAtMs,
    updatedAtMs: createdAtMs,
    version: 1,
    provenanceWriter: "contract-test",
    provenanceSourceDo: "",
    provenanceSourceVersion: "1",
  } as CanonicalReportRow;
}

const childBody = (symbol: string) =>
  JSON.stringify({
    timestamp: new Date(CHILD_AT).toISOString(),
    universe: "NASDAQ100",
    sector: "ALL",
    success: true,
    totalScanned: 50,
    matchedCount: 1,
    opportunities: [
      {
        symbol,
        companyName: `${symbol} Inc`,
        signal: "momentum",
        momentumScore: 0.9,
        lastPrice: 100,
        changePercent: 2.5,
      },
    ],
  });

const parentBody = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    parentJobId: "screener:manual:NASDAQ100:2026-12-20T14:00:00.000Z",
    childReportIds: ["child-a", "child-b"],
    universe: "NASDAQ100",
    totalScanned: 100,
    opportunityCount: 2,
    success: true,
    trigger: "manual",
    ...extra,
  });

/** Child lookup the collation calls: shard bodies by report id. */
async function childOpportunities(body: string) {
  const { childReportIds } = JSON.parse(body) as { childReportIds: string[] };
  const bodies: Record<string, string> = {
    "child-a": childBody("AAA"),
    "child-b": childBody("BBB"),
  };
  return childReportIds.flatMap((id) => {
    const parsed = JSON.parse(bodies[id] ?? "{}") as {
      opportunities?: Array<Record<string, unknown>>;
    };
    return (parsed.opportunities ?? []) as never[];
  });
}

describe("screener end-to-end contract (#7131/#7146)", () => {
  it("leg 1 — feed job definition resolves via the catalogue and is seeded", () => {
    const quotes = FEED_PIPELINE_CATALOG.filter((e) => e.dataset === "quotes");
    expect(quotes.length).toBeGreaterThan(0);
    const seeded = new Set(jobDefinitionSeedJobIds());
    for (const entry of quotes) {
      // The name a surface resolves is the catalogue entry itself —
      // no silent substitution to a different provider's job.
      expect(resolveFeedJob(entry.jobId)?.jobId).toBe(entry.jobId);
      expect(seeded.has(entry.jobId)).toBe(true);
    }
    // The screener's own stable dispatch identity is seeded too:
    // dispatch writes `screener`, never the run-scoped chain id.
    expect(seeded.has("screener")).toBe(true);
    expect(resolveFeedJob("no-such-feed-job-7131")).toBeNull();
  });

  it("leg 2 — latest/history: parent run surfaces once, child opportunities merged, shards are not runs", async () => {
    const runs = await collateScreenerRuns(
      [
        { row: row("child-a", CHILD_AT, childBody("AAA")), body: childBody("AAA") },
        { row: row("parent-1", PARENT_AT, parentBody()), body: parentBody() },
        { row: row("child-b", CHILD_AT, childBody("BBB")), body: childBody("BBB") },
      ],
      childOpportunities,
      20,
    );
    expect(runs).toHaveLength(1);
    const [run] = runs;
    expect(run.universe).toBe("NASDAQ100");
    expect(run.totalScanned).toBe(100);
    expect(run.success).toBe(true);
    expect(run.opportunities.map((o) => o.symbol).sort()).toEqual(["AAA", "BBB"]);
    expect(run.matchedCount).toBe(2);
    expect(run.timestamp).toBe(new Date(PARENT_AT).toISOString());
  });

  it("leg 3 — stored artifact keys surface as generated with a download URL", async () => {
    const body = parentBody({
      pdfKey: "screener/2026-12-20/run.pdf",
      xlsxKey: "screener/2026-12-20/run.xlsx",
      csvKey: "screener/2026-12-20/run.csv",
    });
    const [run] = await collateScreenerRuns(
      [{ row: row("parent-1", PARENT_AT, body), body }],
      childOpportunities,
      20,
    );
    expect(run.pdfStatus).toBe("generated");
    expect(run.pdfKey).toBe("screener/2026-12-20/run.pdf");
    expect(run.reportUrl).toContain(encodeURIComponent("screener/2026-12-20/run.pdf"));
    expect(run.xlsxStatus).toBe("generated");
    expect(run.xlsxKey).toBe("screener/2026-12-20/run.xlsx");
    expect(run.csvKey).toBe("screener/2026-12-20/run.csv");
    for (const key of [run.pdfKey, run.xlsxKey, run.csvKey]) {
      expect(
        resolveStockReportFormatStatus({ key, status: "generated", requested: true }),
      ).toBe("generated");
    }
  });

  it("leg 4 — a successful run with no artifact keys never claims generated", async () => {
    const [run] = await collateScreenerRuns(
      [{ row: row("parent-1", PARENT_AT, parentBody()), body: parentBody() }],
      childOpportunities,
      20,
    );
    expect(run.pdfKey).toBeUndefined();
    expect(run.pdfStatus).not.toBe("generated");
    expect(run.xlsxKey).toBeUndefined();
    expect(run.xlsxStatus).not.toBe("generated");
    expect(run.csvKey).toBeUndefined();
    expect(run.reportUrl).toBeUndefined();
  });

  // Awaiting PR #7923 (#7146 artifact honesty): a recorded
  // "generated" with no stored key must not surface as generated.
  it.fails(
    "leg 5 [awaiting #7923] — recorded generated without a stored key is not generated at the read surface",
    async () => {
      const body = parentBody({ pdfStatus: "generated", xlsxStatus: "generated" });
      const [run] = await collateScreenerRuns(
        [{ row: row("parent-1", PARENT_AT, body), body }],
        childOpportunities,
        20,
      );
      expect(run.pdfKey).toBeUndefined();
      expect(run.pdfStatus).not.toBe("generated");
      expect(run.xlsxKey).toBeUndefined();
      expect(run.xlsxStatus).not.toBe("generated");
    },
  );

  it.fails(
    "leg 6 [awaiting #7923] — status vocabulary: generated requires a stored key",
    () => {
      expect(
        resolveStockReportFormatStatus({ status: "generated", requested: true }),
      ).not.toBe("generated");
      expect(
        resolveStockReportFormatStatus({
          key: null,
          status: "generated",
          requested: true,
        }),
      ).not.toBe("generated");
    },
  );

  it("leg 7 — unreadable rows are skipped, never fabricated into runs", async () => {
    const runs = await collateScreenerRuns(
      [
        { row: row("junk", PARENT_AT, "not json"), body: "not json" },
        { row: row("parent-1", PARENT_AT - 1000, parentBody()), body: parentBody() },
      ],
      childOpportunities,
      20,
    );
    expect(runs).toHaveLength(1);
    expect(runs[0].universe).toBe("NASDAQ100");
  });
});
