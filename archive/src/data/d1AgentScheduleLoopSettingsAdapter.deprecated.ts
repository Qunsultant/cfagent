/**
 * ARCHIVED 2026-12-23 (SupraTik data-ports home move): zero callers on the
 * old path after consumer repointing in the same PR. Superseded by
 * `src/supra/supratik/adapters/d1AgentScheduleLoopSettingsAdapter.ts` behind the `@supra/tik` barrel. Never deleted, never a
 * fallback (deprecation-process.md, gitops section 22).
 */
/**
 * Issue #7481 (#6861) — the D1 adapter for the agentic-loop settings
 * (`agent_schedule_loop_settings`, migration 0005). One row per owner
 * login holding the stored four-field JSON exactly as the DO
 * `mas_settings` key `agent_schedule_loop_settings` held it. Replaces
 * the per-login OrchestratorAgent DO settings read/write for this
 * entry only. The ONLY module (with its in-memory test double) that
 * may import drizzle-orm for the agent_schedule_loop_settings rows,
 * and the only module that knows their column names.
 *
 * The raw stored form is the entry's canonical JSON string — the
 * adapter never parses or validates it; parsing stays the entry's
 * `parseStored` in `src/services/agentScheduleLoopSettings.ts`, so
 * the D1 home cannot drift the value domain. No rows are copied
 * from the DO — D1 starts empty (NO-COPY, owner direction).
 */
import { eq } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { agentScheduleLoopSettings } from "./drizzleSchema";

/** Drizzle D1 database object carrying the loop-settings schema. */
export type D1AgentScheduleLoopSettingsDb = ReturnType<
  typeof createD1AgentScheduleLoopSettingsDb
>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1AgentScheduleLoopSettingsDb(d1: unknown) {
  return createDrizzleD1Db(d1 as never, {
    schema: { agentScheduleLoopSettings },
  });
}

/**
 * The async D1 implementation of the loop-settings store: read the
 * stored raw JSON for one login, upsert it for one login. One row
 * per login; a later write replaces the value (last-writer-wins,
 * the resolver's stored-layer rule).
 */
export class D1AgentScheduleLoopSettingsAdapter {
  constructor(readonly db: D1AgentScheduleLoopSettingsDb) {}

  async getRaw(login: string): Promise<string | null> {
    const rows = await this.db
      .select()
      .from(agentScheduleLoopSettings)
      .where(eq(agentScheduleLoopSettings.login, login))
      .limit(1);
    return rows[0]?.value ?? null;
  }

  async setRaw(login: string, raw: string): Promise<void> {
    await this.db
      .insert(agentScheduleLoopSettings)
      .values({
        login,
        value: raw,
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: agentScheduleLoopSettings.login,
        set: {
          value: raw,
          updatedAt: new Date().toISOString(),
        },
      });
  }
}

/**
 * Fail-closed factory (#6503 shape): an unbound AGENT_DB throws a
 * named error — loop settings live in D1 only (#7481). Callers let
 * it surface so a failed read renders the settings-unavailable
 * refusal, never a DO read.
 */
export function createD1AgentScheduleLoopSettingsAdapter(inputs: {
  d1: D1Database | undefined | null;
}): D1AgentScheduleLoopSettingsAdapter {
  if (!inputs.d1) {
    throw new Error(
      "Agentic-loop settings unavailable: AGENT_DB is not bound on this host. " +
        "Loop settings live in D1 only (#7481, fail-closed); " +
        "configure the binding rather than reading a DO store.",
    );
  }
  return new D1AgentScheduleLoopSettingsAdapter(
    createD1AgentScheduleLoopSettingsDb(inputs.d1),
  );
}
