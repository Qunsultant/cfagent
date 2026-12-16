/**
 * #7790 (Thin Orchestrator slice 4, #7456) — the SupraLin audit
 * door: single owner of mas_events audit-row inserts, moved out
 * of OrchestratorAgent.recordAudit. Stamps the attribution
 * envelope (trace id from the caller's traceparent — null, never
 * fabricated; principal from the caller's login; tenant and
 * correlation from an explicit override only) and writes through
 * the chained D1 event-log port. A null port (AGENT_DB unbound)
 * throws — fail closed, no DO fallback: the DO table is frozen
 * history. Fire-and-forget semantics stay at the call site.
 */
import { auditEventPort } from "../../../data/createAuditEventPorts";
import { parseTraceparent } from "../../../observability/observabilityPorts";
import {
  resolveAttributionEnvelope,
  type AttributionEnvelopeOverride,
} from "@supra/sec/audit/attributionEnvelope";
import { resolveAuditPlatformId } from "../../../config/auditPlatform";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { AuditEvent, Env } from "../../../types";
import type { SupraLinAuditEventRecord } from "../config/reconcileSchemas";

/** What the calling boundary knows; the door stamps the rest. */
export interface SupraLinAuditBoundary {
  sessionId: string;
  traceparent?: string;
  principalId?: string | null;
}

export async function recordSupraLinAudit(
  env: Env,
  context: SupraLinAuditBoundary,
  type: string,
  agent: string,
  payload: Record<string, unknown>,
  envelope?: AttributionEnvelopeOverride,
): Promise<SupraLinAuditEventRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const stamped = resolveAttributionEnvelope(
    {
      platformId: resolveAuditPlatformId(env),
      sessionId: context.sessionId,
      action: type,
      traceId: context.traceparent
        ? (parseTraceparent(context.traceparent)?.traceId ?? null)
        : null,
      principalId: context.principalId ?? null,
    },
    envelope,
  );
  const port = await auditEventPort(env);
  if (!port) {
    throw new BusinessError("FAILURE_AUDIT_STORE_UNAVAILABLE");
  }
  await port.create({
    id,
    sessionId: context.sessionId,
    type,
    agent: agent as AuditEvent["agent"],
    payload,
    createdAt: now,
    platformId: stamped.platformId,
    tenantId: stamped.tenantId,
    principalId: stamped.principalId,
    correlationId: stamped.correlationId,
    traceId: stamped.traceId,
  });
  return { id, type, agent, payload, created_at: now };
}
