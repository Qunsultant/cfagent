/** suprareg schema — tekhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { agentProducts, productVersions } from "../bizhub/suprasku";
import { tenants, users } from "../sechub/suprawho";

/**
 * Issue #1688: agent_reports projection table. Grain: one row
 * per (tenant, report, version). Canonical rows are written
 * only by the projection path; deletion happens only via
 * deleteCanonicalReport. Column names match migration 0004
 * exactly; the test pins the two together.
 */
/**
 * S1 referential spine (#6115, migration 0109) — the identity masters.
 * These are the parents the §1b FKs point at. `platforms` holds the one
 * row per deployment platform (seeded from the PLATFORM_ID env);
 * `tenants` the real + personal tenants (`kind` CHECK lives in the DDL —
 * Drizzle does not model CHECKs); `users` is login-keyed, PRIMARY KEY
 * (tenant_id, user_login), with internal_user_id the IdP-stable id (the
 * table-level UNIQUE (tenant_id, internal_user_id) lives in the DDL
 * only, like the rules table's UNIQUE). The chain/report identity
 * masters hold one row per chain/report ever; version rows FK to them.
 * `product_versions` is the Q-b union master (price catalogue +
 * runs-pack versions + subscription plans as rows; plans stay the live
 * plan master in agent_subscription_plans). Every table carries an ISO
 * 8601 UTC TEXT (`created_at`), per Q3 — not epoch-ms.
 */
export const platforms = sqliteTable("platforms", {
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
  id: text("id").primaryKey(),
  displayName: text("display_name"),
  createdAt: text("created_at").notNull(),
});

/**
 * Per-customer version moves (#3289 §3.8, migration 0058): one
 * row per customer moved — the audit that answers "what
 * happened to customer X". bulkMoveId is null for a
 * per-customer move; productId is null for a segment-only move
 * by a customer holding no version. This schema MAPS the
 * table; DDL authority lives in migration 0058.
 */
export const agentVersionMoves = sqliteTable(
  "agent_version_moves",
  {
    id: text("id").primaryKey(),
    bulkMoveId: text("bulk_move_id").references(() => agentBulkMoves.id),
    userId: text("user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    productId: text("product_id").references(() => agentProducts.id),
    fromVersionId: text("from_version_id").references(() => productVersions.id),
    toVersionId: text("to_version_id").references(() => productVersions.id),
    segment: text("segment").notNull(),
    movedBy: text("moved_by").notNull(),
    reason: text("reason"),
    movedAtMs: integer("moved_at_ms").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_version_moves_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    uniqueIndex("agent_version_moves_bulk_user_idx").on(table.bulkMoveId, table.userId),
    index("agent_version_moves_from_version_id_fk_idx").on(table.fromVersionId),
    index("agent_version_moves_to_version_id_fk_idx").on(table.toVersionId),
    index("agent_version_moves_product_id_fk_idx").on(table.productId),
    index("agent_version_moves_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
  ],
);

/**
 * Bulk-move summaries (#3289 §3.8, migration 0058): one row per
 * bulk move (the "move all customers to current pricing"
 * action, slice 2). This schema MAPS the table; DDL authority
 * lives in migration 0058.
 */
export const agentBulkMoves = sqliteTable(
  "agent_bulk_moves",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
    segmentScope: text("segment_scope"),
    movedBy: text("moved_by").notNull(),
    reason: text("reason"),
    status: text("status").notNull(),
    movedCount: integer("moved_count").notNull(),
    skippedCount: integer("skipped_count").notNull(),
    failedCount: integer("failed_count").notNull(),
    startedAtMs: integer("started_at_ms").notNull(),
    finishedAtMs: integer("finished_at_ms"),
  },
  (table) => [index("agent_bulk_moves_product_id_fk_idx").on(table.productId)],
);

/**
 * S4 (#6118) — the bulk-move target table: one row per segment of
 * a bulk move. Replaces `agent_bulk_moves.target_version_ids_json`
 * (JSON object mapping segment → target version id, dropped —
 * owner-ruled DROP, no backfill; the table starts empty). The
 * value is a segment → version MAP, not an array, so the segment
 * IS the key (PK `(bulk_move_id, segment)`); the reverse index
 * serves "which moves target this version".
 */
export const agentBulkMoveTargets = sqliteTable(
  "agent_bulk_move_targets",
  {
    bulkMoveId: text("bulk_move_id")
      .notNull()
      .references(() => agentBulkMoves.id),
    segment: text("segment").notNull(),
    targetVersionId: text("target_version_id")
      .notNull()
      .references(() => productVersions.id),
  },
  (table) => [
    primaryKey({ columns: [table.bulkMoveId, table.segment] }),
    index("idx_agent_bulk_move_targets_version_id").on(table.targetVersionId),
  ],
);

export const agentFleetRegistry = sqliteTable("agent_fleet_registry", {
  agentKey: text("agent_key").primaryKey(),
  className: text("class_name").notNull(),
  binding: text("binding").notNull(),
  instanceScheme: text("instance_scheme").notNull(),
  migrationTag: text("migration_tag"),
  operationsJson: text("operations_json").notNull(),
  identityJson: text("identity_json"),
  doSchemaVersion: integer("do_schema_version"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});
