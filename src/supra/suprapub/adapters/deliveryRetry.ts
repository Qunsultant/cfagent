/**
 * SupraPub failed-send retry (#7890 slice C, refs #7859,
 * parent #7579): a failed `pub_send` publishes a claim-check
 * envelope through the existing MessageProducer port; the
 * consumer reads the retry payload from the SupraRec outcome
 * record the envelope references and re-invokes the send
 * door, which re-enters `deliverOnce` under the same claim
 * identity — idempotent by construction (a delivery that
 * landed meanwhile returns `already_delivered`, never a
 * second send).
 *
 * Bounds: the SupraSet `pub.retry.*` policy (enabled +
 * maxAttempts, @supra/set) gates both publish and consume.
 * Exhausted attempts dead-letter by name into the existing
 * DLQ (`screener-events-dlq`, @supra/que naming) via the
 * consumer's drop disposition + dead-letter record — never a
 * silent ack, never an unbounded loop.
 */
import {
  buildDeliveryRetryEnvelope,
  extractDeliveryRetryClaimCheck,
  DELIVERY_RETRY_DLQ,
} from "@supra/que";
import type { DeliveryOutcomeReader } from "@supra/rec/ports";
import type {
  ConsumeOutcome,
  MessageEnvelope,
  MessageProducer,
} from "../../../messaging/messagingPorts";
import { supraPubSend, type SupraPubSendDeps } from "../doors/sendDoors";

export { DELIVERY_RETRY_DLQ };

/**
 * Publish the claim-check envelope for one failed attempt.
 * Returns false when no producer is wired (queue binding
 * absent) — the failure outcome record still stands, and the
 * caller result is unchanged; a missing queue never turns a
 * failed send into a thrown door error.
 */
export async function publishDeliveryRetry(input: {
  producer: MessageProducer | null | undefined;
  recordId: string;
  deliveryKey: string;
  channel: string;
  attempt: number;
  correlationId?: string | null;
}): Promise<boolean> {
  if (!input.producer) return false;
  await input.producer.send(
    buildDeliveryRetryEnvelope({
      claimCheck: {
        recordId: input.recordId,
        deliveryKey: input.deliveryKey,
        channel: input.channel,
        attempt: input.attempt,
      },
      correlationId: input.correlationId,
    }),
  );
  return true;
}

/**
 * Resolve the SupraSet `pub.retry.*` policy for a caller
 * scope from env; recorded defaults when settings are
 * unavailable (never an invented policy).
 */
export async function resolveDeliveryRetryPolicy(
  env: unknown,
  callerLogin: string,
): Promise<{ enabled: boolean; maxAttempts: number }> {
  const set = await import("@supra/set");
  const db = (env as { AGENT_DB?: unknown } | null | undefined)?.AGENT_DB;
  if (!db) return set.PUB_RETRY_POLICY_DEFAULT;
  const read = await set.readSupraSetSettings(
    set.createSupraSetSettingsStore(db as never),
    callerLogin,
    "pub",
  );
  return set.resolvePubRetryPolicy(read.settings);
}

export interface DeliveryRetryConsumerDeps {
  /** Claim-check reader over SupraRec outcome records. */
  reader: DeliveryOutcomeReader | null;
  /** Resolved SupraSet pub.retry maxAttempts (tests / fixed policy). */
  maxAttempts?: number;
  /** Per-caller SupraSet pub.retry policy resolver (production). */
  resolvePolicy?: (callerLogin: string) => Promise<{ enabled: boolean; maxAttempts: number }>;
  /** Send-door deps override (tests); real adapters otherwise. */
  sendDeps?: SupraPubSendDeps;
  /** Dead-letter sink for terminal drops (named DLQ record). */
  onDeadLetter?: (detail: string, envelope: MessageEnvelope) => void;
}

/**
 * Consume one retry envelope. Dispositions:
 *  - processed: re-invoked send delivered / already_delivered,
 *    or a further failure already published its next attempt.
 *  - retry: the outcome record could not be read (store
 *    unavailable) — platform redelivery, then the DLQ.
 *  - drop: malformed claim-check, missing record/payload, or
 *    attempts exhausted — dead-lettered by name, never looped.
 */
export async function consumeDeliveryRetry(
  env: unknown,
  envelope: MessageEnvelope,
  deps: DeliveryRetryConsumerDeps,
): Promise<ConsumeOutcome> {
  const claimCheck = extractDeliveryRetryClaimCheck(envelope);
  if (!claimCheck) {
    deps.onDeadLetter?.(
      `malformed delivery-retry claim-check; dropping to ${DELIVERY_RETRY_DLQ}`,
      envelope,
    );
    return "drop";
  }
  if (!deps.reader) return "retry";
  const record = await deps.reader.readOutcome(claimCheck.recordId);
  if (!record?.retryPayload) {
    deps.onDeadLetter?.(
      `delivery-retry record ${claimCheck.recordId} missing or carries no retry payload; ` +
        `dropping to ${DELIVERY_RETRY_DLQ}`,
      envelope,
    );
    return "drop";
  }
  const payload = record.retryPayload;
  const policy = deps.resolvePolicy
    ? await deps.resolvePolicy(payload.callerLogin)
    : { enabled: true, maxAttempts: deps.maxAttempts ?? 3 };
  if (!policy.enabled || claimCheck.attempt >= policy.maxAttempts) {
    deps.onDeadLetter?.(
      `delivery retry ${policy.enabled ? `attempts exhausted (${claimCheck.attempt}/${policy.maxAttempts})` : "disabled by pub.retry policy"} ` +
        `for ${claimCheck.deliveryKey}; dropping to ${DELIVERY_RETRY_DLQ}`,
      envelope,
    );
    return "drop";
  }
  const channel =
    payload.channel === "slack" || payload.channel === "email"
      ? payload.channel
      : null;
  if (!channel) {
    deps.onDeadLetter?.(
      `delivery-retry channel "${payload.channel}" is not retryable through the send door; ` +
        `dropping to ${DELIVERY_RETRY_DLQ}`,
      envelope,
    );
    return "drop";
  }
  const output = await supraPubSend(
    env,
    {
      channel,
      ...(payload.destination ? { destination: payload.destination } : {}),
      ...(payload.subject ? { subject: payload.subject } : {}),
      text: payload.text,
      deliveryKey: payload.deliveryKey,
    },
    {
      userLogin: payload.callerLogin,
      principalKind: payload.principalKind,
      ...(record.tenantId || record.principalId
        ? {
            executionContext: {
              tenantId: record.tenantId ?? "",
              principalId: record.principalId ?? "",
              correlationId: record.correlationId ?? undefined,
            },
          }
        : {}),
    },
    { ...deps.sendDeps, attempt: claimCheck.attempt + 1 },
  );
  // delivered / already_delivered: done. failed: the send
  // door already published the next attempt (bounded by the
  // same policy) or the policy stopped it — either way this
  // envelope is processed, not redelivered. not_configured
  // cannot heal by redelivery: drop with a record.
  if (output.status === "not_configured") {
    deps.onDeadLetter?.(
      `delivery retry not_configured for ${claimCheck.deliveryKey}: ${output.error ?? ""}; ` +
        `dropping to ${DELIVERY_RETRY_DLQ}`,
      envelope,
    );
    return "drop";
  }
  return "processed";
}
