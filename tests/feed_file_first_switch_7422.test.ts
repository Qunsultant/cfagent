// @vitest-environment node
/**
 * Issue #7422 — file-first feed jobs: the definitions switch.
 *
 * - Config: `feedJobUseStoredDefinitions` (env
 *   FEED_JOB_USE_STORED_DEFINITIONS > D1 `feedJob:useStoredDefinitions`
 *   > file default false), manageable through the one Feed Jobs UX
 *   surface (POST /data-providers/feed-jobs/config round-trips it).
 * - Composition: OFF composes a fresh in-memory definitions
 *   store for the whole control — every family's definitions
 *   come from their file catalogues, seeded by the shared
 *   ensure — and the D1 definitions store is never touched; ON
 *   passes the D1 stores through unchanged. The shared ensure
 *   is the one ensure every host entry point runs, so a
 *   feed-only store would still leave a D1 definitions read on
 *   the feed run path via the other families' ensures.
 * - Ensure: OFF seeds from file without ever touching the D1
 *   definitions store, so a feed run succeeds even with that
 *   table broken or missing. While OFF, a stored operator
 *   schedule or reconfiguration is ignored and resumes when the
 *   switch turns ON — the D1 rows are untouched, never deleted.
 *
 * No fixed calendar literals: run timestamps read the live clock.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import type {
  JobDefinition,
  JobDefinitionStore,
  JobPipelineStores,
} from "../src/data/jobPipelinePorts";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/services/jobPipelineEngine";
import { resolveJobDefinition } from "../src/supra/supraflo/config/jobPipelineConfig";
import { buildFeedJobRegistry, FEED_JOB_DEFAULTS } from "@supra/tap";
import {
  buildAllFeedPipelineJobDefinitions,
  createFeedStepRegistry,
  createFileFeedDefinitionsStore,
  effectiveFeedJobDefinition,
  ensureFeedPipelineJobs,
  feedFirstPipelineStores,
  FEED_PIPELINE_CATALOG,
  listFeedPipelineSeedDrift,
} from "@supra/tap";
import { FEED_JOB_CONFIG_KEYS } from "@supra/tap";
import {
  FEED_JOB_USE_STORED_DEFINITIONS_KNOB,
  resolveFeedJobConfig,
} from "@supra/tap";
import {
  handleDataProviderRoutes,
  type DataProviderRoutesContext,
} from "../src/server/routes/handlers/dataProviders";
import type { Env } from "../src/types";
import { getPipelineDispatcher } from "../src/agents/pipelineDispatcher";
import {
  shardsForPipelineJob,
  type ScheduledTasksPipelineDeps,
} from "../src/agents/scheduledTasksPipeline";
import { createJobPipelineStoresFromD1 } from "../src/data/createJobPipelinePorts";
import { createJobPipelineWorkflowDeps } from "../src/workflows/jobPipelineWorkflow";
import { runJobPipelineWorkflowFlow } from "../src/workflows/jobPipelineWorkflowFlow";

const SWITCH_KEY = FEED_JOB_CONFIG_KEYS.useStoredDefinitions;
// No fixed calendar literals: the run clock reads the wall clock at load.
const T0 = new Date();

/**
 * Count the D1 statements that touch the definitions registry:
 * wrap the mock's prepare and count SQL naming the table. The
 * live failure was exactly one such query, so zero proves the
 * OFF path never issued it.
 */
function spyDefinitionsQueries(d1: MockD1Database): { count: () => number } {
  let count = 0;
  const target = d1 as unknown as {
    prepare: (sql: string) => unknown;
  };
  const orig = target.prepare.bind(d1);
  target.prepare = (sql: string) => {
    if (typeof sql === "string" && sql.includes("job_pipeline_definitions")) {
      count += 1;
    }
    return orig(sql);
  };
  return { count: () => count };
}

function makeControl(stores: JobPipelineStores): JobPipelineControl {
  return new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
    publisher: null,
    steps: createFeedStepRegistry({
      registry: buildFeedJobRegistry({}),
      providerFor: () => undefined,
      universeStore: null,
      datasetStore: null,
    }),
    now: () => new Date(T0),
  });
}

