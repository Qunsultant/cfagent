/**
 * Generated mirrored contract (#8621/#8033): kind/source cases are
 * generated from the one RUN_HISTORY_SOURCES definition in
 * src/supra/suprares/core/screenerCollation.ts. Behavior cases for
 * options + goal latest/history (#8033), SupraRes structure, and
 * the retired flat tests/options_latest_runs.test.ts (#223 titles
 * preserved verbatim) ride the same mirrored suite — manual census
 * decreases by one, no new flat manual test.
 */
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  collateRunHistory,
  latestOptionsRunHistory,
  RUN_HISTORY_SOURCES,
  type RunHistoryKind,
} from "../../../../src/supra/suprares/core/screenerCollation";
import {
  OPTIONS_RUNS_KEY,
  OPTIONS_RUNS_LIMIT,
  readOptionsRuns,
  recordOptionsRun,
  type OptionsRunRecord,
} from "../../../../src/supra/suprares/core/optionsRunHistory";
import {
  handleEtradeOptionsRoutes,
  type EtradeOptionsRouteDeps,
} from "../../../../src/server/routes/handlers/etradeOptions";

describe("run-history sources generated contract (#8033)", () => {
  it.each(Object.entries(RUN_HISTORY_SOURCES) as Array<[RunHistoryKind, string[]]>)(
    "%s kind reads only its canonical ledger sources",
    (kind, sources) => {
      expect(sources.length).toBeGreaterThan(0);
      expect(new Set(sources).size).toBe(sources.length);
      if (kind === "stock") expect(sources).toEqual(["screener"]);
      if (kind === "goal") expect(sources).toEqual(["goal_screen"]);
      if (kind === "options")
        expect(sources).toEqual(["options_scanner", "options_strategy"]);
    },
  );
});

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
    expect(runs[0].pdfStatus).toBe("failed");
    expect(runs[0].pdfError).toContain("ARTIFACT_KEY_MISSING");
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
    expect(runs[0].pdfStatus).toBe("failed");
    expect(runs[0].pdfError).toContain("ARTIFACT_KEY_MISSING");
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

  it("legacy DO rows answer when the ledger is unbound, honest status", async () => {
    const storage = {
      get: async () => [
        {
          timestamp: "2026-12-19T00:00:00.000Z",
          success: true,
          trigger: "scheduled",
          thesis: "t",
          symbols: ["QQQ"],
          withTrades: 1,
          summary: "s",
          opportunities: [{ symbol: "QQQ", strategy: "iron_condor" }],
          pdfKey: "options:pdf:legacy",
        },
      ],
      put: async () => {},
    };
    const runs = await latestOptionsRunHistory({}, "user", storage);
    expect(runs).toHaveLength(1);
    expect(runs[0].kind).toBe("options");
    expect(runs[0].pdfStatus).toBe("generated");
    expect(runs[0].xlsxStatus).toBe("skipped");
    expect(runs[0].csvStatus).toBe("missing");
  });
});

const root = "src/supra/suprares";
describe("#8033 SupraRes structure", () => {
  it("standard folders + barrel exist", () => {
    for (const dir of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(`${root}/${dir}`), dir).toBe(true);
    }
    expect(existsSync(`${root}/index.ts`)).toBe(true);
    expect(existsSync(`${root}/core/index.ts`)).toBe(true);
  });
  it("options-run history lives in core; outside remainder delegates only", () => {
    expect(existsSync(`${root}/core/optionsRunHistory.ts`)).toBe(true);
    const delegate = readFileSync("src/agents/optionsRuns.ts", "utf8");
    expect(delegate).toContain("delegate only");
    expect(delegate).not.toMatch(/export (async )?function/);
  });
  it("no reportFormatStatus copy in SupraRes; collation consumes SupraDoc", () => {
    expect(existsSync(`${root}/core/reportFormatStatus.ts`)).toBe(false);
    expect(existsSync("src/services/stockReportFormatStatus.ts")).toBe(false);
    const collation = readFileSync(`${root}/core/screenerCollation.ts`, "utf8");
    expect(collation).toContain('from "@supra/doc/client"');
    expect(collation).toContain("resolveStockReportFormatStatus");
    expect(collation).not.toContain("./reportFormatStatus");
  });
  it("options latest handler delegates to SupraRes collation", () => {
    const text = readFileSync("src/server/routes/handlers/etradeOptionsRuns.ts", "utf8");
    expect(text).toContain("latestOptionsRunHistory");
    expect(text).not.toContain("readOptionsRuns");
  });
});


function makeRun(overrides: Partial<OptionsRunRecord> = {}): OptionsRunRecord {
  return {
    timestamp: "2026-10-20T12:00:00.000Z",
    success: true,
    trigger: "scheduled",
    thesis: "bullish",
    symbols: ["AAPL", "NVDA"],
    withTrades: 2,
    summary: "2 setups",
    opportunities: [{ symbol: "AAPL" }],
    ...overrides,
  };
}

function memoryStorage(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key)),
    put: vi.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
  };
}

function routeContext(storage: unknown): EtradeOptionsRouteDeps {
  return {
    env: {} as any,
    getOrm: () => ({}) as any,
    agentCtx: { storage } as any,
    ensureTables: () => ({}) as any,
    requestedEnv: undefined,
    getScreenerDoors: vi.fn() as any,
  } as unknown as EtradeOptionsRouteDeps;
}

