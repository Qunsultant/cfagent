/**
 * Workflow-run row shapes (leaf contract): the ledger columns
 * the runs read model consumes. Pure row types — read seams
 * import them here without the read-model graph.
 */

/** The columns of mas_async_jobs this model reads (payload included). */
export interface WorkflowRunJobRow {
  job_id: string;
  capability: string;
  display_name: string;
  status: string;
  payload_json?: string | null;
  result_json?: string | null;
  error?: string | null;
  created_at: string;
  updated_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  parent_job_id?: string | null;
  job_kind?: string | null;
  channel?: string | null;
  not_before?: string | null;
  stage?: string | null;
  chain_id?: string | null;
  /** Issue #3784: the stuck-alert claim stamp (#2567) — the ISO
   *  instant the (single) stuck alert was claimed for this row,
   *  or NULL while unclaimed. Carried through the route mapping
   *  so the runs view can derive the Stuck display. */
  stuck_alerted_at?: string | null;
  /** Issue #4417: the durable attempt history (JSON array of {attempt,error,at}). */
  attempts_json?: string | null;
  /** Issue #3810: provenance stamped at submission — the trigger
   *  that caused this job, its actor, and the originating schedule
   *  id. NULL = the submission carried none (the read model renders
   *  that as "Not recorded", never invented). */
  trigger?: string | null;
  triggered_by?: string | null;
  schedule_id?: string | null;
  /** Issue #3811: the executor's last recorded activity (claim,
   *  heartbeat, or terminal transition), or NULL for rows claimed
   *  before heartbeats existed. Carried through the route mapping
   *  so the runs view can show last activity + heartbeat age. */
  last_activity_at?: string | null;
  /** Issue #3811: the coded failure (single outcome catalog),
   *  or NULL for rows that never failed. Carried through the route
   *  mapping so the runs view can show the coded error. */
  error_code?: string | null;
}

/** The mas_job_outcomes columns this model reads. */
export interface WorkflowRunOutcomeRow {
  id: string;
  kind: string;
  trigger: string;
  status: string;
  scanned?: number | null;
  matched?: number | null;
  codedError?: string | null;
  reportUrl?: string | null;
  pdfKey?: string | null;
  xlsxKey?: string | null;
  csvKey?: string | null;
  deliveryStates?: Record<string, string>;
  origin?: string | null;
  createdAt: string;
}