/**
 * A definitions store that fails exactly like the live table:
 * every read/write throws. Each method counts its calls, so a
 * test can prove the OFF path never reached it at all.
 */
function brokenDefinitionsStore(): JobDefinitionStore & { calls: string[] } {
  const calls: string[] = [];
  const fail = (method: string): never => {
    calls.push(method);
    throw new Error(
      'Failed query: select "job_id" from "job_pipeline_definitions" order by "job_id" asc',
    );
  };
  return {
    calls,
    saveDefinition: async () => fail("saveDefinition"),
    getDefinition: async () => fail("getDefinition"),
    getDefinitionVersion: async () => fail("getDefinitionVersion"),
    listDefinitions: async () => fail("listDefinitions"),
  };
}

function brokenStores(): JobPipelineStores & {
  definitions: JobDefinitionStore & { calls: string[] };
} {
  const definitions = brokenDefinitionsStore();
  const rest = createInMemoryJobPipelineStores();
  return { ...rest, definitions };
}

describe("the definitions switch resolves env > D1 > file (#7422)", () => {
  it("defaults to false from the file default", () => {
    const snapshot = resolveFeedJobConfig({}, []);
    expect(snapshot.useStoredDefinitions).toBe(false);
    expect(snapshot.useStoredDefinitions).toBe(
      FEED_JOB_DEFAULTS.useStoredDefinitions,
    );
    expect(snapshot.useStoredDefinitionsSource()).toBe("file");
    expect(snapshot.view()[SWITCH_KEY]).toEqual({ value: false, source: "file" });
  });

  it("a D1 row beats the file default", () => {
    const row = { key: SWITCH_KEY, valueJson: "true", updatedAtMs: Date.now() };
    const snapshot = resolveFeedJobConfig({}, [row]);
    expect(snapshot.useStoredDefinitions).toBe(true);
    expect(snapshot.useStoredDefinitionsSource()).toBe("d1");
    expect(snapshot.view()[SWITCH_KEY]).toEqual({ value: true, source: "d1" });
  });

  it("env beats a D1 row beats the file default", () => {
    const row = { key: SWITCH_KEY, valueJson: "true", updatedAtMs: Date.now() };
    const withEnv = resolveFeedJobConfig(
      { [FEED_JOB_USE_STORED_DEFINITIONS_KNOB]: "false" },
      [row],
    );
    expect(withEnv.useStoredDefinitions).toBe(false);
    expect(withEnv.useStoredDefinitionsSource()).toBe("env");
    const on = resolveFeedJobConfig(
      { [FEED_JOB_USE_STORED_DEFINITIONS_KNOB]: "1" },
      [],
    );
    expect(on.useStoredDefinitions).toBe(true);
    expect(on.useStoredDefinitionsSource()).toBe("env");
  });

  it("an invalid env value fails closed by name", () => {
    expect(() =>
      resolveFeedJobConfig({ [FEED_JOB_USE_STORED_DEFINITIONS_KNOB]: "yes" }, []),
    ).toThrow(/FEED_JOB_CONFIG_INVALID/);
  });

  it("an invalid D1 row fails closed by name", () => {
    expect(() =>
      resolveFeedJobConfig(
        {},
        [{ key: SWITCH_KEY, valueJson: '"yes"', updatedAtMs: Date.now() }],
      ),
    ).toThrow(/FEED_JOB_CONFIG_INVALID/);
    expect(() =>
      resolveFeedJobConfig(
        {},
        [{ key: SWITCH_KEY, valueJson: "1", updatedAtMs: Date.now() }],
      ),
    ).toThrow(/FEED_JOB_CONFIG_INVALID/);
  });
});

