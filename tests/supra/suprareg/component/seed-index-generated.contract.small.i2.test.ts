// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { SEED_INDEX } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import { orderSeedSets } from "../../../../src/supra/suprareg/seeding/seedIndex";
import { CAPABILITY_SEED_HANDLERS } from "../../../../src/supra/suprareg/seeding/seedHandlers";
import {
  PROVIDER_DEFINITIONS,
  BROKER_DEFINITIONS,
  DEFAULT_PROVIDER_SEEDS,
} from "../../../../src/supra/supratap/seeds/providers";
import { UNIVERSE_DEFINITIONS } from "../../../../src/supra/supratap/seeds/universes";
import { FEED_JOB_SEEDS } from "../../../../src/supra/supratap/seeds/feedJobs";
import {
  BROKERS,
  PROVIDERS,
  UNIVERSES,
  INDEXES,
  SECTORS,
  JOBS,
  STRATEGIES,
  PATTERNS,
  CAPABILITY_ROUTES,
} from "../../../../src/supra/suprareg/catalogue/index";
import { DEFAULT_CAPABILITY_ROUTES } from "../../../../src/supra/suprareg/core/capabilityRoutes";
import {
  DATA_PROVIDER_IDS,
  DATA_PROVIDER_KINDS,
} from "../../../../src/trading/dataProviders/contract";
import {
  BROKER_IDS,
  DATA_PROVIDER_IDENTITIES,
  BROKER_IDENTITIES,
} from "../../../../src/services/tenantProviders";
import { INDEX_MIN_MEMBERS } from "../../../../src/trading/indexMembership";
import {
  CATALOG_FILE_DEFINITIONS,
  listFileDefinitions,
} from "../../../../src/supra/suprares/seeds/definitions";
import { axisEntries, universeValues } from "../../../../src/supra/supraflo/seeds/vocabulary";
import {
  buildSeedingJobDefinition as buildFromReg,
  SEEDING_JOB_ID as REG_JOB_ID,
  SEED_RUN_STEP as REG_STEP,
} from "../../../../src/supra/suprareg/seeding/seedingJobDefinition";
import {
  buildSeedingJobDefinition as buildFromFlo,
  runSeedingJob,
  SEEDING_JOB_ID,
  type SeedingStepDeps,
  seedingStepDepsForHost,
} from "../../../../src/supra/supraflo/core/seeding/seedingJob";
import {
  applySmartSeed,
  planSmartSeed,
  seedContentHash,
  type SmartSeedStore,
} from "../../../../src/supra/suprareg/core/seedMechanism";
import { createSupraSetSettingsStore, resolveSeedingCadenceMinutes } from "@supra/set";
import { MockD1Database } from "../../../mock-d1";
import { InMemoryProviderConfigAdapter } from "../../../../src/data/inMemoryProviderConfigAdapter";
import { createInMemoryJobPipelineStores } from "../../../../src/data/inMemoryJobPipelineAdapter";
import { dispatchStartupJobs } from "../../../../src/supra/supraflo/core/startupGate";
import { createJobPipelineStoresFromD1 } from "../../../../src/data/createJobPipelinePorts";
import { ALL_SEED_ROW_AREAS } from "../../../../src/supra/suprareg/core/seedRows";

/**
 * Retired from flat tests/seed_index_7827.test.ts into the mirrored
 * generated suite (#8645, policy check (r) #8621), successor structure-only migration case carried into this home (flat file stays retired).
 * The seed index is generated from the one definition set by
 * scripts/generate-seed-index.mjs in the gen:all/gen:check set.
 */
