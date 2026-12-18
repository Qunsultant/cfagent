/**
 * #7884 one job — screening activity on D1 only.
 * mas_screening_activity lives in D1 (drizzleSchema); the DO
 * SQLite recorder/skip is deleted. Recording never throws
 * (activity must not break the work it describes); an unbound
 * AGENT_DB is a named skip in the return value.
 */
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
    await d1
      .prepare(
        "INSERT INTO mas_screening_activity (id, user_login, kind, summary, detail_json, ref_id, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        id,
        input.userLogin,
        input.kind,
        input.summary,
        input.detail === undefined ? null : JSON.stringify(input.detail),
        input.refId ?? null,
        input.actor ?? null,
        new Date().toISOString(),
      )
      .run();
    return id;
  } catch {
    return null;
  }
}
