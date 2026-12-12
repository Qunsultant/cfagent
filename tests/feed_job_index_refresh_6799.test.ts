// @vitest-environment node
/**
 * Issue #6799 — the index-list refresh on the parameterized feed job.
 *
 * Pins, in the order the slice builds them:
 * - The holdings fetcher: the live-verified iShares URL per ETF
 *   (product id + slug + ticker), named failures for an unknown ETF,
 *   a non-OK response, and an empty file — never a fabricated CSV.
 * - The data flow: fixture iShares CSVs (IWB + IWM) through the
 *   #1852 adapter into the refresh executor into the D1-backed
 *   store, and the consumer resolving russell2000 / russell1000 /
 *   russell3000 fresh (russell3000 = the IWB+IWM union, older date
 *   wins) — the proof the holdings half works on R2.
 * - The config: env > D1 row > file precedence, fail-closed on an
 *   invalid stored row, and the view's source per value.
 * - The group universe jobs: three catalog jobs (wikipedia weekly,
 *   holdings daily, listings weekly), no standalone nasdaq job, and
 *   the ensure path disabling a stored nasdaq definition once.
 * - The route: GET/POST /data-providers/feed-jobs/config —
 *   operator-only (401/403), round-trip write + delete, 400s for
 *   an unknown key, a mistyped value, and an unregistered job id.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import {
  buildHoldingsCsvUrl,
  createHoldingsCsvFetcher,
  executeIndexListRefreshJob,
  fetchHoldingsCsv,
  INDEX_REFRESH_INDICES,
  ISHARES_HOLDINGS_PRODUCTS,
} from "../src/services/indexListJob";
import {
  createEtfHoldingsIndexMembershipAdapter,
  createIndexMembershipService,
} from "../src/trading/indexMembership";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import { resolveStoredIndexList } from "../src/services/indexListConsumer";
import {
  InMemoryFeedJobConfigStore,
  parseFeedJobConfigRow,
} from "@supra/tap";
import {
  resolveFeedJobConfig,
  resolveFeedJobConfigFromStore,
} from "@supra/tap";
import {
  buildAllFeedPipelineJobDefinitions,
  buildNasdaqUniverseJobDefinition,
  ensureFeedPipelineJobs,
  FEED_PIPELINE_CATALOG,
  NASDAQ100_UNIVERSE_JOB_ID,
  resolveFeedJob,
} from "@supra/tap";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/services/jobPipelineEngine";
import { createFeedStepRegistry } from "@supra/tap";
import { buildFeedJobRegistry } from "@supra/tap";
import {
  handleDataProviderRoutes,
  type DataProviderRoutesContext,
} from "../src/server/routes/handlers/dataProviders";
import type { Env } from "../src/types";

/** iShares-style CSVs: metadata rows, a Ticker header row, holdings. */
const IWM_CSV = `iShares Russell 2000 ETF
Fund Holdings as of 2026-10-26
Ticker,Name,Asset Class,Sector,Exchange,Weight (%)
FROG,JFrog Ltd.,Equity,Information Technology,NASDAQ,0.40
CASH,US Dollar Cash,Cash and/or Derivatives,,,
GKOS,Glaukos Corporation,Equity,Health Care,NYSE,0.35
`;

const IWB_CSV = `iShares Russell 1000 ETF
Fund Holdings as of 2026-10-25
Ticker,Name,Asset Class,Sector,Exchange,Weight (%)
AAPL,Apple Inc.,Equity,Information Technology,NASDAQ,6.10
MSFT,Microsoft Corporation,Equity,Information Technology,NASDAQ,5.40
`;

const OPERATOR = "octocat";

function holdingsService() {
  const csvByEtf: Record<string, string> = { IWM: IWM_CSV, IWB: IWB_CSV };
  return createIndexMembershipService({
    wikipedia: {
      getMembers: async (): Promise<never> => {
        throw new Error("wikipedia adapter not bound — this test serves holdings only");
      },
    },
    holdings: createEtfHoldingsIndexMembershipAdapter(
      async (etf: string) => csvByEtf[etf.toUpperCase()] ?? "",
      "2026-11-02",
    ),
    listings: {
      getMembers: async (): Promise<never> => {
        throw new Error("listings adapter not bound — this test serves holdings only");
      },
    },
  });
}

