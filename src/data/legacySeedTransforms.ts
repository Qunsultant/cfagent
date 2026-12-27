/**
 * Issue #7827 item 2 — legacy data transforms live in seeding,
 * never in migrations. Migrations are structure-only: 0006/0011
 * rename the pre-atomization / pre-join tables to `*_legacy`,
 * create the new-shape tables, and STOP (no INSERT..SELECT, no
 * DROP of the legacy table); 0012 is comment-only. The seeding
 * job then runs these transforms — the exact copies the
 * migrations used to perform, including key-splitting
 * (`mas_delivery_claims.key` on `::`, `job_pipeline_instances`
 * job_id on `<SOH>run<SOH>`) and the `strategies.kind`
 * stock->equity backfill — verifies expected-vs-actual counts
 * per table, and only then drops each legacy table.
 *
 * Idempotent and resumable: a database with no legacy tables
 * (already transformed, or fresh) is a no-op; a rerun after a
 * partial copy re-copies with INSERT OR IGNORE and verifies
 * every legacy row is represented in the target before the
 * legacy table is dropped. A transformed-key collision in the
 * legacy data refuses by name instead of silently merging rows.
 * Counts are reported per table — success is never reported
 * unverified.
 */

import { DetailedBusinessError } from "../outcomes/outcomeAspects";

export interface LegacyTransform {
  /** New-shape target table. */
  table: string;
  /** Renamed pre-migration table the rows are copied from. */
  legacyTable: string;
  /** Target columns, in insert order. */
  columns: readonly string[];
  /** SELECT expressions over the legacy table, aligned to columns. */
  selectExprs: readonly string[];
  /** Target primary-key columns (representation verification). */
  pkColumns: readonly string[];
  /** SELECT expressions producing the PK values from legacy rows. */
  pkExprs: readonly string[];
}

const cols = (list: string): string[] => list.split(",").map((c) => c.trim());
const quoted = (list: readonly string[]): string[] => list.map((c) => `\`${c}\``);

/** Identity copy: same columns both sides. */
function identity(
  table: string,
  legacyTable: string,
  columns: string,
  pk: string,
): LegacyTransform {
  const columnList = cols(columns);
  const pkList = cols(pk);
  return {
    table,
    legacyTable,
    columns: columnList,
    selectExprs: quoted(columnList),
    pkColumns: pkList,
    pkExprs: quoted(pkList),
  };
}

/**
 * The ten legacy copies, in FK-safe copy order (parents before
 * the rows that reference them): definition versions before
 * instances/stage events, providers' routes untouched.
 * Expressions are verbatim from the retired migration DML.
 */
