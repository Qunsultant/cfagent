/**
 * Issue #7223 (#6935 S7 pre-work) — the D1 adapter for the autopilot
 * envelope (`mas_autopilot`, migration 0112). The async twin of the
 * DO-SQLite port (DoSqliteAutopilotStateStore): same methods, same
 * upsert semantics — but the rows live in D1, so the Worker can read
 * and write the envelope with no DO sql handle. The ONLY module (with
 * its test double) that may import drizzle-orm for the mas_autopilot
 * rows, and the only module that knows their column names.
 */
import { eq } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { agentAutopilotState } from "./drizzleSchema";
import type { AutopilotStatePort } from "./orchestratorTablePorts";

export type D1AutopilotStateDb = ReturnType<typeof createD1AutopilotStateDb>;

export function createD1AutopilotStateDb(d1: unknown) {
  return createDrizzleD1Db(d1 as never, {
    schema: { agentAutopilotState },
  });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 * Idempotent schema-ensure: applies migration 0112 if unapplied.
 */
export async function ensureAutopilotStateSchema(
  db: D1AutopilotStateDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/**
 * The async D1 implementation of the autopilot-state port.
 * Method-for-method the DO port's twin, async because D1 is async:
 * ensureSchema, getValue, putValue.
 */
export class D1AutopilotStateAdapter implements AutopilotStatePort {
  constructor(readonly db: D1AutopilotStateDb) {}

  private ensured: Promise<number[]> | null = null;
  private ensure(): Promise<number[]> {
    if (!this.ensured) this.ensured = ensureAutopilotStateSchema(this.db);
    return this.ensured;
  }

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async getValue(key: string): Promise<string | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentAutopilotState)
      .where(eq(agentAutopilotState.key, key))
      .limit(1);
    return rows.length === 0 ? null : rows[0].value;
  }

  async putValue(key: string, value: string, updatedAt: string): Promise<void> {
    await this.ensure();
    await this.db
      .insert(agentAutopilotState)
      .values({ key, value, updatedAt })
      .onConflictDoUpdate({
        target: agentAutopilotState.key,
        set: { value, updatedAt },
      });
  }
}