describe("seed index #7827", () => {
  it("every capability seeds/ is registered with id/owner/deps/version", () => {
    for (const cap of readdirSync("src/supra")) {
      if (!existsSync(`src/supra/${cap}/seeds/index.ts`)) continue;
      const e = SEED_INDEX.find((x) => x.owner === cap);
      expect(e, cap).toBeTruthy();
      expect(e!.id).toBeTruthy();
      expect(e!.version).toBeGreaterThan(0);
      expect(Array.isArray(e!.dependencies)).toBe(true);
    }
  });
  it("migrations are structure-only: zero seed/legacy DML (#7827 item 2)", () => {
    // ENEO table-rebuild migrations (#6122/#6128, landed on main
    // after #7827) copy rows into the rebuilt shape inside the
    // migration — enumerated exactly below, identity copies only.
    // Every other migration: no INSERT/UPDATE/DELETE/REPLACE
    // anywhere — seed rows and legacy transforms (0006/0011
    // copies, 0012 backfill) run in the seeding job against the
    // retained *_legacy tables.
    const REBUILD_COPY_DML: Record<string, number> = {
      "20261224150000_eneo_s6_tenant_fk_6122.sql": 44,
      "20261225160000_eneo_s8_json_6128.sql": 6,
    };
    for (const f of readdirSync("src/data/migrations").filter((x) => x.endsWith(".sql"))) {
      const sql = readFileSync(`src/data/migrations/${f}`, "utf8").replace(/--.*$/gm, "");
      const dml = sql.match(/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/gim) ?? [];
      expect(dml.length, f).toBe(REBUILD_COPY_DML[f] ?? 0);
      if (!(f in REBUILD_COPY_DML)) {
        expect(
          /\b(INSERT|UPDATE|DELETE|REPLACE)\b[\s\S]*?;/i.test(
            sql.replace(/^\s*(CREATE|ALTER|DROP)[\s\S]*?;/gim, ""),
          ),
          f,
        ).toBe(false);
      }
    }
    // Legacy tables are retained by the migrations, never dropped
    // before seeding has copied and count-verified their rows.
    for (const f of ["0006_key_atomization_6117.sql", "0011_join_tables_6118.sql"]) {
      const sql = readFileSync(`src/data/migrations/${f}`, "utf8");
      expect(sql, f).not.toMatch(/DROP TABLE[^;]*_legacy/);
      expect(sql, f).toMatch(/RENAME TO `\w+_legacy`/);
    }
  });
});

/**
 * #7951 — capability seed homes census (18 of 35 registered).
 * Registered where real seed/reference/job-definition data
 * exists (11 handler-verified here, 7 provisioned by the seeding
 * job areas); documented no-data where the capability is a
 * skeleton (identity/ports/doors only), a code contract
 * (schemas/dispatch/envelope), or owns no seed/reference list
 * (17). SupraExe registered #8059 (broker seeds); SupraOps is
 * the 35th capability, no-data. No empty fake sets: every registered area count > 0,
 * derived from the one definition, handler count-verifies.
 *
 * No-data census (2026-12-18, code-read):
 * - Skeleton identity-only, no code moved yet: supraaud,
 *   suprabox, supracap, supraivv, supraops, suprapre, suprarev,
 *   suprarsi, suprasim, suprasyn, supraway.
 * - Code contracts, no seed/reference data set: supralin
 *   (reconcile schemas/operations), supraque (retry envelope +
 *   queue names), suprarec (run-ledger contract), suprasrv
 *   (serve stages), supravia (dispatch handler registry —
 *   code, capability routes are SupraReg bindings),
 *   suprawho (execution-context carrier; identity registration
 *   is SupraReg spine, explicitly not SupraWho).
 */

const REGISTERED_7951 = [
  "supradoc",
  "supraexe",
  "supraexp",
  "suprakno",
  "supramkt",
  "suprapay",
  "suprasec",
  "suprasoc",
  "suprasku",
  "suprasub",
  "supratik",
];
const NO_DATA = [
  "supraaud",
  "suprabox",
  "supracap",
  "supraivv",
  "supralin",
  "supraops",
  "suprapre",
  "supraque",
  "suprarec",
  "suprarev",
  "suprarsi",
  "suprasim",
  "suprasrv",
  "suprasyn",
  "supravia",
  "supraway",
  "suprawho",
];