describe("holdings fetcher (#6799)", () => {
  it("builds the live-verified iShares URL per ETF (product id + slug + ticker)", () => {
    expect(buildHoldingsCsvUrl("IWM")).toBe(
      "https://www.ishares.com/us/products/239710/ishares-russell-2000-etf/1467271812596.ajax?fileType=csv&fileName=IWM_holdings&dataType=fund",
    );
    expect(buildHoldingsCsvUrl("iwb")).toBe(
      "https://www.ishares.com/us/products/239707/ishares-russell-1000-etf/1467271812596.ajax?fileType=csv&fileName=IWB_holdings&dataType=fund",
    );
    expect(buildHoldingsCsvUrl("IWV")).toBe(
      "https://www.ishares.com/us/products/239714/ishares-russell-3000-etf/1467271812596.ajax?fileType=csv&fileName=IWV_holdings&dataType=fund",
    );
    // The product map is the single definition of the ETF set.
    expect(Object.keys(ISHARES_HOLDINGS_PRODUCTS).sort()).toEqual(["IWB", "IWM", "IWV"]);
  });

  it("refuses an unknown ETF by name — never a guessed URL", () => {
    expect(() => buildHoldingsCsvUrl("SPY")).toThrow(
      /No iShares holdings product for ETF "SPY"/,
    );
  });

  it("fetch fails honestly: non-OK, empty file, and request failure are named", async () => {
    const notFound = async () =>
      new Response("not found", { status: 404 });
    await expect(
      fetchHoldingsCsv("IWM", { fetchImpl: notFound as never }),
    ).rejects.toThrow(/Holdings fetch failed for IWM: iShares returned HTTP 404/);
    const empty = async () => new Response("   ");
    await expect(
      fetchHoldingsCsv("IWM", { fetchImpl: empty as never }),
    ).rejects.toThrow(/Holdings fetch failed for IWM: iShares returned an empty file/);
    const down = async () => {
      throw new Error("network down");
    };
    await expect(
      fetchHoldingsCsv("IWM", { fetchImpl: down as never }),
    ).rejects.toThrow(/Holdings fetch failed for IWM: iShares request failed \(network down\)/);
    const ok = async (url: string) => new Response(IWM_CSV);
    await expect(fetchHoldingsCsv("IWM", { fetchImpl: ok as never })).resolves.toBe(IWM_CSV);
    expect(createHoldingsCsvFetcher({ fetchImpl: ok as never })).toBeDefined();
  });
});

describe("holdings snapshots land via the feed job's refresh (#6799)", () => {
  it("russell2000 / russell1000 / russell3000 store and resolve fresh", async () => {
    const store = new InMemoryIndexListStore();
    const result = await executeIndexListRefreshJob({
      store,
      service: holdingsService(),
      indices: [...INDEX_REFRESH_INDICES.holdings],
      nowIso: "2026-11-02T00:00:00.000Z",
    });
    expect(result.failures).toEqual([]);
    expect(result.artifacts.map((a) => a.index).sort()).toEqual([
      "russell1000",
      "russell2000",
      "russell3000",
    ]);
    const byIndex = new Map(result.artifacts.map((a) => [a.index, a]));
    expect(byIndex.get("russell2000")?.memberCount).toBe(2);
    expect(byIndex.get("russell2000")?.snapshotDate).toBe("2026-10-26");
    expect(byIndex.get("russell1000")?.memberCount).toBe(2);
    expect(byIndex.get("russell1000")?.snapshotDate).toBe("2026-10-25");
    // russell3000 = the IWB+IWM union; the older as-of date wins.
    expect(byIndex.get("russell3000")?.memberCount).toBe(4);
    expect(byIndex.get("russell3000")?.snapshotDate).toBe("2026-10-25");

    for (const index of INDEX_REFRESH_INDICES.holdings) {
      const resolution = await resolveStoredIndexList({
        store,
        index,
        maxAgeDays: 3,
        now: "2026-10-27T00:00:00.000Z",
      });
      expect(resolution.status).toBe("hit");
      if (resolution.status !== "hit") continue;
      expect(resolution.stale).toBe(false);
    }
    const r2 = await resolveStoredIndexList({
      store,
      index: "russell2000",
      maxAgeDays: 3,
      now: "2026-10-27T00:00:00.000Z",
    });
    if (r2.status !== "hit") throw new Error("russell2000 must hit");
    expect(r2.membership.symbols.map((s) => s.symbol).sort()).toEqual(["FROG", "GKOS"]);
    const r3 = await resolveStoredIndexList({
      store,
      index: "russell3000",
      maxAgeDays: 3,
      now: "2026-10-27T00:00:00.000Z",
    });
    if (r3.status !== "hit") throw new Error("russell3000 must hit");
    expect(r3.membership.symbols.map((s) => s.symbol).sort()).toEqual([
      "AAPL",
      "FROG",
      "GKOS",
      "MSFT",
    ]);
  });
});

