/**
 * SupraPub — the one delivery/publishing capability (issue #7165).
 *
 * The canonical delivery contract: ONE delivery invocation per run per
 * channel. Every consumer delivers through `deliverOnce`, which claims the
 * (deliveryKey, channel) pair through the ONE suppressor BEFORE sending.
 * A pair already claimed is recorded `already_delivered` and the sender is
 * never called again — so a run delivered by two paths (the event-bus
 * publisher and the followup chain) is sent exactly once.
 *
 * Reuse, not rebuild: the transports behind this contract are the
 * platform's existing senders (the master Slack entry, the followup
 * delivery port's email/webhook legs). SupraPub owns the invocation
 * discipline (claim → send → record), not the transports.
 *
 * No DO dependency: no Durable Object in this module's code path, no DO
 * storage, no DO binding. The durable claim store is D1
 * (`mas_delivery_claims`, migration 0097) — the ONLY store. When
 * AGENT_DB is unbound, the suppressor throws and delivery is refused
 * (fail closed, #7165).
 */

import type { SupraPubChannel } from "./channels";
import {
  deliveryDestinationFor,
  scopedDeliveryClaimRunId,
} from "./destinations";
import type { AsyncDeliverySuppressor } from "../ports/claimStorePorts";
import {
  deliveryOutcomeRecordId,
  type DeliveryOutcomeRecorder,
  type DeliveryRetryPayload,
} from "@supra/rec/ports";

export type { SupraPubChannel } from "./channels";

/** The outcome of one delivery invocation, per (run, channel) pair. */
export type SupraPubDeliveryStatus =
  | "delivered"
  | "already_delivered"
  | "failed"
  | "not_configured";

export interface SupraPubDeliverRequest {
  /**
   * The stable per-run delivery identity, shared by every path that
   * delivers this run (the scheduled identity
   * `<trigger>:<tenant>:<universe>:<minute>` or the manual identity
   * `manual:<timestamp>:<universe>` — src/supra/suprapub/core/deliveryIdentity.ts).
   * Two paths delivering the same run MUST pass the same key; that is
   * what makes the second invocation a no-op instead of a duplicate.
   */
  deliveryKey: string;
  channel: SupraPubChannel;
  /**
   * The destination the claim is scoped to: the email recipient for
   * email (lowercased by the claim), the Slack channel for slack, the
   * webhook URL's host for webhook. Absent = the channel name alone.
   */
  destination?: string;
  /** The run's tenant, when known — scopes the claim (see #4608). */
  tenantId?: string | null;
  /**
   * SupraRec outcome recorder (#7890, #7861): when supplied,
   * every terminal outcome (delivered / already_delivered /
   * failed) is recorded in the Rec-owned shape. Recording is
   * evidence, not delivery: a recorder failure never flips
   * the delivery result (the claim already decided), it is
   * swallowed here and the adapter owns its own logging.
   */
  outcomeRecorder?: DeliveryOutcomeRecorder;
  /** Executing principal for the outcome record, when known. */
  principalId?: string | null;
  correlationId?: string | null;
  /** Attempt number for the outcome record (1 = original). */
  attempt?: number;
  /**
   * Retry payload stored on a FAILED outcome record so the
   * SupraQue consumer can re-invoke from the claim-check
   * reference (#7859). Absent = this delivery does not retry.
   */
  retryPayload?: DeliveryRetryPayload;
  /**
   * The actual transport send. Called at most once per
   * (deliveryKey, channel, destination) — the claim decides.
   */
  send: () => Promise<{ ok: boolean; error?: string }>;
}

export interface SupraPubDeliverResult {
  ok: boolean;
  status: SupraPubDeliveryStatus;
  error?: string;
}

/**
 * Deliver once: claim the (deliveryKey, channel, destination) pair, then
 * send. A pair already claimed returns `already_delivered` WITHOUT
 * calling the sender. A failed send releases its claim, so a retry may
 * proceed (the recipient holds nothing — the suppressor's release rule,
 * core/suppression.ts).
 */
export async function deliverOnce(
  suppressor: AsyncDeliverySuppressor,
  request: SupraPubDeliverRequest,
): Promise<SupraPubDeliverResult> {
  const result = await deliverOnceClaimed(suppressor, request);
  if (request.outcomeRecorder) {
    const attempt = request.attempt ?? 1;
    try {
      await request.outcomeRecorder.recordOutcome({
        recordId: deliveryOutcomeRecordId({
          deliveryKey: request.deliveryKey,
          channel: request.channel,
          attempt,
          status: result.status,
        }),
        deliveryKey: request.deliveryKey,
        channel: request.channel,
        status: result.status,
        tenantId: request.tenantId ?? null,
        principalId: request.principalId ?? null,
        correlationId: request.correlationId ?? null,
        destination: request.destination ?? null,
        ...(result.error ? { error: result.error.slice(0, 500) } : {}),
        attempt,
        recordedAt: new Date().toISOString(),
        ...(result.status === "failed" && request.retryPayload
          ? { retryPayload: request.retryPayload }
          : {}),
      });
    } catch {
      // Evidence failure never flips a decided delivery (see
      // outcomeRecorder doc); the claim store is the arbiter.
    }
  }
  return result;
}

async function deliverOnceClaimed(
  suppressor: AsyncDeliverySuppressor,
  request: SupraPubDeliverRequest,
): Promise<SupraPubDeliverResult> {
  const runId = scopedDeliveryClaimRunId(
    request.deliveryKey,
    request.tenantId ?? null,
  );
  const destination = deliveryDestinationFor(
    request.channel,
    request.destination,
  );
  // A claim-store failure (e.g. AGENT_DB unbound — the suppressor fails
  // closed, #7165) refuses the delivery as a FAILED result, not a throw:
  // the caller logs it per channel and continues to the next channel
  // and the skip audit, instead of aborting the whole publish. No
  // delivery happens, no claim is made, and the refusal is explicit.
  let claimed: boolean;
  try {
    claimed = await suppressor.tryClaim(runId, destination);
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }
  if (!claimed) {
    return { ok: true, status: "already_delivered" };
  }
  let result: { ok: boolean; error?: string };
  try {
    result = await request.send();
  } catch (err) {
    await suppressor.release(runId, destination);
    return {
      ok: false,
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }
  if (!result.ok) {
    await suppressor.release(runId, destination);
    return { ok: false, status: "failed", error: result.error };
  }
  return { ok: true, status: "delivered" };
}
