// @vitest-environment node
/** Generated parity (#8823): screener definitions in CTO pipeline. */
import { describe, expect, it } from "vitest";
import { SCREENER_DOOR_DEFINITIONS } from "../../../../src/supra/suprares/doors/screenerRoutes";
import { GENERATED_OPERATION_DOORS } from "../../../../src/supra/suprareg/operations.generated";
describe("screener generation", () => {
  it("every screener operation generated", () => {
    for (const op of SCREENER_DOOR_DEFINITIONS) {
      expect(GENERATED_OPERATION_DOORS.some((d) => d.api.name === op.apiName)).toBe(true);
    }
    expect(SCREENER_DOOR_DEFINITIONS.length).toBeGreaterThan(0);
  });
});

// Retired manual equivalent tests/suprares_screener_doors_5828.test.ts (#8823): titles preserved verbatim below, manual census -1.
/**
 * Issue #5828 — screener doors + SupraDoc fetch-by-key / writer
 * door, with fakes for the D1/R2 seams (no D1, no bucket).
 */
import {
  fetchSupraDocArtifactByKey,
  fetchSupraDocArtifactForFamily,
  isSupraDocArtifactKeyForFamily,
} from "../../../../src/supra/supradoc/adapters/fetch";
import { storeSupraDocArtifact } from "../../../../src/supra/supradoc/adapters/writer";
import { createScreenerDoors } from "../../../../src/supra/suprares/doors/screenerDoors";
import type { ScheduledReportHit } from "../../../../src/services/scheduledReports";
import type { ScreenerTask } from "../../../../src/services/screenerTaskLedger";
import type { OptionScreenResult } from "../../../../src/types";

function hit(overrides: Partial<ScheduledReportHit>): ScheduledReportHit {
  return {
    id: "r1",
    runId: "screener:2026-12-12T00:00:00.000Z",
    title: "Market screen",
    source: "screener",
    summary: "summary",
    body: "{}",
    createdAt: "2026-12-12T00:00:00.000Z",
    generationId: "screener:2026-12-12T00:00:00.000Z",
    userLogin: "alice",
    bodyR2Key: null,
    fanoutOutcome: null,
    ...overrides,
  };
}

function runBody(timestamp: string, pdfKey: string): string {
  return JSON.stringify({
    timestamp,
    universe: "nasdaq100",
    sector: "ALL",
    success: true,
    totalScanned: 10,
    matchedCount: 2,
    opportunities: [],
    allStocks: [],
    discoveryMessage: "",
    pdfKey,
    pdfStatus: "generated",
    xlsxKey: "screener:xlsx:abc",
    csvKey: "screener:csv:abc",
  });
}

const optionResult = {
  contracts: [],
  scannedAt: "2026-12-12T00:00:00.000Z",
  filterSummary: "none",
  totalUnderlyingsScanned: 0,
  totalContractsEvaluated: 0,
  matchedCount: 0,
  status: "no_matches",
} as unknown as OptionScreenResult;

describe("SupraDoc fetch by key (#5828)", () => {
  it("serves any family key R2-direct through the injected fetch", async () => {
    const deps = {
      getReport: async (key: string) =>
        key === "options:xlsx:abc"
          ? { bytes: new Uint8Array([1, 2]), fileName: "options.xlsx" }
          : null,
    };
    await expect(
      fetchSupraDocArtifactByKey(deps, "options:xlsx:abc"),
    ).resolves.toEqual({ bytes: new Uint8Array([1, 2]), fileName: "options.xlsx" });
    await expect(fetchSupraDocArtifactByKey(deps, "missing")).resolves.toBeNull();
  });

  it("keeps the family prefix validation of the old getters", async () => {
    expect(isSupraDocArtifactKeyForFamily("screener-csv", "screener:csv:a")).toBe(true);
    expect(isSupraDocArtifactKeyForFamily("screener-csv", "screener:pdf:a")).toBe(false);
    expect(isSupraDocArtifactKeyForFamily("options-csv", "options:csv:a")).toBe(true);
    expect(isSupraDocArtifactKeyForFamily("goal-screen", "goal_screen:pdf:a")).toBe(true);
    expect(isSupraDocArtifactKeyForFamily("goal-screen", "options:pdf:a")).toBe(false);
    const deps = {
      getReport: async () => ({ bytes: new Uint8Array([1]), fileName: "x" }),
    };
    await expect(
      fetchSupraDocArtifactForFamily(deps, "screener-csv", "screener:pdf:a"),
    ).resolves.toBeNull();
  });

  it("reads null (never throws) when the bucket is unbound", async () => {
    await expect(
      fetchSupraDocArtifactByKey({ env: {} }, "screener:pdf:a"),
    ).resolves.toBeNull();
  });
});