describe("feed-job config precedence (#6799)", () => {
  it("env wins over D1 row wins over file default, with the source named", () => {
    const snapshot = resolveFeedJobConfig(
      { FEED_JOB_YAHOO_NASDAQ100_QUOTES_CADENCE_MINUTES: "60" },
      [
        {
          key: "feedJob:yahoo-nasdaq100-quotes:cadenceMinutes",
          valueJson: "120",
          updatedAtMs: 0,
        },
        {
          key: "feedJob:timeouts:refreshMs",
          valueJson: "45000",
          updatedAtMs: 0,
        },
      ],
    );
    expect(snapshot.cadenceMinutes("yahoo-nasdaq100-quotes")).toBe(60);
    expect(snapshot.cadenceSource("yahoo-nasdaq100-quotes")).toBe("env");
    expect(snapshot.staleAfterMinutes("yahoo-nasdaq100-quotes")).toBe(44640);
    expect(snapshot.staleSource("yahoo-nasdaq100-quotes")).toBe("file");
    expect(snapshot.timeouts.refreshMs).toBe(45000);
    expect(snapshot.view()["feedJob:timeouts:refreshMs"]).toEqual({
      value: 45000,
      source: "d1",
    });
    expect(snapshot.view()["feedJob:maxAgeDays:holdings"]).toEqual({
      value: 3,
      source: "file",
    });
  });

  it("a D1 row alone sets the value (env absent)", () => {
    const snapshot = resolveFeedJobConfig(
      {},
      [
        {
          key: "feedJob:yahoo-nasdaq100-quotes:cadenceMinutes",
          valueJson: "120",
          updatedAtMs: 0,
        },
      ],
    );
    expect(snapshot.cadenceMinutes("yahoo-nasdaq100-quotes")).toBe(120);
    expect(snapshot.cadenceSource("yahoo-nasdaq100-quotes")).toBe("d1");
  });

  it("an invalid stored row fails closed by name", () => {
    expect(() =>
      resolveFeedJobConfig(
        {},
        [
          {
            key: "feedJob:timeouts:refreshMs",
            valueJson: "-5",
            updatedAtMs: 0,
          },
        ],
      ),
    ).toThrow(/FEED_JOB_CONFIG_INVALID/);
    expect(() =>
      parseFeedJobConfigRow({
        key: "feedJob:nope",
        valueJson: "1",
        updatedAtMs: 0,
      }),
    ).toThrow(/FEED_JOB_CONFIG_INVALID/);
  });

  it("a null store resolves env + file (unbound host keeps today's behavior)", async () => {
    const snapshot = await resolveFeedJobConfigFromStore({}, null);
    expect(snapshot.cadenceMinutes("yahoo-nasdaq100-quotes")).toBe(43200);
    expect(snapshot.timeouts.refreshMs).toBe(30000);
  });

  it("an in-memory store round-trips a row through the resolver", async () => {
    const store = new InMemoryFeedJobConfigStore();
    await store.set("feedJob:maxAgeDays:holdings", "5");
    const snapshot = await resolveFeedJobConfigFromStore({}, store);
    expect(snapshot.maxAgeDays.holdings).toBe(5);
    expect(snapshot.view()["feedJob:maxAgeDays:holdings"]).toEqual({
      value: 5,
      source: "d1",
    });
    await store.delete("feedJob:maxAgeDays:holdings");
    const cleared = await resolveFeedJobConfigFromStore({}, store);
    expect(cleared.maxAgeDays.holdings).toBe(3);
  });
});

