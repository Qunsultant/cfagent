/**
 * Generated mirrored contract (#8621/#8643): behaviour proof for
 * the one parameterized acquisition job (plan Slice 3, #7665),
 * with cases derived from the declared dataset strategies and job
 * definition — shard planning, sequential/parallel cap, declared
 * universe dependency, gap-fill of missing symbols/fields only,
 * merged provenance with delayed completeness, Yahoo-only
 * equivalence with broker + Yahoo gap-fill through the same
 * implementation, and the wired feed.acquire consumer step.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  buildHoldingsCsvUrl,
  createHoldingsCsvFetcher,
  fetchHoldingsCsv,
  ISHARES_HOLDINGS_PRODUCTS,
} from "@supra/tap";
import {
  buildAcquisitionJobDefinition,
  planAcquisitionShards,
  runAcquisitionJob,
  type AcquisitionParameters,
} from "../../../../src/supra/supratap/core/acquisition/acquisitionJob";
import { DATASET_STRATEGIES } from "../../../../src/supra/supratap/core/acquisition/datasetStrategies";
import { registerAcquisitionStep } from "../../../../src/supra/supratap/feed/pipeline/acquisitionStep";
import type {
  AcquisitionSourcePort,
  AcquisitionSourceRequest,
  AcquisitionSourceRow,
  UniverseArtifact,
} from "../../../../src/supra/supratap/ports/acquisitionPorts";

const NOW = new Date("2026-12-31T15:00:00.000Z");
const FRESH = "2026-12-31T14:59:00.000Z";

const baseParams: AcquisitionParameters = {
  universe: "nasdaq100",
  dataset: "quotes",
  primarySource: "alpaca",
  gapFillSource: "yahoo",
  freshnessBudgetMs: 60 * 60 * 1000,
  shardSize: 2,
  concurrency: "parallel",
  maxParallel: 2,
  universeDependency: "refuse",
};

function row(
  symbol: string,
  sourceId: string,
  fields: Record<string, unknown>,
  timeliness: "live" | "delayed" = sourceId === "yahoo" ? "delayed" : "live",
  asOf = FRESH,
): AcquisitionSourceRow {
  return { symbol, sourceId, fields, timeliness, asOf };
}

function universePort(artifact: UniverseArtifact | null, onHydrate?: () => UniverseArtifact) {
  let current = artifact;
  const dispatched: string[] = [];
  return {
    dispatched,
    port: {
      resolve: async () => current,
      dispatchHydration: async (universe: string) => {
        dispatched.push(universe);
        if (onHydrate) current = onHydrate();
      },
    },
  };
}

const freshUniverse = (symbols: string[]): UniverseArtifact => ({
  universe: "nasdaq100",
  snapshotId: "snap-1",
  symbols,
  asOf: FRESH,
});

describe("SupraTap one acquisition job", () => {
  it("plans shards by declared shardSize and merges gap-fill provenance with delayed completeness", async () => {
    const requests: AcquisitionSourceRequest[] = [];
    const sources: Record<string, AcquisitionSourcePort> = {
      alpaca: {
        fetch: async (req) => {
          requests.push(req);
          return req.symbols
            .filter((s) => s !== "CCC")
            .map((s) => row(s, "alpaca", { price: 10, asOf: s === "BBB" ? null : FRESH }));
        },
      },
      yahoo: {
        fetch: async (req) => {
          requests.push(req);
          return req.symbols.map((s) => row(s, "yahoo", { price: 9, asOf: FRESH }));
        },
      },
    };
    const persisted: unknown[] = [];
    const artifact = await runAcquisitionJob(baseParams, {
      universeDependency: universePort(freshUniverse(["AAA", "BBB", "CCC"])).port,
      sourceFor: (id) => sources[id],
      artifactStore: { persist: async (a) => void persisted.push(a) },
      now: () => NOW,
    });

    expect(artifact.shards).toEqual(["s0", "s1"]);
    expect(artifact.completeness).toMatchObject({
      requested: 3,
      primaryComplete: 1,
      gapFilled: 2,
      complete: 3,
      missing: 0,
      verdict: "complete-delayed",
      freshnessVerdict: "fresh",
    });
    expect(artifact.completeness.delayedSymbols).toEqual(["BBB", "CCC"]);
    const bbb = artifact.rows.find((r) => r.symbol === "BBB")!;
    expect(bbb.fields.price).toBe(10);
    expect(bbb.provenance.price).toMatchObject({
      sourceId: "alpaca",
      role: "primary",
    });
    expect(bbb.provenance.asOf).toMatchObject({
      sourceId: "yahoo",
      role: "gapFill",
      timeliness: "delayed",
    });
    // Gap-fill is asked only for missing symbols, never the whole shard.
    const gapRequests = requests.filter((r) => r.sourceId === "yahoo");
    expect(gapRequests.flatMap((r) => r.symbols).sort()).toEqual(["BBB", "CCC"]);
    expect(persisted).toEqual([artifact]);
  });

  it("Yahoo-only and broker + Yahoo gap-fill are the same implementation and artifact shape", async () => {
    const yahoo: AcquisitionSourcePort = {
      fetch: async (req) => req.symbols.map((s) => row(s, "yahoo", { price: 9, asOf: FRESH })),
    };
    const broker: AcquisitionSourcePort = { fetch: async () => [] };
    const deps = {
      universeDependency: universePort(freshUniverse(["AAA", "BBB"])).port,
      sourceFor: (id: string) => (id === "yahoo" ? yahoo : broker),
      now: () => NOW,
    };
    const yahooOnly = await runAcquisitionJob(
      { ...baseParams, primarySource: "yahoo", gapFillSource: "yahoo" },
      deps,
    );
    const brokerPlusYahoo = await runAcquisitionJob(baseParams, deps);
    expect(Object.keys(yahooOnly).sort()).toEqual(Object.keys(brokerPlusYahoo).sort());
    expect(yahooOnly.completeness.verdict).toBe("complete-delayed");
    expect(brokerPlusYahoo.completeness.verdict).toBe("complete-delayed");
    expect(yahooOnly.rows.every((r) => r.complete && r.delayed)).toBe(true);
  });

  it("sequential runs one shard at a time; parallel respects maxParallel", async () => {
    const symbols = ["A", "B", "C", "D", "E", "F"];
    const measure = async (params: AcquisitionParameters) => {
      let active = 0;
      let peak = 0;
      const source: AcquisitionSourcePort = {
        fetch: async (req) => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((resolve) => setTimeout(resolve, 5));
          active--;
          return req.symbols.map((s) => row(s, req.sourceId, { price: 1, asOf: FRESH }));
        },
      };
      await runAcquisitionJob(
        { ...params, shardSize: 1, gapFillSource: null },
        {
          universeDependency: universePort(freshUniverse(symbols)).port,
          sourceFor: () => source,
          now: () => NOW,
        },
      );
      return peak;
    };
    expect(
      await measure({
        ...baseParams,
        concurrency: "sequential",
        maxParallel: 4,
      }),
    ).toBe(1);
    expect(await measure({ ...baseParams, concurrency: "parallel", maxParallel: 2 })).toBe(2);
    expect(planAcquisitionShards(symbols, 4).map((s) => s.symbols.length)).toEqual([4, 2]);
  });

  it("universe is a declared dependency: refuse by name, or dispatch hydration and re-resolve", async () => {
    const source: AcquisitionSourcePort = {
      fetch: async (req) => req.symbols.map((s) => row(s, "alpaca", { price: 1, asOf: FRESH })),
    };
    await expect(
      runAcquisitionJob(baseParams, {
        universeDependency: universePort(null).port,
        sourceFor: () => source,
        now: () => NOW,
      }),
    ).rejects.toMatchObject({ code: "ACQUISITION_UNIVERSE_MISSING" });

    const stale = {
      ...freshUniverse(["AAA"]),
      asOf: "2026-12-30T00:00:00.000Z",
    };
    const { port, dispatched } = universePort(stale, () => freshUniverse(["AAA"]));
    const artifact = await runAcquisitionJob(
      { ...baseParams, universeDependency: "dispatch-and-wait" },
      { universeDependency: port, sourceFor: () => source, now: () => NOW },
    );
    expect(dispatched).toEqual(["nasdaq100"]);
    expect(artifact.completeness.complete).toBe(1);
  });

  it("refuses invalid parameters and unserved source-dataset pairs before any call", async () => {
    let calls = 0;
    const deps = {
      universeDependency: universePort(freshUniverse(["AAA"])).port,
      sourceFor: () => ({
        fetch: async () => {
          calls++;
          return [];
        },
      }),
      now: () => NOW,
    };
    await expect(runAcquisitionJob({ ...baseParams, shardSize: 0 }, deps)).rejects.toMatchObject({
      code: "ACQUISITION_INVALID_PARAMETER",
    });
    await expect(
      runAcquisitionJob({ ...baseParams, primarySource: "alpaca", dataset: "fundamentals" }, deps),
    ).rejects.toMatchObject({ code: "ACQUISITION_UNSUPPORTED_SOURCE_DATASET" });
    expect(calls).toBe(0);
  });

  it("labels stale values and partial completeness honestly", async () => {
    const artifact = await runAcquisitionJob(
      { ...baseParams, gapFillSource: null },
      {
        universeDependency: universePort(freshUniverse(["AAA", "BBB"])).port,
        sourceFor: () => ({
          fetch: async () => [
            row("AAA", "alpaca", { price: 1, asOf: FRESH }, "live", "2026-12-31T12:00:00.000Z"),
          ],
        }),
        now: () => NOW,
      },
    );
    expect(artifact.completeness).toMatchObject({
      verdict: "partial",
      freshnessVerdict: "stale",
      missingSymbols: ["BBB"],
      staleSymbols: ["AAA"],
    });
  });

  it("definition declares parameters, universe dependency, cap, and no schedule", () => {
    const definition = buildAcquisitionJobDefinition(baseParams) as {
      jobId: string;
      root: Record<string, unknown> & {
        steps: Array<{ step: string; params: Record<string, unknown> }>;
      };
    };
    expect(definition.jobId).toBe("supratap-acquisition");
    expect(definition.root.maxParallel).toBe(2);
    expect(definition.root.executionMode).toEqual({
      shape: "sharded",
      concurrency: "parallel",
    });
    expect(definition.root.schedule).toBeUndefined();
    expect(definition.root.steps[0].params).toMatchObject({
      universe: "nasdaq100",
      dataset: "quotes",
      primarySource: "alpaca",
      gapFillSource: "yahoo",
      shardSize: 2,
      universeDependencyDeclaration: { kind: "universe", policy: "refuse" },
    });
    const sequential = buildAcquisitionJobDefinition({
      ...baseParams,
      concurrency: "sequential",
    }) as { root: Record<string, unknown> };
    expect(sequential.root.maxParallel).toBe(1);
  });
});

describe("SupraTap acquisition definition-derived contract", () => {
  it.each(Object.values(DATASET_STRATEGIES))(
    "dataset strategy $dataset declares required fields and completeness from the definition",
    (strategy) => {
      expect(strategy.requiredFields.length).toBeGreaterThan(0);
      expect(strategy.isComplete(undefined)).toBe(false);
      expect(strategy.missingFields(undefined)).toEqual([...strategy.requiredFields]);
      const completeRow: AcquisitionSourceRow = {
        symbol: "AAA",
        sourceId: "alpaca",
        fields: Object.fromEntries(strategy.requiredFields.map((f) => [f, "present"])),
        asOf: FRESH,
        timeliness: "live",
      };
      expect(strategy.isComplete(completeRow)).toBe(true);
      expect(strategy.missingFields(completeRow)).toEqual([]);
    },
  );

  it("feed.acquire consumer step executes the one job over stored universe and capture-wired provider", async () => {
    const steps = new Map<string, (ctx: never) => Promise<unknown>>();
    const registry = {
      register: (name: string, fn: (ctx: never) => Promise<unknown>) => steps.set(name, fn),
    };
    const provider = {
      id: "yahoo",
      getQuotesBatch: async (symbols: string[]) => ({
        providerId: "yahoo",
        capability: "quotes",
        result: symbols.map((symbol) => ({
          symbol,
          price: 10,
          timestamp: new Date().toISOString(),
          provenance: "cached",
        })),
      }),
    };
    registerAcquisitionStep(
      registry as never,
      {
        registry: {
          list: () => [{ id: "yahoo-quotes", sourceId: "yahoo", dataset: "quotes" }],
        },
        providerFor: () => provider,
        universeStore: {
          latest: async () => ({
            id: "snap-live",
            index: "nasdaq100",
            snapshotDate: "2026-12-31",
            symbols: [{ symbol: "AAA" }, { symbol: "BBB" }],
            source: "wikipedia",
            sourceLabel: "Wikipedia",
            derivedFromHoldings: false,
            createdAt: new Date().toISOString(),
          }),
        },
        indexRefresh: null,
      } as never,
    );
    const step = steps.get("feed.acquire");
    expect(step).toBeDefined();
    const result = (await step!({
      jobId: "supratap-acquisition",
      params: {
        universe: "nasdaq100",
        dataset: "quotes",
        primarySource: "yahoo",
        gapFillSource: null,
        freshnessBudgetMs: 60 * 60 * 1000,
        shardSize: 2,
        concurrency: "sequential",
        maxParallel: 1,
        universeDependency: "refuse",
      },
    } as never)) as {
      output: { completeness: { verdict: string; complete: number } };
    };
    expect(result.output.completeness).toMatchObject({
      verdict: "complete-delayed",
      complete: 2,
    });
  });
});

/**
 * Retired flat manual tests/russell_holdings_supratap_8032.test.ts
 * on generated equivalence (#8643): titles and assertions preserved
 * verbatim in this mirrored suite.
 */
