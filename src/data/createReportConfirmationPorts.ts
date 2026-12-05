/**
 * Issue #7146 (Gap 4b) — composition root for the D1
 * report-confirmation port (mirrors
 * src/data/createRunLedgerPorts.ts).
 *
 * This is the ONLY module besides the adapter that may touch the
 * AGENT_DB binding for mas_report_confirmations rows, and it never
 * lets a missing binding throw: an unbound environment yields a
 * null adapter. Callers decide what null means (the read routes
 * answer 503; the creation path falls back to the DO port).
 */
import {
  createD1ReportConfirmationDb,
  D1ReportConfirmationAdapter,
  ensureReportConfirmationSchema,
} from "./d1ReportConfirmationAdapter";

type EnvWithAgentDb = { AGENT_DB?: unknown };

/** Null when AGENT_DB is not bound; never throws. */
export function createReportConfirmationAdapter(
  env: EnvWithAgentDb,
): D1ReportConfirmationAdapter | null {
  if (!env.AGENT_DB) return null;
  return new D1ReportConfirmationAdapter(
    createD1ReportConfirmationDb(env.AGENT_DB),
  );
}

/** Idempotent schema-ensure for the confirmations table. */
export async function ensureReportConfirmationTables(
  adapter: D1ReportConfirmationAdapter,
): Promise<void> {
  await ensureReportConfirmationSchema(adapter.db);
}