describe("the in-memory definitions store (#7422)", () => {
  const FEED_ID = "yahoo-nasdaq100-quotes";
  const OTHER_ID = "enrich-test-job";

  function realFeedDefinition(): JobDefinition {
    const raw = buildAllFeedPipelineJobDefinitions({}).find(
      (d) => (d as { jobId: string }).jobId === FEED_ID,
    );
    return resolveJobDefinition(raw);
  }

  function fakeOtherDefinition(): JobDefinition {
    return {
      jobId: OTHER_ID,
      name: "Enrich — test",
      version: 1,
      updatedAt: T0.toISOString(),
      rawConfig: { jobId: OTHER_ID },
      config: {
        stages: [],
        schedule: { enabled: true, interval: "every 60 minutes" },
      },
    } as unknown as JobDefinition;
  }

  it("ON returns the D1 stores untouched", () => {
    const backing = createInMemoryJobPipelineStores();
    expect(feedFirstPipelineStores(backing, true)).toBe(backing);
  });

  it("OFF serves every family's ids from memory and never touches the backing store", async () => {
    const backing = createInMemoryJobPipelineStores();
    const switched = feedFirstPipelineStores(backing, false);
    expect(switched).not.toBe(backing);
    // Instances/artifacts stay on the backing stores — only the
    // definitions store is swapped.
    expect(switched.instances).toBe(backing.instances);
    expect(switched.artifacts).toBe(backing.artifacts);
    const feedDef = realFeedDefinition();
    const otherDef = fakeOtherDefinition();

    await switched.definitions.saveDefinition(feedDef);
    await switched.definitions.saveDefinition(otherDef);

    // Neither definition reached the backing store.
    expect(await backing.definitions.getDefinition(FEED_ID)).toBeNull();
    expect(await backing.definitions.getDefinition(OTHER_ID)).toBeNull();
    expect(await switched.definitions.getDefinition(FEED_ID)).toEqual(feedDef);
    expect(await switched.definitions.getDefinition(OTHER_ID)).toEqual(otherDef);
    expect(
      await switched.definitions.getDefinitionVersion(FEED_ID, feedDef.version),
    ).toEqual(feedDef);
    expect(
      await switched.definitions.getDefinitionVersion(OTHER_ID, otherDef.version),
    ).toEqual(otherDef);
    expect(
      (await switched.definitions.listDefinitions()).map((d) => d.jobId),
    ).toEqual([FEED_ID, OTHER_ID].sort());
  });

  it("OFF with a broken backing store still serves every id and never calls it", async () => {
    const broken = brokenStores();
    const switched = feedFirstPipelineStores(broken, false);
    const feedDef = realFeedDefinition();
    const otherDef = fakeOtherDefinition();
    await switched.definitions.saveDefinition(feedDef);
    await switched.definitions.saveDefinition(otherDef);
    expect(await switched.definitions.getDefinition(FEED_ID)).toEqual(feedDef);
    expect(await switched.definitions.getDefinition(OTHER_ID)).toEqual(otherDef);
    expect(await switched.definitions.listDefinitions()).toHaveLength(2);
    expect(broken.definitions.calls).toEqual([]);
  });
});

