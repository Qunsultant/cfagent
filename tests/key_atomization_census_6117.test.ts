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
