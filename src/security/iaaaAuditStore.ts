/**
 * Issue #7080 (#6803 Audit family) — the canonical IAAA audit
 * store on D1.
 *
 * `createWiredAuditStore(env)` is the canonical store's
 * composition root: it returns the D1 audit store
 * (src/data/d1AuditAdapter.ts's D1AuditStore over the
 * `iaaa_audit_events` table, migration 0104) unconditionally.
 * An unbound AGENT_DB throws — a configuration error, never a
 * silent DO fallback (#6989 precedent: the flag-gated move is a
 * transition step; the end state is removal).
 *
 * History (what this file used to be — do not resurrect it):
 * #945/#1760 wired the store over the SessionStore DO
 * (createAtomicAuditStore, the `audit-append` op, segment keys
 * with rotation and a 22,000-event cap); #2435 added the
 * AUDIT_PORTS_ENABLED flag and the AuditLog family composition
 * root (src/data/createAuditPorts.ts), whose flag-ON
 * composition appended through the append-only
 * `iaaa_audit_events` table inside the same DO (#3251 O1);
 * #5084 consolidated the two compositions onto one shared
 * client implementation. All of that is gone in this slice:
 * the DO substrates, the flag, and the DO clients are removed;
 * the D1 table is the only canonical audit store. The Audit
 * Vault still reads `mas_events` until #5264 lands — the
 * Vault re-pointing and the `mas_events` fold-in are that
 * follow-up, not this slice.
 *
 * The store contract is unchanged: AuditStore
 * (src/data/auditLogPorts.ts) — append() throws by design,
 * appendAtomic chains and stores atomically, list() returns
 * chain order. recordAuditEvent (src/security/iaaaAudit.ts)
 * prefers appendAtomic; the async SHA-256 hash chain
 * (computeEventHash / verifyChain) is reused as-is, and the
 * audit-failure policy (classifyAuditFailure /
 * shouldBlockAction) and audit-access logging
 * (recordAuditAccess) are preserved as-is.
 *
 * Corruption is loud, never silent: a corrupt event_json
 * fails the read, and the corrupt bytes are left untouched
 * for investigation — never overwritten with a fresh log.
 *
 * The audit key/cap constants are defined with the AuditLog
 * port (src/data/auditLogPorts.ts, #2435) and re-exported here
 * under their long-standing names.
 */

import type { Env } from "../types";
import { createD1AuditDb, D1AuditStore } from "../data/d1AuditAdapter";
import {
  IAAA_AUDIT_POLICY_VERSION,
  recordAuditEvent,
} from "./iaaaAudit";
import {
  IAAA_AUDIT_ARCHIVE_KEY_PREFIX,
  IAAA_AUDIT_DEFAULT_LIVE_MAX,
  IAAA_AUDIT_DEFAULT_MAX_ARCHIVE_SEGMENTS,
  IAAA_AUDIT_DEFAULT_SEGMENT_SIZE,
  IAAA_AUDIT_KEY_PREFIX,
  IAAA_AUDIT_LOG_KEY,
} from "../data/auditLogPorts";
import type { AuditStore } from "./iaaaAudit";

export {
  IAAA_AUDIT_ARCHIVE_KEY_PREFIX,
  IAAA_AUDIT_DEFAULT_LIVE_MAX,
  IAAA_AUDIT_DEFAULT_MAX_ARCHIVE_SEGMENTS,
  IAAA_AUDIT_DEFAULT_SEGMENT_SIZE,
  IAAA_AUDIT_KEY_PREFIX,
  IAAA_AUDIT_LOG_KEY,
};

/**
 * Production audit store: the D1 audit store, unconditionally.
 * An unbound AGENT_DB is a configuration error and throws —
 * there is no DO fallback for the Audit family anymore (#7080).
 * Every createWiredAuditStore call site (routes, handlers,
 * resolveApiCaller, otelBackend) moves with this factory; no
 * call site needs to change.
 */
export function createWiredAuditStore(env: Env): AuditStore {
  if (!env.AGENT_DB) {
    throw new Error(
      "AGENT_DB is not bound: the Audit family lives on D1 (#7080); " +
        "no DO fallback remains for audit",
    );
  }
  return new D1AuditStore(createD1AuditDb(env.AGENT_DB));
}

/**
 * Issue #7126 (#6803 Credentials family) — best-effort
 * canonical audit for broker credential writes: one event
 * per broker token store/revoke in the D1 canonical audit
 * store (recordAuditEvent over iaaa_audit_events). The actor
 * is the broker login (broker tokens are per-login, not
 * tenant-scoped; the tenant is "primary"). Best-effort by
 * design — an audit failure never fails the broker operation
 * (the orchestrator funnel's own rule); the store/revoke
 * already happened. The broker store functions call this
 * after a successful write, so connect and renewal (which
 * funnels through the same store) both audit as issuance.
 */
export async function auditBrokerCredentialEvent(
  env: Env,
  action: "broker_token.stored" | "broker_token.revoked",
  brokerLogin: string,
): Promise<void> {
  try {
    await recordAuditEvent(createWiredAuditStore(env), {
      timestamp: Date.now(),
      type: "iaaa.lifecycle",
      actorPrincipalId: brokerLogin,
      actorType: "human",
      initiatingPrincipalId: brokerLogin,
      tenantId: "primary",
      correlationId: crypto.randomUUID(),
      action,
      decision: "allow",
      policyVersion: IAAA_AUDIT_POLICY_VERSION,
      outcome: "succeeded",
    });
  } catch {
    // Best-effort: the broker operation stands.
  }
}
