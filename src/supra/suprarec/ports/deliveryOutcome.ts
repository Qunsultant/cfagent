/**
 * SupraRec delivery-outcome record (#7890 slice C, refs #7861,
 * parent #7579) — the Rec-owned shape for one delivery
 * invocation's outcome.
 *
 * SupraPub owns the invocation discipline (claim → send →
 * record); SupraRec owns what the record is. This port is the
 * one shape every delivery outcome is recorded in — no
 * Pub-local record shape, no second ledger. The production
 * adapter (../adapters/deliveryOutcomeAuditAdapter.ts) writes
 * through the existing D1 audit/event-log port
 * (`auditEventPort`, mas_events) — the same store the managed
 * webhook receipt recorder already writes to — so delivery
 * evidence lives in the one event log, not a new table.
 *
 * The record doubles as the claim-check target for failed-send
 * retry (#7859): the SupraQue envelope carries only the
 * record id (claim-check discipline, messagingPorts.ts), and
 * the consumer reads the retry payload back from this record.
 * The retry payload is therefore part of the record, bounded
 * by the send door's own input bounds (text ≤ 10,000 chars);
 * it is present only on a failed outcome that may retry.
 */

/** Terminal outcome of one delivery invocation. */
export type DeliveryOutcomeStatus =
  | "delivered"
  | "already_delivered"
  | "failed"
  | "not_configured";

/**
 * The payload a retry consumer needs to re-invoke the send.
 * Stored on the failed outcome record only; the queue
 * envelope references the record, never this payload.
 */
export interface DeliveryRetryPayload {
  channel: string;
  destination?: string;
  subject?: string;
  text: string;
  /** The caller's own delivery key (unscoped, as supplied). */
  deliveryKey: string;
  /** Verified caller login the original send was authorized as. */
  callerLogin: string;
  principalKind: string;
}

/** One delivery outcome — the Rec record shape. */
export interface DeliveryOutcomeRecord {
  /** Deterministic id: one record per (claim key, attempt, status). */
  recordId: string;
  /** The scoped claim identity the delivery claimed under. */
  deliveryKey: string;
  channel: string;
  status: DeliveryOutcomeStatus;
  /** Tenant from the validated ExecutionContext, when carried. */
  tenantId?: string | null;
  /** Executing principal from the validated context, when carried. */
  principalId?: string | null;
  correlationId?: string | null;
  /** Non-secret destination form (channel / recipient / host). */
  destination?: string | null;
  /** Bounded failure text; absent on success. */
  error?: string;
  /** 1 for the original send, incremented per queue retry. */
  attempt: number;
  recordedAt: string;
  /** Present only on a failed outcome that may retry. */
  retryPayload?: DeliveryRetryPayload;
}

/** Write side: record one outcome. Implementations may throw. */
export interface DeliveryOutcomeRecorder {
  recordOutcome(record: DeliveryOutcomeRecord): Promise<void>;
}

/** Read side: the claim-check lookup by record id. */
export interface DeliveryOutcomeReader {
  readOutcome(recordId: string): Promise<DeliveryOutcomeRecord | null>;
}

/**
 * The deterministic record id. A re-recorded identical outcome
 * (same claim, attempt, status) collides on insert and is
 * refused by the store — the evidence is written once.
 */
export function deliveryOutcomeRecordId(input: {
  deliveryKey: string;
  channel: string;
  attempt: number;
  status: DeliveryOutcomeStatus;
}): string {
  return `pub-outcome:${input.deliveryKey}:${input.channel}:${input.attempt}:${input.status}`;
}

/** Runtime shape check for a record read back from storage. */
export function isDeliveryOutcomeRecord(
  value: unknown,
): value is DeliveryOutcomeRecord {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.recordId === "string" &&
    typeof v.deliveryKey === "string" &&
    typeof v.channel === "string" &&
    (v.status === "delivered" ||
      v.status === "already_delivered" ||
      v.status === "failed" ||
      v.status === "not_configured") &&
    typeof v.attempt === "number" &&
    typeof v.recordedAt === "string"
  );
}
