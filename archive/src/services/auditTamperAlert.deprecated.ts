// @deprecated Archived 2026-12-23 (#8125 slice 2): superseded by src/supra/supraaud/core/auditTamperAlert.ts; consumers import @supra/aud. Zero-caller proof in PR pin test. #CISO-bhdm
/**
 * Issue #3156 (Q7, #945): verification-failure alert path.
 *
 * A failed chain verification emits a loud, AUDITED alert: an
 * `audit.tamper_detected` row recorded through the BLOCKING seam
 * (recordBlockingAudit), never console-only, never silent. If the
 * alert write itself fails, the failure propagates to the caller —
 * the caller must not report success for a verification it could
 * not even record.
 *
 * Appending the alert onto a broken tail does NOT repair or hide
 * the break: the alert row links to the current tail hash, and the
 * original break still fails every later verification. That is by
 * design — the alert repeats on every nightly retention run until
 * the range is reviewed (see the tamper-response runbook), and the
 * affected range stays untrusted thereafter. A future slice may add
 * acknowledgement suppression; this slice deliberately does not
 * invent suppression semantics.
 *
 * Two chains, one alert shape:
 * - mas_events (the live chain): verified + alerted asynchronously
 *   over D1 by verifyStoredAuditChainAndAlertD1 (#7530 DO-exit;
 *   the sync DO verifier is retired).
 * - d1-chain (the #2183 policy-store chain): verified + alerted
 *   asynchronously by verifyAndAlertD1Chain; no production writer
 *   feeds it today, so it is exercised by tests and available to
 *   the gate's future chain writes.
 * #6102/#7530: the live mas_events chain is D1 only — alerts land
 * in D1 through recordTamperAlertAsync; no DO chain remains.
 */
import { diagnoseAuditChain, type AuditChainRow } from "@supra/sec/audit/auditChain";
import {
  verifyAuditChain as verifyPolicyChain,
  type AuditPolicyPort,
} from "../data/auditPolicyPorts";
import type { AuditEvent } from "../types";
import { recordBlockingAuditAsync, type AsyncBlockingAuditEvents } from "@supra/sec/audit/auditChain";
import type { AsyncEventLogPort } from "../data/asyncEventLogPorts";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/auditTamperAlert",
});

/** What broke, carried in the alert payload for the runbook's affected-range step. */
export interface TamperFinding {
  chain: "mas_events" | "d1-chain";
  tenantId?: string;
  brokenIndex: number | null;
  reason: string;
}

/** Outcome of a verify-and-alert pass. */
export interface TamperAlertResult {
  valid: boolean;
  brokenIndex: number | null;
  reason: string | null;
  alertRecorded: boolean;
  alertId?: string;
}

function buildAlertRecord(finding: TamperFinding): AuditEvent {
  return {
    id: `tamper_${crypto.randomUUID().slice(0, 8)}`,
    sessionId: "system",
    type: "audit.tamper_detected",
    agent: "orchestrator",
    payload: {
      chain: finding.chain,
      ...(finding.tenantId ? { tenantId: finding.tenantId } : {}),
      brokenIndex: finding.brokenIndex,
      reason: finding.reason,
      detectedAt: new Date().toISOString(),
    },
    createdAt: new Date().toISOString(),
  };
}

/**
 * #6102: async twin of recordTamperAlert — the alert lands in the
 * live D1 mas_events table through the async blocking seam. Same
 * fail-closed contract: a failed alert write propagates.
 */
export async function recordTamperAlertAsync(
  events: AsyncBlockingAuditEvents,
  finding: TamperFinding,
): Promise<AuditEvent> {
  const record = buildAlertRecord(finding);
  structuredLog.error("audit.tamper_detected", {
    message:
      `[audit-tamper] chain verification FAILED chain=${finding.chain}` +
      (finding.tenantId ? ` tenant=${finding.tenantId}` : "") +
      ` brokenIndex=${finding.brokenIndex} reason=${finding.reason}`,
    chain: finding.chain,
    ...(finding.tenantId ? { tenantId: finding.tenantId } : {}),
    brokenIndex: finding.brokenIndex,
    reason: finding.reason,
  });
  return recordBlockingAuditAsync(events, record);
}

/**
 * #6102: async twin of verifyStoredAuditChainAndAlert — the full
 * genesis-anchored verification of the live D1 mas_events chain,
 * with the failure alert landing in D1. This is the schedules
 * route's fallback when no checkpoint context (raw SQL) exists.
 * A verification READ failure is a break (fail-closed); if the
 * alert write then also fails, that failure propagates.
 */
export async function verifyStoredAuditChainAndAlertD1(
  events: AsyncEventLogPort,
): Promise<TamperAlertResult> {
  let diagnosis: { valid: boolean; brokenIndex: number | null; reason: string | null };
  try {
    const rows = await events.readChainWindow(0);
    diagnosis = diagnoseAuditChain(rows as AuditChainRow[]);
  } catch (err) {
    diagnosis = {
      valid: false,
      brokenIndex: null,
      reason: `verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (diagnosis.valid) {
    return { valid: true, brokenIndex: null, reason: null, alertRecorded: false };
  }
  const alert = await recordTamperAlertAsync(events, {
    chain: "mas_events",
    brokenIndex: diagnosis.brokenIndex,
    reason: diagnosis.reason ?? "chain verification failed",
  });
  return { ...diagnosis, alertRecorded: true, alertId: alert.id };
}

/**
 * Verify one tenant's d1-chain entries and, on failure, record the
 * alert against the given audit-events store. Same fail-closed
 * treatment of verification read failures as the mas_events pass.
 * #6102: the alert store is the async D1 port now.
 */
export async function verifyAndAlertD1Chain(
  port: AuditPolicyPort,
  events: AsyncBlockingAuditEvents,
  tenantId: string,
): Promise<TamperAlertResult> {
  let verification: { valid: boolean; brokenIndex: number | null; reason: string | null };
  try {
    verification = await verifyPolicyChain(await port.listChainEntries(tenantId));
  } catch (err) {
    verification = {
      valid: false,
      brokenIndex: null,
      reason: `verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (verification.valid) {
    return { valid: true, brokenIndex: null, reason: null, alertRecorded: false };
  }
  const alert = await recordTamperAlertAsync(events, {
    chain: "d1-chain",
    tenantId,
    brokenIndex: verification.brokenIndex,
    reason: verification.reason ?? "chain verification failed",
  });
  return { ...verification, alertRecorded: true, alertId: alert.id };
}
