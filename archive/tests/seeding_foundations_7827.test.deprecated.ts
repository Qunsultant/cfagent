// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
// @vitest-environment node
/**
 * #7827 items 3+4+5 foundations (Builder A):
 * - SupraReg owns the seeding job definition; SupraFlo executes it.
 * - Provisioning consumes the generated seed index (seedAreas deleted).
 * - SupraSet smart seeding is live: one table, provenance columns,
 *   operator-modified marking, planner wired through the seeding job.
 * - Startup dispatches migration+seeding jobs (recorded stages/ledger),
 *   never direct function calls bypassing the ledger.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildSeedingJobDefinition as buildFromReg,
  SEEDING_JOB_ID as REG_JOB_ID,
  SEED_RUN_STEP as REG_STEP,
} from "../src/supra/suprareg/seeding/seedingJobDefinition";
import {
  buildSeedingJobDefinition as buildFromFlo,
  runSeedingJob,
  SEEDING_JOB_ID,
  type SeedingStepDeps,
} from "../src/supra/supraflo/core/seeding/seedingJob";
import { SEED_INDEX } from "../src/supra/suprareg/seeding/seedIndex.generated";
import { orderSeedSets } from "../src/supra/suprareg/seeding/seedIndex";
import {
  applySmartSeed,
  planSmartSeed,
  seedContentHash,
  type SmartSeedStore,
} from "../src/supra/suprareg/core/seedMechanism";
import { createSupraSetSettingsStore } from "@supra/set";
import { MockD1Database } from "./mock-d1";
import { InMemoryProviderConfigAdapter } from "../src/data/inMemoryProviderConfigAdapter";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { resolveSeedingCadenceMinutes } from "@supra/set";
import { dispatchStartupJobs } from "../src/supra/supraflo/core/startupGate";

function memorySmartStore(): SmartSeedStore & {
  rows: Map<string, { value: string; seedHash: string | null; operatorModified: boolean }>;
} {
  const rows = new Map<string, { value: string; seedHash: string | null; operatorModified: boolean }>();
  return {
    rows,
    async list() {
      return [...rows.entries()].map(([id, r]) => ({
        id, value: r.value, hash: seedContentHash(r.value),
        seedHash: r.seedHash, operatorModified: r.operatorModified,
      }));
    },
    async put(id, value, hash) {
      rows.set(id, { value, seedHash: hash, operatorModified: false });
    },
    async remove(id) { rows.delete(id); },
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
  it("index registers 17 capability seed sets (#7827 item 1 + #7951), ordered dependencies-first", () => {
    expect(SEED_INDEX.map((e) => e.id).sort()).toEqual([
      "supradoc-seeds", "supraexp-seeds", "supraflo-seeds",
      "suprakno-seeds", "supramkt-seeds", "suprapay-seeds",
      "suprapod-seeds", "suprapub-seeds", "suprareg-seeds",
      "suprares-seeds", "suprasec-seeds", "supraset-seeds",
      "suprasku-seeds", "suprasoc-seeds", "suprasub-seeds",
      "supratap-seeds", "supratik-seeds",
    ]);
    const ordered = orderSeedSets(SEED_INDEX).map((e) => e.id);
    expect(ordered[0]).toBe("suprareg-seeds");
    expect(existsSync("src/supra/suprareg/core/seedAreas.ts")).toBe(false);
  });

  it("orderSeedSets refuses unknown dependency and cycles by name", () => {
    expect(() => orderSeedSets([
      { id: "a", owner: "a", dependencies: ["ghost"], version: 1, path: "x" },
    ])).toThrow(/SEED_INDEX_UNKNOWN_DEPENDENCY.*ghost/);
    expect(() => orderSeedSets([
      { id: "a", owner: "a", dependencies: ["b"], version: 1, path: "x" },
      { id: "b", owner: "b", dependencies: ["a"], version: 1, path: "y" },
    ])).toThrow(/SEED_INDEX_CYCLE/);
  });

  it("provisioning refuses an index entry with no handler, by name", async () => {
    const deps: SeedingStepDeps = {
      providerConfigStore: new InMemoryProviderConfigAdapter(),
      definitionsStore: createInMemoryJobPipelineStores().definitions,
      env: {}, cadenceMinutes: resolveSeedingCadenceMinutes({}),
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
      [{ id: "a", value: "1" }, { id: "b", value: "1" }, { id: "gone", value: "1" }],
      store, 1,
    );
    expect(first.insert).toEqual(["a", "b", "gone"]);
    // Operator edits b through the operator path.
    store.rows.set("b", { value: "op", seedHash: seedContentHash("1"), operatorModified: true });
    const second = await applySmartSeed(
      [{ id: "a", value: "2" }, { id: "b", value: "2" }, { id: "new", value: "1" }],
      store, 2,
    );
    expect(second).toEqual({ insert: ["new"], update: ["a"], delete: ["gone"], preserve: ["b"] });
    expect(store.rows.get("a")?.value).toBe("2");
    expect(store.rows.get("b")?.value).toBe("op");
    expect(store.rows.has("gone")).toBe(false);
  });

  it("D1 settings store: seed provenance columns + operator marking, same table", async () => {
    const d1 = new MockD1Database();
    const store = createSupraSetSettingsStore(d1 as never);
    const plan = await store.applySeedSettings("global", [
      { key: "startupGate.enabled", value: "1" },
    ], 1);
    expect(plan.insert).toEqual(["startupGate.enabled"]);
    let rows = await store.listSettingSeedRows("global");
    expect(rows).toEqual([expect.objectContaining({
      key: "startupGate.enabled", value: "1",
      seedHash: seedContentHash("1"), seedVersion: 1, operatorModified: false,
    })]);
    await store.setSetting("global", "startupGate.enabled", "0", { updatedBy: "op" });
    rows = await store.listSettingSeedRows("global");
    expect(rows[0]).toMatchObject({ value: "0", operatorModified: true, seedVersion: 1 });
    // Re-seed with a changed default preserves the operator value.
    const again = await store.applySeedSettings("global", [
      { key: "startupGate.enabled", value: "1" },
    ], 2);
    expect(again.preserve).toEqual(["startupGate.enabled"]);
    expect((await store.listSettings("global"))["startupGate.enabled"]).toBe("0");
    const cols = d1.sqlite.prepare("PRAGMA table_info(agent_mcp_settings)").all() as Array<{ name: string }>;
    expect(cols.map((c) => c.name)).toEqual(expect.arrayContaining([
      "seed_hash", "seed_version", "operator_modified",
    ]));
  });

  it("seeding job smart-seeds SupraSet global defaults and reports index + settings counts", async () => {
    const d1 = new MockD1Database();
    const deps: SeedingStepDeps = {
      providerConfigStore: new InMemoryProviderConfigAdapter(),
      definitionsStore: createInMemoryJobPipelineStores().definitions,
      env: {}, cadenceMinutes: resolveSeedingCadenceMinutes({}),
      settingsStore: createSupraSetSettingsStore(d1 as never),
    };
    const first = await runSeedingJob(deps);
    expect(first.seedSets.map((s) => s.id)).toEqual([
      "suprareg-seeds", "supradoc-seeds", "supraexp-seeds",
      "supratap-seeds", "suprapub-seeds", "suprapod-seeds",
      "supraflo-seeds", "suprakno-seeds", "supramkt-seeds",
      "suprapay-seeds", "suprares-seeds", "suprasec-seeds",
      "supraset-seeds", "suprasku-seeds", "suprasoc-seeds",
      "suprasub-seeds", "supratik-seeds",
    ]);
    expect(first.settingsSeeded.insert).toContain("startupGate.enabled");
    const second = await runSeedingJob(deps);
    expect(second.settingsSeeded.insert).toEqual([]);
    expect(second.settingsSeeded.preserve).toContain("startupGate.enabled");
  });
});
