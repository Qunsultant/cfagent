/**
 * SupraTik core — the schedule audit poster, direct (#7215).
 *
 * The ONE audit poster call site: every schedule audit event
 * writes through this helper straight to the D1 audit-event port
 * (`auditEventPort` → `AsyncEventLogPort.create`, chained G-5
 * write) — no `POST /api/audit/event` fetch through the
 * ORCHESTRATOR_AGENT stub. The row is the same shape the
 * orchestrator's own `recordAudit` writes (same chained create,
 * same `sessionId` rule: the writing boundary's own key), so the
 * audit read path sees schedule events from both hosts as one
 * chain.
 *
 * Best-effort, like the stub poster it replaces: a missing
 * binding (null port) or a failed write resolves false and never
 * fails the action it records. Callers choose await (lifecycle
 * sink, so the event lands before the mutation returns) vs void
 * (executor dep, fire-and-forget).
 */
import { auditEventPort } from "../../../data/createAuditEventPorts";
import type { AuditEvent } from "../../../types";

export interface ScheduleAuditEvent {
  type: string;
  agent: string;
  payload: Record<string, unknown>;
}

/** The host surface the direct audit poster needs. */
export interface DirectAuditPosterHost {
  env: { AGENT_DB?: unknown };
  /** The writing boundary's own key (the session rule: this host's instance key). */
  sessionKey: () => string;
}

/**
 * Post one schedule audit event straight to D1. Returns true
 * when the row landed, false when the port was unbound or the
 * write failed. Never throws.
 */
export async function postScheduleAuditEventDirect(
  host: DirectAuditPosterHost,
  event: ScheduleAuditEvent,
): Promise<boolean> {
  try {
    const port = await auditEventPort(host.env);
    if (!port) return false;
    await port.create({
      id: crypto.randomUUID(),
      sessionId: host.sessionKey(),
      type: event.type,
      agent: event.agent as AuditEvent["agent"],
      payload: event.payload,
      createdAt: new Date().toISOString(),
    });
    return true;
  } catch {
    return false;
  }
}
