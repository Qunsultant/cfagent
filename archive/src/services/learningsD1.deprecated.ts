/** @deprecated superseded by src/services/learnings.ts (D1 learnings, #7530); archived path-mirrored, content preserved. #CDO-mha7 */
/**
 * ENEO #6113 / DO-exit #7530 — D1 learnings service (SupraKno).
 * Async consumers use this over the AGENT_DB handle; fail-closed when the
 * binding is absent (unified-schedule precedent #6503: no DO
 * fallback, no silent DO table read/write). Sync DO consumers
 * (reflection, memoryConsolidation, judgeScoreFeedback) remain on
 * learnings.ts until their call chains move.
 */
import { D1LearningsStore } from "@supra/kno";
import type { Learning } from "../data/learningsStorePorts";
import { BusinessError } from "../outcomes/outcomeAspects";

function store(db: D1Database | undefined): D1LearningsStore {
  if (!db) throw new BusinessError("FAILURE_COMMERCIAL_STORE_UNAVAILABLE", { binding: "AGENT_DB", capability: "learnings", issue: 7530 });
  return new D1LearningsStore(db);
}

export async function recordLearningD1(
  db: D1Database | undefined,
  learning: { domain: string; observation: string; evidenceRefs?: string[]; confidence?: number; source?: Learning["source"] },
): Promise<string> {
  return store(db).record(learning);
}

export async function getActiveLearningsD1(db: D1Database | undefined, domain?: string): Promise<Learning[]> {
  return store(db).getActive(domain);
}

export async function getLearningHistoryD1(db: D1Database | undefined, domain?: string): Promise<Learning[]> {
  return store(db).getHistory(domain);
}

export async function supersedeLearningD1(db: D1Database | undefined, oldId: string, newId: string): Promise<void> {
  return store(db).supersede(oldId, newId);
}
