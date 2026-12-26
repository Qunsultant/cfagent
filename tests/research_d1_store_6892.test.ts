// @vitest-environment node
/**
 * Issue #6892 — the D1 home for the four research stores
 * (`research_settings`, `research_task_store`, `research_runs`,
 * `research_evaluations`). The async twin of the
 * DO-SQLite ports (`researchStorePorts.ts`): same methods, same
 * projections, same orders — but the rows live in D1, so workflow
 * residency can read and write them with no DO sql handle. The DO
 * tables are frozen and unread; new rows write here natively.
 *
 * Pinned contracts:
 *  - The generated Drizzle SQL owns the four tables' DDL
 *    (`0000_initial_schema`, #7279; the tables first landed on D1
 *    via #6116's migration 0114 and the #7279 cutover externalized
 *    them into the single schema); the Drizzle schema maps it
 *    (columns agree, pinned both ways).
 *  - The D1 ports round-trip: settings KV set/get overwrite;
 *    task KV set/get/list/delete; runs replaceRun upserts by
 *    run_id and list newest-first; evaluations append
 *    insert-or-throw and list oldest-first.
 *  - FAIL-SOFT reads are contract: settings/tasks get → null when
 *    absent, list → [] when empty; run/evaluation reads keep the
 *    legacy shape (callers wrap in try/catch).
 *  - The tables start empty: no backfill of DO history.
 *  - Composition root: bound AGENT_DB resolves to the D1 ports;
 *    unbound resolves to null — never a throw, never silently to
 *    the DO adapter or in-memory.
 */
import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { FakeD1Database } from "./helpers/fakeD1";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { externalTableSql } from "../src/data/externalDdl";
import { applyMigrations, type MigrationDb } from "../src/data/migrationRunner";
import {
  createD1ResearchStoreDb,
  createD1ResearchStorePorts,
  ensureResearchStoreSchema,
} from "../src/data/d1ResearchStoreAdapter";
import { createResearchStorePortsFromD1 } from "../src/data/createResearchStoreD1Ports";
import {
  createD1ResearchTaskLedgerDb,
  D1ResearchTaskLedgerStore,
} from "../src/data/d1ResearchTaskLedgerAdapter";
import {
  researchSettings,
  researchTaskStore,
  researchRuns,
  researchEvaluations,
} from "../src/data/drizzleSchema";
import type { ResearchRunInsert, ResearchEvaluationInsert } from "../src/data/researchStorePorts";

function externalColumns(table: string): string[] {
  // Main's d1_unified_schedule pattern (#7279): execute the
  // externalized CREATE TABLE on a real in-memory SQLite DB and
  // read the columns back — no DDL-text parsing, so packed
  // columns, FK clauses, and indexes cannot skew the comparison.
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec(externalTableSql(table));
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  db.close();
  return rows.map((r) => r.name);
}

