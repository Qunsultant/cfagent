/** @deprecated superseded-by: src/supra/suprares/adapters/d1ScreeningActivity.ts (#7665 residency slice 3; consumers import @supra/res; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * #7884 one job — screening activity on D1 only.
 * mas_screening_activity lives in D1 (drizzleSchema); the DO
 * SQLite recorder/skip is deleted. Recording never throws
 * (activity must not break the work it describes); an unbound
 * AGENT_DB is a named skip in the return value. Drizzle insert
 * only — zero raw DML in the d1* family (pin #4384).
 */
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masScreeningActivity } from "./drizzleSchema";

export interface ScreeningActivityRecordInput {
  userLogin: string;
  kind: string;
  summary: string;
  detail?: unknown;
  refId?: string;
  actor?: string;
}

export async function recordScreeningActivityD1(
  env: unknown,
  input: ScreeningActivityRecordInput,
): Promise<string | null> {
  const d1 = (env as { AGENT_DB?: D1Database } | null | undefined)?.AGENT_DB;
  if (!d1) return null;
  try {
    const id = `sa_${crypto.randomUUID()}`;
    const db = createDrizzleD1Db(d1, { schema: { masScreeningActivity } });
    await db.insert(masScreeningActivity).values({
      id,
      userLogin: input.userLogin,
      kind: input.kind,
      summary: input.summary,
      detailJson:
        input.detail === undefined ? null : JSON.stringify(input.detail),
      refId: input.refId ?? null,
      actor: input.actor ?? null,
      createdAt: new Date().toISOString(),
    });
    return id;
  } catch {
    return null;
  }
}
