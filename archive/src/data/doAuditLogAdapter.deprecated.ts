/**
 * @deprecated (#7385) — DO NOT IMPORT. Superseded by src/data/d1AuditAdapter.ts.
 * Frozen per the gitops section 22 deprecation lifecycle: deterministic
 * ownership extracted to the successor, zero callers both ways, archived
 * out of the source tree. Deletion from archive/ needs a Policy Gate
 * amendment.
 */

/**
 * Issue #2435 (#1976 step 5d) — the production (DO
 * wire-protocol) adapter for the audit log family.
 *
 * @deprecated Removed in #7080 (#6803 Audit family): the
 * canonical audit store is the D1 store — superseded by
 * src/data/d1AuditAdapter.ts (D1AuditStore); use
 * createWiredAuditStore instead. This file is retained
 * (deprecation in place, gitops §22) only because the
 * no-deletion rule forbids deleting it; nothing imports it
 * anymore and no test may re-adopt it as a production path.
 * Kept working so existing DO-op mirrors keep compiling, not
 * as a live store.
 */

import type {
  AuditResult,
  CreateIaaaAuditEventInput,
  IaaaAuditEvent,
} from "../security/iaaaAudit";
import type { AuditLogPort, AuditLogPortOptions } from "./auditLogPorts";
import {
  createAuditLogStore,
  type AuditLogBackend,
} from "./auditLogStoreImpl";

/** @deprecated See the file header: superseded by src/data/d1AuditAdapter.ts (D1AuditStore); use createWiredAuditStore instead. */
export class DoAuditLogAdapter implements AuditLogPort {
  readonly legacyFallback = false as const;
  private readonly store: AuditLogPort;

  constructor(backend: AuditLogBackend, options: AuditLogPortOptions = {}) {
    this.store = createAuditLogStore(backend, options);
  }

  append(event: IaaaAuditEvent): Promise<void> {
    return this.store.append(event);
  }

  appendAtomic(input: CreateIaaaAuditEventInput): Promise<AuditResult> {
    return this.store.appendAtomic!(input);
  }

  list(): Promise<IaaaAuditEvent[]> {
    return this.store.list();
  }
}
