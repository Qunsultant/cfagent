/**
 * Resolved run context contract (leaf): values dispatch resolved,
 * carried to the canonical store seam for run-detail stamping.
 */

/** Issue #6762 — one default a resolver applied, as recorded on the run. */
export interface AppliedDefault {
  field: string;
  value: unknown;
}

/**
 * Issue #6762 — the resolved run context: every value
 * dispatch resolved (command, binders, broker context, feed
 * lineage), carried to the store seam so the canonical body
 * records it instead of dropping it. Sections merge over
 * whatever the writer already stamped; the seam fills any
 * remaining run-detail field with NOT_APPLICABLE.
 */
export interface ResolvedRunContext {
  /** Request fields as resolved (symbols, universe, thesis, …). */
  input?: Record<string, unknown>;
  /** Defaults resolvers applied on this run's behalf. */
  defaultsApplied?: AppliedDefault[];
  /** The provenance tuple (executionMode … workflowType). */
  provenance?: Record<string, unknown>;
  /** Feed/capture lineage joined into the body. */
  lineage?: {
    connector?: string;
    connectorVersion?: string;
    snapshotId?: string;
    freshness?: string;
    captureIds?: string[];
    engineVersion?: string;
  };
}
