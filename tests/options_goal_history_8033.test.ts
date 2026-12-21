/**
 * Issue #8033 — options + goal latest/history through the ONE
 * SupraRes collation generalized by run kind. Parent runs surface
 * with child opportunities merged, referenced shards are absorbed,
 * standalone canonical rows are runs, and artifact status is
 * generated only with a stored key.
 */
import { describe, expect, it } from "vitest";
import { collateRunHistory } from "../src/supra/suprares/core/screenerCollation";

const row = (reportId: string, createdAtMs: number, body: string, source = "goal_screen") =>
  ({ row: { reportId, createdAtMs, source } as never, body });

const opp = (symbol: string) => ({
  symbol,
  companyName: symbol,
  signal: "buy",
  momentumScore: 1,
  lastPrice: 10,
  changePercent: 1,
});

describe("#8033 goal collation", () => {
  it("goal parent merges child opportunities; shard absorbed; honest artifacts", async () => {
    const parentBody = JSON.stringify({
      parentJobId: "goal-job-1",
      childReportIds: ["goal-child-1"],
      totalScanned: 80,
      opportunityCount: 1,
      success: true,
      pdfStatus: "generated", // recorded generated, NO stored key
      xlsxKey: "goal_screen:xlsx:abc",
      xlsxStatus: "generated",
      csvStatus: "failed",
      csvError: "ARTIFACT_KEY_MISSING: csv",
    });
    const runs = await collateRunHistory(
      "goal",
      [row("goal-parent", 2000, parentBody), row("goal-child-1", 1900, "{}")],
      async () => [opp("AAPL")],
      20,
    );
    expect(runs).toHaveLength(1);
    expect(runs[0].kind).toBe("goal");
    expect(runs[0].opportunities.map((o) => o.symbol)).toEqual(["AAPL"]);
    expect(runs[0].pdfStatus).not.toBe("generated");
    expect(runs[0].xlsxStatus).toBe("generated");
    expect(runs[0].csvStatus).toBe("failed");
    expect(runs[0].csvError).toContain("ARTIFACT_KEY_MISSING");
  });

  it("goal standalone body.result is a run with hits as opportunities", async () => {
    const body = JSON.stringify({
      result: {
        status: "complete",
        completedAt: "2026-12-20T01:00:00.000Z",
        counts: { stocksScanned: 50, stocksMatched: 1, hits: 1 },
        hits: [{ symbol: "MSFT", name: "Microsoft", score: 7 }],
        pdfKey: "goal_screen:pdf:xyz",
        pdfStatus: "generated",
      },
    });
    const runs = await collateRunHistory("goal", [row("goal-solo", 1000, body)], async () => [], 20);
    expect(runs).toHaveLength(1);
    expect(runs[0].success).toBe(true);
    expect(runs[0].totalScanned).toBe(50);
    expect(runs[0].opportunities.map((o) => o.symbol)).toEqual(["MSFT"]);
    expect(runs[0].pdfStatus).toBe("generated");
  });
});

describe("#8033 options collation", () => {
  it("options scanner standalone is a run; generated only with key", async () => {
    const body = JSON.stringify({
      timestamp: "2026-12-20T02:00:00.000Z",
      success: true,
      symbols: ["NVDA"],
      withTrades: 1,
      opportunities: [{ symbol: "NVDA", strategy: "bull_put_spread" }],
      pdfStatus: "generated",
      xlsxKey: "options:xlsx:abc",
    });
    const runs = await collateRunHistory(
      "options",
      [row("opt-1", 1000, body, "options_scanner")],
      async () => [],
      20,
    );
    expect(runs).toHaveLength(1);
    expect(runs[0].kind).toBe("options");
    expect(runs[0].matchedCount).toBe(1);
    expect(runs[0].opportunities.map((o) => o.symbol)).toEqual(["NVDA"]);
    expect(runs[0].pdfStatus).not.toBe("generated");
    expect(runs[0].xlsxStatus).toBe("generated");
  });

  it("options strategy ranked rows surface; unreadable rows skipped", async () => {
    const body = JSON.stringify({
      timestamp: "2026-12-20T03:00:00.000Z",
      success: true,
      symbol: "SPY",
      withTrades: 2,
      ranked: [{ symbol: "SPY", strategy: "iron_condor" }, { strategy: "calendar" }],
    });
    const runs = await collateRunHistory(
      "options",
      [row("opt-2", 1000, body, "options_strategy"), row("bad", 900, "not json", "options_strategy")],
      async () => [],
      20,
    );
    expect(runs).toHaveLength(1);
    expect(runs[0].opportunities.map((o) => o.symbol)).toEqual(["SPY", "SPY"]);
  });
});
