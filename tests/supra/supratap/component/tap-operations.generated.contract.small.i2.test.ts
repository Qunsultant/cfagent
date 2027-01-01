import { describe, expect, it } from "vitest";
import { GENERATED_OPERATION_DOORS } from "../../../../src/supra/suprareg/operations.generated";
import {
  existsSync,
  readFileSync,
  existsSync as existsSync7827,
} from "node:fs";
import {
  createIndexListStrategy,
  executeIndexListRefreshJob,
  expandIndexGroup,
  indicesForRefreshOperation,
  INDEX_LIST_ADAPTER_KINDS,
  type IndexListStrategy,
} from "@supra/tap";
import { indexListRefreshInputSchema } from "@supra/tap/doors";
import { FEED_JOB_SEEDS } from "../../../../src/supra/supratap/seeds/feedJobs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

/**
 * Generated mirrored contract (#8621): cases generated from the one
 * SUPRATAP_OPERATIONS definitions (#7800) — uniform fields and
 * generated doors manifest parity.
 */

import { SUPRATAP_OPERATIONS } from "../../../../src/supra/supratap/operations";

describe("tap operations generated contract (#7800/#8621)", () => {
  it.each(SUPRATAP_OPERATIONS.map((op) => [op.operation, op] as const))(
    "%s carries uniform fields and a generated door",
    (_name, op) => {
      expect(op.capability).toBeTruthy();
      expect(op.slug).toBeTruthy();
      expect(op.source).toContain("SUPRATAP_OPERATIONS");
      const door = GENERATED_OPERATION_DOORS.find(
        (d) => d.api.name === op.apiName,
      );
      expect(door?.mcp.name).toBe(op.mcpName);
      expect(door?.api.path).toBe(op.path);
    },
  );
});

/**
 * #8045 — one parameterized index-list job (owner GoF direction).
 * Template Method skeleton in core, Strategy port in ports, provider
 * adapters as-is, Factory from seed adapterKind, one Zod door
 * definition generating api_/mcp_ surfaces. No command layer;
 * parameters live in seed definitions.
 */