describe("group universe jobs (#6799)", () => {
  it("the catalog carries three group jobs (one per source family), no standalone nasdaq job", () => {
    const ids = FEED_PIPELINE_CATALOG.map((e) => e.jobId);
    expect(ids).toContain("wikipedia-universe");
    expect(ids).toContain("holdings-universe");
    expect(ids).toContain("listings-universe");
    expect(ids).not.toContain("nasdaq-nasdaq100-universe");
    expect(resolveFeedJob("nasdaq100")).toBeNull();
    const defs = buildAllFeedPipelineJobDefinitions({});
    const byId = new Map(
      defs.map((d) => [(d as { jobId: string }).jobId, d as Record<string, any>]),
    );
    const wiki = byId.get("wikipedia-universe")!;
    expect(wiki.root.steps[0].params.indices).toEqual([
      ...INDEX_REFRESH_INDICES.wikipedia,
    ]);
    // #7523: the monthly default (43200) — the former weekly
    // (10080) / daily (1440) seed cadences are retired.
    expect(wiki.root.schedule.interval).toBe("every 43200 minutes");
    expect(byId.get("holdings-universe")!.root.schedule.interval).toBe(
      "every 43200 minutes",
    );
    expect(byId.get("listings-universe")!.root.schedule.interval).toBe(
      "every 43200 minutes",
    );
  });

  it("ensure disables a stored nasdaq definition once (and leaves it disabled)", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const registry = buildFeedJobRegistry({});
    const steps = createFeedStepRegistry({
      registry,
      providerFor: () => undefined,
      universeStore: new InMemoryIndexListStore(),
      datasetStore: null,
      indexRefresh: null,
    });
    const control = new JobPipelineControl({
      stores,
      runRecorder: jobRunRecorderFromStore(runStore),
      steps,
      now: () => new Date("2026-12-01T00:00:00.000Z"),
    });
    await control.defineJob(buildNasdaqUniverseJobDefinition(43200));
    const before = await stores.definitions.getDefinition(NASDAQ100_UNIVERSE_JOB_ID);
    expect(
      (before!.rawConfig as { root: { schedule: { enabled: boolean } } }).root.schedule
        .enabled,
    ).toBe(true);
    await ensureFeedPipelineJobs(control, stores, {});
    const after = await stores.definitions.getDefinition(NASDAQ100_UNIVERSE_JOB_ID);
    expect(
      (after!.rawConfig as { root: { schedule: { enabled: boolean } } }).root.schedule
        .enabled,
    ).toBe(false);
    // Idempotent: a second ensure leaves the disabled copy alone.
    await ensureFeedPipelineJobs(control, stores, {});
    const again = await stores.definitions.getDefinition(NASDAQ100_UNIVERSE_JOB_ID);
    expect(
      (again!.rawConfig as { root: { schedule: { enabled: boolean } } }).root.schedule
        .enabled,
    ).toBe(false);
    // The group jobs are defined by the same ensure.
    expect(await stores.definitions.getDefinition("wikipedia-universe")).not.toBeNull();
    expect(await stores.definitions.getDefinition("holdings-universe")).not.toBeNull();
    expect(await stores.definitions.getDefinition("listings-universe")).not.toBeNull();
  });
});