export const LEGACY_TRANSFORMS: readonly LegacyTransform[] = [
  identity(
    "job_pipeline_definition_versions",
    "job_pipeline_definition_versions_6117_legacy",
    "job_id, version, definition_json, updated_at",
    "job_id, version",
  ),
  identity(
    "job_pipeline_artifacts",
    "job_pipeline_artifacts_6117_legacy",
    "run_id, artifact_key, value_json",
    "run_id, artifact_key",
  ),
  identity(
    "agent_price_catalogue",
    "agent_price_catalogue_6117_legacy",
    "family, price_usd, updated_at_ms, approval_status, approved_by, approved_at_ms, product_id, segment, version, effective_from_ms, effective_to_ms",
    "product_id, segment, version",
  ),
  {
    // Key-splitting: `run_id::destination` -> atomic columns.
    table: "mas_delivery_claims",
    legacyTable: "mas_delivery_claims_6117_legacy",
    columns: ["run_id", "destination", "claimed_at"],
    selectExprs: [
      "trim(substr(`key`, 1, instr(`key`, '::') - 1))",
      "trim(substr(`key`, instr(`key`, '::') + 2))",
      "`claimed_at`",
    ],
    pkColumns: ["run_id", "destination"],
    pkExprs: [
      "trim(substr(`key`, 1, instr(`key`, '::') - 1))",
      "trim(substr(`key`, instr(`key`, '::') + 2))",
    ],
  },
  identity(
    "job_delivery_datasets",
    "job_delivery_datasets_6117_legacy",
    "id, created_at, job_id, generate_job_id, source_id, dataset, run_id, status, as_of, rows_persisted, input_artifact_id, artifact_json",
    "id",
  ),
  {
    // Key-splitting: `job_id\u0001run\u0001run_key` -> (job_id, run_key);
    // a management row (no separator) carries run_key ''.
    table: "job_pipeline_instances",
    legacyTable: "job_pipeline_instances_6117_legacy",
    columns: cols(
      "job_id, run_key, state, desired_state, current_run_id, run_started_at, run_trigger, run_kind, run_origin_id, run_schedule_id, run_async_job_id, run_workflow_instance_id, run_definition_version, run_provenance_json, checkpoint_json, stage_checkpoint_json, stage_desired_json, last_error, updated_at",
    ),
    selectExprs: [
      "CASE WHEN instr(`job_id`, char(1) || 'run' || char(1)) > 0 THEN substr(`job_id`, 1, instr(`job_id`, char(1) || 'run' || char(1)) - 1) ELSE `job_id` END",
      "CASE WHEN instr(`job_id`, char(1) || 'run' || char(1)) > 0 THEN substr(`job_id`, instr(`job_id`, char(1) || 'run' || char(1)) + 5) ELSE '' END",
      ...quoted(
        cols(
          "state, desired_state, current_run_id, run_started_at, run_trigger, run_kind, run_origin_id, run_schedule_id, run_async_job_id, run_workflow_instance_id, run_definition_version, run_provenance_json, checkpoint_json, stage_checkpoint_json, stage_desired_json, last_error, updated_at",
        ),
      ),
    ],
    pkColumns: ["job_id", "run_key"],
    pkExprs: [
      "CASE WHEN instr(`job_id`, char(1) || 'run' || char(1)) > 0 THEN substr(`job_id`, 1, instr(`job_id`, char(1) || 'run' || char(1)) - 1) ELSE `job_id` END",
      "CASE WHEN instr(`job_id`, char(1) || 'run' || char(1)) > 0 THEN substr(`job_id`, instr(`job_id`, char(1) || 'run' || char(1)) + 5) ELSE '' END",
    ],
  },
  identity(
    "job_stage_events",
    "job_stage_events_6117_legacy",
    "id, event_key, claim_key, run_id, job_id, stage_id, unit_id, action, at, started_at, ended_at, detail, stage_status, duration_ms, unit_count, failed_unit_count, result_ref, definition_version, tenant_id",
    "id",
  ),
  identity(
    "agent_product_bundles",
    "agent_product_bundles_6118_legacy",
    "id, name, price_usd, period_days, included_runs_per_member, approval_status, approved_by, approved_at_ms, active, created_at_ms, updated_at_ms",
    "id",
  ),
  identity(
    "agent_calibration_decisions",
    "agent_calibration_decisions_6118_legacy",
    "id, tenant_id, actor_key, prompt_key, dimension, slice_key, snapshot_json, calibration_note, proposed_by, proposed_at_ms, status, decided_by, decided_at_ms, applied_by, applied_at_ms, prior_note, superseded_by, expired_by, expired_at_ms, created_at_ms, updated_at_ms",
    "id",
  ),
  identity(
    "agent_bulk_moves",
    "agent_bulk_moves_6118_legacy",
    "id, product_id, segment_scope, moved_by, reason, status, moved_count, skipped_count, failed_count, started_at_ms, finished_at_ms",
    "id",
  ),
];

/** Minimal D1-shaped handle (production binding or test mock). */
export interface LegacyTransformDb {
  prepare(sql: string): {
    bind(...params: unknown[]): {
      run(): Promise<unknown>;
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results: T[] } | T[]>;
    };
  };
}

export interface LegacyTransformResult {
  table: string;
  legacyTable: string;
  /** Legacy rows expected in the target after the copy. */
  expected: number;
  /** Legacy rows verified represented in the target. */
  actual: number;
  /** Target rows before the copy (resumability evidence). */
  targetBefore: number;
  dropped: boolean;
}

export interface LegacyTransformCounts {
  transforms: LegacyTransformResult[];
  /** strategies rows rewritten kind stock->equity (0012). */
  strategiesKindUpdated: number;
}

async function countRows(db: LegacyTransformDb, sql: string): Promise<number> {
  const row = await db.prepare(sql).bind().first<{ n: number }>();
  return row?.n ?? 0;
}

async function tableColumns(db: LegacyTransformDb, table: string): Promise<Set<string>> {
  const out = await db.prepare(`PRAGMA table_info(\`${table}\`)`).bind().all<{ name: string }>();
  const rows = Array.isArray(out) ? out : out.results;
  return new Set(rows.map((r) => r.name));
}

