// superseded-by: tests/supra/supratap/component/tap-operations.generated.contract.small.i2.test.ts (#9080 generated-equivalence retirement)
/**
 * @deprecated Retired 2026-12-29 (#9080): manual duplicate of the
 * generated successor
 * tests/supra/supratap/component/tap-operations.generated.contract.small.i2.test.ts
 * — all six cases carried there plus generated contract/seeding
 * cases (superset). Zero importers; manual census -1.
 */
/**
 * #8045 — one parameterized index-list job (owner GoF direction).
 * Template Method skeleton in core, Strategy port in ports, provider
 * adapters as-is, Factory from seed adapterKind, one Zod gateway
 * definition generating api_/mcp_ surfaces. No command layer;
 * parameters live in seed definitions.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  createIndexListStrategy,
  executeIndexListRefreshJob,
  expandIndexGroup,
  indicesForRefreshOperation,
  INDEX_LIST_ADAPTER_KINDS,
  type IndexListStrategy,
} from "@supra/tap";
import { SUPRATAP_OPERATIONS, indexListRefreshInputSchema } from "@supra/tap/gateway";
import { FEED_JOB_SEEDS } from "../../../../src/supra/supratap/seeds/feedJobs";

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
      "src/supra/supratap/gateway/index.ts",
      "src/supra/supratap/seeds/feedJobs.ts",
      "src/supra/supratap/gateway/indexListGateways.ts",
      "src/supra/supratap/index.ts",
    ])
      expect(existsSync(`${root}${p}`), p).toBe(true);
    // services remainder delegates only (iShares section stays for #8040)
    const svc = read("src/services/indexListJob.ts");
    expect(svc).not.toContain("executeIndexListRefreshJob(args");
    expect(svc).not.toContain("fetchWikipediaIndexHtml(url");
    // #8046 retired the delegate shim: old location archived, zero importers.
    expect(existsSync(`${root}src/services/nasdaqListings.ts`)).toBe(false);
    expect(existsSync(`${root}archive/src/services/nasdaqListings.deprecated.ts`)).toBe(true);
  });

  it("one Zod gateway definition generates api_/mcp_ identical remainder", () => {
    expect(SUPRATAP_OPERATIONS).toHaveLength(1);
    const op = SUPRATAP_OPERATIONS[0];
    expect(op.apiName).toBe("api_tap_index_list_refresh");
    expect(op.mcpName).toBe("mcp_tap_index_list_refresh");
    expect(indexListRefreshInputSchema.parse({ operation: "index.refresh_wikipedia" })).toEqual({
      operation: "index.refresh_wikipedia",
    });
    expect(() => indexListRefreshInputSchema.parse({ operation: "index.nope" })).toThrow();
    expect(indicesForRefreshOperation("index.refresh_wikipedia")).toContain("sector-energy");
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
    expect(expandIndexGroup(["sp500", "sp500", "dow"])).toEqual(["sp500", "dow"]);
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
    const made = createIndexListStrategy("wikipedia", { wikipedia: () => wiki });
    await expect(made.fetch("dow" as never)).resolves.toMatchObject({ index: "dow" });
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
