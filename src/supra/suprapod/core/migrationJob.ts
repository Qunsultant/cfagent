/**
 * Issue #7654 — the migration job (SupraPod / data foundation
 * home, SupraFlo executes on R2): DDL only, zero inserts.
 * Startup gate order every target: migration -> seeding ->
 * serve. The job asserts every migration statement is DDL
 * before applying; a DML statement refuses by name.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { GENERATED_SQL_MIGRATIONS } from "../../../data/migrations/index.deprecated";
import { migrateD1Database, type MigrationDb } from "../../../data/migrationRunner.deprecated";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";

export const MIGRATION_JOB_ID = "suprapod-migration";
export const MIGRATE_RUN_STEP = "migrate.run";

export function buildMigrationJobDefinition(cadenceMinutes: number): unknown {
  return {
    jobId: MIGRATION_JOB_ID,
    name: "SupraPod migration — DDL only (#7654)",
    root: {
      kind: "migrate",
      steps: [{ step: MIGRATE_RUN_STEP, params: {} }],
      inputs: { sources: [], datasets: [] },
      schedule: { enabled: true, interval: `every ${cadenceMinutes} minutes` },
    },
  };
}

/**
 * Refuse ALL DML in migrations by name (#7827 item 2):
 * migrations are structure-only. Seed rows belong in
 * capability seeds/ and data-preserving transforms (the
 * 0006/0011 legacy copies incl. key-splitting, the 0012
 * kind backfill) run in the seeding job against the legacy
 * tables the migrations retain
 * (`suprareg/seeding/legacyTransforms.ts`), count-verified
 * before any legacy table is dropped.
 */
export function assertMigrationsDdlOnly(): { migrations: number; statements: number } {
  let statements = 0;
  for (const migration of GENERATED_SQL_MIGRATIONS) {
    for (const statement of migration.statements) {
      statements += 1;
      const stripped = statement.replace(/--.*$/gm, "").trim();
      if (/^(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(stripped)) {
        throw new BusinessError(
          `MIGRATION_NOT_DDL_ONLY: ${migration.tag} carries DML — migrations are structure-only; seed/transform data belongs in the seeding job (#7827 item 2).`,
        );
      }
    }
  }
  return { migrations: GENERATED_SQL_MIGRATIONS.length, statements };
}

/** Run the migration job against the AGENT_DB binding. */
export async function runMigrationJob(env: { AGENT_DB?: unknown }): Promise<{
  migrations: number;
  statements: number;
  applied: number[];
}> {
  const { AGENT_DB: agentDb } = env;
  if (!agentDb) {
    throw new BusinessError("MIGRATION_AGENT_DB_UNBOUND");
  }
  const census = assertMigrationsDdlOnly();
  const db = createDrizzleD1Db(agentDb as never);
  const applied = await migrateD1Database(db as unknown as MigrationDb);
  return { ...census, applied };
}