const root = new URL("../../../..", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${root}${p}`, "utf8");

function membership(index: string, n: number) {
  return {
    index,
    snapshotDate: "2026-12-20",
    symbols: Array.from({ length: n }, (_, i) => ({ symbol: `S${i}` })),
    source: "test",
    sourceLabel: "test",
    derivedFromHoldings: false,
  };
}

describe("#8045 parameterized index-list job", () => {
  it("standard structure complete with real code in Supra folders", () => {
    for (const p of [
      "src/supra/supratap/core/indexListJob.ts",
      "src/supra/supratap/core/indexListProducer.ts",
      "src/supra/supratap/ports/indexListStrategy.ts",
      "src/supra/supratap/adapters/providers/wikipedia/indexHtmlFetcher.ts",
      "src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts",
      "src/supra/supratap/doors/index.ts",
      "src/supra/supratap/seeds/feedJobs.ts",
      "src/supra/supratap/operations.ts",
      "src/supra/supratap/operations/indexListOperation.ts",
      "src/supra/supratap/operations/manualSurfaceOperations.ts",
      "src/supra/supratap/index.ts",
    ])
      expect(existsSync(`${root}${p}`), p).toBe(true);
    // services remainder delegates only (iShares section stays for #8040)
    const svc = read("src/services/indexListJob.ts");
    expect(svc).not.toContain("executeIndexListRefreshJob(args");
    expect(svc).not.toContain("fetchWikipediaIndexHtml(url");
    // #7827: the services shim is gone; the adapter home is the one definition.
    expect(existsSync(`${root}src/services/nasdaqListings.ts`)).toBe(false);
  });

  it("one Zod door definition generates api_/mcp_ identical remainder", () => {
    const indexListOps = SUPRATAP_OPERATIONS.filter(
      (candidate) => candidate.operation === "index_list_refresh",
    );
    expect(indexListOps).toHaveLength(1);
    const op = indexListOps[0];
    expect(op.apiName).toBe("api_tap_index_list_refresh");
    expect(op.mcpName).toBe("mcp_tap_index_list_refresh");
    expect(
      indexListRefreshInputSchema.parse({
        operation: "index.refresh_wikipedia",
      }),
    ).toEqual({
      operation: "index.refresh_wikipedia",
    });
    expect(() =>
      indexListRefreshInputSchema.parse({ operation: "index.nope" }),
    ).toThrow();
    expect(indicesForRefreshOperation("index.refresh_wikipedia")).toContain(
      "sector-energy",
    );
    expect(() => indicesForRefreshOperation("index.nope")).toThrow(
      /Unknown index refresh operation/,
    );
  });

  it("seed rows carry parameters: adapterKind + freshness + indices", () => {
    const universe = FEED_JOB_SEEDS.filter((j) => j.dataset === "universe");
    expect(universe.map((j) => j.adapterKind)).toEqual([
      "wikipedia",
      "ishares-holdings",
      "nasdaq-listings",
    ]);
    for (const row of universe) {
      expect(row.freshnessDays).toBeGreaterThan(0);
      expect(row.indices?.length).toBeGreaterThan(0);
    }
  });

  it("composite groups expand deduped; russell3000 stays one union leaf", () => {
    expect(expandIndexGroup(["sp500", "sp500", "dow"])).toEqual([
      "sp500",
      "dow",
    ]);
    expect(indicesForRefreshOperation("index.refresh_holdings")).toEqual([
      "russell2000",
      "russell1000",
      "russell3000",
    ]);
  });

  it("factory resolves seed adapterKind, refuses unknown named", async () => {
    expect(INDEX_LIST_ADAPTER_KINDS).toContain("wikipedia");
    expect(INDEX_LIST_ADAPTER_KINDS).toContain("nasdaq-listings");
    const wiki: IndexListStrategy = {
      adapterKind: "wikipedia",
      fetch: async (index) => membership(index, 3) as never,
    };
    const made = createIndexListStrategy("wikipedia", {
      wikipedia: () => wiki,
    });
    await expect(made.fetch("dow" as never)).resolves.toMatchObject({
      index: "dow",
    });
    expect(() => createIndexListStrategy("nope" as never, {})).toThrow(
      /FAILURE_INDEX_LIST_ADAPTER_UNKNOWN/,
    );
    expect(() => createIndexListStrategy("nasdaq-listings", {})).toThrow(
      /FAILURE_INDEX_LIST_ADAPTER_UNBOUND/,
    );
  });

  it("template method: partial completes naming failures, all-failed throws, floor never stored", async () => {
    const stored: string[] = [];
    const store = {
      store: async (row: {
        index: string;
        symbols: unknown[];
        snapshotDate: string;
        source: string;
        sourceLabel: string;
      }) => {
        stored.push(row.index);
        return { id: `a-${row.index}`, ...row };
      },
    };
    const service = {
      getMembers: async (index: string) => {
        if (index === "dow") throw new Error("named dow failure");
        return membership(index, index === "sp500" ? 2 : 5);
      },
    };
    const result = await executeIndexListRefreshJob({
      store: store as never,
      service: service as never,
      indices: ["dow", "sp500", "nasdaq100"] as never,
      minMembersByIndex: { sp500: 400 },
    });
    expect(result.status).toBe("partial");
    expect(result.failures.map((f) => f.index)).toEqual(["dow", "sp500"]);
    expect(stored).toEqual(["nasdaq100"]);
    await expect(
      executeIndexListRefreshJob({
        store: store as never,
        service: {
          getMembers: async () => {
            throw new Error("down");
          },
        } as never,
        indices: ["dow"] as never,
      }),
    ).rejects.toThrow(/failed for every index/);
  });
});

describe("supratap seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "supratap");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

describe("#7683 slice C manual tabs generated v2 operations", () => {
  it("manual tabs are generated operations with identical remainder, no scheduling operation", () => {
    const names = SUPRATAP_OPERATIONS.map((op) => op.operation);
    for (const expected of [
      "index_list_refresh",
      "universes_list",
      "data_modes_list",
      "providers_list",
      "feed_jobs_list",
      "runs_list",
    ])
      expect(names).toContain(expected);
    expect(names.some((name) => name.includes("schedul"))).toBe(false);
    for (const op of SUPRATAP_OPERATIONS) {
      expect(op.apiName).toBe(`api_tap_${op.operation}`);
      expect(op.mcpName).toBe(`mcp_tap_${op.operation}`);
      expect(op.path).toBe(`/api/v2/tap/api_tap_${op.operation}`);
      expect(op.source).toBe("supratap/operations.ts:SUPRATAP_OPERATIONS");
    }
  });

  it("universes, Yahoo-only and Broker+gapfill modes derive from seed definitions", async () => {
    const byName = new Map(SUPRATAP_OPERATIONS.map((op) => [op.operation, op]));
    const universes = (await byName
      .get("universes_list")!
      .handler({ screenerOnly: true } as never, { env: {} } as never)) as {
      count: number;
      universes: Array<{ id: string; screener: boolean }>;
    };
    expect(universes.count).toBeGreaterThan(0);
    expect(universes.universes.every((u) => u.screener)).toBe(true);

    const modes = (await byName
      .get("data_modes_list")!
      .handler({} as never, { env: {} } as never)) as {
      modes: Array<{
        id: string;
        brokerIds: string[];
        gapFillProviderId: string | null;
        yahooMode: string;
      }>;
    };
    const yahooOnly = modes.modes.find((m) => m.id === "yahoo-only")!;
    expect(yahooOnly.brokerIds).toEqual([]);
    expect(yahooOnly.gapFillProviderId).toBeNull();
    expect(yahooOnly.yahooMode).toBe("full-dataset");
    const broker = modes.modes.find((m) => m.id === "broker-yahoo")!;
    expect(broker.brokerIds.length).toBeGreaterThan(0);
    expect(broker.gapFillProviderId).toBe("yahoo");
    expect(broker.yahooMode).toBe("gap-fill");
  });

  it("feed jobs serve no scheduling fields and runs provenance refuses unbound named", async () => {
    const byName = new Map(SUPRATAP_OPERATIONS.map((op) => [op.operation, op]));
    const feedJobs = (await byName
      .get("feed_jobs_list")!
      .handler({} as never, { env: {} } as never)) as {
      feedJobs: Array<Record<string, unknown>>;
    };
    expect(feedJobs.feedJobs.length).toBeGreaterThan(0);
    for (const job of feedJobs.feedJobs) {
      expect(job).not.toHaveProperty("cadenceMinutes");
      expect(job).not.toHaveProperty("cron");
      expect(job).not.toHaveProperty("nextScheduledRun");
    }
    const runs = (await byName
      .get("runs_list")!
      .handler(
        { sourceId: "yahoo", dataset: "quotes" } as never,
        { env: {} } as never,
      )) as {
      configured: boolean;
      error: { code: string } | null;
      runs: unknown[];
    };
    expect(runs.configured).toBe(false);
    expect(runs.error?.code).toBe("FAILURE_FEED_DATASET_STORE_UNBOUND");
    expect(runs.runs).toEqual([]);
  });
});