describe("the file-first ensure (#7422)", () => {
  it("OFF seeds all 13 feed jobs without ever touching a broken definitions store", async () => {
    const controlStores = createInMemoryJobPipelineStores();
    const control = makeControl(controlStores);
    const broken = brokenStores();
    const config = resolveFeedJobConfig({}, []);
    expect(config.useStoredDefinitions).toBe(false);

    const ensured = await ensureFeedPipelineJobs(control, broken, {}, config);

    expect(ensured).toEqual(FEED_PIPELINE_CATALOG.map((e) => e.jobId));
    expect(broken.definitions.calls).toEqual([]);
    // The definitions landed on the control's own stores, from file.
    const def = await controlStores.definitions.getDefinition(
      "yahoo-nasdaq100-quotes",
    );
    expect(def).not.toBeNull();
    expect(def!.jobId).toBe("yahoo-nasdaq100-quotes");
    expect(JSON.stringify(def!.rawConfig)).toContain("feed.pull");
    expect(
      await controlStores.definitions.getDefinition("alpaca-options-chains"),
    ).not.toBeNull();
  });

  it("OFF re-ensure does not churn versions", async () => {
    const stores = createInMemoryJobPipelineStores();
    const control = makeControl(stores);
    const config = resolveFeedJobConfig({}, []);
    await ensureFeedPipelineJobs(control, stores, {}, config);
    const v1 = await stores.definitions.getDefinition("yahoo-nasdaq100-quotes");
    await ensureFeedPipelineJobs(control, stores, {}, config);
    const v2 = await stores.definitions.getDefinition("yahoo-nasdaq100-quotes");
    expect(v2!.version).toBe(v1!.version);
  });

  it("ON is read-only: ensure returns the catalogue ids, writes nothing to the passed stores, and the definition resolves through the layered file fallback (#7523)", async () => {
    const stores = createInMemoryJobPipelineStores();
    const layered = feedFirstPipelineStores(
      stores,
      true,
      createFileFeedDefinitionsStore({}),
    );
    const control = makeControl(layered);
    const config = resolveFeedJobConfig(
      {},
      [{ key: SWITCH_KEY, valueJson: "true", updatedAtMs: Date.now() }],
    );
    expect(config.useStoredDefinitions).toBe(true);
    const ensured = await ensureFeedPipelineJobs(control, stores, {}, config);
    expect(ensured).toEqual(FEED_PIPELINE_CATALOG.map((e) => e.jobId));
    // No runtime D1 write: the seeding job owns definition rows.
    expect(
      await stores.definitions.getDefinition("yahoo-nasdaq100-quotes"),
    ).toBeNull();
    // The definition still resolves — from the file fallback.
    expect(
      await control.getDefinition("yahoo-nasdaq100-quotes"),
    ).toMatchObject({ jobId: "yahoo-nasdaq100-quotes" });
  });

  it("ON flags a stored DISABLED universe schedule as seed drift, and the effective definition repairs it keeping the stored interval (#7358, #7523)", async () => {
    const stores = createInMemoryJobPipelineStores();
    const control = makeControl(stores);
    const config = resolveFeedJobConfig(
      {},
      [{ key: SWITCH_KEY, valueJson: "true", updatedAtMs: Date.now() }],
    );
    expect(config.useStoredDefinitions).toBe(true);
    // A stale stored copy: disabled, re-timed by an operator.
    // The FILE definition (enabled, monthly) stays untouched —
    // it is the `raw` the effective definition is computed from.
    const fileWiki = buildAllFeedPipelineJobDefinitions({}, config).find(
      (d) => (d as { jobId: string }).jobId === "wikipedia-universe",
    ) as Record<string, any>;
    const wiki = structuredClone(fileWiki) as Record<string, any>;
    wiki.root.schedule = { enabled: false, interval: "every 60 minutes" };
    await control.defineJob(wiki);

    // The ensure itself no longer repairs anything (#7523: the
    // ON branch is read-only — the seeding job owns the repair).
    await ensureFeedPipelineJobs(control, stores, {}, config);
    const after = await stores.definitions.getDefinition("wikipedia-universe");
    expect(
      (after!.rawConfig as { root?: { schedule?: unknown } }).root?.schedule,
    ).toEqual({ enabled: false, interval: "every 60 minutes" });

    // The drift read flags it, and the effective definition is
    // the repair the seeding job writes.
    const drift = await listFeedPipelineSeedDrift(stores.definitions, {}, config);
    expect(drift.stale).toContain("wikipedia-universe");
    const stored = await stores.definitions.getDefinition("wikipedia-universe");
    const effective = effectiveFeedJobDefinition(
      fileWiki,
      stored,
      "wikipedia-universe",
    ) as { root: { schedule: unknown } };
    expect(effective.root.schedule).toEqual({
      enabled: true,
      interval: "every 60 minutes",
    });
  });
});