function schemaColumns(table: unknown): string[] {
  const rawColumns = getTableConfig(table as any).columns as any;
  return Array.isArray(rawColumns)
    ? rawColumns.map((c: any) => c.name as string)
    : Object.keys(rawColumns).map((s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
}

function runInsert(overrides: Partial<ResearchRunInsert> = {}): ResearchRunInsert {
  return {
    runId: "run-1",
    trigger: "manual",
    userLogin: "owner@example.com",
    createdAt: "2026-12-06T10:00:00.000Z",
    rulesVersion: "1",
    status: "published",
    ideasCount: 2,
    reportJson: JSON.stringify({ runId: "run-1", ideas: [{}, {}] }),
    ...overrides,
  };
}

function evaluationInsert(
  overrides: Partial<ResearchEvaluationInsert> = {},
): ResearchEvaluationInsert {
  return {
    id: "eval-1",
    runId: "run-1",
    evaluatedAt: "2026-12-06T11:00:00.000Z",
    evaluationJson: JSON.stringify({ runId: "run-1", aggregates: { evaluated: 2 } }),
    ...overrides,
  };
}

describe("research D1 home (#6892)", () => {
  it("the generated Drizzle migrations create all four tables", async () => {
    const mock = new FakeD1Database(true);
    const db = createD1ResearchStoreDb(mock as any);
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    for (const table of [
      "research_settings",
      "research_task_store",
      "research_runs",
      "research_evaluations",
    ]) {
      const found = mock.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
        .all(table);
      expect(found).toHaveLength(1);
    }
    const tags = mock.sqlite
      .prepare("SELECT hash FROM __drizzle_migrations ORDER BY hash")
      .all()
      .map((row: any) => row.hash);
    expect(tags).toEqual([
      "0000_initial_schema",
      "0001_seeds",
      "0002_restore_stock_market_screen",
      "0003_schedule_tick_history",
      "0004_spine_default_parents",
      "0005_useful_princess_powerful",
      "0006_key_atomization_6117",
      "0007_job_definition_seeds",
      "0008_async_jobs_d1_ledger_7505",
      "0009_strategy_profiles_broker",
      "0010_same_exodus",
      "0011_join_tables_6118",
      "0012_catalog_kind_equity_7558",
      "20261213172223_sessionstore_exit_7385",
      "20261217144600_schedule_settings_d1_7894",
      "20261218001338_research_tasks_7895",
      "20261220044000_job_enriched_datasets_7838",
      "20261220161800_tik_goals_7853",
      "20261223040147_stock_copilot_activity_mode_7530",
      "20261224140000_eneo_s5_derived_counters_6120",
      "20261224150000_eneo_s6_tenant_fk_6122",
      "20261224230000_preset_scope_8015",
      "20261225160000_eneo_s8_json_6128",
      "20261225235900_supraset_seed_provenance_7827",
    ]); // Issue #7353 — version 3 (0002 restore); #7320 S2 — version 4 (0003 tick history); #7146 — version 5 (0004 spine parents); #7481 — version 6 (0005 loop settings); #6117 — version 7 (0006 atomic keys); #7146 — version 8 (0007 job definition seeds); version 9 (0008 async jobs ledger); version 10 (0009 profile broker) Issue #7424 — version 11 (0010 watchdog markers) is recorded too.
  });

  it("the Drizzle schema maps the generated DDL column for column", () => {
    expect(externalColumns("research_settings").sort()).toEqual(
      schemaColumns(researchSettings).sort(),
    );
    expect(externalColumns("research_task_store").sort()).toEqual(
      schemaColumns(researchTaskStore).sort(),
    );
    expect(externalColumns("research_runs").sort()).toEqual(schemaColumns(researchRuns).sort());
    expect(externalColumns("research_evaluations").sort()).toEqual(
      schemaColumns(researchEvaluations).sort(),
    );
  });

  it("settings KV round-trips; a second set overwrites the one row", async () => {
    const mock = new FakeD1Database();
    const ports = createD1ResearchStorePorts(createD1ResearchStoreDb(mock as any));
    expect(await ports.settings.get("research.quoteFreshnessSeconds")).toBeNull();
    await ports.settings.set("research.quoteFreshnessSeconds", "3600");
    expect(await ports.settings.get("research.quoteFreshnessSeconds")).toBe("3600");
    await ports.settings.set("research.quoteFreshnessSeconds", "1800");
    expect(await ports.settings.get("research.quoteFreshnessSeconds")).toBe("1800");
    const count = mock.sqlite.prepare("SELECT COUNT(*) AS n FROM research_settings").get() as {
      n: number;
    };
    expect(count.n).toBe(1);
  });

  it("the D1 task ledger round-trips with relational history assembly (#7895)", async () => {
    const mock = new FakeD1Database();
    const ledgerDb = createD1ResearchTaskLedgerDb(mock as any);
    await applyMigrations(ledgerDb as unknown as MigrationDb);
    const store = new D1ResearchTaskLedgerStore(ledgerDb);
    expect(await store.get("task-1")).toBeNull();
    const task = {
      id: "task-1",
      idempotencyKey: "k-1",
      trigger: "manual" as const,
      userLogin: "alice",
      status: "queued" as const,
      createdAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:00.000Z",
      heartbeatAt: "2026-12-18T00:00:00.000Z",
      history: [{ status: "queued" as const, at: "2026-12-18T00:00:00.000Z" }],
    };
    await store.insert(task);
    const read = await store.get("task-1");
    expect(read?.status).toBe("queued");
    expect(read?.history).toEqual(task.history);
    // Append-only history: an update persists only the new transition.
    await store.update({
      ...task,
      status: "claimed",
      history: [
        ...task.history,
        { status: "claimed" as const, at: "2026-12-18T00:01:00.000Z", note: "claimed" },
      ],
    });
    const after = await store.get("task-1");
    expect(after?.history.map((h) => h.status)).toEqual(["queued", "claimed"]);
    expect(after?.history[1].note).toBe("claimed");
    expect((await store.findByIdempotencyKey("k-1"))?.id).toBe("task-1");
    await store.delete("task-1");
    expect(await store.get("task-1")).toBeNull();
    // Deleting an absent id is a no-op, never a throw.
    await store.delete("task-absent");
  });

  it("runs replaceRun upserts by run_id; reads list newest-first", async () => {
    const mock = new FakeD1Database();
    const ports = createD1ResearchStorePorts(createD1ResearchStoreDb(mock as any));
    expect(await ports.runs.getReportJsonValue("run-1")).toBeUndefined();
    expect(await ports.runs.listReportJsonValues()).toEqual([]);
    await ports.runs.replaceRun(runInsert());
    await ports.runs.replaceRun(
      runInsert({
        runId: "run-2",
        createdAt: "2026-12-06T11:00:00.000Z",
        ideasCount: 0,
        status: "no_qualifying",
        reportJson: JSON.stringify({ runId: "run-2", ideas: [] }),
      }),
    );
    expect(await ports.runs.getReportJsonValue("run-1")).toBe(
      JSON.stringify({ runId: "run-1", ideas: [{}, {}] }),
    );
    // Newest first: run-2 (11:00) before run-1 (10:00).
    const values = await ports.runs.listReportJsonValues();
    expect(values).toEqual([
      JSON.stringify({ runId: "run-2", ideas: [] }),
      JSON.stringify({ runId: "run-1", ideas: [{}, {}] }),
    ]);
    // A second replaceRun for run-1 overwrites the one row.
    await ports.runs.replaceRun(runInsert({ status: "no_qualifying", ideasCount: 0 }));
    const count = mock.sqlite.prepare("SELECT COUNT(*) AS n FROM research_runs").get() as {
      n: number;
    };
    expect(count.n).toBe(2);
    expect(await ports.runs.getReportJsonValue("run-1")).toBe(
      JSON.stringify({ runId: "run-1", ideas: [{}, {}] }),
    );
    const refs = await ports.runs.listRunRefs();
    expect(refs.map((r) => r.runId).sort()).toEqual(["run-1", "run-2"]);
  });

  it("evaluations append insert-or-throw and list oldest-first", async () => {
    const mock = new FakeD1Database();
    const ports = createD1ResearchStorePorts(createD1ResearchStoreDb(mock as any));
    expect(await ports.evaluations.listEvaluationJsonValues()).toEqual([]);
    expect(await ports.evaluations.listEvaluatedRunIds()).toEqual([]);
    await ports.evaluations.insertEvaluation(evaluationInsert());
    await ports.evaluations.insertEvaluation(
      evaluationInsert({
        id: "eval-2",
        evaluatedAt: "2026-12-06T12:00:00.000Z",
        evaluationJson: JSON.stringify({ runId: "run-1", aggregates: { evaluated: 0 } }),
      }),
    );
    expect(await ports.evaluations.listEvaluationJsonValues()).toEqual([
      JSON.stringify({ runId: "run-1", aggregates: { evaluated: 2 } }),
      JSON.stringify({ runId: "run-1", aggregates: { evaluated: 0 } }),
    ]);
    expect(await ports.evaluations.listEvaluatedRunIds()).toEqual(["run-1", "run-1"]);
    // A duplicate id surfaces the storage error, never overwrites.
    await expect(ports.evaluations.insertEvaluation(evaluationInsert())).rejects.toThrow();
  });

  it("runtime ensureResearchStoreSchema is a no-op (#7331); pre-deploy migrations populate __drizzle_migrations", async () => {
    const mock = new FakeD1Database(true);
    const db = createD1ResearchStoreDb(mock as any);
    expect(await ensureResearchStoreSchema(db)).toEqual([]);
    expect(await applyMigrations(db as unknown as MigrationDb)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    const ports = createD1ResearchStorePorts(db);
    await ports.ensureSchema();
    await ports.ensureSchema();
    const tags = mock.sqlite
      .prepare("SELECT hash FROM __drizzle_migrations ORDER BY hash")
      .all()
      .map((row: any) => row.hash);
    expect(tags).toEqual([
      "0000_initial_schema",
      "0001_seeds",
      "0002_restore_stock_market_screen",
      "0003_schedule_tick_history",
      "0004_spine_default_parents",
      "0005_useful_princess_powerful",
      "0006_key_atomization_6117",
      "0007_job_definition_seeds",
      "0008_async_jobs_d1_ledger_7505",
      "0009_strategy_profiles_broker",
      "0010_same_exodus",
      "0011_join_tables_6118",
      "0012_catalog_kind_equity_7558",
      "20261213172223_sessionstore_exit_7385",
      "20261217144600_schedule_settings_d1_7894",
      "20261218001338_research_tasks_7895",
      "20261220044000_job_enriched_datasets_7838",
      "20261220161800_tik_goals_7853",
      "20261223040147_stock_copilot_activity_mode_7530",
      "20261224140000_eneo_s5_derived_counters_6120",
      "20261224150000_eneo_s6_tenant_fk_6122",
      "20261224230000_preset_scope_8015",
      "20261225160000_eneo_s8_json_6128",
      "20261225235900_supraset_seed_provenance_7827",
    ]); // Issue #7353 — version 3 (0002 restore); #7320 S2 — version 4 (0003 tick history); #7146 — version 5 (0004 spine parents); #7481 — version 6 (0005 loop settings); #6117 — version 7 (0006 atomic keys); #7146 — version 8 (0007 job definition seeds); version 9 (0008 async jobs ledger); version 10 (0009 profile broker) Issue #7424 — version 11 (0010 watchdog markers) is recorded too.
  });

  it("the tables start empty: no backfill of DO history", async () => {
    const mock = new FakeD1Database();
    const ports = createD1ResearchStorePorts(createD1ResearchStoreDb(mock as any));
    expect(await ports.settings.get("research.quoteFreshnessSeconds")).toBeNull();
    expect("tasks" in ports).toBe(false);
    expect(await ports.runs.listReportJsonValues()).toEqual([]);
    expect(await ports.evaluations.listEvaluationJsonValues()).toEqual([]);
  });

  it("composition root: bound AGENT_DB resolves to D1 ports, unbound to null", () => {
    const mock = new FakeD1Database();
    const bound = createResearchStorePortsFromD1({ AGENT_DB: mock as any });
    expect(bound).not.toBeNull();
    expect(createResearchStorePortsFromD1({})).toBeNull();
    expect(createResearchStorePortsFromD1({ AGENT_DB: undefined })).toBeNull();
  });
});
