// superseded-by: tests/key_atomization_census_6117.test.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #6117 (S3 key atomization) — census pin for the five
 * atomized primary keys.
 *
 * The five tables that carried an encoded key in their PK now
 * carry a composite PK on atomic columns, and the encoded
 * column is gone (dropped, not left as a non-key column
 * holding the encoded value). This pin fails if an encoded
 * key is reintroduced: a regression in any of the five
 * tables' PK shapes, or a resurrection of the encoded `id` /
 * `key` column, fails the build. It also pins the one FK the
 * atomization repointed: job_delivery_datasets.input_artifact_id
 * references job_generated_datasets(id) — the generated
 * dataset's id — not job_pipeline_artifacts(id).
 */
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import {
  agentPriceCatalogue,
  jobDeliveryDatasets,
  jobGeneratedDatasets,
  jobPipelineArtifacts,
  jobPipelineDefinitionVersions,
  jobPipelineInstances,
  masDeliveryClaims,
} from "../src/data/drizzleSchema";
import { externalTableSql } from "../src/data/externalDdl";
import { GENERATED_SQL_MIGRATIONS, splitSqlBreakpoints } from "../src/data/migrations/index.deprecated";
import { runLegacySeedTransforms, type LegacyTransformDb } from "../src/supra/suprareg/seeding/legacyTransforms";

/** Adapt node:sqlite to the seeding transform's D1-shaped handle. */
function transformDb(db: DatabaseSync): LegacyTransformDb {
  return {
    prepare: (sql: string) => ({
      bind: (...params: unknown[]) => ({
        run: async () => db.prepare(sql).run(...(params as never[])),
        first: async <T>() => (db.prepare(sql).get(...(params as never[])) ?? null) as T | null,
        all: async <T>() => db.prepare(sql).all(...(params as never[])) as T[],
      }),
    }),
  };
}

type Table = Parameters<typeof getTableConfig>[0];

/** The single composite PK's columns, in declared order. */
function pkColumns(table: Table): string[] {
  const config = getTableConfig(table) as unknown as {
    primaryKeys: Array<{ columns: Array<{ name: string }> }>;
  };
  expect(config.primaryKeys).toHaveLength(1);
  return config.primaryKeys[0].columns.map((c) => c.name);
}

