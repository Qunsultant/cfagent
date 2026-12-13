// @vitest-environment node
/**
 * Issue #5865 — the append-only definition history that historical replay
 * (#4467) reads.
 *
 * Pins:
 *  - 5865-P01 saving a definition appends its version; the current pointer
 *    still moves forward, and the history keeps every version;
 *  - 5865-P02 a version is immutable: re-saving the same version does not
 *    fork or rewrite it;
 *  - 5865-P03 an unknown version reads null (never the current definition —
 *    a replay must not silently use today's config);
 *  - 5865-P04 the backfill is idempotent and seeds from the current pointer;
 *  - 5865-P05 the D1 migration 0074 really creates the table.
 */
import { describe, expect, it } from "vitest";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import type { JobDefinition } from "../src/data/jobPipelinePorts";
import { JOB_PIPELINE_DEFINITION_VERSIONS_BACKFILL } from "../src/data/doSqliteJobPipelineAdapter";
import { externalTableSql } from "../src/data/externalDdl";
import { d1MigrationSql } from "../src/data/schemaComponent/d1Catalogue.deprecated";

function definition(version: number, marker: string): JobDefinition {
  return {
    jobId: "yahoo-nasdaq100-technicals",
    name: "NASDAQ100 technicals",
    root: { kind: "stage", stage: "feed", children: [] } as never,
    rawConfig: { marker },
    config: { marker } as never,
    version,
    updatedAt: `2026-11-20T00:00:0${version}.000Z`,
  } as never;
}

describe("5865-P01 versions accumulate while the pointer moves", () => {
  it("keeps v1 in history when v2 becomes current", async () => {
    const stores = createInMemoryJobPipelineStores();
    await stores.definitions.saveDefinition(definition(1, "first"));
    await stores.definitions.saveDefinition(definition(2, "second"));

    const current = await stores.definitions.getDefinition("yahoo-nasdaq100-technicals");
    expect((current as { version: number }).version).toBe(2);

    const v1 = await stores.definitions.getDefinitionVersion(
      "yahoo-nasdaq100-technicals",
      1,
    );
    const v2 = await stores.definitions.getDefinitionVersion(
      "yahoo-nasdaq100-technicals",
      2,
    );
    expect((v1 as { config: { marker: string } }).config.marker).toBe("first");
    expect((v2 as { config: { marker: string } }).config.marker).toBe("second");
  });
});

describe("5865-P02 a version is immutable", () => {
  it("re-saving the same version does not rewrite the recorded definition", async () => {
    const stores = createInMemoryJobPipelineStores();
    await stores.definitions.saveDefinition(definition(1, "original"));
    await stores.definitions.saveDefinition(definition(1, "tampered"));

    const v1 = await stores.definitions.getDefinitionVersion(
      "yahoo-nasdaq100-technicals",
      1,
    );
    expect((v1 as { config: { marker: string } }).config.marker).toBe("original");
  });
});

describe("5865-P03 an unknown version is null, never today's definition", () => {
  it("refuses to answer with the current config", async () => {
    const stores = createInMemoryJobPipelineStores();
    await stores.definitions.saveDefinition(definition(1, "only"));
    const missing = await stores.definitions.getDefinitionVersion(
      "yahoo-nasdaq100-technicals",
      99,
    );
    expect(missing).toBeNull();
  });
});

describe("5865-P04 the backfill is idempotent and seeds from the pointer", () => {
  it("inserts only missing rows, from job_pipeline_definitions", () => {
    expect(JOB_PIPELINE_DEFINITION_VERSIONS_BACKFILL).toContain("INSERT OR IGNORE");
    expect(JOB_PIPELINE_DEFINITION_VERSIONS_BACKFILL).toContain(
      "FROM job_pipeline_definitions",
    );
    // Issue #6117 (S3 key atomization) — the backfill seeds the
    // atomic key columns (job_id, version); the old encoded-id
    // construction (`job_id || ':' || version`) is gone.
    expect(JOB_PIPELINE_DEFINITION_VERSIONS_BACKFILL).toContain(
      "SELECT job_id, version",
    );
    expect(JOB_PIPELINE_DEFINITION_VERSIONS_BACKFILL).not.toContain("|| ':' ||");
  });
});

describe("5865-P05 the D1 consolidated schema creates the table", () => {
  it("builds the CREATE TABLE from externalized Drizzle DDL", () => {
    const initialSql = d1MigrationSql(1);
    const tableSql = externalTableSql("job_pipeline_definition_versions");
    expect(initialSql).toContain(tableSql);
    expect(tableSql).toMatch(/CREATE TABLE(?:\s+IF NOT EXISTS)? `?job_pipeline_definition_versions`?/i);
    // Issue #6117 (S3 key atomization) — the table is keyed by
    // the composite (job_id, version); the old single-column
    // `id TEXT PRIMARY KEY` is gone, and no `id` column remains.
    expect(tableSql).toMatch(/PRIMARY KEY\s*\(\s*`?job_id`?\s*,\s*`?version`?\s*\)/i);
    expect(tableSql).not.toMatch(/^\s*`?id`?\s+text/m);
    expect(tableSql).toMatch(/`?definition_json`?\s+text NOT NULL/i);
  });
});

describe("5865-P06 the D1 residency backfills too, not just the DO one", () => {
  it("seed migration 0001 carries the idempotent backfill after 0000 CREATE", () => {
    const schemaSql = d1MigrationSql(1);
    const seedSql = d1MigrationSql(2);
    expect(schemaSql).toMatch(/CREATE TABLE(?:\s+IF NOT EXISTS)? `?job_pipeline_definition_versions`?/i);
    expect(seedSql).toContain("INSERT OR IGNORE INTO job_pipeline_definition_versions");
    expect(seedSql).toContain("FROM job_pipeline_definitions");
  });
});
