/**
 * SupraRec delivery-outcome adapter (#7890 slice C, refs
 * #7861): writes the Rec-owned delivery-outcome record
 * (../ports/deliveryOutcome.ts) through the existing D1
 * audit/event-log port (`auditEventPort`, mas_events) — the
 * same store and idiom as the managed webhook receipt
 * recorder (suprapub/doors/managedWebhooks.ts). No new table,
 * no second ledger: delivery evidence is one more typed event
 * in the one event log, with tenant/principal/correlation
 * stamped in the envelope columns.
 *
 * AGENT_DB unbound => no recorder (null): the send path
 * already fails closed on the claim store in that state, so
 * an absent recorder never masks a delivered-but-unrecorded
 * send in production wiring.
 */
import { auditEventPort } from "../../../data/createAuditEventPorts";
import {
  isDeliveryOutcomeRecord,
  type DeliveryOutcomeReader,
  type DeliveryOutcomeRecord,
  type DeliveryOutcomeRecorder,
} from "../ports/deliveryOutcome";

/** The one event type delivery outcomes are recorded under. */
export const DELIVERY_OUTCOME_EVENT_TYPE = "suprapub.delivery_outcome";

export interface DeliveryOutcomeStore
  extends DeliveryOutcomeRecorder,
    DeliveryOutcomeReader {}

/**
 * Build the recorder/reader over the env's event-log port, or
 * null when AGENT_DB is unbound.
 */
export async function createDeliveryOutcomeStore(
  env: unknown,
): Promise<DeliveryOutcomeStore | null> {
  const port = await auditEventPort(
    env as { AGENT_DB?: unknown } | null | undefined,
  );
  if (!port) return null;
  return {
    async recordOutcome(record: DeliveryOutcomeRecord): Promise<void> {
      await port.create({
        id: record.recordId,
        sessionId: record.deliveryKey,
        type: DELIVERY_OUTCOME_EVENT_TYPE,
        agent: "orchestrator",
        payload: { ...record },
        createdAt: record.recordedAt,
        tenantId: record.tenantId ?? null,
        principalId: record.principalId ?? null,
        correlationId: record.correlationId ?? record.recordId,
      });
    },
    async readOutcome(
      recordId: string,
    ): Promise<DeliveryOutcomeRecord | null> {
      const row = await port.findById(recordId);
      if (!row || row.type !== DELIVERY_OUTCOME_EVENT_TYPE) return null;
      const payload =
        typeof row.payload === "string"
          ? (JSON.parse(row.payload) as unknown)
          : row.payload;
      return isDeliveryOutcomeRecord(payload) ? payload : null;
    },
  };
}
