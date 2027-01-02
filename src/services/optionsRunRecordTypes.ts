/**
 * Unified options run-record contract (leaf): the canonical
 * record shape and store slice shared by options paths.
 */
import type { JobRunTrigger   } from "@supra/flo/data/ports/jobRunRecordPorts";
import type { IndexEnv } from "@supra/doc/storage";

/** The canonical store slice every options path needs. */
export interface OptionsCanonicalStore {
  // `any` keeps DatabaseORM's stricter ScheduledReportInput signature
  // assignable while the helper still spreads a plain record into it.
  // Issue #1169 S4-1: the optional env threads the AI/Vectorize
  // bindings to the index hook.
  storeCanonicalReport: (
    input: any,
    env?: IndexEnv,
  ) => Promise<{ reportId: string; created: boolean } | null>;
}

export interface UnifiedOptionsRunRecord {
  runId: string;
  generationId: string;
  title: string;
  source: string;
  summary: string;
  /**
   * Issue #5052 — reconciled onto the five dispatch modes (#5028,
   * #3214). The old "goal" / "agentic" values are gone: no writer
   * ever produced them (verified #5052 — the only "goal" stamp is
   * the goal-stock spec, a different record), "goal" is context that
   * rides goalId, and "agentic" had no single-mode mapping. Legacy
   * stored rows carrying them read back as "unknown" on the
   * Workflow Runs / Docs surfaces — never invented, never crashed.
   */
  trigger: JobRunTrigger;
  strategyMode?: "thesis" | "all" | "no-view";
  /** Issue #2600: the remaining strategy-choice controls, when known. */
  candidateLimit?: number | "all";
  alternatives?: number;
  farDated?: boolean;
  allowedStrategiesResolved?: string[];
  symbol?: string;
  thesis?: string;
  scheduleId?: string;
  goalId?: string;
  scanRunId?: string;
  userLogin: string;
  createdAt?: string;
  pdfKey?: string;
  pdfStatus?: "generated" | "failed";
  pdfError?: string;
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed";
  xlsxError?: string;
  csvKey?: string;
  csvStatus?: "generated" | "failed";
  csvError?: string;
  reportUrl?: string;
  /** Issue #3186 (step 3d): the manual route's row carries the
   *  filter + result + provider provenance in its body (the Docs /
   *  Reports read surface renders the result from there). The
   *  artifact-key backfill (#2602) fills ONLY key/status/error
   *  fields, so these must ride the FIRST write - they cannot be
   *  backfilled by a later re-record. */
  filter?: unknown;
  result?: Record<string, unknown>;
  provenance?: Record<string, unknown>;
  /** Issue #2862 — lineage back to the original run when this row is a replay. */
  replayedFrom?: {
    runId: string;
    reportId?: string | null;
    captureIds?: string[];
    bodyR2Key?: string | null;
  };
}
