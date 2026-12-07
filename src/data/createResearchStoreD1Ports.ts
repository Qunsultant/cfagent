/**
 * Issue #6892 — composition root for the D1 research store ports
 * (mirrors src/data/createReportConfirmationPorts.ts).
 *
 * This is the ONLY module besides the adapter that may touch the
 * AGENT_DB binding for the research rows, and it never lets a
 * missing binding throw: an unbound environment yields null. The
 * caller decides what null means — workflow residency fails closed
 * with a named error naming the missing D1 binding, never silently
 * to the DO adapter or in-memory.
 */
import {
  createD1ResearchStoreDb,
  createD1ResearchStorePorts,
  ensureResearchStoreSchema,
  type D1ResearchStoreDb,
  type D1ResearchStorePorts,
} from "./d1ResearchStoreAdapter";

type EnvWithAgentDb = { AGENT_DB?: unknown };

/** Null when AGENT_DB is not bound; never throws. */
export function createResearchStorePortsFromD1(
  env: EnvWithAgentDb,
): D1ResearchStorePorts | null {
  if (!env.AGENT_DB) return null;
  return createD1ResearchStorePorts(
    createD1ResearchStoreDb(env.AGENT_DB),
  );
}

/** Idempotent schema-ensure for the four research tables. */
export async function ensureResearchStoreTables(
  ports: D1ResearchStorePorts,
): Promise<void> {
  await ensureResearchStoreSchema(ports.db);
}

export type { D1ResearchStoreDb, D1ResearchStorePorts };
