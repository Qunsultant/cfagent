// superseded-by: tests/supra/suprareg/component/seeding-one-place.generated.contract.small.i2.test.ts (#8070 archive absorption, Joint-Successors #8763)
// @vitest-environment node
/**
 * Issue #7654 — one seeding place, full-scope pins:
 * migration DDL-only, smart seeding (one-table provenance, operator rows preserved),
 * dataset write verified by persisted count, verification
 * aspect, enrich partial cause, ledger dedupe, logical job
 * sequence, one universe list (22 IndexId) + complete picker,
 * provider x dataset job ids, routes in SupraReg, SupraFlo
 * §4 structure/barrel, all 34 jobs seeded with counts.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applySmartSeedRows } from "../src/supra/suprareg/core/seedMechanism";
import { createInMemorySeedRowStore } from "../src/data/seedRowStores";
import { SPINE_SEED_AREAS } from "../src/supra/suprareg/core/seedRows";
import { DEFAULT_CAPABILITY_ROUTES } from "@supra/reg";
import { withVerificationAspect, VerificationError } from "../src/supra/supraflo/core/verificationAspect";
import { LOGICAL_JOB_SEQUENCE, sortByLogicalSequence } from "../src/supra/supraflo/core/jobSequence";
import { FEED_JOB_SEEDS, RETIRED_FEED_JOB_ALIASES } from "../src/supra/supratap/seeds/feedJobs";
import { universeValues } from "../src/supra/supraflo/seeds/vocabulary";
import { universeOptions } from "../src/client/vocabularyOptions";
import { runSeedingJob } from "../src/supra/supraflo/core/seeding/seedingJob";
import { InMemoryProviderConfigAdapter } from "../src/data/inMemoryProviderConfigAdapter";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { resolveSeedingCadenceMinutes } from "@supra/set";
import { dedupeWorkflowRuns, type WorkflowRun } from "../src/services/workflowRuns";

describe("#7654 migration DDL-only", () => {
  it("no INSERT/UPDATE/DELETE in any migration", () => {
    const dir = "src/data/migrations";
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
      const sql = readFileSync(`${dir}/${file}`, "utf8")
        .replace(/--.*$/gm, "");
      // Structure-only (#7827 item 2): no DML at all — legacy
      // transforms and seed rows run in the seeding job.
      expect(sql, file).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/im);
    }
  });
  it("recreate seeds retired: no INSERT in recreate_seeds.sql", () => {
    const sql = readFileSync("src/data/ddl/d1/recreate_seeds.sql", "utf8")
      .replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/im);
  });
});

describe("#7827 item 5 smart seeding one table with provenance", () => {
  it("inserts, preserves operator rows, updates seed-owned, deletes removed unmodified", async () => {
    const area = SPINE_SEED_AREAS.find((a) => a.name === "tenants")!;
    const store = createInMemorySeedRowStore();
    const first = await applySmartSeedRows(area, store, 1);
    expect(first.insert).toHaveLength(2);
    // Operator edits one tenant in the same table.
    const rows = await store.listSeedRows(area);
    const edited = rows.find((r) => r.id === "primary")!;
    store.operatorPut(area, [edited.cells[0], edited.cells[1], "Operator Name", edited.cells[3]]);
    // Seed file changes both names + drops iros: operator row
    // preserved, iros (seed-owned unmodified, removed) deleted.
    const changed = {
      ...area,
      rows: [["primary", "real", "Seed Name", "2026-12-09T00:00:00.000Z"]] as const,
    };
    const second = await applySmartSeedRows(changed, store, 2);
    expect(second.preserve).toEqual(["primary"]);
    expect(second.delete).toEqual(["iros"]);
    const after = await store.listSeedRows(area);
    expect(after).toHaveLength(1);
    expect(after[0].cells[2]).toBe("Operator Name");
    expect(after[0].operatorModified).toBe(true);
  });
});

describe("#7654 verification aspect (AOP/OTel seam)", () => {
  it("success only when persisted count matches received", async () => {
    const ok = await withVerificationAspect(
      { operation: "feed.persist", expected: 101, readPersistedCount: async () => 101 },
      async () => "done",
    );
    expect(ok).toBe("done");
    await expect(withVerificationAspect(
      { operation: "feed.persist", expected: 101, readPersistedCount: async () => 0 },
      async () => "done",
    )).rejects.toBeInstanceOf(VerificationError);
  });
});

describe("#7654 logical sequence + universes + picker", () => {
  it("sequence is seed feed enrich analyze generate evaluate deliver store serve", () => {
    expect([...LOGICAL_JOB_SEQUENCE].slice(0, 10)).toEqual([
      "migrate", "seed", "feed", "enrich", "analyze", "generate", "evaluate", "deliver", "store", "serve",
    ]);
    const sorted = sortByLogicalSequence([
      { family: "deliver", jobId: "d" }, { family: "seed", jobId: "s" },
      { family: "feed", jobId: "f" }, { family: "evaluate", jobId: "e" },
    ]).map((j) => j.jobId);
    expect(sorted).toEqual(["s", "f", "e", "d"]);
  });
  it("one universe list: 22 IndexId incl 11 sectors with source metadata", () => {
    const index = universeValues().filter((e) => e.indexList);
    expect(index).toHaveLength(22);
    expect(index.filter((e) => e.kind === "sector-list")).toHaveLength(11);
    for (const e of index) expect(e.source, e.id).toBeTruthy();
    expect(universeOptions("index")).toHaveLength(22);
  });
});

describe("#7654 provider x dataset ids + routes in SupraReg", () => {
  it("feed ids are provider-dataset, universe is run input", () => {
    for (const seed of FEED_JOB_SEEDS) {
      expect(seed.jobId, seed.jobId).not.toContain("nasdaq100");
      expect(seed.jobId.startsWith(`${seed.sourceId}-`) || seed.dataset === "universe").toBe(true);
    }
    expect(FEED_JOB_SEEDS.map((s) => s.jobId)).toContain("yahoo-quotes");
    // Old universe-baked id resolves as retired alias with its universe.
    expect(RETIRED_FEED_JOB_ALIASES["yahoo-nasdaq100-quotes"]).toMatchObject({
      jobId: "yahoo-quotes", universe: "nasdaq100",
    });
  });
  it("capability routes live in SupraReg barrel", () => {
    expect(DEFAULT_CAPABILITY_ROUTES).toHaveLength(5);
    expect(existsSync("src/supra/suprareg/core/capabilityRoutes.ts")).toBe(true);
    expect(existsSync("src/supra/supratap/seeds/capabilityRoutes.ts")).toBe(false);
  });
});

describe("#7654 SupraFlo §4 structure", () => {
  it("config/core/ports/adapters/gateway + barrel only at root", () => {
    for (const d of ["config", "core", "ports", "adapters", "gateway"]) {
      expect(existsSync(`src/supra/supraflo/${d}`), d).toBe(true);
    }
    const rootFiles = readdirSync("src/supra/supraflo").filter((f) => f.endsWith(".ts"));
    expect(rootFiles).toEqual(["index.ts"]);
  });
});

describe("#7654 seeding all 34 jobs, smart-seeded, counts", () => {
  it("seeds 53 definitions (52 catalogue + migration) + 9 providers + 5 routes; re-run inserts 0", async () => {
    const deps = {
      providerConfigStore: new InMemoryProviderConfigAdapter(),
      definitionsStore: createInMemoryJobPipelineStores().definitions,
      env: {},
      cadenceMinutes: resolveSeedingCadenceMinutes({}),
    };
    const first = await runSeedingJob(deps);
    expect(first.providersTotal).toBe(9);
    expect(first.routesTotal).toBe(5);
    expect(first.definitionsTotal).toBe(53);
    expect(first.definitionsWritten).toBe(53);
    expect(await deps.definitionsStore.listDefinitions()).toHaveLength(53);
    const second = await runSeedingJob(deps);
    expect(second.definitionsWritten).toBe(0);
    expect(second.providersAdded).toBe(0);
    expect(second.routesAdded).toBe(0);
  });
});

describe("#7654 ledger dedupe", () => {
  it("duplicate Unknown row for same engine job+start is dropped", () => {
    const base = {
      workflow: "w", family: "feed", title: "t", source: "job-chain",
      trigger: "manual", triggerDetail: "", triggeredBy: null,
      engineJobId: "yahoo-quotes", startedAt: "2026-12-12T00:00:00.000Z",
      stages: [],
    } as unknown as WorkflowRun;
    const runs = dedupeWorkflowRuns([
      { ...base, id: "1", runId: "1", status: "completed" } as WorkflowRun,
      { ...base, id: "2", runId: "2", status: "unknown" } as WorkflowRun,
    ]);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe("completed");
  });
});

describe("#7654 all jobs + Yahoo all stages proof counts", () => {
  it("catalogue carries every family; Yahoo chain ids present; stage kinds complete", async () => {
    const { buildJobDefinitionSeedRows } = await import(
      "../src/supra/supraflo/core/catalogueDefinitions"
    );
    const { listJobDefinitionSpecs, addressableStages } = await import(
      "../src/supra/supraflo/seeds/jobDefinitionCatalog"
    );
    const ids = buildJobDefinitionSeedRows().map((r) => r.jobId);
    // Yahoo all stages: feed -> enrich -> analyze -> generate ->
    // deliver + chain; evaluate/store/serve ride spec stages.
    for (const id of [
      "yahoo-quotes",
      "yahoo-quotes-enrich",
      "yahoo-quotes-enrich-analyze",
      "yahoo-quotes-enrich-analyze-generate",
      "yahoo-quotes-enrich-analyze-generate-deliver",
      "pipe:yahoo-quotes",
      "yahoo-fundamentals",
      "yahoo-technicals",
      "yahoo-sentiment",
      "screener",
      "research",
      "opportunity-hunt",
    ]) {
      expect(ids, id).toContain(id);
    }
    const kinds = new Set(
      listJobDefinitionSpecs().flatMap((s) => addressableStages(s).map((st) => st.kind)),
    );
    for (const kind of ["feed", "enrich", "analyze", "generate", "evaluate", "deliver", "store", "serve"]) {
      expect(kinds.has(kind), kind).toBe(true);
    }
    expect(ids.length).toBe(51);
  });
});
