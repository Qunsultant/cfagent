// @vitest-environment node
/**
 * Issue #6892 — the D1 home for the four research stores
 * (`research_settings`, `research_task_store`, `research_runs`,
 * `research_evaluations`, migration 0115). The async twin of the
 * DO-SQLite ports (`researchStorePorts.ts`): same methods, same
 * projections, same orders — but the rows live in D1, so workflow
 * residency can read and write them with no DO sql handle. The DO
 * tables are frozen and unread; new rows write here natively.
 *
 * Pinned contracts:
 *  - Migration 0115 owns the four tables' re-create DDL (suffixed codes;
 *    the plain codes stay with #6116's migration 0114, which first moved
 *    the tables to D1); the Drizzle schema maps it (columns agree,
 *    pinned both ways).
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
import { FakeD1Database } from "./helpers/fakeD1";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import {
  createD1ResearchStoreDb,
  createD1ResearchStorePorts,
  ensureResearchStoreSchema,
} from "../src/data/d1ResearchStoreAdapter";
import { createResearchStorePortsFromD1 } from "../src/data/createResearchStoreD1Ports";
import {
  researchSettings,
  researchTaskStore,
  researchRuns,
  researchEvaluations,
} from "../src/data/drizzleSchema";
import {
  ALL_MIGRATIONS,
  MIGRATION_0115_RESEARCH_STORES,
  applyMigrations,
} from "../src/data/migrationRunner";
import { d1MigrationSql } from "../src/data/schemaComponent/d1Catalogue";
import type {
  ResearchRunInsert,
  ResearchEvaluationInsert,
} from "../src/data/researchStorePorts";

function ddlColumns(sql: string, table: string): string[] {
  // The CREATE TABLE block may lay its columns out one-per-line or
  // several-per-line (main's #6116 DDL packs them) and may close with
  // an indented paren; split on commas and take the first token of
  // each segment instead of assuming a one-column-per-line layout
  // with a column-zero close. CONSTRAINT segments are not columns.
  const block = sql
    .split(`CREATE TABLE IF NOT EXISTS ${table} (`)[1]
    .split(/\n\s*\)/)[0];
  return block
    .split(",")
    .map((part) => part.trim().split(/\s+/)[0])
    .filter((name) => name && name !== "CONSTRAINT");
}

function schemaColumns(table: unknown): string[] {
  const rawColumns = getTableConfig(table as any).columns as any;
  return Array.isArray(rawColumns)
    ? rawColumns.map((c: any) => c.name as string)
    : Object.keys(rawColumns).map((s) =>
        s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
      );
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
  it("migration 0115 is registered and creates all four tables", async () => {
    expect(ALL_MIGRATIONS).toContain(MIGRATION_0115_RESEARCH_STORES);
    const mock = new FakeD1Database();
    const db = createD1ResearchStoreDb(mock as any);
    const applied = await applyMigrations(db as any, [
      MIGRATION_0115_RESEARCH_STORES,
    ]);
    expect(applied).toEqual([115]);
    for (const table of [
      "research_settings",
      "research_task_store",
      "research_runs",
      "research_evaluations",
    ]) {
      const found = mock.sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
        )
        .all(table);
      expect(found).toHaveLength(1);
    }
    const sql = d1MigrationSql(115);
    for (const table of [
      "research_settings",
      "research_task_store",
      "research_runs",
      "research_evaluations",
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });

  it("the Drizzle schema maps migration 0115's DDL column for column", () => {
    const sql = MIGRATION_0115_RESEARCH_STORES.sql;
    expect(ddlColumns(sql, "research_settings").sort()).toEqual(
      schemaColumns(researchSettings).sort(),
    );
    expect(ddlColumns(sql, "research_task_store").sort()).toEqual(
      schemaColumns(researchTaskStore).sort(),
    );
    expect(ddlColumns(sql, "research_runs").sort()).toEqual(
      schemaColumns(researchRuns).sort(),
    );
    expect(ddlColumns(sql, "research_evaluations").sort()).toEqual(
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
    const count = mock.sqlite
      .prepare("SELECT COUNT(*) AS n FROM research_settings")
      .get() as { n: number };
    expect(count.n).toBe(1);
  });

  it("task KV round-trips with list-by-prefix and delete", async () => {
    const mock = new FakeD1Database();
    const ports = createD1ResearchStorePorts(createD1ResearchStoreDb(mock as any));
    expect(await ports.tasks.get("task-1")).toBeNull();
    expect(await ports.tasks.list("task-")).toEqual([]);
    await ports.tasks.set("task-1", JSON.stringify({ id: "task-1", status: "queued" }));
    await ports.tasks.set("task-2", JSON.stringify({ id: "task-2", status: "running" }));
    await ports.tasks.set("other-1", JSON.stringify({ id: "other-1" }));
    expect(await ports.tasks.get("task-1")).toBe(
      JSON.stringify({ id: "task-1", status: "queued" }),
    );
    expect((await ports.tasks.list("task-")).map((r) => r.key).sort()).toEqual([
      "task-1",
      "task-2",
    ]);
    await ports.tasks.delete("task-1");
    expect(await ports.tasks.get("task-1")).toBeNull();
    expect((await ports.tasks.list("task-")).map((r) => r.key)).toEqual(["task-2"]);
    // Deleting an absent key is a no-op, never a throw.
    await ports.tasks.delete("task-absent");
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
    await ports.runs.replaceRun(
      runInsert({ status: "no_qualifying", ideasCount: 0 }),
    );
    const count = mock.sqlite
      .prepare("SELECT COUNT(*) AS n FROM research_runs")
      .get() as { n: number };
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
    await expect(
      ports.evaluations.insertEvaluation(evaluationInsert()),
    ).rejects.toThrow();
  });

  it("the D1 ports self-ensure lazily via migration 0115 only", async () => {
    const mock = new FakeD1Database();
    const db = createD1ResearchStoreDb(mock as any);
    expect(await ensureResearchStoreSchema(db)).toEqual([115]);
    const ports = createD1ResearchStorePorts(db);
    await ports.ensureSchema();
    await ports.ensureSchema();
    const markers = mock.sqlite
      .prepare("SELECT version FROM _migrations ORDER BY version")
      .all()
      .map((row: any) => row.version);
    expect(markers).toEqual([115]);
  });

  it("the tables start empty: no backfill of DO history", async () => {
    const mock = new FakeD1Database();
    const ports = createD1ResearchStorePorts(createD1ResearchStoreDb(mock as any));
    expect(await ports.settings.get("research.quoteFreshnessSeconds")).toBeNull();
    expect(await ports.tasks.list("")).toEqual([]);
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
