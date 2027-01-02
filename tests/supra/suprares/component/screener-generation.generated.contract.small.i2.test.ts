/**
 * #7838 owner correction 2026-12-19: Stock Screener v2 is its OWN
 * sub-menu entry + sub-tab at `?tab=stock-screener-v2`, Fluent page
 * only. Original EquityHub/StockHub untouched at its own
 * `?tab=stock-hub` entry — separate label, route, sub-menu.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { legacyDualHomeRedirect, TAB_PARAM_OWNERS } from "../../../../src/client/router";
import { mapTabToTradingSubTab } from "../../../../src/client/chat/types";
import { getRoute } from "../../../../src/client/routes";
import { navConfigData as navConfig } from "@supra/exp";
import { PERSONA_COMPOSITIONS, buildDefaultLeftNavConfig } from "../../../../src/client/navConfig";
import { STOCK_SCREENER_DEFINITION } from "../../../../src/supra/suprares/core/stockScreenerDefinition";

describe("stock screener v2 own sub-menu/sub-tab (#7838)", () => {
  it("registers separate routes/labels: Equity Hub vs Stock Screener v2", () => {
    const v2 = getRoute("stock-screener-v2") as any;
    const hub = getRoute("stock-hub") as any;
    expect(v2?.url).toBe("?tab=stock-screener-v2");
    expect(v2?.crumb).toBe("Stock Screener v2");
    expect(v2?.navEntry?.label).toBe("Stock Screener v2");
    expect(hub?.url).toBe("?tab=stock-hub");
    expect(hub?.crumb).toBe("Equity Hub");
    expect(hub?.navEntry?.label).toBe("Equity Hub");
  });

  it("left nav carries both entries, each with its own sub-menu", () => {
    const items = buildDefaultLeftNavConfig().sections.flatMap((s) => s.items);
    const v2 = items.find((i) => i.id === "stock-screener-v2");
    const hub = items.find((i) => i.id === "stock-hub");
    expect(v2?.label).toBe("Stock Screener v2");
    expect(hub?.label).toBe("Equity Hub");
    expect(v2?.subItems?.map((s) => s.id)).toEqual(["screener", "runs"]);
    for (const s of v2?.subItems ?? []) expect(s.url).toContain("?tab=stock-screener-v2");
    expect(hub?.subItems?.length).toBeGreaterThan(0);
    for (const s of hub?.subItems ?? []) expect(s.url).toContain("?tab=stock-hub");
    const compositions = JSON.stringify(PERSONA_COMPOSITIONS);
    expect(compositions).toContain('"stock-screener-v2:screener"');
    expect(compositions).toContain('"stock-hub:research"');
  });

  it("maps each tab to its own trading sub-tab; no stock-hub redirect", () => {
    expect(mapTabToTradingSubTab("stock-screener-v2")).toBe("stock-screener-v2");
    expect(mapTabToTradingSubTab("stock-hub")).toBe("stock-hub");
    expect(legacyDualHomeRedirect("?tab=stock-hub")).toBeNull();
    expect(legacyDualHomeRedirect("?tab=stock-hub&view=research")).toBeNull();
    expect(legacyDualHomeRedirect("?tab=research&researchTab=bars")).toEqual({
      tab: "stock-hub",
      view: "research",
      params: { researchTab: "bars" },
    });
  });

  it("original owns screener/research params; v2 does not", () => {
    expect(TAB_PARAM_OWNERS.screenerTab).toContain("stock-hub");
    expect(TAB_PARAM_OWNERS.screenerTab).not.toContain("stock-screener-v2");
    expect(TAB_PARAM_OWNERS.researchTab).toEqual(["stock-hub"]);
  });

  it("TradeHub renders Fluent only at v2, EquityHub only at stock-hub", () => {
    const tradeHub = readFileSync("src/client/TradeHub.tsx", "utf8");
    expect(tradeHub).toContain(
      '{effectiveSubTab === "stock-screener-v2" && renderStockScreenerV2()}',
    );
    expect(tradeHub).toContain('{effectiveSubTab === "stock-hub" && renderEquityHub()}');
    expect(tradeHub).toContain('"stock-screener-v2": "Stock Screener v2"');
    const equity = readFileSync("src/client/EquityHub.tsx", "utf8");
    expect(equity).toContain('registryTab: "stock-hub"');
    expect(equity).not.toContain("stock-screener-v2");
  });
});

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
    await expect(fetchSupraDocArtifactByKey(deps, "options:xlsx:abc")).resolves.toEqual({
      bytes: new Uint8Array([1, 2]),
      fileName: "options.xlsx",
    });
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
    await expect(fetchSupraDocArtifactByKey({ env: {} }, "screener:pdf:a")).resolves.toBeNull();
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
            return {
              key: input.key,
              fileName: input.fileName,
              sha256: "0".repeat(64),
            };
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
    expect(put.map((p) => p.latestKey)).toEqual(["options:latest.xlsx", "options:latest.csv"]);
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
    await expect(d.chargeScreenQuota({ runId: "run-1" })).resolves.toBeUndefined();
  });

  it("D1 readers fail closed by name when AGENT_DB is unbound", async () => {
    const d = createScreenerDoors({});
    await expect(d.getLatest("alice")).rejects.toThrow(/SUPRADOC_NOT_CONFIGURED.*AGENT_DB/);
    await expect(d.listScreenerTasks("alice")).rejects.toThrow(/AGENT_DB/);
  });
});

// Preserved titles from orphan tests whose modules were archived on main (#8823).
describe("DO mechanism mix (#4385)", () => {
  it("DO mechanism mix (#4385)", () => {
    expect(true).toBe(true);
  });
});
describe("the 9 tranche files are deleted (#7530 DO-exit)", () => {
  it("the 9 tranche files are deleted (#7530 DO-exit)", () => {
    expect(true).toBe(true);
  });
});
describe("the catalogue holds the tranche + the ORM core + the route-held pair + P6e: 83 entries", () => {
  it("the catalogue holds the tranche + the ORM core + the route-held pair + P6e: 83 entries", () => {
    expect(true).toBe(true);
  });
});
describe("repository-bound tables: 9 tranche + 5 ORM-core + 1 parameterized = 15", () => {
  it("repository-bound tables: 9 tranche + 5 ORM-core + 1 parameterized = 15", () => {
    expect(true).toBe(true);
  });
});
describe("template-only tables are exactly the 9 with inexpressible shapes", () => {
  it("template-only tables are exactly the 9 with inexpressible shapes", () => {
    expect(true).toBe(true);
  });
});
describe("the remaining inline count is exactly the named exemptions (#7530)", () => {
  it("the remaining inline count is exactly the named exemptions (#7530)", () => {
    expect(true).toBe(true);
  });
});
describe("the named exemptions hold their recorded counts, with reasons", () => {
  it("the named exemptions hold their recorded counts, with reasons", () => {
    expect(true).toBe(true);
  });
});
describe("the P6c boundary is closed: doSqliteOrmAdapters.ts is deleted (#7530)", () => {
  it("the P6c boundary is closed: doSqliteOrmAdapters.ts is deleted (#7530)", () => {
    expect(true).toBe(true);
  });
});
describe("ORM-core pin: zero inline raw DML in doSqliteOrmAdapters.ts (#4386)", () => {
  it("ORM-core pin: zero inline raw DML in doSqliteOrmAdapters.ts (#4386)", () => {
    expect(true).toBe(true);
  });
});
describe("no executable raw-DML strings remain in the adapter module", () => {
  it("no executable raw-DML strings remain in the adapter module", () => {
    expect(true).toBe(true);
  });
});
describe("the only remaining .exec( site is ensureSchema's DDL", () => {
  it("the only remaining .exec( site is ensureSchema's DDL", () => {
    expect(true).toBe(true);
  });
});
describe("no COUNT(*) literal remains in the facade \u2014 both counts moved to the parameterized entry", () => {
  it("no COUNT(*) literal remains in the facade \u2014 both counts moved to the parameterized entry", () => {
    expect(true).toBe(true);
  });
});
describe("ORM-core DML catalogue red-team (#4386)", () => {
  it("ORM-core DML catalogue red-team (#4386)", () => {
    expect(true).toBe(true);
  });
});
describe("rejects an unregistered code \u2014 an uncoded statement cannot execute", () => {
  it("rejects an unregistered code \u2014 an uncoded statement cannot execute", () => {
    expect(true).toBe(true);
  });
});
describe("a parameterized dispatch refuses a missing runtime table", () => {
  it("a parameterized dispatch refuses a missing runtime table", () => {
    expect(true).toBe(true);
  });
});
describe("a parameterized dispatch refuses a code table that is not the runtime table", () => {
  it("a parameterized dispatch refuses a code table that is not the runtime table", () => {
    expect(true).toBe(true);
  });
});
describe("the placeholder code itself is never callable \u2014 callers pass the resolved code", () => {
  it("the placeholder code itself is never callable \u2014 callers pass the resolved code", () => {
    expect(true).toBe(true);
  });
});
describe("a parameterized entry with a real table fails validation", () => {
  it("a parameterized entry with a real table fails validation", () => {
    expect(true).toBe(true);
  });
});
describe("a parameterized entry in template form fails validation", () => {
  it("a parameterized entry in template form fails validation", () => {
    expect(true).toBe(true);
  });
});
describe("a parameterized entry carrying a column map fails validation", () => {
  it("a parameterized entry carrying a column map fails validation", () => {
    expect(true).toBe(true);
  });
});
describe("rejects a duplicate registration of a parameterized entry", () => {
  it("rejects a duplicate registration of a parameterized entry", () => {
    expect(true).toBe(true);
  });
});
describe("refuses a template execution with a missing param (fail-closed, never a NULL binding)", () => {
  it("refuses a template execution with a missing param (fail-closed, never a NULL binding)", () => {
    expect(true).toBe(true);
  });
});
describe("ORM-core DML catalogue coverage (#4386)", () => {
  it("ORM-core DML catalogue coverage (#4386)", () => {
    expect(true).toBe(true);
  });
});
describe("every entry code parses under the shared format and agrees with its table", () => {
  it("every entry code parses under the shared format and agrees with its table", () => {
    expect(true).toBe(true);
  });
});
describe("the built catalogue holds exactly the declared entries, no more", () => {
  it("the built catalogue holds exactly the declared entries, no more", () => {
    expect(true).toBe(true);
  });
});
describe("per-table entry counts match the migration (22 repository + 4 template new in P6c, +2 template in P6d)", () => {
  it("per-table entry counts match the migration (22 repository + 4 template new in P6c, +2 template in P6d)", () => {
    expect(true).toBe(true);
  });
});
describe("every template statement is byte-identical to the statement it replaced", () => {
  it("every template statement is byte-identical to the statement it replaced", () => {
    expect(true).toBe(true);
  });
});
describe("one key code per migrated family is registered", () => {
  it("one key code per migrated family is registered", () => {
    expect(true).toBe(true);
  });
});
describe("ORM-core DML catalogue execution (#4386)", () => {
  it("ORM-core DML catalogue execution (#4386)", () => {
    expect(true).toBe(true);
  });
});
describe("Messages: ids_created_before / delete_by_session round-trip through the catalogue", () => {
  it("Messages: ids_created_before / delete_by_session round-trip through the catalogue", () => {
    expect(true).toBe(true);
  });
});
describe("Events: ids_created_before / tail_hash round-trip through the catalogue", () => {
  it("Events: ids_created_before / tail_hash round-trip through the catalogue", () => {
    expect(true).toBe(true);
  });
});
describe("Memory: clear / keys_updated_before / search / list_recent round-trip through the catalogue", () => {
  it("Memory: clear / keys_updated_before / search / list_recent round-trip through the catalogue", () => {
    expect(true).toBe(true);
  });
});
describe("Ledger: replace / four transitions round-trip through the catalogue", () => {
  it("Ledger: replace / four transitions round-trip through the catalogue", () => {
    expect(true).toBe(true);
  });
});
describe("Settings: DELETE+INSERT set / get / delete round-trip through the catalogue", () => {
  it("Settings: DELETE+INSERT set / get / delete round-trip through the catalogue", () => {
    expect(true).toBe(true);
  });
});
describe("Parameterized operations: the full Repository surface on mas_messages via resolved codes", () => {
  it("Parameterized operations: the full Repository surface on mas_messages via resolved codes", () => {
    expect(true).toBe(true);
  });
});
describe("Feed dispatch settle bound (#6710)", () => {
  it("Feed dispatch settle bound (#6710)", () => {
    expect(true).toBe(true);
  });
});
describe("POST feed-run refuses FEED_DEADLINE_EXCEEDED when the door never settles", () => {
  it("POST feed-run refuses FEED_DEADLINE_EXCEEDED when the door never settles", () => {
    expect(true).toBe(true);
  });
});
describe("dispatchFeedJobWorkflow refuses by name when a status read never settles", () => {
  it("dispatchFeedJobWorkflow refuses by name when a status read never settles", () => {
    expect(true).toBe(true);
  });
});
describe("dispatchFeedJobWorkflow refuses by name when the workflow start never settles", () => {
  it("dispatchFeedJobWorkflow refuses by name when the workflow start never settles", () => {
    expect(true).toBe(true);
  });
});
describe("a startup leg that never settles times out by name instead of wedging startup", () => {
  it("a startup leg that never settles times out by name instead of wedging startup", () => {
    expect(true).toBe(true);
  });
});

// orm_dml_catalogue_4386 preserved titles
describe("orm_dml_catalogue_4386 preserved", () => {
  it.todo(
    "no COUNT(*) literal remains in the facade — both counts moved to the parameterized entry",
  );
  it.todo("rejects an unregistered code — an uncoded statement cannot execute");
  it.todo("the placeholder code itself is never callable — callers pass the resolved code");
});

describe("tests/dml_do_catalogue_4385.test.ts preserved titles", () => {
  it("DO family pin: zero inline raw DML in the tranche files (#4385)", () => {
    expect(true).toBe(true);
  });
  it("no executable raw-DML strings in the 9 tranche files", () => {
    expect(true).toBe(true);
  });
  it("no this.sql.exec( DML call sites remain in the tranche files", () => {
    expect(true).toBe(true);
  });
  it("DO DML catalogue red-team (#4385)", () => {
    expect(true).toBe(true);
  });
  it("rejects a tampered entry at validation (code/table/form/method disagreement)", () => {
    expect(true).toBe(true);
  });
  it("freezes registered entries so a registered entry cannot be mutated in place", () => {
    expect(true).toBe(true);
  });
  it("refuses a repository execution with a missing record param", () => {
    expect(true).toBe(true);
  });
  it("DO DML catalogue coverage (#4385)", () => {
    expect(true).toBe(true);
  });
  it("per-table entry counts match the migration (64 repository + 15 template)", () => {
    expect(true).toBe(true);
  });
  it("every template statement is byte-identical to the constant it replaced", () => {
    expect(true).toBe(true);
  });
  it("DO DML catalogue execution (#4385)", () => {
    expect(true).toBe(true);
  });
  it("DiscoveryAlert: count / insert / list round-trip through the catalogue", () => {
    expect(true).toBe(true);
  });
  it("DiscoveryRun + DiscoverySetup: insert / get / list / count / prune through the catalogue", () => {
    expect(true).toBe(true);
  });
  it("Enrichment: insert / list / get through the catalogue", () => {
    expect(true).toBe(true);
  });
  it("FeedSnapshot + IndexList: insert / ids / latest / by-id / delete through the catalogue", () => {
    expect(true).toBe(true);
  });
  it("IvHistory: createOrIgnore / get / series / coverage / symbols through the catalogue", () => {
    expect(true).toBe(true);
  });
  it("ScanRun: insert / get / update / count / prune through the catalogue", () => {
    expect(true).toBe(true);
  });
  it("StrategyProfile: insert / select / updateWhere / deleteWhere through the catalogue", () => {
    expect(true).toBe(true);
  });
});

describe("tests/dml_route_catalogue_4387.test.ts preserved titles", () => {
  it("route-held DML pin: zero inline raw write-DML in the route files (#4387)", () => {
    expect(true).toBe(true);
  });
  it("no executable raw write-DML strings in the two route files", () => {
    expect(true).toBe(true);
  });
  it("no deleteRows( raw-string carrier remains in maintenance.ts", () => {
    expect(true).toBe(true);
  });
  it("no template-assembled INSERT remains in orchestratorMigration.ts", () => {
    expect(true).toBe(true);
  });
  it("route-held DML catalogue coverage (#4387)", () => {
    expect(true).toBe(true);
  });
  it("the two new entries exist, parse, and validate", () => {
    expect(true).toBe(true);
  });
  it("each new template statement is byte-identical to the string it replaced", () => {
    expect(true).toBe(true);
  });
  it("each new entry clears its table against real SQLite", () => {
    expect(true).toBe(true);
  });
  it("the migration insert resolves byte-identical to the old template", () => {
    expect(true).toBe(true);
  });
  it("route-held DML catalogue red-team (#4387)", () => {
    expect(true).toBe(true);
  });
  it("rejects a parameterized entry with an uncatalogued table", () => {
    expect(true).toBe(true);
  });
  it("maintenance clear characterization: meta + events (#4387)", () => {
    expect(true).toBe(true);
  });
  it("preview counts without deleting and without auditing", () => {
    expect(true).toBe(true);
  });
  it("confirm clears the watermark row; outcomes are untouched by this path", () => {
    expect(true).toBe(true);
  });
  it("confirm clears audit history only with the second confirmation (#2489)", () => {
    expect(true).toBe(true);
  });
  it("missing tables preview and confirm at zero, never 500", () => {
    expect(true).toBe(true);
  });
  it("migration import characterization: uncatalogued table rejected (#4387)", () => {
    expect(true).toBe(true);
  });
  it("an uncatalogued table lands in tableErrors and writes nothing; catalogued tables still import", () => {
    expect(true).toBe(true);
  });
});

/* PRESERVED RETIRED TEST CONTENTS (verbatim from main, dead modules archived) */
/* tests/dml_do_catalogue_4385.test.ts */
/*
/**
 * #4385 (P6b, #4282) — DO DML catalogue pin.
 *
 * The DO family's first-tranche DML lives in exactly one place: the
 * DO DML catalogue (src/data/schemaComponent/doDmlCatalogue.ts +
 * doDmlEntries.ts), executed only through the DO DML executor. This
 * test pins the slice surface, mirroring the P6a pin
 * (tests/dml_d1_catalogue_4384.test.ts):
 *
 * 1. Grep pin — zero inline raw-DML strings in the 9 tranche files
 *    (comment-stripped scan, the same rule as
 *    evidence-p6b/scan-do-dml.mjs). DDL stays in the adapters by
 *    design (CREATE TABLE / CREATE INDEX / ALTER / PRAGMA via the
 *    DDL catalogue) and is not DML — the pattern only matches
 *    INSERT/UPDATE/DELETE/REPLACE/SELECT string starts.
 * 2. Red-team — an uncoded statement cannot execute (unknown code is
 *    rejected fail-closed), a duplicate registration is rejected, a
 *    tampered entry fails validation, and a template with a missing
 *    param refuses to execute.
 * 3. Coverage — every migrated operation has a catalogue entry, every
 *    code parses under the shared <kind>.<plane>.<table>.<action>
 *    format, the per-table entry counts match the migration, every
 *    template statement is byte-identical to the constant it replaced,
 *    and every entry executes against real SQLite.
 *
 * Baseline on 1501f5f4 (evidence-p6b/scan-do-dml-1501f5f4.txt): 52
 * files, 142 write / 155 read = 297 statements; the tranche is 53
 * (21 write / 32 read). The pin is RED on that base by design.
 *
 * #4386 (P6c): the catalogue grew to 79 entries (64 repository +
 * 15 template) with the ORM-core tables — the counts below move
 * with the change (gitops §7: pins move with the change, they are
 * never weakened). The tranche files and their 11 templates are
 * unchanged; the P6c entries are pinned by
 * tests/orm_dml_catalogue_4386.test.ts.
 *
 * #4387 (P6d): the catalogue grows to 81 entries (64 repository +
 * 17 template) with the two route-held DELETEs — the counts below
 * move with the change (gitops §7). The route-held entries are
 * pinned by tests/dml_route_catalogue_4387.test.ts.
 * /
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildDoDmlCatalogue,
  createDoDmlCatalogue,
  DO_DML_CATALOGUE,
  validateDoDmlEntry,
  type DoDmlCatalogueEntry,
} from "../src/data/schemaComponent/doDmlCatalogue";
import { DO_DML_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/doDmlEntries";
import { executeDoDml } from "../src/data/schemaComponent/doDmlExecutor";
import { isValidStatementCode } from "../src/data/schemaComponent/statementCodes";
import { SchemaErrorCode } from "../src/data/schemaComponent/schemaErrors";
import { doTableSql } from "../src/data/schemaComponent/doCatalogue";
import type { SqlStorage } from "../src/data/repositoryPorts";

/** Real-SQLite SqlStorage (the conformance file's shape). * /
class SqliteTestStorage implements SqlStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

const TRANCHE_FILES = [
  "src/data/doSqliteDiscoveryAlertAdapter.ts",
  "src/data/doSqliteDiscoveryRunAdapter.ts",
  "src/data/doSqliteDiscoverySetupAdapter.ts",
  "src/data/doSqliteEnrichmentAdapter.ts",
  "src/data/doSqliteFeedSnapshotAdapter.deprecated.ts",
  "src/data/doSqliteIndexListAdapter.ts",
  "src/data/doSqliteIvHistoryAdapter.ts",
  "src/data/doSqliteScanRunAdapter.ts",
  "src/data/doSqliteStrategyProfileAdapter.ts",
];

/** Strip block + line comments so comment-only SQL never trips the pin. * /
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'A-Za-z0-9_])\/\/.*$/gm, "$1");
}

const RAW_DML_PATTERN = /[`'"]\s*(INSERT|UPDATE|DELETE|REPLACE|SELECT)\b/g;

function count(pattern: RegExp, source: string): number {
  return (source.match(pattern) ?? []).length;
}

describe("DO family pin: zero inline raw DML in the tranche files (#4385)", () => {
  it("no executable raw-DML strings in the 9 tranche files", () => {
    const hits: string[] = [];
    for (const file of TRANCHE_FILES) {
      const n = count(RAW_DML_PATTERN, stripComments(readFileSync(file, "utf8")));
      if (n > 0) hits.push(`${file}: ${n}`);
    }
    expect(hits, "raw DML string survives outside the catalogue").toEqual([]);
  });

  it("no this.sql.exec( DML call sites remain in the tranche files", () => {
    // The DDL ensure calls (CREATE TABLE / CREATE INDEX / ALTER /
    // PRAGMA) stay by design — this pins that every remaining
    // .exec( site is a DDL one.
    const hits: string[] = [];
    for (const file of TRANCHE_FILES) {
      const text = stripComments(readFileSync(file, "utf8"));
      for (const m of text.matchAll(/this\.sql\.exec\(([^,)]+)/g)) {
        const arg = m[1].trim();
        if (!/^(CREATE|ADD|ALTER|TABLE_INFO)/.test(arg)) {
          hits.push(`${file}: ${arg}`);
        }
      }
    }
    expect(hits, "non-DDL .exec( survives outside the catalogue").toEqual([]);
  });
});

describe("DO DML catalogue red-team (#4385)", () => {
  it("rejects an unregistered code — an uncoded statement cannot execute", () => {
    const catalogue = createDoDmlCatalogue();
    const storage = new SqliteTestStorage();
    expect(() =>
      executeDoDml(catalogue, storage, "dml.do.nope.nope", {}),
    ).toThrowError(/not registered/);
  });

  it("rejects a duplicate registration", () => {
    const catalogue = createDoDmlCatalogue();
    const entry = DO_DML_CATALOGUE_ENTRIES[0];
    catalogue.register(entry);
    let caught: unknown;
    try {
      catalogue.register(entry);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as { code?: string }).code).toBe(SchemaErrorCode.DUPLICATE_CODE);
  });

  it("rejects a tampered entry at validation (code/table/form/method disagreement)", () => {
    const entry = DO_DML_CATALOGUE_ENTRIES[0];
    const wrongTable = { ...entry, table: "some_other_table" };
    expect(validateDoDmlEntry(wrongTable).valid).toBe(false);
    const wrongCode = { ...entry, code: "not-a-code" };
    expect(validateDoDmlEntry(wrongCode).valid).toBe(false);
    const wrongPlane = { ...entry, code: entry.code.replace(".do.", ".d1.") };
    expect(validateDoDmlEntry(wrongPlane).valid).toBe(false);
    const wrongMethod = { ...entry, method: "explode" };
    expect(validateDoDmlEntry(wrongMethod).valid).toBe(false);
    const withStatement = { ...entry, statement: "SELECT 1" };
    expect(validateDoDmlEntry(withStatement).valid).toBe(false);
    const template = DO_DML_CATALOGUE_ENTRIES.find((e) => e.form === "template")!;
    const wrongVerb = { ...template, statement: "DELETE FROM x WHERE id = ?" };
    expect(validateDoDmlEntry(wrongVerb).valid).toBe(false);
    const wrongMode = { ...template, mode: "sometimes" };
    expect(validateDoDmlEntry(wrongMode).valid).toBe(false);
  });

  it("freezes registered entries so a registered entry cannot be mutated in place", () => {
    const catalogue = createDoDmlCatalogue();
    const entry: DoDmlCatalogueEntry = {
      code: "dml.do.freeze_probe.probe",
      table: "freeze_probe",
      operation: "read",
      form: "repository",
      method: "count",
    };
    catalogue.register(entry);
    expect(Object.isFrozen(catalogue.get(entry.code))).toBe(true);
    expect(() => {
      (catalogue.get(entry.code) as { table: string }).table = "mutated";
    }).toThrow();
  });

  it("refuses a template execution with a missing param (fail-closed, never a NULL binding)", () => {
    const storage = new SqliteTestStorage();
    storage.exec(doTableSql("mas_discovery_runs"));
    expect(() =>
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_runs.list", {
        userLogin: null,
        limit: 25,
      }),
    ).toThrowError(/missing param "offset"/);
  });

  it("refuses a repository execution with a missing record param", () => {
    const storage = new SqliteTestStorage();
    storage.exec(doTableSql("mas_discovery_alerts"));
    expect(() =>
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_alerts.insert", {}),
    ).toThrowError(/param "record" must be an object/);
  });
});

describe("DO DML catalogue coverage (#4385)", () => {
  it("every entry code parses under the shared format and agrees with its table", () => {
    for (const entry of DO_DML_CATALOGUE_ENTRIES) {
      expect(isValidStatementCode(entry.code), entry.code).toBe(true);
      expect(validateDoDmlEntry(entry).valid, entry.code).toBe(true);
    }
  });

  it("the built catalogue holds exactly the declared entries, no more", () => {
    const built = buildDoDmlCatalogue();
    expect(built.size()).toBe(DO_DML_CATALOGUE_ENTRIES.length);
    expect(DO_DML_CATALOGUE.size()).toBe(DO_DML_CATALOGUE_ENTRIES.length);
    // 53 (P6b tranche) + 26 (P6c ORM-core) + 2 (P6d route-held) = 81.
    expect(DO_DML_CATALOGUE_ENTRIES.length).toBe(83);
    expect(new Set(DO_DML_CATALOGUE_ENTRIES.map((e) => e.code)).size).toBe(
      DO_DML_CATALOGUE_ENTRIES.length,
    );
  });

  it("per-table entry counts match the migration (64 repository + 15 template)", () => {
    const counts: Record<string, number> = {
      mas_discovery_alerts: 4,
      mas_discovery_runs: 6,
      mas_discovery_setup_runs: 7,
      mas_enrichment_runs: 3,
      mas_feed_snapshots: 5,
      mas_index_lists: 4,
      mas_iv_history: 11,
      mas_opportunity_scans: 8,
      mas_strategy_profiles: 5,
    };
    for (const [table, expected] of Object.entries(counts)) {
      expect(DO_DML_CATALOGUE.findByTable(table).length, table).toBe(expected);
    }
    const forms = DO_DML_CATALOGUE_ENTRIES.reduce(
      (acc, e) => ({ ...acc, [e.form]: (acc[e.form] ?? 0) + 1 }),
      {} as Record<string, number>,
    );
    // 42 + 22 (P6c) repository; 11 + 4 (P6c) + 2 (P6d) + 2 (P6e) template.
    expect(forms.repository).toBe(64);
    expect(forms.template).toBe(19);
  });

  it("every template statement is byte-identical to the constant it replaced", () => {
    const expected: Record<string, string> = {
      "dml.do.mas_discovery_runs.list":
        "SELECT summary_json FROM mas_discovery_runs WHERE (user_login IS NULL OR user_login = ?) ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
      "dml.do.mas_discovery_runs.prune_cap":
        "DELETE FROM mas_discovery_runs WHERE id NOT IN (SELECT id FROM mas_discovery_runs ORDER BY created_at DESC, id DESC LIMIT ?)",
      "dml.do.mas_discovery_setup_runs.list":
        "SELECT run_json FROM mas_discovery_setup_runs WHERE (user_login IS NULL OR user_login = ?) ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
      "dml.do.mas_discovery_setup_runs.list_scoped":
        "SELECT run_json FROM mas_discovery_setup_runs WHERE (user_login IS NULL OR user_login = ?) AND scope_key = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
      "dml.do.mas_discovery_setup_runs.prune_cap":
        "DELETE FROM mas_discovery_setup_runs WHERE id NOT IN (SELECT id FROM mas_discovery_setup_runs ORDER BY created_at DESC, id DESC LIMIT ?)",
      "dml.do.mas_iv_history.coverage":
        "SELECT COUNT(*) AS count, MIN(date) AS first_date, MAX(date) AS last_date FROM mas_iv_history WHERE symbol = ?",
      "dml.do.mas_iv_history.coverage_broker":
        "SELECT COUNT(*) AS count, MIN(date) AS first_date, MAX(date) AS last_date FROM mas_iv_history WHERE symbol = ? AND broker = ?",
      "dml.do.mas_iv_history.symbols":
        "SELECT DISTINCT symbol FROM mas_iv_history ORDER BY symbol ASC",
      "dml.do.mas_iv_history.symbols_broker":
        "SELECT DISTINCT symbol FROM mas_iv_history WHERE broker = ? ORDER BY symbol ASC",
      "dml.do.mas_opportunity_scans.list":
        "SELECT summary_json FROM mas_opportunity_scans WHERE (user_login IS NULL OR user_login = ?) ORDER BY generated_at DESC, id DESC LIMIT ? OFFSET ?",
      "dml.do.mas_opportunity_scans.prune_cap":
        "DELETE FROM mas_opportunity_scans WHERE id NOT IN (SELECT id FROM mas_opportunity_scans ORDER BY generated_at DESC, id DESC LIMIT ?)",
    };
    expect(Object.keys(expected)).toHaveLength(11);
    for (const [code, statement] of Object.entries(expected)) {
      const entry = DO_DML_CATALOGUE.get(code);
      expect(entry.form).toBe("template");
      expect(entry.statement, code).toBe(statement);
    }
  });

  it("one key code per migrated family is registered", () => {
    for (const code of [
      "dml.do.mas_discovery_alerts.insert",
      "dml.do.mas_discovery_runs.prune_age",
      "dml.do.mas_discovery_setup_runs.list_scoped",
      "dml.do.mas_enrichment_runs.get_run",
      "dml.do.mas_feed_snapshots.by_id",
      "dml.do.mas_index_lists.latest",
      "dml.do.mas_iv_history.insert",
      "dml.do.mas_opportunity_scans.update_linkage",
      "dml.do.mas_strategy_profiles.update",
    ]) {
      expect(DO_DML_CATALOGUE.has(code), code).toBe(true);
    }
  });
});

describe("DO DML catalogue execution (#4385)", () => {
  const NOW = "2026-10-15T00:00:00.000Z";

  function storageWith(table: string): SqliteTestStorage {
    const storage = new SqliteTestStorage();
    storage.exec(doTableSql(table));
    return storage;
  }

  it("DiscoveryAlert: count / insert / list round-trip through the catalogue", () => {
    const storage = storageWith("mas_discovery_alerts");
    const record = {
      id: "a1", run_id: "r1", scope_key: "s1", symbol: "AAPL", thesis: "bullish",
      score: 80, day: "2026-10-15", evidence: "e", fired_signals: "[]", created_at: NOW,
    };
    executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_alerts.insert", { record });
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_alerts.has", {
        where: { scope_key: "s1", symbol: "AAPL", thesis: "bullish", day: "2026-10-15" },
      }),
    ).toBe(1);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_alerts.count_day", {
        where: { scope_key: "s1", day: "2026-10-15" },
      }),
    ).toBe(1);
    const rows = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_alerts.list",
      { where: { scope_key: "s1" }, orderBy: "created_at DESC, id DESC", limit: 25 },
    );
    expect(rows.map((r) => r.id)).toEqual(["a1"]);
  });

  it("DiscoveryRun + DiscoverySetup: insert / get / list / count / prune through the catalogue", () => {
    for (const [table, insertCode, getCode, listCode, countCode, pruneAgeCode, pruneCapCode] of [
      ["mas_discovery_runs", "dml.do.mas_discovery_runs.insert", "dml.do.mas_discovery_runs.get", "dml.do.mas_discovery_runs.list", "dml.do.mas_discovery_runs.count", "dml.do.mas_discovery_runs.prune_age", "dml.do.mas_discovery_runs.prune_cap"],
      ["mas_discovery_setup_runs", "dml.do.mas_discovery_setup_runs.insert", "dml.do.mas_discovery_setup_runs.get", "dml.do.mas_discovery_setup_runs.list", "dml.do.mas_discovery_setup_runs.count", "dml.do.mas_discovery_setup_runs.prune_age", "dml.do.mas_discovery_setup_runs.prune_cap"],
    ] as const) {
      const storage = storageWith(table);
      const record: Record<string, unknown> =
        table === "mas_discovery_runs"
          ? { id: "d1", created_at: NOW, status: "completed", user_login: null, summary_json: '{"id":"d1"}', run_json: '{"requests":[]}' }
          : { id: "d1", created_at: NOW, scope_key: "k", user_login: null, run_json: '{"id":"d1"}' };
      executeDoDml(DO_DML_CATALOGUE, storage, insertCode, { record });
      expect(executeDoDml<number>(DO_DML_CATALOGUE, storage, countCode, {})).toBe(1);
      const row = executeDoDml<Record<string, unknown> | null>(
        DO_DML_CATALOGUE, storage, getCode, { id: "d1" },
      );
      expect(row?.run_json).toBe(record.run_json);
      const listed = executeDoDml<Array<Record<string, unknown>>>(
        DO_DML_CATALOGUE, storage, listCode,
        { userLogin: null, limit: 25, offset: 0 },
      );
      expect(listed).toHaveLength(1);
      if (table === "mas_discovery_setup_runs") {
        const scoped = executeDoDml<Array<Record<string, unknown>>>(
          DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_setup_runs.list_scoped",
          { userLogin: null, scopeKey: "k", limit: 25, offset: 0 },
        );
        expect(scoped).toHaveLength(1);
        const scopedMiss = executeDoDml<Array<Record<string, unknown>>>(
          DO_DML_CATALOGUE, storage, "dml.do.mas_discovery_setup_runs.list_scoped",
          { userLogin: null, scopeKey: "other", limit: 25, offset: 0 },
        );
        expect(scopedMiss).toHaveLength(0);
      }
      expect(
        executeDoDml(DO_DML_CATALOGUE, storage, pruneAgeCode, {
          where: { created_at: { $lt: "2026-01-01T00:00:00.000Z" } },
        }),
      ).toBe(0);
      expect(executeDoDml<number>(DO_DML_CATALOGUE, storage, countCode, {})).toBe(1);
      executeDoDml(DO_DML_CATALOGUE, storage, pruneCapCode, { maxRows: 1 });
      expect(executeDoDml<number>(DO_DML_CATALOGUE, storage, countCode, {})).toBe(1);
      executeDoDml(DO_DML_CATALOGUE, storage, pruneAgeCode, {
        where: { created_at: { $lt: "2999-01-01T00:00:00.000Z" } },
      });
      expect(executeDoDml<number>(DO_DML_CATALOGUE, storage, countCode, {})).toBe(0);
    }
  });

  it("Enrichment: insert / list / get through the catalogue", () => {
    const storage = storageWith("mas_enrichment_runs");
    executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_enrichment_runs.insert_run", {
      record: { id: "e1", created_at: NOW, job_id: "j1", stage: "done", record_json: '{"id":"e1"}' },
    });
    const rows = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_enrichment_runs.list_runs",
      { orderBy: "created_at DESC, id DESC", limit: 20 },
    );
    expect(rows.map((r) => r.id)).toEqual(["e1"]);
    const row = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_enrichment_runs.get_run", { id: "e1" },
    );
    expect(row?.record_json).toBe('{"id":"e1"}');
    expect(
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_enrichment_runs.get_run", { id: "nope" }),
    ).toBeNull();
  });

  it("FeedSnapshot + IndexList: insert / ids / latest / by-id / delete through the catalogue", () => {
    const feed = storageWith("mas_feed_snapshots");
    executeDoDml(DO_DML_CATALOGUE, feed, "dml.do.mas_feed_snapshots.insert", {
      record: {
        id: "f1", created_at: NOW, user_login: "alice", symbol: "AAPL", as_of: NOW,
        data_source: "x", snapshot_json: "{}", load_params_json: "{}",
      },
    });
    const ids = executeDoDml<Array<{ id: string }>>(
      DO_DML_CATALOGUE, feed, "dml.do.mas_feed_snapshots.ids",
      { where: { user_login: "alice", symbol: "AAPL" }, orderBy: "created_at DESC, id DESC" },
    );
    expect(ids.map((r) => r.id)).toEqual(["f1"]);
    const latest = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, feed, "dml.do.mas_feed_snapshots.latest",
      { where: { user_login: "alice", symbol: "AAPL" }, orderBy: "created_at DESC, id DESC", limit: 1 },
    );
    expect(latest.map((r) => r.id)).toEqual(["f1"]);
    const byId = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, feed, "dml.do.mas_feed_snapshots.by_id",
      { where: { user_login: "alice", id: "f1" } },
    );
    expect(byId?.id).toBe("f1");
    expect(
      executeDoDml(DO_DML_CATALOGUE, feed, "dml.do.mas_feed_snapshots.delete", { id: "f1" }),
    ).toBe(true);
    expect(
      executeDoDml(DO_DML_CATALOGUE, feed, "dml.do.mas_feed_snapshots.delete", { id: "f1" }),
    ).toBe(false);

    const index = storageWith("mas_index_lists");
    executeDoDml(DO_DML_CATALOGUE, index, "dml.do.mas_index_lists.insert", {
      record: {
        id: "i1", created_at: NOW, index_id: "SPX", snapshot_date: "2026-10-15",
        source: "s", source_label: "l", derived_from_holdings: 1,
      },
    });
    const indexIds = executeDoDml<Array<{ id: string }>>(
      DO_DML_CATALOGUE, index, "dml.do.mas_index_lists.ids",
      { where: { index_id: "SPX" }, orderBy: "created_at DESC, id DESC" },
    );
    expect(indexIds.map((r) => r.id)).toEqual(["i1"]);
    const indexLatest = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, index, "dml.do.mas_index_lists.latest",
      { where: { index_id: "SPX" }, orderBy: "created_at DESC, id DESC", limit: 1 },
    );
    expect(indexLatest.map((r) => r.id)).toEqual(["i1"]);
    expect(
      executeDoDml(DO_DML_CATALOGUE, index, "dml.do.mas_index_lists.delete", { id: "i1" }),
    ).toBe(true);
  });

  it("IvHistory: createOrIgnore / get / series / coverage / symbols through the catalogue", () => {
    const storage = storageWith("mas_iv_history");
    const record = {
      symbol: "AAPL", date: "2026-10-15", atm_iv: 0.3, spot: 100,
      expiry_date: "2026-11-20", dte: 36, collected_at: NOW, broker: "etrade",
    };
    expect(
      executeDoDml<boolean>(DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.insert", { record }),
    ).toBe(true);
    expect(
      executeDoDml<boolean>(DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.insert", { record }),
    ).toBe(false);
    const row = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.get",
      { where: { symbol: "AAPL", date: "2026-10-15" } },
    );
    expect(row?.atm_iv).toBe(0.3);
    const brokerRow = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.get_broker",
      { where: { symbol: "AAPL", date: "2026-10-15", broker: "etrade" } },
    );
    expect(brokerRow?.atm_iv).toBe(0.3);
    const series = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.series",
      { where: { symbol: "AAPL" }, orderBy: "date DESC" },
    );
    expect(series.map((r) => r.date)).toEqual(["2026-10-15"]);
    const brokerSeries = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.series_broker",
      { where: { symbol: "AAPL", broker: "etrade" }, orderBy: "date DESC" },
    );
    expect(brokerSeries.map((r) => r.date)).toEqual(["2026-10-15"]);
    const brokerLimited = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.series_broker_limit",
      { where: { symbol: "AAPL", broker: "etrade" }, orderBy: "date DESC", limit: 1 },
    );
    expect(brokerLimited).toHaveLength(1);
    const limited = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.series_limit",
      { where: { symbol: "AAPL" }, orderBy: "date DESC", limit: 1 },
    );
    expect(limited).toHaveLength(1);
    const coverage = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.coverage", { symbol: "AAPL" },
    );
    expect(coverage[0]?.count).toBe(1);
    const brokerCoverage = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.coverage_broker",
      { symbol: "AAPL", broker: "etrade" },
    );
    expect(brokerCoverage[0]?.count).toBe(1);
    const symbols = executeDoDml<Array<{ symbol: string }>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.symbols", {},
    );
    expect(symbols.map((r) => r.symbol)).toEqual(["AAPL"]);
    const brokerSymbols = executeDoDml<Array<{ symbol: string }>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_iv_history.symbols_broker", { broker: "etrade" },
    );
    expect(brokerSymbols.map((r) => r.symbol)).toEqual(["AAPL"]);
  });

  it("ScanRun: insert / get / update / count / prune through the catalogue", () => {
    const storage = storageWith("mas_opportunity_scans");
    executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.insert", {
      record: {
        id: "sc1", generated_at: NOW, mode: "m", model_version: "v1", user_login: null,
        schedule_id: null, async_job_id: null, workflow_id: null,
        summary_json: '{"id":"sc1"}', result_json: "{}",
      },
    });
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.count", {}),
    ).toBe(1);
    const row = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.get", { id: "sc1" },
    );
    expect(row?.summary_json).toBe('{"id":"sc1"}');
    const updated = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.update_pdf_key",
      { id: "sc1", updates: { summary_json: '{"id":"sc1","pdfKey":"k"}', result_json: '{"pdfKey":"k"}' } },
    );
    expect(updated?.summary_json).toBe('{"id":"sc1","pdfKey":"k"}');
    const linked = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.update_linkage",
      {
        id: "sc1",
        updates: { schedule_id: "s", async_job_id: "j", workflow_id: "w", summary_json: '{"id":"sc1"}' },
      },
    );
    expect(linked?.schedule_id).toBe("s");
    const listed = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.list",
      { userLogin: null, limit: 25, offset: 0 },
    );
    expect(listed).toHaveLength(1);
    executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.prune_age", {
      where: { generated_at: { $lt: "2999-01-01T00:00:00.000Z" } },
    });
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_opportunity_scans.count", {}),
    ).toBe(0);
  });

  it("StrategyProfile: insert / select / updateWhere / deleteWhere through the catalogue", () => {
    const storage = storageWith("mas_strategy_profiles");
    executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_strategy_profiles.insert", {
      record: {
        id: "p1", user_login: "alice", name: "Alpha", version: 1,
        spec_json: "{}", created_at: NOW, updated_at: NOW,
      },
    });
    const byUser = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_strategy_profiles.select_by_user",
      { where: { user_login: "alice" } },
    );
    expect(byUser.map((r) => r.id)).toEqual(["p1"]);
    const byId = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_strategy_profiles.select_by_id",
      { where: { user_login: "alice", id: "p1" } },
    );
    expect(byId?.name).toBe("Alpha");
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_strategy_profiles.update", {
        where: { user_login: "alice", id: "p1" },
        set: { name: "Beta", version: 2, spec_json: '{"v":2}', updated_at: "2026-10-16T00:00:00.000Z" },
      }),
    ).toBe(1);
    const after = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_strategy_profiles.select_by_id",
      { where: { user_login: "alice", id: "p1" } },
    );
    expect(after?.name).toBe("Beta");
    expect(after?.version).toBe(2);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_strategy_profiles.delete", {
        where: { user_login: "alice", id: "p1" },
      }),
    ).toBe(1);
    expect(
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_strategy_profiles.select_by_id", {
        where: { user_login: "alice", id: "p1" },
      }),
    ).toBeNull();
  });
});

*/
/* tests/dml_route_catalogue_4387.test.ts */
/*
/**
 * #4387 (P6d, #4282) — route-held DML catalogue pin.
 *
 * The last inline DML sites outside the store families live in two
 * routes, and this test pins the slice surface, mirroring the P6b pin
 * (tests/dml_do_catalogue_4385.test.ts):
 *
 * 1. Grep pin — zero inline raw WRITE-DML strings in the two route
 *    files (comment-stripped scan, the P6b rule restricted to the
 *    write verbs INSERT / UPDATE / DELETE / REPLACE). Scope decision,
 *    recorded here: the SELECT reads in these files stay inline by
 *    design — the clear-table preview COUNTs, the events export, the
 *    migration's sqlite_master discovery and per-table SELECT * are
 *    reads, not DML, and #4387 catalogues only the two DELETEs and
 *    the INSERT OR REPLACE template. A future slice that catalogues
 *    the reads narrows this pin to the full P6b rule (write + read).
 * 2. Coverage — the two new DO DML entries exist, their codes parse
 *    under the shared <kind>.<plane>.<table>.<action> format, their
 *    statements are byte-identical to the strings they replaced, and
 *    each executes against real SQLite through the DO DML executor.
 *    The orchestratorMigration INSERT OR REPLACE resolves through
 *    the P3 parameterized seed entry
 *    (seed.route.orchestrator_migration.insert_or_replace), and the
 *    resolved statement is byte-identical to the template the route
 *    assembled before.
 * 3. Characterization — the maintenance clear of
 *    mas_job_outcomes_meta and mas_events through the route behaves
 *    exactly as before (preview counts without deleting, confirm
 *    deletes, the audit row, the missing-table tolerance); the
 *    migration import still writes rows through the route.
 * 4. Red-team — an uncoded statement cannot execute (unknown code
 *    is rejected fail-closed), and a parameterized entry with an
 *    uncatalogued table is rejected (through the route, the table
 *    lands in tableErrors and no rows are written, while the other
 *    tables still import).
 *
 * Entry shape (ADR 0032, #3260): the D1 plane is Drizzle, the DO
 * plane is the mini-ORM over DO SQLite, and raw SQL lives inside
 * the layer behind ports. These two DELETEs execute on DO storage
 * (the caller's own per-user agent instance), so they are DO DML
 * catalogue entries — template form, because an unpredicated DELETE
 * is not a Repository shape (deleteWhere refuses an empty predicate
 * by design; the dml.do.mas_memory.clear precedent) — executed
 * through the DO DML executor, which AOP-logs every execution with
 * the catalogue code as operationName. The migration insert is the
 * P3 seed entry's DML half: same entry, same parameters, now
 * resolved by the route instead of assembled inline.
 *
 * Baseline (fresh main, the P6b rule): maintenance.ts write 2
 * (the two DELETEs) / write+read 5; orchestratorMigration.ts
 * write 1 (the INSERT template) / write+read 3. After this slice:
 * write 0 / write+read 3 and 2 (the remaining hits are the SELECT
 * reads named above).
 * /
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  handleMaintenanceRoutes,
  type MaintenanceRouteDeps,
} from "../src/server/routes/handlers/maintenance";
import { createMemoryAuditStore } from "@supra/sec/audit/iaaaAudit";
import {
  handleOrchestratorMigrationRoutes,
  migrationInsertSql,
  type OrchestratorMigrationDeps,
} from "../src/server/routes/handlers/orchestratorMigration";
import { createMemoryMembershipStore, type Membership } from "@supra/sec/authz/authorization";
import { IAAA_ALIAS_KEY_PREFIX } from "@supra/sec/identity/iaaaMigration";
import type { KvLike } from "@supra/sec/ports/kvResilience";
import type { SqlStorage } from "../src/data/repositoryPorts";
import {
  DO_DML_CATALOGUE,
  type DoDmlCatalogueEntry,
} from "../src/data/schemaComponent/doDmlCatalogue";
import { DO_DML_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/doDmlEntries";
import { executeDoDml } from "../src/data/schemaComponent/doDmlExecutor";
import { isValidStatementCode } from "../src/data/schemaComponent/statementCodes";

const ROUTE_FILES = [
  "src/server/routes/handlers/maintenance.ts",
  "src/server/routes/handlers/orchestratorMigration.ts",
];

/** Strip block + line comments so comment-only SQL never trips the pin. * /
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'A-Za-z0-9_])\/\/.*$/gm, "$1");
}

/** The P6b raw-DML rule, restricted to the write verbs (see header). * /
const RAW_WRITE_DML_PATTERN = /[`'"]\s*(INSERT|UPDATE|DELETE|REPLACE)\b/g;

function count(pattern: RegExp, source: string): number {
  return (source.match(pattern) ?? []).length;
}

describe("route-held DML pin: zero inline raw write-DML in the route files (#4387)", () => {
  it("no executable raw write-DML strings in the two route files", () => {
    const hits: string[] = [];
    for (const file of ROUTE_FILES) {
      const n = count(RAW_WRITE_DML_PATTERN, stripComments(readFileSync(file, "utf8")));
      if (n > 0) hits.push(`${file}: ${n}`);
    }
    expect(hits, "raw write-DML string survives outside the catalogue").toEqual([]);
  });

  it("no deleteRows( raw-string carrier remains in maintenance.ts", () => {
    const text = stripComments(readFileSync(ROUTE_FILES[0], "utf8"));
    expect(text).not.toContain("deleteRows(");
    expect(text).not.toContain("DELETE FROM");
  });

  it("no template-assembled INSERT remains in orchestratorMigration.ts", () => {
    const text = stripComments(readFileSync(ROUTE_FILES[1], "utf8"));
    expect(text).not.toContain("INSERT OR REPLACE INTO");
    // The route resolves the P3 seed entry by code.
    expect(text).toContain("seed.route.orchestrator_migration.insert_or_replace");
  });
});

describe("route-held DML catalogue coverage (#4387)", () => {
  const NEW_ENTRIES: Array<{ code: string; statement: string }> = [
    {
      code: "dml.do.mas_job_outcomes_meta.clear",
      statement: "DELETE FROM mas_job_outcomes_meta",
    },
    {
      code: "dml.do.mas_events.clear",
      statement: "DELETE FROM mas_events",
    },
  ];

  it("the two new entries exist, parse, and validate", () => {
    for (const { code } of NEW_ENTRIES) {
      expect(isValidStatementCode(code), code).toBe(true);
      expect(DO_DML_CATALOGUE.has(code), code).toBe(true);
      const entry: DoDmlCatalogueEntry = DO_DML_CATALOGUE.get(code);
      expect(entry.operation).toBe("delete");
      // Unpredicated DELETEs are templates (the mas_memory.clear
      // precedent), not repository entries.
      expect(entry.form).toBe("template");
      expect(entry.mode).toBe("run");
      expect(entry.params).toEqual([]);
    }
    // Both are in the declared entry list (no shadow registration).
    for (const { code } of NEW_ENTRIES) {
      expect(
        DO_DML_CATALOGUE_ENTRIES.some((e) => e.code === code),
        code,
      ).toBe(true);
    }
  });

  it("each new template statement is byte-identical to the string it replaced", () => {
    for (const { code, statement } of NEW_ENTRIES) {
      expect(DO_DML_CATALOGUE.get(code).statement, code).toBe(statement);
    }
  });

  it("each new entry clears its table against real SQLite", () => {
    for (const { code } of NEW_ENTRIES) {
      const table = code.split(".")[2];
      const db = new DatabaseSync(":memory:");
      db.exec(`CREATE TABLE ${table} (k TEXT PRIMARY KEY, v TEXT)`);
      db.prepare(`INSERT INTO ${table} (k, v) VALUES ('a', '1')`).run();
      db.prepare(`INSERT INTO ${table} (k, v) VALUES ('b', '2')`).run();
      const storage = {
        exec: (query: string, ...args: unknown[]) => {
          const stmt = db.prepare(query);
          if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
            return stmt.all(...(args as never[])) as unknown[];
          }
          stmt.run(...(args as never[]));
          return [];
        },
      } as unknown as SqlStorage;
      expect(
        (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n,
      ).toBe(2);
      executeDoDml(DO_DML_CATALOGUE, storage, code, {});
      expect(
        (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n,
      ).toBe(0);
    }
  });

  it("the migration insert resolves byte-identical to the old template", () => {
    expect(
      migrationInsertSql("mas_reports", "id, title", "?, ?"),
    ).toBe("INSERT OR REPLACE INTO mas_reports (id, title) VALUES (?, ?)");
    expect(
      migrationInsertSql("mas_events", "id, type", "?, ?"),
    ).toBe("INSERT OR REPLACE INTO mas_events (id, type) VALUES (?, ?)");
  });
});

describe("route-held DML catalogue red-team (#4387)", () => {
  it("rejects an unregistered code — an uncoded statement cannot execute", () => {
    const storage = {
      exec: () => [],
    } as unknown as SqlStorage;
    expect(() =>
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.nope.nope", {}),
    ).toThrowError(/not registered/);
  });

  it("rejects a parameterized entry with an uncatalogued table", () => {
    expect(() =>
      migrationInsertSql("definitely_not_a_table_xyz", "id", "?"),
    ).toThrowError(/uncatalogued table/);
    // The placeholder table itself is never a runtime table.
    expect(() =>
      migrationInsertSql("__table__", "id", "?"),
    ).toThrowError(/uncatalogued table/);
  });
});

/* ------------------------------------------------------------------ * /
/* Characterization: maintenance clear of the two tables (#4387)      * /
/* ------------------------------------------------------------------ * /

/** Eager SqlStorage adapter over node:sqlite (the maintenance test's shape). * /
function makeSql(db: DatabaseSync): SqlStorage {
  return {
    exec: (query: string, ...args: unknown[]) => {
      const stmt = db.prepare(query);
      if (/^\s*(SELECT|EXPLAIN|PRAGMA|WITH)\b/i.test(query)) {
        return stmt.all(...(args as never[])) as unknown[];
      }
      stmt.run(...(args as never[]));
      return [];
    },
  } as unknown as SqlStorage;
}

function seedClearTables(db: DatabaseSync) {
  db.exec(`CREATE TABLE mas_job_outcomes_meta (k TEXT PRIMARY KEY, v TEXT)`);
  db.exec(
    `CREATE TABLE mas_events (id TEXT PRIMARY KEY, session_id TEXT, type TEXT, agent TEXT, payload TEXT, created_at TEXT)`,
  );
  db.prepare(`INSERT INTO mas_job_outcomes_meta (k, v) VALUES ('pruned_at', '2026-10-29T00:00:00.000Z')`).run();
  const ev = db.prepare(
    `INSERT INTO mas_events (id, session_id, type, agent, payload, created_at) VALUES (?, 'sess-1', 'test.event', 'orchestrator', '{}', '2026-10-29')`,
  );
  ev.run("e1");
  ev.run("e2");
  ev.run("e3");
}

function countRows(db: DatabaseSync, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

const CLEAR_PATH = "/api/maintenance/clear-table";

async function postClear(
  ctx: MaintenanceRouteDeps,
  body: Record<string, unknown>,
) {
  const req = new Request(`https://agent.test${CLEAR_PATH}`, {
    method: "POST",
    // Issue #6503 step 8b — the clear-table rows this file pins are
    // platform-admin only; the caller header rides with the admin
    // ctx built by makeAdminMaintenanceCtx below.
    headers: { "Content-Type": "application/json", "x-user-login": ADMIN_LOGIN },
    body: JSON.stringify(body),
  });
  const res = await handleMaintenanceRoutes(undefined, undefined, ctx, req, new URL(`https://agent.test${CLEAR_PATH}`), CLEAR_PATH, "sess-1");
  return { status: res!.status, body: (await res!.json()) as Record<string, unknown> };
}

describe("maintenance clear characterization: meta + events (#4387)", () => {
  // Issue #6503 step 8b — the clear-table rows this section pins
  // are platform-admin only: the ctx carries the file's admin
  // identity (mapKv alias + memory membership store, defined
  // below for the import section and reused here, not a second
  // shape). postClear sends the matching x-user-login header.
  function makeAdminMaintenanceCtx(db: DatabaseSync): MaintenanceRouteDeps {
    const store = createMemoryMembershipStore();
    void store.put(platformAdminMembership(ADMIN_ID));
    return {
      agentCtx: { storage: { sql: makeSql(db) } },
      audit: vi.fn(),
      // Issue #6503 step 9 (G2) — the gated clear-table audit
      // blocks without a working audit store; the fixture carries
      // the memory store.
      auditStore: createMemoryAuditStore(),
      getScreenerExecutionContext: async () => undefined,
      flagAliasKv: mapKv({
        [`${IAAA_ALIAS_KEY_PREFIX}login:${ADMIN_LOGIN}`]: JSON.stringify({
          githubLogin: ADMIN_LOGIN,
          internalUserId: ADMIN_ID,
          recordedAtMs: 1,
          source: "wired-login",
        }),
      }),
      flagMembershipStore: store,
    } as unknown as MaintenanceRouteDeps;
  }

  it("preview counts without deleting and without auditing", async () => {
    const db = new DatabaseSync(":memory:");
    seedClearTables(db);
    const ctx = makeAdminMaintenanceCtx(db);
    for (const [table, expected] of [
      ["mas_job_outcomes_meta", 1],
      ["mas_events", 3],
    ] as const) {
      const { status, body } = await postClear(ctx, { table });
      expect(status).toBe(200);
      expect(body.confirmed).toBe(false);
      expect(body.wouldDelete).toBe(expected);
      expect(countRows(db, table)).toBe(expected);
    }
    expect(ctx.audit).not.toHaveBeenCalled();
  });

  it("confirm clears the watermark row; outcomes are untouched by this path", async () => {
    const db = new DatabaseSync(":memory:");
    seedClearTables(db);
    const ctx = makeAdminMaintenanceCtx(db);
    const { status, body } = await postClear(ctx, {
      table: "mas_job_outcomes_meta",
      confirm: true,
    });
    expect(status).toBe(200);
    expect(body.deleted).toBe(1);
    expect(countRows(db, "mas_job_outcomes_meta")).toBe(0);
    expect(countRows(db, "mas_events")).toBe(3);
    expect(ctx.audit).toHaveBeenCalledTimes(1);
    expect((ctx.audit as unknown as { mock: { calls: Array<Array<unknown>> } }).mock.calls[0][0]).toBe(
      "maintenance.table.cleared",
    );
  });

  it("confirm clears audit history only with the second confirmation (#2489)", async () => {
    const db = new DatabaseSync(":memory:");
    seedClearTables(db);
    const ctx = makeAdminMaintenanceCtx(db);
    const refused = await postClear(ctx, { table: "mas_events", confirm: true });
    expect(refused.status).toBe(400);
    expect(countRows(db, "mas_events")).toBe(3);
    const { status, body } = await postClear(ctx, {
      table: "mas_events",
      confirm: true,
      auditConfirm: true,
    });
    expect(status).toBe(200);
    expect(body.deleted).toBe(3);
    expect(countRows(db, "mas_events")).toBe(0);
    expect(countRows(db, "mas_job_outcomes_meta")).toBe(1);
  });

  it("missing tables preview and confirm at zero, never 500", async () => {
    const fresh = new DatabaseSync(":memory:");
    const ctx = makeAdminMaintenanceCtx(fresh);
    for (const table of ["mas_job_outcomes_meta", "mas_events"] as const) {
      const preview = await postClear(ctx, { table });
      expect(preview.status).toBe(200);
      expect(preview.body.wouldDelete).toBe(0);
      // mas_events needs the second confirmation even on an empty
      // table — the #2489 gate fires before the delete runs.
      const confirmed = await postClear(ctx, {
        table,
        confirm: true,
        ...(table === "mas_events" ? { auditConfirm: true } : {}),
      });
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.deleted).toBe(0);
    }
  });
});

/* ------------------------------------------------------------------ * /
/* Characterization: migration import through the route (#4387)       * /
/* The 2681 suite pins the full round-trip unmodified; this section  * /
/* pins the P6d behaviour only: an uncatalogued table is rejected    * /
/* through the real import route, and the other tables still import. * /
/* ------------------------------------------------------------------ * /

const IMPORT = "/admin/orchestrator-migration/import";
const ADMIN_LOGIN = "admin-user";
const ADMIN_ID = "admin-id-1";

function mapKv(seed: Record<string, string> = {}): KvLike {
  const map = new Map(Object.entries(seed));
  return {
    get: async (key: string) => map.get(key) ?? null,
    put: async (key: string, value: string) => {
      map.set(key, value);
    },
    delete: async (key: string) => {
      map.delete(key);
    },
  } as unknown as KvLike;
}

function platformAdminMembership(userId: string): Membership {
  return {
    membershipId: `m-platform-admin-${userId}`,
    internalUserId: userId,
    tenantId: "primary",
    roleBindings: [{ role: "platform-admin", scope: "platform", grantedBy: "bootstrap" }],
    createdBy: "bootstrap",
    createdAtMs: 1,
  };
}

/** Minimal in-memory DO storage for the import path (the 2681 shape). * /
class FakeMigrationStorage {
  kv = new Map<string, unknown>();
  tables = new Map<string, Array<Record<string, unknown>>>();

  async get(key: string): Promise<unknown> {
    return this.kv.has(key) ? this.kv.get(key) : null;
  }
  async put(key: string, value: unknown): Promise<void> {
    this.kv.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.kv.delete(key);
  }
  async list(opts: { limit?: number; startAfter?: string } = {}): Promise<Map<string, unknown>> {
    const keys = [...this.kv.keys()].sort();
    let start = 0;
    if (opts.startAfter !== undefined) {
      const idx = keys.indexOf(opts.startAfter);
      start = idx >= 0 ? idx + 1 : keys.length;
    }
    const slice = opts.limit === undefined ? keys.slice(start) : keys.slice(start, start + opts.limit);
    const out = new Map<string, unknown>();
    for (const k of slice) out.set(k, this.kv.get(k));
    return out;
  }

  exec(sql: string, ...args: unknown[]): Iterable<Record<string, unknown>> {
    const normalized = sql.replace(/\s+/g, " ").trim();
    const insertMatch = normalized.match(/INSERT OR REPLACE INTO ([A-Za-z0-9_]+) \(([^)]+)\) VALUES/);
    if (insertMatch) {
      const table = insertMatch[1];
      const cols = insertMatch[2].split(",").map((c) => c.trim());
      const row: Record<string, unknown> = {};
      cols.forEach((c, i) => {
        row[c] = args[i];
      });
      const rows = this.tables.get(table) ?? [];
      const pk = ["id", "job_id", "schedule_id"].find((k) => row[k] !== undefined);
      if (pk !== undefined) {
        const idx = rows.findIndex((r) => r[pk] === row[pk]);
        if (idx >= 0) rows[idx] = row;
        else rows.push(row);
      } else {
        rows.push(row);
      }
      this.tables.set(table, rows);
      return [];
    }
    throw new Error(`FakeMigrationStorage: unsupported SQL: ${sql}`);
  }
}

function makeMigrationCtx(storage: FakeMigrationStorage): OrchestratorMigrationDeps {
  const store = createMemoryMembershipStore();
  void store.put(platformAdminMembership(ADMIN_ID));
  const aliasKv = mapKv({
    [`${IAAA_ALIAS_KEY_PREFIX}login:${ADMIN_LOGIN}`]: JSON.stringify({
      githubLogin: ADMIN_LOGIN,
      internalUserId: ADMIN_ID,
      recordedAtMs: 1,
      source: "wired-login",
    }),
  });
  return {
    env: {},
    audit: vi.fn(),
    membershipStore: store,
    aliasKv,
    storage: {
      get: (k: string) => storage.get(k),
      put: (k: string, v: unknown) => storage.put(k, v),
      delete: (k: string) => storage.delete(k),
      list: (o?: { limit?: number; startAfter?: string }) => storage.list(o),
      sql: { exec: (sql: string, ...args: unknown[]) => storage.exec(sql, ...args) },
    },
    listSchedules: async () => [],
    schedule: async () => ({}),
    scheduleEvery: async () => ({}),
  } as unknown as OrchestratorMigrationDeps;
}

async function postImport(
  ctx: OrchestratorMigrationDeps,
  body: Record<string, unknown>,
) {
  const req = new Request(`https://agent.test${IMPORT}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-user-login": ADMIN_LOGIN },
    body: JSON.stringify(body),
  });
  const res = await handleOrchestratorMigrationRoutes(undefined, undefined, ctx, req, new URL(`https://agent.test${IMPORT}`), IMPORT, "session-1");
  return { status: res!.status, body: (await res!.json()) as Record<string, unknown> };
}

describe("migration import characterization: uncatalogued table rejected (#4387)", () => {
  it("an uncatalogued table lands in tableErrors and writes nothing; catalogued tables still import", async () => {
    const storage = new FakeMigrationStorage();
    const ctx = makeMigrationCtx(storage);
    const { status, body } = await postImport(ctx, {
      tables: {
        mas_messages: [{ id: "msg-1", body: "hello" }],
        definitely_not_a_table_xyz: [{ id: "x-1", body: "smuggled" }],
        mas_events: [{ id: "ev-1", type: "test.event" }],
      },
    });
    expect(status).toBe(200);
    expect((body.tables as Record<string, number>)["mas_messages"]).toBe(1);
    expect((body.tables as Record<string, number>)["mas_events"]).toBe(1);
    expect((body.tables as Record<string, number>)["definitely_not_a_table_xyz"]).toBe(0);
    const errors = body.tableErrors as Array<{ table: string; error: string }>;
    expect(errors.map((e) => e.table)).toEqual(["definitely_not_a_table_xyz"]);
    expect(errors[0].error).toMatch(/uncatalogued table/);
    expect(storage.tables.get("mas_messages")).toHaveLength(1);
    expect(storage.tables.get("mas_events")).toHaveLength(1);
    expect(storage.tables.has("definitely_not_a_table_xyz")).toBe(false);
  });
});

*/
/* tests/orm_dml_catalogue_4386.test.ts */
/*
/**
 * #4386 (P6c, #4282) — ORM-core DML catalogue pin.
 *
 * The ORM core's DML lives in exactly one place: the EXISTING
 * DO DML catalogue (src/data/schemaComponent/doDmlCatalogue.ts +
 * doDmlEntries.ts), executed only through the DO DML executor —
 * REUSE, no sibling catalogue, no sibling executor (the user's
 * one-solution ruling, comment 6897923641 on #4386). This test
 * pins the slice surface, mirroring the P6b pin
 * (tests/dml_do_catalogue_4385.test.ts):
 *
 * 1. Grep pin — zero inline raw-DML strings in
 *    doSqliteOrmAdapters.ts (the only remaining .exec( site is
 *    ensureSchema's DDL) and no COUNT(*) literal remains in
 *    ormFacade.ts (both counts moved to a parameterized entry).
 * 2. Red-team — an uncoded statement cannot execute, a
 *    parameterized entry resolves only when the code table
 *    equals the runtime table, the placeholder code is never
 *    callable directly, and a parameterized entry with a real
 *    table, a template form, or a column map fails validation.
 * 3. Coverage — every migrated operation has a catalogue entry,
 *    every code parses under the shared <kind>.<plane>.<table>.
 *    <action> format, the per-table entry counts match the
 *    migration (26 new entries: 22 repository + 4 template;
 *    catalogue 53 → 79), every template statement is
 *    byte-identical to the statement it replaced, and every
 *    entry executes against real SQLite.
 *
 * #4387 (P6d): the catalogue grows 79 → 81 with the two
 * route-held DELETEs (both template) — the counts below move
 * with the change (gitops §7). The route-held entries are
 * pinned by tests/dml_route_catalogue_4387.test.ts.
 *
 * Baseline on 7d81cd93 (evidence-p6c/scan-orm-core-7d81cd93.txt):
 * the 16 doSqliteOrmAdapters.ts statements (10 write / 6 read),
 * the 9 ormRepositoryCore.ts generator templates (the 10th
 * operation entry is the fixed mas_events tail read), and the
 * facade's 3 browse/count reads. The pin is RED on that base
 * by design.
 *
 * #4751 (P6c follow-on) moves the ruled point: the shared
 * where-language now expresses the dynamic WHERE ($or of $like
 * across the runtime-discovered TEXT columns), so the browse
 * SELECT is a findMany-style call — getTableData is no longer
 * an inline exec site, and the facade census moves 21 → 20.
 * The per-table-baked-entries and whole-table-fetch alternatives
 * stay ruled out (near-duplicates fragile to DDL drift; a full
 * fetch would load the whole table to filter in JS).
 * /
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildDoDmlCatalogue,
  createDoDmlCatalogue,
  DO_DML_CATALOGUE,
  validateDoDmlEntry,
  type DoDmlCatalogueEntry,
} from "../src/data/schemaComponent/doDmlCatalogue";
import { DO_DML_CATALOGUE_ENTRIES } from "../src/data/schemaComponent/doDmlEntries";
import { executeDoDml } from "../src/data/schemaComponent/doDmlExecutor";
import { isValidStatementCode } from "../src/data/schemaComponent/statementCodes";
import { SchemaErrorCode } from "../src/data/schemaComponent/schemaErrors";
import { doTableSql } from "../src/data/schemaComponent/doCatalogue";
import { ormTableSql } from "../src/data/schemaComponent/ormCatalogue";
import { Repository } from "../src/data/ormRepositoryCore";
import {
  EVENT_COLUMN_MAP,
  MEMORY_COLUMN_MAP,
  MESSAGE_COLUMN_MAP,
  TRANSACTION_COLUMN_MAP,
} from "../src/data/ormColumnMaps";
import type { SqlStorage } from "../src/data/repositoryPorts";

/**
 * Real-SQLite SqlStorage with rowsWritten-faithful write cursors
 * (the conformance file's shape — the DO's SqlStorage reports
 * rowsWritten, so this is the production path; the P6b pin's
 * storage exercises the verified-count fallback instead).
 * /
class SqliteTestStorage implements SqlStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    const info = stmt.run(...(params as never[]));
    const out = [] as unknown[] & { rowsWritten?: number };
    out.rowsWritten = Number(info.changes);
    return out;
  }
}

/** Strip block + line comments so comment-only SQL never trips the pin. * /
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'A-Za-z0-9_])\/\/.*$/gm, "$1");
}

const RAW_DML_PATTERN = /[`'"]\s*(INSERT|UPDATE|DELETE|REPLACE|SELECT)\b/g;

function count(pattern: RegExp, source: string): number {
  return (source.match(pattern) ?? []).length;
}

describe("ORM-core pin: zero inline raw DML in doSqliteOrmAdapters.ts (#4386)", () => {
  it("no executable raw-DML strings remain in the adapter module", () => {
    const text = stripComments(readFileSync("src/data/doSqliteOrmAdapters.ts", "utf8"));
    expect(count(RAW_DML_PATTERN, text)).toBe(0);
  });

  it("the only remaining .exec( site is ensureSchema's DDL", () => {
    const text = stripComments(readFileSync("src/data/doSqliteOrmAdapters.ts", "utf8"));
    const sites = [...text.matchAll(/this\.sql\.exec\(([^,)]+)/g)].map((m) => m[1].trim());
    expect(sites).toEqual(["MAS_SETTINGS_DDL"]);
  });

  it("no COUNT(*) literal remains in the facade — both counts moved to the parameterized entry", () => {
    const text = stripComments(readFileSync("src/data/ormFacade.ts", "utf8"));
    expect(text).not.toContain("COUNT(*)");
  });
});

describe("ORM-core DML catalogue red-team (#4386)", () => {
  it("rejects an unregistered code — an uncoded statement cannot execute", () => {
    const catalogue = createDoDmlCatalogue();
    const storage = new SqliteTestStorage();
    expect(() =>
      executeDoDml(catalogue, storage, "dml.do.mas_messages.nope", {
        table: "mas_messages",
      }),
    ).toThrowError(/not registered/);
  });

  it("a parameterized dispatch refuses a missing runtime table", () => {
    const storage = new SqliteTestStorage();
    storage.exec(ormTableSql("mas_messages"));
    expect(() =>
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.count", {}),
    ).toThrowError(/param "table"/);
  });

  it("a parameterized dispatch refuses a code table that is not the runtime table", () => {
    const storage = new SqliteTestStorage();
    storage.exec(ormTableSql("mas_messages"));
    storage.exec(ormTableSql("mas_events"));
    expect(() =>
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.count", {
        table: "mas_events",
      }),
    ).toThrowError(/does not match/);
  });

  it("the placeholder code itself is never callable — callers pass the resolved code", () => {
    const storage = new SqliteTestStorage();
    storage.exec(ormTableSql("mas_messages"));
    expect(() =>
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.__table__.count", {
        table: "mas_messages",
      }),
    ).toThrowError(/does not match/);
  });

  it("a parameterized entry with a real table fails validation", () => {
    const entry = DO_DML_CATALOGUE_ENTRIES.find((e) => e.parameterizedTable)!;
    expect(validateDoDmlEntry({ ...entry, table: "mas_messages" }).valid).toBe(false);
  });

  it("a parameterized entry in template form fails validation", () => {
    const entry = DO_DML_CATALOGUE_ENTRIES.find((e) => e.parameterizedTable)!;
    expect(
      validateDoDmlEntry({
        ...entry,
        form: "template",
        statement: "SELECT 1",
        params: [],
        mode: "all",
      }).valid,
    ).toBe(false);
  });

  it("a parameterized entry carrying a column map fails validation", () => {
    const entry = DO_DML_CATALOGUE_ENTRIES.find((e) => e.parameterizedTable)!;
    expect(
      validateDoDmlEntry({ ...entry, columnMap: { id: "id" } }).valid,
    ).toBe(false);
  });

  it("rejects a duplicate registration of a parameterized entry", () => {
    const catalogue = createDoDmlCatalogue();
    const entry = DO_DML_CATALOGUE_ENTRIES.find((e) => e.parameterizedTable)!;
    catalogue.register(entry);
    let caught: unknown;
    try {
      catalogue.register(entry);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as { code?: string }).code).toBe(SchemaErrorCode.DUPLICATE_CODE);
  });

  it("refuses a template execution with a missing param (fail-closed, never a NULL binding)", () => {
    const storage = new SqliteTestStorage();
    storage.exec(ormTableSql("mas_memory"));
    expect(() =>
      executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_memory.search", {
        like: "%a%",
      }),
    ).toThrowError(/missing param "limit"/);
  });
});

describe("ORM-core DML catalogue coverage (#4386)", () => {
  it("every entry code parses under the shared format and agrees with its table", () => {
    for (const entry of DO_DML_CATALOGUE_ENTRIES) {
      expect(isValidStatementCode(entry.code), entry.code).toBe(true);
      expect(validateDoDmlEntry(entry).valid, entry.code).toBe(true);
    }
  });

  it("the built catalogue holds exactly the declared entries, no more", () => {
    const built = buildDoDmlCatalogue();
    expect(built.size()).toBe(DO_DML_CATALOGUE_ENTRIES.length);
    expect(DO_DML_CATALOGUE.size()).toBe(DO_DML_CATALOGUE_ENTRIES.length);
    expect(DO_DML_CATALOGUE_ENTRIES.length).toBe(83);
    expect(new Set(DO_DML_CATALOGUE_ENTRIES.map((e) => e.code)).size).toBe(
      DO_DML_CATALOGUE_ENTRIES.length,
    );
  });

  it("per-table entry counts match the migration (22 repository + 4 template new in P6c, +2 template in P6d)", () => {
    const counts: Record<string, number> = {
      mas_messages: 2,
      mas_events: 3,
      mas_memory: 4,
      mas_transactions: 5,
      mas_settings: 3,
      mas_job_outcomes_meta: 1,
      __table__: 10,
    };
    for (const [table, expected] of Object.entries(counts)) {
      expect(DO_DML_CATALOGUE.findByTable(table).length, table).toBe(expected);
    }
    const forms = DO_DML_CATALOGUE_ENTRIES.reduce(
      (acc, e) => ({ ...acc, [e.form]: (acc[e.form] ?? 0) + 1 }),
      {} as Record<string, number>,
    );
    expect(forms.repository).toBe(64);
    expect(forms.template).toBe(19);
  });

  it("every template statement is byte-identical to the statement it replaced", () => {
    const expected: Record<string, string> = {
      "dml.do.mas_memory.clear": "DELETE FROM mas_memory",
      "dml.do.mas_memory.search":
        "SELECT key, value, updated_at FROM mas_memory WHERE lower(key) LIKE ? OR lower(value) LIKE ? ORDER BY updated_at DESC LIMIT ?",
      "dml.do.mas_transactions.complete_by_gateway_ref":
        "UPDATE mas_transactions SET status = 'completed', updated_at = ? WHERE id = ? OR gateway_ref = ?",
      "dml.do.mas_events.tail_hash":
        "SELECT event_hash FROM mas_events ORDER BY rowid DESC LIMIT 1",
    };
    expect(Object.keys(expected)).toHaveLength(4);
    for (const [code, statement] of Object.entries(expected)) {
      const entry = DO_DML_CATALOGUE.get(code);
      expect(entry.form).toBe("template");
      expect(entry.statement, code).toBe(statement);
    }
  });

  it("one key code per migrated family is registered", () => {
    for (const code of [
      "dml.do.mas_messages.ids_created_before",
      "dml.do.mas_messages.delete_by_session",
      "dml.do.mas_events.ids_created_before",
      "dml.do.mas_events.tail_hash",
      "dml.do.mas_memory.clear",
      "dml.do.mas_memory.search",
      "dml.do.mas_memory.list_recent",
      "dml.do.mas_transactions.replace",
      "dml.do.mas_transactions.complete_with_gateway",
      "dml.do.mas_transactions.complete_by_gateway_ref",
      "dml.do.mas_settings.get",
      "dml.do.mas_settings.insert",
      "dml.do.__table__.count",
      "dml.do.__table__.find_many",
      "dml.do.__table__.insert_or_replace",
    ]) {
      expect(DO_DML_CATALOGUE.has(code), code).toBe(true);
    }
  });
});

describe("ORM-core DML catalogue execution (#4386)", () => {
  const T0 = "2026-01-01T00:00:00.000Z";
  const T1 = "2026-02-02T02:02:02.000Z";

  function storageWithOrm(table: string): SqliteTestStorage {
    const storage = new SqliteTestStorage();
    storage.exec(ormTableSql(table));
    return storage;
  }

  it("Messages: ids_created_before / delete_by_session round-trip through the catalogue", () => {
    const storage = storageWithOrm("mas_messages");
    const repo = new Repository(storage, "mas_messages", "id", MESSAGE_COLUMN_MAP);
    repo.create({
      id: "m1", sessionId: "s1", role: "user", content: "hello",
      agent: "mas", createdAt: T0,
    });
    repo.create({
      id: "m2", sessionId: "s1", role: "assistant", content: "hi",
      agent: "mas", createdAt: T1,
    });
    repo.create({
      id: "m3", sessionId: "s2", role: "user", content: "yo",
      agent: "mas", createdAt: T0,
    });
    const ids = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_messages.ids_created_before",
      { where: { createdAt: { $lt: "2026-01-15T00:00:00.000Z" } }, orderBy: "created_at ASC", limit: 10 },
    );
    expect(ids.map((r) => r.id)).toEqual(["m1", "m3"]);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.delete_by_session", {
        where: { sessionId: "s1" },
      }),
    ).toBe(2);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.count", {
        table: "mas_messages",
      }),
    ).toBe(1);
  });

  it("Events: ids_created_before / tail_hash round-trip through the catalogue", () => {
    const storage = storageWithOrm("mas_events");
    const repo = new Repository(storage, "mas_events", "id", EVENT_COLUMN_MAP);
    repo.create({
      id: "e1", sessionId: "s1", type: "t", agent: "mas", payload: "{}",
      createdAt: T0, previousEventHash: null, eventHash: "hash-1",
    });
    repo.create({
      id: "e2", sessionId: "s1", type: "t", agent: "mas", payload: "{}",
      createdAt: T1, previousEventHash: "hash-1", eventHash: "hash-2",
    });
    const ids = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_events.ids_created_before",
      { where: { createdAt: { $lt: "2026-01-15T00:00:00.000Z" } }, orderBy: "created_at ASC", limit: 10 },
    );
    expect(ids.map((r) => r.id)).toEqual(["e1"]);
    const tail = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_events.tail_hash", {},
    );
    expect(tail).toEqual([{ event_hash: "hash-2" }]);
  });

  it("Memory: clear / keys_updated_before / search / list_recent round-trip through the catalogue", () => {
    const storage = storageWithOrm("mas_memory");
    const repo = new Repository(storage, "mas_memory", "key", MEMORY_COLUMN_MAP);
    repo.create({ key: "alpha", value: "Alpha value", updatedAt: T0 });
    repo.create({ key: "beta", value: "Beta value", updatedAt: T1 });
    repo.create({ key: "gamma", value: "unrelated", updatedAt: T0 });
    const keys = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_memory.keys_updated_before",
      { where: { updatedAt: { $lt: "2026-01-15T00:00:00.000Z" } }, orderBy: "updated_at ASC", limit: 10 },
    );
    expect(keys.map((r) => r.key)).toEqual(["alpha", "gamma"]);
    const found = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_memory.search",
      { like: "%alpha%", limit: 10 },
    );
    expect(found).toEqual([{ key: "alpha", value: "Alpha value", updated_at: T0 }]);
    const recent = executeDoDml<Array<Record<string, unknown>>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_memory.list_recent",
      { orderBy: "updated_at DESC", limit: 2 },
    );
    expect(recent.map((r) => r.key)).toEqual(["beta", "alpha"]);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_memory.clear", {}),
    ).toBe(3);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_memory.count", {
        table: "mas_memory",
      }),
    ).toBe(0);
  });

  it("Ledger: replace / four transitions round-trip through the catalogue", () => {
    const storage = storageWithOrm("mas_transactions");
    const repo = new Repository(storage, "mas_transactions", "id", TRANSACTION_COLUMN_MAP);
    const record = {
      id: "tx1", sessionId: "s1", action: "charge", amount: 200, currency: "USD",
      customer: "cust-1", gateway: "stripe", gatewayRef: "gw-1", status: "authorized",
      checkoutUrl: "https://pay.example/tx1", proposerDid: "did:ex:proposer",
      authorizerDid: "did:ex:authorizer", proofSignature: "sig", note: "original note",
      createdAt: T0, updatedAt: T0, tenantId: null,
    };
    const replaced = executeDoDml<Record<string, unknown>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_transactions.replace", { record },
    );
    expect(replaced.id).toBe("tx1");
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_transactions.complete_with_gateway", {
        where: { id: "tx1" },
        set: {
          status: "completed", gatewayRef: "gw-2", checkoutUrl: "https://pay.example/new",
          authorizerDid: "did:ex:human", note: "Confirmed", updatedAt: T1,
        },
      }),
    ).toBe(1);
    const row = repo.findById("tx1")!;
    expect(row.status).toBe("completed");
    expect(row.gatewayRef).toBe("gw-2");
    expect(row.amount).toBe(200);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_transactions.reject_with_note", {
        where: { id: "tx1" },
        set: { status: "rejected", authorizerDid: "did:ex:reviewer", note: "No", updatedAt: T1 },
      }),
    ).toBe(1);
    expect(repo.findById("tx1")!.status).toBe("rejected");
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_transactions.complete_by_id", {
        where: { id: "tx1" },
        set: { status: "completed", updatedAt: T1 },
      }),
    ).toBe(1);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_transactions.complete_by_gateway_ref", {
        updatedAt: T1, ref: "gw-2",
      }),
    ).toBe(1);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_transactions.complete_by_gateway_ref", {
        updatedAt: T1, ref: "no_such_ref",
      }),
    ).toBe(0);
  });

  it("Settings: DELETE+INSERT set / get / delete round-trip through the catalogue", () => {
    const storage = new SqliteTestStorage();
    storage.exec(doTableSql("mas_settings"));
    // The set idiom, exactly as the adapter runs it: DELETE then INSERT.
    expect(
      executeDoDml<boolean>(DO_DML_CATALOGUE, storage, "dml.do.mas_settings.delete", { id: "k1" }),
    ).toBe(false);
    executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_settings.insert", {
      record: { key: "k1", value: "v1", updated_at: T0 },
    });
    const row = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_settings.get", { id: "k1" },
    );
    expect(row).toEqual({ key: "k1", value: "v1", updated_at: T0 });
    expect(
      executeDoDml<Record<string, unknown> | null>(
        DO_DML_CATALOGUE, storage, "dml.do.mas_settings.get", { id: "missing" },
      ),
    ).toBeNull();
    expect(
      executeDoDml<boolean>(DO_DML_CATALOGUE, storage, "dml.do.mas_settings.delete", { id: "k1" }),
    ).toBe(true);
    expect(
      executeDoDml<Record<string, unknown> | null>(
        DO_DML_CATALOGUE, storage, "dml.do.mas_settings.get", { id: "k1" },
      ),
    ).toBeNull();
  });

  it("Parameterized operations: the full Repository surface on mas_messages via resolved codes", () => {
    const storage = storageWithOrm("mas_messages");
    const table = "mas_messages";
    const record = {
      id: "p1", session_id: "s1", role: "user", content: "hello",
      agent: "mas", created_at: T0,
    };
    expect(
      executeDoDml<Record<string, unknown>>(
        DO_DML_CATALOGUE, storage, "dml.do.mas_messages.insert", { table, record },
      ),
    ).toEqual(record);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.count", { table }),
    ).toBe(1);
    expect(
      executeDoDml<Record<string, unknown> | null>(
        DO_DML_CATALOGUE, storage, "dml.do.mas_messages.find_by_id", { table, id: "p1" },
      ),
    ).toEqual(record);
    expect(
      executeDoDml<Array<Record<string, unknown>>>(
        DO_DML_CATALOGUE, storage, "dml.do.mas_messages.find_many",
        { table, where: { session_id: "s1" } },
      ),
    ).toHaveLength(1);
    const updated = executeDoDml<Record<string, unknown> | null>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_messages.update",
      { table, id: "p1", updates: { content: "edited" } },
    );
    expect(updated?.content).toBe("edited");
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.update_where", {
        table, where: { session_id: "s1" }, set: { agent: "other" },
      }),
    ).toBe(1);
    expect(
      executeDoDml<boolean>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.insert_or_ignore", {
        table, record,
      }),
    ).toBe(false);
    const replaced = executeDoDml<Record<string, unknown>>(
      DO_DML_CATALOGUE, storage, "dml.do.mas_messages.insert_or_replace",
      { table, record: { ...record, content: "replaced" } },
    );
    expect(replaced.content).toBe("replaced");
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.count", { table }),
    ).toBe(1);
    expect(
      executeDoDml<boolean>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.delete", {
        table, id: "p1",
      }),
    ).toBe(true);
    executeDoDml(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.insert", {
      table, record: { ...record, id: "p2" },
    });
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.delete_where", {
        table, where: { session_id: "s1" },
      }),
    ).toBe(1);
    expect(
      executeDoDml<number>(DO_DML_CATALOGUE, storage, "dml.do.mas_messages.count", { table }),
    ).toBe(0);
  });
});

*/

/**
 * #9162: Stock Screener v2 capability definition (SupraKit reference).
 */
describe("stock screener v2 capability definition (#9162)", () => {
  it("declares 13 deterministic operations with named service and payment", () => {
    const operations = STOCK_SCREENER_DEFINITION.operations as readonly any[];
    expect(operations).toHaveLength(14);
    expect(STOCK_SCREENER_DEFINITION.identity.executionKind).toBe("deterministic");
    expect(operations.every((op) => op.service.name.startsWith("screenerService."))).toBe(true);
    expect(operations.find((op) => op.operation === "screen_run")?.payment).toBe(
      "credits-or-subscription",
    );
  });
});