async function callLatest(storage: unknown, method = "GET") {
  const url = new URL("https://agent.internal/options/latest");
  return handleEtradeOptionsRoutes(undefined, undefined, routeContext(storage), new Request(url, { method, headers: { "x-user-login": "test-user" } }), url, "/options/latest", "session-1");
}

describe("options run history (#223)", () => {
  it("prepends runs so the newest is first", async () => {
    const storage = memoryStorage();
    await recordOptionsRun(storage, makeRun({ timestamp: "2026-10-20T11:00:00.000Z" }));
    await recordOptionsRun(storage, makeRun({ timestamp: "2026-10-20T12:00:00.000Z" }));

    const runs = await readOptionsRuns(storage);
    expect(runs.map((r) => r.timestamp)).toEqual([
      "2026-10-20T12:00:00.000Z",
      "2026-10-20T11:00:00.000Z",
    ]);
  });

  it(`retains at most ${OPTIONS_RUNS_LIMIT} runs`, async () => {
    const storage = memoryStorage();
    for (let i = 0; i < OPTIONS_RUNS_LIMIT + 5; i++) {
      await recordOptionsRun(storage, makeRun({ timestamp: `2026-10-20T12:${String(i).padStart(2, "0")}:00.000Z` }));
    }
    const runs = await readOptionsRuns(storage);
    expect(runs).toHaveLength(OPTIONS_RUNS_LIMIT);
    // The newest write leads; the oldest five fell off the tail.
    expect(runs[0].timestamp).toBe(`2026-10-20T12:${String(OPTIONS_RUNS_LIMIT + 4).padStart(2, "0")}:00.000Z`);
  });

  it("does not fabricate history when storage is unavailable", async () => {
    expect(await readOptionsRuns(undefined)).toEqual([]);
    const recorded = await recordOptionsRun(undefined, makeRun());
    expect(recorded).toHaveLength(1);
  });

  it("treats a non-array stored value as empty history", async () => {
    const storage = memoryStorage({ [OPTIONS_RUNS_KEY]: { not: "an array" } });
    expect(await readOptionsRuns(storage)).toEqual([]);
  });

  it("serves GET /options/latest from DO storage", async () => {
    const storage = memoryStorage({ [OPTIONS_RUNS_KEY]: [makeRun()] });
    const res = await callLatest(storage);
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as any;
    expect(body.count).toBe(1);
    expect(body.runs[0].symbols).toEqual(["AAPL", "NVDA"]);
    expect(body.timestamp).toBeTruthy();
  });

  it("reports a storage failure as a 500 instead of an empty success", async () => {
    const storage = {
      get: vi.fn(async () => {
        throw new Error("storage down");
      }),
      put: vi.fn(),
    };
    const res = await callLatest(storage);
    expect(res?.status).toBe(500);
    const body = (await res!.json()) as any;
    expect(body.error).toContain("storage down");
    expect(body.runs).toEqual([]);
  });

  it("leaves non-GET requests on the normal routing path", async () => {
    const res = await callLatest(memoryStorage(), "POST");
    expect(res).toBeNull();
  });

  it("is wired into the scheduled callback, not re-declared in the orchestrator", () => {
    // Issue #8628 — the execution core moved to scheduledCallbacks
    // (autonomousOptionsAnalysis); the pin reads that home.
    const src = readFileSync(new URL("../../../../src/supra/supratik/core/scheduledCallbackHandlers.ts", import.meta.url), "utf-8");
    const start = src.indexOf("export async function autonomousOptionsAnalysis(");
    const body = src.slice(start);
    // Issue #2091: the wrapper delegates to the shared recorder
    // (recordOptionsOrchestratorRun) instead of inlining the writes —
    // the "not re-declared" intent holds, via delegation. The helper
    // itself must still call the shared history writer and log a
    // storage failure instead of swallowing it.
    expect(body).toContain("recordOptionsOrchestratorRun(");
    const helper = readFileSync(new URL("../../../../src/services/optionsServeRecord.ts", import.meta.url), "utf-8");
    expect(helper).toContain("recordOptionsRun(deps.storage");
    expect(helper).toContain("Could not persist options run");
    // The route lives in the options route module.
    expect(src).not.toContain('path.endsWith("/options/latest")');
  });

  it("surfaces the runs in the options schedule panel", () => {
    const ui = [
      "../../../../src/client/ScheduledOptionsManager.tsx",
      "../../../../src/client/scheduledOptionsManager/LatestRunsSection.tsx",
    ]
      .map((p) => readFileSync(new URL(p, import.meta.url), "utf-8"))
      .join("\n");
    expect(ui).toContain("subscribeOptionsLatest(");
    expect(ui).toContain("Latest Autonomous Options Runs");
    expect(ui).toContain("run.summary");
    // A failed run must show its error, not a blank card.
    expect(ui).toContain("run.error");
    // #2470 S4: the fetch itself lives in the shared module now.
    const shared = readFileSync(
      new URL("../../../../src/client/optionsLatestShared.ts", import.meta.url),
      "utf-8",
    );
    expect(shared).toContain('const ENDPOINT = "/api/options/latest"');
    expect(shared).toContain("globalThis.fetch(ENDPOINT)");
  });
});

describe("SupraRes client entry (#8912)", () => {
  it("exposes pure seed definitions without the server barrel", async () => {
    const client = await import("@supra/res/client");
    expect(client.listFileDefinitions("pattern").length).toBeGreaterThan(0);
    expect(client.RESEARCH_SERVICE_DEFINITIONS.length).toBeGreaterThan(0);
    expect(client.SERVICE_DEFAULT_DEFINITIONS.length).toBeGreaterThan(0);
  });
});
