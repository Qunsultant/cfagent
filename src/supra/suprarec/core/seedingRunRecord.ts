/**
 * Issue #7523 — SupraRec seeding run record: what one seeding run
 * records. The engine writes the run's ledger row (one SupraRec
 * row per run); this is the summary shape the row carries, shaped
 * from the `seed.run` step's output plus the run's own identity —
 * so the UX, the trigger response, and the ledger all read the
 * same counts, never a second shape.
 */
export interface SeedingRunSummary {
  runId: string;
  /** How the run started: "deploy" | "schedule" | "manual". */
  trigger: string;
  jobId: string;
  providersAdded: number;
  providersTotal: number;
  routesAdded: number;
  routesTotal: number;
  definitionsWritten: number;
  definitionsTotal: number;
  retiredDisabled: number;
}

/** Shape a seeding run's step output + identity into its ledger summary. */
export function seedingRunSummary(
  runId: string,
  trigger: string,
  jobId: string,
  counts: {
    providersAdded: number;
    providersTotal: number;
    routesAdded: number;
    routesTotal: number;
    definitionsWritten: number;
    definitionsTotal: number;
    retiredDisabled: number;
  },
): SeedingRunSummary {
  return {
    runId,
    trigger,
    jobId,
    providersAdded: counts.providersAdded,
    providersTotal: counts.providersTotal,
    routesAdded: counts.routesAdded,
    routesTotal: counts.routesTotal,
    definitionsWritten: counts.definitionsWritten,
    definitionsTotal: counts.definitionsTotal,
    retiredDisabled: counts.retiredDisabled,
  };
}