describe("the definitions switch through the config route (#7422)", () => {
  const OPERATOR = "octocat";

  function makeCtx(overrides: Partial<DataProviderRoutesContext> = {}) {
    const mockD1 = new MockD1Database();
    const env = {
      AGENT_DB: mockD1,
      COMMERCIAL_STORE_OPERATORS: OPERATOR,
    } as unknown as Env;
    const ctx = {
      env,
      userLogin: OPERATOR,
      recordAudit: () => ({ id: "audit-1" }),
      ...overrides,
    } as DataProviderRoutesContext;
    return { ctx, mockD1 };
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

  it("POST round-trips the boolean and a null deletes the override", async () => {
    const { ctx } = makeCtx();
    const saved = await callRoute(ctx, "POST", {
      values: { [SWITCH_KEY]: true },
    });
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as {
      config: Record<string, { value: unknown; source: string }>;
      updated: string[];
    };
    expect(savedBody.config[SWITCH_KEY]).toEqual({ value: true, source: "d1" });
    expect(savedBody.updated).toEqual([SWITCH_KEY]);

    const cleared = await callRoute(ctx, "POST", {
      values: { [SWITCH_KEY]: null },
    });
    expect(cleared.status).toBe(200);
    const clearedBody = (await cleared.json()) as {
      config: Record<string, { value: unknown; source: string }>;
    };
    expect(clearedBody.config[SWITCH_KEY]).toEqual({
      value: false,
      source: "file",
    });
  });

  it("POST refuses a mistyped switch value", async () => {
    const { ctx } = makeCtx();
    const res = await callRoute(ctx, "POST", {
      values: { [SWITCH_KEY]: "yes" },
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/FEED_JOB_CONFIG_INVALID/);
  });
});

describe("the dispatcher door list under the switch (#7422)", () => {
  function workerEnv(d1: MockD1Database): Env {
    return { AGENT_DB: d1 as unknown as Env["AGENT_DB"] } as Env;
  }

  async function setSwitchOn(d1: MockD1Database): Promise<void> {
    const env = {
      ...workerEnv(d1),
      COMMERCIAL_STORE_OPERATORS: "octocat",
    } as unknown as Env;
    const ctx = {
      env,
      userLogin: "octocat",
      recordAudit: () => ({ id: "audit-1" }),
    } as DataProviderRoutesContext;
    const url = new URL("https://agent.internal/data-providers/feed-jobs/config");
    const res = (await handleDataProviderRoutes(
      undefined,
      undefined,
      ctx,
      new Request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ values: { [SWITCH_KEY]: true } }),
      }),
      url,
      url.pathname,
      "session-1",
    )) as Response;
    expect(res.status).toBe(200);
  }

  it("OFF serves all 13 feed views with zero D1 definitions queries", async () => {
    const d1 = new MockD1Database();
    const spy = spyDefinitionsQueries(d1);
    const dispatcher = getPipelineDispatcher(workerEnv(d1));
    const views = await dispatcher.listFeedJobSurfaceStatuses();
    expect(views).toHaveLength(13); // #7523: 13 parameterized jobs
    expect(views.map((v) => v.jobId).sort()).toEqual(
      FEED_PIPELINE_CATALOG.map((e) => e.jobId).sort(),
    );
    expect(spy.count()).toBe(0);
  });

  it("ON reads D1 first and still serves every view from the file fallback on an empty D1 (#7523)", async () => {
    const d1 = new MockD1Database();
    await setSwitchOn(d1);
    const spy = spyDefinitionsQueries(d1);
    const dispatcher = getPipelineDispatcher(workerEnv(d1));
    const views = await dispatcher.listFeedJobSurfaceStatuses();
    expect(views).toHaveLength(13); // #7523: 13 parameterized jobs
    expect(spy.count()).toBeGreaterThan(0);
    // No runtime FEED row write: the seeding job owns feed
    // definition rows, so no feed catalogue id has a D1 row — the
    // views come from the file fallback. (The other stage
    // families' ensures still write their own rows: 4 enrich +
    // 4 analyze + 4 generate + 4 deliver + 4 chains = 20.)
    const rowCount = (
      d1.sqlite
        .prepare('select count(*) as n from "job_pipeline_definitions"')
        .get() as { n: number }
    ).n;
    expect(rowCount).toBe(20);
    const rows = d1.sqlite
      .prepare('select "job_id" from "job_pipeline_definitions"')
      .all() as Array<{ job_id: string }>;
    const feedIds = new Set(FEED_PIPELINE_CATALOG.map((e) => e.jobId));
    expect(rows.map((r) => r.job_id).filter((id) => feedIds.has(id))).toEqual([]);
    const feedRow = d1.sqlite
      .prepare(
        'select "job_id" from "job_pipeline_definitions" where "job_id" = ?',
      )
      .get("yahoo-nasdaq100-quotes") as { job_id: string } | null;
    expect(feedRow).toBeUndefined(); // the mock returns undefined for no row
    expect(views.map((v) => v.jobId)).toContain("yahoo-nasdaq100-quotes");
  });
});