/** Every column name on the table, in Drizzle order. */
function columnNames(table: Table): string[] {
  const raw = (getTableConfig(table) as unknown as { columns: unknown }).columns as
    | Array<{ name: string }>
    | Record<string, string>;
  return Array.isArray(raw)
    ? raw.map((c) => c.name)
    : Object.keys(raw).map((s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
}

describe("S3 key atomization census pin (#6117)", () => {
  it("migration 0006 (structure) + seeding transform preserves 124 legacy run rows and atomizes their instance keys (#7827 item 2)", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE job_pipeline_definitions (
        job_id TEXT PRIMARY KEY, name TEXT NOT NULL, definition_json TEXT NOT NULL,
        version INTEGER NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE job_pipeline_definition_versions (
        id TEXT PRIMARY KEY, job_id TEXT NOT NULL, version INTEGER NOT NULL,
        definition_json TEXT NOT NULL, updated_at TEXT NOT NULL,
        FOREIGN KEY (job_id) REFERENCES job_pipeline_definitions(job_id),
        UNIQUE(job_id, version)
      );
      CREATE TABLE job_pipeline_artifacts (
        id TEXT PRIMARY KEY, run_id TEXT NOT NULL, artifact_key TEXT NOT NULL,
        value_json TEXT NOT NULL
      );
      CREATE TABLE agent_price_catalogue (
        id TEXT PRIMARY KEY, family TEXT NOT NULL, price_usd REAL NOT NULL,
        updated_at_ms INTEGER NOT NULL, approval_status TEXT NOT NULL DEFAULT 'proposed',
        approved_by TEXT, approved_at_ms INTEGER, product_id TEXT NOT NULL,
        segment TEXT NOT NULL DEFAULT 'default', version INTEGER NOT NULL,
        effective_from_ms INTEGER NOT NULL, effective_to_ms INTEGER
      );
      CREATE TABLE mas_delivery_claims (
        key TEXT PRIMARY KEY, claimed_at TEXT NOT NULL
      );
      CREATE TABLE job_delivery_datasets (
        id TEXT PRIMARY KEY, created_at TEXT NOT NULL, job_id TEXT NOT NULL,
        generate_job_id TEXT NOT NULL, source_id TEXT NOT NULL, dataset TEXT NOT NULL,
        run_id TEXT NOT NULL, status TEXT NOT NULL, as_of TEXT NOT NULL,
        rows_persisted INTEGER NOT NULL, input_artifact_id TEXT NOT NULL,
        artifact_json TEXT NOT NULL,
        FOREIGN KEY (job_id) REFERENCES job_pipeline_definitions(job_id),
        FOREIGN KEY (generate_job_id) REFERENCES job_pipeline_definitions(job_id),
        FOREIGN KEY (source_id) REFERENCES agent_data_providers(id),
        FOREIGN KEY (input_artifact_id) REFERENCES job_generated_datasets(id)
      );
      CREATE TABLE tenants (id TEXT PRIMARY KEY);
      CREATE TABLE agent_data_providers (id TEXT PRIMARY KEY);
      CREATE TABLE unified_schedules (id TEXT PRIMARY KEY);
      CREATE TABLE agent_async_jobs (job_id TEXT PRIMARY KEY);
      CREATE TABLE job_pipeline_instances (
        job_id TEXT PRIMARY KEY, state TEXT NOT NULL, desired_state TEXT NOT NULL,
        current_run_id TEXT, run_started_at TEXT, run_trigger TEXT, run_kind TEXT,
        run_origin_id TEXT, run_schedule_id TEXT, run_async_job_id TEXT,
        run_workflow_instance_id TEXT, run_definition_version INTEGER,
        run_provenance_json TEXT, checkpoint_json TEXT, stage_checkpoint_json TEXT,
        stage_desired_json TEXT, last_error TEXT, updated_at TEXT NOT NULL,
        FOREIGN KEY (job_id, run_definition_version) REFERENCES job_pipeline_definition_versions(job_id, version)
      );
      CREATE TABLE job_stage_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT NOT NULL,
        claim_key TEXT NOT NULL, run_id TEXT NOT NULL, job_id TEXT NOT NULL,
        stage_id TEXT NOT NULL, unit_id TEXT, action TEXT NOT NULL, at TEXT NOT NULL,
        started_at TEXT, ended_at TEXT, detail TEXT, stage_status TEXT,
        duration_ms INTEGER, unit_count INTEGER, failed_unit_count INTEGER,
        result_ref TEXT, definition_version INTEGER, tenant_id TEXT,
        FOREIGN KEY (job_id) REFERENCES job_pipeline_definitions(job_id),
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (job_id, definition_version) REFERENCES job_pipeline_definition_versions(job_id, version)
      );
      CREATE TABLE job_generated_datasets (id TEXT PRIMARY KEY);
    `);
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(`
      INSERT INTO job_pipeline_definitions VALUES ('job-0', 'job', '{}', 1, '2026-12-10T00:00:00.000Z');
      INSERT INTO job_pipeline_definition_versions VALUES ('job-0:1', 'job-0', 1, '{}', '2026-12-10T00:00:00.000Z');
      INSERT INTO job_generated_datasets VALUES ('generated-1');
      INSERT INTO agent_data_providers VALUES ('source');
      INSERT INTO job_pipeline_artifacts VALUES ('run-0\u0001artifact', 'run-0', 'artifact', '{}');
      INSERT INTO agent_price_catalogue (id, family, price_usd, updated_at_ms, product_id, segment, version, effective_from_ms)
        VALUES ('cat-goal-default-v1', 'goal', 1.25, 1, 'goal', 'default', 1, 1);
      INSERT INTO mas_delivery_claims VALUES ('run-0::slack', '2026-12-10T00:00:00.000Z');
      INSERT INTO job_delivery_datasets VALUES (
        'delivery-1', '2026-12-10T00:00:00.000Z', 'job-0', 'job-0', 'source',
        '{}', 'run-0', 'sent', '2026-12-10T00:00:00.000Z', 1, 'generated-1', '{}'
      );
      INSERT INTO job_stage_events (
        event_key, claim_key, run_id, job_id, stage_id, action, at, definition_version
      ) VALUES ('event-1', 'claim-1', 'run-0', 'job-0', 'stage-1', 'complete', '2026-12-10T00:00:00.000Z', 1);
    `);

    const insert = db.prepare(
      "INSERT INTO job_pipeline_instances (job_id, state, desired_state, updated_at) VALUES (?, 'running', 'running', '2026-12-10T00:00:00.000Z')",
    );
    for (let index = 0; index < 124; index += 1) {
      insert.run(`job-${index}\u0001run\u0001run-${index}`);
    }
    db.exec("PRAGMA foreign_keys = OFF;");

    const migration = GENERATED_SQL_MIGRATIONS.find(
      (entry) => entry.tag === "0006_key_atomization_6117",
    );
    expect(migration).toBeDefined();
    for (const statement of splitSqlBreakpoints(migration!.sql)) {
      db.exec(statement);
    }
    // Structure only: new tables exist empty, legacy retained.
    expect(db.prepare("SELECT COUNT(*) AS count FROM job_pipeline_instances").get()).toEqual({ count: 0 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM job_pipeline_instances_6117_legacy").get()).toEqual({ count: 124 });
    // Seeding reproduces the transform incl. key-splitting,
    // count-verifies, then drops the legacy tables.
    const legacyTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%_6117_legacy'").all() as Array<{ name: string }>;
    const counts = await runLegacySeedTransforms(transformDb(db));
    // One transform per retained legacy table (derived, not a literal).
    expect(counts.transforms).toHaveLength(legacyTables.length);
    expect(counts.transforms.every((t) => t.expected === t.actual && t.dropped)).toBe(true);
    expect(counts.transforms.find((t) => t.table === "job_pipeline_instances")).toMatchObject({ expected: 124, actual: 124 });
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%_6117_legacy'").all()).toEqual([]);

    const rows = db.prepare(
      "SELECT job_id, run_key FROM job_pipeline_instances ORDER BY job_id",
    ).all() as Array<{ job_id: string; run_key: string }>;
    expect(rows).toHaveLength(124);
    expect(rows.every((row) => !row.job_id.includes("\u0001run\u0001"))).toBe(true);
    expect(rows.every((row) => row.run_key.startsWith("run-"))).toBe(true);
    expect(db.prepare("SELECT COUNT(*) AS count FROM job_pipeline_artifacts").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM job_pipeline_definition_versions").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM agent_price_catalogue").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM mas_delivery_claims").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM job_delivery_datasets").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM job_stage_events").get()).toEqual({ count: 1 });
    expect(
      db.prepare("SELECT id, event_key, job_id, definition_version FROM job_stage_events").get(),
    ).toEqual({ id: 1, event_key: "event-1", job_id: "job-0", definition_version: 1 });
    expect(db.prepare("SELECT run_id, destination FROM mas_delivery_claims").get()).toEqual({
      run_id: "run-0",
      destination: "slack",
    });

    db.exec("PRAGMA foreign_keys = ON;");
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

    const instanceColumns = db.prepare("PRAGMA table_info(job_pipeline_instances)").all() as Array<{ name: string }>;
    expect(instanceColumns.map((column) => column.name)).toContain("run_key");
    const instanceForeignKeys = db.prepare("PRAGMA foreign_key_list(job_pipeline_instances)").all() as Array<{
      from: string;
      to: string;
      table: string;
    }>;
    expect(instanceForeignKeys).toContainEqual(
      expect.objectContaining({
        from: "job_id",
        to: "job_id",
        table: "job_pipeline_definition_versions",
      }),
    );
    const stageEventForeignKeys = db.prepare("PRAGMA foreign_key_list(job_stage_events)").all() as Array<{
      from: string;
      to: string;
      table: string;
    }>;
    expect(stageEventForeignKeys).toContainEqual(
      expect.objectContaining({
        from: "definition_version",
        to: "version",
        table: "job_pipeline_definition_versions",
      }),
    );
  });
  it("job_pipeline_artifacts is keyed by (run_id, artifact_key), and its encoded id is gone", () => {
    expect(pkColumns(jobPipelineArtifacts)).toEqual(["run_id", "artifact_key"]);
    expect(columnNames(jobPipelineArtifacts)).not.toContain("id");
  });

  it("job_pipeline_definition_versions is keyed by (job_id, version), and its encoded id is gone", () => {
    expect(pkColumns(jobPipelineDefinitionVersions)).toEqual(["job_id", "version"]);
    expect(columnNames(jobPipelineDefinitionVersions)).not.toContain("id");
  });

  it("agent_price_catalogue is keyed by (product_id, segment, version), and its encoded id is gone", () => {
    expect(pkColumns(agentPriceCatalogue)).toEqual(["product_id", "segment", "version"]);
    expect(columnNames(agentPriceCatalogue)).not.toContain("id");
  });

  it("mas_delivery_claims is keyed by (run_id, destination), and its encoded key is gone", () => {
    expect(pkColumns(masDeliveryClaims)).toEqual(["run_id", "destination"]);
    expect(columnNames(masDeliveryClaims)).not.toContain("key");
  });

  it("job_pipeline_instances is keyed by (job_id, run_key); a management row carries run_key \"\"", () => {
    expect(pkColumns(jobPipelineInstances)).toEqual(["job_id", "run_key"]);
    expect(columnNames(jobPipelineInstances)).toContain("run_key");
  });

  it("job_delivery_datasets.input_artifact_id references job_generated_datasets(id), not job_pipeline_artifacts(id)", () => {
    const ddl = externalTableSql("job_delivery_datasets");
    expect(ddl).toContain(
      "FOREIGN KEY (`input_artifact_id`) REFERENCES `job_generated_datasets`(`id`)",
    );
    expect(ddl).not.toContain("job_pipeline_artifacts");
    // The Drizzle mapping agrees: the column references the
    // generated dataset table. In drizzle-orm the FK's columns
    // live behind the reference() thunk, not on the FK itself.
    const config = getTableConfig(jobDeliveryDatasets) as unknown as {
      foreignKeys: Array<{
        reference: () => {
          columns: Array<{ name: string }>;
          foreignColumns: Array<{ name: string }>;
          foreignTable: unknown;
        };
      }>;
    };
    const fk = config.foreignKeys
      .map((f) => f.reference())
      .find((r) => r.columns.some((c) => c.name === "input_artifact_id"));
    expect(fk).toBeDefined();
    expect(fk!.foreignColumns.map((c) => c.name)).toEqual(["id"]);
    expect(fk!.foreignTable).toBe(jobGeneratedDatasets);
  });
});