async function existingTables(
  db: LegacyTransformDb,
  names: readonly string[],
): Promise<Set<string>> {
  const marks = names.map(() => "?").join(", ");
  const out = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${marks})`)
    .bind(...names)
    .all<{ name: string }>();
  const rows = Array.isArray(out) ? out : out.results;
  return new Set(rows.map((r) => r.name));
}

/**
 * Run every pending legacy transform, then the strategies kind
 * backfill. Legacy tables are dropped only after their copy is
 * count-verified; any mismatch refuses by name and leaves the
 * legacy table in place for diagnosis/retry.
 */
export async function runLegacySeedTransforms(
  db: LegacyTransformDb,
): Promise<LegacyTransformCounts> {
  const present = await existingTables(db, [
    ...LEGACY_TRANSFORMS.map((t) => t.legacyTable),
    "strategies",
  ]);
  const results: LegacyTransformResult[] = [];

  for (const transform of LEGACY_TRANSFORMS) {
    if (!present.has(transform.legacyTable)) continue;
    const expected = await countRows(db, `SELECT COUNT(*) AS n FROM \`${transform.legacyTable}\``);
    // Baseline squash (#8399) creates *_legacy tables already in
    // target shape; only pre-atomization DBs carry source columns
    // (e.g. mas_delivery_claims_6117_legacy.key). Shape decides:
    // target columns present -> identity copy; otherwise declared
    // source expressions; neither -> coded divergence, never raw
    // D1_ERROR no such column.
    const legacyColumns = await tableColumns(db, transform.legacyTable);
    const targetShape = transform.columns.every((c) => legacyColumns.has(c));
    const sourceColumns = [...transform.selectExprs, ...transform.pkExprs].flatMap((e) =>
      [...e.matchAll(/`([a-z_][a-z0-9_]*)`/g)].map((m) => m[1]),
    );
    if (!targetShape && !sourceColumns.every((c) => legacyColumns.has(c))) {
      throw new DetailedBusinessError(
        "FAILURE_ASYNC_JOB_FAILED",
        `LEGACY_TRANSFORM_SCHEMA_DIVERGED: ${transform.legacyTable} columns [${[...legacyColumns].join(",")}] match neither target ${transform.table} nor declared source shape — legacy table retained.`,
      );
    }
    const effective = targetShape
      ? { ...transform, selectExprs: quoted(transform.columns), pkExprs: quoted(transform.pkColumns) }
      : transform;
    const aliasedPkExprs = effective.pkExprs
      .map((expr, i) => `${expr} AS \`${transform.pkColumns[i]}\``)
      .join(", ");
    const distinctKeys = await countRows(
      db,
      `SELECT COUNT(*) AS n FROM (SELECT DISTINCT ${aliasedPkExprs} FROM \`${transform.legacyTable}\`)`,
    );
    if (distinctKeys !== expected) {
      throw new DetailedBusinessError(
        "FAILURE_ASYNC_JOB_FAILED",
        `LEGACY_TRANSFORM_KEY_COLLISION: ${transform.legacyTable} has ${expected} rows but ${distinctKeys} distinct transformed keys for ${transform.table} — refusing to merge rows silently; legacy table retained.`,
      );
    }
    const targetBefore = await countRows(db, `SELECT COUNT(*) AS n FROM \`${transform.table}\``);
    await db
      .prepare(
        `INSERT OR IGNORE INTO \`${transform.table}\` (${quoted(transform.columns).join(", ")}) SELECT ${effective.selectExprs.join(", ")} FROM \`${transform.legacyTable}\``,
      )
      .bind()
      .run();
    const pkTuple = `(${quoted(transform.pkColumns).join(", ")})`;
    const actual = await countRows(
      db,
      `SELECT COUNT(*) AS n FROM (SELECT ${aliasedPkExprs} FROM \`${transform.legacyTable}\`) WHERE ${pkTuple} IN (SELECT ${quoted(transform.pkColumns).join(", ")} FROM \`${transform.table}\`)`,
    );
    if (actual !== expected) {
      throw new DetailedBusinessError(
        "FAILURE_ASYNC_JOB_FAILED",
        `LEGACY_TRANSFORM_COUNT_MISMATCH: ${transform.table} expected ${expected} legacy rows represented, found ${actual} after copy — refusing to drop ${transform.legacyTable}.`,
      );
    }
    results.push({
      table: transform.table,
      legacyTable: transform.legacyTable,
      expected,
      actual,
      targetBefore,
      dropped: false,
    });
  }

  // 0012 backfill, reproduced in seeding: kind 'stock' -> 'equity'.
  let strategiesKindUpdated = 0;
  if (present.has("strategies")) {
    strategiesKindUpdated = await countRows(
      db,
      "SELECT COUNT(*) AS n FROM `strategies` WHERE `kind` = 'stock'",
    );
    if (strategiesKindUpdated > 0) {
      await db
        .prepare("UPDATE `strategies` SET `kind` = 'equity' WHERE `kind` = 'stock'")
        .bind()
        .run();
      const remaining = await countRows(
        db,
        "SELECT COUNT(*) AS n FROM `strategies` WHERE `kind` = 'stock'",
      );
      if (remaining !== 0) {
        throw new DetailedBusinessError(
          "FAILURE_ASYNC_JOB_FAILED",
          `LEGACY_TRANSFORM_COUNT_MISMATCH: strategies kind backfill expected 0 'stock' rows remaining, found ${remaining}.`,
        );
      }
    }
  }

  // Drop verified legacy tables, children before parents.
  for (const result of [...results].reverse()) {
    await db.prepare(`DROP TABLE \`${result.legacyTable}\``).bind().run();
    result.dropped = true;
  }
  return { transforms: results, strategiesKindUpdated };
}