describe("#7951 seed homes: 18 of 35 registered, 17 no-data", () => {
  it("census partitions all 35 capabilities exactly", () => {
    const caps = readdirSync("src/supra", { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(caps).toHaveLength(35);
    const registered = SEED_INDEX.map((e) => e.owner).sort();
    expect(registered).toHaveLength(18);
    expect([...registered, ...NO_DATA].sort()).toEqual(caps);
    for (const cap of REGISTERED_7951) {
      expect(registered, cap).toContain(cap);
      expect(existsSync(`src/supra/${cap}/seeds/index.ts`), cap).toBe(true);
    }
    for (const cap of NO_DATA) {
      expect(existsSync(`src/supra/${cap}/seeds/index.ts`), cap).toBe(false);
    }
  });

  it("index orders dependencies-first, suprareg first", () => {
    const ordered = orderSeedSets(SEED_INDEX);
    expect(ordered[0].id).toBe("suprareg-seeds");
    expect(ordered).toHaveLength(18);
  });

  it("every #7951 set has a provisioning handler that count-verifies >0", async () => {
    for (const cap of REGISTERED_7951) {
      const handler = CAPABILITY_SEED_HANDLERS[`${cap}-seeds`];
      expect(handler, cap).toBeTypeOf("function");
      const areas = await handler();
      expect(areas.length, cap).toBeGreaterThan(0);
      for (const area of areas) {
        expect(area.expected, `${cap}/${area.name}`).toBeGreaterThan(0);
        expect(area.after).toBe(area.expected);
      }
    }
    expect(Object.keys(CAPABILITY_SEED_HANDLERS).sort()).toEqual(
      REGISTERED_7951.map((c) => `${c}-seeds`).sort(),
    );
  });

  it("known counts: tik 7+7, sku 5, soc 1+4, pay 7, mkt 5+4+2, kno 4, doc 6+7+2, exp 48 routes, sec roles 7", async () => {
    const counts = async (cap: string) =>
      (await CAPABILITY_SEED_HANDLERS[`${cap}-seeds`]()).map((a) => a.expected);
    expect(await counts("supratik")).toEqual([7, 7]);
    expect(await counts("suprasku")).toEqual([5]);
    expect(await counts("suprasoc")).toEqual([1, 4]);
    expect(await counts("suprapay")).toEqual([7]);
    expect(await counts("supramkt")).toEqual([5, 4, 2]);
    expect(await counts("suprakno")).toEqual([4]);
    expect(await counts("supradoc")).toEqual([6, 7, 2]);
    expect((await counts("supraexp"))[0]).toBe(48);
    expect(await counts("supraexe")).toEqual([5]); // #8059 five broker seeds
    const sec = await CAPABILITY_SEED_HANDLERS["suprasec-seeds"]();
    expect(sec.find((a) => a.name === "roles")?.expected).toBe(7);
    expect(sec.find((a) => a.name === "permissions")?.expected).toBeGreaterThan(0);
    const sub = await CAPABILITY_SEED_HANDLERS["suprasub-seeds"]();
    expect(
      sub
        .filter((a) =>
          ["freeRunAllowances", "approvedFreeQuotas", "approvedFreeQuotaSettings"].includes(a.name),
        )
        .map((a) => a.expected),
    ).toEqual([4, 4, 1]);
  });
});

/**
 * #7827 item 1 — seed consolidation singularity census pin.
 * One definition each; every other home is a derived projection.
 * Counts are the code census (2026-12-18), not examples.
 */

describe("#7827 item 1: providers/brokers defined once (SupraTap seeds)", () => {
  it("census: 9 providers, 5 brokers incl tastytrade/ibkr, seeds derived", () => {
    expect(PROVIDER_DEFINITIONS).toHaveLength(9);
    expect(BROKER_DEFINITIONS.map((d) => d.id)).toEqual([
      "alpaca",
      "etrade",
      "public",
      "tastytrade",
      "ibkr",
    ]);
    expect(DEFAULT_PROVIDER_SEEDS.map((s) => s.id)).toEqual(PROVIDER_DEFINITIONS.map((d) => d.id));
    // #8547: adapter-backed providers seed enabled; registered-only seed disabled.
    expect(
      DEFAULT_PROVIDER_SEEDS.every(
        (s, i) => s.enabled === (PROVIDER_DEFINITIONS[i].lifecycleState === "enabled"),
      ),
    ).toBe(true);
  });
  it("catalogue/contract/tenant/vocabulary are projections, not copies", () => {
    expect(PROVIDERS.map((p) => p.id)).toEqual(PROVIDER_DEFINITIONS.map((d) => d.id));
    expect(BROKERS.map((b) => b.id)).toEqual(BROKER_DEFINITIONS.map((d) => d.id));
    expect([...DATA_PROVIDER_IDS]).toEqual(
      PROVIDER_DEFINITIONS.filter((d) => d.adapterBacked).map((d) => d.id),
    );
    for (const id of DATA_PROVIDER_IDS) {
      expect(DATA_PROVIDER_KINDS[id]).toBe(PROVIDER_DEFINITIONS.find((d) => d.id === id)?.kind);
    }
    expect([...BROKER_IDS]).toEqual(
      BROKER_DEFINITIONS.filter((d) => d.executionAdapter).map((d) => d.id),
    );
    expect(Object.keys(DATA_PROVIDER_IDENTITIES).sort()).toEqual([...DATA_PROVIDER_IDS].sort());
    expect(Object.keys(BROKER_IDENTITIES).sort()).toEqual([...BROKER_IDS].sort());
    expect(
      axisEntries("provider")
        .map((e) => e.id)
        .sort(),
    ).toEqual([...DATA_PROVIDER_IDS].sort());
    expect(
      axisEntries("broker")
        .map((e) => e.id)
        .sort(),
    ).toEqual([...BROKER_IDS].sort());
  });
});

describe("#7827 item 1: universes defined once, one picker", () => {
  it("census: 22 universes (11 index/listings + 11 sectors), metadata kind/source", () => {
    expect(UNIVERSE_DEFINITIONS).toHaveLength(22);
    expect(UNIVERSES).toHaveLength(23); // 22 definitions + ALL shard plan entry
    expect(INDEXES).toHaveLength(11);
    expect(SECTORS).toHaveLength(11);
    expect(UNIVERSES.every((u) => u.capability.includes(":"))).toBe(true);
    expect(Object.keys(INDEX_MIN_MEMBERS).sort()).toEqual(
      UNIVERSE_DEFINITIONS.map((d) => d.id).sort(),
    );
    const vocab = universeValues()
      .filter((e) => e.indexList)
      .map((e) => e.id);
    expect(vocab.sort()).toEqual(UNIVERSE_DEFINITIONS.map((d) => d.id).sort());
  });
});

describe("#7827 item 1: jobs/strategies/routes derived; seed index registered", () => {
  it("job picker = feed job seeds; routes = seeded routes", () => {
    expect(JOBS.map((j) => j.id)).toEqual(FEED_JOB_SEEDS.map((s) => s.jobId));
    expect(CAPABILITY_ROUTES).toHaveLength(DEFAULT_CAPABILITY_ROUTES.length);
    expect(CAPABILITY_ROUTES.map((r) => r.capability)).toEqual(
      DEFAULT_CAPABILITY_ROUTES.map((r) => r.capability),
    );
  });
  it("strategy/pattern pickers = SupraRes seed definitions (99 total)", () => {
    expect(CATALOG_FILE_DEFINITIONS).toHaveLength(99);
    expect(STRATEGIES.map((s) => s.id)).toEqual(listFileDefinitions("strategy").map((d) => d.id));
    expect(STRATEGIES).toHaveLength(75);
    expect(PATTERNS).toHaveLength(3);
  });
  it("generated index registers 18 capability seed sets (#7951), files exist", () => {
    expect(SEED_INDEX).toHaveLength(18);
    for (const e of SEED_INDEX) {
      expect(readFileSync(e.path, "utf8")).toContain("SEED_SET");
    }
  });
  it("derived catalogue files carry no literal picker lists", () => {
    for (const f of [
      "brokers",
      "providers",
      "universes",
      "indexes",
      "sectors",
      "jobs",
      "strategies",
      "patterns",
      "accountTypes",
      "assetTypes",
      "channels",
      "horizons",
      "modes",
      "reportFormats",
      "researchServices",
      "sessions",
      "tierPlans",
    ]) {
      const text = readFileSync(`src/supra/suprareg/catalogue/${f}.ts`, "utf8");
      expect(text, f).not.toMatch(/picker\("[a-zA-Z]+", "/);
      expect(text, f).toMatch(/#(7827|795[345])/);
    }
  });
});

describe("#7952/#7956: duplicate homes eliminated/derived", () => {
  it("broker catalogue/presentation/registry derive from execution blocks", async () => {
    const { BROKER_CATALOG } = await import("../../../../src/trading/brokerCatalog");
    const { brokerPresentation } = await import("../../../../src/trading/brokerPresentation");
    const { buildDefaultBrokerRegistry } = await import("../../../../src/config/brokerRegistry");
    const execution = PROVIDER_DEFINITIONS.filter((d) => d.execution);
    expect(Object.keys(BROKER_CATALOG)).toEqual(execution.map((d) => d.id));
    for (const d of execution) {
      expect(BROKER_CATALOG[d.id as keyof typeof BROKER_CATALOG].supports).toEqual(
        d.execution!.supports,
      );
      expect(brokerPresentation(d.id).label).toBe(d.displayName);
      expect(brokerPresentation(d.id).icon).toBe(d.execution!.presentation.icon);
    }
    expect(buildDefaultBrokerRegistry().brokers.map((b) => b.id)).toEqual(
      BROKER_DEFINITIONS.map((d) => d.id),
    );
    // No literal broker definitions in the projection modules.
    for (const f of [
      "src/trading/brokerCatalog.ts",
      "src/trading/brokerPresentation.ts",
      "src/config/brokerRegistry.ts",
    ]) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/supports: \{|PRESENTATIONS|CREDENTIAL_GUIDANCE/);
      expect(text, f).toContain("supratap/seeds/providers");
    }
  });
  it("vocabulary axes generated; JSON holds no provider/broker/universe/sector axis", () => {
    const vocabJson = JSON.parse(readFileSync("src/supra/supraflo/seeds/vocabulary.json", "utf8"));
    for (const axis of ["provider", "broker", "universe", "sector"]) {
      expect(vocabJson.axes[axis], axis).toBeUndefined();
    }
    expect(axisEntries("provider").map((e) => e.id)).toEqual(
      PROVIDER_DEFINITIONS.filter((d) => d.adapterBacked).map((d) => d.id),
    );
    expect(axisEntries("broker").map((e) => e.id)).toEqual(
      PROVIDER_DEFINITIONS.filter((d) => d.executionAdapter).map((d) => d.id),
    );
  });
  it("screener universes + copilot presets derive from the 22", async () => {
    const { UNIVERSES: screenerUniverses } = await import("../../../../src/trading/universes");
    const { INDEX_PRESETS } = await import("../../../../src/services/stockCopilotConfiguration");
    const screener = UNIVERSE_DEFINITIONS.filter((d) => d.screener);
    expect(Object.keys(screenerUniverses)).toEqual([...screener.map((d) => d.alias), "ALL"]);
    for (const [spelling, id] of Object.entries(INDEX_PRESETS)) {
      expect(UNIVERSE_DEFINITIONS.find((d) => d.alias === spelling)?.id).toBe(id);
    }
  });
  it("archived duplicates have zero callers in src", () => {
    expect(existsSync("src/config/channelBrokers.ts")).toBe(false);
    expect(existsSync("archive/src/config/channelBrokers.deprecated.ts")).toBe(true);
    expect(existsSync("archive/config/channel-brokers.deprecated.json")).toBe(true);
    expect(existsSync("archive/src/services/marketDataResearchUniverse.deprecated.ts")).toBe(true);
    expect(readFileSync("src/services/marketDataResearch.ts", "utf8")).not.toContain(
      "MARKET_DATA_RESEARCH_UNIVERSE:",
    );
    expect(readFileSync("src/config/curatedStockUniverse.ts", "utf8")).not.toContain(
      "export const YFINANCE",
    );
  });
});

/**
 * #7827 items 3+4+5 foundations (Builder A):
 * - SupraReg owns the seeding job definition; SupraFlo executes it.
 * - Provisioning consumes the generated seed index (seedAreas deleted).
 * - SupraSet smart seeding is live: one table, provenance columns,
 *   operator-modified marking, planner wired through the seeding job.
 * - Startup dispatches migration+seeding jobs (recorded stages/ledger),
 *   never direct function calls bypassing the ledger.
 */

function memorySmartStore(): SmartSeedStore & {
  rows: Map<string, { value: string; seedHash: string | null; operatorModified: boolean }>;
} {
  const rows = new Map<
    string,
    { value: string; seedHash: string | null; operatorModified: boolean }
  >();
  return {
    rows,
    async list() {
      return [...rows.entries()].map(([id, r]) => ({
        id,
        value: r.value,
        hash: seedContentHash(r.value),
        seedHash: r.seedHash,
        operatorModified: r.operatorModified,
      }));
    },
    async put(id, value, hash) {
      rows.set(id, { value, seedHash: hash, operatorModified: false });
    },
    async remove(id) {
      rows.delete(id);
    },
  };
}

describe("#7827 item 3: SupraReg owns seeding job definition", () => {
  it("one definition, re-exported by SupraFlo execution home", () => {
    expect(REG_JOB_ID).toBe("supraflo-seeding");
    expect(REG_STEP).toBe("seed.run");
    expect(buildFromFlo).toBe(buildFromReg);
    const def = buildFromReg(43200) as { jobId: string; root: { steps: unknown[] } };
    expect(def.jobId).toBe(SEEDING_JOB_ID);
    expect(def.root.steps).toEqual([{ step: "seed.run", params: {} }]);
  });

  it("startup dispatches migration then seeding jobs, refuses non-completed by name", async () => {
    const calls: string[] = [];
    const ok = async (jobId: string) => {
      calls.push(jobId);
      return { jobId, runId: `run-${jobId}`, state: "completed" };
    };
    const result = await dispatchStartupJobs(ok);
    expect(calls).toEqual(["suprapod-migration", "supraflo-seeding"]);
    expect(result.state).toBe("ready");
    expect(result.stages?.map((s) => s.stage)).toEqual(["migration", "seeding"]);
    await expect(
      dispatchStartupJobs(async (jobId) => ({ jobId, runId: "r", state: "failed", error: "boom" })),
    ).rejects.toThrow(/STARTUP_JOB_FAILED.*suprapod-migration/);
    const gate = readFileSync("src/supra/supraflo/core/startupGate.ts", "utf8");
    expect(gate).not.toContain("runSeedingJob(");
    expect(gate).not.toContain("runMigrationJob(");
  });
});

describe("#7827 item 4: generated seed index consumed, seedAreas deleted", () => {
  it("index registers 18 capability seed sets (#7827 item 1 + #7951 + supraexe #8059), ordered dependencies-first", () => {
    expect(SEED_INDEX.map((e) => e.id).sort()).toEqual([
      "supradoc-seeds",
      "supraexe-seeds",
      "supraexp-seeds",
      "supraflo-seeds",
      "suprakno-seeds",
      "supramkt-seeds",
      "suprapay-seeds",
      "suprapod-seeds",
      "suprapub-seeds",
      "suprareg-seeds",
      "suprares-seeds",
      "suprasec-seeds",
      "supraset-seeds",
      "suprasku-seeds",
      "suprasoc-seeds",
      "suprasub-seeds",
      "supratap-seeds",
      "supratik-seeds",
    ]);
    const ordered = orderSeedSets(SEED_INDEX).map((e) => e.id);
    expect(ordered[0]).toBe("suprareg-seeds");
    expect(existsSync("src/supra/suprareg/core/seedAreas.ts")).toBe(false);
  });

  it("orderSeedSets refuses unknown dependency and cycles by name", () => {
    expect(() =>
      orderSeedSets([{ id: "a", owner: "a", dependencies: ["ghost"], version: 1, path: "x" }]),
    ).toThrow(/SEED_INDEX_UNKNOWN_DEPENDENCY.*ghost/);
    expect(() =>
      orderSeedSets([
        { id: "a", owner: "a", dependencies: ["b"], version: 1, path: "x" },
        { id: "b", owner: "b", dependencies: ["a"], version: 1, path: "y" },
      ]),
    ).toThrow(/SEED_INDEX_CYCLE/);
  });

  it("provisioning refuses an index entry with no handler, by name", async () => {
    const deps: SeedingStepDeps = {
      providerConfigStore: new InMemoryProviderConfigAdapter(),
      definitionsStore: createInMemoryJobPipelineStores().definitions,
      env: {},
      cadenceMinutes: resolveSeedingCadenceMinutes({}),
      seedIndex: [{ id: "ghost-seeds", owner: "ghost", dependencies: [], version: 1, path: "x" }],
    };
    await expect(runSeedingJob(deps)).rejects.toThrow(/SEED_SET_UNHANDLED.*ghost-seeds/);
  });
});

describe("#7827 item 5: smart seeding live, one table with provenance", () => {
  it("planner preserves hash-drifted rows even without the flag", () => {
    const plan = planSmartSeed(
      [{ id: "a", hash: "2" }],
      [{ id: "a", hash: "operator", seedHash: "1", operatorModified: false }],
    );
    expect(plan).toEqual({ insert: [], update: [], delete: [], preserve: ["a"] });
  });

  it("applySmartSeed inserts, updates unmodified, preserves operator, deletes removed unmodified", async () => {
    const store = memorySmartStore();
    const first = await applySmartSeed(
      [
        { id: "a", value: "1" },
        { id: "b", value: "1" },
        { id: "gone", value: "1" },
      ],
      store,
      1,
    );
    expect(first.insert).toEqual(["a", "b", "gone"]);
    // Operator edits b through the operator path.
    store.rows.set("b", { value: "op", seedHash: seedContentHash("1"), operatorModified: true });
    const second = await applySmartSeed(
      [
        { id: "a", value: "2" },
        { id: "b", value: "2" },
        { id: "new", value: "1" },
      ],
      store,
      2,
    );
    expect(second).toEqual({ insert: ["new"], update: ["a"], delete: ["gone"], preserve: ["b"] });
    expect(store.rows.get("a")?.value).toBe("2");
    expect(store.rows.get("b")?.value).toBe("op");
    expect(store.rows.has("gone")).toBe(false);
  });

  it("D1 settings store: seed provenance columns + operator marking, same table", async () => {
    const d1 = new MockD1Database();
    const store = createSupraSetSettingsStore(d1 as never);
    const plan = await store.applySeedSettings(
      "global",
      [{ key: "startupGate.enabled", value: "1" }],
      1,
    );
    expect(plan.insert).toEqual(["startupGate.enabled"]);
    let rows = await store.listSettingSeedRows("global");
    expect(rows).toEqual([
      expect.objectContaining({
        key: "startupGate.enabled",
        value: "1",
        seedHash: seedContentHash("1"),
        seedVersion: 1,
        operatorModified: false,
      }),
    ]);
    await store.setSetting("global", "startupGate.enabled", "0", { updatedBy: "op" });
    rows = await store.listSettingSeedRows("global");
    expect(rows[0]).toMatchObject({ value: "0", operatorModified: true, seedVersion: 1 });
    // Re-seed with a changed default preserves the operator value.
    const again = await store.applySeedSettings(
      "global",
      [{ key: "startupGate.enabled", value: "1" }],
      2,
    );
    expect(again.preserve).toEqual(["startupGate.enabled"]);
    expect((await store.listSettings("global"))["startupGate.enabled"]).toBe("0");
    const cols = d1.sqlite.prepare("PRAGMA table_info(agent_mcp_settings)").all() as Array<{
      name: string;
    }>;
    expect(cols.map((c) => c.name)).toEqual(
      expect.arrayContaining(["seed_hash", "seed_version", "operator_modified"]),
    );
  });

  it("seeding job smart-seeds SupraSet global defaults and reports index + settings counts", async () => {
    const d1 = new MockD1Database();
    const deps: SeedingStepDeps = {
      providerConfigStore: new InMemoryProviderConfigAdapter(),
      definitionsStore: createInMemoryJobPipelineStores().definitions,
      env: {},
      cadenceMinutes: resolveSeedingCadenceMinutes({}),
      settingsStore: createSupraSetSettingsStore(d1 as never),
    };
    const first = await runSeedingJob(deps);
    // Dependencies-first over the generated (alphabetical) index:
    // suprareg provisions first, then every dependent in index order.
    expect(first.seedSets.map((s) => s.id)).toEqual([
      "suprareg-seeds",
      "supradoc-seeds",
      "supraexe-seeds",
      "supraexp-seeds",
      "supraflo-seeds",
      "suprakno-seeds",
      "supramkt-seeds",
      "suprapay-seeds",
      "suprapod-seeds",
      "suprapub-seeds",
      "suprares-seeds",
      "suprasec-seeds",
      "supraset-seeds",
      "suprasku-seeds",
      "suprasoc-seeds",
      "suprasub-seeds",
      "supratap-seeds",
      "supratik-seeds",
    ]);
    expect(first.settingsSeeded.insert).toContain("startupGate.enabled");
    const second = await runSeedingJob(deps);
    expect(second.settingsSeeded.insert).toEqual([]);
    expect(second.settingsSeeded.preserve).toContain("startupGate.enabled");
  });
});

/**
 * #7827 item 5 — smart seeding beyond settings: every seed
 * area (spine, providers, capability routes, definitions,
 * settings) plans through the one planner against one-table
 * provenance. Operator-modified rows are preserved on re-run;
 * seed-owned rows carry seed_hash/seed_version in their own
 * table. Expected-vs-actual counts asserted per area.
 */

describe("#7827 item 5: all seed areas smart-seed with provenance", () => {
  it("provenance columns exist on every seed-area table", () => {
    const d1 = new MockD1Database();
    const tables = [
      ...ALL_SEED_ROW_AREAS.map((a) => a.table),
      "job_pipeline_definitions",
      "agent_mcp_settings",
    ];
    for (const table of tables) {
      const cols = d1.sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{
        name: string;
      }>;
      expect(
        cols.map((c) => c.name),
        table,
      ).toEqual(expect.arrayContaining(["seed_hash", "seed_version", "operator_modified"]));
    }
  });

  it("seeding stamps provenance; operator edits survive re-seeding", async () => {
    const d1 = new MockD1Database();
    const db = d1 as unknown as D1Database;
    const stores = createJobPipelineStoresFromD1(db);
    const deps = () => seedingStepDepsForHost({ AGENT_DB: db }, stores.definitions, {});

    const first = await runSeedingJob(deps());
    // Every area planned through smart seeding.
    for (const area of ALL_SEED_ROW_AREAS) {
      expect(first.areaPlans[area.name], area.name).toBeDefined();
    }
    expect(first.areaPlans.definitions.insert).toHaveLength(53);
    expect(first.areaPlans.settings.insert.length).toBeGreaterThan(0);
    expect(first.providersTotal).toBe(9);
    expect(first.routesTotal).toBe(5);

    const stamped = (table: string) =>
      (
        d1.sqlite
          .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE seed_hash IS NOT NULL`)
          .get() as { n: number }
      ).n;
    expect(stamped("tenants")).toBe(2); // identical legacy rows adopted
    expect(stamped("agent_data_providers")).toBe(9);
    expect(stamped("agent_data_provider_routes")).toBe(5);
    expect(stamped("job_pipeline_definitions")).toBe(53);
    expect(stamped("agent_mcp_settings")).toBeGreaterThan(0);

    // Operator writes in the same tables: enable a provider,
    // rename a tenant, retune a definition schedule.
    d1.sqlite.exec(
      "UPDATE agent_data_providers SET enabled = 1, operator_modified = 1 WHERE id = 'yahoo'",
    );
    d1.sqlite.exec(
      "UPDATE tenants SET display_name = 'Operator Tenant', operator_modified = 1 WHERE id = 'primary'",
    );

    const second = await runSeedingJob(deps());
    expect(second.areaPlans.providers.preserve).toContain("yahoo");
    expect(second.areaPlans.tenants.preserve).toContain("primary");
    expect(second.areaPlans.definitions.insert).toEqual([]);
    expect(second.areaPlans.definitions.update).toEqual([]);
    expect(second.definitionsWritten).toBe(0);
    const provider = d1.sqlite
      .prepare("SELECT enabled FROM agent_data_providers WHERE id = 'yahoo'")
      .get() as { enabled: number };
    expect(provider.enabled).toBe(1);
    const tenant = d1.sqlite
      .prepare("SELECT display_name FROM tenants WHERE id = 'primary'")
      .get() as { display_name: string };
    expect(tenant.display_name).toBe("Operator Tenant");
  });
});

describe("catalogue client projections (#8912)", () => {
  it("derive from SupraRes seed definitions via the client entry", async () => {
    const { listFileDefinitions: listClient } = await import("@supra/res/client");
    expect(PATTERNS).toHaveLength(listClient("pattern").length);
    expect(STRATEGIES).toHaveLength(listClient("strategy").length);
  });
});
