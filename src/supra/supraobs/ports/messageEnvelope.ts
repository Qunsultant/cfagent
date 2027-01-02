/** Message envelope contract — leaf module (no logger/sink imports). */
export type StageName = "feed" | "gather" | "analysis" | "store" | "serve" | "deliver";

export interface MessageEnvelope {
  specversion: "1.0";
  id: string;
  source: string;
  type: string;
  time: string;
  data: unknown;
  /** The entity the event is about (a chain/job id). */
  subject?: string;
  correlationid?: string;
  /**
   * Issue #1743 — W3C traceparent for the envelope's trace
   * (e.g. "00-<traceId>-<spanId>-<flags>"). Consumer-side
   * continuation: a subscriber folds under this trace. The
   * validator tolerates it as a lowercase extension; it is
   * listed here so the contract is explicit, not accidental.
   */
  traceparent?: string;
  /** Job this message belongs to. */
  jobid?: string;
  /** Parent job for a sub-job (the chain / request this shard belongs to). */
  parentjobid?: string;
  /** Shard within the parent job (e.g. one ticker's sub-job). */
  shardid?: string;
  /** Pipeline stage this message belongs to. */
  stage?: StageName;
}