describe("shard keys under the switch (#7422)", () => {
  function shardsDeps(
    useStoredDefinitions: boolean,
    db: unknown,
  ): ScheduledTasksPipelineDeps {
    const config = resolveFeedJobConfig(
      {},
      useStoredDefinitions
        ? [{ key: SWITCH_KEY, valueJson: "true", updatedAtMs: Date.now() }]
        : [],
    );
    return {
      env: { AGENT_DB: db } as unknown as Env,
      feedJobConfig: config,
    } as unknown as ScheduledTasksPipelineDeps;
  }

  it("OFF derives options-chains shards from the file catalogue, never D1", async () => {
    const throwingDb = {
      prepare: () => {
        throw new Error("AGENT_DB exploded");
      },
    };
    const deps = shardsDeps(false, throwingDb);
    const keys = await shardsForPipelineJob(undefined, undefined, deps, "alpaca-options-chains");
    expect(keys).toHaveLength(100);
    expect(keys[0]).toBe("s0");
    expect(keys[99]).toBe("s99");
    expect(
      await shardsForPipelineJob(undefined, undefined, deps, "yahoo-nasdaq100-quotes"),
    ).toEqual([]);
  });

  it("ON reads the D1 definitions store", async () => {
    const throwingDb = {
      prepare: () => {
        throw new Error("AGENT_DB exploded");
      },
    };
    const deps = shardsDeps(true, throwingDb);
    await expect(
      shardsForPipelineJob(undefined, undefined, deps, "alpaca-options-chains"),
    ).rejects.toThrow();
  });
});

describe("defineJob never resets a live instance (#7422)", () => {
  it("a fresh control re-defining the job keeps a running instance running", async () => {
    const d1 = new MockD1Database();
    const raw = buildAllFeedPipelineJobDefinitions({}).find(
      (d) => (d as { jobId: string }).jobId === "yahoo-nasdaq100-quotes",
    );
    expect(raw).toBeDefined();
    const offStores = () =>
      feedFirstPipelineStores(
        createJobPipelineStoresFromD1(d1 as unknown as Env["AGENT_DB"]),
        false,
      );
    // First control: define mints the instance (idle).
    const control1 = makeControl(offStores());
    await control1.defineJob(raw);
    const d1Stores = createJobPipelineStoresFromD1(
      d1 as unknown as Env["AGENT_DB"],
    );
    const minted = await d1Stores.instances.getInstance("yahoo-nasdaq100-quotes");
    expect(minted).not.toBeNull();
    expect(minted!.state).toBe("idle");
    // The run goes live on the shared instances store.
    await d1Stores.instances.saveInstance({
      ...minted!,
      state: "running",
      currentRunId: "run-live-1",
    });
    // A fresh control (a fresh memory definitions store, as the
    // file-first ensure composes on every door call) re-defines
    // the same job: the live instance must survive.
    const control2 = makeControl(offStores());
    await control2.defineJob(raw);
    const kept = await d1Stores.instances.getInstance("yahoo-nasdaq100-quotes");
    expect(kept).not.toBeNull();
    expect(kept!.state).toBe("running");
    expect(kept!.currentRunId).toBe("run-live-1");
  });
});

