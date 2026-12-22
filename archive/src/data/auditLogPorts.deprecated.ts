// @deprecated Archived 2026-12-21 (#8125 slice 2): superseded by src/supra/supraaud/ports/auditLogPorts.ts; consumers import @supra/aud. Zero-caller proof in PR pin test. #CISO-bhdm
/**
 * Issue #7385 (#6803, SessionQuota deletion) — the IAAA audit
 * log family port: the `AuditStore` contract only.
 *
 * The canonical store is deterministic SupraSec state on D1
 * (`iaaa_audit_events`, src/data/d1AuditAdapter.ts), wired
 * unconditionally by createWiredAuditStore. There is no
 * SessionQuota agent, no Durable Object, no segment substrate,
 * no audit-append op, and no capacity cap in production:
 * appends chain in the Worker and insert one D1 row per
 * event, with the seq PRIMARY KEY as concurrency arbiter.
 * Corruption is loud: a corrupt canonical row fails the read
 * and is never overwritten or skipped.
 *
 * Append atomicity is the contract's centre: one backend
 * operation chains and stores; a caller-chained event can
 * never be stored verbatim (the D1 store's `append()` throws
 * by design). recordAuditEvent prefers `appendAtomic`
 * whenever the backend exposes it.
 *
 * list() is an admin/integrity read returning the full chain
 * in seq order; it must not become a per-request audit path.
 *
 * #CDO-mha7
 */
import type { AuditResult, CreateIaaaAuditEventInput, IaaaAuditEvent } from "@supra/sec/audit/iaaaAudit";

/**
 * Append-only in normal operation: deliberately no update or
 * delete operation. The one exception is the explicit
 * platform-clean capability below, gated to the operator
 * clean-state operation.
 *
 * #1760 — transactional append: a backend that can chain and store
 * an event atomically exposes `appendAtomic`, and recordAuditEvent
 * prefers it over the list-then-link-then-append path. The legacy
 * path (list + append) stays for backends without an atomic op
 * (the in-memory test double), but it is NOT safe under
 * concurrency. Production wiring (createWiredAuditStore) is
 * atomic; its append() throws, because storing a caller-chained
 * event verbatim would bypass the atomic chaining — append
 * through recordAuditEvent.
 */
export interface AuditStore {
  append(event: IaaaAuditEvent): Promise<void>;
  list(): Promise<IaaaAuditEvent[]>;
  /**
   * #7385 — explicit platform-clean-state capability. This is
   * NOT part of normal append-only operation and no ordinary
   * consumer may call it: only the operator-gated platform
   * clean-state operation clears the canonical chain, then
   * appends its own audit record as the fresh chain's first
   * surviving event. Returns the number of events removed.
   * Absent on stores that cannot clear; platform clean fails
   * closed as unavailable rather than claiming a wipe.
   */
  clearAllForPlatformCleanState?(): Promise<number>;
  /**
   * Atomically chain (assign id, previousEventHash, eventHash) and
   * store one validated event input. The whole step is one backend
   * operation on atomic backends (one D1 insert, seq-conflict
   * retried, on the D1 store), so parallel appends cannot
   * interleave between the tail read and the write. Absent on
   * legacy backends.
   */
  appendAtomic?(input: CreateIaaaAuditEventInput): Promise<AuditResult>;
}

/**
 * The AuditLog family port (issue #2435): the AuditStore
 * contract under its family name. Adapters in this family
 * implement this port; consumers keep programming to the
 * contract's long-standing shape.
 */
export type AuditLogPort = AuditStore;
