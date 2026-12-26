/**
 * Issue #706 / #5034: persistent learning store — the "Remember" step.
 *
 * #7530 DO-exit: D1 only (SupraKno home, @supra/kno), async,
 * fail-closed without AGENT_DB — no DO-SQLite fallback. Schema is
 * pre-deploy in D1 (mas_learnings); there is no ensure-table call.
 */
import { D1LearningsStore } from "@supra/kno";
import type { Learning } from "../data/learningsStorePorts";
import { BusinessError } from "../outcomes/outcomeAspects";

export type { Learning, LearningsStorePort, RecordLearningInput } from "../data/learningsStorePorts";
export { createInMemoryLearningsStore } from "../data/learningsStorePorts";

function store(db: D1Database | undefined): D1LearningsStore {
  if (!db) {
    throw new BusinessError("FAILURE_COMMERCIAL_STORE_UNAVAILABLE", {
      binding: "AGENT_DB",
      capability: "learnings",
      issue: 7530,
    });
  }
  return new D1LearningsStore(db);
}

/** Write a new learning. Returns its id. */
export async function recordLearning(
  db: D1Database | undefined,
  learning: { domain: string; observation: string; evidenceRefs?: string[]; confidence?: number; source?: Learning["source"] },
): Promise<string> {
  return store(db).record(learning);
}

/** Supersede a learning with a newer one. The old row stays for audit. */
export async function supersedeLearning(db: D1Database | undefined, oldId: string, newId: string): Promise<void> {
  return store(db).supersede(oldId, newId);
}

/** Active learnings for a domain (or all domains), newest first. */
export async function getActiveLearnings(db: D1Database | undefined, domain?: string): Promise<Learning[]> {
  return store(db).getActive(domain);
}

/** Full history including superseded learnings, for audit. */
export async function getLearningHistory(db: D1Database | undefined, domain?: string): Promise<Learning[]> {
  return store(db).getHistory(domain);
}