describe("SupraDoc artifact writer door (#5828)", () => {
  it("fails closed by name when REPORTS_BUCKET is unbound", async () => {
    await expect(
      storeSupraDocArtifact(
        {},
        {
          key: "options:xlsx:a",
          fileName: "options.xlsx",
          bytes: new Uint8Array([1]),
          contentType: "application/octet-stream",
        },
      ),
    ).rejects.toThrow(/SUPRADOC_NOT_CONFIGURED.*REPORTS_BUCKET/);
  });

  it("puts the artifact and its latest pointer through the format store", async () => {
    const puts: string[] = [];
    const stored = await storeSupraDocArtifact(
      {
        putFormat: async (key) => {
          puts.push(key);
        },
      },
      {
        key: "options:csv:a",
        fileName: "options.csv",
        bytes: new TextEncoder().encode("a,b\n"),
        contentType: "text/csv",
        latestKey: "options:latest.csv",
      },
    );
    expect(puts).toEqual(["options:csv:a", "options:latest.csv"]);
    expect(stored.key).toBe("options:csv:a");
    expect(stored.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("screener doors (#5828)", () => {
  const hits = [
    hit({
      id: "r2",
      runId: "screener:2026-12-12T01:00:00.000Z",
      body: runBody("2026-12-12T01:00:00.000Z", "screener:pdf:new"),
      createdAt: "2026-12-12T01:00:00.000Z",
    }),
    hit({
      id: "r1",
      body: runBody("2026-12-12T00:00:00.000Z", "screener:pdf:old"),
    }),
    hit({ id: "r3", source: "options_scanner", body: "{}" }),
  ];

  function doors(boundLogin?: string) {
    const fetched: string[] = [];
    const put: Array<{ key: string; latestKey?: string }> = [];
    const tasks = [
      { id: "t1", userLogin: "alice" },
      { id: "t2", userLogin: "bob" },
      { id: "t3", userLogin: "alice" },
    ] as unknown as ScreenerTask[];
    return {
      fetched,
      put,
      doors: createScreenerDoors(
        {},
        {
          userLogin: boundLogin,
          fetchArtifact: async (_family, key) => {
            fetched.push(key);
            return { bytes: new Uint8Array([7]), fileName: "report.pdf" };
          },
          putArtifact: async (input) => {
            put.push({ key: input.key, latestKey: input.latestKey });
            return { key: input.key, fileName: input.fileName, sha256: "0".repeat(64) };
          },
          listReports: async ({ userLogin }) =>
            hits.filter((h) => !userLogin || h.userLogin === userLogin),
          listJobRunSummaries: async () => [],
          listTasks: async () => tasks,
          sweepTasks: async () => [{ id: "t9" }],
          pruneTasks: async () => ["t8"],
          chargeQuota: async () => undefined,
        },
      ),
    };
  }

  it("latest/history read the D1 canonical records, owner-filtered", async () => {
    const { doors: d } = doors();
    const latest = await d.getLatest("alice");
    expect(latest?.timestamp).toBe("2026-12-12T01:00:00.000Z");
    expect(latest?.pdfKey).toBe("screener:pdf:new");
    const history = await d.getHistory("alice", 1);
    expect(history).toHaveLength(1);
    await expect(d.getLatest("nobody")).resolves.toBeNull();
  });

  it("latest artifact resolves the D1 run record pointer", async () => {
    const { doors: d, fetched } = doors();
    await d.getLatestPdf("alice");
    expect(fetched).toEqual(["screener:pdf:new"]);
    await d.getLatestXlsx("alice");
    expect(fetched.at(-1)).toBe("screener:xlsx:abc");
  });

  it("generates and stores options xlsx/csv under the options key families", async () => {
    const { doors: d, put } = doors();
    const xlsx = await d.generateAndStoreOptionsXlsx(optionResult);
    expect(xlsx.key).toMatch(/^options:xlsx:/);
    const csv = await d.generateAndStoreOptionsCsv(optionResult);
    expect(csv.key).toMatch(/^options:csv:/);
    expect(put.map((p) => p.latestKey)).toEqual([
      "options:latest.xlsx",
      "options:latest.csv",
    ]);
  });

  it("stores the strategy report pdf/xlsx/csv with per-format outcomes", async () => {
    const { doors: d, put } = doors();
    const outcome = await d.generateAndStoreStrategyReport({
      symbol: "AAPL",
      action: "strategies",
      ranked: [],
    });
    expect(outcome.pdfStatus).toBe("generated");
    expect(outcome.xlsxStatus).toBe("generated");
    expect(outcome.csvStatus).toBe("generated");
    expect(put.map((p) => p.key.split(":").slice(0, 3).join(":"))).toEqual([
      "options:pdf:strategy",
      "options:xlsx:strategy",
      "options:csv:strategy",
    ]);
  });

  it("listScreenerTasks filters by the userLogin argument", async () => {
    const { doors: d } = doors();
    const tasks = await d.listScreenerTasks("alice", 1);
    expect(tasks.map((t) => t.id)).toEqual(["t1"]);
  });

  it("bound login answers no-arg reads; per-call login overrides", async () => {
    const { doors: d } = doors("alice");
    await expect(d.getLatest()).resolves.toMatchObject({
      timestamp: "2026-12-12T01:00:00.000Z",
    });
    await expect(d.getHistory()).resolves.toHaveLength(2);
    await expect(d.getHistory(1)).resolves.toHaveLength(1);
    await expect(d.getHistory("alice", 1)).resolves.toHaveLength(1);
    await expect(d.getLatest("nobody")).resolves.toBeNull();
    await expect(d.listScreenerTasks()).resolves.toHaveLength(2);
    await expect(d.listScreenerTasks(1)).resolves.toHaveLength(1);
    await expect(d.listScreenerTasks("bob")).resolves.toHaveLength(1);
  });

  it("sweep/prune return arrays; chargeScreenQuota charges the bound login", async () => {
    const { doors: d } = doors("alice");
    await expect(d.sweepStaleScreenerTasks()).resolves.toHaveLength(1);
    await expect(d.pruneExpiredScreenerTasks()).resolves.toEqual(["t8"]);
    await expect(
      d.chargeScreenQuota({ runId: "run-1" }),
    ).resolves.toBeUndefined();
  });

  it("D1 readers fail closed by name when AGENT_DB is unbound", async () => {
    const d = createScreenerDoors({});
    await expect(d.getLatest("alice")).rejects.toThrow(
      /SUPRADOC_NOT_CONFIGURED.*AGENT_DB/,
    );
    await expect(d.listScreenerTasks("alice")).rejects.toThrow(/AGENT_DB/);
  });
});
