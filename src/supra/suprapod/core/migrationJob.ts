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

/** Refuse by name if any migration carries DML. */
export function assertMigrationsDdlOnly(): { migrations: number; statements: number } {
  let statements = 0;
  for (const migration of GENERATED_SQL_MIGRATIONS) {
    for (const statement of migration.statements) {
      statements += 1;
      const stripped = statement.replace(/--.*$/gm, "").trim();
      if (/^(INSERT|UPDATE|DELETE)\b/i.test(stripped)) {
        throw new BusinessError("MIGRATION_NOT_DDL_ONLY");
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
