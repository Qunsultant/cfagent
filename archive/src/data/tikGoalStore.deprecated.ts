/**
 * ARCHIVED 2026-12-23 (SupraTik data-ports home move): zero callers on the
 * old path after consumer repointing in the same PR. Superseded by
 * `src/supra/supratik/adapters/tikGoalStore.ts` behind the `@supra/tik` barrel. Never deleted, never a
 * fallback (deprecation-process.md, gitops section 22).
 */
import { eq } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { tikGoals } from "./drizzleSchema";
import type { Env } from "../types";

/** SupraTik goal store (#7853): DML externalized here per data architecture. */
export type TikGoalRow = typeof tikGoals.$inferSelect;
export type TikGoalInsert = typeof tikGoals.$inferInsert;
const db = (env: Env) => createDrizzleD1Db(env.AGENT_DB as D1Database);
export async function tikGoalPut(env: Env, row: TikGoalInsert): Promise<TikGoalRow> {
  const rows = await db(env).insert(tikGoals).values(row).onConflictDoUpdate({ target: tikGoals.id, set: row }).returning();
  return rows[0];
}
export async function tikGoalGet(env: Env, id: string): Promise<TikGoalRow | null> {
  const rows = await db(env).select().from(tikGoals).where(eq(tikGoals.id, id)).limit(1);
  return rows[0] ?? null;
}
export async function tikGoalList(env: Env, limit: number): Promise<TikGoalRow[]> {
  return db(env).select().from(tikGoals).limit(limit);
}
export async function tikGoalDelete(env: Env, id: string): Promise<void> {
  await db(env).delete(tikGoals).where(eq(tikGoals.id, id));
}
