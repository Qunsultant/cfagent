/**
 * Issue #6118 (S4 join tables) — census pin for the three JSON FK
 * arrays converted to join tables.
 *
 * The three parent tables that carried a JSON array/map of foreign
 * keys now carry no JSON column at all; the keys live in a join
 * table with a composite PK and real FKs. This pin fails if a JSON
 * FK column is reintroduced, if a join table loses its shape, or
 * if a backfill into a join table appears (owner-ruled DROP: no
 * backfill — the join tables start empty and the JSON data is
 * discarded).
 */
import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import {
  agentBulkMoveTargets,
  agentBundleMembers,
  agentCalibrationFalsifyingOutcomes,
  agentBulkMoves,
  agentCalibrationDecisions,
  agentProductBundles,
} from "../src/data/drizzleSchema";
import { GENERATED_SQL_MIGRATIONS } from "../src/data/migrations/index.deprecated";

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

describe("S4 join tables census pin (#6118)", () => {
  it("the three join tables have their composite PKs", () => {
    expect(pkColumns(agentBundleMembers)).toEqual(["bundle_id", "product_id"]);
    expect(pkColumns(agentCalibrationFalsifyingOutcomes)).toEqual([
      "decision_id",
      "outcome_id",
    ]);
    expect(pkColumns(agentBulkMoveTargets)).toEqual(["bulk_move_id", "segment"]);
  });

  it("the three join tables carry exactly their key columns", () => {
    expect(columnNames(agentBundleMembers)).toEqual(["bundle_id", "product_id"]);
    expect(columnNames(agentCalibrationFalsifyingOutcomes)).toEqual([
      "decision_id",
      "tenant_id",
      "outcome_id",
    ]);
    expect(columnNames(agentBulkMoveTargets)).toEqual([
      "bulk_move_id",
      "segment",
      "target_version_id",
    ]);
  });

  it("the three JSON FK columns are gone from the parent tables", () => {
    expect(columnNames(agentProductBundles)).not.toContain("member_product_ids");
    expect(columnNames(agentCalibrationDecisions)).not.toContain(
      "falsifying_outcome_ids_json",
    );
    expect(columnNames(agentBulkMoves)).not.toContain("target_version_ids_json");
  });

  it("migration 0010 creates the three join tables and drops the JSON columns, with no backfill", () => {
    const m0010 = GENERATED_SQL_MIGRATIONS.find((m) => m.tag === "0010_join_tables_6118");
    expect(m0010).toBeDefined();
    const sql = m0010!.sql;
    // The join tables are created.
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `agent_bundle_members`");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `agent_calibration_falsifying_outcomes`");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `agent_bulk_move_targets`");
    // The parent rebuilds copy every column except the dropped JSON column.
    expect(sql).not.toContain("member_product_ids");
    expect(sql).not.toContain("falsifying_outcome_ids_json");
    expect(sql).not.toContain("target_version_ids_json");
    // No backfill: nothing inserts rows into the join tables.
    expect(sql).not.toContain("INSERT INTO `agent_bundle_members`");
    expect(sql).not.toContain("INSERT INTO `agent_calibration_falsifying_outcomes`");
    expect(sql).not.toContain("INSERT INTO `agent_bulk_move_targets`");
  });
});