describe("the workflow deps under the switch (#7422)", () => {
  it("OFF + flag: definitions read memory, never D1", async () => {
    const d1 = new MockD1Database();
    const spy = spyDefinitionsQueries(d1);
    const env = { AGENT_DB: d1 as unknown as Env["AGENT_DB"] } as Env;
    const config = resolveFeedJobConfig({}, []);
    const deps = createJobPipelineWorkflowDeps(env, {
      feedJobConfig: config,
      applyDefinitionsSwitch: true,
    });
    expect(deps.definitionsFromFile).toBe(true);
    expect(
      await deps.stores.definitions.getDefinition("yahoo-nasdaq100-quotes"),
    ).toBeNull();
    expect(
      await deps.stores.definitions.getDefinition("enrich-test-job"),
    ).toBeNull();
    expect(spy.count()).toBe(0);
  });

  it("OFF without the flag (screen prepare): definitions stay D1", async () => {
    const d1 = new MockD1Database();
    const spy = spyDefinitionsQueries(d1);
    const env = { AGENT_DB: d1 as unknown as Env["AGENT_DB"] } as Env;
    const config = resolveFeedJobConfig({}, []);
    const deps = createJobPipelineWorkflowDeps(env, { feedJobConfig: config });
    expect(deps.definitionsFromFile).toBeUndefined();
    expect(
      await deps.stores.definitions.getDefinition("yahoo-nasdaq100-quotes"),
    ).toBeNull();
    expect(spy.count()).toBeGreaterThan(0);
  });

  it("ON + flag: definitions read D1 first with the file fallback (#7523)", async () => {
    const d1 = new MockD1Database();
    const spy = spyDefinitionsQueries(d1);
    const env = { AGENT_DB: d1 as unknown as Env["AGENT_DB"] } as Env;
    const config = resolveFeedJobConfig(
      {},
      [{ key: SWITCH_KEY, valueJson: "true", updatedAtMs: Date.now() }],
    );
    const deps = createJobPipelineWorkflowDeps(env, {
      feedJobConfig: config,
      applyDefinitionsSwitch: true,
    });
    expect(deps.definitionsFromFile).toBeUndefined();
    // #7523: ON composes DB-first with file fallback, so a missing
    // stored definition still resolves — from the file catalogue.
    expect(
      await deps.stores.definitions.getDefinition("yahoo-nasdaq100-quotes"),
    ).toMatchObject({ jobId: "yahoo-nasdaq100-quotes" });
    expect(spy.count()).toBeGreaterThan(0);
  });
});

describe("the workflow flow seeds the file-first definitions (#7422)", () => {
  it(
    "OFF run resolves the feed definition from file and never fails job_not_found",
    async () => {
      const d1 = new MockD1Database();
      const spy = spyDefinitionsQueries(d1);
      const env = { AGENT_DB: d1 as unknown as Env["AGENT_DB"] } as Env;
      const config = resolveFeedJobConfig({}, []);
      const deps = createJobPipelineWorkflowDeps(env, {
        feedJobConfig: config,
        applyDefinitionsSwitch: true,
      });
      const outcome = await runJobPipelineWorkflowFlow(
        deps,
        {
          do: async (_name, configOrFn, maybeFn) =>
            typeof configOrFn === "function"
              ? configOrFn()
              : maybeFn({
                  step: { name: _name, count: 1 },
                  attempt: 1,
                  config: configOrFn,
                }),
        } as never,
        { jobId: "yahoo-nasdaq100-quotes" },
        { workflowInstanceId: "wf-7422-1" },
      );
      expect(outcome.error ?? "").not.toMatch(/job_not_found/);
      expect(spy.count()).toBe(0);
      // The seeding landed in the workflow's memory store.
      expect(
        await deps.stores.definitions.getDefinition("yahoo-nasdaq100-quotes"),
      ).not.toBeNull();
    },
    30000,
  );
});