describe("feed-job config route (#6799)", () => {
  function makeCtx(overrides: Partial<DataProviderRoutesContext> = {}) {
    const mockD1 = new MockD1Database();
    const auditRows: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const env = {
      AGENT_DB: mockD1,
      COMMERCIAL_STORE_OPERATORS: OPERATOR,
    } as unknown as Env;
    const ctx = {
      env,
      userLogin: OPERATOR,
      recordAudit: (type: string, _agent: string, payload: Record<string, unknown>) => {
        auditRows.push({ type, payload });
        return { id: "audit-1" };
      },
      ...overrides,
    } as DataProviderRoutesContext;
    return { ctx, mockD1, auditRows };
  }

  function callRoute(
    ctx: DataProviderRoutesContext,
    method: string,
    body?: unknown,
  ): Promise<Response> {
    const url = new URL("https://agent.internal/data-providers/feed-jobs/config");
    const request = new Request(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return handleDataProviderRoutes(
      undefined,
      undefined,
      ctx,
      request,
      url,
      url.pathname,
      "session-1",
    ) as Promise<Response>;
  }

  it("GET returns the view + jobs for an operator; a non-operator gets 403", async () => {
    const { ctx } = makeCtx();
    const res = await callRoute(ctx, "GET");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      config: Record<string, { value: unknown; source: string }>;
      jobs: Array<{ id: string }>;
    };
    expect(body.config["feedJob:maxAgeDays:holdings"]).toEqual({
      value: 3,
      source: "file",
    });
    expect(body.jobs.map((j) => j.id)).toContain("wikipedia-universe");
    expect(body.jobs.map((j) => j.id)).not.toContain("nasdaq-nasdaq100-universe");

    const stranger = makeCtx({ userLogin: "mallory" } as never);
    const denied = await callRoute(stranger.ctx, "GET");
    expect(denied.status).toBe(403);
  });

  it("POST round-trips a value, audits it, and a null deletes the override", async () => {
    const { ctx, auditRows } = makeCtx();
    const saved = await callRoute(ctx, "POST", {
      values: { "feedJob:maxAgeDays:holdings": 5 },
    });
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as {
      config: Record<string, { value: unknown; source: string }>;
      updated: string[];
    };
    expect(savedBody.config["feedJob:maxAgeDays:holdings"]).toEqual({
      value: 5,
      source: "d1",
    });
    expect(savedBody.updated).toEqual(["feedJob:maxAgeDays:holdings"]);
    expect(auditRows.map((r) => r.type)).toContain(
      "data_provider.feed_job_config_set",
    );

    const cleared = await callRoute(ctx, "POST", {
      values: { "feedJob:maxAgeDays:holdings": null },
    });
    expect(cleared.status).toBe(200);
    const clearedBody = (await cleared.json()) as {
      config: Record<string, { value: unknown; source: string }>;
      deleted: string[];
    };
    expect(clearedBody.config["feedJob:maxAgeDays:holdings"]).toEqual({
      value: 3,
      source: "file",
    });
    expect(clearedBody.deleted).toEqual(["feedJob:maxAgeDays:holdings"]);
  });

  it("POST refuses an unknown key, a mistyped value, and an unregistered job by name", async () => {
    const { ctx } = makeCtx();
    const unknownKey = await callRoute(ctx, "POST", {
      values: { "feedJob:nope": 1 },
    });
    expect(unknownKey.status).toBe(400);
    expect((await unknownKey.json() as { error: string }).error).toMatch(
      /FEED_JOB_CONFIG_INVALID/,
    );
    const mistyped = await callRoute(ctx, "POST", {
      values: { "feedJob:timeouts:refreshMs": -5 },
    });
    expect(mistyped.status).toBe(400);
    const unknownJob = await callRoute(ctx, "POST", {
      values: { "feedJob:not-a-job:cadenceMinutes": 60 },
    });
    expect(unknownJob.status).toBe(400);
    expect((await unknownJob.json() as { error: string }).error).toMatch(
      /unknown feed job "not-a-job"/,
    );
  });

  it("a universe job's cadence is writable through the same route (not registry-only)", async () => {
    const { ctx } = makeCtx();
    const saved = await callRoute(ctx, "POST", {
      values: { "feedJob:wikipedia-universe:cadenceMinutes": 5000 },
    });
    expect(saved.status).toBe(200);
    const body = (await saved.json()) as {
      config: Record<string, { value: unknown; source: string }>;
      jobs: Array<{
        id: string;
        cadenceMinutes: number;
        cadenceSource: string;
      }>;
    };
    expect(body.config["feedJob:wikipedia-universe:cadenceMinutes"]).toEqual({
      value: 5000,
      source: "d1",
    });
    const wiki = body.jobs.find((j) => j.id === "wikipedia-universe")!;
    expect(wiki.cadenceMinutes).toBe(5000);
    expect(wiki.cadenceSource).toBe("d1");
  });

  it("no login gets 401", async () => {
    const { ctx } = makeCtx({ userLogin: null } as never);
    const res = await callRoute(ctx, "GET");
    expect(res.status).toBe(401);
  });
});