describe("#8032 Russell holdings fetcher SupraTap home", () => {
  it("builds iShares holdings URLs for Russell ETFs via the barrel", () => {
    expect(buildHoldingsCsvUrl("IWM")).toContain("239710");
    expect(buildHoldingsCsvUrl("iwb")).toContain("239707");
    expect(Object.keys(ISHARES_HOLDINGS_PRODUCTS).sort()).toEqual(["IWB", "IWM", "IWV"]);
    expect(() => buildHoldingsCsvUrl("SPY")).toThrow(/No iShares holdings product/);
  });

  it("fails named on HTTP error and empty file, never silent partial", async () => {
    const notFound = async () => new Response("no", { status: 403 });
    await expect(fetchHoldingsCsv("IWM", { fetchImpl: notFound as never })).rejects.toThrow(
      /Holdings fetch failed for IWM: iShares returned HTTP 403/,
    );
    const empty = async () => new Response("  ", { status: 200 });
    await expect(fetchHoldingsCsv("IWM", { fetchImpl: empty as never })).rejects.toThrow(
      /empty file/,
    );
    const ok = async () => new Response("Ticker,Name\nAAA,Acme\n", { status: 200 });
    await expect(createHoldingsCsvFetcher({ fetchImpl: ok as never })("IWM")).resolves.toContain(
      "AAA",
    );
  });

  it("SupraTap standard structure is complete", () => {
    for (const dir of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(`src/supra/supratap/${dir}`), dir).toBe(true);
    }
    expect(existsSync("src/supra/supratap/index.ts")).toBe(true);
    expect(existsSync("src/supra/supratap/adapters/providers/ishares/holdingsCsvFetcher.ts")).toBe(
      true,
    );
  });

  it("no holdings fetcher logic remains in src/services/indexListJob.ts", () => {
    // Delegate remainder archived (#7665 slice B): the live path is
    // gone; the archive copy carries no holdings fetcher logic.
    expect(existsSync("src/services/indexListJob.ts")).toBe(false);
    const src = readFileSync("archive/src/services/indexListJob.deprecated.ts", "utf8");
    expect(src).not.toContain("function fetchHoldingsCsv");
    expect(src).not.toContain("function buildHoldingsCsvUrl");
    expect(src).not.toContain("ISHARES_HOLDINGS_PRODUCTS:");
  });
});
