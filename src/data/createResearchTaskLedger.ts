/**
 * Issue #7895 — composition root for the D1 research task
 * ledger (mirrors createResearchStoreD1Ports.ts). The ONLY
 * module besides the adapter that may touch the AGENT_DB
 * binding for the ledger rows, and it never lets a missing
 * binding throw: an unbound environment yields null. Callers
 * fail closed with a named error — never silently to the
 * DO store superseded by src/data/d1ResearchTaskLedgerAdapter.ts, or in-memory.
 */
import {
  createD1ResearchTaskLedgerDb,
  D1ResearchTaskLedgerStore,
} from "./d1ResearchTaskLedgerAdapter";
import { ResearchTaskLedger } from "../services/researchTaskLedger";

type EnvWithAgentDb = { AGENT_DB?: unknown };

/** Null when AGENT_DB is not bound; never throws. */
export function createResearchTaskLedgerFromD1(
  env: EnvWithAgentDb
): ResearchTaskLedger | null {
  if (!env.AGENT_DB) return null;
  return new ResearchTaskLedger(
    new D1ResearchTaskLedgerStore(createD1ResearchTaskLedgerDb(env.AGENT_DB))
  );
}
