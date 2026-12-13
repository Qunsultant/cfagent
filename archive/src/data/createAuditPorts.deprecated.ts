/**
 * @deprecated (#7385) — DO NOT IMPORT. Superseded by src/data/auditLogPorts.ts and src/data/d1AuditAdapter.ts.
 * Frozen per the gitops section 22 deprecation lifecycle: deterministic
 * ownership extracted to the successor, zero callers both ways, archived
 * out of the source tree. Deletion from archive/ needs a Policy Gate
 * amendment.
 */

/**
 * Issue #2435 (#1976 step 5d) — composition root for the
 * IAAA audit log family.
 *
 * #7080 (#6803 Audit family) — the DO composition root is
 * REMOVED. This file used to map an env's SessionStore binding
 * onto the family's production implementation (createAuditPorts
 * / createAuditPortsFromNamespace over the DO adapter, selected
 * by the AUDIT_PORTS_ENABLED flag). The canonical audit store
 * is now the D1 store (src/data/d1AuditAdapter.ts's
 * D1AuditStore), wired unconditionally by
 * src/security/iaaaAuditStore.ts's createWiredAuditStore —
 * superseded by src/data/d1AuditAdapter.ts; use
 * createWiredAuditStore instead. The DO adapter
 * (src/data/doAuditLogAdapter.ts) is deprecated in place
 * alongside this root and nothing imports it anymore.
 *
 * What remains in this file is the in-memory composition
 * (createInMemoryAuditPorts): the test double for suites that
 * need a non-D1 AuditStore (conformance rows, route tests).
 * It is NOT production wiring.
 *
 * This module is SERVER-ONLY in effect; client-reachable
 * modules must import the port TYPES from auditLogPorts.ts
 * (type-only), never this root.
 *
 * #CDO-mha7
 */
import type { AuditLogPort, AuditLogPortOptions } from "./auditLogPorts";
import { InMemoryAuditLogAdapter } from "./inMemoryAuditLogAdapter";

export type { AuditLogPort };

/** Compose the in-memory family (conformance / test doubles). */
export function createInMemoryAuditPorts(
  options: AuditLogPortOptions = {},
): AuditLogPort {
  return new InMemoryAuditLogAdapter(options);
}
